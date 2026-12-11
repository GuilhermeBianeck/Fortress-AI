// Pooled 5-Stage VFX Engine — zero per-frame object allocations in the hot loop.
// Supports 5-stage explosions with terrain-bouncing debris, cosmetic trails & bursts,
// ambient weather, floating combat text, footstep dust, shell casings, and Ultimate POW! cut-ins.

import vfxConfigJson from '@config/vfx.json';
import type { ElementType, MapConfig, TeamId } from '@shared/types';
import { getVfxBurstImage, type VfxBurstArtId } from '@sprites/aaaArt';

export interface VfxConfig {
  particlePoolSize: number;
  shockwavePoolSize: number;
  floatingTextPoolSize: number;
  hitStopMinMs: number;
  hitStopMaxMs: number;
  ultimateCutInMs: number;
  maxCameraShakePx: number;
  ambientParticleCount: number;
}

export type ParticleKind =
  | 'flash'
  | 'bloom'
  | 'ember'
  | 'debris'
  | 'smoke'
  | 'spark'
  | 'trail'
  | 'dust'
  | 'casing'
  | 'shard'
  | 'star';

export type ShockwaveStyle = 'standard' | 'cyber' | 'frost' | 'gold' | 'gravity';

export interface VfxParticle {
  active: boolean;
  kind: ParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  endSize: number;
  age: number;
  maxAge: number;
  rotation: number;
  vRot: number;
  gravity: number;
  drag: number;
  windFactor: number;
  alpha: number;
  color: string;
  secondaryColor: string;
  additive: boolean;
  collidesTerrain: boolean;
  bounce: number;
  bounces: number;
}

export interface VfxShockwave {
  active: boolean;
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  age: number;
  maxAge: number;
  color: string;
  secondaryColor: string;
  lineWidth: number;
  style: ShockwaveStyle;
  isUltimate: boolean;
}

export interface VfxPaintedBurst {
  active: boolean;
  artId: VfxBurstArtId;
  x: number;
  y: number;
  size: number;
  endSize: number;
  age: number;
  maxAge: number;
  rotation: number;
  vRot: number;
  alpha: number;
}

export interface VfxFloatingText {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  text: string;
  color: string;
  scale: number;
  age: number;
  maxAge: number;
}

export interface AmbientParticle {
  active: boolean;
  kind: MapConfig['ambientKind'];
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  phase: number;
  rot: number;
  vRot: number;
  alpha: number;
  color: string;
}

export interface UltimateCutInState {
  active: boolean;
  unitName: string;
  team: TeamId;
  weaponName: string;
  elapsedMs: number;
  durationMs: number;
}

export interface ViewBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type SolidTerrainCheck = (x: number, y: number) => boolean;

interface ExplosionTheme {
  flash: string;
  bloomCore: string;
  bloomOuter: string;
  ember: string;
  debris: string;
  smoke: string;
  ring: string;
  ringSecondary: string;
  style: ShockwaveStyle;
  debrisKind: ParticleKind;
}

const DEFAULT_VFX_CONFIG: VfxConfig = vfxConfigJson as VfxConfig;

function resolveExplosionTheme(element: ElementType, cosmeticId?: string): ExplosionTheme {
  if (cosmeticId === 'exp_cyber_nova') {
    return {
      flash: '#ecfeff',
      bloomCore: '#22d3ee',
      bloomOuter: '#c026d3',
      ember: '#67e8f9',
      debris: '#334155',
      smoke: '#1e1b4b',
      ring: '#22d3ee',
      ringSecondary: '#e879f9',
      style: 'cyber',
      debrisKind: 'shard',
    };
  }
  if (cosmeticId === 'exp_frost_shatter') {
    return {
      flash: '#ffffff',
      bloomCore: '#bae6fd',
      bloomOuter: '#0284c7',
      ember: '#e0f2fe',
      debris: '#7dd3fc',
      smoke: '#cbd5e1',
      ring: '#7dd3fc',
      ringSecondary: '#ffffff',
      style: 'frost',
      debrisKind: 'shard',
    };
  }
  if (cosmeticId === 'exp_supernova_gold' || cosmeticId === 'exp_valkyrie_smite') {
    return {
      flash: '#ffffff',
      bloomCore: '#fef08a',
      bloomOuter: '#f59e0b',
      ember: '#fde047',
      debris: '#b45309',
      smoke: '#78350f',
      ring: '#facc15',
      ringSecondary: '#fef9c3',
      style: 'gold',
      debrisKind: 'star',
    };
  }
  if (cosmeticId === 'exp_emerald_alchemy') {
    return {
      flash: '#ecfdf5',
      bloomCore: '#86efac',
      bloomOuter: '#16a34a',
      ember: '#fef08a',
      debris: '#14532d',
      smoke: '#064e3b',
      ring: '#4ade80',
      ringSecondary: '#fef08a',
      style: 'standard',
      debrisKind: 'shard',
    };
  }
  if (cosmeticId === 'exp_dragon_supernova') {
    return {
      flash: '#fef9c3',
      bloomCore: '#fb923c',
      bloomOuter: '#be123c',
      ember: '#facc15',
      debris: '#450a0a',
      smoke: '#1c1917',
      ring: '#f43f5e',
      ringSecondary: '#fde047',
      style: 'gold',
      debrisKind: 'star',
    };
  }
  if (cosmeticId === 'exp_christmas_starburst') {
    return {
      flash: '#ffffff',
      bloomCore: '#fef08a',
      bloomOuter: '#dc2626',
      ember: '#4ade80',
      debris: '#bae6fd',
      smoke: '#e0f2fe',
      ring: '#fde047',
      ringSecondary: '#38bdf8',
      style: 'gold',
      debrisKind: 'star',
    };
  }

  switch (element) {
    case 'ice':
      return {
        flash: '#f0f9ff',
        bloomCore: '#bae6fd',
        bloomOuter: '#0ea5e9',
        ember: '#e0f2fe',
        debris: '#38bdf8',
        smoke: '#94a3b8',
        ring: '#7dd3fc',
        ringSecondary: '#ffffff',
        style: 'frost',
        debrisKind: 'shard',
      };
    case 'lightning':
      return {
        flash: '#ffffff',
        bloomCore: '#fef9c3',
        bloomOuter: '#eab308',
        ember: '#fde047',
        debris: '#475569',
        smoke: '#334155',
        ring: '#fef08a',
        ringSecondary: '#38bdf8',
        style: 'cyber',
        debrisKind: 'debris',
      };
    case 'gravity':
      return {
        flash: '#f5d0fe',
        bloomCore: '#c084fc',
        bloomOuter: '#6b21a8',
        ember: '#e879f9',
        debris: '#4c1d95',
        smoke: '#3b0764',
        ring: '#a855f7',
        ringSecondary: '#f0abfc',
        style: 'gravity',
        debrisKind: 'shard',
      };
    case 'oil':
      return {
        flash: '#fde68a',
        bloomCore: '#64748b',
        bloomOuter: '#1e293b',
        ember: '#94a3b8',
        debris: '#0f172a',
        smoke: '#1e293b',
        ring: '#475569',
        ringSecondary: '#a855f7',
        style: 'standard',
        debrisKind: 'debris',
      };
    case 'physical':
      return {
        flash: '#fffbeb',
        bloomCore: '#fde68a',
        bloomOuter: '#ea580c',
        ember: '#fbbf24',
        debris: '#57534e',
        smoke: '#475569',
        ring: '#fed7aa',
        ringSecondary: '#fb923c',
        style: 'standard',
        debrisKind: 'debris',
      };
    case 'fire':
    default:
      return {
        flash: '#fffbeb',
        bloomCore: '#fef08a',
        bloomOuter: '#f97316',
        ember: '#fb923c',
        debris: '#44403c',
        smoke: '#334155',
        ring: '#fb923c',
        ringSecondary: '#fef08a',
        style: 'standard',
        debrisKind: 'debris',
      };
  }
}

export class VfxEngine {
  public readonly config: VfxConfig;
  private readonly particles: VfxParticle[];
  private readonly shockwaves: VfxShockwave[];
  private readonly paintedBursts: VfxPaintedBurst[];
  private readonly floatingTexts: VfxFloatingText[];
  private readonly ambient: AmbientParticle[];
  private particleCursor = 0;
  private shockwaveCursor = 0;
  private paintedBurstCursor = 0;
  private textCursor = 0;
  private rngState = 0x517cc1b7;
  private currentAmbientKind: MapConfig['ambientKind'] | null = null;
  private ultimateCutIn: UltimateCutInState;

  constructor(overrides?: Partial<VfxConfig>) {
    this.config = { ...DEFAULT_VFX_CONFIG, ...overrides };

    // Pre-allocate all pools upfront so runtime hot loops make ZERO heap allocations.
    this.particles = new Array<VfxParticle>(this.config.particlePoolSize);
    for (let i = 0; i < this.particles.length; i++) {
      this.particles[i] = {
        active: false,
        kind: 'spark',
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 4,
        endSize: 0,
        age: 0,
        maxAge: 1,
        rotation: 0,
        vRot: 0,
        gravity: 0,
        drag: 0,
        windFactor: 0,
        alpha: 1,
        color: '#ffffff',
        secondaryColor: '#ffffff',
        additive: false,
        collidesTerrain: false,
        bounce: 0.45,
        bounces: 0,
      };
    }

    this.shockwaves = new Array<VfxShockwave>(this.config.shockwavePoolSize);
    for (let i = 0; i < this.shockwaves.length; i++) {
      this.shockwaves[i] = {
        active: false,
        x: 0,
        y: 0,
        radius: 0,
        maxRadius: 60,
        age: 0,
        maxAge: 0.35,
        color: '#ffffff',
        secondaryColor: '#fde047',
        lineWidth: 4,
        style: 'standard',
        isUltimate: false,
      };
    }

    this.paintedBursts = new Array<VfxPaintedBurst>(24);
    for (let i = 0; i < this.paintedBursts.length; i++) {
      this.paintedBursts[i] = {
        active: false,
        artId: 'fire_nova',
        x: 0,
        y: 0,
        size: 64,
        endSize: 140,
        age: 0,
        maxAge: 0.42,
        rotation: 0,
        vRot: 0,
        alpha: 0.95,
      };
    }

    this.floatingTexts = new Array<VfxFloatingText>(this.config.floatingTextPoolSize);
    for (let i = 0; i < this.floatingTexts.length; i++) {
      this.floatingTexts[i] = {
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        text: '',
        color: '#ffffff',
        scale: 1,
        age: 0,
        maxAge: 1.1,
      };
    }

    this.ambient = new Array<AmbientParticle>(this.config.ambientParticleCount);
    for (let i = 0; i < this.ambient.length; i++) {
      this.ambient[i] = {
        active: false,
        kind: 'leaves',
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 4,
        phase: 0,
        rot: 0,
        vRot: 0,
        alpha: 0.7,
        color: '#86efac',
      };
    }

    this.ultimateCutIn = {
      active: false,
      unitName: '',
      team: 'alpha',
      weaponName: '',
      elapsedMs: 0,
      durationMs: this.config.ultimateCutInMs,
    };
  }

  /** Fast local xorshift32 for purely visual variance (never touches simulation RNG). */
  private rand(): number {
    let x = this.rngState | 0;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.rngState = x >>> 0;
    return (this.rngState & 0x0fffffff) / 0x10000000;
  }

  private randRange(min: number, max: number): number {
    return min + this.rand() * (max - min);
  }

  private acquireParticle(): VfxParticle {
    const len = this.particles.length;
    for (let i = 0; i < len; i++) {
      const idx = (this.particleCursor + i) % len;
      if (!this.particles[idx].active) {
        this.particleCursor = (idx + 1) % len;
        return this.particles[idx];
      }
    }
    // Pool full: recycle oldest slot cleanly without allocating
    const slot = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % len;
    return slot;
  }

  private acquireShockwave(): VfxShockwave {
    const len = this.shockwaves.length;
    for (let i = 0; i < len; i++) {
      const idx = (this.shockwaveCursor + i) % len;
      if (!this.shockwaves[idx].active) {
        this.shockwaveCursor = (idx + 1) % len;
        return this.shockwaves[idx];
      }
    }
    const slot = this.shockwaves[this.shockwaveCursor];
    this.shockwaveCursor = (this.shockwaveCursor + 1) % len;
    return slot;
  }

  private acquirePaintedBurst(): VfxPaintedBurst {
    const len = this.paintedBursts.length;
    for (let i = 0; i < len; i++) {
      const idx = (this.paintedBurstCursor + i) % len;
      if (!this.paintedBursts[idx].active) {
        this.paintedBurstCursor = (idx + 1) % len;
        return this.paintedBursts[idx];
      }
    }
    const slot = this.paintedBursts[this.paintedBurstCursor];
    this.paintedBurstCursor = (this.paintedBurstCursor + 1) % len;
    return slot;
  }

  /** Spawns a Nano Banana hand-painted additive VFX burst stamp (zero hot-loop allocation). */
  public spawnPaintedBurst(
    x: number,
    y: number,
    radius: number,
    artId: VfxBurstArtId,
    isUltimate = false,
  ): void {
    const b = this.acquirePaintedBurst();
    const baseDiam = Math.max(72, radius * (isUltimate ? 2.8 : 2.25));
    b.active = true;
    b.artId = artId;
    b.x = x;
    b.y = y;
    b.size = baseDiam * 0.42;
    b.endSize = baseDiam * 1.24;
    b.age = 0;
    b.maxAge = isUltimate ? 0.56 : 0.4;
    b.rotation = this.randRange(0, Math.PI * 2);
    b.vRot = this.randRange(-1.4, 1.4);
    b.alpha = isUltimate ? 1.0 : 0.92;
  }

  private acquireFloatingText(): VfxFloatingText {
    const len = this.floatingTexts.length;
    for (let i = 0; i < len; i++) {
      const idx = (this.textCursor + i) % len;
      if (!this.floatingTexts[idx].active) {
        this.textCursor = (idx + 1) % len;
        return this.floatingTexts[idx];
      }
    }
    const slot = this.floatingTexts[this.textCursor];
    this.textCursor = (this.textCursor + 1) % len;
    return slot;
  }

  /**
   * 5-Stage Explosion Pipeline:
   *  Stage 1: Instant flash + expanding shockwave ring
   *  Stage 2: Additive elemental/cosmetic bloom cloud
   *  Stage 3: Scorch rim charred ember flecks
   *  Stage 4: Gravity-affected debris chunks that collide & bounce off solid terrain
   *  Stage 5: Wind-drifting lingering smoke & rising sparks
   */
  public spawnExplosion(
    x: number,
    y: number,
    radius: number,
    element: ElementType,
    explosionCosmeticId = 'exp_standard',
    isUltimate = false
  ): void {
    const theme = resolveExplosionTheme(element, explosionCosmeticId);
    const scale = Math.max(0.55, radius / 64) * (isUltimate ? 1.38 : 1.0);

    // STAGE 0: Nano Banana hand-painted additive elemental VFX burst
    const burstArtId: VfxBurstArtId =
      explosionCosmeticId === 'exp_christmas_starburst'
        ? 'christmas_starburst'
        : explosionCosmeticId === 'exp_emerald_alchemy'
          ? 'alchemy_splash'
          : explosionCosmeticId === 'exp_frost_shatter'
            ? 'frost_shatter'
            : explosionCosmeticId === 'exp_cyber_nova'
              ? 'arcane_void'
              : explosionCosmeticId === 'exp_supernova_gold' || explosionCosmeticId === 'exp_valkyrie_smite'
                ? 'royal_crown_burst'
                : element === 'ice'
                  ? 'frost_shatter'
                  : element === 'lightning'
                    ? 'lightning_arc'
                    : element === 'gravity'
                      ? 'arcane_void'
                      : element === 'oil'
                        ? 'alchemy_splash'
                        : 'fire_nova';
    this.spawnPaintedBurst(x, y, radius, burstArtId, isUltimate);
    if (isUltimate && burstArtId !== 'royal_crown_burst') {
      this.spawnPaintedBurst(x, y, radius * 1.1, 'royal_crown_burst', true);
    }

    // STAGE 1: Instant bright flash + expanding shockwave ring(s)
    const flash = this.acquireParticle();
    flash.active = true;
    flash.kind = 'flash';
    flash.x = x;
    flash.y = y;
    flash.vx = 0;
    flash.vy = 0;
    flash.size = radius * (isUltimate ? 1.55 : 1.18);
    flash.endSize = radius * 0.25;
    flash.age = 0;
    flash.maxAge = isUltimate ? 0.14 : 0.095;
    flash.rotation = 0;
    flash.vRot = 0;
    flash.gravity = 0;
    flash.drag = 0;
    flash.windFactor = 0;
    flash.alpha = 0.95;
    flash.color = theme.flash;
    flash.secondaryColor = theme.bloomCore;
    flash.additive = true;
    flash.collidesTerrain = false;
    flash.bounce = 0;
    flash.bounces = 0;

    const ringCount = isUltimate || theme.style === 'gold' || theme.style === 'cyber' ? 2 : 1;
    for (let r = 0; r < ringCount; r++) {
      const sw = this.acquireShockwave();
      sw.active = true;
      sw.x = x;
      sw.y = y;
      sw.radius = radius * (0.14 + r * 0.08);
      sw.maxRadius = radius * (1.55 + r * 0.42) * (isUltimate ? 1.25 : 1.0);
      sw.age = 0;
      sw.maxAge = 0.32 + r * 0.14;
      sw.color = r === 0 ? theme.ring : theme.ringSecondary;
      sw.secondaryColor = theme.bloomCore;
      sw.lineWidth = (isUltimate ? 6.5 : 4.2) - r * 1.4;
      sw.style = theme.style;
      sw.isUltimate = isUltimate;
    }

    // STAGE 2: Additive fire/plasma/ice/gold bloom clouds
    const bloomCount = Math.min(18, Math.round(9 * scale));
    for (let i = 0; i < bloomCount; i++) {
      const p = this.acquireParticle();
      const angle = this.randRange(0, Math.PI * 2);
      const speed = this.randRange(20, 125) * scale;
      p.active = true;
      p.kind = 'bloom';
      p.x = x + Math.cos(angle) * this.randRange(0, radius * 0.24);
      p.y = y + Math.sin(angle) * this.randRange(0, radius * 0.24);
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed - this.randRange(10, 40);
      p.size = this.randRange(12, 26) * scale;
      p.endSize = p.size * 1.65;
      p.age = 0;
      p.maxAge = this.randRange(0.24, 0.46);
      p.rotation = this.randRange(0, Math.PI * 2);
      p.vRot = this.randRange(-3, 3);
      p.gravity = -35;
      p.drag = 3.2;
      p.windFactor = 0.4;
      p.alpha = 0.88;
      p.color = i % 2 === 0 ? theme.bloomCore : theme.bloomOuter;
      p.secondaryColor = theme.flash;
      p.additive = true;
      p.collidesTerrain = false;
      p.bounce = 0;
      p.bounces = 0;
    }

    // STAGE 3: Scorch rim charred ember flecks
    const emberCount = Math.min(20, Math.round(10 * scale));
    for (let i = 0; i < emberCount; i++) {
      const p = this.acquireParticle();
      const angle = this.randRange(0, Math.PI * 2);
      const rimDist = radius * this.randRange(0.45, 0.96);
      p.active = true;
      p.kind = 'ember';
      p.x = x + Math.cos(angle) * rimDist;
      p.y = y + Math.sin(angle) * rimDist;
      p.vx = Math.cos(angle) * this.randRange(30, 110);
      p.vy = Math.sin(angle) * this.randRange(30, 110) - 35;
      p.size = this.randRange(2.4, 4.8);
      p.endSize = 0.6;
      p.age = 0;
      p.maxAge = this.randRange(0.45, 0.95);
      p.rotation = 0;
      p.vRot = 0;
      p.gravity = 95;
      p.drag = 1.4;
      p.windFactor = 1.6;
      p.alpha = 1;
      p.color = theme.ember;
      p.secondaryColor = theme.flash;
      p.additive = true;
      p.collidesTerrain = false;
      p.bounce = 0;
      p.bounces = 0;
    }

    // STAGE 4: Gravity-affected debris chunks colliding & bouncing against solid terrain
    const debrisCount = Math.min(22, Math.round(11 * scale));
    for (let i = 0; i < debrisCount; i++) {
      const p = this.acquireParticle();
      const angle = this.randRange(-Math.PI * 0.92, -Math.PI * 0.08);
      const speed = this.randRange(115, 290) * Math.min(1.4, scale);
      p.active = true;
      p.kind = theme.debrisKind;
      p.x = x + this.randRange(-radius * 0.25, radius * 0.25);
      p.y = y + this.randRange(-radius * 0.25, radius * 0.15);
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed;
      p.size = this.randRange(3.2, 6.8) * Math.min(1.3, scale);
      p.endSize = p.size * 0.65;
      p.age = 0;
      p.maxAge = this.randRange(0.85, 1.65);
      p.rotation = this.randRange(0, Math.PI * 2);
      p.vRot = this.randRange(-11, 11);
      p.gravity = 520;
      p.drag = 0.25;
      p.windFactor = 0.25;
      p.alpha = 1;
      p.color = i % 3 === 0 ? theme.ember : theme.debris;
      p.secondaryColor = theme.bloomCore;
      p.additive = theme.debrisKind === 'star';
      p.collidesTerrain = true;
      p.bounce = 0.48;
      p.bounces = 0;
    }

    // STAGE 5: Wind-drifting lingering smoke & elemental sparks
    const smokeCount = Math.min(16, Math.round(8 * scale));
    for (let i = 0; i < smokeCount; i++) {
      const p = this.acquireParticle();
      const angle = this.randRange(0, Math.PI * 2);
      p.active = true;
      p.kind = 'smoke';
      p.x = x + Math.cos(angle) * this.randRange(0, radius * 0.45);
      p.y = y + Math.sin(angle) * this.randRange(0, radius * 0.35);
      p.vx = Math.cos(angle) * this.randRange(12, 52);
      p.vy = -this.randRange(26, 72);
      p.size = this.randRange(10, 20) * scale;
      p.endSize = p.size * 2.25;
      p.age = 0;
      p.maxAge = this.randRange(0.85, 1.75);
      p.rotation = this.randRange(0, Math.PI * 2);
      p.vRot = this.randRange(-1.5, 1.5);
      p.gravity = -18;
      p.drag = 1.6;
      p.windFactor = 3.2;
      p.alpha = 0.56;
      p.color = theme.smoke;
      p.secondaryColor = theme.bloomOuter;
      p.additive = false;
      p.collidesTerrain = false;
      p.bounce = 0;
      p.bounces = 0;
    }

    const sparkCount = Math.min(16, Math.round(8 * scale));
    for (let i = 0; i < sparkCount; i++) {
      const p = this.acquireParticle();
      const angle = this.randRange(0, Math.PI * 2);
      const speed = this.randRange(90, 260) * scale;
      p.active = true;
      p.kind = 'spark';
      p.x = x;
      p.y = y;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed;
      p.size = this.randRange(2.2, 4.2);
      p.endSize = 0.4;
      p.age = 0;
      p.maxAge = this.randRange(0.32, 0.72);
      p.rotation = angle;
      p.vRot = 0;
      p.gravity = 160;
      p.drag = 1.8;
      p.windFactor = 1.2;
      p.alpha = 1;
      p.color = i % 2 === 0 ? theme.flash : theme.ring;
      p.secondaryColor = theme.bloomOuter;
      p.additive = true;
      p.collidesTerrain = false;
      p.bounce = 0;
      p.bounces = 0;
    }
  }

  /**
   * Spawns a cosmetic projectile trail particle.
   * Supports trail_standard, trail_plasma_arc, trail_solar_flare, and trail_aurora_prism.
   */
  public spawnTrailParticle(
    x: number,
    y: number,
    vx: number,
    vy: number,
    trailCosmeticId = 'trail_standard',
    weaponColor = '#ffb84d'
  ): void {
    const p = this.acquireParticle();
    p.active = true;
    p.x = x + this.randRange(-2, 2);
    p.y = y + this.randRange(-2, 2);
    p.vx = -vx * 0.08 + this.randRange(-14, 14);
    p.vy = -vy * 0.08 + this.randRange(-14, 14);
    p.age = 0;
    p.rotation = this.randRange(0, Math.PI * 2);
    p.vRot = this.randRange(-4, 4);
    p.collidesTerrain = false;
    p.bounce = 0;
    p.bounces = 0;

    if (trailCosmeticId === 'trail_plasma_arc') {
      p.kind = 'spark';
      p.size = this.randRange(4.2, 7.2);
      p.endSize = 0.8;
      p.maxAge = this.randRange(0.22, 0.38);
      p.gravity = 0;
      p.drag = 2.4;
      p.windFactor = 0.6;
      p.alpha = 0.92;
      p.color = this.rand() > 0.35 ? '#22d3ee' : '#e879f9';
      p.secondaryColor = '#ecfeff';
      p.additive = true;
    } else if (trailCosmeticId === 'trail_solar_flare') {
      p.kind = this.rand() > 0.45 ? 'bloom' : 'ember';
      p.size = this.randRange(5.5, 9.5);
      p.endSize = 1.2;
      p.maxAge = this.randRange(0.28, 0.48);
      p.gravity = -22;
      p.drag = 1.9;
      p.windFactor = 1.4;
      p.alpha = 0.9;
      p.color = this.rand() > 0.4 ? '#fb923c' : '#fef08a';
      p.secondaryColor = '#ef4444';
      p.additive = true;
    } else if (trailCosmeticId === 'trail_aurora_prism') {
      p.kind = this.rand() > 0.5 ? 'star' : 'trail';
      p.size = this.randRange(4.5, 8.2);
      p.endSize = 1.0;
      p.maxAge = this.randRange(0.34, 0.56);
      p.gravity = -12;
      p.drag = 1.6;
      p.windFactor = 1.2;
      p.alpha = 0.92;
      const roll = this.rand();
      p.color = roll < 0.34 ? '#34d399' : roll < 0.68 ? '#38bdf8' : '#c084fc';
      p.secondaryColor = '#ffffff';
      p.additive = true;
    } else if (trailCosmeticId === 'trail_torch_embers') {
      p.kind = this.rand() > 0.35 ? 'ember' : 'smoke';
      p.size = this.randRange(3.6, 6.8);
      p.endSize = 0.8;
      p.maxAge = this.randRange(0.28, 0.48);
      p.gravity = -18;
      p.drag = 1.8;
      p.windFactor = 1.6;
      p.alpha = 0.88;
      p.color = this.rand() > 0.4 ? '#fb923c' : '#fde047';
      p.secondaryColor = '#b91c1c';
      p.additive = true;
    } else if (trailCosmeticId === 'trail_frost_petals') {
      p.kind = this.rand() > 0.45 ? 'shard' : 'star';
      p.size = this.randRange(3.8, 7.2);
      p.endSize = 0.9;
      p.maxAge = this.randRange(0.32, 0.52);
      p.gravity = 16;
      p.drag = 2.0;
      p.windFactor = 2.1;
      p.alpha = 0.9;
      p.color = this.rand() > 0.4 ? '#bae6fd' : '#38bdf8';
      p.secondaryColor = '#ffffff';
      p.additive = true;
    } else if (trailCosmeticId === 'trail_valkyrie_feathers') {
      p.kind = this.rand() > 0.45 ? 'star' : 'spark';
      p.size = this.randRange(4.8, 8.6);
      p.endSize = 1.0;
      p.maxAge = this.randRange(0.34, 0.54);
      p.gravity = -8;
      p.drag = 1.7;
      p.windFactor = 1.4;
      p.alpha = 0.94;
      p.color = this.rand() > 0.35 ? '#fef08a' : '#f59e0b';
      p.secondaryColor = '#ffffff';
      p.additive = true;
    } else if (trailCosmeticId === 'trail_dragonfire_comet') {
      p.kind = this.rand() > 0.4 ? 'bloom' : 'ember';
      p.size = this.randRange(6.2, 10.8);
      p.endSize = 1.4;
      p.maxAge = this.randRange(0.34, 0.56);
      p.gravity = -24;
      p.drag = 1.6;
      p.windFactor = 1.3;
      p.alpha = 0.95;
      p.color = this.rand() > 0.45 ? '#f43f5e' : '#fb923c';
      p.secondaryColor = '#fef08a';
      p.additive = true;
    } else if (trailCosmeticId === 'trail_christmas_sleigh') {
      p.kind = this.rand() > 0.35 ? 'star' : 'shard';
      p.size = this.randRange(4.8, 8.8);
      p.endSize = 1.0;
      p.maxAge = this.randRange(0.38, 0.62);
      p.gravity = 10;
      p.drag = 1.5;
      p.windFactor = 1.8;
      p.alpha = 0.95;
      const roll = this.rand();
      p.color = roll < 0.34 ? '#fde047' : roll < 0.64 ? '#ffffff' : roll < 0.84 ? '#ef4444' : '#34d399';
      p.secondaryColor = '#fef08a';
      p.additive = true;
    } else {
      // trail_standard
      p.kind = 'trail';
      p.size = this.randRange(4.5, 7.5);
      p.endSize = 11.5;
      p.maxAge = this.randRange(0.32, 0.55);
      p.gravity = -14;
      p.drag = 2.1;
      p.windFactor = 2.2;
      p.alpha = 0.58;
      p.color = weaponColor;
      p.secondaryColor = '#cbd5e1';
      p.additive = false;
    }
  }

  /** Spawns a crisp muzzle flash + ejected brass shell casing when a unit fires. */
  public spawnMuzzleFlash(
    x: number,
    y: number,
    worldAngleRad: number,
    color = '#fde047',
    isUltimate = false
  ): void {
    const count = isUltimate ? 8 : 5;
    for (let i = 0; i < count; i++) {
      const p = this.acquireParticle();
      const spread = worldAngleRad + this.randRange(-0.42, 0.42);
      const speed = this.randRange(70, 190) * (isUltimate ? 1.35 : 1);
      p.active = true;
      p.kind = 'spark';
      p.x = x;
      p.y = y;
      p.vx = Math.cos(spread) * speed;
      p.vy = Math.sin(spread) * speed;
      p.size = this.randRange(3.2, 6.2);
      p.endSize = 0.5;
      p.age = 0;
      p.maxAge = this.randRange(0.12, 0.24);
      p.rotation = spread;
      p.vRot = 0;
      p.gravity = 40;
      p.drag = 4.5;
      p.windFactor = 0.4;
      p.alpha = 1;
      p.color = i === 0 ? '#ffffff' : color;
      p.secondaryColor = '#fb923c';
      p.additive = true;
      p.collidesTerrain = false;
      p.bounce = 0;
      p.bounces = 0;
    }
  }

  /** Ejects a spinning brass artillery casing that bounces off terrain! */
  public spawnShellCasing(x: number, y: number, facing: 1 | -1): void {
    const p = this.acquireParticle();
    p.active = true;
    p.kind = 'casing';
    p.x = x;
    p.y = y;
    p.vx = -facing * this.randRange(45, 95);
    p.vy = -this.randRange(95, 165);
    p.size = 4.2;
    p.endSize = 4.0;
    p.age = 0;
    p.maxAge = 1.25;
    p.rotation = this.randRange(0, Math.PI * 2);
    p.vRot = -facing * this.randRange(10, 18);
    p.gravity = 460;
    p.drag = 0.2;
    p.windFactor = 0.1;
    p.alpha = 1;
    p.color = '#facc15';
    p.secondaryColor = '#b45309';
    p.additive = false;
    p.collidesTerrain = true;
    p.bounce = 0.52;
    p.bounces = 0;
  }

  /** Spawns footstep dust puffs when characters walk or land. */
  public spawnDustStep(x: number, y: number): void {
    for (let i = 0; i < 3; i++) {
      const p = this.acquireParticle();
      p.active = true;
      p.kind = 'dust';
      p.x = x + this.randRange(-6, 6);
      p.y = y - this.randRange(0, 3);
      p.vx = this.randRange(-28, 28);
      p.vy = -this.randRange(12, 36);
      p.size = this.randRange(3.5, 6.2);
      p.endSize = p.size * 2.1;
      p.age = 0;
      p.maxAge = this.randRange(0.28, 0.48);
      p.rotation = this.randRange(0, Math.PI * 2);
      p.vRot = this.randRange(-2, 2);
      p.gravity = -8;
      p.drag = 3.0;
      p.windFactor = 2.0;
      p.alpha = 0.55;
      p.color = '#cbd5e1';
      p.secondaryColor = '#94a3b8';
      p.additive = false;
      p.collidesTerrain = false;
      p.bounce = 0;
      p.bounces = 0;
    }
  }

  /** Spawns a floating combat callout (damage, CRIT, HIGH ANGLE, OIL+FIRE, FROZEN, PITFALL KO, etc.). */
  public spawnFloatingText(
    x: number,
    y: number,
    text: string,
    color = '#ffffff',
    scale = 1
  ): void {
    const ft = this.acquireFloatingText();
    ft.active = true;
    ft.x = x + this.randRange(-8, 8);
    ft.y = y;
    ft.vx = this.randRange(-12, 12);
    ft.vy = -58 - scale * 14;
    ft.text = text;
    ft.color = color;
    ft.scale = scale;
    ft.age = 0;
    ft.maxAge = 1.15;
  }

  /** Triggers the dramatic 0.52s "POW!" Ultimate Cut-In banner overlay. */
  public triggerUltimateCutIn(unitName: string, team: TeamId, weaponName: string): void {
    this.ultimateCutIn.active = true;
    this.ultimateCutIn.unitName = unitName;
    this.ultimateCutIn.team = team;
    this.ultimateCutIn.weaponName = weaponName;
    this.ultimateCutIn.elapsedMs = 0;
    this.ultimateCutIn.durationMs = this.config.ultimateCutInMs;
  }

  /** Updates map-specific ambient drifting particles (leaves, snow, embers, dust, sparks). */
  public updateAmbientWeather(
    dtSec: number,
    mapAmbientKind: MapConfig['ambientKind'],
    wind: number,
    viewBounds: ViewBounds
  ): void {
    const dt = Math.min(Math.max(dtSec, 0), 0.1);
    const reinit = this.currentAmbientKind !== mapAmbientKind;
    this.currentAmbientKind = mapAmbientKind;

    for (let i = 0; i < this.ambient.length; i++) {
      const a = this.ambient[i];
      if (!a.active || reinit) {
        this.resetAmbientSlot(a, mapAmbientKind, viewBounds, true);
      }

      a.phase += dt * 2.6;
      const flutter = Math.sin(a.phase) * (mapAmbientKind === 'leaves' ? 28 : 12);
      const windVx = wind * (mapAmbientKind === 'dust' ? 14 : 9.5);
      a.x += (a.vx + windVx + flutter) * dt;
      a.y += a.vy * dt;
      a.rot += a.vRot * dt;

      const pad = 24;
      if (
        a.x < viewBounds.x - pad ||
        a.x > viewBounds.x + viewBounds.width + pad ||
        a.y < viewBounds.y - pad ||
        a.y > viewBounds.y + viewBounds.height + pad
      ) {
        this.resetAmbientSlot(a, mapAmbientKind, viewBounds, false);
        // Wrap cleanly onto opposite edge
        if (a.y > viewBounds.y + viewBounds.height + pad) {
          a.y = viewBounds.y - 8;
        } else if (a.y < viewBounds.y - pad) {
          a.y = viewBounds.y + viewBounds.height + 8;
        } else if (a.x > viewBounds.x + viewBounds.width + pad) {
          a.x = viewBounds.x - 8;
        } else if (a.x < viewBounds.x - pad) {
          a.x = viewBounds.x + viewBounds.width + 8;
        }
      }
    }
  }

  private resetAmbientSlot(
    a: AmbientParticle,
    kind: MapConfig['ambientKind'],
    bounds: ViewBounds,
    scatterAll: boolean
  ): void {
    a.active = true;
    a.kind = kind;
    a.x = bounds.x + this.rand() * bounds.width;
    a.y = scatterAll
      ? bounds.y + this.rand() * bounds.height
      : kind === 'embers' || kind === 'sparks'
        ? bounds.y + bounds.height + 6
        : bounds.y - 6;
    a.phase = this.randRange(0, Math.PI * 2);
    a.rot = this.randRange(0, Math.PI * 2);

    switch (kind) {
      case 'leaves':
        a.vx = this.randRange(-12, 18);
        a.vy = this.randRange(18, 42);
        a.size = this.randRange(4, 7.5);
        a.vRot = this.randRange(-2.6, 2.6);
        a.alpha = 0.72;
        a.color = this.rand() > 0.4 ? '#4ade80' : '#a3e635';
        break;
      case 'snow':
        a.vx = this.randRange(-8, 8);
        a.vy = this.randRange(22, 48);
        a.size = this.randRange(2.2, 4.8);
        a.vRot = 0;
        a.alpha = 0.78;
        a.color = '#e0f2fe';
        break;
      case 'embers':
        a.vx = this.randRange(-14, 14);
        a.vy = -this.randRange(26, 62);
        a.size = this.randRange(2.2, 4.4);
        a.vRot = 0;
        a.alpha = 0.85;
        a.color = this.rand() > 0.45 ? '#fb923c' : '#fde047';
        break;
      case 'dust':
        a.vx = this.randRange(12, 34);
        a.vy = this.randRange(-6, 12);
        a.size = this.randRange(2.5, 5.5);
        a.vRot = this.randRange(-1.2, 1.2);
        a.alpha = 0.45;
        a.color = '#fed7aa';
        break;
      case 'sparks':
        a.vx = this.randRange(-16, 16);
        a.vy = -this.randRange(20, 52);
        a.size = this.randRange(2.0, 3.8);
        a.vRot = this.randRange(-4, 4);
        a.alpha = 0.82;
        a.color = this.rand() > 0.5 ? '#38bdf8' : '#fde047';
        break;
    }
  }

  /**
   * Advances all pooled particles, shockwaves, floating texts, and Ultimate Cut-In banner.
   */
  public update(dtSec: number, wind: number, isSolidTerrain?: SolidTerrainCheck): void {
    const dt = Math.min(Math.max(dtSec, 0), 0.1);
    if (dt <= 0) return;

    // 1. Particles
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;

      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        continue;
      }

      p.vx += wind * 10 * p.windFactor * dt;
      p.vy += p.gravity * dt;

      if (p.drag > 0) {
        const damp = Math.max(0, 1 - p.drag * dt);
        p.vx *= damp;
        p.vy *= damp;
      }

      const nextX = p.x + p.vx * dt;
      const nextY = p.y + p.vy * dt;

      if (p.collidesTerrain && isSolidTerrain && isSolidTerrain(nextX, nextY)) {
        const hitHorizontal = !isSolidTerrain(p.x, nextY);
        if (hitHorizontal) {
          p.vx = -p.vx * p.bounce;
          p.y = nextY;
        } else {
          p.vy = -p.vy * p.bounce;
          p.vx *= 0.72;
          // If resting with tiny residual bounce, stop jittering
          if (Math.abs(p.vy) < 22) {
            p.vy = 0;
            p.vx *= 0.6;
          }
        }
        p.vRot *= 0.65;
        p.bounces++;
      } else {
        p.x = nextX;
        p.y = nextY;
      }

      p.rotation += p.vRot * dt;
    }

    // 2. Shockwaves
    for (let i = 0; i < this.shockwaves.length; i++) {
      const sw = this.shockwaves[i];
      if (!sw.active) continue;
      sw.age += dt;
      if (sw.age >= sw.maxAge) {
        sw.active = false;
        continue;
      }
      const t = sw.age / sw.maxAge;
      const eased = 1 - Math.pow(1 - t, 3);
      sw.radius = sw.maxRadius * eased;
    }

    // 2b. Nano Banana additive painted bursts
    for (let i = 0; i < this.paintedBursts.length; i++) {
      const b = this.paintedBursts[i];
      if (!b.active) continue;
      b.age += dt;
      if (b.age >= b.maxAge) {
        b.active = false;
        continue;
      }
      b.rotation += b.vRot * dt;
    }

    // 3. Floating combat texts
    for (let i = 0; i < this.floatingTexts.length; i++) {
      const ft = this.floatingTexts[i];
      if (!ft.active) continue;
      ft.age += dt;
      if (ft.age >= ft.maxAge) {
        ft.active = false;
        continue;
      }
      ft.x += ft.vx * dt;
      ft.y += ft.vy * dt;
      ft.vy *= Math.max(0, 1 - 2.6 * dt);
    }

    // 4. Ultimate Cut-In banner timer
    if (this.ultimateCutIn.active) {
      this.ultimateCutIn.elapsedMs += dt * 1000;
      if (this.ultimateCutIn.elapsedMs >= this.ultimateCutIn.durationMs) {
        this.ultimateCutIn.active = false;
      }
    }
  }

  /** Renders ambient weather, shockwaves, pooled particles (normal + additive), and floating texts. */
  public render(ctx: CanvasRenderingContext2D): void {
    this.renderEffects(ctx);
    this.renderFloatingTexts(ctx);
  }

  public renderEffects(ctx: CanvasRenderingContext2D): void {
    // 1. Ambient weather
    for (let i = 0; i < this.ambient.length; i++) {
      const a = this.ambient[i];
      if (!a.active) continue;
      ctx.save();
      ctx.globalAlpha = a.alpha;
      ctx.translate(a.x, a.y);
      ctx.rotate(a.rot);
      ctx.fillStyle = a.color;
      if (a.kind === 'leaves') {
        ctx.beginPath();
        ctx.ellipse(0, 0, a.size, a.size * 0.48, 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        if (a.kind === 'embers' || a.kind === 'sparks') {
          ctx.globalCompositeOperation = 'lighter';
        }
        ctx.beginPath();
        ctx.arc(0, 0, a.size * 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 2. Non-additive particles first (smoke, dust, rock debris, shell casings)
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active || p.additive) continue;
      this.drawParticle(ctx, p);
    }

    // 3. Shockwave rings
    for (let i = 0; i < this.shockwaves.length; i++) {
      const sw = this.shockwaves[i];
      if (!sw.active) continue;
      this.drawShockwave(ctx, sw);
    }

    // 4. Additive bloom, painted Nano Banana elemental bursts, flashes, sparks, embers, cosmetic stars
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < this.paintedBursts.length; i++) {
      const b = this.paintedBursts[i];
      if (!b.active) continue;
      const img = getVfxBurstImage(b.artId);
      if (!img) continue;
      const t = b.age / b.maxAge;
      const easeOut = 1 - Math.pow(1 - t, 2.5);
      const size = b.size + (b.endSize - b.size) * easeOut;
      const alpha = b.alpha * (t < 0.16 ? 0.55 + (t / 0.16) * 0.45 : Math.pow(1 - (t - 0.16) / 0.84, 1.35));
      if (alpha <= 0.01) continue;
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      ctx.translate(b.x, b.y);
      ctx.rotate(b.rotation);
      ctx.drawImage(img, -size * 0.5, -size * 0.5, size, size);
      ctx.restore();
    }
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active || !p.additive) continue;
      this.drawParticle(ctx, p);
    }
    ctx.restore();
  }

  public renderFloatingTexts(ctx: CanvasRenderingContext2D): void {
    // 5. Floating combat text callouts
    for (let i = 0; i < this.floatingTexts.length; i++) {
      const ft = this.floatingTexts[i];
      if (!ft.active) continue;
      const t = ft.age / ft.maxAge;
      const pop = t < 0.16 ? 0.7 + (t / 0.16) * 0.45 : 1.15 - Math.min(0.15, (t - 0.16) * 0.35);
      const alpha = t > 0.65 ? Math.max(0, 1 - (t - 0.65) / 0.35) : 1;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(ft.x, ft.y);
      const s = ft.scale * pop;
      ctx.scale(s, s);
      ctx.font = '900 18px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 4.2;
      ctx.strokeStyle = 'rgba(10, 14, 24, 0.92)';
      ctx.strokeText(ft.text, 0, 0);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, 0, 0);
      ctx.restore();
    }
  }

  private drawParticle(ctx: CanvasRenderingContext2D, p: VfxParticle): void {
    const t = p.age / p.maxAge;
    const size = p.size + (p.endSize - p.size) * t;
    if (size <= 0.1) return;
    const alpha = p.alpha * (1 - t);
    if (alpha <= 0.01) return;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rotation);

    if (p.kind === 'flash' || p.kind === 'bloom') {
      const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, size);
      grad.addColorStop(0, p.secondaryColor);
      grad.addColorStop(0.42, p.color);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, size, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.kind === 'debris') {
      ctx.fillStyle = p.color;
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-size * 0.6, -size * 0.4);
      ctx.lineTo(size * 0.55, -size * 0.55);
      ctx.lineTo(size * 0.65, size * 0.4);
      ctx.lineTo(-size * 0.4, size * 0.6);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (p.kind === 'shard') {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.moveTo(0, -size);
      ctx.lineTo(size * 0.5, 0);
      ctx.lineTo(0, size);
      ctx.lineTo(-size * 0.5, 0);
      ctx.closePath();
      ctx.fill();
    } else if (p.kind === 'star') {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.moveTo(0, -size);
      ctx.lineTo(size * 0.28, -size * 0.28);
      ctx.lineTo(size, 0);
      ctx.lineTo(size * 0.28, size * 0.28);
      ctx.lineTo(0, size);
      ctx.lineTo(-size * 0.28, size * 0.28);
      ctx.lineTo(-size, 0);
      ctx.lineTo(-size * 0.28, -size * 0.28);
      ctx.closePath();
      ctx.fill();
    } else if (p.kind === 'casing') {
      ctx.fillStyle = p.color;
      ctx.strokeStyle = p.secondaryColor;
      ctx.lineWidth = 1;
      ctx.fillRect(-size * 0.75, -size * 0.35, size * 1.5, size * 0.7);
      ctx.strokeRect(-size * 0.75, -size * 0.35, size * 1.5, size * 0.7);
    } else if (p.kind === 'spark') {
      ctx.strokeStyle = p.color;
      ctx.lineWidth = Math.max(1.2, size * 0.55);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-size * 1.8, 0);
      ctx.lineTo(size * 1.2, 0);
      ctx.stroke();
    } else {
      // smoke, dust, trail, ember
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private drawShockwave(ctx: CanvasRenderingContext2D, sw: VfxShockwave): void {
    const t = sw.age / sw.maxAge;
    const alpha = Math.max(0, 1 - t);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = alpha * 0.92;
    ctx.translate(sw.x, sw.y);
    ctx.strokeStyle = sw.color;
    ctx.lineWidth = Math.max(1, sw.lineWidth * (1 - t * 0.65));

    if (sw.style === 'cyber') {
      ctx.setLineDash([12, 7]);
      ctx.beginPath();
      ctx.arc(0, 0, sw.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      // 8 holographic tick rays
      ctx.strokeStyle = sw.secondaryColor;
      ctx.lineWidth = 2;
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4 + t * 0.7;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * sw.radius * 0.84, Math.sin(a) * sw.radius * 0.84);
        ctx.lineTo(Math.cos(a) * sw.radius * 1.08, Math.sin(a) * sw.radius * 1.08);
        ctx.stroke();
      }
    } else if (sw.style === 'frost') {
      // Crystalline octagon ring
      ctx.beginPath();
      for (let i = 0; i <= 8; i++) {
        const a = (i * Math.PI) / 4 + 0.2;
        const rx = Math.cos(a) * sw.radius;
        const ry = Math.sin(a) * sw.radius;
        if (i === 0) ctx.moveTo(rx, ry);
        else ctx.lineTo(rx, ry);
      }
      ctx.stroke();
    } else if (sw.style === 'gold') {
      ctx.beginPath();
      ctx.arc(0, 0, sw.radius, 0, Math.PI * 2);
      ctx.stroke();
      // Imperial sunburst spikes
      ctx.strokeStyle = sw.secondaryColor;
      ctx.lineWidth = 2.4;
      for (let i = 0; i < 12; i++) {
        const a = (i * Math.PI) / 6;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * sw.radius * 0.78, Math.sin(a) * sw.radius * 0.78);
        ctx.lineTo(Math.cos(a) * sw.radius * 1.14, Math.sin(a) * sw.radius * 1.14);
        ctx.stroke();
      }
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, sw.radius, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * Renders the dramatic 0.52s comic-artillery "POW!" Ultimate Cut-In banner in screen space.
   */
  public renderUltimateOverlay(
    ctx: CanvasRenderingContext2D,
    canvasWidth: number,
    canvasHeight: number
  ): void {
    const u = this.ultimateCutIn;
    if (!u.active) return;

    const t = Math.min(1, u.elapsedMs / Math.max(1, u.durationMs));
    const slideIn = t < 0.22 ? t / 0.22 : 1;
    const fadeOut = t > 0.78 ? Math.max(0, 1 - (t - 0.78) / 0.22) : 1;
    const easeOut = 1 - Math.pow(1 - slideIn, 3);

    const primary = u.team === 'alpha' ? '#0ea5e9' : '#f43f5e';
    const accent = '#facc15';
    const bandY = canvasHeight * 0.34;
    const bandH = Math.max(94, canvasHeight * 0.16);

    ctx.save();
    ctx.globalAlpha = fadeOut;

    // Dramatic dark diagonal vignette flash
    ctx.fillStyle = 'rgba(7, 11, 22, 0.42)';
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);

    // Slanted speed-line banner ribbon
    ctx.save();
    ctx.translate(canvasWidth * 0.5, bandY);
    ctx.rotate(-0.045);

    const ribbonW = canvasWidth * 1.25;
    const offsetX = (1 - easeOut) * (u.team === 'alpha' ? -canvasWidth * 0.6 : canvasWidth * 0.6);
    ctx.translate(offsetX, 0);

    const grad = ctx.createLinearGradient(-ribbonW * 0.5, 0, ribbonW * 0.5, 0);
    grad.addColorStop(0, '#0f172a');
    grad.addColorStop(0.25, primary);
    grad.addColorStop(0.75, '#f97316');
    grad.addColorStop(1, '#0f172a');

    ctx.fillStyle = grad;
    ctx.fillRect(-ribbonW * 0.5, -bandH * 0.5, ribbonW, bandH);

    // Crisp gold borders
    ctx.fillStyle = accent;
    ctx.fillRect(-ribbonW * 0.5, -bandH * 0.5, ribbonW, 5);
    ctx.fillRect(-ribbonW * 0.5, bandH * 0.5 - 5, ribbonW, 5);

    // Comic speed lines
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = 2;
    for (let i = -4; i <= 4; i++) {
      const ly = i * 11;
      ctx.beginPath();
      ctx.moveTo(-ribbonW * 0.4, ly);
      ctx.lineTo(ribbonW * 0.4, ly);
      ctx.stroke();
    }

    // Bold "POW! ULTIMATE" headline + unit/weapon subtitle
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'italic 900 44px system-ui, -apple-system, sans-serif';
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#090d16';
    ctx.strokeText('POW! ULTIMATE', 0, -10);
    ctx.fillStyle = '#fef08a';
    ctx.fillText('POW! ULTIMATE', 0, -10);

    ctx.font = '800 18px system-ui, -apple-system, sans-serif';
    ctx.lineWidth = 4;
    const sub = `${u.unitName.toUpperCase()}  •  ${u.weaponName.toUpperCase()}`;
    ctx.strokeText(sub, 0, 24);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(sub, 0, 24);

    ctx.restore();
    ctx.restore();
  }

  public clear(): void {
    for (const p of this.particles) p.active = false;
    for (const sw of this.shockwaves) sw.active = false;
    for (const b of this.paintedBursts) b.active = false;
    for (const ft of this.floatingTexts) ft.active = false;
    for (const a of this.ambient) a.active = false;
    this.ultimateCutIn.active = false;
  }

  public getParticlePoolCapacity(): number {
    return this.particles.length;
  }

  public getActiveParticleCount(): number {
    let count = 0;
    for (let i = 0; i < this.particles.length; i++) {
      if (this.particles[i].active) count++;
    }
    return count;
  }

  public getActiveShockwaveCount(): number {
    let count = 0;
    for (let i = 0; i < this.shockwaves.length; i++) {
      if (this.shockwaves[i].active) count++;
    }
    return count;
  }

  public getActiveFloatingTextCount(): number {
    let count = 0;
    for (let i = 0; i < this.floatingTexts.length; i++) {
      if (this.floatingTexts[i].active) count++;
    }
    return count;
  }

  public getParticles(): ReadonlyArray<Readonly<VfxParticle>> {
    return this.particles;
  }

  public isUltimateCutInActive(): boolean {
    return this.ultimateCutIn.active;
  }
}
