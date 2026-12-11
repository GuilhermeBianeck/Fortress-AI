// Fair read-only AIWorldSnapshot builder.
// Strips rngState, prng, and future wind so AI operates with strictly human-equivalent public info.

import type { AIWorldSnapshot } from '@shared/types';
import type { GameEngine } from '@core/engine';

export function buildAIWorldSnapshot(engine: GameEngine): AIWorldSnapshot {
  const active = engine.getActiveUnit();
  if (!active) {
    throw new Error('Cannot build AIWorldSnapshot without an active unit');
  }

  return {
    tick: engine.state.tick,
    turnNumber: engine.state.turnNumber,
    mode: engine.state.mode,
    mapId: engine.state.mapId,
    wind: engine.state.wind,
    suddenDeath: engine.state.suddenDeath,
    suddenDeathWaterY: engine.state.suddenDeathWaterY,
    terrainWidth: engine.terrain.width,
    terrainHeight: engine.terrain.height,
    terrainData: new Uint8Array(engine.terrain.data),
    activeUnit: structuredClone(active),
    units: structuredClone(engine.state.units),
  };
}
