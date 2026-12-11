// Experience-Driven Wind Progression, Tactical Wind Severity Classification,
// and Beginner Wind-Drift Coaching (pure headless module shared by Client & Server).

import { WIND_MAX } from '@shared/constants';

export type WindMasteryTierId =
  | 'calm_breeze'
  | 'light_breeze'
  | 'steady_wind'
  | 'rising_gale'
  | 'sovereign_gale';

export interface WindExperienceInput {
  /** Settled local / skirmish / boss matches from ProfileStore */
  localMatchesPlayed?: number;
  /** Completed Story Campaign stages (0..20) */
  storyStagesCompleted?: number;
  /** Accumulated seasonal Battle Pass XP (fallback signal for legacy profiles) */
  battlePassXp?: number;
  /** Authoritative online PvP career matches played (if signed in / server-side) */
  onlineMatchesPlayed?: number;
}

export interface WindExperienceProfile {
  tierId: WindMasteryTierId;
  tierLabel: string;
  tierSummary: string;
  /** Effective battle count (0..25+) driving the smooth wind ramp */
  effectiveBattles: number;
  /** Normalized progression 0..1 from absolute beginner (0) to full veteran wind (1) */
  maturityRatio: number;
  /** Authoritative match wind multiplier (0.16 for brand-new beginners -> 1.00 for veterans) */
  windScale: number;
  /** Maximum possible wind magnitude in this tier (e.g. 1.6 -> 10.0) */
  maxWindCap: number;
  /** Ballistic aim-sight preview dot count (38 for beginners -> 22 standard veteran) */
  aimSightSteps: number;
  /** Whether to draw the Zero-Wind Reference Ghost Arc + sideways wind-push vectors while aiming */
  showWindDriftGuide: boolean;
  /** Visual opacity multiplier (0.35..1.0) for the wind-drift ghost reference guide */
  driftGuideStrength: number;
  /** Whether to surface contextual beginner wind coaching tips on noticeable crosswinds */
  showCoachingTips: boolean;
}

export type WindSeverityLevel = 'calm' | 'breeze' | 'moderate' | 'strong' | 'gale';
export type WindShotRelation = 'calm' | 'tailwind' | 'headwind';

export interface WindTacticalReadout {
  magnitude: number;
  severity: WindSeverityLevel;
  severityLabel: string;
  /** 0..5 visual gauge bars so players grasp strength at a glance without reading decimals */
  meterBars: 0 | 1 | 2 | 3 | 4 | 5;
  relation: WindShotRelation;
  relationShortLabel: string;
  coachingTip: string | null;
}

const FULL_MATURITY_BATTLES = 15;
const MIN_BEGINNER_WIND_SCALE = 0.16;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

/**
 * Computes effective battle experience from local matches, story campaign clears,
 * Battle Pass XP, and online PvP career matches, then maps it onto a smooth,
 * beginner-friendly wind scaling curve:
 *  - Match 1 (0 battles):   0.16x wind (max ±1.6 — calm training breeze)
 *  - Matches 3–5:           0.30x–0.44x wind (gentle readable crosswinds)
 *  - Matches 6–9:           0.50x–0.68x wind (moderate tactical wind)
 *  - Matches 10–14:         0.74x–0.95x wind (rising royal gale)
 *  - Matches 15+ (Veteran): 1.00x wind (full ±10.0 dynamic battlefield wind)
 */
export function computeWindExperienceProfile(
  input: WindExperienceInput = {},
): WindExperienceProfile {
  const localMatches = Math.max(0, Math.floor(input.localMatchesPlayed ?? 0));
  const onlineMatches = Math.max(0, Math.floor(input.onlineMatchesPlayed ?? 0));
  const storyClears = Math.max(0, Math.floor(input.storyStagesCompleted ?? 0));
  const bpXp = Math.max(0, Math.floor(input.battlePassXp ?? 0));

  // Combine distinct play modes without double-counting: local + online + weighted story clears,
  // floored by XP-implied matches (~140 XP per completed battle) for pre-existing profiles.
  const xpImpliedBattles = bpXp / 140;
  const directBattles = localMatches + onlineMatches + storyClears * 0.85;
  const effectiveBattles = round1(Math.max(directBattles, xpImpliedBattles));

  const maturityRatio = round2(clamp(effectiveBattles / FULL_MATURITY_BATTLES, 0, 1));

  // Smooth S-curve biased gentle at the start so the earliest 2-3 matches feel super approachable
  const eased = Math.pow(maturityRatio, 1.15);
  const rawScale = MIN_BEGINNER_WIND_SCALE + (1 - MIN_BEGINNER_WIND_SCALE) * eased;
  const windScale = maturityRatio >= 1 ? 1 : round2(clamp(rawScale, MIN_BEGINNER_WIND_SCALE, 1));
  const maxWindCap = round1(Math.min(WIND_MAX, WIND_MAX * windScale));

  let tierId: WindMasteryTierId;
  let tierLabel: string;
  let tierSummary: string;
  let aimSightSteps: number;
  let showCoachingTips: boolean;
  let driftGuideStrength: number;

  if (effectiveBattles < 2) {
    tierId = 'calm_breeze';
    tierLabel = 'Calm Training Breeze';
    tierSummary = 'Gentle starter air so shots fly true while you master angle & power.';
    aimSightSteps = 38;
    showCoachingTips = true;
    driftGuideStrength = 1.0;
  } else if (effectiveBattles < 5) {
    tierId = 'light_breeze';
    tierLabel = 'Gentle Valley Breeze';
    tierSummary = 'Light crosswinds introduced gradually as your artillery aim sharpens.';
    aimSightSteps = 34;
    showCoachingTips = true;
    driftGuideStrength = 0.9;
  } else if (effectiveBattles < 9) {
    tierId = 'steady_wind';
    tierLabel = 'Steady Crosswind';
    tierSummary = 'Moderate tactical gusts rewarding flatter angles or wind compensation.';
    aimSightSteps = 29;
    showCoachingTips = true;
    driftGuideStrength = 0.75;
  } else if (effectiveBattles < FULL_MATURITY_BATTLES) {
    tierId = 'rising_gale';
    tierLabel = 'Rising Fortress Gale';
    tierSummary = 'Strong crosswinds where high mortar arcs curve dramatically.';
    aimSightSteps = 25;
    showCoachingTips = false;
    driftGuideStrength = 0.55;
  } else {
    tierId = 'sovereign_gale';
    tierLabel = 'Full Sovereign Gale';
    tierSummary = 'Unrestricted master-tier battlefield winds up to ±10.0.';
    aimSightSteps = 22;
    showCoachingTips = false;
    driftGuideStrength = 0.42;
  }

  return {
    tierId,
    tierLabel,
    tierSummary,
    effectiveBattles,
    maturityRatio,
    windScale,
    maxWindCap,
    aimSightSteps,
    showWindDriftGuide: true,
    driftGuideStrength,
    showCoachingTips,
  };
}

/**
 * Blends a Story Campaign stage's authored `stageWindScale` with the player's current
 * experience profile so early stages feel smooth and forgiving for first-time players,
 * while Act III / Act IV high-wind challenge realms retain their full signature intensity.
 */
export function resolveStoryStageWindScale(
  stageNumber: number,
  stageWindScale: number,
  profile: WindExperienceProfile,
): number {
  if (stageNumber >= 11) {
    // Mid-to-late campaign: respect authored high-wind set-pieces (e.g. 1.15x–1.35x Spire gales)
    return round2(clamp(stageWindScale, 0.15, 1.4));
  }
  // Early campaign (Acts I & II): cap gently by player experience with a small stage floor
  // so Stage 2 ("Reading the Gale") always has at least a light readable breeze (0.28x) to teach wind!
  const teachingFloor = stageNumber === 1 ? 0.14 : stageNumber === 2 ? 0.28 : 0.32;
  const blended = Math.min(stageWindScale, Math.max(teachingFloor, profile.windScale + 0.12));
  return round2(clamp(blended, 0.14, 1.35));
}

/**
 * Classifies live battlefield wind into an instant-read 0..5 visual bar gauge,
 * severity tier, Headwind/Tailwind relationship to the shooter, and concise coaching hint.
 */
export function describeWindTactics(
  wind: number,
  shooterFacing?: 1 | -1,
): WindTacticalReadout {
  const abs = Math.abs(wind);
  const magnitude = round1(abs);

  let severity: WindSeverityLevel;
  let severityLabel: string;
  let meterBars: 0 | 1 | 2 | 3 | 4 | 5;

  if (abs < 0.8) {
    severity = 'calm';
    severityLabel = 'CALM';
    meterBars = abs < 0.25 ? 0 : 1;
  } else if (abs < 2.6) {
    severity = 'breeze';
    severityLabel = 'BREEZE';
    meterBars = abs < 1.6 ? 1 : 2;
  } else if (abs < 5.0) {
    severity = 'moderate';
    severityLabel = 'CROSSWIND';
    meterBars = 3;
  } else if (abs < 7.5) {
    severity = 'strong';
    severityLabel = 'STRONG WIND';
    meterBars = 4;
  } else {
    severity = 'gale';
    severityLabel = 'GALE!';
    meterBars = 5;
  }

  let relation: WindShotRelation = 'calm';
  let relationShortLabel = 'CALM AIR';

  if (abs >= 0.8 && shooterFacing !== undefined) {
    const pushAlongShot = wind * shooterFacing;
    if (pushAlongShot > 0) {
      relation = 'tailwind';
      relationShortLabel = 'TAILWIND';
    } else {
      relation = 'headwind';
      relationShortLabel = 'HEADWIND';
    }
  }

  const dirArrow = wind > 0.15 ? '→' : wind < -0.15 ? '←' : '•';
  let coachingTip: string | null = null;

  if (abs >= 1.4) {
    if (relation === 'headwind') {
      coachingTip =
        abs >= 5.0
          ? `Strong Headwind (${dirArrow} ${magnitude}) pushes shells back hard — fire a flatter angle (25°–38°) or boost power!`
          : `Headwind (${dirArrow} ${magnitude}) pushes your shot backward — add a bit more power or lower your angle.`;
    } else if (relation === 'tailwind') {
      coachingTip =
        abs >= 5.0
          ? `Heavy Tailwind (${dirArrow} ${magnitude}) carries high arcs far forward — dial back power so you don't overshoot!`
          : `Tailwind (${dirArrow} ${magnitude}) carries your shot farther — ease off power slightly.`;
    } else {
      coachingTip = `Active Wind (${dirArrow} ${magnitude}) curves high-angle shots mid-flight — watch the dashed drift guide!`;
    }
  }

  return {
    magnitude,
    severity,
    severityLabel,
    meterBars,
    relation,
    relationShortLabel,
    coachingTip,
  };
}
