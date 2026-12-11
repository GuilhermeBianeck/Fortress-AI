// Pure headless 1D Uint8Array pixel-accurate destructible terrain bitmask.
// ZERO DOM, Canvas, React, or WebAudio imports allowed.

import {
  TERRAIN_MAT,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  type TerrainMaterialCode,
} from '@shared/constants';
import type { DirtyRect, MapId, Vec2 } from '@shared/types';
import { Mulberry32 } from './prng';

export interface CarveResult {
  pixelsCarved: number;
  dirtyRect: DirtyRect;
}

export interface OilIgniteResult {
  triggered: boolean;
  pixelsConsumed: number;
  dirtyRect: DirtyRect;
  center: Vec2;
}

export function isSolidMaterial(mat: number): boolean {
  return (
    mat === TERRAIN_MAT.SOIL ||
    mat === TERRAIN_MAT.STONE ||
    mat === TERRAIN_MAT.BEDROCK ||
    mat === TERRAIN_MAT.OIL_SURFACE ||
    mat === TERRAIN_MAT.ICE_SURFACE
  );
}

export class TerrainBitmask {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array;
  private cachedHash: number | null = null;
  private version = 0;

  constructor(width = WORLD_WIDTH, height = WORLD_HEIGHT, data?: Uint8Array) {
    this.width = width;
    this.height = height;
    this.data = data ? new Uint8Array(data) : new Uint8Array(width * height);
  }

  getVersion(): number {
    return this.version;
  }

  clone(): TerrainBitmask {
    const copy = new TerrainBitmask(this.width, this.height, this.data);
    copy.cachedHash = this.cachedHash;
    copy.version = this.version;
    return copy;
  }

  inBounds(x: number, y: number): boolean {
    return x >= 0 && x < this.width && y >= 0 && y < this.height;
  }

  get(x: number, y: number): TerrainMaterialCode {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    if (ix < 0 || ix >= this.width || iy < 0 || iy >= this.height) {
      return TERRAIN_MAT.AIR;
    }
    return this.data[iy * this.width + ix] as TerrainMaterialCode;
  }

  set(x: number, y: number, mat: TerrainMaterialCode): void {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    if (ix < 0 || ix >= this.width || iy < 0 || iy >= this.height) return;
    const idx = iy * this.width + ix;
    if (this.data[idx] !== mat) {
      this.data[idx] = mat;
      this.cachedHash = null;
      this.version++;
    }
  }

  isSolid(x: number, y: number): boolean {
    return isSolidMaterial(this.get(x, y));
  }

  isHazard(x: number, y: number): 'water' | 'lava' | null {
    const mat = this.get(x, y);
    if (mat === TERRAIN_MAT.WATER_HAZARD) return 'water';
    if (mat === TERRAIN_MAT.LAVA_HAZARD) return 'lava';
    return null;
  }

  /** Fast FNV-1a 32-bit hash over the full 1.44M-byte Uint8Array (cached until mutated). */
  computeHash(): number {
    if (this.cachedHash !== null) return this.cachedHash;
    let h = 2166136261 >>> 0;
    const len = this.data.length;
    const u32Count = len >>> 2;
    const u32 = new Uint32Array(this.data.buffer, this.data.byteOffset, u32Count);
    for (let i = 0; i < u32Count; i++) {
      h ^= u32[i]!;
      h = Math.imul(h, 16777619) >>> 0;
    }
    for (let i = u32Count << 2; i < len; i++) {
      h ^= this.data[i]!;
      h = Math.imul(h, 16777619) >>> 0;
    }
    this.cachedHash = h >>> 0;
    return this.cachedHash;
  }

  /** Deterministically carves a circular crater; bedrock is strictly indestructible. */
  carveCircle(cx: number, cy: number, radius: number, pierceStone = false): CarveResult {
    const icx = Math.round(cx);
    const icy = Math.round(cy);
    const r = Math.max(1, Math.round(radius));
    const rSq = r * r;
    const stoneR = pierceStone ? r : Math.max(1, Math.round(r * 0.78));
    const stoneRSq = stoneR * stoneR;

    const minX = Math.max(0, icx - r);
    const maxX = Math.min(this.width - 1, icx + r);
    const minY = Math.max(0, icy - r);
    const maxY = Math.min(this.height - 1, icy + r);

    let pixelsCarved = 0;
    const w = this.width;
    const data = this.data;

    for (let y = minY; y <= maxY; y++) {
      const dy = y - icy;
      const dySq = dy * dy;
      const rowOffset = y * w;
      for (let x = minX; x <= maxX; x++) {
        const dx = x - icx;
        const distSq = dx * dx + dySq;
        if (distSq > rSq) continue;

        const idx = rowOffset + x;
        const mat = data[idx]!;
        if (
          mat === TERRAIN_MAT.AIR ||
          mat === TERRAIN_MAT.BEDROCK ||
          mat === TERRAIN_MAT.WATER_HAZARD ||
          mat === TERRAIN_MAT.LAVA_HAZARD
        ) {
          continue;
        }
        if (mat === TERRAIN_MAT.STONE && distSq > stoneRSq) {
          continue;
        }
        data[idx] = TERRAIN_MAT.AIR;
        pixelsCarved++;
      }
    }

    const dirtyRect: DirtyRect = {
      x: Math.max(0, minX - 4),
      y: Math.max(0, minY - 4),
      width: Math.min(this.width - Math.max(0, minX - 4), maxX - minX + 9),
      height: Math.min(this.height - Math.max(0, minY - 4), maxY - minY + 9),
    };

    if (pixelsCarved > 0) {
      pixelsCarved += this.clearFragileOverhangs(dirtyRect);
      this.cachedHash = null;
      this.version++;
    }

    return { pixelsCarved, dirtyRect };
  }

  /** Removes isolated 1-2px floating specks inside dirtyRect so terrain stays structurally clean. */
  clearFragileOverhangs(rect: DirtyRect): number {
    let removed = 0;
    const x0 = Math.max(1, rect.x);
    const y0 = Math.max(1, rect.y);
    const x1 = Math.min(this.width - 2, rect.x + rect.width);
    const y1 = Math.min(this.height - 2, rect.y + rect.height);
    const w = this.width;
    const data = this.data;

    for (let y = y0; y <= y1; y++) {
      const row = y * w;
      for (let x = x0; x <= x1; x++) {
        const idx = row + x;
        const mat = data[idx]!;
        if (!isSolidMaterial(mat) || mat === TERRAIN_MAT.BEDROCK) continue;
        let neighbors = 0;
        if (isSolidMaterial(data[idx - 1]!)) neighbors++;
        if (isSolidMaterial(data[idx + 1]!)) neighbors++;
        if (isSolidMaterial(data[idx - w]!)) neighbors++;
        if (isSolidMaterial(data[idx + w]!)) neighbors++;
        if (neighbors <= 1) {
          data[idx] = TERRAIN_MAT.AIR;
          removed++;
        }
      }
    }
    return removed;
  }

  /** Paints surface pixels near (cx, cy) with OIL_SURFACE or ICE_SURFACE. */
  paintSurface(
    cx: number,
    cy: number,
    radius: number,
    material: typeof TERRAIN_MAT.OIL_SURFACE | typeof TERRAIN_MAT.ICE_SURFACE,
  ): DirtyRect {
    const icx = Math.round(cx);
    const icy = Math.round(cy);
    const r = Math.max(4, Math.round(radius));
    const rSq = r * r;
    const minX = Math.max(1, icx - r);
    const maxX = Math.min(this.width - 2, icx + r);
    const minY = Math.max(1, icy - r);
    const maxY = Math.min(this.height - 2, icy + r);
    const w = this.width;
    const data = this.data;

    let changed = false;
    for (let y = minY; y <= maxY; y++) {
      const dy = y - icy;
      const row = y * w;
      for (let x = minX; x <= maxX; x++) {
        const dx = x - icx;
        if (dx * dx + dy * dy > rSq) continue;
        const idx = row + x;
        const mat = data[idx]!;
        if (mat !== TERRAIN_MAT.SOIL && mat !== TERRAIN_MAT.STONE) continue;
        // Coat pixels within 5px of an exposed air edge
        const exposed =
          data[idx - w] === TERRAIN_MAT.AIR ||
          data[idx - 2 * w] === TERRAIN_MAT.AIR ||
          data[idx - 3 * w] === TERRAIN_MAT.AIR ||
          data[idx - 4 * w] === TERRAIN_MAT.AIR ||
          data[idx - 1] === TERRAIN_MAT.AIR ||
          data[idx + 1] === TERRAIN_MAT.AIR;
        if (exposed) {
          data[idx] = material;
          changed = true;
        }
      }
    }
    if (changed) {
      this.cachedHash = null;
      this.version++;
    }
    return {
      x: minX,
      y: minY,
      width: maxX - minX + 1,
      height: maxY - minY + 1,
    };
  }

  /** Checks if any pixel inside radius matches `material`. */
  hasMaterialNear(cx: number, cy: number, radius: number, material: TerrainMaterialCode): boolean {
    const icx = Math.round(cx);
    const icy = Math.round(cy);
    const r = Math.max(1, Math.round(radius));
    const rSq = r * r;
    const minX = Math.max(0, icx - r);
    const maxX = Math.min(this.width - 1, icx + r);
    const minY = Math.max(0, icy - r);
    const maxY = Math.min(this.height - 1, icy + r);
    const w = this.width;
    const data = this.data;

    for (let y = minY; y <= maxY; y += 2) {
      const dy = y - icy;
      const row = y * w;
      for (let x = minX; x <= maxX; x += 2) {
        const dx = x - icx;
        if (dx * dx + dy * dy > rSq) continue;
        if (data[row + x] === material) return true;
      }
    }
    return false;
  }

  /** Ignites OIL_SURFACE pixels near an explosion, consuming oil in an expanded chain radius. */
  igniteOilChain(cx: number, cy: number, radius: number): OilIgniteResult {
    const icx = Math.round(cx);
    const icy = Math.round(cy);
    if (!this.hasMaterialNear(icx, icy, radius, TERRAIN_MAT.OIL_SURFACE)) {
      return {
        triggered: false,
        pixelsConsumed: 0,
        dirtyRect: { x: icx, y: icy, width: 0, height: 0 },
        center: { x: icx, y: icy },
      };
    }

    const chainR = Math.round(radius * 1.65);
    const chainRSq = chainR * chainR;
    const minX = Math.max(0, icx - chainR);
    const maxX = Math.min(this.width - 1, icx + chainR);
    const minY = Math.max(0, icy - chainR);
    const maxY = Math.min(this.height - 1, icy + chainR);
    const w = this.width;
    const data = this.data;

    let consumed = 0;
    let sumX = 0;
    let sumY = 0;

    for (let y = minY; y <= maxY; y++) {
      const dy = y - icy;
      const row = y * w;
      for (let x = minX; x <= maxX; x++) {
        const dx = x - icx;
        if (dx * dx + dy * dy > chainRSq) continue;
        const idx = row + x;
        if (data[idx] === TERRAIN_MAT.OIL_SURFACE) {
          data[idx] = TERRAIN_MAT.AIR;
          consumed++;
          sumX += x;
          sumY += y;
        }
      }
    }

    if (consumed > 0) {
      this.cachedHash = null;
      this.version++;
    }

    return {
      triggered: consumed > 0,
      pixelsConsumed: consumed,
      dirtyRect: {
        x: minX,
        y: minY,
        width: maxX - minX + 1,
        height: maxY - minY + 1,
      },
      center: consumed > 0 ? { x: sumX / consumed, y: sumY / consumed } : { x: icx, y: icy },
    };
  }

  /** Scans downward from startY to find the first solid surface pixel with air above it. */
  findSurfaceY(x: number, startY = 0): number | null {
    const ix = Math.max(0, Math.min(this.width - 1, Math.round(x)));
    const sy = Math.max(1, Math.floor(startY));
    const w = this.width;
    const data = this.data;
    for (let y = sy; y < this.height; y++) {
      const cur = data[y * w + ix]!;
      const above = data[(y - 1) * w + ix]!;
      if (isSolidMaterial(cur) && !isSolidMaterial(above)) {
        return y;
      }
    }
    return null;
  }

  /** Finds nearest solid surface within ±searchRange of approxY. */
  findLocalSurfaceY(x: number, approxY: number, searchRange = 36): number | null {
    const ix = Math.max(0, Math.min(this.width - 1, Math.round(x)));
    const top = Math.max(1, Math.round(approxY) - searchRange);
    const bot = Math.min(this.height - 1, Math.round(approxY) + searchRange);
    const w = this.width;
    const data = this.data;
    let bestY: number | null = null;
    let bestDist = Infinity;
    for (let y = top; y <= bot; y++) {
      if (isSolidMaterial(data[y * w + ix]!) && !isSolidMaterial(data[(y - 1) * w + ix]!)) {
        const d = Math.abs(y - approxY);
        if (d < bestDist) {
          bestDist = d;
          bestY = y;
        }
      }
    }
    return bestY;
  }

  /** Computes ground slope angle in radians around unit foot position (clamped to ±0.65 rad). */
  getSlopeAngleRad(x: number, footY: number): number {
    const leftY = this.findLocalSurfaceY(x - 10, footY, 26);
    const rightY = this.findLocalSurfaceY(x + 10, footY, 26);
    if (leftY === null || rightY === null) return 0;
    const raw = Math.atan2(rightY - leftY, 20);
    return Math.max(-0.65, Math.min(0.65, raw));
  }

  /** Measures vertical thickness of solid terrain beneath (x, footY), up to maxProbe px. */
  getGroundThickness(x: number, footY: number, maxProbe = 180): number {
    const ix = Math.max(0, Math.min(this.width - 1, Math.round(x)));
    const startY = Math.max(0, Math.min(this.height - 1, Math.round(footY)));
    const w = this.width;
    const data = this.data;
    let thickness = 0;
    for (let y = startY; y < Math.min(this.height, startY + maxProbe); y++) {
      if (isSolidMaterial(data[y * w + ix]!)) {
        thickness++;
      } else {
        break;
      }
    }
    return thickness;
  }

  /** Compact run-length encoding [material, count, ...] for WebSocket snapshot resync. */
  serializeRle(): number[] {
    const out: number[] = [];
    const data = this.data;
    const len = data.length;
    if (len === 0) return out;
    let cur = data[0]!;
    let count = 1;
    for (let i = 1; i < len; i++) {
      const v = data[i]!;
      if (v === cur) {
        count++;
      } else {
        out.push(cur, count);
        cur = v;
        count = 1;
      }
    }
    out.push(cur, count);
    return out;
  }

  static deserializeRle(rle: number[], width = WORLD_WIDTH, height = WORLD_HEIGHT): TerrainBitmask {
    const mask = new TerrainBitmask(width, height);
    let offset = 0;
    const data = mask.data;
    const maxLen = data.length;
    for (let i = 0; i + 1 < rle.length; i += 2) {
      const mat = rle[i]!;
      const count = rle[i + 1]!;
      const end = Math.min(maxLen, offset + count);
      data.fill(mat, offset, end);
      offset = end;
    }
    mask.cachedHash = null;
    return mask;
  }

  // ---------------------------------------------------------------------------
  // DETERMINISTIC PROCEDURAL MAP GENERATORS FOR ALL 5 THEMED MAPS
  // ---------------------------------------------------------------------------

  static generate(mapId: MapId, seed: number): TerrainBitmask {
    const terrain = new TerrainBitmask(WORLD_WIDTH, WORLD_HEIGHT);
    const rng = new Mulberry32((seed ^ hashString32(mapId)) >>> 0);

    switch (mapId) {
      case 'floating_islands':
        buildFloatingIslands(terrain, rng);
        break;
      case 'twin_towers':
        buildTwinTowers(terrain, rng);
        break;
      case 'destructible_cavern':
        buildDestructibleCavern(terrain, rng);
        break;
      case 'narrow_bridge':
        buildNarrowBridge(terrain, rng);
        break;
      case 'multi_tier_fortress':
        buildMultiTierFortress(terrain, rng);
        break;
      case 'emerald_valley':
        buildEmeraldValley(terrain, rng);
        break;
      case 'frostpeak_glacier':
        buildFrostpeakGlacier(terrain, rng);
        break;
      case 'sunken_colosseum':
        buildSunkenColosseum(terrain, rng);
        break;
      case 'obsidian_crater':
        buildObsidianCrater(terrain, rng);
        break;
      case 'bramble_hollow':
        buildBrambleHollow(terrain, rng);
        break;
      case 'whispering_mire':
        buildWhisperingMire(terrain, rng);
        break;
      case 'shadow_spire':
        buildShadowSpire(terrain, rng);
        break;
      case 'sovereign_citadel':
        buildSovereignCitadel(terrain, rng);
        break;
      case 'north_pole_citadel':
        buildNorthPoleCitadel(terrain, rng);
        break;
    }
    terrain.cachedHash = null;
    return terrain;
  }
}

function hashString32(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function fillRectMat(
  t: TerrainBitmask,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  mat: TerrainMaterialCode,
): void {
  const minX = Math.max(0, Math.floor(x0));
  const maxX = Math.min(t.width - 1, Math.floor(x1));
  const minY = Math.max(0, Math.floor(y0));
  const maxY = Math.min(t.height - 1, Math.floor(y1));
  const w = t.width;
  for (let y = minY; y <= maxY; y++) {
    t.data.fill(mat, y * w + minX, y * w + maxX + 1);
  }
}

function fillHazardWater(t: TerrainBitmask, surfaceY: number, mat: TerrainMaterialCode): void {
  const sy = Math.max(0, Math.min(t.height - 1, Math.floor(surfaceY)));
  const w = t.width;
  for (let y = sy; y < t.height; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      if (t.data[row + x] === TERRAIN_MAT.AIR) {
        t.data[row + x] = mat;
      }
    }
  }
}

function fillIsland(
  t: TerrainBitmask,
  cx: number,
  topY: number,
  halfW: number,
  centerThickness: number,
  soilDepth: number,
  phase: number,
  includeBedrockCore = false,
): void {
  const minX = Math.max(0, Math.floor(cx - halfW));
  const maxX = Math.min(t.width - 1, Math.ceil(cx + halfW));
  const w = t.width;
  for (let x = minX; x <= maxX; x++) {
    const nx = (x - cx) / halfW; // -1..1
    const edgeFactor = Math.max(0, 1 - nx * nx);
    const wave = Math.sin(x * 0.025 + phase) * 10 + Math.cos(x * 0.06 - phase) * 4;
    const surfaceY = Math.round(topY + wave * Math.sqrt(edgeFactor) + (1 - edgeFactor) * 14);
    const depth = Math.round(centerThickness * Math.pow(edgeFactor, 0.58));
    if (depth < 2) continue;
    const bottomY = Math.min(t.height - 20, surfaceY + depth);

    for (let y = Math.max(20, surfaceY); y <= bottomY; y++) {
      const d = y - surfaceY;
      let mat: TerrainMaterialCode = TERRAIN_MAT.STONE;
      if (d < soilDepth) {
        mat = TERRAIN_MAT.SOIL;
      } else if (includeBedrockCore && Math.abs(nx) < 0.22 && d > depth - 16) {
        mat = TERRAIN_MAT.BEDROCK;
      }
      const idx = y * w + x;
      const existing = t.data[idx]!;
      // Never overwrite deep sculpted STONE/BEDROCK of an earlier island with foreground SOIL (prevents 90-degree soil-in-stone cutoffs!)
      if (mat === TERRAIN_MAT.SOIL && (existing === TERRAIN_MAT.STONE || existing === TERRAIN_MAT.BEDROCK)) {
        continue;
      }
      if (existing === TERRAIN_MAT.BEDROCK) {
        continue;
      }
      t.data[idx] = mat;
    }
  }
}

/** Organically tapered sinusoidal rock cliff buttress (replaces 90-degree rectangular fillRectMat walls). */
function fillSculptedButtress(
  t: TerrainBitmask,
  cx: number,
  topY: number,
  bottomY: number,
  topHalfW: number,
  bottomHalfW: number,
  phase: number,
  mat: TerrainMaterialCode,
  bedrockFloorY = 9999,
): void {
  const minY = Math.max(0, Math.floor(topY));
  const maxY = Math.min(t.height - 1, Math.floor(bottomY));
  const spanY = Math.max(1, maxY - minY);
  const w = t.width;
  for (let y = minY; y <= maxY; y++) {
    const ty = (y - minY) / spanY;
    const baseHalfW = topHalfW + (bottomHalfW - topHalfW) * Math.pow(ty, 0.75);
    const leftJag = Math.sin(y * 0.045 + phase) * 14 + Math.cos(y * 0.11 - phase) * 6;
    const rightJag = Math.sin(y * 0.042 + phase + 1.9) * 14 + Math.cos(y * 0.105 + phase) * 6;
    const x0 = Math.max(0, Math.round(cx - baseHalfW + leftJag));
    const x1 = Math.min(w - 1, Math.round(cx + baseHalfW + rightJag));
    const row = y * w;
    const rowMat = y >= bedrockFloorY ? TERRAIN_MAT.BEDROCK : mat;
    for (let x = x0; x <= x1; x++) {
      const cur = t.data[row + x]!;
      if (cur === TERRAIN_MAT.AIR) {
        t.data[row + x] = rowMat;
      }
    }
  }
}

/** Map 1: Skyreach Isles — 3 substantial floating sky islands over a deep void */
function buildFloatingIslands(t: TerrainBitmask, rng: Mulberry32): void {
  const p1 = rng.nextFloat(0, Math.PI * 2);
  const p2 = rng.nextFloat(0, Math.PI * 2);
  const p3 = rng.nextFloat(0, Math.PI * 2);

  // Left island (alpha spawns at x=300, 450) — hefty ~185-205px thick island (58px soil + deep stone)
  fillIsland(t, 360, 485, 245, 205, 58, p1, false);
  // Center floating plateau with oil slick
  fillIsland(t, 800, 430, 200, 165, 48, p2, false);
  // Right island (bravo spawns at x=1150, 1300)
  fillIsland(t, 1240, 485, 245, 205, 58, p3, false);

  // Substantial stepped sky stepping-stones
  fillIsland(t, 600, 565, 82, 92, 34, p1 + 1.1, false);
  fillIsland(t, 1000, 565, 82, 92, 34, p3 + 1.1, false);

  // Pre-placed elemental patches: oil pool on center island, ice patch on left/right ledges
  t.paintSurface(800, 435, 58, TERRAIN_MAT.OIL_SURFACE);
  t.paintSurface(470, 495, 44, TERRAIN_MAT.ICE_SURFACE);
  t.paintSurface(1130, 495, 44, TERRAIN_MAT.ICE_SURFACE);
}

/** Map 2: Twin Citadels — tall flanking stone keeps over a flooded river valley */
function buildTwinTowers(t: TerrainBitmask, rng: Mulberry32): void {
  const phase = rng.nextFloat(0, Math.PI * 2);

  // Left citadel tower + upper parapet (~175px thick keep resting on sculpted stone & bedrock bastion)
  fillIsland(t, 320, 415, 225, 175, 46, phase, false);
  fillSculptedButtress(t, 265, 505, 899, 132, 168, phase, TERRAIN_MAT.STONE, 845);

  // Right citadel tower + upper parapet
  fillIsland(t, 1280, 415, 225, 175, 46, phase + 2.0, false);
  fillSculptedButtress(t, 1335, 505, 899, 132, 168, phase + 2.0, TERRAIN_MAT.STONE, 845);

  // Frozen central viaduct spanning the flooded valley
  fillIsland(t, 800, 545, 255, 96, 36, phase + 0.7, false);
  t.paintSurface(800, 548, 95, TERRAIN_MAT.ICE_SURFACE);

  // Flooded valley water hazard (ideal for Water+Lightning chains and pitfall KOs)
  fillHazardWater(t, 775, TERRAIN_MAT.WATER_HAZARD);
}

/** Map 3: Molten Cavern — volcanic ceiling, lava sea below, thick basalt shelves & oil veins */
function buildDestructibleCavern(t: TerrainBitmask, rng: Mulberry32): void {
  const phase = rng.nextFloat(0, Math.PI * 2);
  const w = t.width;

  // Destructible cavern roof with stalactites (open center chimney for high arcs)
  for (let x = 0; x < w; x++) {
    const centerGap = Math.abs(x - 800) / 360;
    if (centerGap < 0.55) continue;
    const roofBottom = Math.round(
      92 +
        Math.min(1, (centerGap - 0.55) * 1.4) * 78 +
        Math.sin(x * 0.04 + phase) * 18 +
        Math.cos(x * 0.09) * 10,
    );
    for (let y = 0; y < roofBottom; y++) {
      t.data[y * w + x] = y < 22 ? TERRAIN_MAT.BEDROCK : y < roofBottom - 20 ? TERRAIN_MAT.STONE : TERRAIN_MAT.SOIL;
    }
  }

  // Thick left volcanic shelf, center basalt arch, and right volcanic shelf above magma
  fillIsland(t, 360, 545, 250, 175, 50, phase, false);
  fillIsland(t, 800, 590, 205, 130, 42, phase + 1.4, false);
  fillIsland(t, 1240, 545, 250, 175, 50, phase + 2.8, false);

  // Rich volcanic oil pools ready for Fire ignition
  t.paintSurface(440, 550, 56, TERRAIN_MAT.OIL_SURFACE);
  t.paintSurface(800, 595, 68, TERRAIN_MAT.OIL_SURFACE);
  t.paintSurface(1160, 550, 56, TERRAIN_MAT.OIL_SURFACE);

  // Magma floor hazard
  fillHazardWater(t, 805, TERRAIN_MAT.LAVA_HAZARD);
}

/** Map 4: Gale Gorge Bridge — signature destructible canyon span above roaring river */
function buildNarrowBridge(t: TerrainBitmask, rng: Mulberry32): void {
  const phase = rng.nextFloat(0, Math.PI * 2);
  const w = t.width;

  // Solid left & right canyon abutments with bedrock footings
  fillRectMat(t, 0, 520, 240, 899, TERRAIN_MAT.STONE);
  fillRectMat(t, 0, 495, 240, 535, TERRAIN_MAT.SOIL);
  fillRectMat(t, 0, 820, 195, 899, TERRAIN_MAT.BEDROCK);

  fillRectMat(t, 1360, 520, 1599, 899, TERRAIN_MAT.STONE);
  fillRectMat(t, 1360, 495, 1599, 535, TERRAIN_MAT.SOIL);
  fillRectMat(t, 1405, 820, 1599, 899, TERRAIN_MAT.BEDROCK);

  // Sweeping destructible bridge across x = 190 .. 1410 (68..90px thick — still prime for pitfall plays!)
  for (let x = 190; x <= 1410; x++) {
    const u = (x - 800) / 610; // -1..1
    const arch = Math.round(520 + (1 - u * u) * 30 + Math.sin(x * 0.02 + phase) * 8);
    const thickness = Math.round(68 + Math.abs(u) * 22);
    for (let y = arch; y < arch + thickness; y++) {
      if (y < t.height) {
        t.data[y * w + x] = y - arch < 28 ? TERRAIN_MAT.SOIL : TERRAIN_MAT.STONE;
      }
    }
  }

  // Two destructible stone support piers
  fillRectMat(t, 555, 560, 605, 780, TERRAIN_MAT.STONE);
  fillRectMat(t, 995, 560, 1045, 780, TERRAIN_MAT.STONE);

  // Oil slick near bridge center
  t.paintSurface(800, 555, 62, TERRAIN_MAT.OIL_SURFACE);

  // Roaring gorge river below
  fillHazardWater(t, 770, TERRAIN_MAT.WATER_HAZARD);
}

/** Map 5: Ironclad Bastion — 3-level fortified citadel with BEDROCK pillars, ice & oil */
function buildMultiTierFortress(t: TerrainBitmask, rng: Mulberry32): void {
  const phase = rng.nextFloat(0, Math.PI * 2);

  // Upper battlements (left & right, ~118px thick — clean clearance above mid-tier decks)
  fillIsland(t, 295, 455, 168, 118, 36, phase, false);
  fillIsland(t, 1305, 455, 168, 118, 36, phase + 1.2, false);

  // Mid-tier assault decks (~120px thick, clear vertical drop for spawns at x=470 / 1130)
  fillIsland(t, 515, 585, 170, 120, 38, phase + 0.5, false);
  fillIsland(t, 1085, 585, 170, 120, 38, phase + 2.1, false);

  // Lower central courtyard (~135px thick, anchored on center bedrock pillar)
  fillIsland(t, 800, 645, 230, 135, 44, phase + 0.9, true);

  // Sculpted natural basalt/bedrock fortress support columns beneath tiers (zero flat black MS-Paint boxes)
  fillSculptedButtress(t, 230, 520, 899, 34, 52, phase + 0.3, TERRAIN_MAT.STONE, 835);
  fillSculptedButtress(t, 1370, 520, 899, 34, 52, phase + 1.6, TERRAIN_MAT.STONE, 835);
  fillSculptedButtress(t, 800, 720, 899, 44, 62, phase + 0.9, TERRAIN_MAT.STONE, 835);

  // Elemental zones: ice on upper flanks, oil in central courtyard
  t.paintSurface(340, 460, 44, TERRAIN_MAT.ICE_SURFACE);
  t.paintSurface(1260, 460, 44, TERRAIN_MAT.ICE_SURFACE);
  t.paintSurface(800, 650, 72, TERRAIN_MAT.OIL_SURFACE);

  // Moat water hazard
  fillHazardWater(t, 810, TERRAIN_MAT.WATER_HAZARD);
}

/** Map 6: Sunlit Valley — deep continuous rolling emerald hills anchored on solid bedrock */
function buildEmeraldValley(t: TerrainBitmask, rng: Mulberry32): void {
  const phase = rng.nextFloat(0, Math.PI * 2);
  const w = t.width;

  for (let x = 0; x < w; x++) {
    const nx = (x - 800) / 800; // -1..1
    // Flanking gentle hillsides peaking around x=260 and x=1340, dipping into a wide central meadow
    const hillProfile = Math.cos(nx * Math.PI * 1.15) * 58; // +58 at center (lower y=580), -58 at flanks (higher y=464)
    const gentleRoll =
      Math.sin(x * 0.014 + phase) * 16 + Math.cos(x * 0.032 - phase * 0.7) * 7;
    const surfaceY = Math.max(410, Math.min(620, Math.round(522 + hillProfile + gentleRoll)));

    for (let y = surfaceY; y < t.height; y++) {
      const d = y - surfaceY;
      let mat: TerrainMaterialCode = TERRAIN_MAT.STONE;
      if (d < 68) {
        mat = TERRAIN_MAT.SOIL;
      } else if (y >= 852) {
        mat = TERRAIN_MAT.BEDROCK;
      }
      t.data[y * w + x] = mat;
    }
  }

  // Central valley oil patch + hillside frost patches
  t.paintSurface(800, 580, 62, TERRAIN_MAT.OIL_SURFACE);
  t.paintSurface(570, 520, 40, TERRAIN_MAT.ICE_SURFACE);
  t.paintSurface(1030, 520, 40, TERRAIN_MAT.ICE_SURFACE);
}

/** Map 7: Frostpeak Glacier — twin icy forts split by a towering central alpine ridge */
function buildFrostpeakGlacier(t: TerrainBitmask, rng: Mulberry32): void {
  const p1 = rng.nextFloat(0, Math.PI * 2);
  const p2 = rng.nextFloat(0, Math.PI * 2);

  // Left & Right thick glacial fortresses with sculpted outer ice-stone cliff footings
  fillIsland(t, 315, 435, 245, 225, 56, p1, false);
  fillSculptedButtress(t, 185, 540, 899, 102, 134, p1, TERRAIN_MAT.STONE, 845);

  fillIsland(t, 1285, 435, 245, 225, 56, p1 + 1.8, false);
  fillSculptedButtress(t, 1415, 540, 899, 102, 134, p1 + 1.8, TERRAIN_MAT.STONE, 845);

  // Towering central snow-capped glacier peak rewarding high 65°+ arcs
  fillIsland(t, 800, 345, 210, 275, 64, p2, true);

  // Glacial ice shelves on crests & central peak
  t.paintSurface(425, 445, 64, TERRAIN_MAT.ICE_SURFACE);
  t.paintSurface(800, 355, 92, TERRAIN_MAT.ICE_SURFACE);
  t.paintSurface(1175, 445, 64, TERRAIN_MAT.ICE_SURFACE);

  // Deep glacial fjord water below
  fillHazardWater(t, 800, TERRAIN_MAT.WATER_HAZARD);
}

/** Map 8: Sunken Colosseum — stepped ancient amphitheater with destructible marble pillars */
function buildSunkenColosseum(t: TerrainBitmask, rng: Mulberry32): void {
  const phase = rng.nextFloat(0, Math.PI * 2);
  const w = t.width;

  // Stepped left & right stone grandstands anchored to bedrock
  for (let x = 0; x < w; x++) {
    const distCenter = Math.abs(x - 800);
    if (distCenter >= 295) {
      const wave = Math.round(Math.sin(x * 0.03 + phase) * 5);
      const topY = distCenter >= 470 ? 450 + wave : 525 + wave;
      for (let y = topY; y < t.height; y++) {
        const d = y - topY;
        let mat: TerrainMaterialCode = TERRAIN_MAT.STONE;
        if (d < 48) mat = TERRAIN_MAT.SOIL;
        else if (y >= 845) mat = TERRAIN_MAT.BEDROCK;
        t.data[y * w + x] = mat;
      }
    }
  }

  // Wide central sunken sand arena above flooded catacomb moat
  fillIsland(t, 800, 605, 315, 185, 56, phase + 0.9, false);

  // Two tall destructible ancient stone columns shielding the arena floor
  fillRectMat(t, 640, 425, 688, 635, TERRAIN_MAT.STONE);
  fillRectMat(t, 632, 415, 696, 434, TERRAIN_MAT.SOIL);
  fillRectMat(t, 912, 425, 960, 635, TERRAIN_MAT.STONE);
  fillRectMat(t, 904, 415, 968, 434, TERRAIN_MAT.SOIL);

  // Central arena oil pit
  t.paintSurface(800, 610, 74, TERRAIN_MAT.OIL_SURFACE);

  // Flooded catacomb moat
  fillHazardWater(t, 825, TERRAIN_MAT.WATER_HAZARD);
}

/** Map 9: Obsidian Caldera — open-sky volcanic cliffs & basalt bastions over molten magma */
function buildObsidianCrater(t: TerrainBitmask, rng: Mulberry32): void {
  const p1 = rng.nextFloat(0, Math.PI * 2);
  const p2 = rng.nextFloat(0, Math.PI * 2);

  // Jagged left & right obsidian rim cliffs (~235px thick)
  fillIsland(t, 260, 445, 225, 235, 52, p1, false);
  fillIsland(t, 1340, 445, 225, 235, 52, p1 + 2.2, false);

  // Mid-field stepped basalt defense bastions (2v2 inner spawns at x=570 / 1030)
  fillIsland(t, 565, 550, 140, 165, 44, p2, false);
  fillIsland(t, 1035, 550, 140, 165, 44, p2 + 1.5, false);

  // Central volcanic obsidian spire soaked in oil
  fillIsland(t, 800, 470, 145, 215, 48, p1 + 0.8, true);

  // Ignitable oil veins on spire and basalt bastions
  t.paintSurface(800, 478, 68, TERRAIN_MAT.OIL_SURFACE);
  t.paintSurface(565, 556, 48, TERRAIN_MAT.OIL_SURFACE);
  t.paintSurface(1035, 556, 48, TERRAIN_MAT.OIL_SURFACE);

  // Molten magma caldera floor
  fillHazardWater(t, 805, TERRAIN_MAT.LAVA_HAZARD);
}

/** Map 10: Bramble Hollow (Act I Story) — sturdy sunlit meadow banks & central creek bridge */
function buildBrambleHollow(t: TerrainBitmask, rng: Mulberry32): void {
  const phase = rng.nextFloat(0, Math.PI * 2);
  const w = t.width;

  // Continuous solid woodland hills on left & right with a smooth meadow dip in the center
  for (let x = 0; x < w; x++) {
    const nx = (x - 800) / 800; // -1..1
    const creekDip = Math.exp(-Math.pow((x - 800) / 170, 2)) * 46;
    const hillSlope = (1 - Math.abs(nx)) * 32;
    const wave = Math.sin(x * 0.015 + phase) * 11 + Math.cos(x * 0.036 - phase) * 4;
    const surfaceY = Math.round(472 + hillSlope + creekDip + wave);

    for (let y = surfaceY; y < t.height; y++) {
      const d = y - surfaceY;
      let mat: TerrainMaterialCode = TERRAIN_MAT.STONE;
      if (d < 74) mat = TERRAIN_MAT.SOIL;
      else if (y >= 852) mat = TERRAIN_MAT.BEDROCK;
      t.data[y * w + x] = mat;
    }
  }

  // Oil training patch in the valley dip for elemental barrel practice
  t.paintSurface(800, 550, 56, TERRAIN_MAT.OIL_SURFACE);
  fillHazardWater(t, 820, TERRAIN_MAT.WATER_HAZARD);
}

/** Map 11: Whispering Mire (Act II Story) — twin ancient temple ruins over bioluminescent alchemy lagoon */
function buildWhisperingMire(t: TerrainBitmask, rng: Mulberry32): void {
  const p1 = rng.nextFloat(0, Math.PI * 2);
  const p2 = rng.nextFloat(0, Math.PI * 2);

  // Thick mossy left & right temple ruin banks (~220px thick + stone footings; cleanly separated from inner islands)
  fillIsland(t, 275, 455, 200, 220, 54, p1, false);
  fillRectMat(t, 120, 580, 290, 865, TERRAIN_MAT.STONE);
  fillRectMat(t, 120, 845, 290, 899, TERRAIN_MAT.BEDROCK);

  fillIsland(t, 1325, 455, 200, 220, 54, p1 + 1.8, false);
  fillRectMat(t, 1310, 580, 1480, 865, TERRAIN_MAT.STONE);
  fillRectMat(t, 1310, 845, 1480, 899, TERRAIN_MAT.BEDROCK);

  // Mid-marsh stepping islands (inner 2v2 spawns at x=540, 1060) & central sunken altar
  fillIsland(t, 540, 525, 140, 165, 46, p2, false);
  fillIsland(t, 1060, 525, 140, 165, 46, p2 + 1.2, false);
  fillIsland(t, 800, 565, 145, 140, 44, p1 + 0.9, false);

  // Generous alchemy oil & frost patches for Act II elemental reaction lessons!
  t.paintSurface(800, 570, 72, TERRAIN_MAT.OIL_SURFACE);
  t.paintSurface(535, 530, 55, TERRAIN_MAT.OIL_SURFACE);
  t.paintSurface(1065, 530, 55, TERRAIN_MAT.OIL_SURFACE);
  t.paintSurface(1260, 462, 52, TERRAIN_MAT.ICE_SURFACE);

  fillHazardWater(t, 785, TERRAIN_MAT.WATER_HAZARD);
}

/** Map 12: Shadow Spire (Act III Story) — high-wind arcane obsidian cliffs & floating rune spire */
function buildShadowSpire(t: TerrainBitmask, rng: Mulberry32): void {
  const p1 = rng.nextFloat(0, Math.PI * 2);
  const p2 = rng.nextFloat(0, Math.PI * 2);

  // Towering obsidian bastion plateaus on left & right (~215px thick)
  fillIsland(t, 265, 435, 195, 215, 48, p1, false);
  fillIsland(t, 1335, 435, 195, 215, 48, p1 + 2.1, false);

  // Stepped mid-abyss rune ledges (2v2 inner spawns x=540, 1060)
  fillIsland(t, 540, 515, 136, 165, 42, p2, false);
  fillIsland(t, 1060, 515, 136, 165, 42, p2 + 1.6, false);

  // Floating central arcane spire blocking low flat shots (rewards 65°+ high arcs & bunker busters!)
  fillIsland(t, 800, 365, 125, 235, 44, p1 + 0.7, true);
  t.paintSurface(800, 372, 62, TERRAIN_MAT.ICE_SURFACE);
  t.paintSurface(1070, 520, 50, TERRAIN_MAT.OIL_SURFACE);
}

/** Map 13: Sovereign Citadel (Act IV Finale) — imperial multi-tiered golden fortress summit */
function buildSovereignCitadel(t: TerrainBitmask, rng: Mulberry32): void {
  const phase = rng.nextFloat(0, Math.PI * 2);

  // Grand upper left & right imperial battlements anchored on solid stone keeps
  fillIsland(t, 260, 430, 195, 195, 46, phase, false);
  fillRectMat(t, 95, 535, 340, 865, TERRAIN_MAT.STONE);
  fillRectMat(t, 95, 845, 340, 899, TERRAIN_MAT.BEDROCK);

  fillIsland(t, 1340, 430, 195, 195, 46, phase + 2.0, false);
  fillRectMat(t, 1260, 535, 1505, 865, TERRAIN_MAT.STONE);
  fillRectMat(t, 1260, 845, 1505, 899, TERRAIN_MAT.BEDROCK);

  // Inner courtyard bastions (spawns at x=530, 1070) + central royal bridge keep
  fillIsland(t, 530, 520, 145, 175, 46, phase + 0.8, false);
  fillIsland(t, 1070, 520, 145, 175, 46, phase + 2.6, false);
  fillIsland(t, 800, 575, 195, 165, 50, phase + 1.4, true);

  // Elemental tactical zones on the royal court
  t.paintSurface(800, 580, 68, TERRAIN_MAT.OIL_SURFACE);
  t.paintSurface(515, 526, 46, TERRAIN_MAT.ICE_SURFACE);
  t.paintSurface(1085, 526, 46, TERRAIN_MAT.ICE_SURFACE);

  // Royal citadel moat
  fillHazardWater(t, 810, TERRAIN_MAT.WATER_HAZARD);
}

/** Map 14: North Pole Citadel — snowy Christmas toy-forge bastions & frosted central viaduct */
function buildNorthPoleCitadel(t: TerrainBitmask, rng: Mulberry32): void {
  const phase = rng.nextFloat(0, Math.PI * 2);

  // Left & Right sturdy snow-crowned Christmas fortress keeps resting on thick stone + bedrock piers
  fillIsland(t, 270, 440, 205, 210, 52, phase, false);
  fillRectMat(t, 100, 545, 345, 865, TERRAIN_MAT.STONE);
  fillRectMat(t, 100, 842, 345, 899, TERRAIN_MAT.BEDROCK);

  fillIsland(t, 1330, 440, 205, 210, 52, phase + 1.9, false);
  fillRectMat(t, 1255, 545, 1500, 865, TERRAIN_MAT.STONE);
  fillRectMat(t, 1255, 842, 1500, 899, TERRAIN_MAT.BEDROCK);

  // Inner snowy workshop ledges (2v2 inner spawns at x=525 / x=1075)
  fillIsland(t, 525, 515, 152, 180, 48, phase + 0.7, false);
  fillIsland(t, 1075, 515, 152, 180, 48, phase + 2.4, false);

  // Central frosted holiday viaduct spanning the arctic moat
  fillIsland(t, 800, 560, 215, 145, 44, phase + 1.2, true);

  // Signature icy snow drifts & warm festive lantern oil patch at center
  t.paintSurface(525, 520, 62, TERRAIN_MAT.ICE_SURFACE);
  t.paintSurface(1075, 520, 62, TERRAIN_MAT.ICE_SURFACE);
  t.paintSurface(800, 566, 70, TERRAIN_MAT.OIL_SURFACE);
  t.paintSurface(340, 448, 48, TERRAIN_MAT.ICE_SURFACE);
  t.paintSurface(1260, 448, 48, TERRAIN_MAT.ICE_SURFACE);

  // Arctic moat water hazard below
  fillHazardWater(t, 808, TERRAIN_MAT.WATER_HAZARD);
}
