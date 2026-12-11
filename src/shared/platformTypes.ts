// Shared platform contracts for Authentication, User Profiles, Career Statistics,
// Anti-Cheat Standing, Legal Policies, GDPR (RGPD), and United States Compliance.

import type { CosmeticLoadout, CurrencyType, MapId, MatchMode, WeaponId } from './types';

export type AccountType = 'guest' | 'registered';
export type AccountStatus = 'active' | 'suspended' | 'banned' | 'pending_deletion';
export type AgeTier = 'unknown' | 'child_under_13' | 'teen_13_17' | 'adult';
export type LegalJurisdiction = 'EU_EEA_UK' | 'US' | 'GLOBAL';
export type ChatVisibilityMode = 'everyone' | 'emotes_only';

export const POLICY_VERSIONS = {
  terms: '2026-12-07',
  privacy: '2026-12-07',
  cookies: '2026-12-07',
  refunds: '2026-12-07',
  fairPlay: '2026-12-07',
  accessibility: '2026-12-07',
} as const;

export type PolicyType = keyof typeof POLICY_VERSIONS;

export interface ConsentPreferences {
  essential: true; // Always required to run account/auth/battle
  analytics: boolean; // Pipeline B optional behavioral telemetry
  crashDiagnostics: boolean;
  marketingEmails: boolean;
  /** US CCPA/CPRA "Do Not Sell or Share" opt-out state (true = opted out) */
  doNotSellOrShare: boolean;
}

export interface PrivacyContext {
  jurisdiction: LegalJurisdiction;
  countryCode: string;
  gpcDetected: boolean;
  requiresOptInBanner: boolean; // True in EU/EEA/UK
  coppaAgeThreshold: number; // 13 in US
  gdprDigitalConsentAge: number; // 13..16 depending on EU member state
  policyVersions: typeof POLICY_VERSIONS;
  turnstileEnabled?: boolean;
}

export interface FunnelStepMetric {
  id: string;
  label: string;
  count: number;
  conversionFromPrevPct: number;
  dropOffFromPrevPct: number;
  conversionFromStartPct: number;
}

export interface AdminAnalyticsSummary {
  generatedAt: string;
  windowDays: number;
  overview: {
    totalAccounts: number;
    guestAccounts: number;
    registeredAccounts: number;
    verifiedEmailAccounts: number;
    marketingOptInAccounts: number;
    analyticsOptInAccounts: number;
    activeSessions: number;
    totalMatches: number;
    matchesInWindow: number;
    newAccountsInWindow: number;
    telemetryEventsInWindow: number;
    totalCheckoutOrders: number;
    grossRevenueUsdCents: number;
  };
  funnels: {
    onboarding: FunnelStepMetric[];
    gameplay: FunnelStepMetric[];
    store: FunnelStepMetric[];
  };
  topEvents: Array<{ name: string; category: string; count: number; uniqueUsers: number }>;
  topScreens: Array<{ screen: string; views: number; uniqueUsers: number }>;
  matchBreakdown: {
    byMode: Array<{ mode: string; count: number; winRatePct: number }>;
    byMap: Array<{ mapId: string; count: number }>;
  };
  dailyActivity: Array<{ day: string; newAccounts: number; matches: number; telemetryEvents: number }>;
  consentBreakdown: {
    acceptedAnalytics: number;
    rejectedAnalytics: number;
    gpcSignals: number;
    childSafeAccounts: number;
  };
}

export type AdminSectionId =
  | 'overview'
  | 'analytics'
  | 'quests'
  | 'battles'
  | 'players'
  | 'moderation'
  | 'campaigns'
  | 'system';

export type QuestAttemptStatus = 'started' | 'won' | 'lost' | 'abandoned';

export type QuestBalanceHealth =
  | 'balanced'
  | 'critical_hard'
  | 'slightly_hard'
  | 'too_easy'
  | 'no_data';

export interface RecordQuestAttemptPayload {
  attemptId: string;
  stage: number;
  act: number;
  stageTitle: string;
  mapId: MapId;
  weaponId: WeaponId;
  status: QuestAttemptStatus;
  starsEarned?: number;
  objectiveCompleted?: boolean;
  turns?: number;
  shotsFired?: number;
  shotsHit?: number;
  damageDealt?: number;
  remainingHpPct?: number;
  diedBeforeShooting?: boolean;
  koReason?: string;
  durationSec?: number;
  windScale?: number;
}

export interface AdminQuestStageMetrics {
  stage: number;
  act: 1 | 2 | 3 | 4;
  title: string;
  subtitle: string;
  mapId: MapId;
  isBossStage: boolean;
  recommendedWeaponId: WeaponId;
  targetWinRateMinPct: number;
  targetWinRateMaxPct: number;
  attemptsStarted: number;
  settledAttempts: number;
  wins: number;
  losses: number;
  abandoned: number;
  uniquePlayers: number;
  winRatePct: number | null;
  completionRatePct: number | null;
  abandonRatePct: number | null;
  objectiveRatePct: number | null;
  threeStarRatePct: number | null;
  avgStars: number | null;
  avgTurns: number | null;
  avgDurationSec: number | null;
  avgRemainingHpPct: number | null;
  avgShotsFired: number | null;
  accuracyPct: number | null;
  diedBeforeShootingCount: number;
  diedBeforeShootingPct: number | null;
  pitfallDeaths: number;
  pitfallDeathPct: number | null;
  balanceStatus: QuestBalanceHealth;
  balanceDiagnosis: string;
}

export interface AdminRecentQuestAttemptItem {
  attemptId: string;
  displayName: string | null;
  stage: number;
  act: number;
  stageTitle: string;
  mapId: string;
  weaponId: string;
  status: QuestAttemptStatus;
  starsEarned: number;
  objectiveCompleted: boolean;
  turns: number;
  shotsFired: number;
  shotsHit: number;
  damageDealt: number;
  remainingHpPct: number;
  diedBeforeShooting: boolean;
  koReason: string;
  durationSec: number;
  updatedAt: number;
}

export interface AdminQuestBalanceReport {
  generatedAt: string;
  windowDays: number;
  overview: {
    totalAttempts: number;
    settledAttempts: number;
    wins: number;
    losses: number;
    abandoned: number;
    uniquePlayers: number;
    overallWinRatePct: number | null;
    overallCompletionRatePct: number | null;
    overallAbandonRatePct: number | null;
    overallObjectiveRatePct: number | null;
    diedBeforeShootingCount: number;
    diedBeforeShootingPct: number | null;
    balancedQuestsCount: number;
    tooHardQuestsCount: number;
    tooEasyQuestsCount: number;
    noDataQuestsCount: number;
  };
  quests: AdminQuestStageMetrics[];
  flaggedQuests: AdminQuestStageMetrics[];
  recentAttempts: AdminRecentQuestAttemptItem[];
}

export type PerformanceGrade = 'S' | 'A' | 'B' | 'C' | 'D';

export interface MatchPerformanceSummary {
  avgFps: number;
  minFps: number;
  p95FrameMs: number;
  maxFrameMs: number;
  jankFrames: number;
  framesRendered: number;
  avgPhysicsTickMs: number;
  maxParticles: number;
  viewport: string;
  deviceClass: 'desktop' | 'tablet' | 'mobile';
  grade: PerformanceGrade;
}

export interface MatchRecapUnitSummary {
  id: string;
  name: string;
  team: 'alpha' | 'bravo';
  isAI: boolean;
  isBoss?: boolean;
  weaponId: WeaponId;
  alive: boolean;
  hp: number;
  maxHp: number;
  damageDealt: number;
  shotsFired: number;
  shotsHit: number;
  accuracyPct: number;
  pitfallKills: number;
  highAngleHits: number;
  elementalReactions: number;
  koReason?: string;
}

export interface MatchRecapTimelineEvent {
  turn: number;
  elapsedSec: number;
  kind: 'shot' | 'damage' | 'reaction' | 'ko' | 'ultimate' | 'boss_phase' | 'sudden_death';
  summary: string;
  actorName?: string;
  targetName?: string;
  value?: number;
  highlight?: boolean;
}

export interface MatchRecapPayload {
  version: 1;
  startedAt: number;
  endedAt: number;
  durationSec: number;
  weaponId: WeaponId;
  shotsFired: number;
  shotsHit: number;
  accuracyPct: number;
  units: MatchRecapUnitSummary[];
  timeline: MatchRecapTimelineEvent[];
  highlights: string[];
}

export interface BattleReviewDetail {
  matchId: string;
  accountId: string | null;
  displayName: string | null;
  email?: string | null;
  mode: MatchMode;
  mapId: MapId;
  seed: number;
  winnerTeam: string;
  playerTeam: string;
  won: boolean;
  turns: number;
  damageDealt: number;
  shotsFired: number;
  shotsHit: number;
  pitfallKills: number;
  elementalReactions: number;
  highAngleHits: number;
  weaponId: WeaponId | null;
  finalStateHash: string;
  durationSec: number;
  createdAt: number;
  commandsCount: number;
  performance: MatchPerformanceSummary | null;
  recap: MatchRecapPayload | null;
}

export interface AdminBattleListItem {
  matchId: string;
  accountId: string | null;
  displayName: string | null;
  email: string | null;
  mode: MatchMode;
  mapId: MapId;
  winnerTeam: string;
  playerTeam: string;
  won: boolean;
  turns: number;
  damageDealt: number;
  shotsFired: number;
  shotsHit: number;
  pitfallKills: number;
  durationSec: number;
  createdAt: number;
  avgFps: number | null;
  p95FrameMs: number | null;
  jankFrames: number | null;
  deviceClass: 'desktop' | 'tablet' | 'mobile' | null;
  perfGrade: PerformanceGrade | null;
  hasRecap: boolean;
}

export interface AdminBattlesResponse {
  total: number;
  performanceOverview: {
    trackedMatches: number;
    avgFps: number | null;
    avgP95FrameMs: number | null;
    smoothMatchesPct: number | null;
    avgDurationSec: number;
    avgTurns: number;
    gradeCounts: Record<PerformanceGrade, number>;
    byDevice: Array<{
      deviceClass: string;
      matches: number;
      avgFps: number;
      avgP95FrameMs: number;
    }>;
    byMap: Array<{
      mapId: string;
      matches: number;
      avgDurationSec: number;
      avgFps: number | null;
    }>;
  };
  battles: AdminBattleListItem[];
}

export interface AdminLiveRoomSummary {
  roomCode: string;
  mode: string;
  mapId: string;
  started: boolean;
  playerCount: number;
  maxPlayers: number;
  players: Array<{ name: string; connected: boolean; ready: boolean; team: string }>;
}

export interface AdminPlayerRow {
  accountId: string;
  displayName: string;
  discriminator: string;
  email: string | null;
  emailVerified: boolean;
  accountType: AccountType;
  status: AccountStatus;
  isAdmin: boolean;
  ageTier: AgeTier;
  jurisdiction: LegalJurisdiction;
  countryCode: string;
  gold: number;
  gems: number;
  mmr: number;
  matchesPlayed: number;
  wins: number;
  activeSessions: number;
  marketingOptIn: boolean;
  analyticsOptIn: boolean;
  createdAt: number;
  lastSeenAt: number;
}

export interface AdminAntiCheatItem {
  reportId: string;
  accountId: string;
  displayName: string;
  email: string | null;
  accountStatus: AccountStatus;
  matchId: string;
  riskScore: number;
  flags: string[];
  status: 'flagged' | 'under_review' | 'cleared' | 'sanctioned';
  appealStatus: 'none' | 'submitted' | 'approved' | 'denied';
  appealText: string | null;
  createdAt: number;
  reviewedAt: number | null;
}

export interface AdminAbuseReportItem {
  id: string;
  reporterId: string | null;
  reporterName: string | null;
  targetId: string;
  targetName: string | null;
  reason: string;
  excerpt: string;
  createdAt: number;
}

export interface AdminModerationQueue {
  antiCheatReports: AdminAntiCheatItem[];
  abuseReports: AdminAbuseReportItem[];
  pendingAppealsCount: number;
  flaggedCount: number;
}

export interface AdminRecentMatchItem {
  id: string;
  displayName: string | null;
  mode: string;
  mapId: string;
  won: boolean;
  turns: number;
  damageDealt: number;
  durationSec: number;
  createdAt: number;
}

export interface AdminSystemStatus {
  service: string;
  version: string;
  uptimeSec: number;
  nodeVersion: string;
  memoryRssMb: number;
  memoryHeapMb: number;
  dbPath: string;
  dbSizeBytes: number;
  emailMode: 'smtp' | 'memory';
  turnstileEnabled: boolean;
  adminEmailsCount: number;
  adminKeyConfigured: boolean;
  policyVersions: typeof POLICY_VERSIONS;
  liveWsConnections: number;
  activeRooms: AdminLiveRoomSummary[];
  optedInSubscribers: number;
  pendingAppeals: number;
  flaggedReports: number;
  recentMatches: AdminRecentMatchItem[];
}

export interface AdminCampaignTemplateInfo {
  id: string;
  name: string;
  category: string;
  description: string;
  defaultSubject: string;
}

export interface AccountProfile {
  accountId: string;
  accountType: AccountType;
  status: AccountStatus;
  email: string | null;
  emailVerified: boolean;
  isAdmin?: boolean;
  displayName: string;
  discriminator: string;
  ageTier: AgeTier;
  jurisdiction: LegalJurisdiction;
  countryCode: string;
  chatMode: ChatVisibilityMode;
  leaderboardOptOut: boolean;
  renameCooldownUntil: number | null;
  createdAt: number;
  deletionRequestedAt: number | null;
  purgeAfter: number | null;
  /** Computed COPPA / EU child-safe restriction flag */
  isChildSafeMode: boolean;
  consent: ConsentPreferences;
  consentRecorded: boolean;
  acceptedPolicies: Partial<Record<PolicyType, string>>;
  gold: number;
  gems: number;
  ownedCosmeticIds: string[];
  loadout: CosmeticLoadout;
}

export interface AuthSessionSummary {
  sessionId: string;
  deviceLabel: string;
  createdAt: number;
  expiresAt: number;
  current: boolean;
}

export interface WeaponMasteryStat {
  weaponId: WeaponId;
  matches: number;
  shotsFired: number;
  shotsHit: number;
  damageDealt: number;
  pitfallKills: number;
}

export interface CareerStats {
  matchesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
  winRatePct: number;
  mmr: number;
  peakMmr: number;
  rankTier: string;
  currentStreak: number;
  bestStreak: number;
  totalDamage: number;
  avgDamagePerMatch: number;
  shotsFired: number;
  shotsHit: number;
  accuracyPct: number;
  highAngleHits: number;
  pitfallKills: number;
  elementalReactions: number;
  bossClears: number;
  weaponMastery: WeaponMasteryStat[];
}

export interface MatchHistoryRecord {
  matchId: string;
  mode: MatchMode;
  mapId: MapId;
  seed: number;
  winnerTeam: string;
  playerTeam: string;
  won: boolean;
  turns: number;
  damageDealt: number;
  shotsFired?: number;
  shotsHit?: number;
  pitfallKills: number;
  elementalReactions: number;
  highAngleHits: number;
  weaponId?: WeaponId | null;
  finalStateHash: string;
  durationSec: number;
  createdAt: number;
  avgFps?: number | null;
  p95FrameMs?: number | null;
  perfGrade?: PerformanceGrade | null;
  hasRecap?: boolean;
}

export interface LeaderboardEntry {
  rank: number;
  accountId: string;
  displayName: string;
  discriminator: string;
  mmr: number;
  rankTier: string;
  wins: number;
  matchesPlayed: number;
  winRatePct: number;
  skinId: string;
}

export interface AntiCheatReportSummary {
  reportId: string;
  matchId: string;
  riskScore: number;
  flags: string[];
  status: 'flagged' | 'under_review' | 'cleared' | 'sanctioned';
  appealStatus: 'none' | 'submitted' | 'approved' | 'denied';
  appealText: string | null;
  createdAt: number;
  reviewedAt: number | null;
}

export interface FairPlayStanding {
  accountStatus: AccountStatus;
  standing: 'good' | 'under_review' | 'restricted' | 'banned';
  rollingRiskScore: number;
  reports: AntiCheatReportSummary[];
  canSubmitAppeal: boolean;
  blockedAccountIds: string[];
}

export interface ConsentReceiptRecord {
  id: string;
  policyType: string;
  policyVersion: string;
  accepted: boolean;
  preferences: ConsentPreferences;
  gpcDetected: boolean;
  jurisdiction: LegalJurisdiction;
  createdAt: number;
}

export interface ServerLedgerEntry {
  id: string;
  idempotencyKey: string;
  currency: CurrencyType;
  amount: number;
  balanceAfter: number;
  reason: string;
  itemId: string | null;
  createdAt: number;
}

export interface DsarExportBundle {
  exportedAt: string;
  schemaVersion: string;
  regulationNotice: string;
  account: AccountProfile;
  careerStats: CareerStats;
  matchHistory: MatchHistoryRecord[];
  ledgerTransactions: ServerLedgerEntry[];
  consentReceipts: ConsentReceiptRecord[];
  activeSessions: AuthSessionSummary[];
  fairPlay: FairPlayStanding;
}

export interface TelemetryEventInput {
  name: string;
  category: 'navigation' | 'gameplay' | 'store' | 'performance';
  timestamp?: number;
  properties?: Record<string, string | number | boolean>;
}

export function computeRankTier(mmr: number): string {
  if (mmr >= 2000) return 'Grand Sovereign';
  if (mmr >= 1700) return 'Royal Marshal';
  if (mmr >= 1450) return 'Citadel Commander';
  if (mmr >= 1250) return 'Iron Captain';
  if (mmr >= 1050) return 'Artillery Knight';
  return 'Recruit Squire';
}
