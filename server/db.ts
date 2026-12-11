// Production-grade single-file SQLite WAL persistence layer using Node built-in `node:sqlite`.
// Uses `f2_` table namespace so existing production databases (FORTRESS_DB_PATH) upgrade cleanly
// without clobbering any historical tables. Enforces 0700 dir / 0600 file permissions, WAL mode,
// FULL synchronous commits, foreign keys, and automated GDPR/US retention TTL purging.

import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { DatabaseSync as NodeDatabaseSync } from 'node:sqlite';

const { DatabaseSync } = createRequire(import.meta.url)(
  'node:sqlite',
) as typeof import('node:sqlite');
import {
  DEFAULT_COSMETIC_LOADOUT,
  type CosmeticLoadout,
  type CurrencyType,
  type MapId,
  type MatchMode,
  type WeaponId,
} from '@shared/types';
import {
  POLICY_VERSIONS,
  computeRankTier,
  type AccountProfile,
  type AccountStatus,
  type AccountType,
  type AdminAbuseReportItem,
  type AdminAnalyticsSummary,
  type AdminAntiCheatItem,
  type AdminBattleListItem,
  type AdminBattlesResponse,
  type AdminModerationQueue,
  type AdminPlayerRow,
  type AdminQuestBalanceReport,
  type AdminQuestStageMetrics,
  type AdminRecentMatchItem,
  type AdminRecentQuestAttemptItem,
  type AgeTier,
  type AntiCheatReportSummary,
  type AuthSessionSummary,
  type BattleReviewDetail,
  type CareerStats,
  type ChatVisibilityMode,
  type ConsentPreferences,
  type ConsentReceiptRecord,
  type DsarExportBundle,
  type FairPlayStanding,
  type FunnelStepMetric,
  type LeaderboardEntry,
  type LegalJurisdiction,
  type MatchHistoryRecord,
  type MatchPerformanceSummary,
  type MatchRecapPayload,
  type PerformanceGrade,
  type PolicyType,
  type QuestAttemptStatus,
  type QuestBalanceHealth,
  type RecordQuestAttemptPayload,
  type ServerLedgerEntry,
  type WeaponMasteryStat,
} from '@shared/platformTypes';
import { STORY_QUESTS } from '../src/story/storyData';

export const DEFAULT_STARTER_GOLD = 500;
export const DEFAULT_STARTER_GEMS = 150;
const DEFAULT_OWNED_COSMETICS = [
  'skin_recruit',
  'wskin_default',
  'trail_standard',
  'exp_standard',
  'emote_gg',
  'emote_sweat',
  'emote_taunt',
  'banner_default',
];

const DEFAULT_CONSENT: ConsentPreferences = {
  essential: true,
  analytics: false,
  crashDiagnostics: false,
  marketingEmails: false,
  doNotSellOrShare: true,
};

export function sha256Hex(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export function randomTokenHex(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('hex');
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hex] = parts;
  if (!salt || !hex) return false;
  const expected = Buffer.from(hex, 'hex');
  const actual = crypto.scryptSync(password, salt, expected.length);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

export function generateSafeKidCallsign(): string {
  const titles = ['Royal', 'Golden', 'Sunny', 'Noble', 'Brave', 'Shield', 'Castle', 'Crown'];
  const nouns = ['Knight', 'Squire', 'Falcon', 'Guardian', 'Archer', 'Herald', 'Ranger', 'Champion'];
  const t = titles[crypto.randomInt(0, titles.length)]!;
  const n = nouns[crypto.randomInt(0, nouns.length)]!;
  const num = crypto.randomInt(100, 999);
  return `${t}${n}${num}`;
}

const PROFANITY_PATTERNS = [
  /\bf+u+c+k+/i,
  /\bs+h+i+t+/i,
  /\bb+i+t+c+h+/i,
  /\ba+s+s+h+o+l+e+/i,
  /\bc+u+n+t+/i,
  /\bn+i+g+g+[ae]+r*/i,
  /\bf+a+g+g*o*t*/i,
  /\br+e+t+a+r+d+/i,
  /\bn+a+z+i+/i,
  /\bh+i+t+l+e+r+/i,
  /\bk+y+s+\b/i,
];

export function containsProfanity(text: string): boolean {
  const normalized = text.normalize('NFKC').replace(/[\u200B-\u200D\uFEFF]/g, '');
  return PROFANITY_PATTERNS.some((rx) => rx.test(normalized));
}

export function sanitizeDisplayName(raw: string): string {
  const cleaned = raw
    .normalize('NFKC')
    .replace(/[\u0000-\u001F\u007F<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 18);
  if (cleaned.length < 2 || containsProfanity(cleaned)) {
    return `Commander${crypto.randomInt(100, 999)}`;
  }
  return cleaned;
}

export function sanitizeChatText(raw: string): string {
  const cleaned = raw
    .normalize('NFKC')
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim()
    .slice(0, 180);
  if (!cleaned) return '';
  let masked = cleaned;
  for (const rx of PROFANITY_PATTERNS) {
    masked = masked.replace(new RegExp(rx.source, 'gi'), '***');
  }
  return masked;
}

export interface RecordMatchStatsInput {
  matchId: string;
  accountId: string;
  mode: MatchMode;
  mapId: MapId;
  seed: number;
  winnerTeam: string;
  playerTeam: string;
  won: boolean;
  draw?: boolean;
  turns: number;
  damageDealt: number;
  shotsFired: number;
  shotsHit: number;
  pitfallKills: number;
  elementalReactions: number;
  highAngleHits: number;
  bossDefeated: boolean;
  weaponId: WeaponId;
  finalStateHash: string;
  durationSec: number;
  commandsJson?: string;
  performanceJson?: string | null;
  recapJson?: string | null;
  mmrDelta?: number;
}

export function getAdminEmailAllowlist(): Set<string> {
  const raw = (process.env.ADMIN_EMAILS ?? '').trim();
  if (!raw) return new Set();
  return new Set(
    raw
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );
}

export function isAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return getAdminEmailAllowlist().has(email.trim().toLowerCase());
}

export class PlatformDatabase {
  readonly db: NodeDatabaseSync;
  readonly dbPath: string;
  private purgeTimer: ReturnType<typeof setInterval> | null = null;

  constructor(dbPath?: string) {
    const resolved =
      dbPath ??
      process.env.FORTRESS_DB_PATH ??
      path.resolve(process.cwd(), 'data/fortress-v2.sqlite');
    this.dbPath = resolved;

    if (resolved !== ':memory:') {
      const dir = path.dirname(resolved);
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    }

    this.db = new DatabaseSync(resolved);
    if (resolved !== ':memory:') {
      try {
        fs.chmodSync(resolved, 0o600);
      } catch {
        // Best-effort on non-POSIX filesystems
      }
      this.db.exec('PRAGMA journal_mode = WAL;');
      this.db.exec('PRAGMA synchronous = FULL;');
    }
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.db.exec('PRAGMA busy_timeout = 5000;');

    this.migrate();
    this.runRetentionPurge();
  }

  startRetentionScheduler(): void {
    if (this.purgeTimer) return;
    // Run daily TTL cleanup (also runs on startup)
    this.purgeTimer = setInterval(() => {
      try {
        this.runRetentionPurge();
      } catch {
        // Non-fatal background sweep
      }
    }, 6 * 60 * 60 * 1000);
  }

  close(): void {
    if (this.purgeTimer) {
      clearInterval(this.purgeTimer);
      this.purgeTimer = null;
    }
    this.db.close();
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS f2_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS f2_accounts (
        id TEXT PRIMARY KEY,
        account_type TEXT NOT NULL DEFAULT 'guest',
        status TEXT NOT NULL DEFAULT 'active',
        role TEXT NOT NULL DEFAULT 'player',
        email_normalized TEXT UNIQUE,
        email_verified INTEGER NOT NULL DEFAULT 0,
        password_hash TEXT,
        age_tier TEXT NOT NULL DEFAULT 'unknown',
        jurisdiction TEXT NOT NULL DEFAULT 'GLOBAL',
        country_code TEXT NOT NULL DEFAULT 'ZZ',
        analytics_id TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        last_seen_at INTEGER NOT NULL,
        deletion_requested_at INTEGER,
        purge_after INTEGER
      );

      CREATE TABLE IF NOT EXISTS f2_sessions (
        id TEXT PRIMARY KEY,
        account_id TEXT NOT NULL REFERENCES f2_accounts(id) ON DELETE CASCADE,
        token_hash TEXT NOT NULL UNIQUE,
        device_label TEXT NOT NULL DEFAULT 'Web Browser',
        ip_hash TEXT NOT NULL DEFAULT '',
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL,
        revoked_at INTEGER
      );
      CREATE INDEX IF NOT EXISTS idx_f2_sessions_account ON f2_sessions(account_id);
      CREATE INDEX IF NOT EXISTS idx_f2_sessions_token ON f2_sessions(token_hash);

      CREATE TABLE IF NOT EXISTS f2_ws_tickets (
        ticket_hash TEXT PRIMARY KEY,
        account_id TEXT NOT NULL REFERENCES f2_accounts(id) ON DELETE CASCADE,
        expires_at INTEGER NOT NULL,
        used_at INTEGER
      );

      CREATE TABLE IF NOT EXISTS f2_email_tokens (
        token_hash TEXT PRIMARY KEY,
        account_id TEXT NOT NULL REFERENCES f2_accounts(id) ON DELETE CASCADE,
        purpose TEXT NOT NULL,
        target_email TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL,
        used_at INTEGER
      );
      CREATE INDEX IF NOT EXISTS idx_f2_email_tokens_account ON f2_email_tokens(account_id, purpose);

      CREATE TABLE IF NOT EXISTS f2_profiles (
        account_id TEXT PRIMARY KEY REFERENCES f2_accounts(id) ON DELETE CASCADE,
        display_name TEXT NOT NULL,
        discriminator TEXT NOT NULL,
        rename_cooldown_until INTEGER,
        gold INTEGER NOT NULL DEFAULT ${DEFAULT_STARTER_GOLD},
        gems INTEGER NOT NULL DEFAULT ${DEFAULT_STARTER_GEMS},
        owned_cosmetics_json TEXT NOT NULL,
        loadout_json TEXT NOT NULL,
        consent_json TEXT NOT NULL,
        consent_recorded INTEGER NOT NULL DEFAULT 0,
        accepted_policies_json TEXT NOT NULL DEFAULT '{}',
        chat_mode TEXT NOT NULL DEFAULT 'everyone',
        leaderboard_opt_out INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS f2_ledger (
        id TEXT PRIMARY KEY,
        account_id TEXT NOT NULL REFERENCES f2_accounts(id) ON DELETE CASCADE,
        idempotency_key TEXT NOT NULL UNIQUE,
        currency TEXT NOT NULL,
        amount INTEGER NOT NULL,
        balance_after INTEGER NOT NULL,
        reason TEXT NOT NULL,
        item_id TEXT,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_f2_ledger_account ON f2_ledger(account_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS f2_career_stats (
        account_id TEXT PRIMARY KEY REFERENCES f2_accounts(id) ON DELETE CASCADE,
        matches_played INTEGER NOT NULL DEFAULT 0,
        wins INTEGER NOT NULL DEFAULT 0,
        losses INTEGER NOT NULL DEFAULT 0,
        draws INTEGER NOT NULL DEFAULT 0,
        mmr INTEGER NOT NULL DEFAULT 1000,
        peak_mmr INTEGER NOT NULL DEFAULT 1000,
        current_streak INTEGER NOT NULL DEFAULT 0,
        best_streak INTEGER NOT NULL DEFAULT 0,
        total_damage INTEGER NOT NULL DEFAULT 0,
        shots_fired INTEGER NOT NULL DEFAULT 0,
        shots_hit INTEGER NOT NULL DEFAULT 0,
        high_angle_hits INTEGER NOT NULL DEFAULT 0,
        pitfall_kills INTEGER NOT NULL DEFAULT 0,
        elemental_reactions INTEGER NOT NULL DEFAULT 0,
        boss_clears INTEGER NOT NULL DEFAULT 0,
        weapon_stats_json TEXT NOT NULL DEFAULT '{}',
        updated_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_f2_career_mmr ON f2_career_stats(mmr DESC);

      CREATE TABLE IF NOT EXISTS f2_matches (
        id TEXT PRIMARY KEY,
        account_id TEXT REFERENCES f2_accounts(id) ON DELETE SET NULL,
        mode TEXT NOT NULL,
        map_id TEXT NOT NULL,
        seed INTEGER NOT NULL,
        winner_team TEXT NOT NULL,
        player_team TEXT NOT NULL,
        won INTEGER NOT NULL,
        turns INTEGER NOT NULL,
        damage_dealt INTEGER NOT NULL,
        pitfall_kills INTEGER NOT NULL,
        elemental_reactions INTEGER NOT NULL,
        high_angle_hits INTEGER NOT NULL,
        final_state_hash TEXT NOT NULL,
        duration_sec INTEGER NOT NULL,
        commands_json TEXT NOT NULL DEFAULT '[]',
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_f2_matches_account ON f2_matches(account_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS f2_anticheat_reports (
        id TEXT PRIMARY KEY,
        account_id TEXT NOT NULL REFERENCES f2_accounts(id) ON DELETE CASCADE,
        match_id TEXT NOT NULL,
        risk_score REAL NOT NULL,
        flags_json TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'flagged',
        appeal_status TEXT NOT NULL DEFAULT 'none',
        appeal_text TEXT,
        created_at INTEGER NOT NULL,
        reviewed_at INTEGER
      );
      CREATE INDEX IF NOT EXISTS idx_f2_ac_account ON f2_anticheat_reports(account_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS f2_blocks (
        blocker_id TEXT NOT NULL REFERENCES f2_accounts(id) ON DELETE CASCADE,
        blocked_id TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        PRIMARY KEY (blocker_id, blocked_id)
      );

      CREATE TABLE IF NOT EXISTS f2_abuse_reports (
        id TEXT PRIMARY KEY,
        reporter_id TEXT REFERENCES f2_accounts(id) ON DELETE SET NULL,
        target_id TEXT NOT NULL,
        reason TEXT NOT NULL,
        excerpt TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS f2_consent_records (
        id TEXT PRIMARY KEY,
        account_id TEXT NOT NULL REFERENCES f2_accounts(id) ON DELETE CASCADE,
        policy_type TEXT NOT NULL,
        policy_version TEXT NOT NULL,
        accepted INTEGER NOT NULL,
        preferences_json TEXT NOT NULL,
        gpc_detected INTEGER NOT NULL DEFAULT 0,
        jurisdiction TEXT NOT NULL DEFAULT 'GLOBAL',
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_f2_consent_account ON f2_consent_records(account_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS f2_telemetry_events (
        id TEXT PRIMARY KEY,
        analytics_id TEXT NOT NULL,
        name TEXT NOT NULL,
        category TEXT NOT NULL,
        properties_json TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_f2_telemetry_created ON f2_telemetry_events(created_at);

      CREATE TABLE IF NOT EXISTS f2_quest_attempts (
        attempt_id TEXT PRIMARY KEY,
        account_id TEXT REFERENCES f2_accounts(id) ON DELETE SET NULL,
        analytics_id TEXT NOT NULL,
        stage INTEGER NOT NULL,
        act INTEGER NOT NULL,
        stage_title TEXT NOT NULL,
        map_id TEXT NOT NULL,
        weapon_id TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'started',
        stars_earned INTEGER NOT NULL DEFAULT 0,
        objective_completed INTEGER NOT NULL DEFAULT 0,
        turns INTEGER NOT NULL DEFAULT 0,
        shots_fired INTEGER NOT NULL DEFAULT 0,
        shots_hit INTEGER NOT NULL DEFAULT 0,
        damage_dealt INTEGER NOT NULL DEFAULT 0,
        remaining_hp_pct INTEGER NOT NULL DEFAULT 0,
        died_before_shooting INTEGER NOT NULL DEFAULT 0,
        ko_reason TEXT NOT NULL DEFAULT 'none',
        duration_sec INTEGER NOT NULL DEFAULT 0,
        wind_scale REAL NOT NULL DEFAULT 1.0,
        started_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_f2_quest_stage ON f2_quest_attempts(stage, updated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_f2_quest_updated ON f2_quest_attempts(updated_at DESC);

      CREATE TABLE IF NOT EXISTS f2_finance_archive (
        id TEXT PRIMARY KEY,
        account_ref_hash TEXT NOT NULL,
        provider TEXT NOT NULL,
        external_order_id TEXT NOT NULL UNIQUE,
        bundle_id TEXT NOT NULL,
        amount_usd_cents INTEGER NOT NULL,
        currency_code TEXT NOT NULL DEFAULT 'USD',
        gems_granted INTEGER NOT NULL,
        billing_country TEXT NOT NULL DEFAULT 'ZZ',
        eu_withdrawal_waived INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
      );
    `);

    // Safe zero-downtime column migrations on f2_matches for battle recap & performance tracking
    const matchCols = new Set(
      (
        this.db.prepare(`PRAGMA table_info(f2_matches)`).all() as Array<{ name: string }>
      ).map((c) => c.name),
    );
    const alterStatements: Array<[string, string]> = [
      ['weapon_id', `ALTER TABLE f2_matches ADD COLUMN weapon_id TEXT`],
      ['shots_fired', `ALTER TABLE f2_matches ADD COLUMN shots_fired INTEGER NOT NULL DEFAULT 0`],
      ['shots_hit', `ALTER TABLE f2_matches ADD COLUMN shots_hit INTEGER NOT NULL DEFAULT 0`],
      ['performance_json', `ALTER TABLE f2_matches ADD COLUMN performance_json TEXT`],
      ['recap_json', `ALTER TABLE f2_matches ADD COLUMN recap_json TEXT`],
      ['story_stage', `ALTER TABLE f2_matches ADD COLUMN story_stage INTEGER`],
      ['stars_earned', `ALTER TABLE f2_matches ADD COLUMN stars_earned INTEGER`],
    ];
    for (const [col, sql] of alterStatements) {
      if (!matchCols.has(col)) {
        this.db.exec(sql);
      }
    }

    this.db
      .prepare(`INSERT OR REPLACE INTO f2_meta (key, value) VALUES ('schema_version', '3')`)
      .run();
  }

  // ---------------------------------------------------------------------------
  // ACCOUNTS & SESSIONS
  // ---------------------------------------------------------------------------

  createGuestAccount(opts: {
    displayName?: string;
    jurisdiction?: LegalJurisdiction;
    countryCode?: string;
    deviceLabel?: string;
    ipHash?: string;
    gpcDetected?: boolean;
  } = {}): { account: AccountProfile; token: string; sessionId: string } {
    const now = Date.now();
    const accountId = `acc_${crypto.randomUUID().replace(/-/g, '').slice(0, 20)}`;
    const analyticsId = `an_${crypto.randomBytes(12).toString('hex')}`;
    const discriminator = String(crypto.randomInt(1000, 9999));
    const displayName = sanitizeDisplayName(opts.displayName ?? `Commander`);
    const jurisdiction = opts.jurisdiction ?? 'GLOBAL';
    const countryCode = (opts.countryCode ?? 'ZZ').toUpperCase().slice(0, 2);

    const consent: ConsentPreferences = {
      ...DEFAULT_CONSENT,
      doNotSellOrShare: opts.gpcDetected ? true : jurisdiction === 'EU_EEA_UK',
    };

    this.db
      .prepare(
        `INSERT INTO f2_accounts (
          id, account_type, status, role, age_tier, jurisdiction, country_code, analytics_id, created_at, last_seen_at
        ) VALUES (?, 'guest', 'active', 'player', 'unknown', ?, ?, ?, ?, ?)`,
      )
      .run(accountId, jurisdiction, countryCode, analyticsId, now, now);

    this.db
      .prepare(
        `INSERT INTO f2_profiles (
          account_id, display_name, discriminator, gold, gems, owned_cosmetics_json, loadout_json,
          consent_json, consent_recorded, accepted_policies_json, chat_mode, leaderboard_opt_out, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, '{}', 'everyone', 0, ?)`,
      )
      .run(
        accountId,
        displayName,
        discriminator,
        DEFAULT_STARTER_GOLD,
        DEFAULT_STARTER_GEMS,
        JSON.stringify(DEFAULT_OWNED_COSMETICS),
        JSON.stringify(DEFAULT_COSMETIC_LOADOUT),
        JSON.stringify(consent),
        now,
      );

    this.db
      .prepare(`INSERT INTO f2_career_stats (account_id, updated_at) VALUES (?, ?)`)
      .run(accountId, now);

    // Record starter grants in append-only ledger
    this.creditOrDebitCurrency({
      accountId,
      currency: 'gold',
      amount: 0,
      idempotencyKey: `init_gold:${accountId}`,
      reason: 'Royal Treasury starter grant (1400 Gold)',
      overrideBalance: DEFAULT_STARTER_GOLD,
    });

    const { token, sessionId } = this.createSession(accountId, opts.deviceLabel, opts.ipHash);
    return { account: this.getAccountProfile(accountId)!, token, sessionId };
  }

  createSession(
    accountId: string,
    deviceLabel = 'Web Browser',
    ipHash = '',
  ): { token: string; sessionId: string; expiresAt: number } {
    const now = Date.now();
    const expiresAt = now + 30 * 24 * 60 * 60 * 1000; // 30 days
    const sessionId = `ses_${crypto.randomBytes(12).toString('hex')}`;
    const token = randomTokenHex(32);
    const tokenHash = sha256Hex(token);

    this.db
      .prepare(
        `INSERT INTO f2_sessions (id, account_id, token_hash, device_label, ip_hash, created_at, expires_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(sessionId, accountId, tokenHash, deviceLabel.slice(0, 64), ipHash, now, expiresAt);

    this.db.prepare(`UPDATE f2_accounts SET last_seen_at = ? WHERE id = ?`).run(now, accountId);

    return { token, sessionId, expiresAt };
  }

  resolveSession(token: string): { accountId: string; sessionId: string } | null {
    if (!token || token.length < 32) return null;
    const tokenHash = sha256Hex(token);
    const now = Date.now();
    const row = this.db
      .prepare(
        `SELECT id, account_id, expires_at, revoked_at FROM f2_sessions WHERE token_hash = ?`,
      )
      .get(tokenHash) as
      | { id: string; account_id: string; expires_at: number; revoked_at: number | null }
      | undefined;

    if (!row || row.revoked_at !== null || row.expires_at <= now) return null;
    this.db.prepare(`UPDATE f2_accounts SET last_seen_at = ? WHERE id = ?`).run(now, row.account_id);
    return { accountId: row.account_id, sessionId: row.id };
  }

  revokeSession(sessionId: string, accountId: string): void {
    this.db
      .prepare(`UPDATE f2_sessions SET revoked_at = ? WHERE id = ? AND account_id = ?`)
      .run(Date.now(), sessionId, accountId);
  }

  revokeAllSessions(accountId: string, exceptSessionId?: string): void {
    if (exceptSessionId) {
      this.db
        .prepare(`UPDATE f2_sessions SET revoked_at = ? WHERE account_id = ? AND id != ?`)
        .run(Date.now(), accountId, exceptSessionId);
    } else {
      this.db
        .prepare(`UPDATE f2_sessions SET revoked_at = ? WHERE account_id = ?`)
        .run(Date.now(), accountId);
    }
  }

  listSessions(accountId: string, currentSessionId?: string): AuthSessionSummary[] {
    const now = Date.now();
    const rows = this.db
      .prepare(
        `SELECT id, device_label, created_at, expires_at
         FROM f2_sessions
         WHERE account_id = ? AND revoked_at IS NULL AND expires_at > ?
         ORDER BY created_at DESC LIMIT 20`,
      )
      .all(accountId, now) as Array<{
      id: string;
      device_label: string;
      created_at: number;
      expires_at: number;
    }>;

    return rows.map((r) => ({
      sessionId: r.id,
      deviceLabel: r.device_label,
      createdAt: r.created_at,
      expiresAt: r.expires_at,
      current: r.id === currentSessionId,
    }));
  }

  issueWsTicket(accountId: string): { ticket: string; expiresAt: number } {
    const ticket = randomTokenHex(24);
    const ticketHash = sha256Hex(ticket);
    const expiresAt = Date.now() + 30_000; // Single-use 30s TTL
    this.db
      .prepare(`INSERT INTO f2_ws_tickets (ticket_hash, account_id, expires_at) VALUES (?, ?, ?)`)
      .run(ticketHash, accountId, expiresAt);
    return { ticket, expiresAt };
  }

  consumeWsTicket(ticket: string): string | null {
    if (!ticket || ticket.length < 24) return null;
    const ticketHash = sha256Hex(ticket);
    const now = Date.now();
    const row = this.db
      .prepare(`SELECT account_id, expires_at, used_at FROM f2_ws_tickets WHERE ticket_hash = ?`)
      .get(ticketHash) as
      | { account_id: string; expires_at: number; used_at: number | null }
      | undefined;

    if (!row || row.used_at !== null || row.expires_at < now) return null;
    this.db
      .prepare(`UPDATE f2_ws_tickets SET used_at = ? WHERE ticket_hash = ?`)
      .run(now, ticketHash);
    return row.account_id;
  }

  registerAccount(opts: {
    upgradeAccountId?: string;
    email: string;
    password: string;
    displayName?: string;
    ageTier: AgeTier;
    jurisdiction: LegalJurisdiction;
    countryCode: string;
    acceptedTermsVersion: string;
    acceptedPrivacyVersion: string;
    gpcDetected: boolean;
    deviceLabel?: string;
    ipHash?: string;
  }): { ok: true; account: AccountProfile; token: string; sessionId: string } | { ok: false; error: string } {
    if (opts.ageTier === 'child_under_13') {
      return {
        ok: false,
        error:
          'COPPA protection: players under 13 use Kid-Safe Guest Mode (no email collection) unless Verifiable Parental Consent is completed.',
      };
    }

    const emailNormalized = opts.email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailNormalized) || emailNormalized.length > 180) {
      return { ok: false, error: 'Please enter a valid email address.' };
    }
    if (opts.password.length < 8 || opts.password.length > 128) {
      return { ok: false, error: 'Password must be between 8 and 128 characters.' };
    }

    const existing = this.db
      .prepare(`SELECT id FROM f2_accounts WHERE email_normalized = ?`)
      .get(emailNormalized) as { id: string } | undefined;
    if (existing && existing.id !== opts.upgradeAccountId) {
      return { ok: false, error: 'An account with this email already exists.' };
    }

    const now = Date.now();
    const pwdHash = hashPassword(opts.password);
    let accountId = opts.upgradeAccountId;

    if (accountId) {
      const guest = this.db
        .prepare(`SELECT id, account_type FROM f2_accounts WHERE id = ?`)
        .get(accountId) as { id: string; account_type: string } | undefined;
      if (!guest || guest.account_type !== 'guest') {
        accountId = undefined;
      }
    }

    if (accountId) {
      this.db
        .prepare(
          `UPDATE f2_accounts
           SET account_type = 'registered', email_normalized = ?, password_hash = ?,
               age_tier = ?, jurisdiction = ?, country_code = ?, last_seen_at = ?
           WHERE id = ?`,
        )
        .run(
          emailNormalized,
          pwdHash,
          opts.ageTier,
          opts.jurisdiction,
          opts.countryCode,
          now,
          accountId,
        );
      if (opts.displayName) {
        this.db
          .prepare(`UPDATE f2_profiles SET display_name = ?, updated_at = ? WHERE account_id = ?`)
          .run(sanitizeDisplayName(opts.displayName), now, accountId);
      }
    } else {
      const created = this.createGuestAccount({
        displayName: opts.displayName,
        jurisdiction: opts.jurisdiction,
        countryCode: opts.countryCode,
        deviceLabel: opts.deviceLabel,
        ipHash: opts.ipHash,
        gpcDetected: opts.gpcDetected,
      });
      accountId = created.account.accountId;
      this.db
        .prepare(
          `UPDATE f2_accounts
           SET account_type = 'registered', email_normalized = ?, password_hash = ?, age_tier = ?
           WHERE id = ?`,
        )
        .run(emailNormalized, pwdHash, opts.ageTier, accountId);
    }

    // Record versioned Terms & Privacy clickwrap acceptance
    const profile = this.getAccountProfile(accountId)!;
    const acceptedPolicies: Partial<Record<PolicyType, string>> = {
      ...profile.acceptedPolicies,
      terms: opts.acceptedTermsVersion,
      privacy: opts.acceptedPrivacyVersion,
    };
    this.db
      .prepare(`UPDATE f2_profiles SET accepted_policies_json = ?, updated_at = ? WHERE account_id = ?`)
      .run(JSON.stringify(acceptedPolicies), now, accountId);

    this.recordConsentReceipt({
      accountId,
      policyType: 'terms_and_privacy',
      policyVersion: `${opts.acceptedTermsVersion}/${opts.acceptedPrivacyVersion}`,
      accepted: true,
      preferences: profile.consent,
      gpcDetected: opts.gpcDetected,
      jurisdiction: opts.jurisdiction,
    });

    const { token, sessionId } = this.createSession(accountId, opts.deviceLabel, opts.ipHash);
    return { ok: true, account: this.getAccountProfile(accountId)!, token, sessionId };
  }

  loginWithEmail(opts: {
    email: string;
    password: string;
    deviceLabel?: string;
    ipHash?: string;
  }): { ok: true; account: AccountProfile; token: string; sessionId: string } | { ok: false; error: string } {
    const emailNormalized = opts.email.trim().toLowerCase();
    const row = this.db
      .prepare(`SELECT id, password_hash, status FROM f2_accounts WHERE email_normalized = ?`)
      .get(emailNormalized) as
      | { id: string; password_hash: string | null; status: AccountStatus }
      | undefined;

    if (!row || !row.password_hash || !verifyPassword(opts.password, row.password_hash)) {
      return { ok: false, error: 'Invalid email or password.' };
    }
    if (row.status === 'banned') {
      return {
        ok: false,
        error:
          'This account is currently suspended under Fair Play enforcement. You may submit an appeal at privacy@fortressbattle.com.',
      };
    }

    const { token, sessionId } = this.createSession(row.id, opts.deviceLabel, opts.ipHash);
    return { ok: true, account: this.getAccountProfile(row.id)!, token, sessionId };
  }

  createEmailToken(opts: {
    accountId: string;
    purpose: 'verify_email' | 'password_reset' | 'unsubscribe_marketing';
    targetEmail: string;
    ttlMs?: number;
  }): { token: string; expiresAt: number } {
    const now = Date.now();
    const defaultTtl =
      opts.purpose === 'verify_email'
        ? 24 * 60 * 60 * 1000
        : opts.purpose === 'password_reset'
          ? 30 * 60 * 1000
          : 90 * 24 * 60 * 60 * 1000;
    const expiresAt = now + (opts.ttlMs ?? defaultTtl);
    const emailNormalized = opts.targetEmail.trim().toLowerCase();

    // Invalidate prior unused tokens for single-use auth flows (keep prior unsubscribe links valid!)
    if (opts.purpose !== 'unsubscribe_marketing') {
      this.db
        .prepare(
          `UPDATE f2_email_tokens
           SET used_at = ?
           WHERE account_id = ? AND purpose = ? AND used_at IS NULL`,
        )
        .run(now, opts.accountId, opts.purpose);
    }

    const token = randomTokenHex(32);
    this.db
      .prepare(
        `INSERT INTO f2_email_tokens (token_hash, account_id, purpose, target_email, created_at, expires_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(sha256Hex(token), opts.accountId, opts.purpose, emailNormalized, now, expiresAt);

    return { token, expiresAt };
  }

  unsubscribeMarketingWithToken(
    rawToken: string,
  ): { ok: true; accountId: string; email: string } | { ok: false; error: string } {
    const trimmed = rawToken.trim();
    if (!trimmed) return { ok: false, error: 'Unsubscribe token is missing.' };

    const now = Date.now();
    const tokenHash = sha256Hex(trimmed);
    const row = this.db
      .prepare(
        `SELECT t.account_id, t.target_email, t.expires_at
         FROM f2_email_tokens t
         WHERE t.token_hash = ? AND t.purpose = 'unsubscribe_marketing'`,
      )
      .get(tokenHash) as
      | { account_id: string; target_email: string; expires_at: number }
      | undefined;

    if (!row || row.expires_at < now) {
      return { ok: false, error: 'Unsubscribe link is invalid or has expired.' };
    }

    const profile = this.getAccountProfile(row.account_id);
    if (!profile) {
      return { ok: false, error: 'Account no longer exists.' };
    }

    this.db
      .prepare(`UPDATE f2_email_tokens SET used_at = COALESCE(used_at, ?) WHERE token_hash = ?`)
      .run(now, tokenHash);

    this.updateConsent({
      accountId: row.account_id,
      preferences: { marketingEmails: false },
      gpcDetected: false,
      jurisdiction: profile.jurisdiction,
    });

    return { ok: true, accountId: row.account_id, email: row.target_email };
  }

  /**
   * Lists only verified, active, non-COPPA accounts that explicitly opted into marketingEmails.
   */
  listOptedInMarketingRecipients(): Array<{
    accountId: string;
    email: string;
    displayName: string;
    jurisdiction: LegalJurisdiction;
  }> {
    const rows = this.db
      .prepare(
        `SELECT a.id, a.email_normalized, a.jurisdiction, p.display_name, p.consent_json
         FROM f2_accounts a
         JOIN f2_profiles p ON p.account_id = a.id
         WHERE a.account_type = 'registered'
           AND a.status = 'active'
           AND a.email_verified = 1
           AND a.age_tier != 'child_under_13'
           AND a.email_normalized IS NOT NULL`,
      )
      .all() as Array<{
      id: string;
      email_normalized: string;
      jurisdiction: LegalJurisdiction;
      display_name: string;
      consent_json: string;
    }>;

    const out: Array<{
      accountId: string;
      email: string;
      displayName: string;
      jurisdiction: LegalJurisdiction;
    }> = [];
    for (const r of rows) {
      try {
        const consent = JSON.parse(r.consent_json || '{}') as Partial<ConsentPreferences>;
        if (consent.marketingEmails === true) {
          out.push({
            accountId: r.id,
            email: r.email_normalized,
            displayName: r.display_name,
            jurisdiction: r.jurisdiction ?? 'GLOBAL',
          });
        }
      } catch {
        // Ignore malformed consent JSON
      }
    }
    return out;
  }

  verifyEmailWithToken(
    rawToken: string,
  ): { ok: true; account: AccountProfile; alreadyVerified: boolean } | { ok: false; error: string } {
    const trimmed = rawToken.trim();
    if (!trimmed) return { ok: false, error: 'Verification token is missing.' };

    const now = Date.now();
    const tokenHash = sha256Hex(trimmed);
    const row = this.db
      .prepare(
        `SELECT t.account_id, t.target_email, t.expires_at, t.used_at,
                a.email_normalized, a.email_verified, a.status
         FROM f2_email_tokens t
         JOIN f2_accounts a ON a.id = t.account_id
         WHERE t.token_hash = ? AND t.purpose = 'verify_email'`,
      )
      .get(tokenHash) as
      | {
          account_id: string;
          target_email: string;
          expires_at: number;
          used_at: number | null;
          email_normalized: string | null;
          email_verified: number;
          status: AccountStatus;
        }
      | undefined;

    if (!row || row.expires_at < now) {
      return { ok: false, error: 'Verification link is invalid or has expired.' };
    }
    if (row.status === 'banned' || row.status === 'pending_deletion') {
      return { ok: false, error: 'This account is not eligible for email verification.' };
    }
    if (!row.email_normalized || row.email_normalized !== row.target_email) {
      return { ok: false, error: 'This verification link no longer matches your account email.' };
    }

    if (row.used_at !== null) {
      if (Boolean(row.email_verified)) {
        // Idempotent success for link pre-scanners or double-clicks on an already-verified unexpired link
        const account = this.getAccountProfile(row.account_id);
        if (!account) return { ok: false, error: 'Account not found.' };
        return { ok: true, account, alreadyVerified: true };
      }
      // Token was invalidated by a newer resend before verification completed
      return {
        ok: false,
        error: 'This verification link was replaced by a newer email. Please use the latest link.',
      };
    }

    this.db
      .prepare(`UPDATE f2_email_tokens SET used_at = ? WHERE token_hash = ?`)
      .run(now, tokenHash);
    this.db
      .prepare(`UPDATE f2_accounts SET email_verified = 1, last_seen_at = ? WHERE id = ?`)
      .run(now, row.account_id);

    const account = this.getAccountProfile(row.account_id);
    if (!account) return { ok: false, error: 'Account not found.' };
    return { ok: true, account, alreadyVerified: false };
  }

  findAccountForPasswordReset(
    email: string,
  ): { accountId: string; email: string; displayName: string } | null {
    const emailNormalized = email.trim().toLowerCase();
    if (!emailNormalized) return null;
    const row = this.db
      .prepare(
        `SELECT a.id, a.email_normalized, a.status, a.age_tier, p.display_name
         FROM f2_accounts a
         JOIN f2_profiles p ON p.account_id = a.id
         WHERE a.email_normalized = ? AND a.account_type = 'registered'`,
      )
      .get(emailNormalized) as
      | {
          id: string;
          email_normalized: string;
          status: AccountStatus;
          age_tier: AgeTier;
          display_name: string;
        }
      | undefined;

    if (!row || row.status !== 'active' || row.age_tier === 'child_under_13') return null;
    return {
      accountId: row.id,
      email: row.email_normalized,
      displayName: row.display_name,
    };
  }

  resetPasswordWithToken(
    rawToken: string,
    newPassword: string,
  ): { ok: true; accountId: string; email: string; displayName: string } | { ok: false; error: string } {
    const trimmed = rawToken.trim();
    if (!trimmed) return { ok: false, error: 'Password reset token is missing.' };
    if (newPassword.length < 8 || newPassword.length > 128) {
      return { ok: false, error: 'Password must be between 8 and 128 characters.' };
    }

    const now = Date.now();
    const tokenHash = sha256Hex(trimmed);
    const row = this.db
      .prepare(
        `SELECT t.account_id, t.target_email, t.expires_at, t.used_at,
                a.email_normalized, a.status, p.display_name
         FROM f2_email_tokens t
         JOIN f2_accounts a ON a.id = t.account_id
         JOIN f2_profiles p ON p.account_id = a.id
         WHERE t.token_hash = ? AND t.purpose = 'password_reset'`,
      )
      .get(tokenHash) as
      | {
          account_id: string;
          target_email: string;
          expires_at: number;
          used_at: number | null;
          email_normalized: string | null;
          status: AccountStatus;
          display_name: string;
        }
      | undefined;

    if (!row || row.used_at !== null || row.expires_at < now) {
      return { ok: false, error: 'Password reset link is invalid or has expired.' };
    }
    if (row.status !== 'active' || !row.email_normalized || row.email_normalized !== row.target_email) {
      return { ok: false, error: 'This password reset link is no longer valid.' };
    }

    const nextHash = hashPassword(newPassword);
    this.db
      .prepare(`UPDATE f2_email_tokens SET used_at = ? WHERE token_hash = ?`)
      .run(now, tokenHash);
    this.db
      .prepare(`UPDATE f2_accounts SET password_hash = ?, email_verified = 1, last_seen_at = ? WHERE id = ?`)
      .run(nextHash, now, row.account_id);
    // Revoke every existing session on password reset
    this.revokeAllSessions(row.account_id);

    return {
      ok: true,
      accountId: row.account_id,
      email: row.email_normalized,
      displayName: row.display_name,
    };
  }

  getAccountProfile(accountId: string): AccountProfile | null {
    const row = this.db
      .prepare(
        `SELECT a.id, a.account_type, a.status, a.email_normalized, a.email_verified,
                a.age_tier, a.jurisdiction, a.country_code, a.created_at,
                a.deletion_requested_at, a.purge_after,
                p.display_name, p.discriminator, p.rename_cooldown_until,
                p.gold, p.gems, p.owned_cosmetics_json, p.loadout_json,
                p.consent_json, p.consent_recorded, p.accepted_policies_json,
                p.chat_mode, p.leaderboard_opt_out
         FROM f2_accounts a
         JOIN f2_profiles p ON p.account_id = a.id
         WHERE a.id = ?`,
      )
      .get(accountId) as Record<string, unknown> | undefined;

    if (!row) return null;

    const ageTier = (row.age_tier as AgeTier) ?? 'unknown';
    const isChildSafeMode = ageTier === 'child_under_13';
    const consentRaw = JSON.parse(String(row.consent_json || '{}')) as Partial<ConsentPreferences>;
    const consent: ConsentPreferences = {
      essential: true,
      analytics: isChildSafeMode ? false : Boolean(consentRaw.analytics),
      crashDiagnostics: isChildSafeMode ? false : Boolean(consentRaw.crashDiagnostics),
      marketingEmails: isChildSafeMode ? false : Boolean(consentRaw.marketingEmails),
      doNotSellOrShare: isChildSafeMode ? true : Boolean(consentRaw.doNotSellOrShare ?? true),
    };

    const accountType = row.account_type as AccountType;
    const status = row.status as AccountStatus;
    const email = (row.email_normalized as string | null) ?? null;
    const emailVerified = Boolean(row.email_verified);
    const isAdmin =
      accountType === 'registered' &&
      status === 'active' &&
      emailVerified &&
      isAdminEmail(email);

    return {
      accountId: String(row.id),
      accountType,
      status,
      email,
      emailVerified,
      isAdmin,
      displayName: String(row.display_name),
      discriminator: String(row.discriminator),
      ageTier,
      jurisdiction: (row.jurisdiction as LegalJurisdiction) ?? 'GLOBAL',
      countryCode: String(row.country_code || 'ZZ'),
      chatMode: isChildSafeMode ? 'emotes_only' : ((row.chat_mode as ChatVisibilityMode) ?? 'everyone'),
      leaderboardOptOut: isChildSafeMode ? true : Boolean(row.leaderboard_opt_out),
      renameCooldownUntil: (row.rename_cooldown_until as number | null) ?? null,
      createdAt: Number(row.created_at),
      deletionRequestedAt: (row.deletion_requested_at as number | null) ?? null,
      purgeAfter: (row.purge_after as number | null) ?? null,
      isChildSafeMode,
      consent,
      consentRecorded: Boolean(row.consent_recorded),
      acceptedPolicies: JSON.parse(String(row.accepted_policies_json || '{}')),
      gold: Number(row.gold),
      gems: Number(row.gems),
      ownedCosmeticIds: JSON.parse(String(row.owned_cosmetics_json || '[]')),
      loadout: {
        ...DEFAULT_COSMETIC_LOADOUT,
        ...JSON.parse(String(row.loadout_json || '{}')),
      },
    };
  }

  getAnalyticsId(accountId: string): string | null {
    const row = this.db
      .prepare(`SELECT analytics_id FROM f2_accounts WHERE id = ?`)
      .get(accountId) as { analytics_id: string } | undefined;
    return row?.analytics_id ?? null;
  }

  updateProfile(
    accountId: string,
    patch: {
      displayName?: string;
      chatMode?: ChatVisibilityMode;
      leaderboardOptOut?: boolean;
      loadout?: Partial<CosmeticLoadout>;
    },
  ): { ok: true; account: AccountProfile } | { ok: false; error: string } {
    const current = this.getAccountProfile(accountId);
    if (!current) return { ok: false, error: 'Account not found.' };
    const now = Date.now();

    let nextName = current.displayName;
    let nextCooldown = current.renameCooldownUntil;

    if (patch.displayName !== undefined) {
      if (current.isChildSafeMode) {
        return {
          ok: false,
          error: 'Kid-Safe Mode locks custom callsigns under COPPA protection.',
        };
      }
      if (containsProfanity(patch.displayName)) {
        return { ok: false, error: 'Display name contains disallowed language.' };
      }
      const cleaned = sanitizeDisplayName(patch.displayName);
      if (cleaned !== current.displayName) {
        if (current.renameCooldownUntil && current.renameCooldownUntil > now) {
          const days = Math.ceil((current.renameCooldownUntil - now) / (24 * 60 * 60 * 1000));
          return {
            ok: false,
            error: `Display name can be changed again in ${days} day(s).`,
          };
        }
        nextName = cleaned;
        nextCooldown = now + 14 * 24 * 60 * 60 * 1000;
      }
    }

    const nextChatMode: ChatVisibilityMode = current.isChildSafeMode
      ? 'emotes_only'
      : patch.chatMode ?? current.chatMode;
    const nextOptOut = current.isChildSafeMode
      ? true
      : patch.leaderboardOptOut ?? current.leaderboardOptOut;

    const nextLoadout: CosmeticLoadout = patch.loadout
      ? { ...current.loadout, ...patch.loadout }
      : current.loadout;

    this.db
      .prepare(
        `UPDATE f2_profiles
         SET display_name = ?, rename_cooldown_until = ?, chat_mode = ?,
             leaderboard_opt_out = ?, loadout_json = ?, updated_at = ?
         WHERE account_id = ?`,
      )
      .run(
        nextName,
        nextCooldown,
        nextChatMode,
        nextOptOut ? 1 : 0,
        JSON.stringify(nextLoadout),
        now,
        accountId,
      );

    return { ok: true, account: this.getAccountProfile(accountId)! };
  }

  // ---------------------------------------------------------------------------
  // AGE GATE, CONSENT, TELEMETRY & DSAR (GDPR / US COMPLIANCE)
  // ---------------------------------------------------------------------------

  applyAgeGate(
    accountId: string,
    birthYear: number,
    birthMonth: number,
    jurisdiction: LegalJurisdiction,
    countryCode: string,
  ): { ok: true; account: AccountProfile } | { ok: false; error: string } {
    const nowDate = new Date();
    const currentYear = nowDate.getUTCFullYear();
    const currentMonth = nowDate.getUTCMonth() + 1;

    if (
      !Number.isInteger(birthYear) ||
      !Number.isInteger(birthMonth) ||
      birthYear < 1900 ||
      birthYear > currentYear ||
      birthMonth < 1 ||
      birthMonth > 12
    ) {
      return { ok: false, error: 'Please select a valid birth month and year.' };
    }

    let age = currentYear - birthYear;
    if (birthMonth > currentMonth) age -= 1;

    // Data Minimization: store ONLY the age bracket, NEVER persist raw birth month/year!
    const ageTier: AgeTier = age < 13 ? 'child_under_13' : age < 18 ? 'teen_13_17' : 'adult';
    const now = Date.now();

    this.db
      .prepare(
        `UPDATE f2_accounts SET age_tier = ?, jurisdiction = ?, country_code = ?, last_seen_at = ? WHERE id = ?`,
      )
      .run(ageTier, jurisdiction, countryCode, now, accountId);

    if (ageTier === 'child_under_13') {
      // COPPA Kid-Safe Mode: lock free-text chat, assign safe preset title, wipe optional analytics flags
      const safeName = generateSafeKidCallsign();
      this.db
        .prepare(
          `UPDATE f2_profiles
           SET display_name = ?, chat_mode = 'emotes_only', leaderboard_opt_out = 1,
               consent_json = ?, consent_recorded = 1, updated_at = ?
           WHERE account_id = ?`,
        )
        .run(
          safeName,
          JSON.stringify({
            essential: true,
            analytics: false,
            crashDiagnostics: false,
            marketingEmails: false,
            doNotSellOrShare: true,
          } satisfies ConsentPreferences),
          now,
          accountId,
        );
    } else if (ageTier === 'teen_13_17') {
      // Teen privacy default: opt-out of sharing & behavioral tracking until explicit opt-in
      const current = this.getAccountProfile(accountId)!;
      const teenConsent: ConsentPreferences = {
        ...current.consent,
        analytics: false,
        marketingEmails: false,
        doNotSellOrShare: true,
      };
      this.db
        .prepare(`UPDATE f2_profiles SET consent_json = ?, updated_at = ? WHERE account_id = ?`)
        .run(JSON.stringify(teenConsent), now, accountId);
    }

    return { ok: true, account: this.getAccountProfile(accountId)! };
  }

  updateConsent(opts: {
    accountId: string;
    preferences: Partial<ConsentPreferences>;
    acceptedPolicies?: PolicyType[];
    gpcDetected: boolean;
    jurisdiction: LegalJurisdiction;
  }): AccountProfile | null {
    const current = this.getAccountProfile(opts.accountId);
    if (!current) return null;

    const now = Date.now();
    const forceNoTracking = current.isChildSafeMode || opts.gpcDetected;
    const nextConsent: ConsentPreferences = {
      essential: true,
      analytics: forceNoTracking ? false : Boolean(opts.preferences.analytics ?? current.consent.analytics),
      crashDiagnostics: current.isChildSafeMode
        ? false
        : Boolean(opts.preferences.crashDiagnostics ?? current.consent.crashDiagnostics),
      marketingEmails: current.isChildSafeMode
        ? false
        : Boolean(opts.preferences.marketingEmails ?? current.consent.marketingEmails),
      doNotSellOrShare: forceNoTracking
        ? true
        : Boolean(opts.preferences.doNotSellOrShare ?? current.consent.doNotSellOrShare),
    };

    const nextAccepted: Partial<Record<PolicyType, string>> = { ...current.acceptedPolicies };
    if (opts.acceptedPolicies) {
      for (const p of opts.acceptedPolicies) {
        nextAccepted[p] = POLICY_VERSIONS[p];
      }
    }

    this.db
      .prepare(
        `UPDATE f2_profiles
         SET consent_json = ?, consent_recorded = 1, accepted_policies_json = ?, updated_at = ?
         WHERE account_id = ?`,
      )
      .run(JSON.stringify(nextConsent), JSON.stringify(nextAccepted), now, opts.accountId);

    this.recordConsentReceipt({
      accountId: opts.accountId,
      policyType: 'cmp_preferences',
      policyVersion: POLICY_VERSIONS.privacy,
      accepted: nextConsent.analytics || nextConsent.crashDiagnostics || nextConsent.marketingEmails,
      preferences: nextConsent,
      gpcDetected: opts.gpcDetected,
      jurisdiction: opts.jurisdiction,
    });

    return this.getAccountProfile(opts.accountId);
  }

  recordConsentReceipt(input: {
    accountId: string;
    policyType: string;
    policyVersion: string;
    accepted: boolean;
    preferences: ConsentPreferences;
    gpcDetected: boolean;
    jurisdiction: LegalJurisdiction;
  }): void {
    const id = `cns_${crypto.randomBytes(10).toString('hex')}`;
    this.db
      .prepare(
        `INSERT INTO f2_consent_records (
          id, account_id, policy_type, policy_version, accepted, preferences_json, gpc_detected, jurisdiction, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        input.accountId,
        input.policyType,
        input.policyVersion,
        input.accepted ? 1 : 0,
        JSON.stringify(input.preferences),
        input.gpcDetected ? 1 : 0,
        input.jurisdiction,
        Date.now(),
      );
  }

  recordTelemetryEvents(
    accountId: string,
    events: Array<{ name: string; category: string; properties?: Record<string, string | number | boolean> }>,
    gpcDetected: boolean,
  ): { accepted: number; droppedReason?: string } {
    const profile = this.getAccountProfile(accountId);
    if (!profile) return { accepted: 0, droppedReason: 'unknown_account' };
    if (profile.isChildSafeMode) return { accepted: 0, droppedReason: 'coppa_child_safe_mode' };
    if (gpcDetected || profile.consent.doNotSellOrShare && !profile.consent.analytics) {
      return { accepted: 0, droppedReason: gpcDetected ? 'gpc_opt_out' : 'no_analytics_consent' };
    }
    if (!profile.consent.analytics) {
      return { accepted: 0, droppedReason: 'no_analytics_consent' };
    }

    const analyticsId = this.getAnalyticsId(accountId);
    if (!analyticsId) return { accepted: 0, droppedReason: 'unknown_account' };

    const stmt = this.db.prepare(
      `INSERT INTO f2_telemetry_events (id, analytics_id, name, category, properties_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    );

    const now = Date.now();
    let count = 0;
    for (const ev of events.slice(0, 25)) {
      const safeName = String(ev.name || '').replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 64);
      const safeCat = ['navigation', 'gameplay', 'store', 'performance'].includes(ev.category)
        ? ev.category
        : 'gameplay';
      if (!safeName) continue;
      // Strip any accidental PII keys
      const cleanProps: Record<string, string | number | boolean> = {};
      if (ev.properties) {
        for (const [k, v] of Object.entries(ev.properties).slice(0, 16)) {
          if (/email|password|token|ip|dob|birth|phone|address/i.test(k)) continue;
          if (typeof v === 'string') cleanProps[k.slice(0, 32)] = v.slice(0, 80);
          else if (typeof v === 'number' && Number.isFinite(v)) cleanProps[k.slice(0, 32)] = v;
          else if (typeof v === 'boolean') cleanProps[k.slice(0, 32)] = v;
        }
      }
      stmt.run(
        `tel_${crypto.randomBytes(8).toString('hex')}`,
        analyticsId,
        safeName,
        safeCat,
        JSON.stringify(cleanProps),
        now,
      );
      count++;
    }
    return { accepted: count };
  }

  /**
   * Computes operational + opted-in funnel conversion & drop-off analytics for the Admin Dashboard.
   * Aggregates strictly pseudonymous counts (zero raw PII).
   */
  getAdminAnalyticsSummary(windowDays = 30): AdminAnalyticsSummary {
    const safeDays = Math.max(1, Math.min(365, Math.round(windowDays)));
    const now = Date.now();
    const sinceTs = now - safeDays * 24 * 60 * 60 * 1000;

    const buildFunnel = (steps: Array<{ id: string; label: string; count: number }>): FunnelStepMetric[] => {
      const startCount = steps[0]?.count ?? 0;
      return steps.map((step, idx) => {
        const prevCount = idx === 0 ? step.count : steps[idx - 1]!.count;
        const convPrev =
          idx === 0 ? 100 : prevCount > 0 ? Math.min(100, Math.round((step.count / prevCount) * 1000) / 10) : 0;
        const dropPrev = idx === 0 ? 0 : prevCount > 0 ? Math.max(0, Math.round((100 - convPrev) * 10) / 10) : 0;
        const convStart =
          startCount > 0 ? Math.min(100, Math.round((step.count / startCount) * 1000) / 10) : 0;
        return {
          id: step.id,
          label: step.label,
          count: step.count,
          conversionFromPrevPct: convPrev,
          dropOffFromPrevPct: dropPrev,
          conversionFromStartPct: convStart,
        };
      });
    };

    const accRows = this.db
      .prepare(
        `SELECT a.account_type, a.email_verified, a.age_tier, a.created_at,
                p.consent_json, p.consent_recorded, p.accepted_policies_json
         FROM f2_accounts a
         JOIN f2_profiles p ON p.account_id = a.id`,
      )
      .all() as Array<{
      account_type: string;
      email_verified: number;
      age_tier: string;
      created_at: number;
      consent_json: string;
      consent_recorded: number;
      accepted_policies_json: string;
    }>;

    let guestAccounts = 0;
    let registeredAccounts = 0;
    let verifiedEmailAccounts = 0;
    let marketingOptInAccounts = 0;
    let analyticsOptInAccounts = 0;
    let rejectedAnalytics = 0;
    let childSafeAccounts = 0;
    let consentRecordedCount = 0;
    let termsAcceptedCount = 0;
    let newAccountsInWindow = 0;

    for (const r of accRows) {
      if (r.account_type === 'registered') registeredAccounts++;
      else guestAccounts++;
      if (r.email_verified) verifiedEmailAccounts++;
      if (r.age_tier === 'child_under_13') childSafeAccounts++;
      if (r.consent_recorded) consentRecordedCount++;
      if (r.created_at >= sinceTs) newAccountsInWindow++;

      try {
        const c = JSON.parse(r.consent_json || '{}') as Partial<ConsentPreferences>;
        if (c.marketingEmails === true && r.age_tier !== 'child_under_13') marketingOptInAccounts++;
        if (c.analytics === true && r.age_tier !== 'child_under_13') analyticsOptInAccounts++;
        else if (r.consent_recorded) rejectedAnalytics++;
      } catch {
        // ignore
      }
      try {
        const ap = JSON.parse(r.accepted_policies_json || '{}') as Record<string, string>;
        if (ap.terms) termsAcceptedCount++;
      } catch {
        // ignore
      }
    }

    const activeSessionsRow = this.db
      .prepare(`SELECT COUNT(*) AS n FROM f2_sessions WHERE revoked_at IS NULL AND expires_at > ?`)
      .get(now) as { n: number };
    const totalMatchesRow = this.db.prepare(`SELECT COUNT(*) AS n FROM f2_matches`).get() as { n: number };
    const windowMatchesRow = this.db
      .prepare(`SELECT COUNT(*) AS n FROM f2_matches WHERE created_at >= ?`)
      .get(sinceTs) as { n: number };
    const telWindowRow = this.db
      .prepare(`SELECT COUNT(*) AS n FROM f2_telemetry_events WHERE created_at >= ?`)
      .get(sinceTs) as { n: number };
    const finRow = this.db
      .prepare(
        `SELECT COUNT(*) AS orders, COALESCE(SUM(amount_usd_cents), 0) AS cents FROM f2_finance_archive`,
      )
      .get() as { orders: number; cents: number };
    const gpcRow = this.db
      .prepare(`SELECT COUNT(DISTINCT account_id) AS n FROM f2_consent_records WHERE gpc_detected = 1`)
      .get() as { n: number };

    // Telemetry event distinct user counts in window
    const distinctUsersByEvent = (eventName: string): number => {
      const row = this.db
        .prepare(
          `SELECT COUNT(DISTINCT analytics_id) AS n
           FROM f2_telemetry_events
           WHERE name = ? AND created_at >= ?`,
        )
        .get(eventName, sinceTs) as { n: number };
      return Number(row?.n ?? 0);
    };

    const topEventRows = this.db
      .prepare(
        `SELECT name, category, COUNT(*) AS cnt, COUNT(DISTINCT analytics_id) AS uniq
         FROM f2_telemetry_events
         WHERE created_at >= ?
         GROUP BY name, category
         ORDER BY cnt DESC
         LIMIT 20`,
      )
      .all(sinceTs) as Array<{ name: string; category: string; cnt: number; uniq: number }>;

    const screenRows = this.db
      .prepare(
        `SELECT properties_json, analytics_id
         FROM f2_telemetry_events
         WHERE name = 'screen_viewed' AND created_at >= ?`,
      )
      .all(sinceTs) as Array<{ properties_json: string; analytics_id: string }>;
    const screenMap = new Map<string, { views: number; users: Set<string> }>();
    for (const row of screenRows) {
      try {
        const props = JSON.parse(row.properties_json || '{}') as { screen?: string };
        const screen = String(props.screen || 'unknown');
        const entry = screenMap.get(screen) ?? { views: 0, users: new Set<string>() };
        entry.views++;
        entry.users.add(row.analytics_id);
        screenMap.set(screen, entry);
      } catch {
        // ignore
      }
    }
    const topScreens = Array.from(screenMap.entries())
      .map(([screen, v]) => ({ screen, views: v.views, uniqueUsers: v.users.size }))
      .sort((a, b) => b.views - a.views);

    const modeRows = this.db
      .prepare(
        `SELECT mode, COUNT(*) AS cnt, SUM(CASE WHEN won = 1 THEN 1 ELSE 0 END) AS wins
         FROM f2_matches
         WHERE created_at >= ?
         GROUP BY mode
         ORDER BY cnt DESC`,
      )
      .all(sinceTs) as Array<{ mode: string; cnt: number; wins: number }>;

    const mapRows = this.db
      .prepare(
        `SELECT map_id, COUNT(*) AS cnt
         FROM f2_matches
         WHERE created_at >= ?
         GROUP BY map_id
         ORDER BY cnt DESC`,
      )
      .all(sinceTs) as Array<{ map_id: string; cnt: number }>;

    // Daily activity trend (last 14 days)
    const trendDays = Math.min(14, safeDays);
    const dailyMap = new Map<string, { newAccounts: number; matches: number; telemetryEvents: number }>();
    for (let i = trendDays - 1; i >= 0; i--) {
      const d = new Date(now - i * 86_400_000).toISOString().slice(0, 10);
      dailyMap.set(d, { newAccounts: 0, matches: 0, telemetryEvents: 0 });
    }
    const trendSince = now - trendDays * 86_400_000;
    for (const r of accRows) {
      if (r.created_at >= trendSince) {
        const day = new Date(r.created_at).toISOString().slice(0, 10);
        const bucket = dailyMap.get(day);
        if (bucket) bucket.newAccounts++;
      }
    }
    const recentMatchTs = this.db
      .prepare(`SELECT created_at FROM f2_matches WHERE created_at >= ?`)
      .all(trendSince) as Array<{ created_at: number }>;
    for (const m of recentMatchTs) {
      const day = new Date(m.created_at).toISOString().slice(0, 10);
      const bucket = dailyMap.get(day);
      if (bucket) bucket.matches++;
    }
    const recentTelTs = this.db
      .prepare(`SELECT created_at FROM f2_telemetry_events WHERE created_at >= ?`)
      .all(trendSince) as Array<{ created_at: number }>;
    for (const t of recentTelTs) {
      const day = new Date(t.created_at).toISOString().slice(0, 10);
      const bucket = dailyMap.get(day);
      if (bucket) bucket.telemetryEvents++;
    }

    const totalAccounts = accRows.length;
    const matchCompletedUsers = Math.max(
      distinctUsersByEvent('match_completed'),
      Number(
        (
          this.db
            .prepare(`SELECT COUNT(DISTINCT account_id) AS n FROM f2_matches WHERE created_at >= ? AND account_id IS NOT NULL`)
            .get(sinceTs) as { n: number }
        )?.n ?? 0,
      ),
    );
    const appLoadedUsers = Math.max(distinctUsersByEvent('app_loaded'), distinctUsersByEvent('screen_viewed'));
    const matchStartedUsers = Math.max(distinctUsersByEvent('match_started'), matchCompletedUsers);
    const firstShotUsers = Math.max(distinctUsersByEvent('first_shot_fired'), matchCompletedUsers);

    const storeViewedUsers = distinctUsersByEvent('store_viewed');
    const storeItemUsers = distinctUsersByEvent('store_item_clicked');
    const checkoutStartedUsers = distinctUsersByEvent('checkout_started');
    const checkoutCompletedUsers = Math.max(distinctUsersByEvent('checkout_completed'), Number(finRow.orders ?? 0));

    return {
      generatedAt: new Date(now).toISOString(),
      windowDays: safeDays,
      overview: {
        totalAccounts,
        guestAccounts,
        registeredAccounts,
        verifiedEmailAccounts,
        marketingOptInAccounts,
        analyticsOptInAccounts,
        activeSessions: Number(activeSessionsRow?.n ?? 0),
        totalMatches: Number(totalMatchesRow?.n ?? 0),
        matchesInWindow: Number(windowMatchesRow?.n ?? 0),
        newAccountsInWindow,
        telemetryEventsInWindow: Number(telWindowRow?.n ?? 0),
        totalCheckoutOrders: Number(finRow?.orders ?? 0),
        grossRevenueUsdCents: Number(finRow?.cents ?? 0),
      },
      funnels: {
        onboarding: buildFunnel([
          { id: 'all_accounts', label: 'Sessions / Accounts', count: totalAccounts },
          { id: 'consent_recorded', label: 'Privacy Banner Answered', count: consentRecordedCount },
          { id: 'terms_accepted', label: 'Terms Accepted', count: termsAcceptedCount },
          { id: 'registered', label: 'Registered Email Account', count: registeredAccounts },
          { id: 'email_verified', label: 'Email Verified', count: verifiedEmailAccounts },
          { id: 'marketing_opt_in', label: 'Marketing Opt-In', count: marketingOptInAccounts },
        ]),
        gameplay: buildFunnel([
          { id: 'app_loaded', label: 'App Loaded (Opted-In)', count: appLoadedUsers },
          { id: 'match_started', label: 'Match Started', count: matchStartedUsers },
          { id: 'first_shot_fired', label: 'First Shot Fired', count: firstShotUsers },
          { id: 'match_completed', label: 'Match Completed', count: matchCompletedUsers },
        ]),
        store: buildFunnel([
          { id: 'store_viewed', label: 'Store Viewed', count: storeViewedUsers },
          { id: 'store_item_clicked', label: 'Item / Bundle Selected', count: storeItemUsers },
          { id: 'checkout_started', label: 'Checkout Started', count: checkoutStartedUsers },
          { id: 'checkout_completed', label: 'Checkout Completed', count: checkoutCompletedUsers },
        ]),
      },
      topEvents: topEventRows.map((r) => ({
        name: r.name,
        category: r.category,
        count: Number(r.cnt),
        uniqueUsers: Number(r.uniq),
      })),
      topScreens,
      matchBreakdown: {
        byMode: modeRows.map((r) => ({
          mode: r.mode,
          count: Number(r.cnt),
          winRatePct: r.cnt > 0 ? Math.round((Number(r.wins) / Number(r.cnt)) * 1000) / 10 : 0,
        })),
        byMap: mapRows.map((r) => ({ mapId: r.map_id, count: Number(r.cnt) })),
      },
      dailyActivity: Array.from(dailyMap.entries()).map(([day, v]) => ({ day, ...v })),
      consentBreakdown: {
        acceptedAnalytics: analyticsOptInAccounts,
        rejectedAnalytics,
        gpcSignals: Number(gpcRow?.n ?? 0),
        childSafeAccounts,
      },
    };
  }

  // ---------------------------------------------------------------------------
  // STORY CAMPAIGN QUEST TELEMETRY & BALANCE DIAGNOSTICS
  // ---------------------------------------------------------------------------

  recordQuestAttempt(
    accountId: string,
    payload: RecordQuestAttemptPayload,
  ): { ok: true; attemptId: string } {
    const now = Date.now();
    const attemptId = String(payload.attemptId || `qa_${now}_${crypto.randomBytes(4).toString('hex')}`).slice(0, 64);
    const acc = this.db
      .prepare(`SELECT id, analytics_id FROM f2_accounts WHERE id = ?`)
      .get(accountId) as { id: string; analytics_id: string } | undefined;

    const analyticsId = acc?.analytics_id ?? `anon_${sha256Hex(accountId).slice(0, 16)}`;
    const safeAccountId = acc ? acc.id : null;
    const stageNum = Math.max(1, Math.min(20, Math.round(Number(payload.stage) || 1)));
    const questDef = STORY_QUESTS.find((q) => q.stage === stageNum) ?? STORY_QUESTS[0]!;
    const status: QuestAttemptStatus =
      payload.status === 'won' || payload.status === 'lost' || payload.status === 'abandoned'
        ? payload.status
        : 'started';

    const shotsFired = Math.max(0, Math.round(Number(payload.shotsFired) || 0));
    const shotsHit = Math.max(0, Math.min(shotsFired, Math.round(Number(payload.shotsHit) || 0)));
    const diedBeforeShooting =
      payload.diedBeforeShooting !== undefined
        ? Boolean(payload.diedBeforeShooting)
        : status === 'lost' && shotsFired === 0;
    const starsEarned =
      status === 'won'
        ? Math.max(1, Math.min(3, Math.round(Number(payload.starsEarned) || 1)))
        : 0;
    const objectiveCompleted = status === 'won' && Boolean(payload.objectiveCompleted) ? 1 : 0;
    const turns = Math.max(0, Math.round(Number(payload.turns) || 0));
    const damageDealt = Math.max(0, Math.round(Number(payload.damageDealt) || 0));
    const remainingHpPct =
      status === 'won'
        ? Math.max(0, Math.min(100, Math.round(Number(payload.remainingHpPct) || 0)))
        : 0;
    const koReason = String(payload.koReason || (status === 'lost' ? 'damage' : 'none')).slice(0, 24);
    const durationSec = Math.max(0, Math.round(Number(payload.durationSec) || 0));
    const windScale = Math.max(0.1, Math.min(2.0, Number(payload.windScale) || questDef.windScale));

    this.db
      .prepare(
        `INSERT INTO f2_quest_attempts (
          attempt_id, account_id, analytics_id, stage, act, stage_title, map_id, weapon_id,
          status, stars_earned, objective_completed, turns, shots_fired, shots_hit, damage_dealt,
          remaining_hp_pct, died_before_shooting, ko_reason, duration_sec, wind_scale, started_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(attempt_id) DO UPDATE SET
          status = CASE
            WHEN f2_quest_attempts.status IN ('won', 'lost') AND excluded.status IN ('started', 'abandoned')
            THEN f2_quest_attempts.status
            ELSE excluded.status
          END,
          stars_earned = CASE
            WHEN f2_quest_attempts.status IN ('won', 'lost') AND excluded.status IN ('started', 'abandoned')
            THEN f2_quest_attempts.stars_earned
            ELSE excluded.stars_earned
          END,
          objective_completed = CASE
            WHEN f2_quest_attempts.status IN ('won', 'lost') AND excluded.status IN ('started', 'abandoned')
            THEN f2_quest_attempts.objective_completed
            ELSE excluded.objective_completed
          END,
          turns = MAX(f2_quest_attempts.turns, excluded.turns),
          shots_fired = MAX(f2_quest_attempts.shots_fired, excluded.shots_fired),
          shots_hit = MAX(f2_quest_attempts.shots_hit, excluded.shots_hit),
          damage_dealt = MAX(f2_quest_attempts.damage_dealt, excluded.damage_dealt),
          remaining_hp_pct = CASE
            WHEN excluded.status = 'won' THEN excluded.remaining_hp_pct
            ELSE f2_quest_attempts.remaining_hp_pct
          END,
          died_before_shooting = CASE
            WHEN excluded.status = 'lost' THEN excluded.died_before_shooting
            WHEN excluded.status = 'won' THEN 0
            ELSE f2_quest_attempts.died_before_shooting
          END,
          ko_reason = CASE
            WHEN excluded.status IN ('won', 'lost') THEN excluded.ko_reason
            ELSE f2_quest_attempts.ko_reason
          END,
          duration_sec = MAX(f2_quest_attempts.duration_sec, excluded.duration_sec),
          updated_at = excluded.updated_at`,
      )
      .run(
        attemptId,
        safeAccountId,
        analyticsId,
        stageNum,
        questDef.act,
        questDef.title,
        String(payload.mapId || questDef.mapId).slice(0, 40),
        String(payload.weaponId || questDef.recommendedWeaponId).slice(0, 40),
        status,
        starsEarned,
        objectiveCompleted,
        turns,
        shotsFired,
        shotsHit,
        damageDealt,
        remainingHpPct,
        diedBeforeShooting ? 1 : 0,
        koReason,
        durationSec,
        windScale,
        now,
        now,
      );

    return { ok: true, attemptId };
  }

  getAdminQuestBalanceReport(windowDays = 30): AdminQuestBalanceReport {
    const safeDays = Math.max(1, Math.min(365, Math.round(windowDays)));
    const now = Date.now();
    const sinceTs = now - safeDays * 24 * 60 * 60 * 1000;
    const pct = (num: number, den: number): number | null =>
      den > 0 ? Math.round((num / den) * 1000) / 10 : null;

    const rows = this.db
      .prepare(
        `SELECT q.*, p.display_name
         FROM f2_quest_attempts q
         LEFT JOIN f2_profiles p ON p.account_id = q.account_id
         WHERE q.updated_at >= ?
         ORDER BY q.updated_at DESC`,
      )
      .all(sinceTs) as Array<Record<string, unknown>>;

    interface StageAgg {
      started: number;
      wins: number;
      losses: number;
      abandoned: number;
      players: Set<string>;
      starsSum: number;
      threeStars: number;
      objectiveWins: number;
      turnsSum: number;
      turnsCount: number;
      durationSum: number;
      durationCount: number;
      winHpSum: number;
      shotsFiredSum: number;
      shotsHitSum: number;
      settledShotsCount: number;
      diedBeforeShot: number;
      pitfallDeaths: number;
    }

    const byStage = new Map<number, StageAgg>();
    const allPlayers = new Set<string>();

    for (const r of rows) {
      const stage = Number(r.stage) || 1;
      let agg = byStage.get(stage);
      if (!agg) {
        agg = {
          started: 0,
          wins: 0,
          losses: 0,
          abandoned: 0,
          players: new Set<string>(),
          starsSum: 0,
          threeStars: 0,
          objectiveWins: 0,
          turnsSum: 0,
          turnsCount: 0,
          durationSum: 0,
          durationCount: 0,
          winHpSum: 0,
          shotsFiredSum: 0,
          shotsHitSum: 0,
          settledShotsCount: 0,
          diedBeforeShot: 0,
          pitfallDeaths: 0,
        };
        byStage.set(stage, agg);
      }

      const st = String(r.status || 'started') as QuestAttemptStatus;
      const anId = String(r.analytics_id || 'anon');
      agg.started++;
      agg.players.add(anId);
      allPlayers.add(anId);

      const turns = Number(r.turns) || 0;
      const dur = Number(r.duration_sec) || 0;
      const sf = Number(r.shots_fired) || 0;
      const sh = Number(r.shots_hit) || 0;

      if (st === 'won') {
        agg.wins++;
        const stars = Math.max(1, Math.min(3, Number(r.stars_earned) || 1));
        agg.starsSum += stars;
        if (stars >= 3) agg.threeStars++;
        if (Number(r.objective_completed)) agg.objectiveWins++;
        agg.winHpSum += Number(r.remaining_hp_pct) || 0;
      } else if (st === 'lost') {
        agg.losses++;
        if (Number(r.died_before_shooting) || sf === 0) agg.diedBeforeShot++;
        const ko = String(r.ko_reason || '');
        if (ko === 'pitfall' || ko === 'hazard') agg.pitfallDeaths++;
      } else if (st === 'abandoned') {
        agg.abandoned++;
      }

      if (st === 'won' || st === 'lost') {
        if (turns > 0) {
          agg.turnsSum += turns;
          agg.turnsCount++;
        }
        if (dur > 0) {
          agg.durationSum += dur;
          agg.durationCount++;
        }
        agg.shotsFiredSum += sf;
        agg.shotsHitSum += sh;
        agg.settledShotsCount++;
      }
    }

    const actTargets: Record<1 | 2 | 3 | 4, [number, number]> = {
      1: [70, 95],
      2: [60, 90],
      3: [52, 85],
      4: [45, 80],
    };

    let totalAttempts = 0;
    let totalWins = 0;
    let totalLosses = 0;
    let totalAbandoned = 0;
    let totalObjectiveWins = 0;
    let totalDiedBeforeShot = 0;
    let balancedQuestsCount = 0;
    let tooHardQuestsCount = 0;
    let tooEasyQuestsCount = 0;
    let noDataQuestsCount = 0;

    const quests: AdminQuestStageMetrics[] = STORY_QUESTS.map((q) => {
      const agg = byStage.get(q.stage);
      const [targetMin, targetMax] = actTargets[q.act];
      const attemptsStarted = agg?.started ?? 0;
      const wins = agg?.wins ?? 0;
      const losses = agg?.losses ?? 0;
      const abandoned = agg?.abandoned ?? 0;
      const settledAttempts = wins + losses;

      totalAttempts += attemptsStarted;
      totalWins += wins;
      totalLosses += losses;
      totalAbandoned += abandoned;
      totalObjectiveWins += agg?.objectiveWins ?? 0;
      totalDiedBeforeShot += agg?.diedBeforeShot ?? 0;

      const winRatePct = pct(wins, settledAttempts);
      const completionRatePct = pct(wins, attemptsStarted);
      const abandonRatePct = pct(abandoned, attemptsStarted);
      const objectiveRatePct = pct(agg?.objectiveWins ?? 0, settledAttempts);
      const threeStarRatePct = pct(agg?.threeStars ?? 0, wins);
      const avgStars = wins > 0 ? Math.round(((agg?.starsSum ?? 0) / wins) * 100) / 100 : null;
      const avgTurns =
        agg && agg.turnsCount > 0 ? Math.round((agg.turnsSum / agg.turnsCount) * 10) / 10 : null;
      const avgDurationSec =
        agg && agg.durationCount > 0 ? Math.round(agg.durationSum / agg.durationCount) : null;
      const avgRemainingHpPct = wins > 0 ? Math.round((agg!.winHpSum / wins) * 10) / 10 : null;
      const avgShotsFired =
        agg && agg.settledShotsCount > 0
          ? Math.round((agg.shotsFiredSum / agg.settledShotsCount) * 10) / 10
          : null;
      const accuracyPct =
        agg && agg.shotsFiredSum > 0 ? pct(agg.shotsHitSum, agg.shotsFiredSum) : null;
      const diedBeforeShootingCount = agg?.diedBeforeShot ?? 0;
      const diedBeforeShootingPct = pct(diedBeforeShootingCount, settledAttempts);
      const pitfallDeaths = agg?.pitfallDeaths ?? 0;
      const pitfallDeathPct = pct(pitfallDeaths, losses);

      let balanceStatus: QuestBalanceHealth = 'no_data';
      let balanceDiagnosis = 'Awaiting completed attempts for balance diagnosis.';

      const earlyKoSpike =
        diedBeforeShootingCount >= 1 &&
        (settledAttempts <= 4 || (diedBeforeShootingPct ?? 0) >= 10);

      if (earlyKoSpike) {
        balanceStatus = 'critical_hard';
        balanceDiagnosis = `CRITICAL: ${diedBeforeShootingCount} defeat(s) with 0 shots fired — inspect Turn 1 hazard/enemy pressure.`;
      } else if (settledAttempts >= 2 && wins === 0) {
        balanceStatus = 'critical_hard';
        balanceDiagnosis = `TOO HARD: 0% win rate across ${settledAttempts} completed attempts (Act ${q.act} target ${targetMin}%–${targetMax}%).`;
      } else if (settledAttempts < 3) {
        balanceStatus = 'no_data';
        balanceDiagnosis =
          attemptsStarted > 0
            ? `${settledAttempts}/3 settled runs recorded — need ${3 - settledAttempts} more for high-confidence classification.`
            : 'No player attempts recorded in this window yet.';
      } else if ((winRatePct ?? 0) < targetMin - 15) {
        balanceStatus = 'critical_hard';
        balanceDiagnosis = `TOO HARD: ${winRatePct}% win rate is far below Act ${q.act} target (${targetMin}%–${targetMax}%)${
          (pitfallDeathPct ?? 0) >= 50 ? ' — high Pitfall KO rate!' : ' — lower enemy HP or damage.'
        }`;
      } else if ((winRatePct ?? 0) < targetMin || (attemptsStarted >= 4 && (abandonRatePct ?? 0) >= 40)) {
        balanceStatus = 'slightly_hard';
        balanceDiagnosis =
          (winRatePct ?? 0) < targetMin
            ? `SLIGHTLY HARD: ${winRatePct}% win rate sits below Act ${q.act} floor (${targetMin}%).`
            : `HIGH ABANDON: ${abandonRatePct}% of started attempts were abandoned mid-battle.`;
      } else if (q.stage >= 4 && settledAttempts >= 4 && (winRatePct ?? 0) > targetMax && (avgRemainingHpPct ?? 0) >= 82) {
        balanceStatus = 'too_easy';
        balanceDiagnosis = `TOO EASY: ${winRatePct}% win rate with ${avgRemainingHpPct}% average HP remaining.`;
      } else {
        balanceStatus = 'balanced';
        balanceDiagnosis = `BALANCED: ${winRatePct}% win rate inside Act ${q.act} target (${targetMin}%–${targetMax}%).`;
      }

      if (balanceStatus === 'balanced') balancedQuestsCount++;
      else if (balanceStatus === 'critical_hard' || balanceStatus === 'slightly_hard') tooHardQuestsCount++;
      else if (balanceStatus === 'too_easy') tooEasyQuestsCount++;
      else noDataQuestsCount++;

      return {
        stage: q.stage,
        act: q.act,
        title: q.title,
        subtitle: q.subtitle,
        mapId: q.mapId,
        isBossStage: q.isBossStage,
        recommendedWeaponId: q.recommendedWeaponId,
        targetWinRateMinPct: targetMin,
        targetWinRateMaxPct: targetMax,
        attemptsStarted,
        settledAttempts,
        wins,
        losses,
        abandoned,
        uniquePlayers: agg?.players.size ?? 0,
        winRatePct,
        completionRatePct,
        abandonRatePct,
        objectiveRatePct,
        threeStarRatePct,
        avgStars,
        avgTurns,
        avgDurationSec,
        avgRemainingHpPct,
        avgShotsFired,
        accuracyPct,
        diedBeforeShootingCount,
        diedBeforeShootingPct,
        pitfallDeaths,
        pitfallDeathPct,
        balanceStatus,
        balanceDiagnosis,
      };
    });

    const severityRank: Record<QuestBalanceHealth, number> = {
      critical_hard: 0,
      slightly_hard: 1,
      too_easy: 2,
      balanced: 3,
      no_data: 4,
    };

    const flaggedQuests = quests
      .filter(
        (q) =>
          q.balanceStatus === 'critical_hard' ||
          q.balanceStatus === 'slightly_hard' ||
          q.balanceStatus === 'too_easy',
      )
      .sort(
        (a, b) =>
          severityRank[a.balanceStatus] - severityRank[b.balanceStatus] ||
          (a.winRatePct ?? 0) - (b.winRatePct ?? 0),
      );

    const recentAttempts: AdminRecentQuestAttemptItem[] = rows.slice(0, 40).map((r) => ({
      attemptId: String(r.attempt_id),
      displayName: r.display_name ? String(r.display_name) : null,
      stage: Number(r.stage) || 1,
      act: Number(r.act) || 1,
      stageTitle: String(r.stage_title || ''),
      mapId: String(r.map_id || ''),
      weaponId: String(r.weapon_id || ''),
      status: String(r.status || 'started') as QuestAttemptStatus,
      starsEarned: Number(r.stars_earned) || 0,
      objectiveCompleted: Boolean(Number(r.objective_completed)),
      turns: Number(r.turns) || 0,
      shotsFired: Number(r.shots_fired) || 0,
      shotsHit: Number(r.shots_hit) || 0,
      damageDealt: Number(r.damage_dealt) || 0,
      remainingHpPct: Number(r.remaining_hp_pct) || 0,
      diedBeforeShooting: Boolean(Number(r.died_before_shooting)),
      koReason: String(r.ko_reason || 'none'),
      durationSec: Number(r.duration_sec) || 0,
      updatedAt: Number(r.updated_at) || now,
    }));

    const settledTotal = totalWins + totalLosses;
    return {
      generatedAt: new Date(now).toISOString(),
      windowDays: safeDays,
      overview: {
        totalAttempts,
        settledAttempts: settledTotal,
        wins: totalWins,
        losses: totalLosses,
        abandoned: totalAbandoned,
        uniquePlayers: allPlayers.size,
        overallWinRatePct: pct(totalWins, settledTotal),
        overallCompletionRatePct: pct(totalWins, totalAttempts),
        overallAbandonRatePct: pct(totalAbandoned, totalAttempts),
        overallObjectiveRatePct: pct(totalObjectiveWins, settledTotal),
        diedBeforeShootingCount: totalDiedBeforeShot,
        diedBeforeShootingPct: pct(totalDiedBeforeShot, settledTotal),
        balancedQuestsCount,
        tooHardQuestsCount,
        tooEasyQuestsCount,
        noDataQuestsCount,
      },
      quests,
      flaggedQuests,
      recentAttempts,
    };
  }

  // ---------------------------------------------------------------------------
  // ADMIN PORTAL OPERATIONS: PLAYERS, MODERATION & RECENT ACTIVITY
  // ---------------------------------------------------------------------------

  listAdminPlayers(opts?: {
    query?: string;
    filter?: 'all' | 'registered' | 'guest' | 'verified' | 'suspended' | 'banned' | 'marketing';
    limit?: number;
  }): { total: number; players: AdminPlayerRow[] } {
    const query = (opts?.query ?? '').trim().toLowerCase();
    const filter = opts?.filter ?? 'all';
    const limit = Math.max(1, Math.min(200, Math.round(opts?.limit ?? 80)));
    const now = Date.now();

    const rows = this.db
      .prepare(
        `SELECT a.id, a.account_type, a.status, a.email_normalized, a.email_verified,
                a.age_tier, a.jurisdiction, a.country_code, a.created_at, a.last_seen_at,
                p.display_name, p.discriminator, p.gold, p.gems, p.consent_json,
                COALESCE(c.mmr, 1000) AS mmr,
                COALESCE(c.matches_played, 0) AS matches_played,
                COALESCE(c.wins, 0) AS wins,
                (SELECT COUNT(*) FROM f2_sessions s
                  WHERE s.account_id = a.id AND s.revoked_at IS NULL AND s.expires_at > ?) AS active_sessions
         FROM f2_accounts a
         JOIN f2_profiles p ON p.account_id = a.id
         LEFT JOIN f2_career_stats c ON c.account_id = a.id
         ORDER BY a.last_seen_at DESC`,
      )
      .all(now) as Array<Record<string, unknown>>;

    const mapped: AdminPlayerRow[] = [];
    for (const r of rows) {
      const accountType = r.account_type as AccountType;
      const status = r.status as AccountStatus;
      const email = (r.email_normalized as string | null) ?? null;
      const emailVerified = Boolean(r.email_verified);
      const ageTier = (r.age_tier as AgeTier) ?? 'unknown';
      const displayName = String(r.display_name ?? 'Commander');
      const accountId = String(r.id);

      let marketingOptIn = false;
      let analyticsOptIn = false;
      try {
        const c = JSON.parse(String(r.consent_json || '{}')) as Partial<ConsentPreferences>;
        marketingOptIn = ageTier !== 'child_under_13' && c.marketingEmails === true;
        analyticsOptIn = ageTier !== 'child_under_13' && c.analytics === true;
      } catch {
        // ignore
      }

      if (filter === 'registered' && accountType !== 'registered') continue;
      if (filter === 'guest' && accountType !== 'guest') continue;
      if (filter === 'verified' && !emailVerified) continue;
      if (filter === 'suspended' && status !== 'suspended') continue;
      if (filter === 'banned' && status !== 'banned') continue;
      if (filter === 'marketing' && (!marketingOptIn || !emailVerified || !email)) continue;

      if (query) {
        const hay = `${accountId} ${displayName} ${email ?? ''}`.toLowerCase();
        if (!hay.includes(query)) continue;
      }

      mapped.push({
        accountId,
        displayName,
        discriminator: String(r.discriminator ?? '0000'),
        email,
        emailVerified,
        accountType,
        status,
        isAdmin: accountType === 'registered' && status === 'active' && emailVerified && isAdminEmail(email),
        ageTier,
        jurisdiction: (r.jurisdiction as LegalJurisdiction) ?? 'GLOBAL',
        countryCode: String(r.country_code || 'ZZ'),
        gold: Number(r.gold ?? 0),
        gems: Number(r.gems ?? 0),
        mmr: Number(r.mmr ?? 1000),
        matchesPlayed: Number(r.matches_played ?? 0),
        wins: Number(r.wins ?? 0),
        activeSessions: Number(r.active_sessions ?? 0),
        marketingOptIn,
        analyticsOptIn,
        createdAt: Number(r.created_at ?? 0),
        lastSeenAt: Number(r.last_seen_at ?? 0),
      });
    }

    return {
      total: mapped.length,
      players: mapped.slice(0, limit),
    };
  }

  setAdminAccountStatus(
    accountId: string,
    status: 'active' | 'suspended' | 'banned',
  ): { ok: true; account: AccountProfile } | { ok: false; error: string } {
    const existing = this.getAccountProfile(accountId);
    if (!existing) return { ok: false, error: 'Account not found.' };
    this.db
      .prepare(`UPDATE f2_accounts SET status = ?, last_seen_at = ? WHERE id = ?`)
      .run(status, Date.now(), accountId);
    if (status === 'suspended' || status === 'banned') {
      this.revokeAllSessions(accountId);
    }
    return { ok: true, account: this.getAccountProfile(accountId)! };
  }

  adminMarkEmailVerified(
    accountId: string,
  ): { ok: true; account: AccountProfile } | { ok: false; error: string } {
    const existing = this.getAccountProfile(accountId);
    if (!existing) return { ok: false, error: 'Account not found.' };
    if (existing.accountType !== 'registered' || !existing.email) {
      return { ok: false, error: 'Only registered accounts with an email address can be verified.' };
    }
    this.db
      .prepare(`UPDATE f2_accounts SET email_verified = 1, last_seen_at = ? WHERE id = ?`)
      .run(Date.now(), accountId);
    return { ok: true, account: this.getAccountProfile(accountId)! };
  }

  getAdminModerationQueue(limit = 50): AdminModerationQueue {
    const safeLimit = Math.max(1, Math.min(200, Math.round(limit)));
    const acRows = this.db
      .prepare(
        `SELECT r.id, r.account_id, r.match_id, r.risk_score, r.flags_json,
                r.status, r.appeal_status, r.appeal_text, r.created_at, r.reviewed_at,
                a.email_normalized, a.status AS account_status, p.display_name
         FROM f2_anticheat_reports r
         JOIN f2_accounts a ON a.id = r.account_id
         JOIN f2_profiles p ON p.account_id = r.account_id
         ORDER BY
           CASE WHEN r.appeal_status = 'submitted' THEN 0
                WHEN r.status IN ('flagged', 'under_review') THEN 1
                ELSE 2 END,
           r.created_at DESC
         LIMIT ?`,
      )
      .all(safeLimit) as Array<Record<string, unknown>>;

    const antiCheatReports: AdminAntiCheatItem[] = acRows.map((r) => ({
      reportId: String(r.id),
      accountId: String(r.account_id),
      displayName: String(r.display_name ?? 'Commander'),
      email: (r.email_normalized as string | null) ?? null,
      accountStatus: r.account_status as AccountStatus,
      matchId: String(r.match_id),
      riskScore: Number(r.risk_score),
      flags: JSON.parse(String(r.flags_json || '[]')),
      status: r.status as AdminAntiCheatItem['status'],
      appealStatus: r.appeal_status as AdminAntiCheatItem['appealStatus'],
      appealText: (r.appeal_text as string | null) ?? null,
      createdAt: Number(r.created_at),
      reviewedAt: (r.reviewed_at as number | null) ?? null,
    }));

    const abuseRows = this.db
      .prepare(
        `SELECT ab.id, ab.reporter_id, ab.target_id, ab.reason, ab.excerpt, ab.created_at,
                rp.display_name AS reporter_name, tp.display_name AS target_name
         FROM f2_abuse_reports ab
         LEFT JOIN f2_profiles rp ON rp.account_id = ab.reporter_id
         LEFT JOIN f2_profiles tp ON tp.account_id = ab.target_id
         ORDER BY ab.created_at DESC
         LIMIT ?`,
      )
      .all(safeLimit) as Array<Record<string, unknown>>;

    const abuseReports: AdminAbuseReportItem[] = abuseRows.map((r) => ({
      id: String(r.id),
      reporterId: (r.reporter_id as string | null) ?? null,
      reporterName: (r.reporter_name as string | null) ?? null,
      targetId: String(r.target_id),
      targetName: (r.target_name as string | null) ?? null,
      reason: String(r.reason),
      excerpt: String(r.excerpt),
      createdAt: Number(r.created_at),
    }));

    const pendingAppealsRow = this.db
      .prepare(`SELECT COUNT(*) AS n FROM f2_anticheat_reports WHERE appeal_status = 'submitted'`)
      .get() as { n: number };
    const flaggedRow = this.db
      .prepare(`SELECT COUNT(*) AS n FROM f2_anticheat_reports WHERE status IN ('flagged', 'under_review')`)
      .get() as { n: number };

    return {
      antiCheatReports,
      abuseReports,
      pendingAppealsCount: Number(pendingAppealsRow?.n ?? 0),
      flaggedCount: Number(flaggedRow?.n ?? 0),
    };
  }

  resolveAdminAntiCheatReport(
    reportId: string,
    decision: 'clear' | 'sanction',
    suspendAccount = false,
  ): { ok: true } | { ok: false; error: string } {
    const row = this.db
      .prepare(`SELECT id, account_id, appeal_status FROM f2_anticheat_reports WHERE id = ?`)
      .get(reportId) as { id: string; account_id: string; appeal_status: string } | undefined;
    if (!row) return { ok: false, error: 'Anti-cheat report not found.' };

    const now = Date.now();
    const nextStatus = decision === 'clear' ? 'cleared' : 'sanctioned';
    const nextAppealStatus =
      row.appeal_status === 'submitted'
        ? decision === 'clear'
          ? 'approved'
          : 'denied'
        : row.appeal_status;

    this.db
      .prepare(
        `UPDATE f2_anticheat_reports
         SET status = ?, appeal_status = ?, reviewed_at = ?
         WHERE id = ?`,
      )
      .run(nextStatus, nextAppealStatus, now, reportId);

    if (decision === 'sanction' && suspendAccount) {
      this.setAdminAccountStatus(row.account_id, 'suspended');
    } else if (decision === 'clear') {
      const acc = this.getAccountProfile(row.account_id);
      if (acc && acc.status === 'suspended') {
        this.setAdminAccountStatus(row.account_id, 'active');
      }
    }

    return { ok: true };
  }

  getRecentMatchesForAdmin(limit = 15): AdminRecentMatchItem[] {
    const safeLimit = Math.max(1, Math.min(50, Math.round(limit)));
    const rows = this.db
      .prepare(
        `SELECT m.id, m.mode, m.map_id, m.won, m.turns, m.damage_dealt, m.duration_sec, m.created_at,
                p.display_name
         FROM f2_matches m
         LEFT JOIN f2_profiles p ON p.account_id = m.account_id
         ORDER BY m.created_at DESC
         LIMIT ?`,
      )
      .all(safeLimit) as Array<Record<string, unknown>>;

    return rows.map((r) => ({
      id: String(r.id),
      displayName: (r.display_name as string | null) ?? null,
      mode: String(r.mode),
      mapId: String(r.map_id),
      won: Boolean(r.won),
      turns: Number(r.turns ?? 0),
      damageDealt: Number(r.damage_dealt ?? 0),
      durationSec: Number(r.duration_sec ?? 0),
      createdAt: Number(r.created_at ?? 0),
    }));
  }

  // ---------------------------------------------------------------------------
  // SERVER-AUTHORITATIVE ECONOMY & LEDGER
  // ---------------------------------------------------------------------------

  creditOrDebitCurrency(input: {
    accountId: string;
    currency: CurrencyType;
    amount: number;
    idempotencyKey: string;
    reason: string;
    itemId?: string | null;
    overrideBalance?: number;
  }): { ok: boolean; duplicate: boolean; balance: number; error?: string } {
    const existing = this.db
      .prepare(`SELECT balance_after FROM f2_ledger WHERE idempotency_key = ?`)
      .get(input.idempotencyKey) as { balance_after: number } | undefined;

    if (existing) {
      return { ok: true, duplicate: true, balance: existing.balance_after };
    }

    const col = input.currency === 'gems' ? 'gems' : 'gold';
    const row = this.db
      .prepare(`SELECT gold, gems FROM f2_profiles WHERE account_id = ?`)
      .get(input.accountId) as { gold: number; gems: number } | undefined;

    if (!row) return { ok: false, duplicate: false, balance: 0, error: 'Profile not found.' };

    const currentBal = input.currency === 'gems' ? row.gems : row.gold;
    const nextBal =
      input.overrideBalance !== undefined ? input.overrideBalance : currentBal + Math.trunc(input.amount);

    if (nextBal < 0) {
      return { ok: false, duplicate: false, balance: currentBal, error: `Insufficient ${input.currency}.` };
    }

    const now = Date.now();
    this.db
      .prepare(`UPDATE f2_profiles SET ${col} = ?, updated_at = ? WHERE account_id = ?`)
      .run(nextBal, now, input.accountId);

    this.db
      .prepare(
        `INSERT INTO f2_ledger (id, account_id, idempotency_key, currency, amount, balance_after, reason, item_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        `tx_${crypto.randomBytes(10).toString('hex')}`,
        input.accountId,
        input.idempotencyKey,
        input.currency,
        Math.trunc(input.amount),
        nextBal,
        input.reason.slice(0, 140),
        input.itemId ?? null,
        now,
      );

    return { ok: true, duplicate: false, balance: nextBal };
  }

  grantOwnedCosmetic(accountId: string, itemId: string): string[] {
    const profile = this.getAccountProfile(accountId);
    if (!profile) return [];
    const set = new Set(profile.ownedCosmeticIds);
    set.add(itemId);
    const updated = Array.from(set);
    this.db
      .prepare(`UPDATE f2_profiles SET owned_cosmetics_json = ?, updated_at = ? WHERE account_id = ?`)
      .run(JSON.stringify(updated), Date.now(), accountId);
    return updated;
  }

  recordFinanceInvoice(input: {
    accountId: string;
    provider: string;
    externalOrderId: string;
    bundleId: string;
    amountUsdCents: number;
    gemsGranted: number;
    billingCountry: string;
    euWithdrawalWaived: boolean;
  }): boolean {
    const exists = this.db
      .prepare(`SELECT id FROM f2_finance_archive WHERE external_order_id = ?`)
      .get(input.externalOrderId);
    if (exists) return false;

    this.db
      .prepare(
        `INSERT INTO f2_finance_archive (
          id, account_ref_hash, provider, external_order_id, bundle_id,
          amount_usd_cents, currency_code, gems_granted, billing_country, eu_withdrawal_waived, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'USD', ?, ?, ?, ?)`,
      )
      .run(
        `inv_${crypto.randomBytes(10).toString('hex')}`,
        sha256Hex(input.accountId),
        input.provider,
        input.externalOrderId,
        input.bundleId,
        input.amountUsdCents,
        input.gemsGranted,
        input.billingCountry.slice(0, 2).toUpperCase(),
        input.euWithdrawalWaived ? 1 : 0,
        Date.now(),
      );
    return true;
  }

  // ---------------------------------------------------------------------------
  // CAREER STATS, MATCH HISTORY & LEADERBOARD
  // ---------------------------------------------------------------------------

  recordMatchOutcome(input: RecordMatchStatsInput): CareerStats {
    const now = Date.now();
    const existingMatch = this.db
      .prepare(`SELECT id FROM f2_matches WHERE id = ?`)
      .get(input.matchId);
    if (existingMatch) {
      return this.getCareerStats(input.accountId);
    }

    this.db
      .prepare(
        `INSERT INTO f2_matches (
          id, account_id, mode, map_id, seed, winner_team, player_team, won, turns,
          damage_dealt, pitfall_kills, elemental_reactions, high_angle_hits,
          final_state_hash, duration_sec, commands_json, weapon_id, shots_fired, shots_hit,
          performance_json, recap_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        input.matchId,
        input.accountId,
        input.mode,
        input.mapId,
        input.seed,
        input.winnerTeam,
        input.playerTeam,
        input.won ? 1 : 0,
        Math.max(1, Math.min(200, Math.round(input.turns))),
        Math.max(0, Math.min(50000, Math.round(input.damageDealt))),
        Math.max(0, Math.min(20, Math.round(input.pitfallKills))),
        Math.max(0, Math.min(50, Math.round(input.elementalReactions))),
        Math.max(0, Math.min(50, Math.round(input.highAngleHits))),
        input.finalStateHash.slice(0, 64),
        Math.max(1, Math.min(7200, Math.round(input.durationSec))),
        input.commandsJson ?? '[]',
        input.weaponId ?? null,
        Math.max(0, Math.min(500, Math.round(input.shotsFired))),
        Math.max(0, Math.min(500, Math.round(input.shotsHit))),
        input.performanceJson ?? null,
        input.recapJson ?? null,
        now,
      );

    const row = this.db
      .prepare(`SELECT * FROM f2_career_stats WHERE account_id = ?`)
      .get(input.accountId) as Record<string, unknown> | undefined;

    if (!row) {
      this.db
        .prepare(`INSERT INTO f2_career_stats (account_id, updated_at) VALUES (?, ?)`)
        .run(input.accountId, now);
    }

    const cur = (row ?? {
      matches_played: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      mmr: 1000,
      peak_mmr: 1000,
      current_streak: 0,
      best_streak: 0,
      total_damage: 0,
      shots_fired: 0,
      shots_hit: 0,
      high_angle_hits: 0,
      pitfall_kills: 0,
      elemental_reactions: 0,
      boss_clears: 0,
      weapon_stats_json: '{}',
    }) as Record<string, unknown>;

    const matchesPlayed = Number(cur.matches_played) + 1;
    const wins = Number(cur.wins) + (input.won ? 1 : 0);
    const draws = Number(cur.draws) + (input.draw ? 1 : 0);
    const losses = Number(cur.losses) + (!input.won && !input.draw ? 1 : 0);
    const currentStreak = input.won ? Number(cur.current_streak) + 1 : 0;
    const bestStreak = Math.max(Number(cur.best_streak), currentStreak);
    const mmr = Math.max(400, Math.min(3500, Number(cur.mmr) + Math.round(input.mmrDelta ?? 0)));
    const peakMmr = Math.max(Number(cur.peak_mmr), mmr);

    const weaponMap = JSON.parse(String(cur.weapon_stats_json || '{}')) as Record<
      string,
      WeaponMasteryStat
    >;
    const wKey = input.weaponId;
    const prevW = weaponMap[wKey] ?? {
      weaponId: wKey,
      matches: 0,
      shotsFired: 0,
      shotsHit: 0,
      damageDealt: 0,
      pitfallKills: 0,
    };
    weaponMap[wKey] = {
      weaponId: wKey,
      matches: prevW.matches + 1,
      shotsFired: prevW.shotsFired + Math.max(0, Math.round(input.shotsFired)),
      shotsHit: prevW.shotsHit + Math.max(0, Math.round(input.shotsHit)),
      damageDealt: prevW.damageDealt + Math.max(0, Math.round(input.damageDealt)),
      pitfallKills: prevW.pitfallKills + Math.max(0, Math.round(input.pitfallKills)),
    };

    this.db
      .prepare(
        `UPDATE f2_career_stats
         SET matches_played = ?, wins = ?, losses = ?, draws = ?,
             mmr = ?, peak_mmr = ?, current_streak = ?, best_streak = ?,
             total_damage = total_damage + ?, shots_fired = shots_fired + ?,
             shots_hit = shots_hit + ?, high_angle_hits = high_angle_hits + ?,
             pitfall_kills = pitfall_kills + ?, elemental_reactions = elemental_reactions + ?,
             boss_clears = boss_clears + ?, weapon_stats_json = ?, updated_at = ?
         WHERE account_id = ?`,
      )
      .run(
        matchesPlayed,
        wins,
        losses,
        draws,
        mmr,
        peakMmr,
        currentStreak,
        bestStreak,
        Math.max(0, Math.round(input.damageDealt)),
        Math.max(0, Math.round(input.shotsFired)),
        Math.max(0, Math.round(input.shotsHit)),
        Math.max(0, Math.round(input.highAngleHits)),
        Math.max(0, Math.round(input.pitfallKills)),
        Math.max(0, Math.round(input.elementalReactions)),
        input.bossDefeated ? 1 : 0,
        JSON.stringify(weaponMap),
        now,
        input.accountId,
      );

    return this.getCareerStats(input.accountId);
  }

  getCareerStats(accountId: string): CareerStats {
    const row = this.db
      .prepare(`SELECT * FROM f2_career_stats WHERE account_id = ?`)
      .get(accountId) as Record<string, unknown> | undefined;

    const matchesPlayed = Number(row?.matches_played ?? 0);
    const wins = Number(row?.wins ?? 0);
    const losses = Number(row?.losses ?? 0);
    const draws = Number(row?.draws ?? 0);
    const mmr = Number(row?.mmr ?? 1000);
    const peakMmr = Number(row?.peak_mmr ?? 1000);
    const totalDamage = Number(row?.total_damage ?? 0);
    const shotsFired = Number(row?.shots_fired ?? 0);
    const shotsHit = Number(row?.shots_hit ?? 0);
    const weaponMap = JSON.parse(String(row?.weapon_stats_json ?? '{}')) as Record<
      string,
      WeaponMasteryStat
    >;

    return {
      matchesPlayed,
      wins,
      losses,
      draws,
      winRatePct: matchesPlayed > 0 ? Math.round((wins / matchesPlayed) * 1000) / 10 : 0,
      mmr,
      peakMmr,
      rankTier: computeRankTier(mmr),
      currentStreak: Number(row?.current_streak ?? 0),
      bestStreak: Number(row?.best_streak ?? 0),
      totalDamage,
      avgDamagePerMatch: matchesPlayed > 0 ? Math.round(totalDamage / matchesPlayed) : 0,
      shotsFired,
      shotsHit,
      accuracyPct: shotsFired > 0 ? Math.round((shotsHit / shotsFired) * 1000) / 10 : 0,
      highAngleHits: Number(row?.high_angle_hits ?? 0),
      pitfallKills: Number(row?.pitfall_kills ?? 0),
      elementalReactions: Number(row?.elemental_reactions ?? 0),
      bossClears: Number(row?.boss_clears ?? 0),
      weaponMastery: Object.values(weaponMap).sort((a, b) => b.matches - a.matches),
    };
  }

  attachMatchTelemetry(
    accountId: string,
    opts: {
      matchId?: string;
      seed?: number;
      performanceJson?: string | null;
      recapJson?: string | null;
      durationSec?: number;
    },
  ): { ok: boolean; matchId?: string } {
    let targetId: string | null = null;
    if (opts.matchId) {
      const row = this.db
        .prepare(`SELECT id FROM f2_matches WHERE id = ? AND account_id = ?`)
        .get(opts.matchId, accountId) as { id: string } | undefined;
      if (row) targetId = row.id;
    }
    if (!targetId && opts.seed !== undefined) {
      const row = this.db
        .prepare(
          `SELECT id FROM f2_matches
           WHERE account_id = ? AND seed = ?
           ORDER BY created_at DESC LIMIT 1`,
        )
        .get(accountId, opts.seed) as { id: string } | undefined;
      if (row) targetId = row.id;
    }
    if (!targetId) return { ok: false };

    const safeDur =
      opts.durationSec !== undefined && Number.isFinite(opts.durationSec)
        ? Math.max(1, Math.min(7200, Math.round(opts.durationSec)))
        : null;

    this.db
      .prepare(
        `UPDATE f2_matches
         SET performance_json = COALESCE(?, performance_json),
             recap_json = COALESCE(?, recap_json),
             duration_sec = COALESCE(?, duration_sec)
         WHERE id = ? AND account_id = ?`,
      )
      .run(opts.performanceJson ?? null, opts.recapJson ?? null, safeDur, targetId, accountId);

    return { ok: true, matchId: targetId };
  }

  getMatchHistory(accountId: string, limit = 50): MatchHistoryRecord[] {
    const rows = this.db
      .prepare(
        `SELECT id, mode, map_id, seed, winner_team, player_team, won, turns,
                damage_dealt, shots_fired, shots_hit, pitfall_kills, elemental_reactions,
                high_angle_hits, weapon_id, final_state_hash, duration_sec,
                performance_json, recap_json, created_at
         FROM f2_matches
         WHERE account_id = ?
         ORDER BY created_at DESC LIMIT ?`,
      )
      .all(accountId, Math.max(1, Math.min(50, limit))) as Array<Record<string, unknown>>;

    return rows.map((r) => {
      let perf: MatchPerformanceSummary | null = null;
      if (typeof r.performance_json === 'string' && r.performance_json) {
        try {
          perf = JSON.parse(r.performance_json) as MatchPerformanceSummary;
        } catch {
          perf = null;
        }
      }
      return {
        matchId: String(r.id),
        mode: r.mode as MatchMode,
        mapId: r.map_id as MapId,
        seed: Number(r.seed),
        winnerTeam: String(r.winner_team),
        playerTeam: String(r.player_team),
        won: Boolean(r.won),
        turns: Number(r.turns),
        damageDealt: Number(r.damage_dealt),
        shotsFired: Number(r.shots_fired ?? 0),
        shotsHit: Number(r.shots_hit ?? 0),
        pitfallKills: Number(r.pitfall_kills),
        elementalReactions: Number(r.elemental_reactions),
        highAngleHits: Number(r.high_angle_hits),
        weaponId: (r.weapon_id as WeaponId | null) ?? null,
        finalStateHash: String(r.final_state_hash),
        durationSec: Number(r.duration_sec),
        createdAt: Number(r.created_at),
        avgFps: perf ? perf.avgFps : null,
        p95FrameMs: perf ? perf.p95FrameMs : null,
        perfGrade: perf ? perf.grade : null,
        hasRecap: Boolean(r.recap_json),
      };
    });
  }

  getBattleReview(
    matchId: string,
    opts?: { requesterAccountId?: string; includeEmail?: boolean },
  ): BattleReviewDetail | null {
    const row = this.db
      .prepare(
        `SELECT m.id, m.account_id, m.mode, m.map_id, m.seed, m.winner_team, m.player_team,
                m.won, m.turns, m.damage_dealt, m.shots_fired, m.shots_hit,
                m.pitfall_kills, m.elemental_reactions, m.high_angle_hits, m.weapon_id,
                m.final_state_hash, m.duration_sec, m.commands_json,
                m.performance_json, m.recap_json, m.created_at,
                p.display_name, a.email_normalized
         FROM f2_matches m
         LEFT JOIN f2_profiles p ON p.account_id = m.account_id
         LEFT JOIN f2_accounts a ON a.id = m.account_id
         WHERE m.id = ?`,
      )
      .get(matchId) as Record<string, unknown> | undefined;

    if (!row) return null;
    const ownerId = (row.account_id as string | null) ?? null;
    if (opts?.requesterAccountId && ownerId !== opts.requesterAccountId) {
      return null;
    }

    let performance: MatchPerformanceSummary | null = null;
    if (typeof row.performance_json === 'string' && row.performance_json) {
      try {
        performance = JSON.parse(row.performance_json) as MatchPerformanceSummary;
      } catch {
        performance = null;
      }
    }

    let recap: MatchRecapPayload | null = null;
    if (typeof row.recap_json === 'string' && row.recap_json) {
      try {
        recap = JSON.parse(row.recap_json) as MatchRecapPayload;
      } catch {
        recap = null;
      }
    }

    let commandsCount = 0;
    if (typeof row.commands_json === 'string' && row.commands_json) {
      try {
        const parsed = JSON.parse(row.commands_json);
        if (Array.isArray(parsed)) commandsCount = parsed.length;
      } catch {
        commandsCount = 0;
      }
    }

    return {
      matchId: String(row.id),
      accountId: ownerId,
      displayName: (row.display_name as string | null) ?? null,
      ...(opts?.includeEmail ? { email: (row.email_normalized as string | null) ?? null } : {}),
      mode: row.mode as MatchMode,
      mapId: row.map_id as MapId,
      seed: Number(row.seed),
      winnerTeam: String(row.winner_team),
      playerTeam: String(row.player_team),
      won: Boolean(row.won),
      turns: Number(row.turns),
      damageDealt: Number(row.damage_dealt),
      shotsFired: Number(row.shots_fired ?? 0),
      shotsHit: Number(row.shots_hit ?? 0),
      pitfallKills: Number(row.pitfall_kills),
      elementalReactions: Number(row.elemental_reactions),
      highAngleHits: Number(row.high_angle_hits),
      weaponId: (row.weapon_id as WeaponId | null) ?? null,
      finalStateHash: String(row.final_state_hash),
      durationSec: Number(row.duration_sec),
      createdAt: Number(row.created_at),
      commandsCount,
      performance,
      recap,
    };
  }

  listAdminBattles(opts?: {
    query?: string;
    mode?: string;
    mapId?: string;
    perf?: 'all' | 'tracked' | 'low_fps';
    limit?: number;
  }): AdminBattlesResponse {
    const query = (opts?.query ?? '').trim().toLowerCase();
    const modeFilter = (opts?.mode ?? 'all').trim();
    const mapFilter = (opts?.mapId ?? 'all').trim();
    const perfFilter = opts?.perf ?? 'all';
    const limit = Math.max(1, Math.min(200, Math.round(opts?.limit ?? 80)));

    const rows = this.db
      .prepare(
        `SELECT m.id, m.account_id, m.mode, m.map_id, m.winner_team, m.player_team,
                m.won, m.turns, m.damage_dealt, m.shots_fired, m.shots_hit,
                m.pitfall_kills, m.duration_sec, m.performance_json, m.recap_json, m.created_at,
                p.display_name, a.email_normalized
         FROM f2_matches m
         LEFT JOIN f2_profiles p ON p.account_id = m.account_id
         LEFT JOIN f2_accounts a ON a.id = m.account_id
         ORDER BY m.created_at DESC
         LIMIT 500`,
      )
      .all() as Array<Record<string, unknown>>;

    const gradeCounts: Record<PerformanceGrade, number> = { S: 0, A: 0, B: 0, C: 0, D: 0 };
    let trackedMatches = 0;
    let fpsSum = 0;
    let p95Sum = 0;
    let smoothMatches = 0;
    let totalDuration = 0;
    let totalTurns = 0;

    const deviceAgg = new Map<string, { matches: number; fpsSum: number; p95Sum: number }>();
    const mapAgg = new Map<string, { matches: number; durSum: number; fpsSum: number; fpsCount: number }>();
    const filtered: AdminBattleListItem[] = [];

    for (const r of rows) {
      const mode = r.mode as MatchMode;
      const mapId = r.map_id as MapId;
      const durationSec = Number(r.duration_sec ?? 0);
      const turns = Number(r.turns ?? 1);
      totalDuration += durationSec;
      totalTurns += turns;

      let perf: MatchPerformanceSummary | null = null;
      if (typeof r.performance_json === 'string' && r.performance_json) {
        try {
          perf = JSON.parse(r.performance_json) as MatchPerformanceSummary;
        } catch {
          perf = null;
        }
      }

      const mEntry = mapAgg.get(mapId) ?? { matches: 0, durSum: 0, fpsSum: 0, fpsCount: 0 };
      mEntry.matches++;
      mEntry.durSum += durationSec;

      if (perf && Number.isFinite(perf.avgFps)) {
        trackedMatches++;
        fpsSum += perf.avgFps;
        p95Sum += perf.p95FrameMs;
        if (perf.avgFps >= 50) smoothMatches++;
        if (perf.grade in gradeCounts) gradeCounts[perf.grade]++;

        const dKey = perf.deviceClass || 'desktop';
        const dEntry = deviceAgg.get(dKey) ?? { matches: 0, fpsSum: 0, p95Sum: 0 };
        dEntry.matches++;
        dEntry.fpsSum += perf.avgFps;
        dEntry.p95Sum += perf.p95FrameMs;
        deviceAgg.set(dKey, dEntry);

        mEntry.fpsSum += perf.avgFps;
        mEntry.fpsCount++;
      }
      mapAgg.set(mapId, mEntry);

      if (modeFilter !== 'all' && mode !== modeFilter) continue;
      if (mapFilter !== 'all' && mapId !== mapFilter) continue;
      if (perfFilter === 'tracked' && !perf) continue;
      if (perfFilter === 'low_fps' && (!perf || perf.avgFps >= 45)) continue;

      const displayName = (r.display_name as string | null) ?? null;
      const email = (r.email_normalized as string | null) ?? null;
      const matchId = String(r.id);

      if (query) {
        const hay = `${matchId} ${displayName ?? ''} ${email ?? ''} ${mode} ${mapId}`.toLowerCase();
        if (!hay.includes(query)) continue;
      }

      filtered.push({
        matchId,
        accountId: (r.account_id as string | null) ?? null,
        displayName,
        email,
        mode,
        mapId,
        winnerTeam: String(r.winner_team),
        playerTeam: String(r.player_team),
        won: Boolean(r.won),
        turns,
        damageDealt: Number(r.damage_dealt ?? 0),
        shotsFired: Number(r.shots_fired ?? 0),
        shotsHit: Number(r.shots_hit ?? 0),
        pitfallKills: Number(r.pitfall_kills ?? 0),
        durationSec,
        createdAt: Number(r.created_at ?? 0),
        avgFps: perf ? perf.avgFps : null,
        p95FrameMs: perf ? perf.p95FrameMs : null,
        jankFrames: perf ? perf.jankFrames : null,
        deviceClass: perf ? perf.deviceClass : null,
        perfGrade: perf ? perf.grade : null,
        hasRecap: Boolean(r.recap_json),
      });
    }

    return {
      total: filtered.length,
      performanceOverview: {
        trackedMatches,
        avgFps: trackedMatches > 0 ? Math.round((fpsSum / trackedMatches) * 10) / 10 : null,
        avgP95FrameMs: trackedMatches > 0 ? Math.round((p95Sum / trackedMatches) * 10) / 10 : null,
        smoothMatchesPct:
          trackedMatches > 0 ? Math.round((smoothMatches / trackedMatches) * 1000) / 10 : null,
        avgDurationSec: rows.length > 0 ? Math.round(totalDuration / rows.length) : 0,
        avgTurns: rows.length > 0 ? Math.round((totalTurns / rows.length) * 10) / 10 : 0,
        gradeCounts,
        byDevice: Array.from(deviceAgg.entries())
          .map(([deviceClass, v]) => ({
            deviceClass,
            matches: v.matches,
            avgFps: Math.round((v.fpsSum / v.matches) * 10) / 10,
            avgP95FrameMs: Math.round((v.p95Sum / v.matches) * 10) / 10,
          }))
          .sort((a, b) => b.matches - a.matches),
        byMap: Array.from(mapAgg.entries())
          .map(([mapId, v]) => ({
            mapId,
            matches: v.matches,
            avgDurationSec: Math.round(v.durSum / v.matches),
            avgFps: v.fpsCount > 0 ? Math.round((v.fpsSum / v.fpsCount) * 10) / 10 : null,
          }))
          .sort((a, b) => b.matches - a.matches),
      },
      battles: filtered.slice(0, limit),
    };
  }

  getLeaderboard(limit = 25): LeaderboardEntry[] {
    const rows = this.db
      .prepare(
        `SELECT a.id, p.display_name, p.discriminator, p.loadout_json,
                s.mmr, s.wins, s.matches_played
         FROM f2_career_stats s
         JOIN f2_accounts a ON a.id = s.account_id
         JOIN f2_profiles p ON p.account_id = a.id
         WHERE a.status = 'active'
           AND a.age_tier != 'child_under_13'
           AND p.leaderboard_opt_out = 0
           AND s.matches_played > 0
         ORDER BY s.mmr DESC, s.wins DESC
         LIMIT ?`,
      )
      .all(Math.max(1, Math.min(100, limit))) as Array<Record<string, unknown>>;

    return rows.map((r, idx) => {
      const mp = Number(r.matches_played);
      const w = Number(r.wins);
      const loadout = JSON.parse(String(r.loadout_json || '{}')) as Partial<CosmeticLoadout>;
      return {
        rank: idx + 1,
        accountId: String(r.id),
        displayName: String(r.display_name),
        discriminator: String(r.discriminator),
        mmr: Number(r.mmr),
        rankTier: computeRankTier(Number(r.mmr)),
        wins: w,
        matchesPlayed: mp,
        winRatePct: mp > 0 ? Math.round((w / mp) * 1000) / 10 : 0,
        skinId: loadout.characterSkinId ?? 'skin_recruit',
      };
    });
  }

  // ---------------------------------------------------------------------------
  // ANTI-CHEAT REPORTS, BLOCKS & ABUSE REPORTS (GDPR ART. 22 APPEAL SUPPORT)
  // ---------------------------------------------------------------------------

  recordAntiCheatReport(input: {
    accountId: string;
    matchId: string;
    riskScore: number;
    flags: string[];
  }): AntiCheatReportSummary {
    const id = `ac_${crypto.randomBytes(10).toString('hex')}`;
    const now = Date.now();
    const status = input.riskScore >= 0.85 ? 'under_review' : 'flagged';
    this.db
      .prepare(
        `INSERT INTO f2_anticheat_reports (id, account_id, match_id, risk_score, flags_json, status, appeal_status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 'none', ?)`,
      )
      .run(id, input.accountId, input.matchId, input.riskScore, JSON.stringify(input.flags), status, now);

    return {
      reportId: id,
      matchId: input.matchId,
      riskScore: input.riskScore,
      flags: input.flags,
      status,
      appealStatus: 'none',
      appealText: null,
      createdAt: now,
      reviewedAt: null,
    };
  }

  submitAntiCheatAppeal(
    accountId: string,
    reportId: string,
    appealText: string,
  ): { ok: boolean; error?: string } {
    const clean = appealText.trim().slice(0, 600);
    if (clean.length < 10) {
      return { ok: false, error: 'Please explain your appeal in at least 10 characters.' };
    }
    const row = this.db
      .prepare(`SELECT id FROM f2_anticheat_reports WHERE id = ? AND account_id = ?`)
      .get(reportId, accountId);
    if (!row) return { ok: false, error: 'Anti-cheat report not found.' };

    this.db
      .prepare(
        `UPDATE f2_anticheat_reports SET appeal_status = 'submitted', appeal_text = ?, status = 'under_review' WHERE id = ?`,
      )
      .run(clean, reportId);
    return { ok: true };
  }

  getFairPlayStanding(accountId: string): FairPlayStanding {
    const acc = this.db
      .prepare(`SELECT status FROM f2_accounts WHERE id = ?`)
      .get(accountId) as { status: AccountStatus } | undefined;
    const status = acc?.status ?? 'active';

    const rows = this.db
      .prepare(
        `SELECT id, match_id, risk_score, flags_json, status, appeal_status, appeal_text, created_at, reviewed_at
         FROM f2_anticheat_reports
         WHERE account_id = ?
         ORDER BY created_at DESC LIMIT 20`,
      )
      .all(accountId) as Array<Record<string, unknown>>;

    const reports: AntiCheatReportSummary[] = rows.map((r) => ({
      reportId: String(r.id),
      matchId: String(r.match_id),
      riskScore: Number(r.risk_score),
      flags: JSON.parse(String(r.flags_json || '[]')),
      status: r.status as AntiCheatReportSummary['status'],
      appealStatus: r.appeal_status as AntiCheatReportSummary['appealStatus'],
      appealText: (r.appeal_text as string | null) ?? null,
      createdAt: Number(r.created_at),
      reviewedAt: (r.reviewed_at as number | null) ?? null,
    }));

    const rollingRiskScore =
      reports.length > 0
        ? Math.round(
            (reports.slice(0, 5).reduce((s, r) => s + r.riskScore, 0) / Math.min(5, reports.length)) *
              100,
          ) / 100
        : 0;

    const blocks = this.db
      .prepare(`SELECT blocked_id FROM f2_blocks WHERE blocker_id = ?`)
      .all(accountId) as Array<{ blocked_id: string }>;

    const standing: FairPlayStanding['standing'] =
      status === 'banned'
        ? 'banned'
        : status === 'suspended'
          ? 'restricted'
          : reports.some((r) => r.status === 'under_review' || r.status === 'sanctioned')
            ? 'under_review'
            : 'good';

    return {
      accountStatus: status,
      standing,
      rollingRiskScore,
      reports,
      canSubmitAppeal: reports.some((r) => r.appealStatus === 'none'),
      blockedAccountIds: blocks.map((b) => b.blocked_id),
    };
  }

  blockPlayer(blockerId: string, blockedId: string): void {
    if (blockerId === blockedId) return;
    this.db
      .prepare(`INSERT OR IGNORE INTO f2_blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, ?)`)
      .run(blockerId, blockedId.slice(0, 64), Date.now());
  }

  unblockPlayer(blockerId: string, blockedId: string): void {
    this.db
      .prepare(`DELETE FROM f2_blocks WHERE blocker_id = ? AND blocked_id = ?`)
      .run(blockerId, blockedId);
  }

  recordAbuseReport(reporterId: string, targetId: string, reason: string, excerpt: string): string {
    const id = `rep_${crypto.randomBytes(8).toString('hex')}`;
    this.db
      .prepare(
        `INSERT INTO f2_abuse_reports (id, reporter_id, target_id, reason, excerpt, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(id, reporterId, targetId.slice(0, 64), reason.slice(0, 64), excerpt.slice(0, 240), Date.now());
    return id;
  }

  // ---------------------------------------------------------------------------
  // DSAR EXPORT (GDPR Art. 15/20 & CCPA) + ERASURE (GDPR Art. 17 & CCPA)
  // ---------------------------------------------------------------------------

  buildDsarExport(accountId: string, currentSessionId?: string): DsarExportBundle | null {
    const account = this.getAccountProfile(accountId);
    if (!account) return null;

    const ledgerRows = this.db
      .prepare(
        `SELECT id, idempotency_key, currency, amount, balance_after, reason, item_id, created_at
         FROM f2_ledger WHERE account_id = ? ORDER BY created_at DESC LIMIT 500`,
      )
      .all(accountId) as Array<Record<string, unknown>>;

    const consentRows = this.db
      .prepare(
        `SELECT id, policy_type, policy_version, accepted, preferences_json, gpc_detected, jurisdiction, created_at
         FROM f2_consent_records WHERE account_id = ? ORDER BY created_at DESC LIMIT 200`,
      )
      .all(accountId) as Array<Record<string, unknown>>;

    const ledgerTransactions: ServerLedgerEntry[] = ledgerRows.map((r) => ({
      id: String(r.id),
      idempotencyKey: String(r.idempotency_key),
      currency: r.currency as CurrencyType,
      amount: Number(r.amount),
      balanceAfter: Number(r.balance_after),
      reason: String(r.reason),
      itemId: (r.item_id as string | null) ?? null,
      createdAt: Number(r.created_at),
    }));

    const consentReceipts: ConsentReceiptRecord[] = consentRows.map((r) => ({
      id: String(r.id),
      policyType: String(r.policy_type),
      policyVersion: String(r.policy_version),
      accepted: Boolean(r.accepted),
      preferences: JSON.parse(String(r.preferences_json || '{}')),
      gpcDetected: Boolean(r.gpc_detected),
      jurisdiction: r.jurisdiction as LegalJurisdiction,
      createdAt: Number(r.created_at),
    }));

    return {
      exportedAt: new Date().toISOString(),
      schemaVersion: '1.0',
      regulationNotice:
        'Exported pursuant to EU/UK GDPR Articles 15 & 20 and US State Privacy Laws (CCPA/CPRA). Raw passwords, session token hashes, and raw birth dates are never stored in recoverable form.',
      account,
      careerStats: this.getCareerStats(accountId),
      matchHistory: this.getMatchHistory(accountId, 50),
      ledgerTransactions,
      consentReceipts,
      activeSessions: this.listSessions(accountId, currentSessionId),
      fairPlay: this.getFairPlayStanding(accountId),
    };
  }

  deleteAccountPii(accountId: string, immediate = false): { ok: boolean; purgeAfter: number | null } {
    const acc = this.db
      .prepare(`SELECT id, analytics_id FROM f2_accounts WHERE id = ?`)
      .get(accountId) as { id: string; analytics_id: string } | undefined;
    if (!acc) return { ok: false, purgeAfter: null };

    const now = Date.now();
    this.revokeAllSessions(accountId);

    if (immediate) {
      // Hard wipe PII & optional telemetry while preserving anonymized match records & isolated finance archive!
      this.db.prepare(`DELETE FROM f2_telemetry_events WHERE analytics_id = ?`).run(acc.analytics_id);
      this.db.prepare(`UPDATE f2_matches SET account_id = NULL WHERE account_id = ?`).run(accountId);
      this.db.prepare(`UPDATE f2_quest_attempts SET account_id = NULL WHERE account_id = ?`).run(accountId);
      this.db.prepare(`DELETE FROM f2_accounts WHERE id = ?`).run(accountId);
      return { ok: true, purgeAfter: now };
    }

    // 14-day grace period before automated permanent purge
    const purgeAfter = now + 14 * 24 * 60 * 60 * 1000;
    this.db
      .prepare(
        `UPDATE f2_accounts
         SET status = 'pending_deletion', deletion_requested_at = ?, purge_after = ?
         WHERE id = ?`,
      )
      .run(now, purgeAfter, accountId);
    this.db
      .prepare(`UPDATE f2_profiles SET display_name = 'Deleted Commander', leaderboard_opt_out = 1 WHERE account_id = ?`)
      .run(accountId);

    return { ok: true, purgeAfter };
  }

  /** Automated GDPR Art. 5(1)(e) Storage Limitation & US retention TTL cleanup. */
  runRetentionPurge(): {
    purgedSessions: number;
    purgedTickets: number;
    purgedTelemetry: number;
    purgedDeletedAccounts: number;
  } {
    const now = Date.now();
    const sevenDaysAgo = now - 7 * 24 * 60 * 60 * 1000;
    const thirteenMonthsAgo = now - 395 * 24 * 60 * 60 * 1000;
    const sixMonthsAgo = now - 180 * 24 * 60 * 60 * 1000;

    const rSess = this.db
      .prepare(`DELETE FROM f2_sessions WHERE expires_at < ? OR (revoked_at IS NOT NULL AND revoked_at < ?)`)
      .run(sevenDaysAgo, sevenDaysAgo);

    const rTix = this.db
      .prepare(`DELETE FROM f2_ws_tickets WHERE expires_at < ?`)
      .run(now - 60_000);

    this.db
      .prepare(`DELETE FROM f2_email_tokens WHERE expires_at < ? OR (used_at IS NOT NULL AND used_at < ?)`)
      .run(sevenDaysAgo, sevenDaysAgo);

    const rTel = this.db
      .prepare(`DELETE FROM f2_telemetry_events WHERE created_at < ?`)
      .run(thirteenMonthsAgo);

    // Purge pending-deletion accounts past their 14-day grace window
    const dueAccounts = this.db
      .prepare(`SELECT id, analytics_id FROM f2_accounts WHERE purge_after IS NOT NULL AND purge_after <= ?`)
      .all(now) as Array<{ id: string; analytics_id: string }>;

    for (const a of dueAccounts) {
      this.db.prepare(`DELETE FROM f2_telemetry_events WHERE analytics_id = ?`).run(a.analytics_id);
      this.db.prepare(`UPDATE f2_matches SET account_id = NULL WHERE account_id = ?`).run(a.id);
      this.db.prepare(`UPDATE f2_quest_attempts SET account_id = NULL WHERE account_id = ?`).run(a.id);
      this.db.prepare(`DELETE FROM f2_accounts WHERE id = ?`).run(a.id);
    }

    // Purge inactive zero-purchase guest accounts older than 180 days
    const staleGuests = this.db
      .prepare(
        `SELECT a.id, a.analytics_id FROM f2_accounts a
         WHERE a.account_type = 'guest' AND a.last_seen_at < ?`,
      )
      .all(sixMonthsAgo) as Array<{ id: string; analytics_id: string }>;

    for (const g of staleGuests) {
      const hasFinance = this.db
        .prepare(`SELECT 1 FROM f2_finance_archive WHERE account_ref_hash = ? LIMIT 1`)
        .get(sha256Hex(g.id));
      if (!hasFinance) {
        this.db.prepare(`DELETE FROM f2_telemetry_events WHERE analytics_id = ?`).run(g.analytics_id);
        this.db.prepare(`UPDATE f2_matches SET account_id = NULL WHERE account_id = ?`).run(g.id);
        this.db.prepare(`UPDATE f2_quest_attempts SET account_id = NULL WHERE account_id = ?`).run(g.id);
        this.db.prepare(`DELETE FROM f2_accounts WHERE id = ?`).run(g.id);
      }
    }

    return {
      purgedSessions: Number(rSess.changes ?? 0),
      purgedTickets: Number(rTix.changes ?? 0),
      purgedTelemetry: Number(rTel.changes ?? 0),
      purgedDeletedAccounts: dueAccounts.length,
    };
  }
}
