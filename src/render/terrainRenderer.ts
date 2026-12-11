// Offscreen Dirty-Rect Terrain Canvas Renderer.
// Renders pure Uint8Array terrain bitmask using hand-painted battle-v5 earth, stone, and grass
// textures with per-biome atmospheric grading, dark ink edges, and charred crater scorch rims.

import { TERRAIN_MAT, WORLD_HEIGHT, WORLD_WIDTH } from '@shared/constants';
import type { DirtyRect, MapId } from '@shared/types';
import { getMapConfig, TerrainBitmask, isSolidMaterial } from '@core/index';
import type { LoadedAssets } from './assetLoader';

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

interface BiomeGrade {
  earthTint: [number, number, number];
  earthMix: number;
  grassTint: [number, number, number];
  grassMix: number;
  stoneTint: [number, number, number];
  stoneMix: number;
}

const BIOME_GRADES: Record<MapId, BiomeGrade> = {
  floating_islands: {
    earthTint: [148, 102, 62],
    earthMix: 0.06,
    grassTint: [88, 178, 56],
    grassMix: 0.04,
    stoneTint: [142, 146, 152],
    stoneMix: 0.08,
  },
  twin_towers: {
    earthTint: [158, 118, 72],
    earthMix: 0.12,
    grassTint: [112, 178, 62],
    grassMix: 0.12,
    stoneTint: [168, 156, 134],
    stoneMix: 0.18,
  },
  destructible_cavern: {
    earthTint: [78, 44, 34],
    earthMix: 0.44,
    grassTint: [168, 88, 42],
    grassMix: 0.58,
    stoneTint: [92, 64, 58],
    stoneMix: 0.34,
  },
  narrow_bridge: {
    earthTint: [108, 136, 166],
    earthMix: 0.36,
    grassTint: [220, 240, 254],
    grassMix: 0.65,
    stoneTint: [162, 194, 220],
    stoneMix: 0.28,
  },
  multi_tier_fortress: {
    earthTint: [118, 94, 68],
    earthMix: 0.18,
    grassTint: [104, 154, 68],
    grassMix: 0.2,
    stoneTint: [146, 138, 126],
    stoneMix: 0.15,
  },
  emerald_valley: {
    earthTint: [136, 94, 54],
    earthMix: 0.1,
    grassTint: [76, 188, 66],
    grassMix: 0.16,
    stoneTint: [138, 148, 156],
    stoneMix: 0.1,
  },
  frostpeak_glacier: {
    earthTint: [96, 134, 174],
    earthMix: 0.42,
    grassTint: [216, 244, 255],
    grassMix: 0.72,
    stoneTint: [168, 206, 234],
    stoneMix: 0.36,
  },
  sunken_colosseum: {
    earthTint: [166, 118, 64],
    earthMix: 0.32,
    grassTint: [212, 168, 98],
    grassMix: 0.56,
    stoneTint: [204, 188, 162],
    stoneMix: 0.34,
  },
  obsidian_crater: {
    earthTint: [72, 38, 34],
    earthMix: 0.48,
    grassTint: [178, 78, 42],
    grassMix: 0.62,
    stoneTint: [82, 68, 80],
    stoneMix: 0.4,
  },
  bramble_hollow: {
    earthTint: [132, 90, 52],
    earthMix: 0.1,
    grassTint: [82, 182, 64],
    grassMix: 0.14,
    stoneTint: [144, 140, 128],
    stoneMix: 0.12,
  },
  whispering_mire: {
    earthTint: [54, 84, 76],
    earthMix: 0.42,
    grassTint: [52, 178, 134],
    grassMix: 0.56,
    stoneTint: [94, 122, 116],
    stoneMix: 0.34,
  },
  shadow_spire: {
    earthTint: [64, 46, 98],
    earthMix: 0.48,
    grassTint: [138, 88, 212],
    grassMix: 0.6,
    stoneTint: [98, 88, 128],
    stoneMix: 0.38,
  },
  sovereign_citadel: {
    earthTint: [148, 106, 56],
    earthMix: 0.24,
    grassTint: [216, 172, 88],
    grassMix: 0.46,
    stoneTint: [192, 180, 152],
    stoneMix: 0.28,
  },
  north_pole_citadel: {
    earthTint: [110, 146, 184],
    earthMix: 0.4,
    grassTint: [232, 248, 255],
    grassMix: 0.78,
    stoneTint: [176, 210, 238],
    stoneMix: 0.34,
  },
};

function lerpChannel(a: number, b: number, t: number): number {
  return Math.round(a + (b - a) * t);
}

/** Seamless mirror-folded UV coordinate (0..size-1..0) so non-tileable painted textures never wrap with 90-degree seams. */
function mirrorFold(coord: number, size: number): number {
  if (size <= 1) return 0;
  const period = (size - 1) * 2;
  const m = ((coord % period) + period) % period;
  return m < size ? m : period - m;
}

export class TerrainRenderer {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private mapId: MapId = 'floating_islands';
  private assets: LoadedAssets | null = null;
  private scorchMask: Uint8Array;
  private initialTopY: Int16Array;
  private lastTerrainVersion = -1;

  // Exposed telemetry metric for QA/Playwright dirty-rect verification
  dirtyRectUpdateCount = 0;

  constructor(width = WORLD_WIDTH, height = WORLD_HEIGHT) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = width;
    this.canvas.height = height;
    const ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Failed to create offscreen terrain 2D context');
    this.ctx = ctx;
    this.scorchMask = new Uint8Array(width * height);
    this.initialTopY = new Int16Array(width).fill(-1);
  }

  private recordInitialTopSurface(terrain: TerrainBitmask): void {
    const tw = terrain.width;
    const th = terrain.height;
    const tData = terrain.data;
    for (let wx = 0; wx < tw; wx++) {
      let top = -1;
      for (let sy = 0; sy < th; sy++) {
        if (isSolidMaterial(tData[sy * tw + wx]!)) {
          top = sy;
          break;
        }
      }
      this.initialTopY[wx] = top;
    }
  }

  bindMap(mapId: MapId, assets: LoadedAssets, terrain: TerrainBitmask): void {
    this.mapId = mapId;
    this.assets = assets;
    this.scorchMask.fill(0);
    this.recordInitialTopSurface(terrain);
    this.dirtyRectUpdateCount = 0;
    this.bakeRegion(terrain, { x: 0, y: 0, width: terrain.width, height: terrain.height });
    this.lastTerrainVersion = terrain.getVersion();
  }

  /** Marks charred crater rim pixels around (cx, cy, radius) and incrementally re-bakes ONLY dirtyRect! */
  applyCarveUpdate(
    terrain: TerrainBitmask,
    cx: number,
    cy: number,
    radius: number,
    dirtyRect: DirtyRect,
    scorchRim: boolean,
  ): void {
    const pad = scorchRim ? 14 : 6;
    const x0 = Math.max(0, Math.floor(dirtyRect.x - pad));
    const y0 = Math.max(0, Math.floor(dirtyRect.y - pad));
    const x1 = Math.min(terrain.width - 1, Math.ceil(dirtyRect.x + dirtyRect.width + pad));
    const y1 = Math.min(terrain.height - 1, Math.ceil(dirtyRect.y + dirtyRect.height + pad));

    if (scorchRim && radius > 0) {
      const innerR = Math.max(1, radius - 3);
      const outerR = radius + 9;
      const innerSq = innerR * innerR;
      const outerSq = outerR * outerR;
      const w = terrain.width;
      for (let y = y0; y <= y1; y++) {
        const dy = y - cy;
        const row = y * w;
        for (let x = x0; x <= x1; x++) {
          const dx = x - cx;
          const dSq = dx * dx + dy * dy;
          if (dSq >= innerSq && dSq <= outerSq && isSolidMaterial(terrain.data[row + x]!)) {
            this.scorchMask[row + x] = 1;
          }
        }
      }
    }

    // Bake full vertical column strip [x0..x1] across [0..terrain.height] so zero horizontal dirty-rect strata seams can ever appear below craters!
    this.bakeRegion(terrain, {
      x: x0,
      y: 0,
      width: Math.max(1, x1 - x0 + 1),
      height: terrain.height,
    });
    this.lastTerrainVersion = terrain.getVersion();
    this.dirtyRectUpdateCount++;
  }

  /** Fallback full resync if terrain was replaced wholesale (e.g. WebSocket STATE_SNAPSHOT reload). */
  syncIfReplaced(terrain: TerrainBitmask): void {
    if (terrain.getVersion() !== this.lastTerrainVersion) {
      this.scorchMask.fill(0);
      this.recordInitialTopSurface(terrain);
      this.bakeRegion(terrain, { x: 0, y: 0, width: terrain.width, height: terrain.height });
      this.lastTerrainVersion = terrain.getVersion();
      this.dirtyRectUpdateCount++;
    }
  }

  private bakeRegion(terrain: TerrainBitmask, rect: DirtyRect): void {
    const rx = Math.max(0, Math.floor(rect.x));
    const ry = Math.max(0, Math.floor(rect.y));
    const rw = Math.min(terrain.width - rx, Math.ceil(rect.width));
    const rh = Math.min(terrain.height - ry, Math.ceil(rect.height));
    if (rw <= 0 || rh <= 0) return;

    const imgData = this.ctx.createImageData(rw, rh);
    const out = imgData.data;
    const tData = terrain.data;
    const tw = terrain.width;
    const th = terrain.height;

    const mapCfg = getMapConfig(this.mapId);
    const grade = BIOME_GRADES[this.mapId] ?? BIOME_GRADES.floating_islands;
    const soilTopRgb = hexToRgb(mapCfg.palette.soilTop);
    const soilDeepRgb = hexToRgb(mapCfg.palette.soilDeep);
    const stoneLightRgb = hexToRgb(mapCfg.palette.stoneLight);
    const bedrockRgb = hexToRgb(mapCfg.palette.bedrock);

    const paintedEarth = this.assets?.textureData.get('painted_earth') ?? null;
    const paintedStone = this.assets?.textureData.get('painted_stone') ?? null;
    const paintedGrass = this.assets?.textureData.get('painted_grass') ?? null;

    const texSoil = paintedEarth ?? this.assets?.textureData.get(`map_${this.mapId}_soil`) ?? null;
    const texStone = paintedStone ?? this.assets?.textureData.get(`map_${this.mapId}_stone`) ?? null;
    const texBedrock = this.assets?.textureData.get(`map_${this.mapId}_bedrock`) ?? paintedStone ?? null;
    const texIce = this.assets?.textureData.get('tex_ice') ?? null;

    // Monotonic column top-surface tracking (eliminates rectangular strata brightness patches under carved craters!)
    const maxCrustDepth = 16;
    const colTopY = new Int16Array(rw);
    for (let lx = 0; lx < rw; lx++) {
      const wx = rx + lx;
      let firstSolidY = -1;
      for (let sy = 0; sy < th; sy++) {
        if (isSolidMaterial(tData[sy * tw + wx]!)) {
          firstSolidY = sy;
          break;
        }
      }
      colTopY[lx] = firstSolidY;
    }

    for (let ly = 0; ly < rh; ly++) {
      const wy = ry + ly;
      const wRow = wy * tw;
      const oRow = ly * rw;

      for (let lx = 0; lx < rw; lx++) {
        const wx = rx + lx;
        const tIdx = wRow + wx;
        const mat = tData[tIdx]!;
        const oIdx = (oRow + lx) * 4;

        // Hazards (WATER/LAVA) are drawn dynamically with animated waves in BattleRenderer
        if (
          mat === TERRAIN_MAT.AIR ||
          mat === TERRAIN_MAT.WATER_HAZARD ||
          mat === TERRAIN_MAT.LAVA_HAZARD
        ) {
          out[oIdx + 3] = 0;
          continue;
        }

        const firstTopY = colTopY[lx]!;
        const origTopY = this.initialTopY[wx] !== undefined && this.initialTopY[wx]! >= 0 ? this.initialTopY[wx]! : firstTopY;
        const naturalDepth = firstTopY >= 0 && wy >= firstTopY ? wy - firstTopY + 1 : 1;
        // Geological elevation depth stays invariant to carved craters above (0.00% vertical brightness seam below crater mouths!)
        const strataDepth = origTopY >= 0 && wy >= origTopY ? wy - origTopY + 1 : naturalDepth;
        const isScorched = this.scorchMask[tIdx] === 1;
        // True natural top crust only occurs along the original un-carved top surface (never inside freshly carved craters!)
        let isNaturalTopBand = !isScorched && origTopY >= 0 && Math.abs(firstTopY - origTopY) <= 2 && naturalDepth <= maxCrustDepth;
        if (isNaturalTopBand && naturalDepth > 1) {
          for (let checkY = firstTopY; checkY < wy; checkY++) {
            if (!isSolidMaterial(tData[checkY * tw + wx]!)) {
              isNaturalTopBand = false;
              break;
            }
          }
        }
        const depthFromSurface = naturalDepth;

        let r = soilDeepRgb[0];
        let g = soilDeepRgb[1];
        let b = soilDeepRgb[2];

        const isOil = mat === TERRAIN_MAT.OIL_SURFACE;
        const baseMat = isOil ? TERRAIN_MAT.SOIL : mat;
        let tex: ImageData | null = null;
        if (baseMat === TERRAIN_MAT.SOIL) {
          tex = texSoil;
        } else if (baseMat === TERRAIN_MAT.STONE) {
          tex = texStone;
          r = stoneLightRgb[0];
          g = stoneLightRgb[1];
          b = stoneLightRgb[2];
        } else if (baseMat === TERRAIN_MAT.BEDROCK) {
          tex = texBedrock;
          r = bedrockRgb[0];
          g = bedrockRgb[1];
          b = bedrockRgb[2];
        } else if (baseMat === TERRAIN_MAT.ICE_SURFACE) {
          tex = texIce;
          r = 165;
          g = 232;
          b = 255;
        }

        if (tex) {
          // Mirror-fold non-tileable painted textures (922x341 earth.webp, 512x512 stone.webp) so zero 90-degree wrap lines occur!
          const tx = mirrorFold(wx, tex.width);
          const ty = mirrorFold(wy, tex.height);
          const sIdx = (ty * tex.width + tx) * 4;
          r = tex.data[sIdx]!;
          g = tex.data[sIdx + 1]!;
          b = tex.data[sIdx + 2]!;

          if (baseMat === TERRAIN_MAT.SOIL && paintedEarth) {
            r = lerpChannel(r, grade.earthTint[0], grade.earthMix);
            g = lerpChannel(g, grade.earthTint[1], grade.earthMix);
            b = lerpChannel(b, grade.earthTint[2], grade.earthMix);
          } else if (baseMat === TERRAIN_MAT.STONE && paintedStone) {
            // Ground bright limestone texture into sculpted medieval slate/basalt so units & VFX pop cleanly
            const darkR = Math.round(r * 0.72);
            const darkG = Math.round(g * 0.72);
            const darkB = Math.round(b * 0.75);
            const mix = Math.min(0.68, Math.max(0.38, grade.stoneMix + 0.24));
            const targetR = Math.round((grade.stoneTint[0] + stoneLightRgb[0]) * 0.44);
            const targetG = Math.round((grade.stoneTint[1] + stoneLightRgb[1]) * 0.44);
            const targetB = Math.round((grade.stoneTint[2] + stoneLightRgb[2]) * 0.46);
            r = lerpChannel(darkR, targetR, mix);
            g = lerpChannel(darkG, targetG, mix);
            b = lerpChannel(darkB, targetB, mix);
          } else if (baseMat === TERRAIN_MAT.BEDROCK) {
            r = Math.round(r * 0.52);
            g = Math.round(g * 0.52);
            b = Math.round(b * 0.58);
          }
        }

        // Lush hand-painted grass / snow / ember crust along exposed natural top ledges (never inside scorched craters!)
        let isTopRim = false;
        const crustCap = baseMat === TERRAIN_MAT.STONE ? 11 : maxCrustDepth;
        if ((baseMat === TERRAIN_MAT.SOIL || baseMat === TERRAIN_MAT.STONE) && wy >= 1 && isNaturalTopBand && depthFromSurface <= crustCap) {
          if (depthFromSurface <= 2) isTopRim = true;
          if (paintedGrass) {
            // Sample strictly within the 100% opaque lush green band of grass.webp (rows 28..50) so zero transparent/dark top rows appear!
            const gx = mirrorFold(wx, paintedGrass.width);
            const gy = Math.min(
              50,
              Math.max(28, Math.floor(28 + ((depthFromSurface - 1) / crustCap) * 22)),
            );
            const gIdx = (gy * paintedGrass.width + gx) * 4;
            const stoneAtten = baseMat === TERRAIN_MAT.STONE ? 0.78 : 1.0;
            const ga =
              (paintedGrass.data[gIdx + 3]! / 255) *
              (1 - (depthFromSurface - 1) / (crustCap + 2)) *
              stoneAtten;
            if (ga > 0.08) {
              const gr = lerpChannel(paintedGrass.data[gIdx]!, grade.grassTint[0], grade.grassMix);
              const gg = lerpChannel(paintedGrass.data[gIdx + 1]!, grade.grassTint[1], grade.grassMix);
              const gb = lerpChannel(paintedGrass.data[gIdx + 2]!, grade.grassTint[2], grade.grassMix);
              r = lerpChannel(r, gr, Math.min(1, ga * 1.15));
              g = lerpChannel(g, gg, Math.min(1, ga * 1.15));
              b = lerpChannel(b, gb, Math.min(1, ga * 1.15));
            }
          } else if (baseMat === TERRAIN_MAT.SOIL && depthFromSurface <= 2) {
            r = Math.min(255, Math.round(soilTopRgb[0] * 1.12));
            g = Math.min(255, Math.round(soilTopRgb[1] * 1.12));
            b = Math.min(255, Math.round(soilTopRgb[2] * 1.12));
          } else if (baseMat === TERRAIN_MAT.SOIL && depthFromSurface <= 6) {
            r = Math.round((r + soilTopRgb[0] * 2) / 3);
            g = Math.round((g + soilTopRgb[1] * 2) / 3);
            b = Math.round((b + soilTopRgb[2] * 2) / 3);
          }
        }

        // Subtle iridescent alchemical oil glaze (blended smoothly over turf instead of a harsh 4px black bar)
        if (isOil) {
          const shimmer = 0.5 + 0.5 * Math.sin(wx * 0.09 + wy * 0.14);
          const oilR = Math.round(74 + shimmer * 48);
          const oilG = Math.round(52 + shimmer * 32);
          const oilB = Math.round(92 + (1 - shimmer) * 38);
          r = lerpChannel(r, oilR, 0.36);
          g = lerpChannel(g, oilG, 0.36);
          b = lerpChannel(b, oilB, 0.36);
        }

        // 3D Vertical Strata Depth & Floating-Island Cliff Underside Ambient Occlusion
        if (baseMat === TERRAIN_MAT.SOIL || baseMat === TERRAIN_MAT.STONE) {
          if (strataDepth > crustCap) {
            const strataShade = 1.0 - Math.min(0.24, (strataDepth - crustCap) / 360);
            r = Math.round(r * strataShade);
            g = Math.round(g * strataShade);
            b = Math.round(b * (strataShade + 0.02));
          }
          // Check up to 16px below for overhang air/hazard to ground floating islands in 3D shadow
          let bottomDist = 17;
          for (let bd = 1; bd <= 16 && wy + bd < th; bd++) {
            if (!isSolidMaterial(tData[(wy + bd) * tw + wx]!)) {
              bottomDist = bd;
              break;
            }
          }
          if (bottomDist <= 16) {
            const ao = 0.56 + 0.44 * (bottomDist / 16);
            r = Math.round(r * ao);
            g = Math.round(g * ao);
            b = Math.round(b * Math.min(1, ao + 0.04));
          }
          // Subtle warm upper-left directional sunlit rim bounce below top ink line
          if (isNaturalTopBand && depthFromSurface >= 2 && depthFromSurface <= 4) {
            r = Math.min(255, r + 14);
            g = Math.min(255, g + 10);
            b = Math.min(255, b + 2);
          }
        }

        // Crisp dark ink outline + sub-pixel corner anti-aliasing on exposed rock/underhang edges
        const exposedTop = wy > 0 && !isSolidMaterial(tData[(wy - 1) * tw + wx]!);
        const exposedBottom = wy < th - 1 && !isSolidMaterial(tData[(wy + 1) * tw + wx]!);
        const exposedLeft = wx > 0 && !isSolidMaterial(tData[wRow + wx - 1]!);
        const exposedRight = wx < tw - 1 && !isSolidMaterial(tData[wRow + wx + 1]!);
        const exposedCount =
          (exposedTop ? 1 : 0) +
          (exposedBottom ? 1 : 0) +
          (exposedLeft ? 1 : 0) +
          (exposedRight ? 1 : 0);

        if (exposedCount > 0) {
          if (isTopRim) {
            if (exposedTop) {
              r = Math.round(r * 0.68);
              g = Math.round(g * 0.72);
              b = Math.round(b * 0.62);
            }
          } else {
            r = Math.round(r * 0.68);
            g = Math.round(g * 0.66);
            b = Math.round(b * 0.63);
          }
        }

        // Stage-3 Explosion Charred Scorch Rim along carved craters
        if (isScorched && mat !== TERRAIN_MAT.BEDROCK) {
          r = Math.round(r * 0.34 + 26);
          g = Math.round(g * 0.27 + 14);
          b = Math.round(b * 0.23 + 8);
        }

        out[oIdx] = r;
        out[oIdx + 1] = g;
        out[oIdx + 2] = b;
        // Sub-pixel edge feathering on 2-sided staircase corners eliminates nearest-neighbor stair-stepping at 1.8x zoom
        out[oIdx + 3] = exposedCount >= 3 ? 115 : exposedCount === 2 ? 182 : 255;
      }
    }

    this.ctx.putImageData(imgData, rx, ry);
  }
}
