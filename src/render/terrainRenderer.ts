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

export class TerrainRenderer {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private mapId: MapId = 'floating_islands';
  private assets: LoadedAssets | null = null;
  private scorchMask: Uint8Array;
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
  }

  bindMap(mapId: MapId, assets: LoadedAssets, terrain: TerrainBitmask): void {
    this.mapId = mapId;
    this.assets = assets;
    this.scorchMask.fill(0);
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

    this.bakeRegion(terrain, {
      x: x0,
      y: y0,
      width: Math.max(1, x1 - x0 + 1),
      height: Math.max(1, y1 - y0 + 1),
    });
    this.lastTerrainVersion = terrain.getVersion();
    this.dirtyRectUpdateCount++;
  }

  /** Fallback full resync if terrain was replaced wholesale (e.g. WebSocket STATE_SNAPSHOT reload). */
  syncIfReplaced(terrain: TerrainBitmask): void {
    if (terrain.getVersion() !== this.lastTerrainVersion) {
      this.scorchMask.fill(0);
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
    const texOil = this.assets?.textureData.get('tex_oil') ?? null;
    const texIce = this.assets?.textureData.get('tex_ice') ?? null;

    // O(1) per-pixel column tracking for distance below nearest exposed sky pixel
    const maxCrustDepth = 16;
    const colSkyDist = new Int16Array(rw);
    for (let lx = 0; lx < rw; lx++) {
      const wx = rx + lx;
      let d = 999;
      for (let k = 1; k <= maxCrustDepth && ry - k >= 0; k++) {
        if (!isSolidMaterial(tData[(ry - k) * tw + wx]!)) {
          d = k - 1;
          break;
        }
      }
      colSkyDist[lx] = d;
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
          colSkyDist[lx] = 0;
          out[oIdx + 3] = 0;
          continue;
        }

        const depthFromSurface = colSkyDist[lx]! + 1;
        colSkyDist[lx] = depthFromSurface < 999 ? depthFromSurface : 999;

        let r = soilDeepRgb[0];
        let g = soilDeepRgb[1];
        let b = soilDeepRgb[2];

        let tex: ImageData | null = null;
        if (mat === TERRAIN_MAT.SOIL) {
          tex = texSoil;
        } else if (mat === TERRAIN_MAT.STONE) {
          tex = texStone;
          r = stoneLightRgb[0];
          g = stoneLightRgb[1];
          b = stoneLightRgb[2];
        } else if (mat === TERRAIN_MAT.BEDROCK) {
          tex = texBedrock;
          r = bedrockRgb[0];
          g = bedrockRgb[1];
          b = bedrockRgb[2];
        } else if (mat === TERRAIN_MAT.OIL_SURFACE) {
          tex = texOil;
          r = 28;
          g = 32;
          b = 44;
        } else if (mat === TERRAIN_MAT.ICE_SURFACE) {
          tex = texIce;
          r = 165;
          g = 232;
          b = 255;
        }

        if (tex) {
          // Support non-power-of-two painted textures cleanly (e.g. 922x341 earth.webp!)
          const tx = ((wx % tex.width) + tex.width) % tex.width;
          const ty = ((wy % tex.height) + tex.height) % tex.height;
          const sIdx = (ty * tex.width + tx) * 4;
          r = tex.data[sIdx]!;
          g = tex.data[sIdx + 1]!;
          b = tex.data[sIdx + 2]!;

          if (mat === TERRAIN_MAT.SOIL && paintedEarth) {
            r = lerpChannel(r, grade.earthTint[0], grade.earthMix);
            g = lerpChannel(g, grade.earthTint[1], grade.earthMix);
            b = lerpChannel(b, grade.earthTint[2], grade.earthMix);
          } else if (mat === TERRAIN_MAT.STONE && paintedStone) {
            r = lerpChannel(r, grade.stoneTint[0], grade.stoneMix);
            g = lerpChannel(g, grade.stoneTint[1], grade.stoneMix);
            b = lerpChannel(b, grade.stoneTint[2], grade.stoneMix);
          } else if (mat === TERRAIN_MAT.BEDROCK) {
            r = Math.round(r * 0.52);
            g = Math.round(g * 0.52);
            b = Math.round(b * 0.58);
          }
        }

        // Lush hand-painted grass / snow / ember crust along exposed top SOIL surface
        let isTopRim = false;
        if (mat === TERRAIN_MAT.SOIL && wy >= 1 && depthFromSurface <= maxCrustDepth) {
          if (depthFromSurface <= 2) isTopRim = true;
          if (paintedGrass) {
            // Map depthFromSurface (1..16) onto the opaque turf band of grass.webp (rows 24..120)
            const gx = ((wx % paintedGrass.width) + paintedGrass.width) % paintedGrass.width;
            const gy = Math.min(
              paintedGrass.height - 1,
              Math.floor(24 + ((depthFromSurface - 1) / maxCrustDepth) * (paintedGrass.height - 34)),
            );
            const gIdx = (gy * paintedGrass.width + gx) * 4;
            const ga = (paintedGrass.data[gIdx + 3]! / 255) * (1 - (depthFromSurface - 1) / (maxCrustDepth + 2));
            if (ga > 0.08) {
              const gr = lerpChannel(paintedGrass.data[gIdx]!, grade.grassTint[0], grade.grassMix);
              const gg = lerpChannel(paintedGrass.data[gIdx + 1]!, grade.grassTint[1], grade.grassMix);
              const gb = lerpChannel(paintedGrass.data[gIdx + 2]!, grade.grassTint[2], grade.grassMix);
              r = lerpChannel(r, gr, Math.min(1, ga * 1.15));
              g = lerpChannel(g, gg, Math.min(1, ga * 1.15));
              b = lerpChannel(b, gb, Math.min(1, ga * 1.15));
            }
          } else if (depthFromSurface <= 2) {
            r = Math.min(255, Math.round(soilTopRgb[0] * 1.12));
            g = Math.min(255, Math.round(soilTopRgb[1] * 1.12));
            b = Math.min(255, Math.round(soilTopRgb[2] * 1.12));
          } else if (depthFromSurface <= 6) {
            r = Math.round((r + soilTopRgb[0] * 2) / 3);
            g = Math.round((g + soilTopRgb[1] * 2) / 3);
            b = Math.round((b + soilTopRgb[2] * 2) / 3);
          }
        }

        // Crisp dark ink outline on exposed rock/underhang edges for storybook battlefield clarity
        const exposedTop = wy > 0 && !isSolidMaterial(tData[(wy - 1) * tw + wx]!);
        const exposedBottom = wy < th - 1 && !isSolidMaterial(tData[(wy + 1) * tw + wx]!);
        const exposedLeft = wx > 0 && !isSolidMaterial(tData[wRow + wx - 1]!);
        const exposedRight = wx < tw - 1 && !isSolidMaterial(tData[wRow + wx + 1]!);
        const exposedEdge = exposedTop || exposedBottom || exposedLeft || exposedRight;

        if (exposedEdge) {
          if (isTopRim) {
            // Subtle sunlit edge highlight + crisp ink line on very first pixel
            if (exposedTop) {
              r = Math.round(r * 0.62);
              g = Math.round(g * 0.66);
              b = Math.round(b * 0.56);
            }
          } else {
            r = Math.round(r * 0.65);
            g = Math.round(g * 0.63);
            b = Math.round(b * 0.6);
          }
        }

        // Stage-3 Explosion Charred Scorch Rim along carved craters
        if (this.scorchMask[tIdx] === 1 && mat !== TERRAIN_MAT.BEDROCK) {
          r = Math.round(r * 0.34 + 26);
          g = Math.round(g * 0.27 + 14);
          b = Math.round(b * 0.23 + 8);
        }

        out[oIdx] = r;
        out[oIdx + 1] = g;
        out[oIdx + 2] = b;
        out[oIdx + 3] = 255;
      }
    }

    this.ctx.putImageData(imgData, rx, ry);
  }
}
