// Pure headless deterministic 60 Hz GameEngine.
// Runs identically in Node.js (WebSocket server, Vitest, 600+ balance sims) and Browser.
// ZERO DOM, Canvas, React, or WebAudio imports allowed!

import {
  DEFAULT_TURN_TIMER_SEC,
  FIXED_DT,
  MAX_POWER,
  MIN_POWER,
  RAGE_MAX,
  TERRAIN_MAT,
  UNIT_BASE_AP,
  UNIT_BASE_HP,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '@shared/constants';
import { TypedEventBus } from '@shared/events';
import type { SerializedSnapshot } from '@shared/protocol';
import {
  DEFAULT_COSMETIC_LOADOUT,
  type AIArchetype,
  type AIDifficulty,
  type CommandResult,
  type CosmeticLoadout,
  type ElementType,
  type EngineState,
  type GameCommand,
  type ItemId,
  type MapId,
  type MatchMode,
  type ProjectileState,
  type StoryMonsterId,
  type TeamId,
  type UnitState,
  type WeaponId,
} from '@shared/types';
import {
  getAllItems,
  getDefaultBossConfig,
  getMapConfig,
  getPhysicsConfig,
  getWeaponConfig,
  type PhysicsConfig,
} from './configLoader';
import { computeStateHash } from './hash';
import {
  clamp,
  computeLaunchVelocity,
  computeWorldAngleRad,
  getMuzzlePosition,
  moveUnitOnTerrain,
  stepProjectile,
  stepUnitPhysics,
} from './physics';
import { Mulberry32 } from './prng';
import { TerrainBitmask } from './terrain';
import {
  addOrRefreshStatus,
  beginNextTurn,
  checkMatchWinner,
  computeShotCombo,
  createBossUnit,
  executeBossTurn,
  resolveBossArmorAndPhase,
  resolveElementalReactions,
  toggleComboModifier,
  applyTacticalItem,
} from '@gameplay/index';

export interface UnitSpawnSpec {
  id: string;
  name: string;
  team: TeamId;
  isAI: boolean;
  aiDifficulty?: AIDifficulty;
  aiArchetype?: AIArchetype;
  weaponId: WeaponId;
  cosmetics?: Partial<CosmeticLoadout>;
  hp?: number;
  monsterId?: StoryMonsterId;
  monsterScale?: number;
  storyDamageScale?: number;
  storyCarveScale?: number;
  startingShieldHp?: number;
  startingApBonus?: number;
  extraItemUses?: Partial<Record<ItemId, number>>;
}

export interface MatchInitOptions {
  seed: number;
  mapId: MapId;
  mode: MatchMode;
  units: UnitSpawnSpec[];
  enableTurnTimer?: boolean;
  windScale?: number;
  includeBossRaidUnit?: boolean;
}

export class GameEngine {
  readonly events: TypedEventBus;
  readonly physics: PhysicsConfig;
  state: EngineState;
  terrain: TerrainBitmask;
  private prng: Mulberry32;
  private settleTicks = 0;
  private bossThinkTicks = 0;
  private extraTurnUnitId: string | null = null;
  private inBonusTurn = false;
  private lastAttackerByUnit = new Map<string, string>();
  private enableTurnTimer: boolean;
  private minionCounter = 0;

  constructor(options: MatchInitOptions, events?: TypedEventBus) {
    this.events = events ?? new TypedEventBus();
    this.physics = getPhysicsConfig();
    this.enableTurnTimer = options.enableTurnTimer ?? true;
    const windScale = clamp(options.windScale ?? 1, 0, 1.5);
    this.prng = new Mulberry32(options.seed);
    this.terrain = TerrainBitmask.generate(options.mapId, options.seed);

    const mapCfg = getMapConfig(options.mapId);
    const windCeiling =
      windScale === 1
        ? 10
        : Math.min(10, Math.max(0, Math.round(10 * windScale * 10) / 10));
    const rawInitialWind =
      Math.round(this.prng.nextFloat(-5.5, 5.5) * mapCfg.windBias * windScale * 10) / 10;
    const initialWind = clamp(rawInitialWind, -windCeiling, windCeiling);

    const defaultItemUses = {} as Record<ItemId, number>;
    for (const item of getAllItems()) {
      defaultItemUses[item.id] = item.usesPerMatch;
    }

    const alphaSpawns = mapCfg.spawnPoints.alpha;
    const bravoSpawns = mapCfg.spawnPoints.bravo;
    let alphaIdx = 0;
    let bravoIdx = 0;

    const units: UnitState[] = options.units.map((spec, idx) => {
      const spawnList = spec.team === 'alpha' ? alphaSpawns : bravoSpawns;
      const sIdx = spec.team === 'alpha' ? alphaIdx++ : bravoIdx++;
      const spawn = spawnList[sIdx % spawnList.length] ?? {
        x: spec.team === 'alpha' ? 320 : 1280,
        y: 420,
      };
      const surfY = this.terrain.findSurfaceY(spawn.x, 40) ?? spawn.y;
      const facing: 1 | -1 = spec.team === 'alpha' ? 1 : -1;
      const weaponCfg = getWeaponConfig(spec.weaponId);
      const defaultAngle = clamp(45, weaponCfg.minAngleDeg, weaponCfg.maxAngleDeg);
      const maxAp = UNIT_BASE_AP + Math.max(0, Math.floor(spec.startingApBonus ?? 0));
      const startingShield = Math.max(0, Math.floor(spec.startingShieldHp ?? 0));
      const unitItemUses: Record<ItemId, number> = { ...defaultItemUses };
      if (spec.extraItemUses) {
        for (const [k, extra] of Object.entries(spec.extraItemUses) as Array<[ItemId, number]>) {
          if (extra > 0 && k in unitItemUses) {
            unitItemUses[k] = unitItemUses[k] + Math.floor(extra);
          }
        }
      }

      const initialTurnDelay =
        options.mode === 'story'
          ? spec.team === 'alpha'
            ? spec.isAI
              ? 25
              : 0
            : 45 + Math.max(0, bravoIdx - 1) * 45
          : idx * 10;

      return {
        id: spec.id,
        name: spec.name,
        team: spec.team,
        isAI: spec.isAI,
        isBoss: false,
        isMinion: false,
        aiDifficulty: spec.aiDifficulty,
        aiArchetype: spec.aiArchetype,
        x: spawn.x,
        y: surfY,
        vx: 0,
        vy: 0,
        facing,
        slopeAngleRad: this.terrain.getSlopeAngleRad(spawn.x, surfY),
        grounded: true,
        airborneTime: 0,
        fallStartY: surfY,
        hp: spec.hp ?? UNIT_BASE_HP,
        maxHp: spec.hp ?? UNIT_BASE_HP,
        shieldHp: startingShield,
        ap: maxAp,
        maxAp,
        rage: 0,
        maxRage: RAGE_MAX,
        turnDelay: initialTurnDelay,
        alive: true,
        weaponId: spec.weaponId,
        aimAngleDeg: defaultAngle,
        lastPower: null,
        lastAngleDeg: null,
        activeModifiers: [],
        powerBoostActive: false,
        diggingChargeActive: false,
        ultimateArmed: false,
        teleportArmed: false,
        itemUses: unitItemUses,
        statuses:
          startingShield > 0
            ? [{ type: 'shielded' as const, turnsRemaining: 99, magnitude: startingShield }]
            : [],
        monsterId: spec.monsterId,
        monsterScale: spec.monsterScale,
        storyDamageScale: spec.storyDamageScale,
        storyCarveScale: spec.storyCarveScale,
        cosmetics: { ...DEFAULT_COSMETIC_LOADOUT, ...(spec.cosmetics ?? {}) },
      };
    });

    const initialWaterY =
      mapCfg.hazardType === 'void'
        ? WORLD_HEIGHT + 40
        : mapCfg.hazardType === 'lava'
          ? 795
          : 765;

    const openingActiveUnit =
      options.mode === 'story'
        ? (units.find((u) => u.team === 'alpha' && !u.isAI) ?? units[0])
        : units[0];

    this.state = {
      seed: options.seed,
      rngState: this.prng.getState(),
      tick: 0,
      turnNumber: 1,
      mode: options.mode,
      mapId: options.mapId,
      phase: 'aiming',
      activeUnitId: openingActiveUnit?.id ?? '',
      turnTimerSec: DEFAULT_TURN_TIMER_SEC,
      turnTimerEnabled: this.enableTurnTimer,
      wind: initialWind,
      windScale,
      suddenDeath: false,
      suddenDeathWaterY: initialWaterY,
      nextProjectileId: 1,
      units,
      projectiles: [],
      winnerTeam: null,
      stats: {
        damageDealt: {},
        kills: {},
        pitfallKills: {},
        elementalReactions: {},
        highAngleHits: {},
        shotsFired: {},
        shotsHit: {},
        bossDefeated: false,
      },
      pendingShots: [],
    };

    if (options.mode === 'boss_raid' || options.includeBossRaidUnit) {
      const boss = createBossUnit(this.state, this.terrain);
      this.state.units.push(boss);
    }

    this.state.rngState = this.prng.getState();
    this.events.emit('TURN_STARTED', {
      turnNumber: this.state.turnNumber,
      activeUnitId: this.state.activeUnitId,
      wind: this.state.wind,
      suddenDeath: this.state.suddenDeath,
    });
  }

  getStateHash(): string {
    return computeStateHash(this.state, this.terrain);
  }

  getPhase(): EngineState['phase'] {
    return this.state.phase;
  }

  getActiveUnit(): UnitState | undefined {
    return this.state.units.find((u) => u.id === this.state.activeUnitId);
  }

  getUnit(id: string): UnitState | undefined {
    return this.state.units.find((u) => u.id === id);
  }

  serializeSnapshot(): SerializedSnapshot {
    this.state.rngState = this.prng.getState();
    return {
      state: structuredClone(this.state),
      terrainRle: this.terrain.serializeRle(),
      terrainWidth: this.terrain.width,
      terrainHeight: this.terrain.height,
      stateHash: this.getStateHash(),
    };
  }

  loadSnapshot(snapshot: SerializedSnapshot): void {
    this.state = structuredClone(snapshot.state);
    this.terrain = TerrainBitmask.deserializeRle(
      snapshot.terrainRle,
      snapshot.terrainWidth,
      snapshot.terrainHeight,
    );
    this.prng.setState(this.state.rngState);
    this.settleTicks = 0;
    this.bossThinkTicks = 0;
  }

  // ---------------------------------------------------------------------------
  // DETERMINISTIC COMMAND EXECUTION (identical for Humans, AI, WebSocket Server)
  // ---------------------------------------------------------------------------

  executeCommand(cmd: GameCommand): CommandResult {
    const unit = this.getUnit(cmd.unitId);
    if (!unit || !unit.alive) {
      return { accepted: false, reason: 'Unit not found or eliminated', stateHash: this.getStateHash() };
    }

    // Emotes are non-blocking social commands allowed at any time while alive
    if (cmd.type === 'EMOTE') {
      this.events.emit('EMOTE_SENT', { unitId: unit.id, emoteId: cmd.emoteId });
      return { accepted: true, stateHash: this.getStateHash() };
    }

    if (this.state.phase !== 'aiming') {
      return {
        accepted: false,
        reason: `Cannot execute ${cmd.type} during phase ${this.state.phase}`,
        stateHash: this.getStateHash(),
      };
    }

    if (this.state.activeUnitId !== cmd.unitId) {
      return { accepted: false, reason: 'Not this unit turn', stateHash: this.getStateHash() };
    }

    switch (cmd.type) {
      case 'MOVE': {
        const res = moveUnitOnTerrain(unit, cmd.direction, cmd.steps, this.terrain);
        if (res.movedPx > 0) {
          this.events.emit('UNIT_MOVED', {
            unitId: unit.id,
            x: unit.x,
            y: unit.y,
            facing: unit.facing,
            slopeAngleRad: unit.slopeAngleRad,
          });
          if (!unit.grounded) {
            this.state.phase = 'resolving';
            this.settleTicks = 0;
          }
        }
        return { accepted: true, stateHash: this.getStateHash() };
      }

      case 'AIM': {
        const w = getWeaponConfig(unit.weaponId);
        unit.aimAngleDeg = clamp(Math.round(cmd.angleDeg * 10) / 10, w.minAngleDeg, w.maxAngleDeg);
        return { accepted: true, stateHash: this.getStateHash() };
      }

      case 'SELECT_WEAPON': {
        const w = getWeaponConfig(cmd.weaponId);
        unit.weaponId = w.id;
        unit.aimAngleDeg = clamp(unit.aimAngleDeg, w.minAngleDeg, w.maxAngleDeg);
        return { accepted: true, stateHash: this.getStateHash() };
      }

      case 'TOGGLE_MODIFIER': {
        if (cmd.modifierId === 'double_turn' && this.inBonusTurn) {
          return {
            accepted: false,
            reason: 'Cannot chain Double Turn during a bonus turn',
            stateHash: this.getStateHash(),
          };
        }
        const res = toggleComboModifier(unit, cmd.modifierId);
        return { accepted: res.accepted, reason: res.reason, stateHash: this.getStateHash() };
      }

      case 'USE_ITEM': {
        const res = applyTacticalItem(this.state, unit, cmd.itemId, this.events);
        return { accepted: res.accepted, reason: res.reason, stateHash: this.getStateHash() };
      }

      case 'ARM_ULTIMATE': {
        if (cmd.armed && unit.rage < unit.maxRage) {
          return { accepted: false, reason: 'Rage meter is not full', stateHash: this.getStateHash() };
        }
        unit.ultimateArmed = cmd.armed;
        return { accepted: true, stateHash: this.getStateHash() };
      }

      case 'SKIP_TURN': {
        unit.turnDelay += 65;
        this.events.emit('TURN_DELAYED', {
          unitId: unit.id,
          addedDelay: 65,
          totalDelay: unit.turnDelay,
          reason: 'Skipped Turn',
        });
        this.state.phase = 'turn_transition';
        this.advanceTurn();
        return { accepted: true, stateHash: this.getStateHash() };
      }

      case 'FIRE': {
        return this.handleFireCommand(unit, cmd.angleDeg, cmd.power);
      }
    }
  }

  private handleFireCommand(unit: UnitState, rawAngleDeg: number, rawPower: number): CommandResult {
    const weapon = getWeaponConfig(unit.weaponId);
    const angleDeg = clamp(rawAngleDeg, weapon.minAngleDeg, weapon.maxAngleDeg);
    const power = clamp(rawPower, MIN_POWER, MAX_POWER);

    unit.aimAngleDeg = angleDeg;
    unit.lastAngleDeg = angleDeg;
    unit.lastPower = power;

    const isTeleport = unit.teleportArmed;
    const isUltimate = !isTeleport && unit.ultimateArmed && unit.rage >= unit.maxRage;
    const combo = computeShotCombo(
      unit,
      this.physics.ultimateDamageMultiplier,
      this.physics.ultimateCarveMultiplier,
    );

    if (isUltimate) {
      unit.rage = 0;
      unit.ultimateArmed = false;
      this.events.emit('ULTIMATE_TRIGGERED', {
        unitId: unit.id,
        unitName: unit.name,
        team: unit.team,
        weaponId: weapon.id,
      });
    }

    const worldAngleRad = computeWorldAngleRad(unit.facing, unit.slopeAngleRad, angleDeg);
    const unitDmgScale = unit.storyDamageScale ?? 1;
    const unitCarveScale = unit.storyCarveScale ?? 1;
    const dmgMult = isTeleport ? 0 : combo.damageMultiplier * unitDmgScale;
    const carveMult = isTeleport ? 0 : combo.carveMultiplier * unitCarveScale;

    // Fire first volley immediately
    this.spawnVolley(unit, weapon.id, worldAngleRad, power, dmgMult, carveMult, isUltimate, isTeleport);

    // Queue extra volleys from Triple Shot combo modifier
    const extraVolleys = isTeleport ? 0 : combo.volleyCount - 1;
    for (let v = 1; v <= extraVolleys; v++) {
      this.state.pendingShots.push({
        executeAtTick: this.state.tick + v * 14,
        ownerId: unit.id,
        weaponId: weapon.id,
        worldAngleRad,
        power,
        damageMultiplier: dmgMult,
        carveMultiplier: carveMult,
        isUltimate,
        isTeleport: false,
      });
    }

    // Apply turn delay (in Story Mode, prevent outnumbered 1v2 enemy turn-lapping & heavy item-lesson penalties)
    const isStory = this.state.mode === 'story';
    const effectiveExtraDelay =
      isStory && unit.team === 'alpha' && !unit.isAI
        ? Math.min(25, combo.extraTurnDelay)
        : combo.extraTurnDelay;
    let baseDelay = weapon.turnDelay + effectiveExtraDelay;
    if (isStory && unit.team === 'bravo' && unit.isAI) {
      const aliveAlpha = this.state.units.filter((u) => u.alive && u.team === 'alpha').length;
      const aliveBravo = this.state.units.filter((u) => u.alive && u.team === 'bravo' && !u.isBoss).length;
      if (aliveBravo > aliveAlpha) {
        baseDelay = Math.round(baseDelay * (1 + 0.36 * (aliveBravo - aliveAlpha)));
      }
    }
    if (combo.grantsExtraTurn && !this.inBonusTurn && this.extraTurnUnitId !== unit.id) {
      this.extraTurnUnitId = unit.id;
      unit.turnDelay += combo.extraTurnDelay;
    } else {
      unit.turnDelay += baseDelay + (this.inBonusTurn ? 55 : 0);
    }

    this.events.emit('TURN_DELAYED', {
      unitId: unit.id,
      addedDelay: baseDelay,
      totalDelay: unit.turnDelay,
      reason: weapon.name,
    });

    unit.teleportArmed = false;
    unit.powerBoostActive = false;
    unit.diggingChargeActive = false;
    unit.activeModifiers = [];

    this.state.stats.shotsFired[unit.id] = (this.state.stats.shotsFired[unit.id] ?? 0) + 1;
    this.state.phase = 'resolving';
    this.settleTicks = 0;
    this.state.rngState = this.prng.getState();

    return { accepted: true, stateHash: this.getStateHash() };
  }

  private spawnVolley(
    unit: UnitState,
    weaponId: WeaponId,
    worldAngleRad: number,
    power: number,
    damageMultiplier: number,
    carveMultiplier: number,
    isUltimate: boolean,
    isTeleport: boolean,
  ): void {
    const weapon = getWeaponConfig(weaponId);
    const count = isTeleport ? 1 : weapon.projectileCount;
    const spreadRad = (weapon.spreadDeg * Math.PI) / 180;

    for (let i = 0; i < count; i++) {
      const offset = count === 1 ? 0 : (i - (count - 1) / 2) * spreadRad;
      const rad = worldAngleRad + offset;
      const muzzle = getMuzzlePosition(unit, rad);
      const vel = computeLaunchVelocity(rad, power, weapon, this.physics);

      const proj: ProjectileState = {
        id: this.state.nextProjectileId++,
        ownerId: unit.id,
        team: unit.team,
        weaponId: weapon.id,
        element: weapon.element,
        x: muzzle.x,
        y: muzzle.y,
        vx: vel.x,
        vy: vel.y,
        ageTicks: 0,
        maxTicks: this.physics.maxProjectileTicks,
        damageMultiplier,
        carveMultiplier,
        bouncesLeft: isTeleport ? 0 : weapon.bounces,
        burrowTicksLeft: isTeleport ? 0 : weapon.burrowTicks,
        hasSplit: false,
        isSubmunition: false,
        isUltimate,
        isTeleport,
        isAirStrikeBeacon: !isTeleport && weapon.airStrikeMissiles > 0,
        boomerangSign: vel.x >= 0 ? 1 : -1,
        active: true,
      };
      this.state.projectiles.push(proj);

      this.events.emit('PROJECTILE_FIRED', {
        projectileId: proj.id,
        ownerId: unit.id,
        weaponId: weapon.id,
        x: proj.x,
        y: proj.y,
        vx: proj.vx,
        vy: proj.vy,
        angleDeg: unit.aimAngleDeg,
        power,
        isUltimate,
      });
    }
  }

  // ---------------------------------------------------------------------------
  // FIXED 60 HZ DETERMINISTIC SIMULATION STEP
  // ---------------------------------------------------------------------------

  stepTick(): void {
    if (this.state.phase === 'match_over') return;

    // During human aiming, only tick turn timer (keeps state.tick invariant to network latency!)
    if (this.state.phase === 'aiming') {
      const active = this.getActiveUnit();
      if (active?.isBoss) {
        this.state.tick++;
        this.bossThinkTicks++;
        if (this.bossThinkTicks >= 20) {
          this.bossThinkTicks = 0;
          this.executeBossAutomatedTurn(active);
        }
        this.state.rngState = this.prng.getState();
        return;
      }
      if (this.enableTurnTimer) {
        this.state.turnTimerSec = Math.max(0, this.state.turnTimerSec - FIXED_DT);
        if (this.state.turnTimerSec <= 0 && active) {
          this.executeCommand({ type: 'SKIP_TURN', unitId: active.id });
        }
      }
      return;
    }

    this.state.tick++;

    // 1. Fire any scheduled pending volley shots
    if (this.state.pendingShots.length > 0) {
      const remaining: EngineState['pendingShots'] = [];
      for (const ps of this.state.pendingShots) {
        if (ps.executeAtTick <= this.state.tick) {
          const owner = this.getUnit(ps.ownerId);
          if (owner && owner.alive) {
            this.spawnVolley(
              owner,
              ps.weaponId,
              ps.worldAngleRad,
              ps.power,
              ps.damageMultiplier,
              ps.carveMultiplier,
              ps.isUltimate,
              ps.isTeleport,
            );
          }
        } else {
          remaining.push(ps);
        }
      }
      this.state.pendingShots = remaining;
    }

    // 2. Step all active projectiles
    const newlySpawned: ProjectileState[] = [];
    for (const proj of this.state.projectiles) {
      if (!proj.active) continue;
      const weapon = getWeaponConfig(proj.weaponId);
      const outcome = stepProjectile(
        proj,
        weapon,
        this.state.wind,
        this.physics,
        this.terrain,
        this.state.units,
        this.state.suddenDeathWaterY,
      );

      if (outcome.splitTriggered && weapon.clusterCount > 0) {
        for (let k = 0; k < weapon.clusterCount; k++) {
          const spread = (k - (weapon.clusterCount - 1) / 2) * 38;
          newlySpawned.push({
            ...proj,
            id: this.state.nextProjectileId++,
            vx: proj.vx + spread,
            vy: proj.vy - 25 + Math.abs(spread) * 0.2,
            hasSplit: true,
            isSubmunition: true,
            active: true,
          });
        }
        proj.active = false;
        continue;
      }

      if (outcome.hit) {
        this.handleProjectileImpact(
          proj,
          outcome.hitX,
          outcome.hitY,
          outcome.hitMaterial,
          outcome.directHitUnitId,
          newlySpawned,
        );
      }
    }

    if (newlySpawned.length > 0) {
      this.state.projectiles.push(...newlySpawned);
    }
    this.state.projectiles = this.state.projectiles.filter((p) => p.active);

    // 4. Step unit gravity, fall damage, pitfall & hazard KOs
    const mapCfg = getMapConfig(this.state.mapId);
    let anyUnitMoving = false;
    for (const u of this.state.units) {
      if (!u.alive) continue;
      const physRes = stepUnitPhysics(
        u,
        this.physics,
        this.terrain,
        this.state.suddenDeathWaterY,
        mapCfg.hazardType,
      );
      if (!u.grounded || Math.abs(u.vx) > 2 || Math.abs(u.vy) > 2) {
        anyUnitMoving = true;
      }
      if (physRes.fellReason) {
        const attackerId = this.lastAttackerByUnit.get(u.id);
        this.events.emit('UNIT_FELL', {
          unitId: u.id,
          attackerId,
          x: u.x,
          y: u.y,
          reason: physRes.fellReason,
          damage: physRes.fallDamage,
          ko: physRes.ko,
        });
        if (physRes.ko) {
          if (attackerId && attackerId !== u.id) {
            this.state.stats.kills[attackerId] = (this.state.stats.kills[attackerId] ?? 0) + 1;
            if (
              physRes.fellReason === 'pitfall' ||
              physRes.fellReason === 'water' ||
              physRes.fellReason === 'lava'
            ) {
              this.state.stats.pitfallKills[attackerId] =
                (this.state.stats.pitfallKills[attackerId] ?? 0) + 1;
            }
          }
          // Even self/environmental pitfalls still count toward pitfall statistics under 'environment'
          if (
            (!attackerId || attackerId === u.id) &&
            (physRes.fellReason === 'pitfall' ||
              physRes.fellReason === 'water' ||
              physRes.fellReason === 'lava')
          ) {
            this.state.stats.pitfallKills['_env'] =
              (this.state.stats.pitfallKills['_env'] ?? 0) + 1;
          }
        }
      }
    }

    // 5. Check match victory condition
    const winner = checkMatchWinner(this.state);
    if (winner) {
      this.finishMatch(winner);
      return;
    }

    // 6. Settle and advance turn once all projectiles & falling units finish
    if (this.state.phase === 'resolving') {
      if (
        this.state.projectiles.length === 0 &&
        this.state.pendingShots.length === 0 &&
        !anyUnitMoving
      ) {
        this.settleTicks++;
        if (this.settleTicks >= 18) {
          this.settleTicks = 0;
          this.state.phase = 'turn_transition';
          this.advanceTurn();
        }
      } else {
        this.settleTicks = 0;
      }
    }

    this.state.rngState = this.prng.getState();
  }

  private executeBossAutomatedTurn(boss: UnitState): void {
    executeBossTurn(this.state, boss, this.prng, {
      spawnMeteorVolley: (b, targetX, count, damage) => {
        for (let i = 0; i < count; i++) {
          const offsetX = (i - (count - 1) / 2) * 52;
          const proj: ProjectileState = {
            id: this.state.nextProjectileId++,
            ownerId: b.id,
            team: b.team,
            weaponId: 'mortar',
            element: 'fire',
            x: clamp(targetX + offsetX, 60, WORLD_WIDTH - 60),
            y: 18 + i * 16,
            vx: this.state.wind * 4,
            vy: 340,
            ageTicks: 0,
            maxTicks: 240,
            damageMultiplier: damage / 245,
            carveMultiplier: 0.72,
            bouncesLeft: 0,
            burrowTicksLeft: 0,
            hasSplit: true,
            isSubmunition: true,
            isUltimate: false,
            isTeleport: false,
            isAirStrikeBeacon: false,
            boomerangSign: -1,
            active: true,
          };
          this.state.projectiles.push(proj);
          this.events.emit('PROJECTILE_FIRED', {
            projectileId: proj.id,
            ownerId: b.id,
            weaponId: 'mortar',
            x: proj.x,
            y: proj.y,
            vx: proj.vx,
            vy: proj.vy,
            angleDeg: 80,
            power: 60,
            isUltimate: false,
          });
        }
      },
      spawnLaserBlast: (b, targetX, targetY, radius, damage) => {
        const carve = this.terrain.carveCircle(targetX, targetY, Math.round(radius * 0.55), true);
        if (carve.pixelsCarved > 0) {
          this.events.emit('TERRAIN_CARVED', {
            x: targetX,
            y: targetY,
            radius: Math.round(radius * 0.55),
            pixelsCarved: carve.pixelsCarved,
            dirtyRect: carve.dirtyRect,
            scorchRim: true,
          });
        }
        for (const u of this.state.units) {
          if (!u.alive || u.team === b.team) continue;
          const dist = Math.hypot(u.x - targetX, u.y - 20 - targetY);
          if (dist <= radius) {
            this.applyUnitDamage(u, damage, b.id, 'fire', true, false, targetX, targetY);
          }
        }
        this.events.emit('PROJECTILE_IMPACT', {
          projectileId: -1,
          ownerId: b.id,
          weaponId: 'air_strike',
          element: 'fire',
          x: targetX,
          y: targetY,
          radius,
          hitMaterial: TERRAIN_MAT.STONE,
          isUltimate: true,
        });
      },
      triggerWindStorm: (_b, newWind) => {
        const prev = this.state.wind;
        this.state.wind = newWind;
        this.events.emit('WIND_CHANGED', { previousWind: prev, wind: newWind });
      },
      summonMinion: (b, spawnX) => {
        const bossCfg = getDefaultBossConfig();
        const surfY = this.terrain.findSurfaceY(spawnX, 60) ?? b.y;
        const id = `minion_${++this.minionCounter}`;
        this.state.units.push({
          id,
          name: `${bossCfg.minionTemplate.name} #${this.minionCounter}`,
          team: 'bravo',
          isAI: true,
          isBoss: false,
          isMinion: true,
          aiDifficulty: 'medium',
          aiArchetype: 'sniper',
          x: spawnX,
          y: surfY,
          vx: 0,
          vy: 0,
          facing: -1,
          slopeAngleRad: this.terrain.getSlopeAngleRad(spawnX, surfY),
          grounded: true,
          airborneTime: 0,
          fallStartY: surfY,
          hp: bossCfg.minionTemplate.maxHp,
          maxHp: bossCfg.minionTemplate.maxHp,
          shieldHp: 0,
          ap: UNIT_BASE_AP,
          maxAp: UNIT_BASE_AP,
          rage: 0,
          maxRage: RAGE_MAX,
          turnDelay: 60,
          alive: true,
          weaponId: bossCfg.minionTemplate.weaponId,
          aimAngleDeg: 50,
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
          cosmetics: { ...DEFAULT_COSMETIC_LOADOUT },
        });
      },
    });

    this.state.phase = 'resolving';
    this.settleTicks = 0;
  }

  private handleProjectileImpact(
    proj: ProjectileState,
    hitX: number,
    hitY: number,
    hitMaterial: number,
    directHitUnitId: string | undefined,
    newlySpawned: ProjectileState[],
  ): void {
    const weapon = getWeaponConfig(proj.weaponId);

    // Paper Plane Teleport: relocate owner safely to landing position
    if (proj.isTeleport) {
      const owner = this.getUnit(proj.ownerId);
      if (owner && owner.alive) {
        const safeX = clamp(hitX, 30, WORLD_WIDTH - 30);
        const safeY = clamp(hitY - 4, 24, this.state.suddenDeathWaterY - 22);
        owner.x = safeX;
        owner.y = safeY;
        owner.vx = 0;
        owner.vy = 0;
        owner.grounded = false;
        owner.fallStartY = safeY;
        this.events.emit('UNIT_MOVED', {
          unitId: owner.id,
          x: owner.x,
          y: owner.y,
          facing: owner.facing,
          slopeAngleRad: owner.slopeAngleRad,
        });
      }
      this.events.emit('PROJECTILE_IMPACT', {
        projectileId: proj.id,
        ownerId: proj.ownerId,
        weaponId: proj.weaponId,
        element: proj.element,
        x: hitX,
        y: hitY,
        radius: 26,
        hitMaterial,
        isUltimate: false,
      });
      return;
    }

    // Air Strike Beacon: call down sky missiles above impact X (spawning below any cavern roof)!
    if (proj.isAirStrikeBeacon && weapon.airStrikeMissiles > 0) {
      for (let m = 0; m < weapon.airStrikeMissiles; m++) {
        const offsetX = (m - (weapon.airStrikeMissiles - 1) / 2) * 46;
        const mx = clamp(hitX + offsetX, 30, WORLD_WIDTH - 30);
        let spawnY = 10 + m * 24;
        if (this.terrain.isSolid(mx, spawnY)) {
          for (let py = 10; py < 260; py += 4) {
            if (!this.terrain.isSolid(mx, py) && !this.terrain.isSolid(mx, py + 12)) {
              spawnY = py + 4;
              break;
            }
          }
        }
        newlySpawned.push({
          id: this.state.nextProjectileId++,
          ownerId: proj.ownerId,
          team: proj.team,
          weaponId: proj.weaponId,
          element: proj.element,
          x: mx,
          y: spawnY,
          vx: this.state.wind * 5,
          vy: 420,
          ageTicks: 0,
          maxTicks: 240,
          damageMultiplier: proj.damageMultiplier,
          carveMultiplier: proj.carveMultiplier,
          bouncesLeft: 0,
          burrowTicksLeft: 0,
          hasSplit: true,
          isSubmunition: true,
          isUltimate: proj.isUltimate,
          isTeleport: false,
          isAirStrikeBeacon: false,
          boomerangSign: proj.boomerangSign,
          active: true,
        });
      }
      this.events.emit('PROJECTILE_IMPACT', {
        projectileId: proj.id,
        ownerId: proj.ownerId,
        weaponId: proj.weaponId,
        element: proj.element,
        x: hitX,
        y: hitY,
        radius: 28,
        hitMaterial,
        isUltimate: proj.isUltimate,
      });
      return;
    }

    const blastR = Math.round(weapon.blastRadius * (proj.isUltimate ? 1.2 : 1));
    const carveR = Math.round(weapon.carveRadius * proj.carveMultiplier);

    // 1. Carve pixel terrain bitmask
    if (carveR > 0) {
      const carve = this.terrain.carveCircle(hitX, hitY, carveR, weapon.piercesStone || proj.isUltimate);
      if (carve.pixelsCarved > 0) {
        this.events.emit('TERRAIN_CARVED', {
          x: hitX,
          y: hitY,
          radius: carveR,
          pixelsCarved: carve.pixelsCarved,
          dirtyRect: carve.dirtyRect,
          scorchRim: weapon.element === 'fire' || weapon.element === 'physical' || proj.isUltimate,
        });
      }
    }

    // 2. Paint OIL_SURFACE if weapon paints oil
    if (weapon.paintsMaterial === TERRAIN_MAT.OIL_SURFACE) {
      const dirtyRect = this.terrain.paintSurface(hitX, hitY, blastR + 8, TERRAIN_MAT.OIL_SURFACE);
      this.events.emit('TERRAIN_CARVED', {
        x: hitX,
        y: hitY,
        radius: blastR + 8,
        pixelsCarved: 0,
        dirtyRect,
        scorchRim: false,
      });
    }

    // 3. Emit impact event for VFX, camera shake & material-aware audio
    this.events.emit('PROJECTILE_IMPACT', {
      projectileId: proj.id,
      ownerId: proj.ownerId,
      weaponId: proj.weaponId,
      element: proj.element,
      x: hitX,
      y: hitY,
      radius: blastR,
      hitMaterial,
      isUltimate: proj.isUltimate,
      directHitUnitId,
    });

    // 4. Attribute potential pitfall kills to attacker if crater was near enemy footing
    for (const u of this.state.units) {
      if (!u.alive) continue;
      if (Math.hypot(u.x - hitX, u.y - hitY) <= Math.max(carveR + 36, blastR + 24)) {
        if (u.id !== proj.ownerId) {
          this.lastAttackerByUnit.set(u.id, proj.ownerId);
        }
      }
    }

    // 5. Compute high-angle skill bonus (65°+ local elevation from shooter)
    const owner = this.getUnit(proj.ownerId);
    const isHighAngle =
      owner !== undefined &&
      !proj.isSubmunition &&
      owner.aimAngleDeg >= this.physics.highAngleThresholdDeg &&
      proj.ageTicks >= 55;

    // 6. Apply blast damage, knockback/gravity pull, and statuses to units in radius
    let scoredHit = false;
    const suddenDeathMult = this.state.suddenDeath ? this.physics.suddenDeathDamageMultiplier : 1;

    for (const u of this.state.units) {
      if (!u.alive) continue;
      const bodyY = u.isBoss ? u.y - 44 : u.y - 22;
      const dist = Math.hypot(u.x - hitX, bodyY - hitY);
      const effectiveR = u.isBoss ? blastR + 38 : blastR + 14;

      if (dist <= effectiveR || u.id === directHitUnitId) {
        const falloff =
          u.id === directHitUnitId ? 1.0 : clamp(1 - (dist / effectiveR) * 0.68, 0.25, 1.0);
        const highAngleMult = isHighAngle ? 1 + this.physics.highAngleDamageBonus : 1;
        const rawDmg = Math.round(
          weapon.baseDamage * falloff * proj.damageMultiplier * highAngleMult * suddenDeathMult,
        );
        const isCrit = u.id === directHitUnitId && (proj.isUltimate || isHighAngle);

        this.applyUnitDamage(u, rawDmg, proj.ownerId, proj.element, isCrit, isHighAngle, hitX, hitY);

        if (u.team !== proj.team) {
          scoredHit = true;
          if (isHighAngle) {
            this.state.stats.highAngleHits[proj.ownerId] =
              (this.state.stats.highAngleHits[proj.ownerId] ?? 0) + 1;
          }
        }

        // Apply weapon status effects
        if (weapon.appliesStatus === 'oiled') {
          addOrRefreshStatus(u, 'oiled', 3, 1, proj.ownerId);
        } else if (weapon.appliesStatus === 'burning') {
          addOrRefreshStatus(u, 'burning', 2, this.physics.burningDamagePerTurn, proj.ownerId);
        } else if (weapon.appliesStatus === 'shocked') {
          addOrRefreshStatus(u, 'shocked', 1, this.physics.shockedDelayPenalty, proj.ownerId);
          u.turnDelay += 20;
        }

        // Standard explosion knockback (pushes units slightly away from blast center)
        if (!u.isBoss && dist > 1) {
          const kb = (1 - Math.min(1, dist / effectiveR)) * 165;
          u.vx += ((u.x - hitX) / dist) * kb;
          u.vy -= 95 + kb * 0.45;
          u.grounded = false;
          u.fallStartY = u.y;
        }
      }

      // Gravity Well pull OR Quake Mortar seismic launch
      if (weapon.gravityPullRadius > 0 && !u.isBoss) {
        const gDist = Math.hypot(u.x - hitX, bodyY - hitY);
        if (gDist > 2 && gDist <= weapon.gravityPullRadius) {
          const strength = (1 - gDist / weapon.gravityPullRadius) * weapon.gravityPullStrength;
          // Positive strength pulls inward toward (hitX, hitY); negative blasts outward/upward
          const dirX = (hitX - u.x) / gDist;
          const dirY = (hitY - bodyY) / gDist;
          u.vx += dirX * strength * 0.72;
          u.vy += (dirY * strength * 0.45) - Math.abs(strength) * 0.42;
          u.grounded = false;
          u.fallStartY = u.y;
          if (u.id !== proj.ownerId) {
            this.lastAttackerByUnit.set(u.id, proj.ownerId);
          }
        }
      }
    }

    if (scoredHit) {
      this.state.stats.shotsHit[proj.ownerId] = (this.state.stats.shotsHit[proj.ownerId] ?? 0) + 1;
      if (owner && owner.alive && !proj.isUltimate) {
        owner.rage = Math.min(owner.maxRage, owner.rage + 24);
      }
    }

    // 7. Resolve Elemental Terrain Reactions (OIL+FIRE, WATER+LIGHTNING, ICE/FREEZE)
    resolveElementalReactions(
      {
        state: this.state,
        terrain: this.terrain,
        physics: this.physics,
        events: this.events,
        applyDamage: (target, dmg, attackerId, el, isCrit, isHA) =>
          this.applyUnitDamage(target, dmg, attackerId, el, isCrit, isHA, hitX, hitY),
      },
      hitX,
      hitY,
      blastR,
      proj.element,
      proj.ownerId,
    );
  }

  private applyUnitDamage(
    target: UnitState,
    rawDamage: number,
    attackerId: string | undefined,
    element: ElementType,
    isCrit: boolean,
    isHighAngle: boolean,
    impactX = target.x,
    impactY = target.y - 22,
  ): number {
    if (!target.alive || rawDamage <= 0) return 0;

    let finalRaw = rawDamage;
    let effectiveCrit = isCrit;

    if (target.isBoss) {
      const bossRes = resolveBossArmorAndPhase(target, rawDamage, impactX, impactY, this.events);
      finalRaw = bossRes.hullDamage;
      if (bossRes.hitCoreWeakspot) effectiveCrit = true;
    }

    let shieldAbsorbed = 0;
    let remaining = finalRaw;
    if (target.shieldHp > 0) {
      shieldAbsorbed = Math.min(target.shieldHp, remaining);
      target.shieldHp -= shieldAbsorbed;
      remaining -= shieldAbsorbed;
      if (target.shieldHp <= 0) {
        target.statuses = target.statuses.filter((s) => s.type !== 'shielded');
      }
    }

    const applied = Math.min(target.hp, remaining);
    target.hp = Math.max(0, target.hp - applied);

    // Defender gains Rage when taking hits!
    if (applied > 0 && !target.isBoss) {
      target.rage = Math.min(target.maxRage, target.rage + Math.min(34, Math.round(applied * 0.14)));
    }

    if (attackerId && attackerId !== target.id) {
      this.lastAttackerByUnit.set(target.id, attackerId);
      this.state.stats.damageDealt[attackerId] =
        (this.state.stats.damageDealt[attackerId] ?? 0) + applied + shieldAbsorbed;
    }

    this.events.emit('UNIT_DAMAGED', {
      unitId: target.id,
      attackerId,
      amount: applied,
      remainingHp: target.hp,
      shieldAbsorbed,
      element,
      isCrit: effectiveCrit,
      isHighAngle,
      x: target.x,
      y: target.y - (target.isBoss ? 52 : 28),
    });

    if (target.hp <= 0) {
      target.alive = false;
      target.koReason = 'damage';
      if (attackerId && attackerId !== target.id) {
        this.state.stats.kills[attackerId] = (this.state.stats.kills[attackerId] ?? 0) + 1;
      }
      if (target.isBoss) {
        this.state.stats.bossDefeated = true;
      }
    }

    return applied;
  }

  private advanceTurn(): void {
    // Handle immediate Double Turn follow-up if unit survived (cannot chain twice)
    if (this.extraTurnUnitId) {
      const bonusUnit = this.getUnit(this.extraTurnUnitId);
      this.extraTurnUnitId = null;
      if (bonusUnit && bonusUnit.alive) {
        this.inBonusTurn = true;
        this.state.turnNumber++;
        this.state.activeUnitId = bonusUnit.id;
        this.state.phase = 'aiming';
        this.state.turnTimerSec = DEFAULT_TURN_TIMER_SEC;
        bonusUnit.ap = bonusUnit.maxAp || UNIT_BASE_AP;
        bonusUnit.activeModifiers = [];
        bonusUnit.powerBoostActive = false;
        bonusUnit.diggingChargeActive = false;
        bonusUnit.teleportArmed = false;
        this.events.emit('TURN_STARTED', {
          turnNumber: this.state.turnNumber,
          activeUnitId: bonusUnit.id,
          wind: this.state.wind,
          suddenDeath: this.state.suddenDeath,
        });
        return;
      }
    }

    this.inBonusTurn = false;
    for (let guard = 0; guard < this.state.units.length + 2; guard++) {
      const outcome = beginNextTurn(this.state, this.prng, this.physics, this.events);
      if (outcome.matchEnded) {
        this.finishMatch(this.state.winnerTeam ?? 'draw');
        return;
      }
      if (!outcome.skippedDueToFreeze) {
        return;
      }
    }
  }

  private finishMatch(winner: TeamId | 'draw'): void {
    if (this.state.phase === 'match_over' && this.state.winnerTeam !== null) return;
    this.state.winnerTeam = winner;
    this.state.phase = 'match_over';
    const boss = this.state.units.find((u) => u.isBoss);
    if (boss && !boss.alive) {
      this.state.stats.bossDefeated = true;
    }
    const totalPitfalls = Object.values(this.state.stats.pitfallKills).reduce((a, b) => a + b, 0);
    this.events.emit('MATCH_ENDED', {
      winnerTeam: winner,
      turns: this.state.turnNumber,
      bossDefeated: this.state.stats.bossDefeated,
      pitfallKills: totalPitfalls,
    });
  }
}
