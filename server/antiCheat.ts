// Server-side Anti-Cheat, WebSocket Message Validation, Rate Limiting,
// Statistical Ballistic Anomaly Detection, and Jurisdiction / GPC Resolution.

import type { IncomingMessage } from 'node:http';
import type { ClientMessage } from '@shared/protocol';
import {
  POLICY_VERSIONS,
  type LegalJurisdiction,
  type PrivacyContext,
} from '@shared/platformTypes';
import type { ComboModifierId, EmoteId, GameCommand, ItemId, MapId, WeaponId } from '@shared/types';
import { MAX_POWER, MIN_POWER } from '@shared/constants';

const VALID_MAPS = new Set<MapId>([
  'floating_islands',
  'twin_towers',
  'destructible_cavern',
  'narrow_bridge',
  'multi_tier_fortress',
  'emerald_valley',
  'frostpeak_glacier',
  'sunken_colosseum',
  'obsidian_crater',
  'bramble_hollow',
  'whispering_mire',
  'shadow_spire',
  'sovereign_citadel',
  'north_pole_citadel',
]);

const VALID_WEAPONS = new Set<WeaponId>([
  'mortar',
  'longbow',
  'war_sling',
  'throwing_knives',
  'flintlock_musket',
  'blunderbuss',
  'cluster_bomb',
  'bunker_buster',
  'scatter_cannon',
  'boomerang',
  'oil_canister',
  'tesla_coil',
  'freeze_ray',
  'air_strike',
  'ricochet_disc',
  'gravity_mortar',
  'gravity_well',
]);

const VALID_MODIFIERS = new Set<ComboModifierId>(['damage_50', 'triple_shot', 'double_turn']);
const VALID_ITEMS = new Set<ItemId>([
  'paper_plane',
  'shield',
  'heal',
  'wind_reversal',
  'digging_charge',
  'power_boost',
]);
const VALID_EMOTES = new Set<EmoteId>([
  'gg',
  'boom',
  'sweat',
  'taunt',
  'crown',
  'freeze',
  'bullseye',
  'tavern',
  'jester',
]);

// EU/EEA + UK + Switzerland country codes and GDPR Art. 8 digital age of consent thresholds
const EU_EEA_UK_CONSENT_AGE: Record<string, number> = {
  AT: 14, BE: 13, BG: 14, HR: 16, CY: 14, CZ: 15, DK: 13, EE: 13, FI: 13, FR: 15,
  DE: 16, GR: 15, HU: 16, IE: 16, IT: 14, LV: 13, LT: 14, LU: 16, MT: 13, NL: 16,
  PL: 16, PT: 13, RO: 16, SK: 16, SI: 16, ES: 14, SE: 13,
  // EEA + UK + CH
  IS: 13, LI: 16, NO: 13, GB: 13, UK: 13, CH: 16,
};

export function resolvePrivacyContext(
  headers: IncomingMessage['headers'],
  overrideCountry?: string,
): PrivacyContext {
  const gpcHeader = String(headers['sec-gpc'] ?? '').trim();
  const gpcDetected = gpcHeader === '1';

  const rawCountry = (
    overrideCountry ??
    String(
      headers['x-vercel-ip-country'] ??
        headers['cf-ipcountry'] ??
        headers['x-country-code'] ??
        '',
    )
  )
    .trim()
    .toUpperCase()
    .slice(0, 2);

  const countryCode = /^[A-Z]{2}$/.test(rawCountry) ? rawCountry : 'ZZ';
  let jurisdiction: LegalJurisdiction = 'GLOBAL';
  let gdprDigitalConsentAge = 16;

  if (countryCode in EU_EEA_UK_CONSENT_AGE) {
    jurisdiction = 'EU_EEA_UK';
    gdprDigitalConsentAge = EU_EEA_UK_CONSENT_AGE[countryCode]!;
  } else if (countryCode === 'US') {
    jurisdiction = 'US';
  }

  return {
    jurisdiction,
    countryCode,
    gpcDetected,
    requiresOptInBanner: jurisdiction === 'EU_EEA_UK' || jurisdiction === 'GLOBAL',
    coppaAgeThreshold: 13,
    gdprDigitalConsentAge,
    policyVersions: POLICY_VERSIONS,
  };
}

// ---------------------------------------------------------------------------
// TOKEN-BUCKET RATE LIMITER (Per-IP & Per-Socket DDoS / Spam Defense)
// ---------------------------------------------------------------------------

interface BucketState {
  tokens: number;
  lastRefillMs: number;
}

export class TokenBucketLimiter {
  private buckets = new Map<string, BucketState>();

  consume(key: string, maxTokens: number, refillPerSec: number, cost = 1): boolean {
    const now = Date.now();
    let b = this.buckets.get(key);
    if (!b) {
      b = { tokens: maxTokens, lastRefillMs: now };
      this.buckets.set(key, b);
    } else {
      const elapsedSec = Math.max(0, (now - b.lastRefillMs) / 1000);
      b.tokens = Math.min(maxTokens, b.tokens + elapsedSec * refillPerSec);
      b.lastRefillMs = now;
    }

    if (b.tokens < cost) return false;
    b.tokens -= cost;

    // Periodic bound cleanup to prevent memory growth under IP churn
    if (this.buckets.size > 10_000) {
      const staleBefore = now - 5 * 60 * 1000;
      for (const [k, v] of this.buckets) {
        if (v.lastRefillMs < staleBefore) this.buckets.delete(k);
      }
    }
    return true;
  }
}

// ---------------------------------------------------------------------------
// STRICT RUNTIME VALIDATOR FOR WEBSOCKET CLIENT MESSAGES
// ---------------------------------------------------------------------------

function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function validateGameCommand(raw: unknown): GameCommand | null {
  if (!raw || typeof raw !== 'object') return null;
  const cmd = raw as Record<string, unknown>;
  if (typeof cmd.type !== 'string' || typeof cmd.unitId !== 'string' || cmd.unitId.length > 64) {
    return null;
  }
  const unitId = cmd.unitId;

  switch (cmd.type) {
    case 'MOVE': {
      if (cmd.direction !== -1 && cmd.direction !== 1) return null;
      if (!isFiniteNum(cmd.steps) || cmd.steps < 0 || cmd.steps > 20) return null;
      return { type: 'MOVE', unitId, direction: cmd.direction, steps: Math.round(cmd.steps) };
    }
    case 'AIM': {
      if (!isFiniteNum(cmd.angleDeg) || cmd.angleDeg < -90 || cmd.angleDeg > 180) return null;
      return { type: 'AIM', unitId, angleDeg: cmd.angleDeg };
    }
    case 'SELECT_WEAPON': {
      if (typeof cmd.weaponId !== 'string' || !VALID_WEAPONS.has(cmd.weaponId as WeaponId)) {
        return null;
      }
      return { type: 'SELECT_WEAPON', unitId, weaponId: cmd.weaponId as WeaponId };
    }
    case 'TOGGLE_MODIFIER': {
      if (
        typeof cmd.modifierId !== 'string' ||
        !VALID_MODIFIERS.has(cmd.modifierId as ComboModifierId)
      ) {
        return null;
      }
      return { type: 'TOGGLE_MODIFIER', unitId, modifierId: cmd.modifierId as ComboModifierId };
    }
    case 'USE_ITEM': {
      if (typeof cmd.itemId !== 'string' || !VALID_ITEMS.has(cmd.itemId as ItemId)) return null;
      return { type: 'USE_ITEM', unitId, itemId: cmd.itemId as ItemId };
    }
    case 'ARM_ULTIMATE': {
      if (typeof cmd.armed !== 'boolean') return null;
      return { type: 'ARM_ULTIMATE', unitId, armed: cmd.armed };
    }
    case 'FIRE': {
      if (!isFiniteNum(cmd.angleDeg) || cmd.angleDeg < -90 || cmd.angleDeg > 180) return null;
      if (!isFiniteNum(cmd.power) || cmd.power < MIN_POWER || cmd.power > MAX_POWER) return null;
      return {
        type: 'FIRE',
        unitId,
        angleDeg: cmd.angleDeg,
        power: Math.round(cmd.power * 10) / 10,
      };
    }
    case 'SKIP_TURN':
      return { type: 'SKIP_TURN', unitId };
    case 'EMOTE': {
      if (typeof cmd.emoteId !== 'string' || !VALID_EMOTES.has(cmd.emoteId as EmoteId)) return null;
      return { type: 'EMOTE', unitId, emoteId: cmd.emoteId as EmoteId };
    }
    default:
      return null;
  }
}

export function validateClientMessage(raw: unknown): ClientMessage | null {
  if (!raw || typeof raw !== 'object') return null;
  const msg = raw as Record<string, unknown>;
  if (typeof msg.type !== 'string') return null;

  switch (msg.type) {
    case 'HELLO': {
      if (typeof msg.name !== 'string') return null;
      const ticket = typeof msg.ticket === 'string' ? msg.ticket.slice(0, 128) : undefined;
      const playerId = typeof msg.playerId === 'string' ? msg.playerId.slice(0, 64) : undefined;
      return {
        type: 'HELLO',
        playerId,
        ticket,
        name: msg.name.slice(0, 24),
        cosmetics:
          msg.cosmetics && typeof msg.cosmetics === 'object'
            ? (msg.cosmetics as ClientMessage extends { type: 'HELLO'; cosmetics?: infer C } ? C : never)
            : undefined,
      };
    }
    case 'CREATE_ROOM': {
      if (msg.mode !== '1v1' && msg.mode !== '2v2') return null;
      if (typeof msg.mapId !== 'string' || !VALID_MAPS.has(msg.mapId as MapId)) return null;
      if (typeof msg.weaponId !== 'string' || !VALID_WEAPONS.has(msg.weaponId as WeaponId)) {
        return null;
      }
      return {
        type: 'CREATE_ROOM',
        mode: msg.mode,
        mapId: msg.mapId as MapId,
        weaponId: msg.weaponId as WeaponId,
      };
    }
    case 'JOIN_ROOM': {
      if (typeof msg.roomCode !== 'string' || !/^[A-Za-z0-9]{4,10}$/.test(msg.roomCode.trim())) {
        return null;
      }
      const weaponId =
        typeof msg.weaponId === 'string' && VALID_WEAPONS.has(msg.weaponId as WeaponId)
          ? (msg.weaponId as WeaponId)
          : undefined;
      return { type: 'JOIN_ROOM', roomCode: msg.roomCode.trim().toUpperCase(), weaponId };
    }
    case 'LEAVE_ROOM':
      return { type: 'LEAVE_ROOM' };
    case 'SET_TEAM': {
      if (msg.team !== 'alpha' && msg.team !== 'bravo') return null;
      return { type: 'SET_TEAM', team: msg.team };
    }
    case 'SET_WEAPON': {
      if (typeof msg.weaponId !== 'string' || !VALID_WEAPONS.has(msg.weaponId as WeaponId)) {
        return null;
      }
      return { type: 'SET_WEAPON', weaponId: msg.weaponId as WeaponId };
    }
    case 'SET_MAP': {
      if (typeof msg.mapId !== 'string' || !VALID_MAPS.has(msg.mapId as MapId)) return null;
      return { type: 'SET_MAP', mapId: msg.mapId as MapId };
    }
    case 'SET_READY': {
      if (typeof msg.ready !== 'boolean') return null;
      return { type: 'SET_READY', ready: msg.ready };
    }
    case 'START_MATCH':
      return { type: 'START_MATCH' };
    case 'GAME_COMMAND': {
      if (!isFiniteNum(msg.turnId) || msg.turnId < 0 || msg.turnId > 500) return null;
      const command = validateGameCommand(msg.command);
      if (!command) return null;
      return { type: 'GAME_COMMAND', turnId: Math.round(msg.turnId), command };
    }
    case 'REQUEST_SNAPSHOT': {
      if (msg.reason !== 'reconnect' && msg.reason !== 'hash_mismatch') return null;
      return { type: 'REQUEST_SNAPSHOT', reason: msg.reason };
    }
    case 'CHAT': {
      if (typeof msg.text !== 'string') return null;
      return { type: 'CHAT', text: msg.text.slice(0, 200) };
    }
    case 'EMOTE': {
      if (typeof msg.emoteId !== 'string' || !VALID_EMOTES.has(msg.emoteId as EmoteId)) return null;
      return { type: 'EMOTE', emoteId: msg.emoteId as EmoteId };
    }
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------
// POST-MATCH BALLISTIC AIMBOT / SOLVER ANOMALY ANALYZER
// ---------------------------------------------------------------------------

export interface RecordedShotTelemetry {
  turnNumber: number;
  distancePx: number;
  windAbs: number;
  angleDeg: number;
  power: number;
  directHit: boolean;
  aimToFireMs: number;
  firstShotOnTarget: boolean;
}

export interface AntiCheatAnalysis {
  riskScore: number; // 0.0 (clean) .. 1.0 (extreme anomaly)
  flags: string[];
  shouldReport: boolean;
}

/**
 * Evaluates a player's shot telemetry over a match for non-human ballistic solver patterns.
 * Designed with conservative thresholds so skilled human players are never falsely flagged
 * on single lucky shots; flags trigger review rather than instant permanent bans (GDPR Art. 22).
 */
export function analyzePlayerShotsForAimbot(shots: RecordedShotTelemetry[]): AntiCheatAnalysis {
  if (shots.length < 4) {
    return { riskScore: 0, flags: [], shouldReport: false };
  }

  let risk = 0;
  const flags: string[] = [];

  // 1. Long-range + high-wind direct-hit ratio
  const hardShots = shots.filter((s) => s.distancePx >= 550 && s.windAbs >= 4.0);
  if (hardShots.length >= 3) {
    const hardHits = hardShots.filter((s) => s.directHit).length;
    const hardHitRate = hardHits / hardShots.length;
    if (hardHitRate >= 0.85) {
      risk += 0.42;
      flags.push(`extreme_high_wind_accuracy:${Math.round(hardHitRate * 100)}%`);
    }
  }

  // 2. Sub-human aim-to-fire reaction speed combined with direct hits
  const instaHits = shots.filter((s) => s.directHit && s.aimToFireMs > 0 && s.aimToFireMs < 350);
  if (instaHits.length >= 3) {
    risk += 0.38;
    flags.push(`subhuman_fire_latency:${instaHits.length}_shots`);
  }

  // 3. Machine-like timing regularity (ultra-low standard deviation in reaction time)
  const timings = shots.map((s) => s.aimToFireMs).filter((ms) => ms > 0);
  if (timings.length >= 5) {
    const mean = timings.reduce((a, b) => a + b, 0) / timings.length;
    const variance = timings.reduce((a, b) => a + (b - mean) ** 2, 0) / timings.length;
    const stdDev = Math.sqrt(variance);
    if (stdDev < 35 && mean < 1500) {
      risk += 0.28;
      flags.push(`robotic_timing_stddev:${Math.round(stdDev)}ms`);
    }
  }

  // 4. First-shot direct hit streak under varying wind without bracketing
  const firstShotHits = shots.filter((s) => s.firstShotOnTarget && s.directHit && s.windAbs >= 3.0);
  if (firstShotHits.length >= 3) {
    risk += 0.25;
    flags.push(`unbracketed_wind_directs:${firstShotHits.length}`);
  }

  const clampedRisk = Math.round(Math.min(1, risk) * 100) / 100;
  return {
    riskScore: clampedRisk,
    flags,
    shouldReport: clampedRisk >= 0.55,
  };
}
