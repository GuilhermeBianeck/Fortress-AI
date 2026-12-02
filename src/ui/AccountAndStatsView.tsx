import React, { useEffect, useState, useSyncExternalStore } from 'react';
import {
  ArrowLeft,
  Award,
  BarChart3,
  CheckCircle2,
  Download,
  FileText,
  KeyRound,
  LogOut,
  Shield,
  ShieldAlert,
  Trash2,
  Trophy,
  User,
} from 'lucide-react';
import type {
  CareerStats,
  FairPlayStanding,
  LeaderboardEntry,
  MatchHistoryRecord,
  PolicyType,
} from '@shared/platformTypes';
import { battleArt } from '@sprites/battleArt';
import { getPlatformClient } from '../platform/platformClient';
import { NeutralAgeGateModal } from './PrivacyBannerAndAgeGate';

export type AccountTab = 'account' | 'stats' | 'fairplay' | 'privacy';

export interface AccountAndStatsViewProps {
  initialTab?: AccountTab;
  onBack: () => void;
  onOpenLegal: (policy: PolicyType) => void;
  onCallsignSynced?: (name: string) => void;
}

export const AccountAndStatsView: React.FC<AccountAndStatsViewProps> = ({
  initialTab = 'account',
  onBack,
  onOpenLegal,
  onCallsignSynced,
}) => {
  const client = getPlatformClient();
  const snap = useSyncExternalStore(client.subscribe, client.getSnapshot);

  const [tab, setTab] = useState<AccountTab>(initialTab);
  const [authMode, setAuthMode] = useState<'register' | 'login'>('register');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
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

  const currentYear = new Date().getUTCFullYear();
  const years: number[] = [];
  for (let y = currentYear; y >= 1920; y--) years.push(y);

  useEffect(() => {
    setEditName(snap.account?.displayName ?? '');
    if (snap.account?.displayName) setRegName(snap.account.displayName);
  }, [snap.account?.displayName]);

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
        });
        if (!res.ok) setErrorMsg(res.error ?? 'Registration failed.');
        else {
          setStatusMsg('Royal Account registered! Your progress and cosmetics are synced.');
          setPassword('');
          if (client.getSnapshot().account?.displayName) {
            onCallsignSynced?.(client.getSnapshot().account!.displayName);
          }
        }
      } else {
        const res = await client.login(email, password);
        if (!res.ok) setErrorMsg(res.error ?? 'Sign in failed.');
        else {
          setStatusMsg('Welcome back, Commander!');
          setPassword('');
          if (client.getSnapshot().account?.displayName) {
            onCallsignSynced?.(client.getSnapshot().account!.displayName);
          }
        }
      }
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
      a.download = `fortress-ai-export-${res.bundle.account.accountId}.json`;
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

  const acc = snap.account;

  return (
    <div className="royal-screen" data-testid="account-stats-view">
      <img src={battleArt.url('valley')} alt="" className="royal-screen-backdrop" />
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
                    acc.accountType === 'registered' ? 'Verified Account' : 'Guest Session'
                  }${acc.isChildSafeMode ? ' • Kid-Safe Mode (<13)' : ''}`
                : 'Offline Mode — Connect server for cloud sync'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
            className="flex items-center gap-2 rounded-lg border-2 border-[#1b8a5a] bg-[#e6faef] px-3.5 py-2.5 text-xs font-bold text-[#0c5335]"
            data-testid="account-status-banner"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {statusMsg}
          </div>
        )}
        {errorMsg && (
          <div
            className="rounded-lg border-2 border-[#c83226] bg-[#fee2e2] px-3.5 py-2.5 text-xs font-bold text-[#991b1b]"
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
                <h2 className="flex items-center gap-2 font-royal text-base font-black text-[#143a61]">
                  <KeyRound className="h-4 w-4 text-[#b1761d]" />
                  {acc?.accountType === 'registered' ? 'Registered Royal Account' : 'Save Progress & Sign In'}
                </h2>
                {acc?.accountType !== 'registered' && (
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => setAuthMode('register')}
                      data-testid="auth-switch-register"
                      className={`rounded px-2.5 py-1 text-[11px] font-extrabold ${
                        authMode === 'register'
                          ? 'bg-[#143d66] text-[#fff3ce]'
                          : 'bg-[#ead8ad] text-[#3a2a16]'
                      }`}
                    >
                      Register
                    </button>
                    <button
                      type="button"
                      onClick={() => setAuthMode('login')}
                      data-testid="auth-switch-login"
                      className={`rounded px-2.5 py-1 text-[11px] font-extrabold ${
                        authMode === 'login'
                          ? 'bg-[#143d66] text-[#fff3ce]'
                          : 'bg-[#ead8ad] text-[#3a2a16]'
                      }`}
                    >
                      Sign In
                    </button>
                  </div>
                )}
              </div>

              {acc?.accountType === 'registered' ? (
                <div className="space-y-3 text-xs">
                  <div className="royal-parchment-inset space-y-1 p-3">
                    <div>
                      <strong>Email:</strong> {acc.email}
                    </div>
                    <div>
                      <strong>Account ID:</strong> <span className="font-mono">{acc.accountId}</span>
                    </div>
                    <div>
                      <strong>Age Tier:</strong> {acc.ageTier} • <strong>Region:</strong>{' '}
                      {acc.jurisdiction} ({acc.countryCode})
                    </div>
                  </div>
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
                  <p className="font-extrabold text-[#12553c]">COPPA Kid-Safe Guest Mode Active</p>
                  <p className="text-[#4a3922]">
                    Email registration and public personal info collection are automatically disabled
                    for players under 13 without Verifiable Parental Consent.
                  </p>
                </div>
              ) : (
                <form onSubmit={handleAuthSubmit} className="space-y-2.5 text-xs">
                  {authMode === 'register' && (
                    <label className="block space-y-1 font-bold">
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
                  <label className="block space-y-1 font-bold">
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
                  <label className="block space-y-1 font-bold">
                    <span>Password (8+ characters)</span>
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

                  {authMode === 'register' && !snap.ageGateCompleted && (
                    <div className="grid grid-cols-2 gap-2">
                      <label className="space-y-1 font-bold">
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
                      <label className="space-y-1 font-bold">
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
                    <div className="space-y-1.5 pt-1 text-[11px]">
                      <label className="flex cursor-pointer items-start gap-2">
                        <input
                          type="checkbox"
                          checked={acceptTerms}
                          onChange={(e) => setAcceptTerms(e.target.checked)}
                          data-testid="auth-accept-terms"
                          className="mt-0.5 accent-[#155a92]"
                        />
                        <span>
                          I agree to the{' '}
                          <button
                            type="button"
                            onClick={() => onOpenLegal('terms')}
                            className="font-extrabold text-[#12568c] underline"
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
                          className="mt-0.5 accent-[#155a92]"
                        />
                        <span>
                          I have read the{' '}
                          <button
                            type="button"
                            onClick={() => onOpenLegal('privacy')}
                            className="font-extrabold text-[#12568c] underline"
                          >
                            Privacy Policy (GDPR &amp; US Privacy)
                          </button>
                        </span>
                      </label>
                    </div>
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
                        : 'Sign In'}
                  </button>
                </form>
              )}
            </div>

            {/* Right: Profile Settings & Active Sessions */}
            <div className="space-y-4">
              <div className="royal-parchment space-y-3 p-4 text-xs">
                <h2 className="font-royal text-base font-black text-[#143a61]">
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

                <label className="flex cursor-pointer items-center justify-between rounded border border-[#caa055] bg-[#f8ecd0] px-3 py-2">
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
                    className="accent-[#155a92]"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between rounded border border-[#caa055] bg-[#f8ecd0] px-3 py-2">
                  <span className="font-bold">Hide Me from Public Leaderboards</span>
                  <input
                    type="checkbox"
                    checked={Boolean(acc?.leaderboardOptOut)}
                    disabled={Boolean(acc?.isChildSafeMode)}
                    onChange={(e) =>
                      void client.updateProfile({ leaderboardOptOut: e.target.checked })
                    }
                    className="accent-[#155a92]"
                  />
                </label>
              </div>

              <div className="royal-parchment space-y-2 p-4 text-xs">
                <h3 className="font-royal text-sm font-black text-[#143a61]">
                  Active Sessions ({snap.sessions.length})
                </h3>
                {snap.sessions.length === 0 ? (
                  <p className="text-[#5e4a2d]">Session list available once connected to server.</p>
                ) : (
                  <div className="space-y-1.5">
                    {snap.sessions.map((s) => (
                      <div
                        key={s.sessionId}
                        className="flex items-center justify-between rounded border border-[#cfa75a] bg-[#fff9e8] px-2.5 py-1.5"
                      >
                        <div>
                          <div className="font-bold">
                            {s.deviceLabel}{' '}
                            {s.current && (
                              <span className="rounded bg-[#0d6a49] px-1.5 py-0.5 text-[10px] text-white">
                                Current
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-[#6a5333]">
                            Started {new Date(s.createdAt).toLocaleDateString()}
                          </div>
                        </div>
                        <span className="font-mono text-[10px] text-[#6b5434]">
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
              {[
                ['Rank & MMR', `${career?.rankTier ?? 'Recruit Squire'} (${career?.mmr ?? 1000})`],
                ['Win Rate', `${career?.winRatePct ?? 0}% (${career?.wins ?? 0}W / ${career?.losses ?? 0}L)`],
                ['Shot Accuracy', `${career?.accuracyPct ?? 0}% (${career?.shotsHit ?? 0}/${career?.shotsFired ?? 0})`],
                ['Total Damage', `${(career?.totalDamage ?? 0).toLocaleString()} (Avg ${career?.avgDamagePerMatch ?? 0})`],
                ['Pitfall KOs', String(career?.pitfallKills ?? 0)],
                ['High-Angle Hits', String(career?.highAngleHits ?? 0)],
                ['Elemental Combos', String(career?.elementalReactions ?? 0)],
                ['Boss Clears / Best Streak', `${career?.bossClears ?? 0} / ${career?.bestStreak ?? 0}`],
              ].map(([label, val]) => (
                <div key={label} className="royal-parchment p-3 text-center">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#6e5229]">
                    {label}
                  </div>
                  <div className="mt-1 font-royal text-sm font-black text-[#12395f]">{val}</div>
                </div>
              ))}
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              {/* Recent Match History */}
              <div className="royal-parchment space-y-2 p-4 text-xs">
                <h3 className="flex items-center gap-1.5 font-royal text-sm font-black text-[#143a61]">
                  <Award className="h-4 w-4 text-[#b3741c]" />
                  Recent Match History ({matches.length})
                </h3>
                {matches.length === 0 ? (
                  <p className="text-[#5e4a2d]">
                    Complete a skirmish, Boss Raid, or PvP match to record career statistics and
                    deterministic replays.
                  </p>
                ) : (
                  <div className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
                    {matches.map((m) => (
                      <div
                        key={m.matchId}
                        className="flex items-center justify-between rounded border border-[#cda354] bg-[#fff9e8] px-2.5 py-2"
                      >
                        <div>
                          <div className="font-extrabold">
                            <span className={m.won ? 'text-[#0d6d46]' : 'text-[#a3221a]'}>
                              {m.won ? 'VICTORY' : 'DEFEAT'}
                            </span>{' '}
                            • {m.mode.replace('_', ' ')} ({m.mapId.replace(/_/g, ' ')})
                          </div>
                          <div className="text-[10px] text-[#665031]">
                            {m.damageDealt} DMG • {m.turns} turns • Hash{' '}
                            <span className="font-mono">{m.finalStateHash.slice(0, 8)}</span>
                          </div>
                        </div>
                        <span className="text-[10px] font-bold text-[#755a34]">
                          {new Date(m.createdAt).toLocaleDateString()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Global MMR Leaderboard */}
              <div className="royal-parchment space-y-2 p-4 text-xs">
                <h3 className="flex items-center gap-1.5 font-royal text-sm font-black text-[#143a61]">
                  <Trophy className="h-4 w-4 text-[#c2831a]" />
                  Global Royal Leaderboard
                </h3>
                {leaderboard.length === 0 ? (
                  <p className="text-[#5e4a2d]">No ranked commanders recorded yet.</p>
                ) : (
                  <div className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
                    {leaderboard.map((row) => (
                      <div
                        key={row.accountId}
                        className="flex items-center justify-between rounded border border-[#cda354] bg-[#fff9e8] px-2.5 py-1.5"
                      >
                        <div className="flex items-center gap-2">
                          <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#153e68] font-mono text-[11px] font-black text-[#ffe390]">
                            {row.rank}
                          </span>
                          <div>
                            <div className="font-extrabold">
                              {row.displayName}
                              <span className="text-[10px] text-[#7a603b]">#{row.discriminator}</span>
                            </div>
                            <div className="text-[10px] text-[#654f31]">{row.rankTier}</div>
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="font-mono font-black text-[#123d69]">{row.mmr} MMR</div>
                          <div className="text-[10px] text-[#654f31]">{row.winRatePct}% WR</div>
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
              <h2 className="font-royal text-base font-black text-[#143a61]">
                Fair Play &amp; Anti-Cheat Standing
              </h2>
              <div className="royal-parchment-inset space-y-1.5 p-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold">Account Standing:</span>
                  <span className="rounded bg-[#0d6a49] px-2 py-0.5 font-extrabold uppercase text-white">
                    {fairPlay?.standing ?? 'good'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-bold">Rolling Anomaly Risk Score:</span>
                  <span className="font-mono font-black">{fairPlay?.rollingRiskScore ?? 0}</span>
                </div>
              </div>
              <p className="leading-relaxed text-[#4b381e]">
                Fortress AI runs server-authoritative 60 Hz physics, single-use WebSocket auth
                tickets, rate limiting, and post-match statistical aimbot checks without invasive
                kernel drivers. Under <strong>GDPR Article 22</strong>, permanent bans always require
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
              <h3 className="font-royal text-sm font-black text-[#143a61]">
                Automated Flags &amp; Human Review Appeals
              </h3>
              {!fairPlay || fairPlay.reports.length === 0 ? (
                <p className="text-[#0e6b48] font-bold">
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
              <h2 className="font-royal text-base font-black text-[#143a61]">
                Your Privacy Choices (RGPD &amp; US States)
              </h2>

              <div className="royal-parchment-inset space-y-1 p-3">
                <div>
                  <strong>Detected Regime:</strong> {snap.privacyContext.jurisdiction} (
                  {snap.privacyContext.countryCode})
                </div>
                <div>
                  <strong>Global Privacy Control (GPC):</strong>{' '}
                  {snap.gpcDetected ? 'Detected & Honored (Opted Out)' : 'Not Sent by Browser'}
                </div>
                <div className="flex items-center justify-between pt-1">
                  <span>
                    <strong>Age Bracket:</strong> {acc?.ageTier ?? 'Not Verified'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowAgeGate(true)}
                    data-testid="privacy-open-age-gate-btn"
                    className="rounded border border-[#b48330] bg-[#fff8e0] px-2 py-0.5 text-[11px] font-extrabold text-[#153e68] hover:bg-[#f2dfb0]"
                  >
                    Verify Age
                  </button>
                </div>
              </div>

              <label className="flex cursor-pointer items-center justify-between rounded border border-[#caa055] bg-[#f8ecd0] px-3 py-2">
                <span>
                  <strong className="block">Optional Product Analytics</strong>
                  <span className="text-[10px] text-[#5d4729]">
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
                  className="accent-[#155a92]"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between rounded border border-[#caa055] bg-[#f8ecd0] px-3 py-2">
                <span>
                  <strong className="block">Do Not Sell or Share My Personal Info (US CCPA)</strong>
                  <span className="text-[10px] text-[#5d4729]">
                    Fortress AI never sells data; keep enabled to block cross-context sharing.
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
                  className="accent-[#155a92]"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between rounded border border-[#caa055] bg-[#f8ecd0] px-3 py-2">
                <span>
                  <strong className="block">Crash Diagnostics</strong>
                  <span className="text-[10px] text-[#5d4729]">
                    Anonymous error traces to stabilize mobile &amp; desktop play.
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={snap.consent.crashDiagnostics}
                  disabled={snap.isChildSafeMode}
                  onChange={(e) => void client.saveConsent({ crashDiagnostics: e.target.checked })}
                  className="accent-[#155a92]"
                />
              </label>
            </div>

            {/* DSAR: Export & Erasure */}
            <div className="space-y-4">
              <div className="royal-parchment space-y-2.5 p-4 text-xs">
                <h3 className="flex items-center gap-1.5 font-royal text-sm font-black text-[#143a61]">
                  <Download className="h-4 w-4 text-[#14659e]" />
                  Download My Data (GDPR Art. 15/20 &amp; CCPA)
                </h3>
                <p className="text-[#4e3a20]">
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
                    className="max-h-36 overflow-auto rounded border border-[#c79d4e] bg-[#0a1d36] p-2 font-mono text-[10px] text-[#dff2ff]"
                    data-testid="dsar-export-preview"
                  >
                    {exportPreview.slice(0, 1200)}
                  </pre>
                )}
              </div>

              <div className="royal-parchment space-y-2.5 border-[#c74838] p-4 text-xs">
                <h3 className="flex items-center gap-1.5 font-royal text-sm font-black text-[#8f1d14]">
                  <Trash2 className="h-4 w-4" />
                  Delete My Account (GDPR Art. 17 &amp; CCPA)
                </h3>
                <p className="text-[#4e3a20]">
                  Erases your personal info (email, sessions, analytics) after a 14-day grace
                  period. Historical matches become anonymized (&ldquo;Deleted Commander&rdquo;).
                  Type <strong>DELETE</strong> to confirm.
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
