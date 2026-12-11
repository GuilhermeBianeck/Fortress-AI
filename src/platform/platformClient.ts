// Frontend Platform Client & Reactive Compliance Store:
// - Cryptographic Guest / Registered Auth + Session Management + Single-Use WS Tickets
// - Automatic Global Privacy Control (navigator.globalPrivacyControl / Sec-GPC: 1) honoring
// - Neutral Age Gate + COPPA (<13) Kid-Safe Mode + EU/UK CMP Opt-In Gate
// - Consent-Gated Pipeline B Telemetry (mathematically guaranteed 0 calls when blocked!)
// - Career Stats, Match History, Global Leaderboard, Fair Play Appeals, DSAR Export & Delete

import {
  POLICY_VERSIONS,
  type AccountProfile,
  type AdminAnalyticsSummary,
  type AdminBattlesResponse,
  type AdminCampaignTemplateInfo,
  type AdminModerationQueue,
  type AdminPlayerRow,
  type AdminQuestBalanceReport,
  type AdminSystemStatus,
  type AuthSessionSummary,
  type BattleReviewDetail,
  type CareerStats,
  type ChatVisibilityMode,
  type ConsentPreferences,
  type DsarExportBundle,
  type FairPlayStanding,
  type LeaderboardEntry,
  type MatchHistoryRecord,
  type MatchPerformanceSummary,
  type MatchRecapPayload,
  type PolicyType,
  type PrivacyContext,
  type RecordQuestAttemptPayload,
  type TelemetryEventInput,
} from '@shared/platformTypes';
import type { MapId, MatchMode, WeaponId } from '@shared/types';
import { DEFAULT_WS_PORT } from '@shared/constants';

const SESSION_TOKEN_KEY = 'fortress_ai_session_token_v1';
const LOCAL_COMPLIANCE_KEY = 'fortress_ai_compliance_v1';

interface LocalComplianceCache {
  ageGateCompleted: boolean;
  ageTier: AccountProfile['ageTier'];
  consentRecorded: boolean;
  termsAcceptedVersion?: string | null;
  consent: ConsentPreferences;
}

export interface PlatformSnapshot {
  initialized: boolean;
  online: boolean;
  token: string | null;
  account: AccountProfile | null;
  sessions: AuthSessionSummary[];
  privacyContext: PrivacyContext;
  gpcDetected: boolean;
  ageGateCompleted: boolean;
  isChildSafeMode: boolean;
  consentRecorded: boolean;
  termsAccepted: boolean;
  needsPolicyReconsent: boolean;
  consent: ConsentPreferences;
}

export function resolveApiBaseUrl(): string {
  if (typeof window === 'undefined') return `http://localhost:${DEFAULT_WS_PORT}`;
  const params = new URLSearchParams(window.location.search);
  const override = params.get('api');
  if (override) return override.replace(/\/$/, '');

  const envUrl = import.meta.env?.VITE_SERVER_URL as string | undefined;
  if (envUrl && envUrl.trim().length > 0) {
    return envUrl
      .trim()
      .replace(/^wss:\/\//i, 'https://')
      .replace(/^ws:\/\//i, 'http://')
      .replace(/\/$/, '');
  }

  // Native Capacitor iOS (capacitor://localhost) & Android (https://localhost without dev port)
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  const isNative =
    Boolean(cap?.isNativePlatform?.()) ||
    window.location.protocol === 'capacitor:' ||
    window.location.protocol === 'ionic:';
  if (isNative) {
    return 'https://api.fortressbattle.com';
  }

  const host = window.location.hostname || 'localhost';
  if (host === 'www.fortressbattle.com' || host === 'fortressbattle.com') {
    return 'https://api.fortressbattle.com';
  }
  const proto = window.location.protocol === 'https:' ? 'https:' : 'http:';
  return `${proto}//${host}:${DEFAULT_WS_PORT}`;
}

export function detectBrowserGpc(): boolean {
  if (typeof navigator === 'undefined') return false;
  return Boolean(
    (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true,
  );
}

function readLocalCompliance(gpc: boolean): LocalComplianceCache {
  const fallback: LocalComplianceCache = {
    ageGateCompleted: false,
    ageTier: 'unknown',
    consentRecorded: false,
    consent: {
      essential: true,
      analytics: false,
      crashDiagnostics: false,
      marketingEmails: false,
      doNotSellOrShare: true,
    },
  };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(LOCAL_COMPLIANCE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<LocalComplianceCache>;
    const isChild = parsed.ageTier === 'child_under_13';
    return {
      ageGateCompleted: Boolean(parsed.ageGateCompleted),
      ageTier: parsed.ageTier ?? 'unknown',
      consentRecorded: Boolean(parsed.consentRecorded),
      termsAcceptedVersion:
        typeof parsed.termsAcceptedVersion === 'string' ? parsed.termsAcceptedVersion : null,
      consent: {
        essential: true,
        analytics: isChild || gpc ? false : Boolean(parsed.consent?.analytics),
        crashDiagnostics: isChild ? false : Boolean(parsed.consent?.crashDiagnostics),
        marketingEmails: isChild ? false : Boolean(parsed.consent?.marketingEmails),
        doNotSellOrShare: isChild || gpc ? true : Boolean(parsed.consent?.doNotSellOrShare ?? true),
      },
    };
  } catch {
    return fallback;
  }
}

function writeLocalCompliance(cache: LocalComplianceCache): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_COMPLIANCE_KEY, JSON.stringify(cache));
  } catch {
    // Ignore storage quota errors
  }
}

class PlatformClientStore {
  private listeners = new Set<() => void>();
  private snapshot: PlatformSnapshot;
  private initPromise: Promise<void> | null = null;
  private verifyTokenRequests = new Map<
    string,
    Promise<{ ok: boolean; alreadyVerified?: boolean; message?: string; error?: string }>
  >();
  private resetTokenInFlight = new Map<
    string,
    Promise<{ ok: boolean; message?: string; error?: string }>
  >();
  private telemetryQueue: TelemetryEventInput[] = [];
  private telemetryFlushTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    const gpc = detectBrowserGpc();
    const local = readLocalCompliance(gpc);
    let storedToken: string | null = null;
    if (typeof window !== 'undefined') {
      try {
        storedToken = window.localStorage.getItem(SESSION_TOKEN_KEY);
      } catch {
        storedToken = null;
      }
    }

    this.snapshot = {
      initialized: false,
      online: false,
      token: storedToken,
      account: null,
      sessions: [],
      privacyContext: {
        jurisdiction: 'GLOBAL',
        countryCode: 'ZZ',
        gpcDetected: gpc,
        requiresOptInBanner: true,
        coppaAgeThreshold: 13,
        gdprDigitalConsentAge: 16,
        policyVersions: POLICY_VERSIONS,
      },
      gpcDetected: gpc,
      ageGateCompleted: local.ageGateCompleted,
      isChildSafeMode: local.ageTier === 'child_under_13',
      consentRecorded: local.consentRecorded,
      termsAccepted: local.termsAcceptedVersion === POLICY_VERSIONS.terms,
      needsPolicyReconsent: false,
      consent: local.consent,
    };
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): PlatformSnapshot => this.snapshot;

  private emit(patch: Partial<PlatformSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const l of this.listeners) l();
  }

  private saveToken(token: string | null): void {
    if (typeof window !== 'undefined') {
      try {
        if (token) window.localStorage.setItem(SESSION_TOKEN_KEY, token);
        else window.localStorage.removeItem(SESSION_TOKEN_KEY);
      } catch {
        // Ignore
      }
    }
  }

  private syncAccountIntoSnapshot(
    account: AccountProfile,
    privacyContext?: PrivacyContext,
    token?: string | null,
    sessions?: AuthSessionSummary[],
  ): void {
    const gpc = Boolean(this.snapshot.gpcDetected || privacyContext?.gpcDetected);
    const mergedConsent: ConsentPreferences = {
      essential: true,
      analytics: account.isChildSafeMode || gpc ? false : account.consent.analytics,
      crashDiagnostics: account.isChildSafeMode ? false : account.consent.crashDiagnostics,
      marketingEmails: account.isChildSafeMode ? false : account.consent.marketingEmails,
      doNotSellOrShare: account.isChildSafeMode || gpc ? true : account.consent.doNotSellOrShare,
    };
    const ageGateCompleted = account.ageTier !== 'unknown' || this.snapshot.ageGateCompleted;
    const consentRecorded = account.consentRecorded || this.snapshot.consentRecorded;
    const acceptedTermsVer = account.acceptedPolicies?.terms ?? null;
    const acceptedPrivacyVer = account.acceptedPolicies?.privacy ?? null;
    const termsAccepted = acceptedTermsVer === POLICY_VERSIONS.terms || this.snapshot.termsAccepted;
    const needsPolicyReconsent =
      account.accountType === 'registered' &&
      (acceptedTermsVer !== POLICY_VERSIONS.terms || acceptedPrivacyVer !== POLICY_VERSIONS.privacy);

    writeLocalCompliance({
      ageGateCompleted,
      ageTier: account.ageTier,
      consentRecorded,
      termsAcceptedVersion: termsAccepted ? POLICY_VERSIONS.terms : acceptedTermsVer,
      consent: mergedConsent,
    });

    if (token !== undefined) this.saveToken(token);

    this.emit({
      online: true,
      initialized: true,
      token: token !== undefined ? token : this.snapshot.token,
      account: { ...account, consent: mergedConsent },
      sessions: sessions ?? this.snapshot.sessions,
      privacyContext: privacyContext ? { ...privacyContext, gpcDetected: gpc } : this.snapshot.privacyContext,
      gpcDetected: gpc,
      ageGateCompleted,
      isChildSafeMode: account.isChildSafeMode,
      consentRecorded,
      termsAccepted,
      needsPolicyReconsent,
      consent: mergedConsent,
    });
  }

  private async apiFetch<T>(
    path: string,
    init: RequestInit = {},
  ): Promise<{ ok: true; data: T } | { ok: false; status: number; error: string }> {
    const base = resolveApiBaseUrl();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(init.headers as Record<string, string> | undefined),
    };
    if (this.snapshot.token) {
      headers.Authorization = `Bearer ${this.snapshot.token}`;
    }
    if (this.snapshot.gpcDetected) {
      headers['Sec-GPC'] = '1';
    }

    try {
      const resp = await fetch(`${base}${path}`, {
        ...init,
        headers,
        credentials: 'include',
      });
      const json = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
      if (!resp.ok) {
        return {
          ok: false,
          status: resp.status,
          error: typeof json.error === 'string' ? json.error : `Request failed (${resp.status})`,
        };
      }
      return { ok: true, data: json as T };
    } catch {
      return { ok: false, status: 0, error: 'Unable to reach Fortress Battle server.' };
    }
  }

  async initialize(preferredCallsign?: string): Promise<void> {
    if (this.initPromise) return this.initPromise;
    this.initPromise = (async () => {
      const ctxRes = await this.apiFetch<PrivacyContext>('/api/privacy/context');
      if (ctxRes.ok) {
        const gpc = Boolean(this.snapshot.gpcDetected || ctxRes.data.gpcDetected);
        this.emit({
          online: true,
          gpcDetected: gpc,
          privacyContext: { ...ctxRes.data, gpcDetected: gpc },
        });
      }

      // Try restoring existing authenticated session first
      if (this.snapshot.token) {
        const me = await this.apiFetch<{
          account: AccountProfile;
          privacyContext: PrivacyContext;
          sessions: AuthSessionSummary[];
        }>('/api/me');
        if (me.ok) {
          this.syncAccountIntoSnapshot(me.data.account, me.data.privacyContext, undefined, me.data.sessions);
          return;
        }
        if (me.status === 401) {
          this.saveToken(null);
          this.emit({ token: null });
        }
      }

      // Otherwise silently provision a cryptographic Guest session
      const guest = await this.apiFetch<{
        token: string;
        account: AccountProfile;
        privacyContext: PrivacyContext;
      }>('/api/auth/guest', {
        method: 'POST',
        body: JSON.stringify({
          displayName: preferredCallsign,
          deviceLabel: typeof navigator !== 'undefined' ? navigator.platform || 'Web Browser' : 'Web Browser',
        }),
      });
      if (guest.ok) {
        this.syncAccountIntoSnapshot(guest.data.account, guest.data.privacyContext, guest.data.token);
      } else {
        this.emit({ initialized: true, online: false });
      }
    })();

    return this.initPromise;
  }

  async ensureSession(): Promise<boolean> {
    if (this.snapshot.token && this.snapshot.account) return true;
    this.initPromise = null;
    await this.initialize();
    return Boolean(this.snapshot.token && this.snapshot.account);
  }

  async register(input: {
    email: string;
    password: string;
    displayName: string;
    birthYear?: number;
    birthMonth?: number;
    acceptTerms: boolean;
    acceptPrivacy: boolean;
    turnstileToken?: string;
  }): Promise<{ ok: boolean; error?: string }> {
    const res = await this.apiFetch<{
      token: string;
      account: AccountProfile;
      privacyContext: PrivacyContext;
    }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    if (!res.ok) return { ok: false, error: res.error };
    this.syncAccountIntoSnapshot(res.data.account, res.data.privacyContext, res.data.token);
    return { ok: true };
  }

  async login(email: string, password: string): Promise<{ ok: boolean; error?: string }> {
    const res = await this.apiFetch<{
      token: string;
      account: AccountProfile;
      privacyContext: PrivacyContext;
    }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    if (!res.ok) return { ok: false, error: res.error };
    this.syncAccountIntoSnapshot(res.data.account, res.data.privacyContext, res.data.token);
    return { ok: true };
  }

  async logout(): Promise<void> {
    await this.apiFetch('/api/auth/logout', { method: 'POST' });
    this.saveToken(null);
    this.initPromise = null;
    this.emit({ token: null, account: null, sessions: [] });
    await this.initialize();
  }

  async logoutOtherDevices(): Promise<{ ok: boolean; error?: string }> {
    const res = await this.apiFetch<{ sessions: AuthSessionSummary[] }>('/api/auth/logout-all', {
      method: 'POST',
    });
    if (!res.ok) return { ok: false, error: res.error };
    this.emit({ sessions: res.data.sessions });
    return { ok: true };
  }

  async resendVerificationEmail(): Promise<{
    ok: boolean;
    alreadyVerified?: boolean;
    message?: string;
    error?: string;
  }> {
    const res = await this.apiFetch<{ ok: boolean; alreadyVerified?: boolean; message?: string }>(
      '/api/auth/verify-email/resend',
      { method: 'POST' },
    );
    if (!res.ok) return { ok: false, error: res.error };
    if (res.data.alreadyVerified) {
      await this.refreshProfileAndSessions();
    }
    return { ok: true, alreadyVerified: res.data.alreadyVerified, message: res.data.message };
  }

  async confirmEmailVerification(
    token: string,
  ): Promise<{ ok: boolean; alreadyVerified?: boolean; message?: string; error?: string }> {
    const key = token.trim();
    if (!key) return { ok: false, error: 'Verification token is missing.' };

    // Deduplicate concurrent or StrictMode/re-render calls for the same verification token
    const existing = this.verifyTokenRequests.get(key);
    if (existing) return existing;

    const reqPromise = (async () => {
      const res = await this.apiFetch<{
        ok: boolean;
        emailVerified?: boolean;
        alreadyVerified?: boolean;
        message?: string;
        account?: AccountProfile;
      }>('/api/auth/verify-email/confirm', {
        method: 'POST',
        body: JSON.stringify({ token: key }),
      });
      if (!res.ok) {
        // Allow retry if network/transient error failed, otherwise keep settled failure briefly
        this.verifyTokenRequests.delete(key);
        return { ok: false, error: res.error };
      }
      if (res.data.account) {
        this.syncAccountIntoSnapshot(res.data.account);
      } else if (this.snapshot.token) {
        await this.refreshProfileAndSessions();
      }
      return {
        ok: true,
        alreadyVerified: res.data.alreadyVerified,
        message: res.data.message,
      };
    })();

    this.verifyTokenRequests.set(key, reqPromise);
    return reqPromise;
  }

  async requestPasswordReset(
    email: string,
    turnstileToken?: string,
  ): Promise<{ ok: boolean; message?: string; error?: string }> {
    const res = await this.apiFetch<{ ok: boolean; message?: string }>(
      '/api/auth/password-reset/request',
      {
        method: 'POST',
        body: JSON.stringify({ email, turnstileToken }),
      },
    );
    if (!res.ok) return { ok: false, error: res.error };
    return { ok: true, message: res.data.message };
  }

  async confirmPasswordReset(
    token: string,
    newPassword: string,
  ): Promise<{ ok: boolean; message?: string; error?: string }> {
    const key = token.trim();
    if (!key) return { ok: false, error: 'Password reset token is missing.' };

    // Deduplicate in-flight double-submits for the same reset token
    const existing = this.resetTokenInFlight.get(key);
    if (existing) return existing;

    const reqPromise = (async () => {
      try {
        const res = await this.apiFetch<{ ok: boolean; message?: string }>(
          '/api/auth/password-reset/confirm',
          {
            method: 'POST',
            body: JSON.stringify({ token: key, newPassword }),
          },
        );
        if (!res.ok) return { ok: false, error: res.error };
        this.saveToken(null);
        this.initPromise = null;
        this.emit({ token: null, account: null, sessions: [] });
        await this.initialize();
        return { ok: true, message: res.data.message };
      } finally {
        this.resetTokenInFlight.delete(key);
      }
    })();

    this.resetTokenInFlight.set(key, reqPromise);
    return reqPromise;
  }

  async refreshProfileAndSessions(): Promise<void> {
    if (!this.snapshot.token) return;
    const me = await this.apiFetch<{
      account: AccountProfile;
      privacyContext: PrivacyContext;
      sessions: AuthSessionSummary[];
    }>('/api/me');
    if (me.ok) {
      this.syncAccountIntoSnapshot(me.data.account, me.data.privacyContext, undefined, me.data.sessions);
    }
  }

  async updateProfile(patch: {
    displayName?: string;
    chatMode?: ChatVisibilityMode;
    leaderboardOptOut?: boolean;
  }): Promise<{ ok: boolean; error?: string }> {
    const res = await this.apiFetch<{ account: AccountProfile }>('/api/me/profile', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    if (!res.ok) return { ok: false, error: res.error };
    this.syncAccountIntoSnapshot(res.data.account);
    return { ok: true };
  }

  async submitAgeGate(birthYear: number, birthMonth: number): Promise<{ ok: boolean; error?: string }> {
    const now = new Date();
    let age = now.getUTCFullYear() - birthYear;
    if (birthMonth > now.getUTCMonth() + 1) age -= 1;
    const localTier: AccountProfile['ageTier'] =
      age < 13 ? 'child_under_13' : age < 18 ? 'teen_13_17' : 'adult';
    const isChild = localTier === 'child_under_13';

    const localConsent: ConsentPreferences = isChild
      ? {
          essential: true,
          analytics: false,
          crashDiagnostics: false,
          marketingEmails: false,
          doNotSellOrShare: true,
        }
      : this.snapshot.consent;

    writeLocalCompliance({
      ageGateCompleted: true,
      ageTier: localTier,
      consentRecorded: isChild ? true : this.snapshot.consentRecorded,
      consent: localConsent,
    });
    this.emit({
      ageGateCompleted: true,
      isChildSafeMode: isChild,
      consentRecorded: isChild ? true : this.snapshot.consentRecorded,
      consent: localConsent,
    });

    await this.ensureSession();
    const res = await this.apiFetch<{ account: AccountProfile; privacyContext: PrivacyContext }>(
      '/api/privacy/age-gate',
      {
        method: 'POST',
        body: JSON.stringify({ birthYear, birthMonth }),
      },
    );
    if (!res.ok) {
      return this.snapshot.online ? { ok: false, error: res.error } : { ok: true };
    }
    this.syncAccountIntoSnapshot(res.data.account, res.data.privacyContext);
    return { ok: true };
  }

  async saveConsent(
    preferences: Partial<ConsentPreferences>,
    acceptedPolicies?: PolicyType[],
  ): Promise<void> {
    const forceOff = this.snapshot.isChildSafeMode || this.snapshot.gpcDetected;
    const next: ConsentPreferences = {
      essential: true,
      analytics: forceOff ? false : Boolean(preferences.analytics ?? this.snapshot.consent.analytics),
      crashDiagnostics: this.snapshot.isChildSafeMode
        ? false
        : Boolean(preferences.crashDiagnostics ?? this.snapshot.consent.crashDiagnostics),
      marketingEmails: this.snapshot.isChildSafeMode
        ? false
        : Boolean(preferences.marketingEmails ?? this.snapshot.consent.marketingEmails),
      doNotSellOrShare: forceOff
        ? true
        : Boolean(preferences.doNotSellOrShare ?? this.snapshot.consent.doNotSellOrShare),
    };

    writeLocalCompliance({
      ageGateCompleted: this.snapshot.ageGateCompleted,
      ageTier: this.snapshot.account?.ageTier ?? (this.snapshot.isChildSafeMode ? 'child_under_13' : 'unknown'),
      consentRecorded: true,
      termsAcceptedVersion:
        acceptedPolicies?.includes('terms') || this.snapshot.termsAccepted
          ? POLICY_VERSIONS.terms
          : null,
      consent: next,
    });
    this.emit({
      consent: next,
      consentRecorded: true,
      ...(acceptedPolicies?.includes('terms')
        ? { termsAccepted: true, needsPolicyReconsent: false }
        : {}),
    });

    if (await this.ensureSession()) {
      const res = await this.apiFetch<{ account: AccountProfile; privacyContext: PrivacyContext }>(
        '/api/privacy/consent',
        {
          method: 'POST',
          body: JSON.stringify({ preferences: next, acceptedPolicies }),
        },
      );
      if (res.ok) {
        this.syncAccountIntoSnapshot(res.data.account, res.data.privacyContext);
      }
    }
  }

  async issueWsTicket(): Promise<string | null> {
    if (!(await this.ensureSession())) return null;
    const res = await this.apiFetch<{ ticket: string }>('/api/auth/ws-ticket', { method: 'POST' });
    return res.ok ? res.data.ticket : null;
  }

  async fetchStatsAndLeaderboard(): Promise<{
    career: CareerStats | null;
    matches: MatchHistoryRecord[];
    leaderboard: LeaderboardEntry[];
  }> {
    const [statsRes, lbRes] = await Promise.all([
      this.snapshot.token
        ? this.apiFetch<{ career: CareerStats; matches: MatchHistoryRecord[] }>('/api/stats/me')
        : Promise.resolve({ ok: false as const, status: 401, error: 'Not signed in' }),
      this.apiFetch<{ leaderboard: LeaderboardEntry[] }>('/api/leaderboard?limit=25'),
    ]);
    return {
      career: statsRes.ok ? statsRes.data.career : null,
      matches: statsRes.ok ? statsRes.data.matches : [],
      leaderboard: lbRes.ok ? lbRes.data.leaderboard : [],
    };
  }

  async recordLocalMatch(payload: {
    matchId: string;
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
    bossDefeated: boolean;
    weaponId: WeaponId;
    finalStateHash: string;
    durationSec: number;
    performance?: MatchPerformanceSummary;
    recap?: MatchRecapPayload;
  }): Promise<void> {
    if (!this.snapshot.token) return;
    const res = await this.apiFetch<{ account: AccountProfile }>('/api/stats/record-local-match', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      this.syncAccountIntoSnapshot(res.data.account);
    }
  }

  async attachMatchTelemetry(payload: {
    matchId?: string;
    seed?: number;
    durationSec?: number;
    performance?: MatchPerformanceSummary;
    recap?: MatchRecapPayload;
  }): Promise<void> {
    if (!this.snapshot.token) return;
    await this.apiFetch('/api/stats/attach-match-telemetry', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async recordQuestAttempt(payload: RecordQuestAttemptPayload): Promise<void> {
    if (!this.snapshot.token) {
      const ok = await this.ensureSession();
      if (!ok) return;
    }
    await this.apiFetch('/api/stats/record-quest-attempt', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async fetchMyBattleReview(
    matchId: string,
  ): Promise<{ ok: true; data: BattleReviewDetail } | { ok: false; error: string }> {
    if (!this.snapshot.token) return { ok: false, error: 'Sign in required to fetch cloud battle recaps.' };
    const res = await this.apiFetch<BattleReviewDetail>(
      `/api/matches/${encodeURIComponent(matchId)}`,
    );
    if (!res.ok) return { ok: false, error: res.error };
    return { ok: true, data: res.data };
  }

  async fetchFairPlayStanding(): Promise<FairPlayStanding | null> {
    if (!this.snapshot.token) return null;
    const res = await this.apiFetch<FairPlayStanding>('/api/fair-play/status');
    return res.ok ? res.data : null;
  }

  async submitFairPlayAppeal(
    reportId: string,
    appealText: string,
  ): Promise<{ ok: boolean; error?: string }> {
    const res = await this.apiFetch('/api/fair-play/appeal', {
      method: 'POST',
      body: JSON.stringify({ reportId, appealText }),
    });
    return res.ok ? { ok: true } : { ok: false, error: res.error };
  }

  async blockPlayer(targetId: string): Promise<boolean> {
    const res = await this.apiFetch('/api/moderation/block', {
      method: 'POST',
      body: JSON.stringify({ targetId }),
    });
    return res.ok;
  }

  async unblockPlayer(targetId: string): Promise<boolean> {
    const res = await this.apiFetch(`/api/moderation/block/${encodeURIComponent(targetId)}`, {
      method: 'DELETE',
    });
    return res.ok;
  }

  async reportAbuse(targetId: string, reason: string, excerpt = ''): Promise<boolean> {
    const res = await this.apiFetch('/api/moderation/report', {
      method: 'POST',
      body: JSON.stringify({ targetId, reason, excerpt }),
    });
    return res.ok;
  }

  async downloadDsarExport(): Promise<{ ok: true; bundle: DsarExportBundle } | { ok: false; error: string }> {
    const res = await this.apiFetch<DsarExportBundle>('/api/privacy/export');
    if (!res.ok) return { ok: false, error: res.error };
    return { ok: true, bundle: res.data };
  }

  async requestAccountDeletion(
    confirmPhrase: string,
    immediate = false,
  ): Promise<{ ok: boolean; message?: string; error?: string }> {
    const res = await this.apiFetch<{ message: string }>('/api/privacy/delete', {
      method: 'POST',
      body: JSON.stringify({ confirmPhrase, immediate }),
    });
    if (!res.ok) return { ok: false, error: res.error };
    this.saveToken(null);
    this.initPromise = null;
    this.emit({ token: null, account: null, sessions: [] });
    return { ok: true, message: res.data.message };
  }

  async acceptTermsAndPrivacy(source: 'online_gate' | 'policy_updated'): Promise<void> {
    await this.saveConsent({}, ['terms', 'privacy', 'refunds', 'fairPlay']);
    this.trackEvent('tos_accepted', 'navigation', { source, version: POLICY_VERSIONS.terms });
  }

  private async adminFetch<T>(
    path: string,
    adminKey?: string,
    init: RequestInit = {},
  ): Promise<{ ok: true; data: T } | { ok: false; status: number; error: string }> {
    const trimmedKey = (adminKey ?? '').trim();
    const headers: Record<string, string> = {
      ...((init.headers as Record<string, string>) ?? {}),
    };
    if (trimmedKey) headers['X-Admin-Key'] = trimmedKey;
    const res = await this.apiFetch<T>(path, { ...init, headers });
    if (!res.ok) return { ok: false, status: res.status, error: res.error };
    return { ok: true, data: res.data };
  }

  async fetchAdminAnalytics(
    adminKey?: string,
    days = 30,
  ): Promise<{ ok: true; data: AdminAnalyticsSummary } | { ok: false; status: number; error: string }> {
    return this.adminFetch<AdminAnalyticsSummary>(
      `/api/admin/analytics?days=${encodeURIComponent(String(days))}`,
      adminKey,
    );
  }

  async fetchAdminQuests(
    adminKey?: string,
    days = 30,
  ): Promise<{ ok: true; data: AdminQuestBalanceReport } | { ok: false; status: number; error: string }> {
    return this.adminFetch<AdminQuestBalanceReport>(
      `/api/admin/quests?days=${encodeURIComponent(String(days))}`,
      adminKey,
    );
  }

  async fetchAdminBattles(
    opts: { query?: string; mode?: string; mapId?: string; perf?: 'all' | 'tracked' | 'low_fps'; limit?: number } = {},
    adminKey?: string,
  ): Promise<{ ok: true; data: AdminBattlesResponse } | { ok: false; status: number; error: string }> {
    const params = new URLSearchParams();
    if (opts.query) params.set('q', opts.query);
    if (opts.mode && opts.mode !== 'all') params.set('mode', opts.mode);
    if (opts.mapId && opts.mapId !== 'all') params.set('mapId', opts.mapId);
    if (opts.perf && opts.perf !== 'all') params.set('perf', opts.perf);
    if (opts.limit) params.set('limit', String(opts.limit));
    const qs = params.toString();
    return this.adminFetch<AdminBattlesResponse>(
      `/api/admin/matches${qs ? `?${qs}` : ''}`,
      adminKey,
    );
  }

  async fetchAdminBattleReview(
    matchId: string,
    adminKey?: string,
  ): Promise<{ ok: true; data: BattleReviewDetail } | { ok: false; status: number; error: string }> {
    return this.adminFetch<BattleReviewDetail>(
      `/api/admin/matches/${encodeURIComponent(matchId)}`,
      adminKey,
    );
  }

  async fetchAdminSystem(
    adminKey?: string,
  ): Promise<{ ok: true; data: AdminSystemStatus } | { ok: false; status: number; error: string }> {
    return this.adminFetch<AdminSystemStatus>('/api/admin/system', adminKey);
  }

  async fetchAdminPlayers(
    opts: { query?: string; filter?: string; limit?: number } = {},
    adminKey?: string,
  ): Promise<
    { ok: true; data: { total: number; players: AdminPlayerRow[] } } | { ok: false; status: number; error: string }
  > {
    const params = new URLSearchParams();
    if (opts.query) params.set('q', opts.query);
    if (opts.filter) params.set('filter', opts.filter);
    if (opts.limit) params.set('limit', String(opts.limit));
    const qs = params.toString();
    return this.adminFetch<{ total: number; players: AdminPlayerRow[] }>(
      `/api/admin/players${qs ? `?${qs}` : ''}`,
      adminKey,
    );
  }

  async adminSetPlayerStatus(
    accountId: string,
    status: 'active' | 'suspended' | 'banned',
    adminKey?: string,
  ): Promise<{ ok: true; data: { ok: true; account: AccountProfile } } | { ok: false; status: number; error: string }> {
    return this.adminFetch<{ ok: true; account: AccountProfile }>(
      `/api/admin/players/${encodeURIComponent(accountId)}/status`,
      adminKey,
      { method: 'POST', body: JSON.stringify({ status }) },
    );
  }

  async adminGrantCurrency(
    accountId: string,
    currency: 'gold' | 'gems',
    amount: number,
    reason: string,
    adminKey?: string,
  ): Promise<
    { ok: true; data: { ok: true; currency: 'gold' | 'gems'; amount: number; balance: number } }
    | { ok: false; status: number; error: string }
  > {
    return this.adminFetch<{ ok: true; currency: 'gold' | 'gems'; amount: number; balance: number }>(
      `/api/admin/players/${encodeURIComponent(accountId)}/grant`,
      adminKey,
      { method: 'POST', body: JSON.stringify({ currency, amount, reason }) },
    );
  }

  async adminVerifyPlayerEmail(
    accountId: string,
    adminKey?: string,
  ): Promise<{ ok: true; data: { ok: true; account: AccountProfile } } | { ok: false; status: number; error: string }> {
    return this.adminFetch<{ ok: true; account: AccountProfile }>(
      `/api/admin/players/${encodeURIComponent(accountId)}/verify-email`,
      adminKey,
      { method: 'POST' },
    );
  }

  async adminRevokePlayerSessions(
    accountId: string,
    adminKey?: string,
  ): Promise<{ ok: true; data: { ok: true; message: string } } | { ok: false; status: number; error: string }> {
    return this.adminFetch<{ ok: true; message: string }>(
      `/api/admin/players/${encodeURIComponent(accountId)}/revoke-sessions`,
      adminKey,
      { method: 'POST' },
    );
  }

  async adminSendPlayerPasswordReset(
    accountId: string,
    adminKey?: string,
  ): Promise<{ ok: true; data: { ok: true; message: string } } | { ok: false; status: number; error: string }> {
    return this.adminFetch<{ ok: true; message: string }>(
      `/api/admin/players/${encodeURIComponent(accountId)}/send-reset`,
      adminKey,
      { method: 'POST' },
    );
  }

  async fetchAdminModeration(
    adminKey?: string,
  ): Promise<{ ok: true; data: AdminModerationQueue } | { ok: false; status: number; error: string }> {
    return this.adminFetch<AdminModerationQueue>('/api/admin/moderation', adminKey);
  }

  async adminResolveAntiCheat(
    reportId: string,
    decision: 'clear' | 'sanction',
    suspendAccount = false,
    adminKey?: string,
  ): Promise<{ ok: true; data: { ok: true } } | { ok: false; status: number; error: string }> {
    return this.adminFetch<{ ok: true }>(
      `/api/admin/moderation/anticheat/${encodeURIComponent(reportId)}/resolve`,
      adminKey,
      { method: 'POST', body: JSON.stringify({ decision, suspendAccount }) },
    );
  }

  async fetchAdminCampaigns(
    adminKey?: string,
  ): Promise<
    {
      ok: true;
      data: {
        templates: AdminCampaignTemplateInfo[];
        optedInCount: number;
        emailMode: 'smtp' | 'memory';
        recipientsPreview: Array<{ accountId: string; email: string; displayName: string }>;
      };
    }
    | { ok: false; status: number; error: string }
  > {
    return this.adminFetch('/api/admin/campaigns', adminKey);
  }

  async adminSendCampaign(
    payload: { templateId: string; mode: 'test' | 'broadcast'; testEmail?: string },
    adminKey?: string,
  ): Promise<
    {
      ok: true;
      data: { ok: boolean; mode: string; sent: number; failed: number; message: string; errors?: string[] };
    }
    | { ok: false; status: number; error: string }
  > {
    return this.adminFetch('/api/admin/campaigns/send', adminKey, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async adminVerifySmtp(
    adminKey?: string,
  ): Promise<
    { ok: true; data: { ok: boolean; mode: 'smtp' | 'memory'; error?: string } }
    | { ok: false; status: number; error: string }
  > {
    return this.adminFetch('/api/admin/system/verify-smtp', adminKey, { method: 'POST' });
  }

  async adminRunRetentionPurge(
    adminKey?: string,
  ): Promise<
    {
      ok: true;
      data: {
        ok: true;
        purgedSessions: number;
        purgedTickets: number;
        purgedTelemetry: number;
        purgedDeletedAccounts: number;
      };
    }
    | { ok: false; status: number; error: string }
  > {
    return this.adminFetch('/api/admin/system/retention-purge', adminKey, { method: 'POST' });
  }

  /**
   * Consent-Gated Pipeline B Telemetry:
   * Strictly NO-OP (0 network calls) unless user affirmatively opted into analytics,
   * is NOT in COPPA Kid-Safe Mode, and browser does NOT send Global Privacy Control (GPC).
   */
  trackEvent(
    name: string,
    category: TelemetryEventInput['category'],
    properties?: Record<string, string | number | boolean>,
  ): void {
    if (
      !this.snapshot.consentRecorded ||
      !this.snapshot.consent.analytics ||
      this.snapshot.isChildSafeMode ||
      this.snapshot.gpcDetected ||
      !this.snapshot.token
    ) {
      return;
    }
    this.telemetryQueue.push({ name, category, timestamp: Date.now(), properties });
    if (this.telemetryQueue.length >= 10) {
      void this.flushTelemetry();
    } else if (!this.telemetryFlushTimer) {
      this.telemetryFlushTimer = setTimeout(() => {
        this.telemetryFlushTimer = null;
        void this.flushTelemetry();
      }, 4000);
    }
  }

  async flushTelemetry(): Promise<void> {
    if (this.telemetryQueue.length === 0) return;
    const batch = this.telemetryQueue.splice(0, 25);
    if (!this.snapshot.consent.analytics || this.snapshot.isChildSafeMode || this.snapshot.gpcDetected) {
      return;
    }
    await this.apiFetch('/api/telemetry/batch', {
      method: 'POST',
      body: JSON.stringify({ events: batch }),
    });
  }
}

let singleton: PlatformClientStore | null = null;
export function getPlatformClient(): PlatformClientStore {
  if (!singleton) singleton = new PlatformClientStore();
  return singleton;
}
