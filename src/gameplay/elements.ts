// Elemental Terrain Reactions: OIL+FIRE, WATER+LIGHTNING, ICE/FREEZE.
// Pure headless TypeScript — zero DOM imports.

import { TERRAIN_MAT } from '@shared/constants';
import type { TypedEventBus } from '@shared/events';
import type { ElementType, ElementalReactionType, EngineState, UnitState } from '@shared/types';
import type { PhysicsConfig } from '@core/configLoader';
import type { TerrainBitmask } from '@core/terrain';

export interface DamageApplier {
  (
    target: UnitState,
    rawDamage: number,
    attackerId: string | undefined,
    element: ElementType,
    isCrit: boolean,
    isHighAngle: boolean,
  ): number;
}

export function addOrRefreshStatus(
  unit: UnitState,
  type: UnitState['statuses'][number]['type'],
  turnsRemaining: number,
  magnitude: number,
  sourceUnitId?: string,
): void {
  const existing = unit.statuses.find((s) => s.type === type);
  if (existing) {
    existing.turnsRemaining = Math.max(existing.turnsRemaining, turnsRemaining);
    existing.magnitude = Math.max(existing.magnitude, magnitude);
    existing.sourceUnitId = sourceUnitId ?? existing.sourceUnitId;
  } else {
    unit.statuses.push({ type, turnsRemaining, magnitude, sourceUnitId });
  }
}

export interface ElementalContext {
  state: EngineState;
  terrain: TerrainBitmask;
  physics: PhysicsConfig;
  events: TypedEventBus;
  applyDamage: DamageApplier;
}

export function resolveElementalReactions(
  ctx: ElementalContext,
  x: number,
  y: number,
  radius: number,
  element: ElementType,
  sourceUnitId: string,
): ElementalReactionType[] {
  const triggered: ElementalReactionType[] = [];
  const { state, terrain, physics, events, applyDamage } = ctx;

  // 1. OIL + FIRE reaction
  if (element === 'fire') {
    const oiledUnitNear = state.units.some(
      (u) =>
        u.alive &&
        u.statuses.some((s) => s.type === 'oiled') &&
        Math.hypot(u.x - x, u.y - 20 - y) <= Math.max(radius, physics.oilFireRadius),
    );
    const oilChain = terrain.igniteOilChain(x, y, Math.max(radius, 52));

    if (oilChain.triggered || oiledUnitNear) {
      const rx = oilChain.triggered ? oilChain.center.x : x;
      const ry = oilChain.triggered ? oilChain.center.y : y;
      const carve = terrain.carveCircle(rx, ry, 42, false);
      if (carve.pixelsCarved > 0) {
        events.emit('TERRAIN_CARVED', {
          x: rx,
          y: ry,
          radius: 42,
          pixelsCarved: carve.pixelsCarved,
          dirtyRect: carve.dirtyRect,
          scorchRim: true,
        });
      }

      const affected: string[] = [];
      for (const u of state.units) {
        if (!u.alive) continue;
        const d = Math.hypot(u.x - rx, u.y - 20 - ry);
        const wasOiled = u.statuses.some((s) => s.type === 'oiled');
        if (d <= physics.oilFireRadius * 1.2 || (wasOiled && d <= physics.oilFireRadius * 1.5)) {
          u.statuses = u.statuses.filter((s) => s.type !== 'oiled');
          addOrRefreshStatus(u, 'burning', 2, physics.burningDamagePerTurn, sourceUnitId);
          applyDamage(u, physics.oilFireBonusDamage, sourceUnitId, 'fire', true, false);
          affected.push(u.id);
        }
      }

      state.stats.elementalReactions[sourceUnitId] =
        (state.stats.elementalReactions[sourceUnitId] ?? 0) + 1;
      events.emit('ELEMENT_TRIGGERED', {
        reaction: 'OIL_FIRE',
        x: rx,
        y: ry,
        radius: physics.oilFireRadius,
        sourceUnitId,
        affectedUnitIds: affected,
      });
      triggered.push('OIL_FIRE');
    }
  }

  // 2. WATER + LIGHTNING reaction
  if (element === 'lightning') {
    const nearWater =
      y >= state.suddenDeathWaterY - 65 ||
      terrain.hasMaterialNear(x, y, Math.max(radius + 35, 85), TERRAIN_MAT.WATER_HAZARD) ||
      state.units.some(
        (u) =>
          u.alive &&
          Math.hypot(u.x - x, u.y - 20 - y) <= radius + 30 &&
          (u.y >= state.suddenDeathWaterY - 50 ||
            terrain.hasMaterialNear(u.x, u.y, 48, TERRAIN_MAT.WATER_HAZARD)),
      );

    if (nearWater) {
      const affected: string[] = [];
      for (const u of state.units) {
        if (!u.alive) continue;
        const dist = Math.hypot(u.x - x, u.y - 20 - y);
        const unitNearWater =
          u.y >= state.suddenDeathWaterY - 60 ||
          terrain.hasMaterialNear(u.x, u.y, 64, TERRAIN_MAT.WATER_HAZARD);
        if (dist <= physics.waterLightningRadius || (unitNearWater && dist <= 260)) {
          addOrRefreshStatus(u, 'shocked', 1, physics.shockedDelayPenalty, sourceUnitId);
          u.turnDelay += physics.shockedDelayPenalty;
          applyDamage(u, physics.waterLightningBonusDamage, sourceUnitId, 'lightning', true, false);
          affected.push(u.id);
          events.emit('TURN_DELAYED', {
            unitId: u.id,
            addedDelay: physics.shockedDelayPenalty,
            totalDelay: u.turnDelay,
            reason: 'WATER+LIGHTNING Shock',
          });
        }
      }

      state.stats.elementalReactions[sourceUnitId] =
        (state.stats.elementalReactions[sourceUnitId] ?? 0) + 1;
      events.emit('ELEMENT_TRIGGERED', {
        reaction: 'WATER_LIGHTNING',
        x,
        y,
        radius: physics.waterLightningRadius,
        sourceUnitId,
        affectedUnitIds: affected,
      });
      triggered.push('WATER_LIGHTNING');
    }
  }

  // 3. ICE / FREEZE reaction
  if (element === 'ice') {
    const dirtyRect = terrain.paintSurface(x, y, radius + 12, TERRAIN_MAT.ICE_SURFACE);
    events.emit('TERRAIN_CARVED', {
      x,
      y,
      radius: radius + 12,
      pixelsCarved: 0,
      dirtyRect,
      scorchRim: false,
    });

    const affected: string[] = [];
    for (const u of state.units) {
      if (!u.alive) continue;
      const dist = Math.hypot(u.x - x, u.y - 20 - y);
      if (dist <= radius + 18) {
        const standingOnIce = terrain.get(u.x, u.y + 1) === TERRAIN_MAT.ICE_SURFACE;
        addOrRefreshStatus(u, 'frozen', physics.iceFreezeTurns, 1, sourceUnitId);
        // Cleanse burning if frozen
        u.statuses = u.statuses.filter((s) => s.type !== 'burning');
        if (standingOnIce) {
          applyDamage(u, physics.iceBonusDamage, sourceUnitId, 'ice', false, false);
        }
        affected.push(u.id);
      }
    }

    if (affected.length > 0) {
      state.stats.elementalReactions[sourceUnitId] =
        (state.stats.elementalReactions[sourceUnitId] ?? 0) + 1;
      events.emit('ELEMENT_TRIGGERED', {
        reaction: 'ICE_FREEZE',
        x,
        y,
        radius,
        sourceUnitId,
        affectedUnitIds: affected,
      });
      triggered.push('ICE_FREEZE');
    }
  }

  return triggered;
}
