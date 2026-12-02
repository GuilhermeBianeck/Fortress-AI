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
    const depth = Math.max(14, Math.round(centerThickness * Math.pow(edgeFactor, 0.62)));
    const bottomY = Math.min(t.height - 20, surfaceY + depth);

    for (let y = Math.max(20, surfaceY); y <= bottomY; y++) {
      const d = y - surfaceY;
      let mat: TerrainMaterialCode = TERRAIN_MAT.STONE;
      if (d < soilDepth) {
        mat = TERRAIN_MAT.SOIL;
      } else if (includeBedrockCore && Math.abs(nx) < 0.22 && d > depth - 16) {
        mat = TERRAIN_MAT.BEDROCK;
      }
      t.data[y * w + x] = mat;
    }
  }
}

/** Map 1: Skyreach Isles — 3 suspended islands over open void for pitfall & high-angle skill */
function buildFloatingIslands(t: TerrainBitmask, rng: Mulberry32): void {
  const p1 = rng.nextFloat(0, Math.PI * 2);
  const p2 = rng.nextFloat(0, Math.PI * 2);
  const p3 = rng.nextFloat(0, Math.PI * 2);

  // Left island (alpha spawns at x=300, 450) — destructible perches (~56-74px thick)
  fillIsland(t, 360, 495, 225, 76, 30, p1, false);
  // Center floating plateau with oil slick
  fillIsland(t, 800, 425, 185, 68, 28, p2, false);
  // Right island (bravo spawns at x=1150, 1300)
  fillIsland(t, 1240, 495, 225, 76, 30, p3, false);

  // Small stepped sky stepping-stones
  fillIsland(t, 600, 565, 72, 42, 22, p1 + 1.1, false);
  fillIsland(t, 1000, 565, 72, 42, 22, p3 + 1.1, false);

  // Pre-placed elemental patches: oil pool on center island, ice patch on left/right ledges
  t.paintSurface(800, 430, 58, TERRAIN_MAT.OIL_SURFACE);
  t.paintSurface(460, 505, 42, TERRAIN_MAT.ICE_SURFACE);
  t.paintSurface(1140, 505, 42, TERRAIN_MAT.ICE_SURFACE);
}

/** Map 2: Twin Citadels — tall flanking stone keeps over a flooded river valley */
function buildTwinTowers(t: TerrainBitmask, rng: Mulberry32): void {
  const phase = rng.nextFloat(0, Math.PI * 2);

  // Left citadel tower + upper parapet (destructible ~68px deck over stone pillars)
  fillIsland(t, 320, 410, 210, 82, 26, phase, false);
  fillRectMat(t, 150, 480, 220, 860, TERRAIN_MAT.STONE);
  fillRectMat(t, 160, 835, 210, 899, TERRAIN_MAT.BEDROCK);

  // Right citadel tower + upper parapet
  fillIsland(t, 1280, 410, 210, 82, 26, phase + 2.0, false);
  fillRectMat(t, 1380, 480, 1450, 860, TERRAIN_MAT.STONE);
  fillRectMat(t, 1390, 835, 1440, 899, TERRAIN_MAT.BEDROCK);

  // Narrow frozen central viaduct spanning the flooded valley
  fillIsland(t, 800, 540, 250, 52, 24, phase + 0.7, false);
  t.paintSurface(800, 544, 95, TERRAIN_MAT.ICE_SURFACE);

  // Flooded valley water hazard (ideal for Water+Lightning chains and pitfall KOs)
  fillHazardWater(t, 765, TERRAIN_MAT.WATER_HAZARD);
}

/** Map 3: Molten Cavern — volcanic ceiling, lava sea below, rich oil veins */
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

  // Left volcanic shelf, center basalt arch, right volcanic shelf
  fillIsland(t, 360, 565, 235, 72, 28, phase, false);
  fillIsland(t, 800, 610, 195, 58, 26, phase + 1.4, false);
  fillIsland(t, 1240, 565, 235, 72, 28, phase + 2.8, false);

  // Rich volcanic oil pools ready for Fire ignition
  t.paintSurface(440, 570, 56, TERRAIN_MAT.OIL_SURFACE);
  t.paintSurface(800, 614, 68, TERRAIN_MAT.OIL_SURFACE);
  t.paintSurface(1160, 570, 56, TERRAIN_MAT.OIL_SURFACE);

  // Magma floor hazard
  fillHazardWater(t, 795, TERRAIN_MAT.LAVA_HAZARD);
}

/** Map 4: Gale Gorge Bridge — razor-thin destructible canyon span above roaring river */
function buildNarrowBridge(t: TerrainBitmask, rng: Mulberry32): void {
  const phase = rng.nextFloat(0, Math.PI * 2);
  const w = t.width;

  // Solid left & right canyon abutments with bedrock footings
  fillRectMat(t, 0, 520, 225, 899, TERRAIN_MAT.STONE);
  fillRectMat(t, 0, 500, 225, 535, TERRAIN_MAT.SOIL);
  fillRectMat(t, 0, 820, 180, 899, TERRAIN_MAT.BEDROCK);

  fillRectMat(t, 1375, 520, 1599, 899, TERRAIN_MAT.STONE);
  fillRectMat(t, 1375, 500, 1599, 535, TERRAIN_MAT.SOIL);
  fillRectMat(t, 1420, 820, 1599, 899, TERRAIN_MAT.BEDROCK);

  // Sweeping thin destructible bridge across x = 190 .. 1410 (thickness 44..58px!)
  for (let x = 190; x <= 1410; x++) {
    const u = (x - 800) / 610; // -1..1
    const arch = Math.round(525 + (1 - u * u) * 32 + Math.sin(x * 0.02 + phase) * 8);
    const thickness = Math.round(44 + Math.abs(u) * 18);
    for (let y = arch; y < arch + thickness; y++) {
      if (y < t.height) {
        t.data[y * w + x] = y - arch < 20 ? TERRAIN_MAT.SOIL : TERRAIN_MAT.STONE;
      }
    }
  }

  // Two slender destructible stone support piers
  fillRectMat(t, 560, 560, 600, 775, TERRAIN_MAT.STONE);
  fillRectMat(t, 1000, 560, 1040, 775, TERRAIN_MAT.STONE);

  // Oil slick near bridge center
  t.paintSurface(800, 560, 62, TERRAIN_MAT.OIL_SURFACE);

  // Roaring gorge river below
  fillHazardWater(t, 760, TERRAIN_MAT.WATER_HAZARD);
}

/** Map 5: Ironclad Bastion — 3-level fortress with indestructible BEDROCK pillars, ice & oil */
function buildMultiTierFortress(t: TerrainBitmask, rng: Mulberry32): void {
  const phase = rng.nextFloat(0, Math.PI * 2);

  // Indestructible BEDROCK structural pillars supporting the fortress tiers
  fillRectMat(t, 200, 480, 236, 899, TERRAIN_MAT.BEDROCK);
  fillRectMat(t, 1364, 480, 1400, 899, TERRAIN_MAT.BEDROCK);
  fillRectMat(t, 782, 650, 818, 899, TERRAIN_MAT.BEDROCK);

  // Upper battlements (left & right, ~60px thick)
  fillIsland(t, 300, 455, 175, 62, 24, phase, false);
  fillIsland(t, 1300, 455, 175, 62, 24, phase + 1.2, false);

  // Mid-tier assault decks
  fillIsland(t, 510, 585, 165, 58, 26, phase + 0.5, false);
  fillIsland(t, 1090, 585, 165, 58, 26, phase + 2.1, false);

  // Lower central courtyard anchored on center bedrock pillar
  fillIsland(t, 800, 645, 225, 66, 28, phase + 0.9, true);

  // Elemental zones: ice on upper flanks, oil in central courtyard
  t.paintSurface(340, 460, 44, TERRAIN_MAT.ICE_SURFACE);
  t.paintSurface(1260, 460, 44, TERRAIN_MAT.ICE_SURFACE);
  t.paintSurface(800, 650, 72, TERRAIN_MAT.OIL_SURFACE);

  // Moat water hazard
  fillHazardWater(t, 805, TERRAIN_MAT.WATER_HAZARD);
}
