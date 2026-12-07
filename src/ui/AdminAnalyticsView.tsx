// Royal Admin Analytics & Funnel Drop-Off Dashboard (/admin/analytics)
// Protected by server-side ADMIN_ANALYTICS_KEY (stored only in sessionStorage for current tab).
// Visualizes Onboarding, Gameplay, and Store conversion funnels + highlights the biggest drop-offs.

import React, { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Download,
  KeyRound,
  Lock,
  LogIn,
  RefreshCw,
  ShieldCheck,
  TrendingDown,
  Users,
} from 'lucide-react';
import type { AdminAnalyticsSummary, FunnelStepMetric } from '@shared/platformTypes';
import { battleArt } from '@sprites/battleArt';
import { getPlatformClient } from '../platform/platformClient';
import { findBiggestDropStepId } from '../platform/adminRoutes';

const SESSION_ADMIN_KEY_STORAGE = 'fortress_admin_analytics_key';

export interface AdminAnalyticsViewProps {
  onBack: () => void;
}

export const AdminAnalyticsPanels: React.FC<{ data: AdminAnalyticsSummary }> = ({ data }) => {
  const maxDailyVal = Math.max(
    1,
    ...data.dailyActivity.map((d) => Math.max(d.matches, d.newAccounts, d.telemetryEvents)),
  );

  return (
    <div className="space-y-4">
      {/* Overview KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          {
            label: 'Total Accounts',
            val: data.overview.totalAccounts.toLocaleString(),
            sub: `+${data.overview.newAccountsInWindow} in ${data.windowDays}d`,
          },
          {
            label: 'Registered',
            val: data.overview.registeredAccounts.toLocaleString(),
            sub: `${data.overview.verifiedEmailAccounts} verified`,
          },
          {
            label: 'Active Sessions',
            val: data.overview.activeSessions.toLocaleString(),
            sub: `${data.overview.guestAccounts} guests`,
          },
          {
            label: `Matches (${data.windowDays}d)`,
            val: data.overview.matchesInWindow.toLocaleString(),
            sub: `${data.overview.totalMatches} all-time`,
          },
          {
            label: 'Marketing Opt-In',
            val: data.overview.marketingOptInAccounts.toLocaleString(),
            sub: `${data.overview.analyticsOptInAccounts} analytics opt-in`,
          },
          {
            label: 'Gross Checkout',
            val: `$${(data.overview.grossRevenueUsdCents / 100).toFixed(2)}`,
            sub: `${data.overview.totalCheckoutOrders} orders`,
          },
        ].map((kpi) => (
          <div key={kpi.label} className="royal-parchment-inset p-3 text-center">
            <div className="text-[10px] font-bold tracking-wider text-[#8ea9c9] uppercase">
              {kpi.label}
            </div>
            <div className="mt-1 font-royal text-xl font-black text-[#ffe799]">{kpi.val}</div>
            <div className="mt-0.5 text-[11px] font-semibold text-[#72e6ff]">{kpi.sub}</div>
          </div>
        ))}
      </div>

      {/* 3 Conversion & Drop-Off Funnels */}
      <div className="grid gap-4 lg:grid-cols-3">
        <FunnelCard
          title="1. Onboarding & Account Funnel"
          subtitle="100% operational accuracy (all players, even if analytics rejected)"
          steps={data.funnels.onboarding}
          accentColor="#3ad98b"
        />
        <FunnelCard
          title="2. Gameplay Engagement Funnel"
          subtitle={`Last ${data.windowDays} days — opted-in telemetry + recorded matches`}
          steps={data.funnels.gameplay}
          accentColor="#3897f0"
        />
        <FunnelCard
          title="3. Royal Store & Checkout Funnel"
          subtitle={`Last ${data.windowDays} days — store browsing to confirmed order`}
          steps={data.funnels.store}
          accentColor="#f0b840"
        />
      </div>

      {/* Daily Activity Trend + Consent Breakdown */}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="royal-parchment space-y-3 p-4 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 font-royal text-sm font-black text-[#ffe694]">
              <Activity className="h-4 w-4 text-[#72e6ff]" />
              Daily Activity (Last {data.dailyActivity.length} Days)
            </h3>
            <div className="flex items-center gap-3 text-[10px] font-bold">
              <span className="text-[#5cf2a4]">&#9632; Matches</span>
              <span className="text-[#ffe38f]">&#9632; New Accounts</span>
              <span className="text-[#72e6ff]">&#9632; Telemetry</span>
            </div>
          </div>
          <div className="grid grid-cols-7 gap-1.5 sm:grid-cols-14">
            {data.dailyActivity.map((d) => (
              <div key={d.day} className="flex flex-col items-center gap-1">
                <div className="flex h-24 w-full items-end justify-center gap-0.5 rounded bg-[#071429] p-1">
                  <div
                    title={`${d.day}: ${d.matches} matches`}
                    style={{ height: `${Math.max(4, Math.round((d.matches / maxDailyVal) * 100))}%` }}
                    className="w-1.5 rounded-t bg-[#5cf2a4]"
                  />
                  <div
                    title={`${d.day}: ${d.newAccounts} new accounts`}
                    style={{ height: `${Math.max(4, Math.round((d.newAccounts / maxDailyVal) * 100))}%` }}
                    className="w-1.5 rounded-t bg-[#ffe38f]"
                  />
                  <div
                    title={`${d.day}: ${d.telemetryEvents} telemetry events`}
                    style={{ height: `${Math.max(4, Math.round((d.telemetryEvents / maxDailyVal) * 100))}%` }}
                    className="w-1.5 rounded-t bg-[#72e6ff]"
                  />
                </div>
                <span className="font-mono text-[9px] text-[#8ea9c9]">{d.day.slice(5)}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="royal-parchment space-y-3 p-4">
          <h3 className="flex items-center gap-2 font-royal text-sm font-black text-[#ffe694]">
            <ShieldCheck className="h-4 w-4 text-[#5cf2a4]" />
            Privacy &amp; Consent Posture
          </h3>
          <div className="space-y-2 text-xs">
            {[
              ['Analytics Opted-In', data.consentBreakdown.acceptedAnalytics, 'text-[#5cf2a4]'],
              ['Analytics Rejected', data.consentBreakdown.rejectedAnalytics, 'text-[#ffd262]'],
              ['Browser GPC Signals', data.consentBreakdown.gpcSignals, 'text-[#72e6ff]'],
              ['COPPA Kid-Safe (<13)', data.consentBreakdown.childSafeAccounts, 'text-[#dcb4ff]'],
            ].map(([label, val, cls]) => (
              <div
                key={String(label)}
                className="royal-parchment-inset flex items-center justify-between px-3 py-2"
              >
                <span className="text-[#c6dcf2]">{label}</span>
                <strong className={`font-mono ${cls}`}>{Number(val).toLocaleString()}</strong>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom Row: Top Events, Top Screens, Modes/Maps */}
      <div className="grid gap-4 md:grid-cols-3">
        <div className="royal-parchment space-y-2.5 p-4 text-xs">
          <h3 className="font-royal text-sm font-black text-[#ffe694]">
            Top Tracked Events ({data.windowDays}d)
          </h3>
          {data.topEvents.length === 0 ? (
            <p className="text-[#8ea9c9]">No opted-in telemetry events yet in this window.</p>
          ) : (
            <div className="space-y-1.5">
              {data.topEvents.slice(0, 10).map((ev) => (
                <div
                  key={`${ev.category}:${ev.name}`}
                  className="royal-parchment-inset flex items-center justify-between px-2.5 py-1.5"
                >
                  <div>
                    <span className="font-mono font-bold text-[#eaf2fc]">{ev.name}</span>
                    <span className="ml-1.5 text-[10px] text-[#8ea9c9]">({ev.category})</span>
                  </div>
                  <span className="font-mono text-[11px] text-[#ffe38f]">
                    {ev.count} ({ev.uniqueUsers}u)
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="royal-parchment space-y-2.5 p-4 text-xs">
          <h3 className="flex items-center gap-2 font-royal text-sm font-black text-[#ffe694]">
            <Users className="h-4 w-4 text-[#72e6ff]" />
            Screen Flow Reach ({data.windowDays}d)
          </h3>
          {data.topScreens.length === 0 ? (
            <p className="text-[#8ea9c9]">No screen view events recorded yet.</p>
          ) : (
            <div className="space-y-1.5">
              {data.topScreens.map((sc) => (
                <div
                  key={sc.screen}
                  className="royal-parchment-inset flex items-center justify-between px-2.5 py-1.5"
                >
                  <span className="font-bold text-[#eaf2fc] capitalize">{sc.screen}</span>
                  <span className="font-mono text-[11px] text-[#72e6ff]">
                    {sc.views} views ({sc.uniqueUsers}u)
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="royal-parchment space-y-2.5 p-4 text-xs">
          <h3 className="font-royal text-sm font-black text-[#ffe694]">
            Modes &amp; Maps ({data.windowDays}d)
          </h3>
          <div className="space-y-1.5">
            {data.matchBreakdown.byMode.map((m) => (
              <div
                key={m.mode}
                className="royal-parchment-inset flex items-center justify-between px-2.5 py-1.5"
              >
                <span className="font-bold text-[#eaf2fc]">{m.mode}</span>
                <span className="font-mono text-[11px] text-[#5cf2a4]">
                  {m.count} ({m.winRatePct}% W)
                </span>
              </div>
            ))}
            {data.matchBreakdown.byMap.map((m) => (
              <div
                key={m.mapId}
                className="royal-parchment-inset flex items-center justify-between px-2.5 py-1.5"
              >
                <span className="text-[#c6dcf2]">{m.mapId}</span>
                <span className="font-mono text-[11px] text-[#ffe38f]">{m.count}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

const FunnelCard: React.FC<{
  title: string;
  subtitle: string;
  steps: FunnelStepMetric[];
  accentColor: string;
}> = ({ title, subtitle, steps, accentColor }) => {
  const biggestDropId = findBiggestDropStepId(steps);
  const maxCount = Math.max(1, ...steps.map((s) => s.count));

  return (
    <div className="royal-parchment space-y-3 p-4">
      <div>
        <h3 className="font-royal text-sm font-black text-[#ffe694]">{title}</h3>
        <p className="text-[11px] text-[#9bb8d8]">{subtitle}</p>
      </div>
      <div className="space-y-2.5">
        {steps.map((step, idx) => {
          const widthPct = Math.max(step.count > 0 ? 6 : 0, Math.round((step.count / maxCount) * 100));
          const isBiggestDrop = step.id === biggestDropId && step.dropOffFromPrevPct >= 15;
          return (
            <div key={step.id} className="space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-[#e7b546]/60 bg-[#071429] font-mono text-[10px] font-bold text-[#ffe38f]">
                    {idx + 1}
                  </span>
                  <span className="font-bold text-[#eaf2fc]">{step.label}</span>
                  {isBiggestDrop && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#ff7366] bg-[#4b1214] px-2 py-0.5 text-[10px] font-extrabold text-[#ffd5d0]">
                      <TrendingDown className="h-3 w-3" />
                      Biggest Drop (-{step.dropOffFromPrevPct}%)
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 font-mono text-[11px]">
                  <strong className="text-[#ffe799]">{step.count.toLocaleString()}</strong>
                  {idx > 0 && (
                    <span
                      className={
                        step.dropOffFromPrevPct >= 50
                          ? 'font-bold text-[#ff8b80]'
                          : step.dropOffFromPrevPct >= 25
                            ? 'font-bold text-[#ffd262]'
                            : 'font-bold text-[#5cf2a4]'
                      }
                    >
                      {step.conversionFromPrevPct}% prev
                    </span>
                  )}
                </div>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full border border-[#2c4f82] bg-[#071429]">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${widthPct}%`,
                    backgroundColor: isBiggestDrop ? '#e5484d' : accentColor,
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const AdminAnalyticsView: React.FC<AdminAnalyticsViewProps> = ({ onBack }) => {
  const client = getPlatformClient();
  const snap = useSyncExternalStore(client.subscribe, client.getSnapshot);
  const isSessionAdmin = Boolean(snap.account?.isAdmin);

  const [adminKey, setAdminKey] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    try {
      return window.sessionStorage.getItem(SESSION_ADMIN_KEY_STORAGE) ?? '';
    } catch {
      return '';
    }
  });
  const [authTab, setAuthTab] = useState<'account' | 'key'>('account');
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [keyInput, setKeyInput] = useState(adminKey);
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const [data, setData] = useState<AdminAnalyticsSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = useCallback(
    async (keyToUse: string | undefined, windowDays: number) => {
      const trimmed = (keyToUse ?? '').trim();
      setLoading(true);
      setError(null);
      const res = await client.fetchAdminAnalytics(trimmed || undefined, windowDays);
      setLoading(false);
      if (!res.ok) {
        setError(res.error);
        if (res.status === 401 || res.status === 403) {
          setData(null);
        }
        return;
      }
      setData(res.data);
      if (trimmed) {
        setAdminKey(trimmed);
        try {
          window.sessionStorage.setItem(SESSION_ADMIN_KEY_STORAGE, trimmed);
        } catch {
          // Ignore sessionStorage restrictions
        }
      }
    },
    [client],
  );

  useEffect(() => {
    if (!isSessionAdmin && !adminKey.trim()) return;
    let cancelled = false;
    void client
      .fetchAdminAnalytics(isSessionAdmin ? undefined : adminKey.trim(), days)
      .then((res) => {
        if (cancelled) return;
        setLoading(false);
        if (!res.ok) {
          setError(res.error);
          if (res.status === 401 || res.status === 403) setData(null);
          return;
        }
        setError(null);
        setData(res.data);
      });
    return () => {
      cancelled = true;
    };
  }, [isSessionAdmin, adminKey, days, client]);

  const handleAdminSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setLoading(true);
    setError(null);
    const loginRes = await client.login(loginEmail, loginPassword);
    if (!loginRes.ok) {
      setLoading(false);
      setError(loginRes.error ?? 'Sign in failed.');
      return;
    }
    setLoginPassword('');
    const nextAcc = client.getSnapshot().account;
    if (!nextAcc?.isAdmin) {
      setLoading(false);
      setError('Signed in, but this account does not have admin privileges.');
      return;
    }
    await loadAnalytics(undefined, days);
  };

  const handleUnlockWithKey = (e: React.FormEvent) => {
    e.preventDefault();
    void loadAnalytics(keyInput, days);
  };

  const handleLock = () => {
    setAdminKey('');
    setKeyInput('');
    setData(null);
    setError(null);
    try {
      window.sessionStorage.removeItem(SESSION_ADMIN_KEY_STORAGE);
    } catch {
      // Ignore
    }
  };

  const handleDownloadJson = () => {
    if (!data) return;
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fortress-battle-analytics-${data.windowDays}d.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const maxDailyVal = data
    ? Math.max(1, ...data.dailyActivity.map((d) => Math.max(d.matches, d.newAccounts, d.telemetryEvents)))
    : 1;

  return (
    <div className="royal-screen" data-testid="admin-analytics-view">
      <img src={battleArt.url('valley')} alt="" className="royal-screen-backdrop" />
      <div className="royal-screen-vignette" />

      <header className="royal-header">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="royal-btn-brass !min-h-[38px] text-xs"
          >
            <ArrowLeft className="h-4 w-4" />
            Game Menu
          </button>
          <div>
            <h1 className="royal-title flex items-center gap-2 text-base sm:text-xl">
              <BarChart3 className="h-5 w-5 text-[#ffd977]" />
              Fortress Battle — Funnel &amp; Activity Analytics
            </h1>
            <p className="text-[11px] font-semibold text-[#cfe5f8]">
              Zero-PII operational metrics &amp; consent-gated drop-off diagnostics
            </p>
          </div>
        </div>

        {data && (
          <div className="flex flex-wrap items-center gap-2">
            {([7, 30, 90] as const).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setDays(w)}
                className={
                  days === w
                    ? 'royal-btn-sapphire !min-h-[34px] px-3 text-xs'
                    : 'royal-btn-parchment !min-h-[34px] px-3 text-xs font-extrabold'
                }
              >
                {w}d
              </button>
            ))}
            <button
              type="button"
              onClick={() => void loadAnalytics(isSessionAdmin ? undefined : adminKey, days)}
              disabled={loading}
              className="royal-btn-brass !min-h-[34px] px-3 text-xs"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={handleDownloadJson}
              className="royal-btn-emerald !min-h-[34px] px-3 text-xs"
            >
              <Download className="h-3.5 w-3.5" />
              Export JSON
            </button>
            {isSessionAdmin ? (
              <span className="royal-seal-green text-[11px]">
                <ShieldCheck className="h-3.5 w-3.5" />
                {snap.account?.email}
              </span>
            ) : (
              <button
                type="button"
                onClick={handleLock}
                className="royal-btn-crimson !min-h-[34px] px-3 text-xs"
              >
                <Lock className="h-3.5 w-3.5" />
                Lock
              </button>
            )}
          </div>
        )}
      </header>

      <div className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 overflow-y-auto p-4 sm:p-5">
        {error && (
          <div className="flex items-center gap-2 rounded-xl border-2 border-[#ff7366] bg-[#4b1214]/95 px-4 py-3 text-xs font-bold text-[#ffe1de]">
            <AlertTriangle className="h-4 w-4 shrink-0 text-[#ff8b80]" />
            {error}
          </div>
        )}

        {!data ? (
          <div className="mx-auto mt-10 w-full max-w-md">
            <div className="royal-parchment space-y-4 p-6 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <ShieldCheck className="h-5 w-5 text-[#ffd262]" />
                  <div>
                    <h2 className="font-royal text-base font-black text-[#ffe694]">
                      Admin Analytics Access
                    </h2>
                    <p className="text-[11px] text-[#9bb8d8]">
                      Sign in with your authorized Fortress Battle admin account.
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setAuthTab('account')}
                  className={
                    authTab === 'account'
                      ? 'royal-btn-sapphire flex-1 !min-h-[34px] text-xs'
                      : 'royal-btn-parchment flex-1 !min-h-[34px] text-xs font-extrabold'
                  }
                >
                  <LogIn className="h-3.5 w-3.5" />
                  Admin Account
                </button>
                <button
                  type="button"
                  onClick={() => setAuthTab('key')}
                  className={
                    authTab === 'key'
                      ? 'royal-btn-sapphire flex-1 !min-h-[34px] text-xs'
                      : 'royal-btn-parchment flex-1 !min-h-[34px] text-xs font-extrabold'
                  }
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  Server Key
                </button>
              </div>

              {authTab === 'account' ? (
                <form onSubmit={(e) => void handleAdminSignIn(e)} className="space-y-3">
                  <label className="block space-y-1 font-bold text-[#c7dcf2]">
                    <span>Admin Email</span>
                    <input
                      type="email"
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                      placeholder="admin@fortressbattle.com"
                      data-testid="admin-analytics-email-input"
                      className="royal-input w-full px-3 py-2.5"
                      required
                    />
                  </label>
                  <label className="block space-y-1 font-bold text-[#c7dcf2]">
                    <span>Password</span>
                    <input
                      type="password"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      placeholder="Your account password"
                      data-testid="admin-analytics-password-input"
                      className="royal-input w-full px-3 py-2.5"
                      required
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={loading}
                    data-testid="admin-analytics-signin-btn"
                    className="royal-btn-emerald w-full text-xs"
                  >
                    {loading ? 'Signing In...' : 'Sign In & Open Dashboard'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleUnlockWithKey} className="space-y-3">
                  <label className="block space-y-1 font-bold text-[#c7dcf2]">
                    <span>Admin Analytics Key</span>
                    <input
                      type="password"
                      value={keyInput}
                      onChange={(e) => setKeyInput(e.target.value)}
                      placeholder="Paste ADMIN_ANALYTICS_KEY..."
                      data-testid="admin-analytics-key-input"
                      className="royal-input w-full px-3 py-2.5 font-mono"
                      required
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={loading}
                    data-testid="admin-analytics-unlock-btn"
                    className="royal-btn-emerald w-full text-xs"
                  >
                    {loading ? 'Unlocking...' : 'Unlock with Key'}
                  </button>
                </form>
              )}
            </div>
          </div>
        ) : (
          <>
            {/* Overview KPI Strip */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {[
                {
                  label: 'Total Accounts',
                  val: data.overview.totalAccounts.toLocaleString(),
                  sub: `+${data.overview.newAccountsInWindow} in ${data.windowDays}d`,
                },
                {
                  label: 'Registered',
                  val: data.overview.registeredAccounts.toLocaleString(),
                  sub: `${data.overview.verifiedEmailAccounts} verified`,
                },
                {
                  label: 'Active Sessions',
                  val: data.overview.activeSessions.toLocaleString(),
                  sub: `${data.overview.guestAccounts} guests`,
                },
                {
                  label: `Matches (${data.windowDays}d)`,
                  val: data.overview.matchesInWindow.toLocaleString(),
                  sub: `${data.overview.totalMatches} all-time`,
                },
                {
                  label: 'Marketing Opt-In',
                  val: data.overview.marketingOptInAccounts.toLocaleString(),
                  sub: `${data.overview.analyticsOptInAccounts} analytics opt-in`,
                },
                {
                  label: 'Gross Checkout',
                  val: `$${(data.overview.grossRevenueUsdCents / 100).toFixed(2)}`,
                  sub: `${data.overview.totalCheckoutOrders} orders`,
                },
              ].map((kpi) => (
                <div key={kpi.label} className="royal-parchment-inset p-3 text-center">
                  <div className="text-[10px] font-bold tracking-wider text-[#8ea9c9] uppercase">
                    {kpi.label}
                  </div>
                  <div className="mt-1 font-royal text-xl font-black text-[#ffe799]">{kpi.val}</div>
                  <div className="mt-0.5 text-[11px] font-semibold text-[#72e6ff]">{kpi.sub}</div>
                </div>
              ))}
            </div>

            {/* 3 Conversion & Drop-Off Funnels */}
            <div className="grid gap-4 lg:grid-cols-3">
              <FunnelCard
                title="1. Onboarding & Account Funnel"
                subtitle="100% operational accuracy (all players, even if analytics rejected)"
                steps={data.funnels.onboarding}
                accentColor="#3ad98b"
              />
              <FunnelCard
                title="2. Gameplay Engagement Funnel"
                subtitle={`Last ${data.windowDays} days — opted-in telemetry + recorded matches`}
                steps={data.funnels.gameplay}
                accentColor="#3897f0"
              />
              <FunnelCard
                title="3. Royal Store & Checkout Funnel"
                subtitle={`Last ${data.windowDays} days — store browsing to confirmed order`}
                steps={data.funnels.store}
                accentColor="#f0b840"
              />
            </div>

            {/* Daily Activity Trend + Consent Breakdown */}
            <div className="grid gap-4 lg:grid-cols-3">
              <div className="royal-parchment space-y-3 p-4 lg:col-span-2">
                <div className="flex items-center justify-between">
                  <h3 className="flex items-center gap-2 font-royal text-sm font-black text-[#ffe694]">
                    <Activity className="h-4 w-4 text-[#72e6ff]" />
                    Daily Activity (Last {data.dailyActivity.length} Days)
                  </h3>
                  <div className="flex items-center gap-3 text-[10px] font-bold">
                    <span className="text-[#5cf2a4]">&#9632; Matches</span>
                    <span className="text-[#ffe38f]">&#9632; New Accounts</span>
                    <span className="text-[#72e6ff]">&#9632; Telemetry</span>
                  </div>
                </div>
                <div className="grid grid-cols-7 gap-1.5 sm:grid-cols-14">
                  {data.dailyActivity.map((d) => (
                    <div key={d.day} className="flex flex-col items-center gap-1">
                      <div className="flex h-24 w-full items-end justify-center gap-0.5 rounded bg-[#071429] p-1">
                        <div
                          title={`${d.day}: ${d.matches} matches`}
                          style={{ height: `${Math.max(4, Math.round((d.matches / maxDailyVal) * 100))}%` }}
                          className="w-1.5 rounded-t bg-[#5cf2a4]"
                        />
                        <div
                          title={`${d.day}: ${d.newAccounts} new accounts`}
                          style={{ height: `${Math.max(4, Math.round((d.newAccounts / maxDailyVal) * 100))}%` }}
                          className="w-1.5 rounded-t bg-[#ffe38f]"
                        />
                        <div
                          title={`${d.day}: ${d.telemetryEvents} telemetry events`}
                          style={{ height: `${Math.max(4, Math.round((d.telemetryEvents / maxDailyVal) * 100))}%` }}
                          className="w-1.5 rounded-t bg-[#72e6ff]"
                        />
                      </div>
                      <span className="font-mono text-[9px] text-[#8ea9c9]">{d.day.slice(5)}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="royal-parchment space-y-3 p-4">
                <h3 className="flex items-center gap-2 font-royal text-sm font-black text-[#ffe694]">
                  <ShieldCheck className="h-4 w-4 text-[#5cf2a4]" />
                  Privacy &amp; Consent Posture
                </h3>
                <div className="space-y-2 text-xs">
                  {[
                    ['Analytics Opted-In', data.consentBreakdown.acceptedAnalytics, 'text-[#5cf2a4]'],
                    ['Analytics Rejected', data.consentBreakdown.rejectedAnalytics, 'text-[#ffd262]'],
                    ['Browser GPC Signals', data.consentBreakdown.gpcSignals, 'text-[#72e6ff]'],
                    ['COPPA Kid-Safe (<13)', data.consentBreakdown.childSafeAccounts, 'text-[#dcb4ff]'],
                  ].map(([label, val, cls]) => (
                    <div
                      key={String(label)}
                      className="royal-parchment-inset flex items-center justify-between px-3 py-2"
                    >
                      <span className="text-[#c6dcf2]">{label}</span>
                      <strong className={`font-mono ${cls}`}>{Number(val).toLocaleString()}</strong>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Bottom Row: Top Events, Top Screens, Modes/Maps */}
            <div className="grid gap-4 md:grid-cols-3">
              <div className="royal-parchment space-y-2.5 p-4 text-xs">
                <h3 className="font-royal text-sm font-black text-[#ffe694]">
                  Top Tracked Events ({data.windowDays}d)
                </h3>
                {data.topEvents.length === 0 ? (
                  <p className="text-[#8ea9c9]">No opted-in telemetry events yet in this window.</p>
                ) : (
                  <div className="space-y-1.5">
                    {data.topEvents.slice(0, 10).map((ev) => (
                      <div
                        key={`${ev.category}:${ev.name}`}
                        className="royal-parchment-inset flex items-center justify-between px-2.5 py-1.5"
                      >
                        <div>
                          <span className="font-mono font-bold text-[#eaf2fc]">{ev.name}</span>
                          <span className="ml-1.5 text-[10px] text-[#8ea9c9]">({ev.category})</span>
                        </div>
                        <span className="font-mono text-[11px] text-[#ffe38f]">
                          {ev.count} ({ev.uniqueUsers}u)
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="royal-parchment space-y-2.5 p-4 text-xs">
                <h3 className="flex items-center gap-2 font-royal text-sm font-black text-[#ffe694]">
                  <Users className="h-4 w-4 text-[#72e6ff]" />
                  Screen Flow Reach ({data.windowDays}d)
                </h3>
                {data.topScreens.length === 0 ? (
                  <p className="text-[#8ea9c9]">No screen view events recorded yet.</p>
                ) : (
                  <div className="space-y-1.5">
                    {data.topScreens.map((sc) => (
                      <div
                        key={sc.screen}
                        className="royal-parchment-inset flex items-center justify-between px-2.5 py-1.5"
                      >
                        <span className="font-bold text-[#eaf2fc] capitalize">{sc.screen}</span>
                        <span className="font-mono text-[11px] text-[#72e6ff]">
                          {sc.views} views ({sc.uniqueUsers}u)
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="royal-parchment space-y-2.5 p-4 text-xs">
                <h3 className="font-royal text-sm font-black text-[#ffe694]">
                  Modes &amp; Maps ({data.windowDays}d)
                </h3>
                <div className="space-y-1.5">
                  {data.matchBreakdown.byMode.map((m) => (
                    <div
                      key={m.mode}
                      className="royal-parchment-inset flex items-center justify-between px-2.5 py-1.5"
                    >
                      <span className="font-bold text-[#eaf2fc]">{m.mode}</span>
                      <span className="font-mono text-[11px] text-[#5cf2a4]">
                        {m.count} ({m.winRatePct}% W)
                      </span>
                    </div>
                  ))}
                  {data.matchBreakdown.byMap.map((m) => (
                    <div
                      key={m.mapId}
                      className="royal-parchment-inset flex items-center justify-between px-2.5 py-1.5"
                    >
                      <span className="text-[#c6dcf2]">{m.mapId}</span>
                      <span className="font-mono text-[11px] text-[#ffe38f]">{m.count}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
