// Frozen shared constants — imported by pure headless core, server, client, and tests.
// ZERO DOM, Canvas, React, or WebAudio imports allowed here.

export const FIXED_DT = 1 / 60; // 60 Hz deterministic simulation step
export const FIXED_DT_MS = 1000 / 60;

export const WORLD_WIDTH = 1600;
export const WORLD_HEIGHT = 900;

export const TERRAIN_MAT = {
  AIR: 0,
  SOIL: 1,
  STONE: 2,
  BEDROCK: 3,
  OIL_SURFACE: 4,
  ICE_SURFACE: 5,
  WATER_HAZARD: 6,
  LAVA_HAZARD: 7,
} as const;

export type TerrainMaterialCode = (typeof TERRAIN_MAT)[keyof typeof TERRAIN_MAT];

export const UNIT_RADIUS = 16;
export const UNIT_HEIGHT = 44;
export const UNIT_BASE_HP = 1000;
export const UNIT_BASE_AP = 100;
export const UNIT_MOVE_SPEED = 115; // px/sec
export const UNIT_MAX_CLIMB_PX = 12;
export const UNIT_FALL_DAMAGE_THRESHOLD_PX = 110;
export const UNIT_FALL_DAMAGE_PER_PX = 1.1;

export const MIN_POWER = 5;
export const MAX_POWER = 100;
export const CHARGE_FULL_MS = 2200;

export const DEFAULT_TURN_TIMER_SEC = 20;
export const SUDDEN_DEATH_TURN = 14;
export const MAX_MATCH_TURNS = 40;
export const RAGE_MAX = 100;
export const WIND_MIN = -10;
export const WIND_MAX = 10;

export const DEFAULT_WS_PORT = 3001;
