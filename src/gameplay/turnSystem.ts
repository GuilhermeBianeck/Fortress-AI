// Turn-Delay Queue (CTB), Turn Lifecycle, Wind Drift & Sudden Death Escalation.
// Pure headless TypeScript — zero DOM imports.

import {
  DEFAULT_TURN_TIMER_SEC,
  MAX_MATCH_TURNS,
  SUDDEN_DEATH_TURN,
  UNIT_BASE_AP,
  WIND_MAX,
} from '@shared/constants';
import type { TypedEventBus } from '@shared/events';
import type { EngineState, UnitState } from '@shared/types';
import type { PhysicsConfig } from '@core/configLoader';
import { getMapConfig } from '@core/configLoader';
import type { Mulberry32 } from '@core/prng';

/** Returns alive units sorted by next-to-act (lowest turnDelay, deterministic tie-break by id). */
export function getTurnOrderPreview(units: readonly UnitState[], count = 6): UnitState[] {
  const alive = units.filter((u) => u.alive);
  if (alive.length === 0) return [];

  // Simulate future CTB queue cleanly without mutating real units
  const sim = alive.map((u) => ({ unit: u, delay: u.turnDelay }));
  const order: UnitState[] = [];
  for (let i = 0; i < count; i++) {
    sim.sort((a, b) => a.delay - b.delay || a.unit.id.localeCompare(b.unit.id));
    const next = sim[0]!;
    order.push(next.unit);
    next.delay += 100;
  }
  return order;
}

export function selectNextActiveUnit(units: readonly UnitState[]): UnitState | null {
  const alive = units.filter((u) => u.alive);
  if (alive.length === 0) return null;
  alive.sort((a, b) => a.turnDelay - b.turnDelay || a.id.localeCompare(b.id));
  const next = alive[0]!;
  // Normalize baseline delay so values stay compact and readable on HUD
  const minDelay = next.turnDelay;
  if (minDelay > 0) {
    for (const u of alive) {
      u.turnDelay = Math.max(0, u.turnDelay - minDelay);
    }
  }
  return next;
}

export function checkMatchWinner(state: EngineState): 'alpha' | 'bravo' | 'draw' | null {
  const alphaAlive = state.units.some((u) => u.alive && u.team === 'alpha');
  const bravoAlive = state.units.some((u) => u.alive && u.team === 'bravo');

  if (!alphaAlive && !bravoAlive) return 'draw';
  if (!bravoAlive) return 'alpha';
  if (!alphaAlive) return 'bravo';

  if (state.turnNumber >= MAX_MATCH_TURNS) {
    const alphaHp = state.units
      .filter((u) => u.alive && u.team === 'alpha')
      .reduce((s, u) => s + u.hp, 0);
    const bravoHp = state.units
      .filter((u) => u.alive && u.team === 'bravo')
      .reduce((s, u) => s + u.hp, 0);
    if (alphaHp > bravoHp) return 'alpha';
    if (bravoHp > alphaHp) return 'bravo';
    return 'draw';
  }
  return null;
}

export interface TurnStartOutcome {
  skippedDueToFreeze: boolean;
  matchEnded: boolean;
}

export function beginNextTurn(
  state: EngineState,
  prng: Mulberry32,
  physics: PhysicsConfig,
  events: TypedEventBus,
): TurnStartOutcome {
  const winner = checkMatchWinner(state);
  if (winner) {
    state.winnerTeam = winner;
    state.phase = 'match_over';
    return { skippedDueToFreeze: false, matchEnded: true };
  }

  state.turnNumber++;
  state.turnTimerSec = DEFAULT_TURN_TIMER_SEC;

  // Wind variation each turn, scaled by map windBias and match windScale (experience / stage)
  const mapCfg = getMapConfig(state.mapId);
  const windScale = state.windScale ?? 1;
  const prevWind = state.wind;
  const delta = prng.nextFloat(-3.2, 3.2) * mapCfg.windBias * windScale;
  const windCeiling =
    windScale === 1
      ? WIND_MAX
      : Math.min(WIND_MAX, Math.max(0, Math.round(WIND_MAX * windScale * 10) / 10));
  let nextWind = Math.round((state.wind * 0.72 + delta) * 10) / 10;
  nextWind = Math.max(-windCeiling, Math.min(windCeiling, nextWind));
  state.wind = nextWind;
  if (Math.abs(nextWind - prevWind) > 0.05) {
    events.emit('WIND_CHANGED', { previousWind: prevWind, wind: nextWind });
  }

  // Sudden Death escalation (Story Campaign scales by unit count: ~12+ full rounds before water/lava rises)
  const effectiveSuddenDeathTurn =
    state.mode === 'story' ? Math.max(30, state.units.length * 12) : SUDDEN_DEATH_TURN;
  if (state.turnNumber >= effectiveSuddenDeathTurn) {
    const wasSD = state.suddenDeath;
    state.suddenDeath = true;
    if (!wasSD) {
      state.suddenDeathWaterY = Math.min(state.suddenDeathWaterY, 790);
      events.emit('SUDDEN_DEATH_STARTED', {
        turnNumber: state.turnNumber,
        waterY: state.suddenDeathWaterY,
      });
    } else {
      state.suddenDeathWaterY = Math.max(430, state.suddenDeathWaterY - physics.suddenDeathWaterRisePerTurn);
    }
  }

  const nextUnit = selectNextActiveUnit(state.units);
  if (!nextUnit) {
    state.winnerTeam = 'draw';
    state.phase = 'match_over';
    return { skippedDueToFreeze: false, matchEnded: true };
  }

  state.activeUnitId = nextUnit.id;
  state.phase = 'aiming';

  // Reset per-turn action state
  nextUnit.ap = nextUnit.maxAp || UNIT_BASE_AP;
  nextUnit.activeModifiers = [];
  nextUnit.powerBoostActive = false;
  nextUnit.diggingChargeActive = false;
  nextUnit.teleportArmed = false;

  // Tick status effects on the active unit
  let wasFrozen = false;
  const remainingStatuses: UnitState['statuses'] = [];
  for (const st of nextUnit.statuses) {
    if (st.type === 'burning') {
      const dmg = Math.round(st.magnitude || physics.burningDamagePerTurn);
      nextUnit.hp = Math.max(0, nextUnit.hp - dmg);
      events.emit('UNIT_DAMAGED', {
        unitId: nextUnit.id,
        attackerId: st.sourceUnitId,
        amount: dmg,
        remainingHp: nextUnit.hp,
        shieldAbsorbed: 0,
        element: 'fire',
        isCrit: false,
        isHighAngle: false,
        x: nextUnit.x,
        y: nextUnit.y - 24,
      });
      if (nextUnit.hp <= 0) {
        nextUnit.alive = false;
        nextUnit.koReason = 'burn';
      }
    } else if (st.type === 'frozen') {
      wasFrozen = true;
    } else if (st.type === 'shielded' && nextUnit.shieldHp <= 0) {
      continue;
    }

    st.turnsRemaining--;
    if (st.turnsRemaining > 0) {
      remainingStatuses.push(st);
    }
  }
  nextUnit.statuses = remainingStatuses;

  if (!nextUnit.alive) {
    return beginNextTurn(state, prng, physics, events);
  }

  events.emit('TURN_STARTED', {
    turnNumber: state.turnNumber,
    activeUnitId: nextUnit.id,
    wind: state.wind,
    suddenDeath: state.suddenDeath,
  });

  if (wasFrozen) {
    // Frozen unit is chilled: cannot move this turn, starts with reduced AP & extra turn delay
    nextUnit.ap = Math.max(40, Math.round(nextUnit.ap * 0.6));
    nextUnit.turnDelay += 38;
    return { skippedDueToFreeze: false, matchEnded: false };
  }

  return { skippedDueToFreeze: false, matchEnded: false };
}
