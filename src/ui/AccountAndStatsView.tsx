import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  ArrowLeft,
  Award,
  BarChart3,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileText,
  KeyRound,
  LogOut,
  Mail,
  Shield,
  ShieldAlert,
  Trash2,
  Trophy,
  User,
} from 'lucide-react';
import type {
  BattleReviewDetail,
  CareerStats,
  FairPlayStanding,
  LeaderboardEntry,
  MatchHistoryRecord,
  PolicyType,
} from '@shared/platformTypes';
import {
  findLocalBattleRecap,
  formatDurationSec,
  listLocalBattleRecaps,
} from '../platform/matchPerformanceTracker';
import { PAGE_BACKDROPS } from '@sprites/aaaArt';
import { getPlatformClient } from '../platform/platformClient';
import { BattleReviewModal } from './BattleReviewModal';
import { NeutralAgeGateModal } from './PrivacyBannerAndAgeGate';
import { RoyalLaurelWreath } from './RoyalOrnament';
import { TurnstileWidget } from './TurnstileWidget';

export type AccountTab = 'account' | 'stats' | 'fairplay' | 'privacy';

export interface AccountAndStatsViewProps {
  initialTab?: AccountTab;
  initialVerifyToken?: string | null;
  initialResetToken?: string | null;
  onClearEmailTokens?: () => void;
  onBack: () => void;
  onOpenLegal: (policy: PolicyType) => void;
  onOpenAdminAnalytics?: () => void;
  onCallsignSynced?: (name: string) => void;
}

export const AccountAndStatsView: React.FC<AccountAndStatsViewProps> = ({
  initialTab = 'account',
  initialVerifyToken = null,
  initialResetToken = null,
  onClearEmailTokens,
  onBack,
  onOpenLegal,
  onOpenAdminAnalytics,
  onCallsignSynced,
}) => {
  const client = getPlatformClient();
  const snap = useSyncExternalStore(client.subscribe, client.getSnapshot);

  const [tab, setTab] = useState<AccountTab>(initialTab);
  const [authMode, setAuthMode] = useState<'register' | 'login' | 'forgot' | 'reset'>(
    initialResetToken ? 'reset' : 'register',
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resetToken, setResetToken] = useState(initialResetToken ?? '');
  const [regName, setRegName] = useState(snap.account?.displayName ?? 'Commander');
  const [birthMonth, setBirthMonth] = useState('');
  const [birthYear, setBirthYear] = useState('');
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [acceptPrivacy, setAcceptPrivacy] = useState(false);

  const [editName, setEditName] = useState(snap.account?.displayName ?? '');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [career, setCareer] = useState<CareerStats | null>(null);
  const [matches, setMatches] = useState<MatchHistoryRecord[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [fairPlay, setFairPlay] = useState<FairPlayStanding | null>(null);
  const [appealReportId, setAppealReportId] = useState('');
  const [appealText, setAppealText] = useState('');

  const [deletePhrase, setDeletePhrase] = useState('');
  const [exportPreview, setExportPreview] = useState<string | null>(null);
  const [showAgeGate, setShowAgeGate] = useState(false);
  const [selectedBattle, setSelectedBattle] = useState<BattleReviewDetail | null>(null);
  const [loadingBattleId, setLoadingBattleId] = useState<string | null>(null);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileReset, setTurnstileReset] = useState(0);
  const registerOpenedTrackedRef = useRef(false);

  const onClearEmailTokensRef = useRef(onClearEmailTokens);
  useEffect(() => {
    onClearEmailTokensRef.current = onClearEmailTokens;
  }, [onClearEmailTokens]);

  const handledResetTokenRef = useRef<string | null>(null);

  const currentYear = new Date().getUTCFullYear();
  const years: number[] = [];
  for (let y = currentYear; y >= 1920; y--) years.push(y);

  useEffect(() => {
    setEditName(snap.account?.displayName ?? '');
    if (snap.account?.displayName) setRegName(snap.account.displayName);
  }, [snap.account?.displayName]);

  useEffect(() => {
    if (
      tab === 'account' &&
      authMode === 'register' &&
      snap.account?.accountType !== 'registered' &&
      !registerOpenedTrackedRef.current
    ) {
      registerOpenedTrackedRef.current = true;
      client.trackEvent('register_opened', 'navigation', { source: 'account_view' });
    }
  }, [client, tab, authMode, snap.account?.accountType]);

  useEffect(() => {
    if (!initialVerifyToken) return;
    let active = true;
    setTab('account');
    setBusy(true);
    // PlatformClient deduplicates in-flight/completed requests by token so StrictMode
    // and parent re-renders never double-consume a token while still updating UI state.
    void client.confirmEmailVerification(initialVerifyToken).then((res) => {
      if (!active) return;
      setBusy(false);
      onClearEmailTokensRef.current?.();
      if (res.ok) {
        setErrorMsg(null);
        setStatusMsg(res.message ?? 'Your email address has been verified.');
        client.trackEvent('email_verified', 'navigation', {
          alreadyVerified: Boolean(res.alreadyVerified),
        });
      } else {
        setStatusMsg(null);
        setErrorMsg(res.error ?? 'Could not verify your email link.');
      }
    });
    return () => {
      active = false;
    };
  }, [client, initialVerifyToken]);

  useEffect(() => {
    if (!initialResetToken) return;
    if (handledResetTokenRef.current === initialResetToken) return;
    handledResetTokenRef.current = initialResetToken;
    setTab('account');
    setResetToken(initialResetToken);
    setAuthMode('reset');
  }, [initialResetToken]);

  useEffect(() => {
    void client.refreshProfileAndSessions();
    void client.fetchStatsAndLeaderboard().then((data) => {
      setCareer(data.career);
      setMatches(data.matches);
      setLeaderboard(data.leaderboard);
    });
    void client.fetchFairPlayStanding().then((fp) => {
      setFairPlay(fp);
      const firstOpen = fp?.reports.find((r) => r.appealStatus === 'none');
      if (firstOpen) setAppealReportId(firstOpen.reportId);
    });
  }, [client, snap.account?.accountId]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      if (authMode === 'register') {
        if (!acceptTerms || !acceptPrivacy) {
          setErrorMsg('Please accept both the Terms of Service and Privacy Policy.');
          return;
        }
        const res = await client.register({
          email,
          password,
          displayName: regName,
          birthYear: birthYear ? Number(birthYear) : undefined,
          birthMonth: birthMonth ? Number(birthMonth) : undefined,
          acceptTerms,
          acceptPrivacy,
          turnstileToken: turnstileToken ?? undefined,
        });
        if (!res.ok) setErrorMsg(res.error ?? 'Registration failed.');
        else {
          client.trackEvent('register_completed', 'navigation', { source: 'account_view' });
          setStatusMsg(
            'Royal Account registered! Check your email to verify your address and sync your progress.',
          );
          setPassword('');
          if (client.getSnapshot().account?.displayName) {
            onCallsignSynced?.(client.getSnapshot().account!.displayName);
          }
        }
      } else if (authMode === 'login') {
        const res = await client.login(email, password);
        if (!res.ok) setErrorMsg(res.error ?? 'Sign in failed.');
        else {
          setStatusMsg('Welcome back, Commander!');
          setPassword('');
          if (client.getSnapshot().account?.displayName) {
            onCallsignSynced?.(client.getSnapshot().account!.displayName);
          }
        }
      } else if (authMode === 'forgot') {
        const res = await client.requestPasswordReset(email, turnstileToken ?? undefined);
        if (!res.ok) setErrorMsg(res.error ?? 'Could not request password reset.');
        else {
          client.trackEvent('password_reset_requested', 'navigation', { source: 'account_view' });
          setStatusMsg(
            res.message ?? 'If an account matches that email, a password reset link has been sent.',
          );
          setAuthMode('login');
        }
      } else if (authMode === 'reset') {
        if (password !== confirmPassword) {
          setErrorMsg('Passwords do not match.');
          return;
        }
        const res = await client.confirmPasswordReset(resetToken, password);
        if (!res.ok) setErrorMsg(res.error ?? 'Password reset failed.');
        else {
          setStatusMsg(
            res.message ?? 'Your password has been updated. Sign in with your new password.',
          );
          setPassword('');
          setConfirmPassword('');
          setResetToken('');
          onClearEmailTokens?.();
          setAuthMode('login');
        }
      }
    } finally {
      setBusy(false);
      if (authMode === 'register' || authMode === 'forgot') {
        setTurnstileToken(null);
        setTurnstileReset((n) => n + 1);
      }
    }
  };

  const handleResendVerification = async () => {
    if (busy) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      const res = await client.resendVerificationEmail();
      if (!res.ok) setErrorMsg(res.error ?? 'Could not send verification email.');
      else setStatusMsg(res.message ?? 'Verification email sent. Check your inbox.');
    } finally {
      setBusy(false);
    }
  };

  const handleProfileSave = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    setBusy(true);
    const res = await client.updateProfile({ displayName: editName });
    setBusy(false);
    if (!res.ok) setErrorMsg(res.error ?? 'Could not update profile.');
    else {
      setStatusMsg('Profile updated cleanly.');
      if (client.getSnapshot().account?.displayName) {
        onCallsignSynced?.(client.getSnapshot().account!.displayName);
      }
    }
  };

  const handleExport = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    const res = await client.downloadDsarExport();
    if (!res.ok) {
      setErrorMsg(res.error);
      return;
    }
    const jsonStr = JSON.stringify(res.bundle, null, 2);
    setExportPreview(jsonStr);
    try {
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `fortress-battle-export-${res.bundle.account.accountId}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      // Headless fallback still renders JSON preview
    }
    setStatusMsg('Your GDPR / CCPA personal data archive has been generated.');
  };

  const handleDeleteAccount = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    const res = await client.requestAccountDeletion(deletePhrase, false);
    if (!res.ok) {
      setErrorMsg(res.error ?? 'Could not process deletion.');
      return;
    }
    setDeletePhrase('');
    setStatusMsg(res.message ?? 'Account scheduled for permanent deletion.');
  };

  const handleSubmitAppeal = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    const res = await client.submitFairPlayAppeal(appealReportId, appealText);
    if (!res.ok) setErrorMsg(res.error ?? 'Could not submit appeal.');
    else {
      setAppealText('');
      setStatusMsg('Human review appeal submitted under GDPR Art. 22 (14-day SLA).');
      const fp = await client.fetchFairPlayStanding();
      setFairPlay(fp);
    }
  };

  const handleOpenMyBattleRecap = async (matchId: string) => {
    setLoadingBattleId(matchId);
    setErrorMsg(null);
    const localHit = findLocalBattleRecap(matchId);
    const cloudRes = await client.fetchMyBattleReview(matchId);
    setLoadingBattleId(null);
    if (cloudRes.ok) {
      setSelectedBattle(cloudRes.data);
      return;
    }
    if (localHit) {
      setSelectedBattle(localHit);
      return;
    }
    setErrorMsg(cloudRes.error ?? 'Could not load battle recap.');
  };

  // Merge cloud match history with any locally cached offline recaps not yet synced
  const mergedMatches: MatchHistoryRecord[] = (() => {
    const byId = new Map<string, MatchHistoryRecord>();
    for (const m of matches) byId.set(m.matchId, m);
    for (const loc of listLocalBattleRecaps()) {
      if (!byId.has(loc.matchId)) {
        byId.set(loc.matchId, {
          matchId: loc.matchId,
          mode: loc.mode,
          mapId: loc.mapId,
          seed: loc.seed,
          winnerTeam: loc.winnerTeam,
          playerTeam: loc.playerTeam,
          won: loc.won,
          turns: loc.turns,
          damageDealt: loc.damageDealt,
          shotsFired: loc.shotsFired,
          shotsHit: loc.shotsHit,
          pitfallKills: loc.pitfallKills,
          elementalReactions: loc.elementalReactions,
          highAngleHits: loc.highAngleHits,
          weaponId: loc.weaponId,
          finalStateHash: loc.finalStateHash,
          durationSec: loc.durationSec,
          createdAt: loc.createdAt,
          avgFps: loc.performance?.avgFps ?? null,
          p95FrameMs: loc.performance?.p95FrameMs ?? null,
          perfGrade: loc.performance?.grade ?? null,
          hasRecap: Boolean(loc.recap),
        });
      }
    }
    return Array.from(byId.values()).sort((a, b) => b.createdAt - a.createdAt);
  })();

  const acc = snap.account;

  return (
    <div className="royal-screen" data-testid="account-stats-view">
      <img src={PAGE_BACKDROPS.account} alt="" aria-hidden="true" className="royal-screen-backdrop" />
      <div className="royal-screen-vignette" />

      {/* Header */}
      <header className="royal-header">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            data-testid="account-back-btn"
            className="royal-btn-brass !min-h-[38px] text-xs"
          >
            <ArrowLeft className="h-4 w-4" />
            Back
          </button>
          <div>
            <h1 className="royal-title text-base sm:text-xl">Royal Account, Stats &amp; Privacy</h1>
            <p className="text-[11px] font-semibold text-[#cfe5f8]">
              {acc
                ? `${acc.displayName}#${acc.discriminator} • ${
                    acc.accountType === 'registered'
                      ? acc.emailVerified
                        ? 'Verified Account'
                        : 'Registered (Unverified Email)'
                      : 'Guest Session'
                  }${acc.isChildSafeMode ? ' • Kid-Safe Mode (<13)' : ''}`
                : 'Offline Mode — Connect server for cloud sync'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {acc?.isAdmin && onOpenAdminAnalytics && (
            <button
              type="button"
              onClick={onOpenAdminAnalytics}
              data-testid="account-admin-analytics-btn"
              className="royal-btn-emerald !min-h-[36px] text-xs"
            >
              <BarChart3 className="h-3.5 w-3.5" />
              Admin Console
            </button>
          )}
          {snap.gpcDetected && (
            <span className="royal-seal-green" data-testid="account-gpc-badge">
              <Shield className="h-3.5 w-3.5" /> GPC Honored
            </span>
          )}
          <button
            type="button"
            onClick={() => onOpenLegal('privacy')}
            className="royal-btn-brass !min-h-[36px] text-xs"
          >
            <FileText className="h-3.5 w-3.5" />
            Legal Center
          </button>
        </div>
      </header>

      {/* Main Content */}
      <div className="relative z-10 mx-auto flex w-full max-w-5xl flex-1 flex-col gap-4 overflow-y-auto p-4 sm:p-5">
        {/* Tabs */}
        <div className="flex flex-wrap gap-2" role="tablist">
          {(
            [
              ['account', 'Account & Login', User],
              ['stats', 'Career Stats & Ranks', BarChart3],
              ['fairplay', 'Fair Play & Anti-Cheat', ShieldAlert],
              ['privacy', 'Privacy & Data (GDPR / US)', Shield],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => {
                setTab(id);
                setErrorMsg(null);
                setStatusMsg(null);
              }}
              data-testid={`account-tab-${id}`}
              className={tab === id ? 'royal-btn-sapphire text-xs' : 'royal-btn-parchment text-xs font-extrabold'}
            >
              <Icon className="h-4 w-4" />
              {label}
            </button>
          ))}
        </div>

        {statusMsg && (
          <div
            className="flex items-center gap-2 rounded-xl border-2 border-[#4ee89d] bg-[#0a3c29]/95 px-3.5 py-2.5 text-xs font-bold text-[#d4ffea]"
            data-testid="account-status-banner"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#5cf2a4]" />
            {statusMsg}
          </div>
        )}
        {errorMsg && (
          <div
            className="rounded-xl border-2 border-[#ff7366] bg-[#4b1214]/95 px-3.5 py-2.5 text-xs font-bold text-[#ffe1de]"
            data-testid="account-error-banner"
          >
            {errorMsg}
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB 1: ACCOUNT & LOGIN                                            */}
        {/* ================================================================= */}
        {tab === 'account' && (
          <div className="grid gap-4 md:grid-cols-2">
            {/* Left: Login / Register / Account Upgrade */}
            <div className="royal-parchment space-y-3 p-4">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-2 font-royal text-base font-black text-[#ffe694]">
                  <KeyRound className="h-4 w-4 text-[#ffd262]" />
                  {acc?.accountType === 'registered' ? 'Registered Royal Account' : 'Save Progress & Sign In'}
                </h2>
                {acc?.accountType !== 'registered' && (
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => setAuthMode('register')}
                      data-testid="auth-switch-register"
                      className={`rounded-md border px-2.5 py-1 text-[11px] font-extrabold ${
                        authMode === 'register'
                          ? 'border-[#7ce3ff] bg-[#1562d1] text-white'
                          : 'border-[#e0ae46]/50 bg-[#0b1c38] text-[#bfd4ee]'
                      }`}
                    >
                      Register
                    </button>
                    <button
                      type="button"
                      onClick={() => setAuthMode('login')}
                      data-testid="auth-switch-login"
                      className={`rounded-md border px-2.5 py-1 text-[11px] font-extrabold ${
                        authMode === 'login'
                          ? 'border-[#7ce3ff] bg-[#1562d1] text-white'
                          : 'border-[#e0ae46]/50 bg-[#0b1c38] text-[#bfd4ee]'
                      }`}
                    >
                      Sign In
                    </button>
                  </div>
                )}
              </div>

              {acc?.accountType === 'registered' && authMode !== 'reset' ? (
                <div className="space-y-3 text-xs">
                  <div className="royal-parchment-inset space-y-1.5 p-3 text-[#dbe9f8]">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong className="text-[#ffe494]">Email:</strong> {acc.email}
                      {acc.emailVerified ? (
                        <span
                          className="rounded-md border border-[#4ee89d] bg-[#0a3c29] px-1.5 py-0.5 text-[10px] font-extrabold text-[#8bffc4]"
                          data-testid="email-verified-badge"
                        >
                          Verified
                        </span>
                      ) : (
                        <span
                          className="rounded-md border border-[#f5b74a] bg-[#3d2909] px-1.5 py-0.5 text-[10px] font-extrabold text-[#ffe09a]"
                          data-testid="email-unverified-badge"
                        >
                          Pending Verification
                        </span>
                      )}
                    </div>
                    <div>
                      <strong className="text-[#ffe494]">Account ID:</strong>{' '}
                      <span className="font-mono text-[#8de2ff]">{acc.accountId}</span>
                    </div>
                    <div>
                      <strong className="text-[#ffe494]">Age Tier:</strong> {acc.ageTier} •{' '}
                      <strong className="text-[#ffe494]">Region:</strong> {acc.jurisdiction} ({acc.countryCode})
                    </div>
                  </div>
                  {!acc.emailVerified && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#f5b74a]/60 bg-[#3d2909]/70 px-3 py-2 text-[11px] text-[#ffe8b5]">
                      <span>Verify your email to secure password recovery.</span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleResendVerification()}
                        data-testid="resend-verification-btn"
                        className="royal-btn-brass !min-h-[30px] text-[11px]"
                      >
                        <Mail className="h-3.5 w-3.5" />
                        Resend Verification
                      </button>
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void client.logout()}
                      data-testid="auth-logout-btn"
                      className="royal-btn-crimson !min-h-[38px] text-xs"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Sign Out
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const r = await client.logoutOtherDevices();
                        if (r.ok) setStatusMsg('All other device sessions revoked.');
                      }}
                      className="royal-btn-brass !min-h-[38px] text-xs"
                    >
                      Sign Out Other Devices
                    </button>
                  </div>
                </div>
              ) : acc?.isChildSafeMode ? (
                <div className="royal-parchment-inset space-y-2 p-3 text-xs">
                  <p className="font-extrabold text-[#5cf2a4]">COPPA Kid-Safe Guest Mode Active</p>
                  <p className="text-[#bfd4ee]">
                    Email registration and public personal info collection are automatically disabled
                    for players under 13 without Verifiable Parental Consent.
                  </p>
                </div>
              ) : (
                <form onSubmit={handleAuthSubmit} className="space-y-2.5 text-xs">
                  {authMode === 'register' && (
                    <label className="block space-y-1 font-bold text-[#c7dcf2]">
                      <span>Commander Callsign</span>
                      <input
                        type="text"
                        value={regName}
                        onChange={(e) => setRegName(e.target.value)}
                        maxLength={18}
                        data-testid="auth-displayname-input"
                        className="royal-input w-full px-3 py-2"
                        required
                      />
                    </label>
                  )}
                  {authMode !== 'reset' && (
                    <label className="block space-y-1 font-bold text-[#c7dcf2]">
                      <span>Email Address</span>
                      <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        data-testid="auth-email-input"
                        className="royal-input w-full px-3 py-2"
                        placeholder="commander@kingdom.com"
                        required
                      />
                    </label>
                  )}
                  {authMode !== 'forgot' && (
                    <label className="block space-y-1 font-bold text-[#c7dcf2]">
                      <span>{authMode === 'reset' ? 'New Password (8+ characters)' : 'Password (8+ characters)'}</span>
                      <input
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        minLength={8}
                        data-testid="auth-password-input"
                        className="royal-input w-full px-3 py-2"
                        required
                      />
                    </label>
                  )}
                  {authMode === 'reset' && (
                    <label className="block space-y-1 font-bold text-[#c7dcf2]">
                      <span>Confirm New Password</span>
                      <input
                        type="password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        minLength={8}
                        data-testid="auth-confirm-password-input"
                        className="royal-input w-full px-3 py-2"
                        required
                      />
                    </label>
                  )}
                  {authMode === 'login' && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          setErrorMsg(null);
                          setStatusMsg(null);
                          setAuthMode('forgot');
                        }}
                        data-testid="auth-forgot-link"
                        className="text-[11px] font-bold text-[#8de2ff] underline hover:text-white"
                      >
                        Forgot password?
                      </button>
                    </div>
                  )}
                  {authMode === 'forgot' && (
                    <p className="text-[11px] text-[#bfd4ee]">
                      Enter your registered email and we&apos;ll send a single-use reset link valid for 30 minutes.
                    </p>
                  )}

                  {authMode === 'register' && !snap.ageGateCompleted && (
                    <div className="grid grid-cols-2 gap-2">
                      <label className="space-y-1 font-bold text-[#c7dcf2]">
                        <span>Birth Month</span>
                        <select
                          value={birthMonth}
                          onChange={(e) => setBirthMonth(e.target.value)}
                          data-testid="auth-birth-month"
                          className="royal-input w-full px-2 py-2"
                          required
                        >
                          <option value="">Month...</option>
                          {Array.from({ length: 12 }, (_, i) => (
                            <option key={i + 1} value={i + 1}>
                              {i + 1}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="space-y-1 font-bold text-[#c7dcf2]">
                        <span>Birth Year</span>
                        <select
                          value={birthYear}
                          onChange={(e) => setBirthYear(e.target.value)}
                          data-testid="auth-birth-year"
                          className="royal-input w-full px-2 py-2"
                          required
                        >
                          <option value="">Year...</option>
                          {years.map((y) => (
                            <option key={y} value={y}>
                              {y}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  )}

                  {authMode === 'register' && (
                    <div className="space-y-1.5 pt-1 text-[11px] text-[#dbe9f8]">
                      <label className="flex cursor-pointer items-start gap-2">
                        <input
                          type="checkbox"
                          checked={acceptTerms}
                          onChange={(e) => setAcceptTerms(e.target.checked)}
                          data-testid="auth-accept-terms"
                          className="mt-0.5 accent-[#2897ff]"
                        />
                        <span>
                          I agree to the{' '}
                          <button
                            type="button"
                            onClick={() => onOpenLegal('terms')}
                            className="font-extrabold text-[#ffe48c] underline hover:text-white"
                          >
                            Terms of Service &amp; EULA
                          </button>
                        </span>
                      </label>
                      <label className="flex cursor-pointer items-start gap-2">
                        <input
                          type="checkbox"
                          checked={acceptPrivacy}
                          onChange={(e) => setAcceptPrivacy(e.target.checked)}
                          data-testid="auth-accept-privacy"
                          className="mt-0.5 accent-[#2897ff]"
                        />
                        <span>
                          I have read the{' '}
                          <button
                            type="button"
                            onClick={() => onOpenLegal('privacy')}
                            className="font-extrabold text-[#ffe48c] underline hover:text-white"
                          >
                            Privacy Policy (GDPR &amp; US Privacy)
                          </button>
                        </span>
                      </label>
                    </div>
                  )}

                  {(authMode === 'register' || authMode === 'forgot') && (
                    <TurnstileWidget
                      onToken={setTurnstileToken}
                      resetSignal={turnstileReset}
                    />
                  )}

                  <button
                    type="submit"
                    disabled={busy}
                    data-testid="auth-submit-btn"
                    className="royal-btn-emerald w-full text-xs"
                  >
                    {busy
                      ? 'Submitting...'
                      : authMode === 'register'
                        ? 'Create / Upgrade Royal Account'
                        : authMode === 'login'
                          ? 'Sign In'
                          : authMode === 'forgot'
                            ? 'Send Password Reset Link'
                            : 'Save New Password'}
                  </button>
                </form>
              )}
            </div>

            {/* Right: Profile Settings & Active Sessions */}
            <div className="space-y-4">
              <div className="royal-parchment space-y-3 p-4 text-xs">
                <h2 className="font-royal text-base font-black text-[#ffe694]">
                  Commander Profile &amp; Preferences
                </h2>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    disabled={Boolean(acc?.isChildSafeMode)}
                    maxLength={18}
                    data-testid="profile-name-input"
                    className="royal-input flex-1 px-3 py-2 font-bold"
                  />
                  <button
                    type="button"
                    disabled={busy || Boolean(acc?.isChildSafeMode)}
                    onClick={handleProfileSave}
                    data-testid="profile-save-btn"
                    className="royal-btn-sapphire !min-h-[38px] text-xs"
                  >
                    Save
                  </button>
                </div>

                <label className="flex cursor-pointer items-center justify-between rounded-lg border border-[#e0ae46]/45 bg-[#091832] px-3 py-2 text-[#eef5ff]">
                  <span className="font-bold">Emotes-Only Chat (Hide Free-Text)</span>
                  <input
                    type="checkbox"
                    checked={acc?.chatMode === 'emotes_only'}
                    disabled={Boolean(acc?.isChildSafeMode)}
                    onChange={(e) =>
                      void client.updateProfile({
                        chatMode: e.target.checked ? 'emotes_only' : 'everyone',
                      })
                    }
                    className="accent-[#2897ff]"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between rounded-lg border border-[#e0ae46]/45 bg-[#091832] px-3 py-2 text-[#eef5ff]">
                  <span className="font-bold">Hide Me from Public Leaderboards</span>
                  <input
                    type="checkbox"
                    checked={Boolean(acc?.leaderboardOptOut)}
                    disabled={Boolean(acc?.isChildSafeMode)}
                    onChange={(e) =>
                      void client.updateProfile({ leaderboardOptOut: e.target.checked })
                    }
                    className="accent-[#2897ff]"
                  />
                </label>
              </div>

              <div className="royal-parchment space-y-2 p-4 text-xs">
                <h3 className="font-royal text-sm font-black text-[#ffe694]">
                  Active Sessions ({snap.sessions.length})
                </h3>
                {snap.sessions.length === 0 ? (
                  <p className="text-[#9cb6d4]">Session list available once connected to server.</p>
                ) : (
                  <div className="space-y-1.5">
                    {snap.sessions.map((s) => (
                      <div
                        key={s.sessionId}
                        className="flex items-center justify-between rounded-lg border border-[#e0ae46]/40 bg-[#08162d] px-2.5 py-1.5"
                      >
                        <div>
                          <div className="font-bold text-[#f4f8ff]">
                            {s.deviceLabel}{' '}
                            {s.current && (
                              <span className="rounded bg-[#0d7a51] px-1.5 py-0.5 text-[10px] text-white">
                                Current
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-[#9cb6d4]">
                            Started {new Date(s.createdAt).toLocaleDateString()}
                          </div>
                        </div>
                        <span className="font-mono text-[10px] text-[#9cb6d4]">
                          {s.sessionId.slice(0, 10)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB 2: CAREER STATS, WEAPON MASTERY & GLOBAL LEADERBOARD          */}
        {/* ================================================================= */}
        {tab === 'stats' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {(
                [
                  [
                    'Rank & MMR',
                    `${career?.rankTier ?? 'Recruit Squire'} (${career?.mmr ?? 1000})`,
                    'is-sapphire',
                    'text-[#72e6ff]',
                  ],
                  [
                    'Win Rate',
                    `${career?.winRatePct ?? 0}% (${career?.wins ?? 0}W / ${career?.losses ?? 0}L)`,
                    '',
                    'text-[#5cf2a4]',
                  ],
                  [
                    'Shot Accuracy',
                    `${career?.accuracyPct ?? 0}% (${career?.shotsHit ?? 0}/${career?.shotsFired ?? 0})`,
                    'is-sapphire',
                    'text-[#7ee3ff]',
                  ],
                  [
                    'Total Damage',
                    `${(career?.totalDamage ?? 0).toLocaleString()} (Avg ${career?.avgDamagePerMatch ?? 0})`,
                    '',
                    'text-[#ff9b8f]',
                  ],
                  ['Pitfall KOs', String(career?.pitfallKills ?? 0), '', 'text-[#e5a8ff]'],
                  ['High-Angle Hits', String(career?.highAngleHits ?? 0), 'is-sapphire', 'text-[#64e8ff]'],
                  ['Elemental Combos', String(career?.elementalReactions ?? 0), '', 'text-[#ffd369]'],
                  [
                    'Boss Clears / Streak',
                    `${career?.bossClears ?? 0} / ${career?.bestStreak ?? 0}`,
                    '',
                    'text-[#ffe694]',
                  ],
                ] as const
              ).map(([label, val, variantClass, valColor]) => (
                <div key={label} className={`royal-stat-plaque ${variantClass} !py-3.5 text-center`}>
                  <RoyalLaurelWreath
                    side="left"
                    className={`absolute left-1.5 top-1/2 h-11 w-6 -translate-y-1/2 ${
                      variantClass ? 'text-[#3ca6f5]/40' : 'text-[#4e6a99]/35'
                    }`}
                  />
                  <RoyalLaurelWreath
                    side="right"
                    className={`absolute right-1.5 top-1/2 h-11 w-6 -translate-y-1/2 ${
                      variantClass ? 'text-[#3ca6f5]/40' : 'text-[#4e6a99]/35'
                    }`}
                  />
                  <div className="relative z-10 text-[10px] font-extrabold uppercase tracking-wider text-[#b7d1ee]">
                    {label}
                  </div>
                  <div className={`relative z-10 mt-1 font-royal text-sm font-black ${valColor}`}>
                    {val}
                  </div>
                </div>
              ))}
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              {/* Recent Match History & Battle Recaps */}
              <div className="royal-card-sapphire space-y-2.5 p-4 text-xs">
                <h3 className="flex items-center gap-1.5 font-royal text-sm font-black text-[#8ce8ff]">
                  <Award className="h-4 w-4 text-[#72e6ff]" />
                  Recent Battles &amp; Recaps ({mergedMatches.length})
                </h3>
                {mergedMatches.length === 0 ? (
                  <p className="text-[#9cb6d4]">
                    Complete a skirmish, Boss Raid, or PvP match to record career statistics,
                    performance metrics, and full battle recaps.
                  </p>
                ) : (
                  <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
                    {mergedMatches.map((m) => (
                      <div
                        key={m.matchId}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#e0ae46]/40 bg-[#08162d] px-2.5 py-2"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5 font-extrabold text-[#f4f8ff]">
                            <span className={m.won ? 'text-[#5cf2a4]' : 'text-[#ff7d6b]'}>
                              {m.won ? 'VICTORY' : 'DEFEAT'}
                            </span>
                            <span>
                              • {m.mode.replace(/_/g, ' ')} ({m.mapId.replace(/_/g, ' ')})
                            </span>
                            {m.avgFps != null && (
                              <span className="rounded border border-[#5cf2a4]/40 bg-[#0a3c29] px-1.5 py-0.5 font-mono text-[9px] font-black text-[#8effca]">
                                {Math.round(m.avgFps)} FPS{m.perfGrade ? ` · ${m.perfGrade}` : ''}
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[10px] text-[#9cb6d4]">
                            <span className="inline-flex items-center gap-1 font-mono text-[#ffe799]">
                              <Clock className="h-3 w-3" />
                              {formatDurationSec(m.durationSec)}
                            </span>
                            <span>• {m.damageDealt} DMG</span>
                            <span>• {m.turns} turns</span>
                            <span>• {new Date(m.createdAt).toLocaleDateString()}</span>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={loadingBattleId === m.matchId}
                          onClick={() => void handleOpenMyBattleRecap(m.matchId)}
                          data-testid={`my-battle-recap-${m.matchId}`}
                          className="royal-btn-sapphire !min-h-[30px] shrink-0 px-2.5 text-[10px] uppercase"
                        >
                          <Eye className="h-3 w-3" />
                          {loadingBattleId === m.matchId ? '...' : 'Recap'}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Global MMR Leaderboard */}
              <div className="royal-card-gold space-y-2.5 p-4 text-xs">
                <h3 className="flex items-center gap-1.5 font-royal text-sm font-black text-[#ffe694]">
                  <Trophy className="h-4 w-4 text-[#ffd262]" />
                  Global Royal Leaderboard
                </h3>
                {leaderboard.length === 0 ? (
                  <p className="text-[#9cb6d4]">No ranked commanders recorded yet.</p>
                ) : (
                  <div className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
                    {leaderboard.map((row) => (
                      <div
                        key={row.accountId}
                        className="flex items-center justify-between rounded-lg border border-[#e0ae46]/40 bg-[#08162d] px-2.5 py-1.5"
                      >
                        <div className="flex items-center gap-2">
                          <span className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-[#e6b348] bg-[#16315e] font-mono text-[11px] font-black text-[#ffe390]">
                            {row.rank}
                          </span>
                          <div>
                            <div className="font-extrabold text-[#f7faff]">
                              {row.displayName}
                              <span className="text-[10px] text-[#9cb6d4]">#{row.discriminator}</span>
                            </div>
                            <div className="text-[10px] text-[#9cb6d4]">{row.rankTier}</div>
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="font-mono font-black text-[#ffe27a]">{row.mmr} MMR</div>
                          <div className="text-[10px] text-[#7ce3ff]">{row.winRatePct}% WR</div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB 3: FAIR PLAY & ANTI-CHEAT (GDPR ART. 22 HUMAN APPEALS)        */}
        {/* ================================================================= */}
        {tab === 'fairplay' && (
          <div className="grid gap-4 md:grid-cols-2">
            <div className="royal-parchment space-y-3 p-4 text-xs">
              <h2 className="font-royal text-base font-black text-[#ffe694]">
                Fair Play &amp; Anti-Cheat Standing
              </h2>
              <div className="royal-parchment-inset space-y-1.5 p-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#bfd4ee]">Account Standing:</span>
                  <span className="rounded bg-[#0d7a51] px-2 py-0.5 font-extrabold uppercase text-white">
                    {fairPlay?.standing ?? 'good'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#bfd4ee]">Rolling Anomaly Risk Score:</span>
                  <span className="font-mono font-black text-[#ffe594]">{fairPlay?.rollingRiskScore ?? 0}</span>
                </div>
              </div>
              <p className="leading-relaxed text-[#c6dcf2]">
                Fortress Battle runs server-authoritative 60 Hz physics, single-use WebSocket auth
                tickets, rate limiting, and post-match statistical aimbot checks without invasive
                kernel drivers. Under <strong className="text-[#ffe494]">GDPR Article 22</strong>, permanent bans always require
                human review and may be appealed directly below.
              </p>
              <button
                type="button"
                onClick={() => onOpenLegal('fairPlay')}
                className="royal-btn-parchment !min-h-[36px] text-xs font-extrabold"
              >
                Read Fair Play &amp; Anti-Cheat Policy
              </button>
            </div>

            <div className="royal-parchment space-y-3 p-4 text-xs">
              <h3 className="font-royal text-sm font-black text-[#ffe694]">
                Automated Flags &amp; Human Review Appeals
              </h3>
              {!fairPlay || fairPlay.reports.length === 0 ? (
                <p className="font-bold text-[#5cf2a4]">
                  Clean record — zero anti-cheat flags on your account.
                </p>
              ) : (
                <form onSubmit={handleSubmitAppeal} className="space-y-2">
                  <select
                    value={appealReportId}
                    onChange={(e) => setAppealReportId(e.target.value)}
                    className="royal-input w-full px-2.5 py-2"
                  >
                    {fairPlay.reports.map((r) => (
                      <option key={r.reportId} value={r.reportId}>
                        Match {r.matchId} • Risk {r.riskScore} ({r.appealStatus})
                      </option>
                    ))}
                  </select>
                  <textarea
                    value={appealText}
                    onChange={(e) => setAppealText(e.target.value)}
                    rows={3}
                    placeholder="Explain why you request human review of this flag..."
                    className="royal-input w-full p-2.5"
                    required
                  />
                  <button type="submit" className="royal-btn-sapphire !min-h-[38px] text-xs">
                    Submit Human Review Appeal
                  </button>
                </form>
              )}
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB 4: PRIVACY, RGPD / GDPR & UNITED STATES RIGHTS (DSAR)         */}
        {/* ================================================================= */}
        {tab === 'privacy' && (
          <div className="grid gap-4 md:grid-cols-2">
            <div className="royal-parchment space-y-3 p-4 text-xs">
              <h2 className="font-royal text-base font-black text-[#ffe694]">
                Your Privacy Choices (RGPD &amp; US States)
              </h2>

              <div className="royal-parchment-inset space-y-1 p-3 text-[#dbe9f8]">
                <div>
                  <strong className="text-[#ffe494]">Detected Regime:</strong> {snap.privacyContext.jurisdiction} (
                  {snap.privacyContext.countryCode})
                </div>
                <div>
                  <strong className="text-[#ffe494]">Global Privacy Control (GPC):</strong>{' '}
                  {snap.gpcDetected ? 'Detected & Honored (Opted Out)' : 'Not Sent by Browser'}
                </div>
                <div className="flex items-center justify-between pt-1">
                  <span>
                    <strong className="text-[#ffe494]">Age Bracket:</strong> {acc?.ageTier ?? 'Not Verified'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowAgeGate(true)}
                    data-testid="privacy-open-age-gate-btn"
                    className="royal-btn-brass !min-h-[28px] px-2.5 py-0.5 text-[11px]"
                  >
                    Verify Age
                  </button>
                </div>
              </div>

              <label className="flex cursor-pointer items-center justify-between rounded-lg border border-[#e0ae46]/45 bg-[#091832] px-3 py-2 text-[#eef5ff]">
                <span>
                  <strong className="block text-[#ffe594]">Optional Product Analytics</strong>
                  <span className="text-[10px] text-[#9cb6d4]">
                    Pseudonymous UX &amp; balance telemetry (Zero PII).
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={snap.consent.analytics}
                  disabled={snap.isChildSafeMode || snap.gpcDetected}
                  onChange={(e) =>
                    void client.saveConsent({
                      analytics: e.target.checked,
                      doNotSellOrShare: !e.target.checked,
                    })
                  }
                  data-testid="privacy-toggle-analytics"
                  className="accent-[#2897ff]"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between rounded-lg border border-[#e0ae46]/45 bg-[#091832] px-3 py-2 text-[#eef5ff]">
                <span>
                  <strong className="block text-[#ffe594]">Do Not Sell or Share My Personal Info (US CCPA)</strong>
                  <span className="text-[10px] text-[#9cb6d4]">
                    Fortress Battle never sells data; keep enabled to block cross-context sharing.
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={snap.consent.doNotSellOrShare}
                  disabled={snap.isChildSafeMode || snap.gpcDetected}
                  onChange={(e) =>
                    void client.saveConsent({
                      doNotSellOrShare: e.target.checked,
                      analytics: e.target.checked ? false : snap.consent.analytics,
                    })
                  }
                  data-testid="privacy-toggle-dns"
                  className="accent-[#2897ff]"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between rounded-lg border border-[#e0ae46]/45 bg-[#091832] px-3 py-2 text-[#eef5ff]">
                <span>
                  <strong className="block text-[#ffe594]">Crash Diagnostics</strong>
                  <span className="text-[10px] text-[#9cb6d4]">
                    Anonymous error traces to stabilize mobile &amp; desktop play.
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={snap.consent.crashDiagnostics}
                  disabled={snap.isChildSafeMode}
                  onChange={(e) => void client.saveConsent({ crashDiagnostics: e.target.checked })}
                  className="accent-[#2897ff]"
                />
              </label>
            </div>

            {/* DSAR: Export & Erasure */}
            <div className="space-y-4">
              <div className="royal-parchment space-y-2.5 p-4 text-xs">
                <h3 className="flex items-center gap-1.5 font-royal text-sm font-black text-[#ffe694]">
                  <Download className="h-4 w-4 text-[#72e6ff]" />
                  Download My Data (GDPR Art. 15/20 &amp; CCPA)
                </h3>
                <p className="text-[#c6dcf2]">
                  Export a portable JSON archive of your profile, career stats, match history,
                  currency ledger, sessions, and consent receipts.
                </p>
                <button
                  type="button"
                  onClick={handleExport}
                  data-testid="dsar-export-btn"
                  className="royal-btn-sapphire !min-h-[38px] text-xs"
                >
                  <Download className="h-4 w-4" />
                  Download Personal Data (JSON)
                </button>
                {exportPreview && (
                  <pre
                    className="max-h-36 overflow-auto rounded-lg border border-[#e0ae46]/60 bg-[#061224] p-2 font-mono text-[10px] text-[#dff2ff]"
                    data-testid="dsar-export-preview"
                  >
                    {exportPreview.slice(0, 1200)}
                  </pre>
                )}
              </div>

              <div className="royal-parchment space-y-2.5 !border-[#ff7366]/80 p-4 text-xs">
                <h3 className="flex items-center gap-1.5 font-royal text-sm font-black text-[#ff9185]">
                  <Trash2 className="h-4 w-4" />
                  Delete My Account (GDPR Art. 17 &amp; CCPA)
                </h3>
                <p className="text-[#c6dcf2]">
                  Erases your personal info (email, sessions, analytics) after a 14-day grace
                  period. Historical matches become anonymized (&ldquo;Deleted Commander&rdquo;).
                  Type <strong className="text-[#ffe494]">DELETE</strong> to confirm.
                </p>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={deletePhrase}
                    onChange={(e) => setDeletePhrase(e.target.value)}
                    placeholder="Type DELETE"
                    data-testid="dsar-delete-input"
                    className="royal-input flex-1 px-3 py-2 font-mono font-bold"
                  />
                  <button
                    type="button"
                    onClick={handleDeleteAccount}
                    data-testid="dsar-delete-btn"
                    className="royal-btn-crimson !min-h-[38px] text-xs"
                  >
                    Delete
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {selectedBattle && (
        <BattleReviewModal
          battle={selectedBattle}
          onClose={() => setSelectedBattle(null)}
        />
      )}

      {showAgeGate && (
        <NeutralAgeGateModal
          onSubmit={async (y, m) => {
            const res = await client.submitAgeGate(y, m);
            if (res.ok) {
              setShowAgeGate(false);
              setStatusMsg(
                client.getSnapshot().isChildSafeMode
                  ? 'Kid-Safe Mode (<13) activated under COPPA protection.'
                  : 'Age bracket verified (raw birth date was not stored).',
              );
            }
            return res;
          }}
          onClose={() => setShowAgeGate(false)}
        />
      )}
    </div>
  );
};
