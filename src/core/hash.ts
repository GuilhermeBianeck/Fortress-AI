// Canonical deterministic FNV-1a 64-bit (split 32x2) state hash over simulation state & terrain.
// CRITICAL ZERO-P2W INVARIANT: unit.cosmetics is EXPLICITLY EXCLUDED from this hash!

import type { EngineState } from '@shared/types';
import type { TerrainBitmask } from './terrain';

function fnvMix(h: number, val: number): number {
  let out = h ^ (val >>> 0);
  out = Math.imul(out, 16777619) >>> 0;
  return out;
}

function fnvMixFloat(h: number, val: number): number {
  const q = Math.round(val * 1000) | 0;
  return fnvMix(h, q);
}

function fnvMixStr(h: number, str: string): number {
  let out = h;
  for (let i = 0; i < str.length; i++) {
    out = fnvMix(out, str.charCodeAt(i));
  }
  return out;
}

export function computeStateHash(state: EngineState, terrain: TerrainBitmask): string {
  let h1 = 2166136261 >>> 0;
  let h2 = 0x811c9dc5 ^ 0x9e3779b9;

  const mixInt = (v: number): void => {
    h1 = fnvMix(h1, v);
    h2 = fnvMix(h2, (v ^ 0x5bd1e995) >>> 0);
  };
  const mixFloat = (v: number): void => {
    h1 = fnvMixFloat(h1, v);
    h2 = fnvMixFloat(h2, v * 1.125);
  };
  const mixStr = (s: string): void => {
    h1 = fnvMixStr(h1, s);
    h2 = fnvMixStr(h2, s);
  };

  mixInt(state.seed);
  mixInt(state.rngState);
  mixInt(state.tick);
  mixInt(state.turnNumber);
  mixStr(state.mapId);
  mixStr(state.phase);
  mixStr(state.activeUnitId);
  mixFloat(state.wind);
  mixInt(state.suddenDeath ? 1 : 0);
  mixFloat(state.suddenDeathWaterY);
  mixInt(state.nextProjectileId);
  mixStr(state.winnerTeam ?? 'none');

  for (const u of state.units) {
    mixStr(u.id);
    mixStr(u.team);
    mixFloat(u.x);
    mixFloat(u.y);
    mixFloat(u.vx);
    mixFloat(u.vy);
    mixInt(u.facing);
    mixFloat(u.slopeAngleRad);
    mixInt(u.grounded ? 1 : 0);
    mixFloat(u.hp);
    mixFloat(u.shieldHp);
    mixFloat(u.ap);
    mixFloat(u.rage);
    mixFloat(u.turnDelay);
    mixInt(u.alive ? 1 : 0);
    mixStr(u.weaponId);
    mixFloat(u.aimAngleDeg);
    mixInt(u.powerBoostActive ? 1 : 0);
    mixInt(u.diggingChargeActive ? 1 : 0);
    mixInt(u.ultimateArmed ? 1 : 0);
    mixInt(u.teleportArmed ? 1 : 0);
    mixInt(u.activeModifiers.length);
    for (const m of u.activeModifiers) mixStr(m);
    mixInt(u.statuses.length);
    for (const st of u.statuses) {
      mixStr(st.type);
      mixInt(st.turnsRemaining);
      mixFloat(st.magnitude);
    }
    if (u.bossPhase !== undefined) mixInt(u.bossPhase);
    if (u.armorPlates) {
      for (const p of u.armorPlates) {
        mixStr(p.id);
        mixFloat(p.hp);
        mixInt(p.destroyed ? 1 : 0);
      }
    }
    // Deliberately NEVER hash u.cosmetics!
  }

  for (const p of state.projectiles) {
    mixInt(p.id);
    mixStr(p.weaponId);
    mixFloat(p.x);
    mixFloat(p.y);
    mixFloat(p.vx);
    mixFloat(p.vy);
    mixInt(p.ageTicks);
    mixInt(p.bouncesLeft);
    mixInt(p.burrowTicksLeft);
    mixInt(p.active ? 1 : 0);
  }

  for (const ps of state.pendingShots) {
    mixInt(ps.executeAtTick);
    mixStr(ps.ownerId);
    mixStr(ps.weaponId);
    mixFloat(ps.worldAngleRad);
    mixFloat(ps.power);
  }

  const terrainHash = terrain.computeHash();
  mixInt(terrainHash);
  h2 = fnvMix(h2, terrainHash ^ 0xa5a5a5a5);

  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}
