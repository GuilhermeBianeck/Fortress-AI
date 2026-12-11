// Multi-Phase PvE Boss Raid Controller (Ironclad Dreadnought).
// Phase 1 -> Phase 2 at 55% HP, 3 destructible armor plates, glowing core weakspot,
// telegraphed attack reticles, wind storm hazard, and summoned Forge Drone minions.
// Pure headless TypeScript — zero DOM imports.

import { DEFAULT_COSMETIC_LOADOUT, type BossTelegraph, type EngineState, type UnitState } from '@shared/types';
import type { TypedEventBus } from '@shared/events';
import { getDefaultBossConfig, getMapConfig } from '@core/configLoader';
import type { TerrainBitmask } from '@core/terrain';
import type { Mulberry32 } from '@core/prng';

export function createBossUnit(state: EngineState, terrain: TerrainBitmask): UnitState {
  const bossCfg = getDefaultBossConfig();
  const mapCfg = getMapConfig(state.mapId);
  const defaultBravo = mapCfg.spawnPoints.bravo[0] ?? { x: 1260, y: 380 };
  const bravo0Occupied = state.units.some(
    (u) => u.team === 'bravo' && Math.abs(u.x - defaultBravo.x) < 80,
  );
  const spawn =
    mapCfg.spawnPoints.boss ??
    (bravo0Occupied ? mapCfg.spawnPoints.bravo[1] : undefined) ??
    defaultBravo;
  const surfaceY = terrain.findSurfaceY(spawn.x, 80) ?? spawn.y;

  return {
    id: 'boss_dreadnought',
    name: bossCfg.name,
    team: 'bravo',
    isAI: true,
    isBoss: true,
    isMinion: false,
    aiDifficulty: 'hard',
    aiArchetype: 'demolitionist',
    x: spawn.x,
    y: surfaceY,
    vx: 0,
    vy: 0,
    facing: -1,
    slopeAngleRad: 0,
    grounded: true,
    airborneTime: 0,
    fallStartY: surfaceY,
    hp: bossCfg.maxHp,
    maxHp: bossCfg.maxHp,
    shieldHp: 0,
    ap: 100,
    maxAp: 100,
    rage: 0,
    maxRage: 100,
    turnDelay: 35,
    alive: true,
    weaponId: 'mortar',
    aimAngleDeg: 55,
    lastPower: null,
    lastAngleDeg: null,
    activeModifiers: [],
    powerBoostActive: false,
    diggingChargeActive: false,
    ultimateArmed: false,
    teleportArmed: false,
    itemUses: {
      paper_plane: 0,
      shield: 0,
      heal: 0,
      wind_reversal: 0,
      digging_charge: 0,
      power_boost: 0,
    },
    statuses: [],
    bossPhase: 1,
    armorPlates: bossCfg.armorPlates.map((p) => ({
      id: p.id,
      offsetX: p.offsetX,
      offsetY: p.offsetY,
      hp: p.maxHp,
      maxHp: p.maxHp,
      destroyed: false,
    })),
    telegraph: null,
    cosmetics: { ...DEFAULT_COSMETIC_LOADOUT },
  };
}

export interface BossDamageMitigation {
  hullDamage: number;
  hitCoreWeakspot: boolean;
  plateDestroyedId?: string;
  phaseChangedTo2: boolean;
}

/**
 * Routes incoming damage through intact armor plates or grants weakspot Core bonus when plates are broken.
 */
export function resolveBossArmorAndPhase(
  boss: UnitState,
  rawDamage: number,
  impactX: number,
  impactY: number,
  events: TypedEventBus,
): BossDamageMitigation {
  const bossCfg = getDefaultBossConfig();
  let hullDamage = rawDamage;
  let hitCoreWeakspot = false;
  let plateDestroyedId: string | undefined;

  const plates = boss.armorPlates ?? [];
  const intactPlates = plates.filter((p) => !p.destroyed);

  if (intactPlates.length > 0) {
    // Pick nearest intact plate to impact point
    let nearest = intactPlates[0]!;
    let bestDist = Infinity;
    for (const p of intactPlates) {
      const px = boss.x + p.offsetX;
      const py = boss.y - 36 + p.offsetY;
      const d = Math.hypot(impactX - px, impactY - py);
      if (d < bestDist) {
        bestDist = d;
        nearest = p;
      }
    }

    if (bestDist <= 78) {
      const plateDmg = Math.round(rawDamage * 0.75);
      nearest.hp = Math.max(0, nearest.hp - plateDmg);
      hullDamage = Math.round(rawDamage * 0.55);
      if (nearest.hp <= 0) {
        nearest.destroyed = true;
        plateDestroyedId = nearest.id;
      }
    }
  } else {
    // All armor plates shattered — exposed Reactor Core takes 1.35x bonus damage!
    hullDamage = Math.round(rawDamage * bossCfg.coreWeakspotBonus);
    hitCoreWeakspot = true;
  }

  const projectedHp = Math.max(0, boss.hp - hullDamage);
  let phaseChangedTo2 = false;
  if (boss.bossPhase === 1 && projectedHp > 0 && projectedHp / boss.maxHp <= bossCfg.phase2HpRatio) {
    boss.bossPhase = 2;
    phaseChangedTo2 = true;
    events.emit('BOSS_PHASE_CHANGED', {
      bossId: boss.id,
      phase: 2,
      hp: projectedHp,
    });
  }

  return { hullDamage, hitCoreWeakspot, plateDestroyedId, phaseChangedTo2 };
}

export interface BossActionCallbacks {
  spawnMeteorVolley: (boss: UnitState, targetX: number, count: number, damage: number) => void;
  spawnLaserBlast: (boss: UnitState, targetX: number, targetY: number, radius: number, damage: number) => void;
  triggerWindStorm: (boss: UnitState, newWind: number) => void;
  summonMinion: (boss: UnitState, spawnX: number) => void;
}

/**
 * Executes the boss's currently telegraphed attack (if ready) and queues the next telegraphed attack
 * so players always get a clear tactical telegraph reticle to react to!
 */
export function executeBossTurn(
  state: EngineState,
  boss: UnitState,
  prng: Mulberry32,
  callbacks: BossActionCallbacks,
): void {
  const bossCfg = getDefaultBossConfig();
  const players = state.units.filter((u) => u.alive && u.team === 'alpha');
  if (players.length === 0) return;

  const target = players[prng.nextInt(0, players.length - 1)]!;

  // 1. Resolve existing telegraph if present
  if (boss.telegraph) {
    const tel = boss.telegraph;
    switch (tel.kind) {
      case 'meteor_barrage':
        callbacks.spawnMeteorVolley(
          boss,
          tel.targetX,
          boss.bossPhase === 2 ? 4 : 3,
          boss.bossPhase === 2 ? 125 : 95,
        );
        break;
      case 'laser_sweep':
        callbacks.spawnLaserBlast(boss, tel.targetX, tel.targetY, tel.radius, 185);
        break;
      case 'wind_storm': {
        const stormScale = Math.max(0.35, Math.min(1.25, state.windScale ?? 1));
        const baseStorm = prng.next() < 0.5 ? -9.5 : 9.5;
        const stormWind =
          stormScale === 1 ? baseStorm : Math.round(baseStorm * stormScale * 10) / 10;
        callbacks.triggerWindStorm(boss, stormWind);
        callbacks.spawnMeteorVolley(boss, tel.targetX, 2, 95);
        break;
      }
      case 'minion_summon': {
        const aliveMinions = state.units.filter((u) => u.alive && u.isMinion).length;
        if (aliveMinions < 2) {
          const offset = prng.nextInt(-220, -110);
          callbacks.summonMinion(boss, Math.max(260, boss.x + offset));
        } else {
          callbacks.spawnMeteorVolley(boss, tel.targetX, 2, 95);
        }
        break;
      }
    }
  } else {
    // Turn 1 opening salvo before first telegraph triggers
    callbacks.spawnMeteorVolley(boss, target.x, 2, 85);
  }

  // 2. Schedule next telegraph reticle sequentially through the phase cycle
  const cycle = boss.bossPhase === 2 ? bossCfg.phase2Cycle : bossCfg.phase1Cycle;
  const prevIdx = boss.telegraph ? cycle.indexOf(boss.telegraph.kind) : -1;
  const kind = cycle[(prevIdx + 1) % cycle.length]!;
  const nextTelegraph: BossTelegraph = {
    kind,
    targetX: target.x + prng.nextFloat(-25, 25),
    targetY: target.y,
    radius: kind === 'laser_sweep' ? 92 : 76,
    triggersOnTurn: state.turnNumber + 1,
  };
  boss.telegraph = nextTelegraph;
  boss.turnDelay += boss.bossPhase === 2 ? 95 : 112;
}
