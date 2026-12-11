// Royal Admin Command Center (/admin + /admin/analytics, /players, /moderation, /campaigns, /system)
// Full operational control panel for Fortress Battle administrators.
// Auto-unlocks for verified ADMIN_EMAILS sessions; supports direct sign-in or break-glass Server Key.

import React, { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Ban,
  BarChart3,
  CheckCircle2,
  Clock,
  Coins,
  Crown,
  Database,
  Download,
  ExternalLink,
  Eye,
  Gauge,
  Gem,
  KeyRound,
  LayoutDashboard,
  Lock,
  LogIn,
  LogOut,
  Mail,
  RefreshCw,
  Search,
  Send,
  ServerCog,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Swords,
  Target,
  Trash2,
  UserCheck,
  Users,
  Wifi,
} from 'lucide-react';
import type {
  AdminAnalyticsSummary,
  AdminBattlesResponse,
  AdminCampaignTemplateInfo,
  AdminModerationQueue,
  AdminPlayerRow,
  AdminQuestBalanceReport,
  AdminSectionId,
  AdminSystemStatus,
  BattleReviewDetail,
  QuestBalanceHealth,
} from '@shared/platformTypes';
import { formatDurationSec } from '../platform/matchPerformanceTracker';
import { PAGE_BACKDROPS } from '@sprites/aaaArt';
import { ADMIN_SECTION_PATHS, findBiggestDropStepId } from '../platform/adminRoutes';
import { getPlatformClient } from '../platform/platformClient';
import { AdminAnalyticsPanels } from './AdminAnalyticsView';
import { BattleReviewModal } from './BattleReviewModal';

const SESSION_ADMIN_KEY_STORAGE = 'fortress_admin_analytics_key';

export interface AdminPortalViewProps {
  initialSection?: AdminSectionId;
  onBack: () => void;
}

function formatUptime(sec: number): string {
  const days = Math.floor(sec / 86400);
  const hrs = Math.floor((sec % 86400) / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  if (days > 0) return `${days}d ${hrs}h ${mins}m`;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${mins}m ${sec % 60}s`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatRelativeTime(ts: number): string {
  if (!ts) return '—';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Date(ts).toLocaleDateString();
}

export const AdminPortalView: React.FC<AdminPortalViewProps> = ({
  initialSection = 'overview',
  onBack,
}) => {
  const client = getPlatformClient();
  const snap = useSyncExternalStore(client.subscribe, client.getSnapshot);
  const isSessionAdmin = Boolean(snap.account?.isAdmin);

  const [section, setSection] = useState<AdminSectionId>(initialSection);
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

  // Portal live data slices
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const [analytics, setAnalytics] = useState<AdminAnalyticsSummary | null>(null);
  const [questsReport, setQuestsReport] = useState<AdminQuestBalanceReport | null>(null);
  const [questActFilter, setQuestActFilter] = useState<'all' | 1 | 2 | 3 | 4>('all');
  const [questHealthFilter, setQuestHealthFilter] = useState<'all' | 'flagged' | 'balanced' | 'no_data'>('all');
  const [system, setSystem] = useState<AdminSystemStatus | null>(null);
  const [battlesData, setBattlesData] = useState<AdminBattlesResponse | null>(null);
  const [playersData, setPlayersData] = useState<{ total: number; players: AdminPlayerRow[] } | null>(
    null,
  );
  const [moderation, setModeration] = useState<AdminModerationQueue | null>(null);
  const [campaigns, setCampaigns] = useState<{
    templates: AdminCampaignTemplateInfo[];
    optedInCount: number;
    emailMode: 'smtp' | 'memory';
    recipientsPreview: Array<{ accountId: string; email: string; displayName: string }>;
  } | null>(null);

  // Controls & transient UI states
  const [loading, setLoading] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Battles tab filters & recap modal
  const [battleSearch, setBattleSearch] = useState('');
  const [battleModeFilter, setBattleModeFilter] = useState('all');
  const [battlePerfFilter, setBattlePerfFilter] = useState<'all' | 'tracked' | 'low_fps'>('all');
  const [selectedBattle, setSelectedBattle] = useState<BattleReviewDetail | null>(null);
  const [loadingBattleId, setLoadingBattleId] = useState<string | null>(null);

  // Players tab filters & selected drawer
  const [playerSearch, setPlayerSearch] = useState('');
  const [playerFilter, setPlayerFilter] = useState<
    'all' | 'registered' | 'verified' | 'guest' | 'marketing' | 'suspended' | 'banned'
  >('all');
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const [grantCurrency, setGrantCurrency] = useState<'gold' | 'gems'>('gems');
  const [grantAmount, setGrantAmount] = useState('500');
  const [grantReason, setGrantReason] = useState('Royal Admin Gift');

  // Campaigns tab state
  const [testEmail, setTestEmail] = useState(snap.account?.email ?? '');
  const [confirmBroadcastId, setConfirmBroadcastId] = useState<string | null>(null);

  const isAuthorized = isSessionAdmin || Boolean(adminKey.trim() && (analytics || system));
  const activeKey = isSessionAdmin ? undefined : adminKey.trim() || undefined;

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  useEffect(() => {
    if (snap.account?.email && !testEmail) {
      setTestEmail(snap.account.email);
    }
  }, [snap.account?.email, testEmail]);

  const navigateSection = useCallback((next: AdminSectionId) => {
    setSection(next);
    setNotice(null);
    setError(null);
    if (typeof window !== 'undefined') {
      const targetPath = ADMIN_SECTION_PATHS[next];
      if (window.location.pathname !== targetPath) {
        window.history.replaceState({}, document.title, targetPath);
      }
    }
  }, []);

  const refreshCore = useCallback(
    async (overrideKey?: string, windowDays = days) => {
      const keyArg = isSessionAdmin ? undefined : (overrideKey ?? adminKey).trim() || undefined;
      if (!isSessionAdmin && !keyArg) return;
      setLoading(true);
      setError(null);
      const [anRes, sysRes, qRes] = await Promise.all([
        client.fetchAdminAnalytics(keyArg, windowDays),
        client.fetchAdminSystem(keyArg),
        client.fetchAdminQuests(keyArg, windowDays),
      ]);
      setLoading(false);
      if (!anRes.ok) {
        setError(anRes.error);
        if (anRes.status === 401 || anRes.status === 403) {
          setAnalytics(null);
          setSystem(null);
          setQuestsReport(null);
        }
        return;
      }
      setAnalytics(anRes.data);
      if (sysRes.ok) setSystem(sysRes.data);
      if (qRes.ok) setQuestsReport(qRes.data);
      if (keyArg && !isSessionAdmin) {
        setAdminKey(keyArg);
        try {
          window.sessionStorage.setItem(SESSION_ADMIN_KEY_STORAGE, keyArg);
        } catch {
          // ignore
        }
      }
    },
    [client, isSessionAdmin, adminKey, days],
  );

  const refreshPlayers = useCallback(
    async (q = playerSearch, f = playerFilter) => {
      if (!isSessionAdmin && !activeKey) return;
      const res = await client.fetchAdminPlayers({ query: q, filter: f, limit: 100 }, activeKey);
      if (res.ok) setPlayersData(res.data);
      else setError(res.error);
    },
    [client, isSessionAdmin, activeKey, playerSearch, playerFilter],
  );

  const refreshModeration = useCallback(async () => {
    if (!isSessionAdmin && !activeKey) return;
    const res = await client.fetchAdminModeration(activeKey);
    if (res.ok) setModeration(res.data);
    else setError(res.error);
  }, [client, isSessionAdmin, activeKey]);

  const refreshCampaigns = useCallback(async () => {
    if (!isSessionAdmin && !activeKey) return;
    const res = await client.fetchAdminCampaigns(activeKey);
    if (res.ok) setCampaigns(res.data);
    else setError(res.error);
  }, [client, isSessionAdmin, activeKey]);

  const refreshBattles = useCallback(async () => {
    if (!isSessionAdmin && !activeKey) return;
    const res = await client.fetchAdminBattles(
      { query: battleSearch, mode: battleModeFilter, perf: battlePerfFilter, limit: 100 },
      activeKey,
    );
    if (res.ok) setBattlesData(res.data);
    else setError(res.error);
  }, [client, isSessionAdmin, activeKey, battleSearch, battleModeFilter, battlePerfFilter]);

  const handleOpenAdminBattle = useCallback(
    async (matchId: string) => {
      setLoadingBattleId(matchId);
      setError(null);
      const res = await client.fetchAdminBattleReview(matchId, activeKey);
      setLoadingBattleId(null);
      if (res.ok) setSelectedBattle(res.data);
      else setError(res.error);
    },
    [client, activeKey],
  );

  // Auto-load core overview & analytics whenever authorized or window changes
  useEffect(() => {
    if (!isSessionAdmin && !adminKey.trim()) return;
    let cancelled = false;
    const keyArg = isSessionAdmin ? undefined : adminKey.trim();
    void Promise.all([
      client.fetchAdminAnalytics(keyArg, days),
      client.fetchAdminSystem(keyArg),
      client.fetchAdminQuests(keyArg, days),
    ]).then(([anRes, sysRes, qRes]) => {
      if (cancelled) return;
      if (!anRes.ok) {
        setError(anRes.error);
        if (anRes.status === 401 || anRes.status === 403) {
          setAnalytics(null);
          setSystem(null);
          setQuestsReport(null);
        }
        return;
      }
      setError(null);
      setAnalytics(anRes.data);
      if (sysRes.ok) setSystem(sysRes.data);
      if (qRes.ok) setQuestsReport(qRes.data);
    });
    return () => {
      cancelled = true;
    };
  }, [isSessionAdmin, adminKey, days, client]);

  // Lazy-load section-specific slices when navigating tabs
  useEffect(() => {
    if (!isAuthorized) return;
    let cancelled = false;
    if (section === 'quests') {
      void client.fetchAdminQuests(activeKey, days).then((res) => {
        if (!cancelled && res.ok) setQuestsReport(res.data);
      });
    } else if (section === 'battles') {
      void client
        .fetchAdminBattles(
          { query: battleSearch, mode: battleModeFilter, perf: battlePerfFilter, limit: 100 },
          activeKey,
        )
        .then((res) => {
          if (!cancelled && res.ok) setBattlesData(res.data);
        });
    } else if (section === 'players') {
      void client
        .fetchAdminPlayers({ query: playerSearch, filter: playerFilter, limit: 100 }, activeKey)
        .then((res) => {
          if (!cancelled && res.ok) setPlayersData(res.data);
        });
    } else if (section === 'moderation') {
      void client.fetchAdminModeration(activeKey).then((res) => {
        if (!cancelled && res.ok) setModeration(res.data);
      });
    } else if (section === 'campaigns') {
      void client.fetchAdminCampaigns(activeKey).then((res) => {
        if (!cancelled && res.ok) setCampaigns(res.data);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [
    section,
    isAuthorized,
    activeKey,
    client,
    days,
    playerSearch,
    playerFilter,
    battleSearch,
    battleModeFilter,
    battlePerfFilter,
  ]);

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
    await refreshCore(undefined, days);
  };

  const handleUnlockWithKey = (e: React.FormEvent) => {
    e.preventDefault();
    void refreshCore(keyInput, days);
  };

  const handleLock = () => {
    setAdminKey('');
    setKeyInput('');
    setAnalytics(null);
    setQuestsReport(null);
    setSystem(null);
    setBattlesData(null);
    setPlayersData(null);
    setModeration(null);
    setCampaigns(null);
    setSelectedBattle(null);
    setError(null);
    try {
      window.sessionStorage.removeItem(SESSION_ADMIN_KEY_STORAGE);
    } catch {
      // ignore
    }
  };

  const handleRefreshAll = async () => {
    setNotice(null);
    await refreshCore(activeKey, days);
    if (section === 'battles') await refreshBattles();
    if (section === 'players') await refreshPlayers();
    if (section === 'moderation') await refreshModeration();
    if (section === 'campaigns') await refreshCampaigns();
  };

  const handleDownloadAnalyticsJson = () => {
    if (!analytics) return;
    const blob = new Blob([JSON.stringify(analytics, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fortress-battle-analytics-${analytics.windowDays}d.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadQuestsJson = () => {
    if (!questsReport) return;
    const blob = new Blob([JSON.stringify(questsReport, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fortress-battle-quest-balance-${questsReport.windowDays}d.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const filteredQuests = useMemo(() => {
    const list = questsReport?.quests ?? [];
    return list.filter((q) => {
      if (questActFilter !== 'all' && q.act !== questActFilter) return false;
      if (questHealthFilter === 'flagged') {
        return (
          q.balanceStatus === 'critical_hard' ||
          q.balanceStatus === 'slightly_hard' ||
          q.balanceStatus === 'too_easy'
        );
      }
      if (questHealthFilter === 'balanced') return q.balanceStatus === 'balanced';
      if (questHealthFilter === 'no_data') return q.balanceStatus === 'no_data';
      return true;
    });
  }, [questsReport, questActFilter, questHealthFilter]);

  // Player actions
  const selectedPlayer = useMemo(
    () => playersData?.players.find((p) => p.accountId === selectedPlayerId) ?? null,
    [playersData, selectedPlayerId],
  );

  const runPlayerAction = async (fn: () => Promise<{ ok: boolean; error?: string }>, successText: string) => {
    setActionBusy(true);
    setError(null);
    setNotice(null);
    const res = await fn();
    setActionBusy(false);
    if (!res.ok) {
      setError(res.error ?? 'Operation failed.');
      return;
    }
    setNotice(successText);
    await Promise.all([refreshPlayers(), refreshCore(activeKey, days)]);
  };

  const handleGrantSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPlayer) return;
    const parsed = Math.trunc(Number(grantAmount));
    if (!Number.isFinite(parsed) || parsed === 0) {
      setError('Enter a non-zero integer amount.');
      return;
    }
    await runPlayerAction(
      () =>
        client.adminGrantCurrency(
          selectedPlayer.accountId,
          grantCurrency,
          parsed,
          grantReason.trim() || 'Admin adjustment',
          activeKey,
        ),
      `${parsed > 0 ? '+' : ''}${parsed.toLocaleString()} ${grantCurrency.toUpperCase()} applied to ${selectedPlayer.displayName}.`,
    );
  };

  // Detect biggest drop-off across funnels for Command Center alert card
  const steepestDropAlert = useMemo(() => {
    if (!analytics) return null;
    const candidates: Array<{ funnelName: string; stepLabel: string; dropPct: number }> = [];
    for (const [label, steps] of [
      ['Onboarding', analytics.funnels.onboarding],
      ['Gameplay', analytics.funnels.gameplay],
      ['Store', analytics.funnels.store],
    ] as const) {
      const id = findBiggestDropStepId(steps);
      if (!id) continue;
      const found = steps.find((s) => s.id === id);
      if (found && found.dropOffFromPrevPct >= 15) {
        candidates.push({
          funnelName: label,
          stepLabel: found.label,
          dropPct: found.dropOffFromPrevPct,
        });
      }
    }
    candidates.sort((a, b) => b.dropPct - a.dropPct);
    return candidates[0] ?? null;
  }, [analytics]);

  const navItems: Array<{
    id: AdminSectionId;
    label: string;
    shortLabel: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: string | number;
    badgeTone?: 'amber' | 'emerald' | 'crimson';
  }> = [
    { id: 'overview', label: 'Command Center', shortLabel: 'Overview', icon: LayoutDashboard },
    { id: 'analytics', label: 'Funnels & Analytics', shortLabel: 'Analytics', icon: BarChart3 },
    {
      id: 'quests',
      label: 'Quests & Balance',
      shortLabel: 'Quests',
      icon: Target,
      badge:
        questsReport && questsReport.flaggedQuests.length > 0
          ? `${questsReport.flaggedQuests.length} alert`
          : questsReport
            ? `${questsReport.overview.balancedQuestsCount}/20`
            : undefined,
      badgeTone:
        questsReport && questsReport.overview.tooHardQuestsCount > 0
          ? 'crimson'
          : questsReport && questsReport.flaggedQuests.length > 0
            ? 'amber'
            : 'emerald',
    },
    {
      id: 'battles',
      label: 'Battles & Perf',
      shortLabel: 'Battles',
      icon: Swords,
      badge: analytics?.overview.totalMatches,
      badgeTone: 'amber',
    },
    {
      id: 'players',
      label: 'Players & Economy',
      shortLabel: 'Players',
      icon: Users,
      badge: analytics?.overview.totalAccounts,
      badgeTone: 'emerald',
    },
    {
      id: 'moderation',
      label: 'Fair Play & Appeals',
      shortLabel: 'Fair Play',
      icon: ShieldAlert,
      badge:
        (system?.pendingAppeals ?? 0) + (system?.flaggedReports ?? 0) > 0
          ? (system?.pendingAppeals ?? 0) + (system?.flaggedReports ?? 0)
          : undefined,
      badgeTone: 'crimson',
    },
    {
      id: 'campaigns',
      label: 'Email Campaigns',
      shortLabel: 'Emails',
      icon: Mail,
      badge: system?.optedInSubscribers,
      badgeTone: 'amber',
    },
    {
      id: 'system',
      label: 'System & Health',
      shortLabel: 'System',
      icon: ServerCog,
      badge: system?.activeRooms.length ? `${system.activeRooms.length} live` : undefined,
      badgeTone: 'emerald',
    },
  ];

  // =========================================================================
  // LOCKED STATE: ADMIN AUTH GATE
  // =========================================================================
  if (!isAuthorized) {
    return (
      <div className="royal-screen" data-testid="admin-portal-view">
        <img src={PAGE_BACKDROPS.admin} alt="" aria-hidden="true" className="royal-screen-backdrop" />
        <div className="royal-screen-vignette" />

        <header className="royal-header">
          <div className="flex items-center gap-3">
            <button type="button" onClick={onBack} className="royal-btn-brass !min-h-[38px] text-xs">
              <ArrowLeft className="h-4 w-4" />
              Back to Game
            </button>
            <div>
              <h1 className="royal-title flex items-center gap-2 text-base sm:text-xl">
                <Crown className="h-5 w-5 text-[#ffd977]" />
                Fortress Battle — Royal Admin Console
              </h1>
              <p className="text-[11px] font-semibold text-[#cfe5f8]">
                Authorized Operations, Funnel Analytics, Moderation &amp; Mail Dispatch
              </p>
            </div>
          </div>
        </header>

        <div className="relative z-10 mx-auto flex w-full max-w-md flex-1 flex-col justify-center p-4">
          {error && (
            <div className="mb-3 flex items-center gap-2 rounded-xl border-2 border-[#ff7366] bg-[#4b1214]/95 px-4 py-3 text-xs font-bold text-[#ffe1de]">
              <AlertTriangle className="h-4 w-4 shrink-0 text-[#ff8b80]" />
              {error}
            </div>
          )}

          <div className="royal-parchment space-y-4 p-6 text-xs">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#f5c85c]/60 bg-gradient-to-b from-[#173f78] to-[#0a1d3d]">
                <ShieldCheck className="h-6 w-6 text-[#ffd977]" />
              </div>
              <div>
                <h2 className="font-royal text-base font-black text-[#ffe694]">
                  Royal Admin Sign-In
                </h2>
                <p className="text-[11px] text-[#9bb8d8]">
                  Sign in with your verified administrator account or unlock with a server key.
                </p>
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
                    data-testid="admin-portal-email-input"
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
                    data-testid="admin-portal-password-input"
                    className="royal-input w-full px-3 py-2.5"
                    required
                  />
                </label>
                <button
                  type="submit"
                  disabled={loading}
                  data-testid="admin-portal-signin-btn"
                  className="royal-btn-emerald w-full text-xs"
                >
                  {loading ? 'Verifying Credentials...' : 'Enter Command Center'}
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
                    data-testid="admin-portal-key-input"
                    className="royal-input w-full px-3 py-2.5 font-mono"
                    required
                  />
                </label>
                <button
                  type="submit"
                  disabled={loading}
                  data-testid="admin-portal-unlock-btn"
                  className="royal-btn-emerald w-full text-xs"
                >
                  {loading ? 'Unlocking...' : 'Unlock with Key'}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // AUTHORIZED STATE: FULL ROYAL ADMIN SHELL (SIDEBAR + CONTENT)
  // =========================================================================
  return (
    <div className="royal-screen" data-testid="admin-portal-view">
      <img src={PAGE_BACKDROPS.admin} alt="" aria-hidden="true" className="royal-screen-backdrop" />
      <div className="royal-screen-vignette" />

      <div className="relative z-10 flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Desktop Persistent Sidebar */}
        <aside className="hidden w-64 shrink-0 flex-col justify-between border-r border-[#e4b144]/35 bg-[#07142b]/95 p-4 backdrop-blur-md lg:flex">
          <div className="space-y-5">
            {/* Brand Crest */}
            <div className="flex items-center gap-3 border-b border-[#e4b144]/25 pb-4">
              <img
                src="/favicon.svg"
                alt="Fortress Battle"
                className="h-10 w-10 rounded-xl shadow-[0_0_16px_rgba(245,194,76,0.35)]"
              />
              <div className="min-w-0">
                <div className="truncate font-royal text-sm font-black tracking-wide text-[#ffe799]">
                  FORTRESS BATTLE
                </div>
                <div className="flex items-center gap-1.5 text-[10px] font-extrabold tracking-wider text-[#6bf2b0] uppercase">
                  <span className="h-2 w-2 rounded-full bg-[#3ee895] shadow-[0_0_8px_#3ee895]" />
                  Admin Console {system ? `v${system.version}` : ''}
                </div>
              </div>
            </div>

            {/* Navigation Menu */}
            <nav className="space-y-1.5" aria-label="Admin Navigation">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    data-testid={`admin-nav-${item.id}`}
                    onClick={() => navigateSection(item.id)}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-extrabold transition ${
                      active
                        ? 'border-[#f5c85c] bg-gradient-to-r from-[#174685] to-[#0f2c59] text-[#fff6d6] shadow-[0_0_18px_rgba(56,151,240,0.28)]'
                        : 'border-transparent bg-transparent text-[#b8d0eb] hover:border-[#e4b144]/30 hover:bg-[#0d2244]/80 hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className={`h-4 w-4 ${active ? 'text-[#ffd977]' : 'text-[#7ca4cf]'}`} />
                      <span>{item.label}</span>
                    </span>
                    {item.badge !== undefined && (
                      <span
                        className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-black ${
                          item.badgeTone === 'crimson'
                            ? 'bg-[#6e161d] text-[#ffc4c4]'
                            : item.badgeTone === 'amber'
                              ? 'bg-[#4f3307] text-[#ffe18d]'
                              : 'bg-[#0b4730] text-[#8effca]'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Sidebar Footer: Identity & Exit */}
          <div className="space-y-2.5 border-t border-[#e4b144]/25 pt-4 text-xs">
            <div className="rounded-xl border border-[#4ee89d]/35 bg-[#0a2d24]/80 px-3 py-2">
              <div className="flex items-center gap-1.5 text-[10px] font-black tracking-wider text-[#6bf2b0] uppercase">
                <ShieldCheck className="h-3.5 w-3.5" />
                {isSessionAdmin ? 'Verified Admin' : 'Key Session'}
              </div>
              <div className="mt-0.5 truncate font-semibold text-[#e6f2ff]">
                {snap.account?.email ?? 'Server API Key'}
              </div>
            </div>

            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={onBack}
                className="royal-btn-brass flex-1 !min-h-[36px] text-xs"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Game
              </button>
              {isSessionAdmin ? (
                <button
                  type="button"
                  onClick={() => void client.logout().then(() => handleLock())}
                  title="Sign out admin session"
                  className="royal-btn-crimson !min-h-[36px] px-2.5 text-xs"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleLock}
                  title="Lock key session"
                  className="royal-btn-crimson !min-h-[36px] px-2.5 text-xs"
                >
                  <Lock className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        </aside>

        {/* Main Right Area */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {/* Top Bar */}
          <header className="royal-header !shrink-0">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onBack}
                className="royal-btn-brass !min-h-[34px] px-2.5 text-xs lg:hidden"
              >
                <ArrowLeft className="h-4 w-4" />
                Game
              </button>
              <div>
                <h1 className="royal-title text-base sm:text-lg">
                  {navItems.find((n) => n.id === section)?.label ?? 'Command Center'}
                </h1>
                <p className="text-[11px] font-semibold text-[#b8d4f0]">
                  {section === 'overview' && 'Live platform pulse, shortcuts & operational status'}
                  {section === 'analytics' && 'Onboarding, Gameplay & Store drop-off funnels'}
                  {section === 'quests' && 'Story Campaign win rates, early KOs, star mastery & per-quest balance status'}
                  {section === 'battles' && 'Per-game FPS performance, match durations & battle recaps'}
                  {section === 'players' && 'Search accounts, grant Gold/Gems, moderate & verify'}
                  {section === 'moderation' && 'Anti-cheat flags, GDPR Art. 22 appeals & abuse logs'}
                  {section === 'campaigns' && 'Send test emails or broadcast to verified opted-in players'}
                  {section === 'system' && 'Server vitals, live PvP rooms, SMTP & GDPR retention'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(section === 'analytics' || section === 'quests') && (
                <>
                  {([7, 30, 90] as const).map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => setDays(w)}
                      className={
                        days === w
                          ? 'royal-btn-sapphire !min-h-[34px] px-2.5 text-xs'
                          : 'royal-btn-parchment !min-h-[34px] px-2.5 text-xs font-extrabold'
                      }
                    >
                      {w}d
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={
                      section === 'quests' ? handleDownloadQuestsJson : handleDownloadAnalyticsJson
                    }
                    disabled={section === 'quests' ? !questsReport : !analytics}
                    className="royal-btn-emerald !min-h-[34px] px-3 text-xs"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Export JSON
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => void handleRefreshAll()}
                disabled={loading}
                className="royal-btn-brass !min-h-[34px] px-3 text-xs"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>
          </header>

          {/* Mobile Horizontal Nav Bar */}
          <nav className="royal-subbar flex shrink-0 items-center gap-1.5 overflow-x-auto px-3 py-2 lg:hidden">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateSection(item.id)}
                  className={
                    active
                      ? 'royal-btn-sapphire !min-h-[34px] shrink-0 px-3 text-xs'
                      : 'royal-btn-parchment !min-h-[34px] shrink-0 px-3 text-xs font-extrabold'
                  }
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.shortLabel}</span>
                </button>
              );
            })}
          </nav>

          {/* Scrollable Workspace Content */}
          <main className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
            {notice && (
              <div className="flex items-center justify-between gap-2 rounded-xl border-2 border-[#4ee89d] bg-[#0a3c29]/95 px-4 py-2.5 text-xs font-bold text-[#d4ffea]">
                <span className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#5cf2a4]" />
                  {notice}
                </span>
                <button type="button" onClick={() => setNotice(null)} className="text-[11px] underline">
                  Dismiss
                </button>
              </div>
            )}
            {error && (
              <div className="flex items-center justify-between gap-2 rounded-xl border-2 border-[#ff7366] bg-[#4b1214]/95 px-4 py-2.5 text-xs font-bold text-[#ffe1de]">
                <span className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-[#ff8b80]" />
                  {error}
                </span>
                <button type="button" onClick={() => setError(null)} className="text-[11px] underline">
                  Dismiss
                </button>
              </div>
            )}

            {/* =============================================================== */}
            {/* SECTION 1: COMMAND CENTER OVERVIEW (/admin)                     */}
            {/* =============================================================== */}
            {section === 'overview' && (
              <div className="space-y-4">
                {/* Executive KPI Strip */}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
                  {[
                    {
                      label: 'Total Players',
                      val: analytics?.overview.totalAccounts.toLocaleString() ?? '—',
                      sub: `${analytics?.overview.registeredAccounts ?? 0} registered • ${analytics?.overview.verifiedEmailAccounts ?? 0} verified`,
                      accent: 'text-[#ffe799]',
                    },
                    {
                      label: 'Matches (30d)',
                      val: analytics?.overview.matchesInWindow.toLocaleString() ?? '—',
                      sub: `${analytics?.overview.totalMatches ?? 0} all-time battles`,
                      accent: 'text-[#5cf2a4]',
                    },
                    {
                      label: 'Live Online',
                      val: String(system?.liveWsConnections ?? 0),
                      sub: `${system?.activeRooms.length ?? 0} active PvP rooms`,
                      accent: 'text-[#72e6ff]',
                    },
                    {
                      label: 'Active Sessions',
                      val: analytics?.overview.activeSessions.toLocaleString() ?? '—',
                      sub: `${analytics?.overview.guestAccounts ?? 0} guest profiles`,
                      accent: 'text-[#e2c6ff]',
                    },
                    {
                      label: 'Email Audience',
                      val: String(system?.optedInSubscribers ?? analytics?.overview.marketingOptInAccounts ?? 0),
                      sub: `SMTP: ${system?.emailMode?.toUpperCase() ?? '—'}`,
                      accent: 'text-[#ffd262]',
                    },
                    {
                      label: 'Moderation Queue',
                      val: String((system?.pendingAppeals ?? 0) + (system?.flaggedReports ?? 0)),
                      sub: `${system?.pendingAppeals ?? 0} Art. 22 appeals`,
                      accent:
                        (system?.pendingAppeals ?? 0) > 0 ? 'text-[#ff8b80]' : 'text-[#5cf2a4]',
                    },
                  ].map((k) => (
                    <div key={k.label} className="royal-parchment-inset p-3.5">
                      <div className="text-[10px] font-bold tracking-wider text-[#8ea9c9] uppercase">
                        {k.label}
                      </div>
                      <div className={`mt-1 font-royal text-2xl font-black ${k.accent}`}>{k.val}</div>
                      <div className="mt-1 text-[11px] font-semibold text-[#b8d0eb]">{k.sub}</div>
                    </div>
                  ))}
                </div>

                {/* Steepest Funnel Drop-Off Alert Banner */}
                {steepestDropAlert && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#f59e0b]/55 bg-gradient-to-r from-[#3a2007]/90 via-[#1f182e]/90 to-[#0e2042]/90 px-4 py-3 text-xs">
                    <div className="flex items-center gap-3">
                      <AlertTriangle className="h-5 w-5 shrink-0 text-[#ffd262]" />
                      <div>
                        <div className="font-royal text-sm font-black text-[#ffe694]">
                          Biggest Conversion Drop-Off Detected ({steepestDropAlert.funnelName} Funnel)
                        </div>
                        <p className="text-[#d6e6f8]">
                          Step <strong>{steepestDropAlert.stepLabel}</strong> shows a{' '}
                          <span className="font-mono font-black text-[#ff8b80]">
                            -{steepestDropAlert.dropPct}%
                          </span>{' '}
                          drop-off from the previous step.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigateSection('analytics')}
                      className="royal-btn-gold !min-h-[34px] px-3.5 text-xs"
                    >
                      Open Funnels &amp; Analytics
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                {/* Operational Launchpad Cards */}
                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                  {[
                    {
                      id: 'analytics' as const,
                      title: 'Funnels & Drop-Off Analytics',
                      desc: 'Inspect Onboarding, Gameplay, and Store conversion rates, daily activity bars, consent posture, and top screens.',
                      stat: `${analytics?.overview.telemetryEventsInWindow ?? 0} tracked events (30d)`,
                      icon: BarChart3,
                      cta: 'Open Analytics',
                      accent: 'text-[#72e6ff]',
                    },
                    {
                      id: 'quests' as const,
                      title: 'Story Quests & Balance Status',
                      desc: 'Track win rates, early KOs (0 shots fired), abandon rates, remaining HP, and automated balance health across all 20 Quests.',
                      stat:
                        questsReport && questsReport.overview.settledAttempts > 0
                          ? `${questsReport.overview.overallWinRatePct ?? 0}% win rate • ${questsReport.flaggedQuests.length} flagged`
                          : `${questsReport?.overview.totalAttempts ?? 0} quest attempts tracked`,
                      icon: Target,
                      cta: 'Inspect Quests',
                      accent: 'text-[#5cf2a4]',
                    },
                    {
                      id: 'battles' as const,
                      title: 'Battles & Game Performance',
                      desc: 'Inspect previous battles with full turn-by-turn recaps, durations, FPS, p95 frame pacing, and lag detection by device or map.',
                      stat: `${analytics?.overview.totalMatches ?? 0} battles recorded`,
                      icon: Gauge,
                      cta: 'Review Battles',
                      accent: 'text-[#ffe799]',
                    },
                    {
                      id: 'players' as const,
                      title: 'Players & Economy Controls',
                      desc: 'Search any commander, grant or adjust Gold & Gems via auditable ledger, verify emails, revoke sessions, or suspend accounts.',
                      stat: `${analytics?.overview.totalAccounts ?? 0} accounts indexed`,
                      icon: Users,
                      cta: 'Manage Players',
                      accent: 'text-[#5cf2a4]',
                    },
                    {
                      id: 'moderation' as const,
                      title: 'Fair Play & Anti-Cheat Queue',
                      desc: 'Review automated ballistic anomaly flags, decide GDPR Art. 22 human appeals, and inspect player chat abuse reports.',
                      stat: `${system?.pendingAppeals ?? 0} pending appeals • ${system?.flaggedReports ?? 0} flagged`,
                      icon: ShieldAlert,
                      cta: 'Review Queue',
                      accent: 'text-[#ff8b80]',
                    },
                    {
                      id: 'campaigns' as const,
                      title: 'Game-Art Email Campaigns',
                      desc: 'Dispatch test emails or live RFC 8058 broadcasts using all 6 branded Fortress Battle marketing templates via Stalwart SMTP.',
                      stat: `${system?.optedInSubscribers ?? 0} verified opt-in subscribers`,
                      icon: Mail,
                      cta: 'Open Campaigns',
                      accent: 'text-[#ffd262]',
                    },
                    {
                      id: 'system' as const,
                      title: 'System Health & Compliance',
                      desc: 'Monitor API uptime, memory, SQLite size, active WebSocket PvP rooms, Turnstile status, SMTP checks, and GDPR retention purge.',
                      stat: system
                        ? `Up ${formatUptime(system.uptimeSec)} • ${system.memoryRssMb} MB RSS`
                        : 'Checking runtime...',
                      icon: ServerCog,
                      cta: 'Inspect System',
                      accent: 'text-[#d4a6ff]',
                    },
                  ].map((card) => {
                    const Icon = card.icon;
                    return (
                      <div
                        key={card.id}
                        className="royal-parchment flex flex-col justify-between gap-3 p-4 transition hover:border-[#f5c85c]"
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <Icon className={`h-5 w-5 ${card.accent}`} />
                              <h2 className="font-royal text-sm font-black text-[#ffe799]">
                                {card.title}
                              </h2>
                            </div>
                          </div>
                          <p className="text-xs leading-relaxed text-[#bdd4ec]">{card.desc}</p>
                        </div>
                        <div className="flex items-center justify-between gap-2 border-t border-[#e4b144]/25 pt-3">
                          <span className="font-mono text-[11px] font-bold text-[#8fb4db]">
                            {card.stat}
                          </span>
                          <button
                            type="button"
                            onClick={() => navigateSection(card.id)}
                            data-testid={`admin-card-${card.id}`}
                            className="royal-btn-sapphire !min-h-[32px] px-3 text-[11px]"
                          >
                            {card.cta}
                            <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Live PvP Rooms + Recent Matches */}
                <div className="grid gap-4 lg:grid-cols-2">
                  <div className="royal-parchment space-y-2.5 p-4 text-xs">
                    <div className="flex items-center justify-between">
                      <h3 className="flex items-center gap-2 font-royal text-sm font-black text-[#ffe694]">
                        <Wifi className="h-4 w-4 text-[#5cf2a4]" />
                        Live PvP Rooms ({system?.activeRooms.length ?? 0})
                      </h3>
                      <span className="font-mono text-[11px] text-[#72e6ff]">
                        {system?.liveWsConnections ?? 0} WS sockets
                      </span>
                    </div>
                    {!system || system.activeRooms.length === 0 ? (
                      <div className="royal-parchment-inset p-4 text-center text-[#8ea9c9]">
                        No active multiplayer rooms right now.
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {system.activeRooms.map((r) => (
                          <div
                            key={r.roomCode}
                            className="royal-parchment-inset flex items-center justify-between px-3 py-2"
                          >
                            <div>
                              <span className="font-mono font-black text-[#ffe799]">{r.roomCode}</span>
                              <span className="ml-2 text-[#c6dcf2]">
                                {r.mode} • {r.mapId}
                              </span>
                            </div>
                            <span className="rounded bg-[#0a3c29] px-2 py-0.5 font-mono text-[10px] font-bold text-[#6bf2b0]">
                              {r.started ? 'IN BATTLE' : 'LOBBY'} ({r.playerCount}/{r.maxPlayers})
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="royal-parchment space-y-2.5 p-4 text-xs">
                    <div className="flex items-center justify-between">
                      <h3 className="flex items-center gap-2 font-royal text-sm font-black text-[#ffe694]">
                        <Swords className="h-4 w-4 text-[#ffd262]" />
                        Recent Completed Battles
                      </h3>
                      <button
                        type="button"
                        onClick={() => navigateSection('battles')}
                        className="text-[11px] font-extrabold text-[#72e6ff] underline hover:text-white"
                      >
                        View All &amp; Perf →
                      </button>
                    </div>
                    {!system || system.recentMatches.length === 0 ? (
                      <div className="royal-parchment-inset p-4 text-center text-[#8ea9c9]">
                        No recorded matches yet.
                      </div>
                    ) : (
                      <div className="max-h-60 space-y-1.5 overflow-y-auto pr-1">
                        {system.recentMatches.slice(0, 8).map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => void handleOpenAdminBattle(m.id)}
                            className="royal-parchment-inset flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left transition hover:border-[#72e6ff]"
                          >
                            <div className="min-w-0 truncate">
                              <strong className="text-[#eef6ff]">{m.displayName ?? 'Guest'}</strong>
                              <span className="ml-1.5 text-[11px] text-[#9bb8d8]">
                                {m.mode.replace(/_/g, ' ')} • {m.mapId.replace(/_/g, ' ')}
                              </span>
                            </div>
                            <div className="flex shrink-0 items-center gap-2 font-mono text-[10px]">
                              <span className="text-[#ffe799]">{formatDurationSec(m.durationSec)}</span>
                              <span
                                className={
                                  m.won ? 'font-black text-[#5cf2a4]' : 'font-bold text-[#ff9389]'
                                }
                              >
                                {m.won ? 'WIN' : 'LOSS'}
                              </span>
                              <span className="text-[#72e6ff]">
                                {loadingBattleId === m.id ? '...' : 'Recap'}
                              </span>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* =============================================================== */}
            {/* SECTION 2: FUNNELS & ANALYTICS (/admin/analytics)               */}
            {/* =============================================================== */}
            {section === 'analytics' && analytics && <AdminAnalyticsPanels data={analytics} />}

            {/* =============================================================== */}
            {/* SECTION 2A: STORY QUESTS WIN RATES & BALANCE (/admin/quests)    */}
            {/* =============================================================== */}
            {section === 'quests' && (
              <div className="space-y-4 text-xs" data-testid="admin-quests-panel">
                {/* Executive Quest Balance KPI Strip */}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
                  {[
                    {
                      label: `Quest Attempts (${days}d)`,
                      val: questsReport?.overview.totalAttempts.toLocaleString() ?? '0',
                      sub: `${questsReport?.overview.settledAttempts ?? 0} completed • ${questsReport?.overview.uniquePlayers ?? 0} players`,
                      accent: 'text-[#ffe799]',
                    },
                    {
                      label: 'Overall Win Rate',
                      val:
                        questsReport?.overview.overallWinRatePct != null
                          ? `${questsReport.overview.overallWinRatePct}%`
                          : '—',
                      sub: `${questsReport?.overview.wins ?? 0}W • ${questsReport?.overview.losses ?? 0}L`,
                      accent: 'text-[#5cf2a4]',
                    },
                    {
                      label: 'Pro Objective Rate',
                      val:
                        questsReport?.overview.overallObjectiveRatePct != null
                          ? `${questsReport.overview.overallObjectiveRatePct}%`
                          : '—',
                      sub: 'Lesson mastery on completed runs',
                      accent: 'text-[#72e6ff]',
                    },
                    {
                      label: 'Early KOs (0 Shots)',
                      val: String(questsReport?.overview.diedBeforeShootingCount ?? 0),
                      sub:
                        questsReport?.overview.diedBeforeShootingPct != null
                          ? `${questsReport.overview.diedBeforeShootingPct}% of completed runs`
                          : 'Zero no-shot deaths',
                      accent:
                        (questsReport?.overview.diedBeforeShootingCount ?? 0) > 0
                          ? 'text-[#ff7e70]'
                          : 'text-[#5cf2a4]',
                    },
                    {
                      label: 'Abandon Rate',
                      val:
                        questsReport?.overview.overallAbandonRatePct != null
                          ? `${questsReport.overview.overallAbandonRatePct}%`
                          : '—',
                      sub: `${questsReport?.overview.abandoned ?? 0} mid-quest exits`,
                      accent:
                        (questsReport?.overview.overallAbandonRatePct ?? 0) >= 35
                          ? 'text-[#ffd262]'
                          : 'text-[#e2c6ff]',
                    },
                    {
                      label: 'Quest Health Status',
                      val: `${questsReport?.overview.balancedQuestsCount ?? 0} / 20`,
                      sub: `${questsReport?.overview.tooHardQuestsCount ?? 0} too hard • ${questsReport?.overview.tooEasyQuestsCount ?? 0} too easy`,
                      accent:
                        (questsReport?.overview.tooHardQuestsCount ?? 0) > 0
                          ? 'text-[#ff8b80]'
                          : 'text-[#5cf2a4]',
                    },
                  ].map((k) => (
                    <div key={k.label} className="royal-parchment-inset p-3.5">
                      <div className="text-[10px] font-bold tracking-wider text-[#8ea9c9] uppercase">
                        {k.label}
                      </div>
                      <div className={`mt-1 font-royal text-2xl font-black ${k.accent}`}>{k.val}</div>
                      <div className="mt-1 text-[11px] font-semibold text-[#b8d0eb]">{k.sub}</div>
                    </div>
                  ))}
                </div>

                {/* Automated Unbalanced / Bottleneck Quests Alert */}
                {questsReport && questsReport.flaggedQuests.length > 0 && (
                  <div
                    data-testid="admin-quests-alerts"
                    className="rounded-2xl border border-[#ff7f6e]/60 bg-gradient-to-r from-[#3d1316]/92 via-[#281629]/92 to-[#0e2040]/92 p-4"
                  >
                    <div className="mb-2 flex items-center gap-2 font-royal text-sm font-black text-[#ffd89b]">
                      <AlertTriangle className="h-4 w-4 shrink-0 text-[#ff8b80]" />
                      <span>
                        {questsReport.flaggedQuests.length} Quest(s) Outside Target Balance Band
                      </span>
                    </div>
                    <div className="grid gap-2 md:grid-cols-2">
                      {questsReport.flaggedQuests.map((fq) => (
                        <div
                          key={fq.stage}
                          className="flex items-start justify-between gap-2 rounded-xl border border-[#ff8b80]/35 bg-[#09162d]/80 px-3 py-2"
                        >
                          <div className="min-w-0">
                            <div className="font-extrabold text-[#fff4d4]">
                              Quest #{fq.stage} ({`Act ${fq.act}`}) — {fq.title}
                            </div>
                            <p className="mt-0.5 text-[11px] text-[#cfe3fb]">{fq.balanceDiagnosis}</p>
                          </div>
                          <span
                            className={`shrink-0 rounded px-2 py-0.5 font-mono text-[10px] font-black uppercase ${
                              fq.balanceStatus === 'critical_hard'
                                ? 'bg-[#7a161e] text-[#ffd0d0]'
                                : fq.balanceStatus === 'slightly_hard'
                                  ? 'bg-[#5c3608] text-[#ffe49c]'
                                  : 'bg-[#124559] text-[#a8f0ff]'
                            }`}
                          >
                            {fq.winRatePct != null ? `${fq.winRatePct}% WIN` : 'ALERT'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Act & Balance Health Filters + 20-Quest Balance Matrix */}
                <div className="royal-parchment space-y-3 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-royal text-sm font-black text-[#ffe694]">
                        All 20 Story Quests — Win Rate &amp; Balance Matrix
                      </h2>
                      <p className="text-[11px] text-[#9bb8d8]">
                        Compares live win rate, remaining HP, turns, and 0-shot deaths against each Act&apos;s target band.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          { id: 'all', label: 'All Acts (20)' },
                          { id: 1, label: 'Act I (1–5)' },
                          { id: 2, label: 'Act II (6–10)' },
                          { id: 3, label: 'Act III (11–15)' },
                          { id: 4, label: 'Act IV (16–20)' },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={String(tab.id)}
                          type="button"
                          onClick={() => setQuestActFilter(tab.id)}
                          className={
                            questActFilter === tab.id
                              ? 'royal-btn-sapphire !min-h-[30px] px-2.5 text-[11px]'
                              : 'royal-btn-parchment !min-h-[30px] px-2.5 text-[11px] font-bold'
                          }
                        >
                          {tab.label}
                        </button>
                      ))}
                      <span className="mx-1 h-4 w-px bg-[#e4b144]/30" />
                      {(
                        [
                          { id: 'all', label: 'All Status' },
                          { id: 'flagged', label: 'Needs Tuning' },
                          { id: 'balanced', label: 'Balanced' },
                          { id: 'no_data', label: 'No Data' },
                        ] as const
                      ).map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => setQuestHealthFilter(st.id)}
                          className={
                            questHealthFilter === st.id
                              ? 'royal-btn-gold !min-h-[30px] px-2.5 text-[11px]'
                              : 'royal-btn-parchment !min-h-[30px] px-2.5 text-[11px] font-bold'
                          }
                        >
                          {st.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="overflow-x-auto" data-testid="admin-quests-table">
                    <table className="w-full min-w-[920px] border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#e4b144]/30 text-[10px] font-black tracking-wider text-[#8fb4db] uppercase">
                          <th className="py-2 pr-3">Quest</th>
                          <th className="px-2 py-2">Balance Status</th>
                          <th className="px-2 py-2">Attempts (W / L / Abn)</th>
                          <th className="px-2 py-2">Win Rate vs Target</th>
                          <th className="px-2 py-2">Stars &amp; Obj</th>
                          <th className="px-2 py-2">Pace &amp; HP Left</th>
                          <th className="px-2 py-2">0-Shot / Pitfall KOs</th>
                          <th className="py-2 pl-2">Balance Diagnosis</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#e4b144]/15">
                        {filteredQuests.map((q) => {
                          const statusMeta: Record<
                            QuestBalanceHealth,
                            { label: string; cls: string; bar: string }
                          > = {
                            balanced: {
                              label: 'BALANCED',
                              cls: 'border-[#4ee89d]/60 bg-[#0b3f2b] text-[#9affcf]',
                              bar: 'bg-[#42e695]',
                            },
                            critical_hard: {
                              label: 'TOO HARD',
                              cls: 'border-[#ff7366]/70 bg-[#5c1319] text-[#ffd1cc]',
                              bar: 'bg-[#ff5f52]',
                            },
                            slightly_hard: {
                              label: 'HARD',
                              cls: 'border-[#fbbf24]/65 bg-[#4d3006] text-[#ffe59e]',
                              bar: 'bg-[#f59e0b]',
                            },
                            too_easy: {
                              label: 'TOO EASY',
                              cls: 'border-[#67e8f9]/65 bg-[#0c3b4e] text-[#b4f5ff]',
                              bar: 'bg-[#38bdf8]',
                            },
                            no_data: {
                              label: 'AWAITING DATA',
                              cls: 'border-[#64748b]/50 bg-[#0f1f38] text-[#9cb5d4]',
                              bar: 'bg-[#475569]',
                            },
                          };
                          const sm = statusMeta[q.balanceStatus];
                          return (
                            <tr
                              key={q.stage}
                              data-testid={`admin-quest-row-${q.stage}`}
                              className="hover:bg-[#0d2347]/55"
                            >
                              <td className="py-2.5 pr-3">
                                <div className="flex items-center gap-1.5 font-extrabold text-[#fff4d1]">
                                  <span className="rounded bg-[#132d59] px-1.5 py-0.5 font-mono text-[10px] text-[#72e6ff]">
                                    #{q.stage}
                                  </span>
                                  {q.isBossStage && (
                                    <Crown className="h-3.5 w-3.5 shrink-0 text-[#ffd262]" />
                                  )}
                                  <span>{q.title}</span>
                                </div>
                                <div className="mt-0.5 text-[10.5px] text-[#8fb4db]">
                                  Act {q.act} • {q.mapId.replace(/_/g, ' ')} •{' '}
                                  {q.recommendedWeaponId.replace(/_/g, ' ')}
                                </div>
                              </td>
                              <td className="px-2 py-2.5">
                                <span
                                  className={`inline-block rounded-md border px-2 py-0.5 font-mono text-[10px] font-black ${sm.cls}`}
                                >
                                  {sm.label}
                                </span>
                              </td>
                              <td className="px-2 py-2.5 font-mono text-[11px]">
                                <div className="font-bold text-[#eef6ff]">
                                  <span className="text-[#5cf2a4]">{q.wins}W</span> /{' '}
                                  <span className="text-[#ff9389]">{q.losses}L</span> /{' '}
                                  <span className="text-[#ffd262]">{q.abandoned}A</span>
                                </div>
                                <div className="text-[10px] text-[#8ea9c9]">
                                  {q.attemptsStarted} started • {q.uniquePlayers} players
                                </div>
                              </td>
                              <td className="px-2 py-2.5">
                                <div className="flex items-center justify-between font-mono text-[11px]">
                                  <strong className="text-[#fff5d6]">
                                    {q.winRatePct != null ? `${q.winRatePct}%` : '—'}
                                  </strong>
                                  <span className="text-[10px] text-[#8ea9c9]">
                                    target {q.targetWinRateMinPct}–{q.targetWinRateMaxPct}%
                                  </span>
                                </div>
                                <div className="mt-1 h-2 w-32 overflow-hidden rounded-full bg-[#071429]">
                                  <div
                                    className={`h-full rounded-full ${sm.bar}`}
                                    style={{ width: `${Math.min(100, q.winRatePct ?? 0)}%` }}
                                  />
                                </div>
                              </td>
                              <td className="px-2 py-2.5 font-mono text-[11px] text-[#dbeafe]">
                                <div>{q.avgStars != null ? `${q.avgStars.toFixed(1)} ★` : '—'}</div>
                                <div className="text-[10px] text-[#8ea9c9]">
                                  Obj: {q.objectiveRatePct != null ? `${q.objectiveRatePct}%` : '—'}
                                </div>
                              </td>
                              <td className="px-2 py-2.5 font-mono text-[11px] text-[#dbeafe]">
                                <div>{q.avgTurns != null ? `${q.avgTurns} turns` : '—'}</div>
                                <div className="text-[10px] text-[#8ea9c9]">
                                  HP: {q.avgRemainingHpPct != null ? `${q.avgRemainingHpPct}%` : '—'} • Acc:{' '}
                                  {q.accuracyPct != null ? `${q.accuracyPct}%` : '—'}
                                </div>
                              </td>
                              <td className="px-2 py-2.5 font-mono text-[11px]">
                                <div
                                  className={
                                    q.diedBeforeShootingCount > 0
                                      ? 'font-black text-[#ff7e70]'
                                      : 'text-[#8ea9c9]'
                                  }
                                >
                                  0-Shot: {q.diedBeforeShootingCount}
                                  {q.diedBeforeShootingPct != null ? ` (${q.diedBeforeShootingPct}%)` : ''}
                                </div>
                                <div className="text-[10px] text-[#8ea9c9]">
                                  Pitfall: {q.pitfallDeaths}
                                  {q.pitfallDeathPct != null ? ` (${q.pitfallDeathPct}%)` : ''}
                                </div>
                              </td>
                              <td className="max-w-xs py-2.5 pl-2 text-[11px] leading-snug text-[#c6dcf4]">
                                {q.balanceDiagnosis}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Recent Quest Attempts Feed */}
                <div className="royal-parchment space-y-2.5 p-4">
                  <h3 className="font-royal text-sm font-black text-[#ffe694]">
                    Recent Story Quest Attempts ({questsReport?.recentAttempts.length ?? 0})
                  </h3>
                  {!questsReport || questsReport.recentAttempts.length === 0 ? (
                    <div className="royal-parchment-inset p-4 text-center text-[#8ea9c9]">
                      No Story Quest attempts recorded in this window yet.
                    </div>
                  ) : (
                    <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
                      {questsReport.recentAttempts.slice(0, 25).map((att) => (
                        <div
                          key={att.attemptId}
                          className="royal-parchment-inset flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                        >
                          <div className="min-w-0">
                            <strong className="text-[#eef6ff]">{att.displayName ?? 'Commander'}</strong>
                            <span className="ml-2 font-bold text-[#ffe694]">
                              Quest #{att.stage} — {att.stageTitle}
                            </span>
                            <span className="ml-2 text-[11px] text-[#8fb4db]">
                              ({att.weaponId.replace(/_/g, ' ')} • {att.mapId.replace(/_/g, ' ')})
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2.5 font-mono text-[10.5px]">
                            <span className="text-[#cfe3fa]">
                              {att.turns}t • {att.shotsHit}/{att.shotsFired} shots
                            </span>
                            {att.status === 'won' && (
                              <span className="text-[#ffe28a]">
                                {'★'.repeat(att.starsEarned)} ({att.remainingHpPct}% HP)
                              </span>
                            )}
                            {att.status === 'lost' && (
                              <span className="text-[#ff9c92]">
                                KO: {att.koReason}
                                {att.diedBeforeShooting ? ' [0-SHOT!]' : ''}
                              </span>
                            )}
                            <span
                              className={`rounded px-2 py-0.5 font-black uppercase ${
                                att.status === 'won'
                                  ? 'bg-[#0b3f2b] text-[#7effc1]'
                                  : att.status === 'lost'
                                    ? 'bg-[#5c1319] text-[#ffc4be]'
                                    : att.status === 'abandoned'
                                      ? 'bg-[#4d3006] text-[#ffe294]'
                                      : 'bg-[#123363] text-[#9be4ff]'
                              }`}
                            >
                              {att.status}
                            </span>
                            <span className="text-[#8ea9c9]">{formatRelativeTime(att.updatedAt)}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* =============================================================== */}
            {/* SECTION 2B: BATTLES & GAME PERFORMANCE (/admin/battles)         */}
            {/* =============================================================== */}
            {section === 'battles' && (
              <div className="space-y-4 text-xs">
                {/* Aggregate Performance Health KPIs */}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
                  {[
                    {
                      label: 'Avg FPS (Tracked)',
                      val:
                        battlesData?.performanceOverview.avgFps != null
                          ? `${battlesData.performanceOverview.avgFps} FPS`
                          : '—',
                      sub: `${battlesData?.performanceOverview.trackedMatches ?? 0} tracked battles`,
                      accent: 'text-[#5cf2a4]',
                    },
                    {
                      label: 'Avg p95 Frame Time',
                      val:
                        battlesData?.performanceOverview.avgP95FrameMs != null
                          ? `${battlesData.performanceOverview.avgP95FrameMs} ms`
                          : '—',
                      sub: 'Target ≤ 22 ms (60 FPS)',
                      accent: 'text-[#72e6ff]',
                    },
                    {
                      label: 'Smooth Games (50+ FPS)',
                      val:
                        battlesData?.performanceOverview.smoothMatchesPct != null
                          ? `${battlesData.performanceOverview.smoothMatchesPct}%`
                          : '—',
                      sub: `S:${battlesData?.performanceOverview.gradeCounts.S ?? 0} A:${battlesData?.performanceOverview.gradeCounts.A ?? 0} B:${battlesData?.performanceOverview.gradeCounts.B ?? 0} C/D:${(battlesData?.performanceOverview.gradeCounts.C ?? 0) + (battlesData?.performanceOverview.gradeCounts.D ?? 0)}`,
                      accent: 'text-[#ffe799]',
                    },
                    {
                      label: 'Avg Match Duration',
                      val: formatDurationSec(battlesData?.performanceOverview.avgDurationSec ?? 0),
                      sub: `${battlesData?.performanceOverview.avgTurns ?? 0} avg turns`,
                      accent: 'text-[#ffd262]',
                    },
                    {
                      label: 'Battles Matching Filter',
                      val: String(battlesData?.total ?? 0),
                      sub: 'Click any row for full recap',
                      accent: 'text-[#dceafc]',
                    },
                    {
                      label: 'Low-FPS Alerts (<45)',
                      val: String(
                        (battlesData?.performanceOverview.gradeCounts.C ?? 0) +
                          (battlesData?.performanceOverview.gradeCounts.D ?? 0),
                      ),
                      sub: 'Filter Low FPS to inspect',
                      accent:
                        (battlesData?.performanceOverview.gradeCounts.C ?? 0) +
                          (battlesData?.performanceOverview.gradeCounts.D ?? 0) >
                        0
                          ? 'text-[#ff8b80]'
                          : 'text-[#5cf2a4]',
                    },
                  ].map((k) => (
                    <div key={k.label} className="royal-parchment-inset p-3 text-center">
                      <div className="text-[10px] font-bold tracking-wider text-[#8ea9c9] uppercase">
                        {k.label}
                      </div>
                      <div className={`mt-1 font-royal text-xl font-black ${k.accent}`}>{k.val}</div>
                      <div className="mt-0.5 text-[10px] font-semibold text-[#9bb8d8]">{k.sub}</div>
                    </div>
                  ))}
                </div>

                {/* Device Class & Map Performance Breakdown */}
                {battlesData && (
                  <div className="grid gap-4 lg:grid-cols-2">
                    <div className="royal-parchment space-y-2.5 p-4">
                      <h2 className="flex items-center gap-2 font-royal text-sm font-black text-[#ffe694]">
                        <Gauge className="h-4 w-4 text-[#72e6ff]" />
                        Performance by Device Class
                      </h2>
                      {battlesData.performanceOverview.byDevice.length === 0 ? (
                        <p className="text-[#8ea9c9]">
                          No client FPS telemetry recorded yet — complete any battle to populate
                          desktop/mobile/tablet frame pacing stats.
                        </p>
                      ) : (
                        <div className="space-y-1.5">
                          {battlesData.performanceOverview.byDevice.map((d) => (
                            <div
                              key={d.deviceClass}
                              className="royal-parchment-inset flex items-center justify-between px-3 py-2"
                            >
                              <span className="font-bold text-[#eef6ff] capitalize">
                                {d.deviceClass} ({d.matches} games)
                              </span>
                              <span className="font-mono text-[11px] text-[#5cf2a4]">
                                {d.avgFps} FPS • p95 {d.avgP95FrameMs}ms
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="royal-parchment space-y-2.5 p-4">
                      <h2 className="flex items-center gap-2 font-royal text-sm font-black text-[#ffe694]">
                        <Clock className="h-4 w-4 text-[#ffd262]" />
                        Duration &amp; FPS by Map
                      </h2>
                      <div className="space-y-1.5">
                        {battlesData.performanceOverview.byMap.map((m) => (
                          <div
                            key={m.mapId}
                            className="royal-parchment-inset flex items-center justify-between px-3 py-2"
                          >
                            <span className="font-bold text-[#eef6ff]">
                              {m.mapId.replace(/_/g, ' ')} ({m.matches})
                            </span>
                            <span className="font-mono text-[11px]">
                              <span className="text-[#ffe799]">
                                avg {formatDurationSec(m.avgDurationSec)}
                              </span>
                              {m.avgFps != null && (
                                <span className="ml-2 text-[#5cf2a4]">{m.avgFps} FPS</span>
                              )}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* Search & Filter Bar */}
                <div className="royal-parchment flex flex-wrap items-center gap-2.5 p-3.5">
                  <div className="relative min-w-[200px] flex-1">
                    <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#7ca4cf]" />
                    <input
                      type="text"
                      value={battleSearch}
                      onChange={(e) => setBattleSearch(e.target.value)}
                      placeholder="Search by commander, email, map, or match ID..."
                      data-testid="admin-battles-search"
                      className="royal-input w-full py-2 pr-3 pl-9"
                    />
                  </div>
                  <select
                    value={battleModeFilter}
                    onChange={(e) => setBattleModeFilter(e.target.value)}
                    className="royal-input px-2.5 py-2 font-bold"
                  >
                    <option value="all">All Modes</option>
                    <option value="skirmish_1v1">1v1 Duel</option>
                    <option value="skirmish_2v2">2v2 Squad</option>
                    <option value="boss_raid">Boss Raid</option>
                    <option value="multiplayer_pvp">Online PvP</option>
                  </select>
                  <div className="flex gap-1.5">
                    {(
                      [
                        ['all', 'All Battles'],
                        ['tracked', 'With FPS'],
                        ['low_fps', 'Low FPS (<45)'],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setBattlePerfFilter(id)}
                        className={
                          battlePerfFilter === id
                            ? 'royal-btn-sapphire !min-h-[34px] px-3 text-[11px]'
                            : 'royal-btn-parchment !min-h-[34px] px-3 text-[11px] font-extrabold'
                        }
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Previous Battles Directory */}
                <div className="royal-parchment space-y-2.5 p-4">
                  <h2 className="font-royal text-sm font-black text-[#ffe694]">
                    Previous Battles Archive ({battlesData?.total ?? 0})
                  </h2>
                  {!battlesData || battlesData.battles.length === 0 ? (
                    <div className="royal-parchment-inset p-6 text-center text-[#8ea9c9]">
                      No battles match the current filter.
                    </div>
                  ) : (
                    <div className="max-h-[520px] space-y-1.5 overflow-y-auto pr-1">
                      {battlesData.battles.map((b) => (
                        <div
                          key={b.matchId}
                          data-testid={`admin-battle-row-${b.matchId}`}
                          className="royal-parchment-inset flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`rounded px-1.5 py-0.5 text-[9px] font-black uppercase ${
                                  b.won
                                    ? 'bg-[#0a3c29] text-[#6bf2b0]'
                                    : 'bg-[#5c161d] text-[#ffc4c0]'
                                }`}
                              >
                                {b.won ? 'WIN' : 'LOSS'}
                              </span>
                              <strong className="text-[#f4f8ff]">
                                {b.displayName ?? 'Guest Commander'}
                              </strong>
                              {b.email && (
                                <span className="font-mono text-[10px] text-[#8ea9c9]">
                                  ({b.email})
                                </span>
                              )}
                              <span className="text-[11px] text-[#bfd4ee]">
                                • {b.mode.replace(/_/g, ' ')} on {b.mapId.replace(/_/g, ' ')}
                              </span>
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-2.5 font-mono text-[10px] text-[#9bb8d8]">
                              <span className="text-[#ffe799]">
                                ⏱ {formatDurationSec(b.durationSec)}
                              </span>
                              <span>{b.turns} turns</span>
                              <span className="text-[#ff9b8f]">{b.damageDealt} DMG</span>
                              {b.avgFps != null ? (
                                <span
                                  className={`rounded px-1.5 py-0.5 font-black ${
                                    b.avgFps >= 50
                                      ? 'bg-[#0a3c29] text-[#8effca]'
                                      : b.avgFps >= 40
                                        ? 'bg-[#4a3208] text-[#ffe078]'
                                        : 'bg-[#5c161d] text-[#ffc4c0]'
                                  }`}
                                >
                                  {b.avgFps} FPS (Grade {b.perfGrade}) • p95 {b.p95FrameMs}ms •{' '}
                                  {b.deviceClass}
                                </span>
                              ) : (
                                <span className="text-[#7892b2]">pre-telemetry</span>
                              )}
                              <span>{new Date(b.createdAt).toLocaleString()}</span>
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={loadingBattleId === b.matchId}
                            onClick={() => void handleOpenAdminBattle(b.matchId)}
                            data-testid={`admin-battle-review-btn-${b.matchId}`}
                            className="royal-btn-sapphire !min-h-[32px] shrink-0 px-3 text-[11px]"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            {loadingBattleId === b.matchId ? 'Loading...' : 'Review Battle'}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* =============================================================== */}
            {/* SECTION 3: PLAYERS & ECONOMY CONTROLS (/admin/players)          */}
            {/* =============================================================== */}
            {section === 'players' && (
              <div className="space-y-4">
                {/* Search & Filter Bar */}
                <div className="royal-parchment flex flex-wrap items-center gap-2.5 p-3.5 text-xs">
                  <div className="relative min-w-[220px] flex-1">
                    <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#7ca4cf]" />
                    <input
                      type="text"
                      value={playerSearch}
                      onChange={(e) => setPlayerSearch(e.target.value)}
                      placeholder="Search by callsign, email, or account ID..."
                      data-testid="admin-players-search"
                      className="royal-input w-full py-2 pr-3 pl-9"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        ['all', 'All'],
                        ['registered', 'Registered'],
                        ['verified', 'Verified'],
                        ['marketing', 'Marketing'],
                        ['guest', 'Guests'],
                        ['suspended', 'Suspended'],
                        ['banned', 'Banned'],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setPlayerFilter(id)}
                        className={
                          playerFilter === id
                            ? 'royal-btn-sapphire !min-h-[32px] px-2.5 text-[11px]'
                            : 'royal-btn-parchment !min-h-[32px] px-2.5 text-[11px] font-extrabold'
                        }
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid gap-4 xl:grid-cols-3">
                  {/* Player Directory Table */}
                  <div className="royal-parchment overflow-hidden p-4 text-xs xl:col-span-2">
                    <div className="mb-3 flex items-center justify-between">
                      <h2 className="font-royal text-sm font-black text-[#ffe694]">
                        Commanders ({playersData?.total ?? 0})
                      </h2>
                      <span className="text-[11px] text-[#8ea9c9]">
                        Click a player to manage currency, sessions &amp; status
                      </span>
                    </div>

                    <div className="max-h-[540px] space-y-1.5 overflow-y-auto pr-1">
                      {!playersData || playersData.players.length === 0 ? (
                        <div className="royal-parchment-inset p-6 text-center text-[#8ea9c9]">
                          No players match your filter.
                        </div>
                      ) : (
                        playersData.players.map((p) => {
                          const isSelected = selectedPlayerId === p.accountId;
                          return (
                            <button
                              key={p.accountId}
                              type="button"
                              onClick={() => setSelectedPlayerId(p.accountId)}
                              data-testid={`admin-player-row-${p.accountId}`}
                              className={`flex w-full flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition ${
                                isSelected
                                  ? 'border-[#7ce3ff] bg-[#103466] ring-1 ring-[#49b4ff]'
                                  : 'border-[#e4b144]/25 bg-[#081730]/90 hover:border-[#e4b144]/65'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-bold text-[#f3f8ff]">
                                    {p.displayName}
                                    <span className="text-[#8ea9c9]">#{p.discriminator}</span>
                                  </span>
                                  {p.isAdmin && (
                                    <span className="rounded bg-[#5c3906] px-1.5 py-0.5 text-[9px] font-black text-[#ffe48c] uppercase">
                                      Admin
                                    </span>
                                  )}
                                  {p.accountType === 'registered' ? (
                                    <span
                                      className={`rounded px-1.5 py-0.5 text-[9px] font-black uppercase ${
                                        p.emailVerified
                                          ? 'bg-[#0a3c29] text-[#6bf2b0]'
                                          : 'bg-[#422c07] text-[#ffd977]'
                                      }`}
                                    >
                                      {p.emailVerified ? 'Verified' : 'Unverified'}
                                    </span>
                                  ) : (
                                    <span className="rounded bg-[#1a2c4a] px-1.5 py-0.5 text-[9px] font-bold text-[#9fb9d6] uppercase">
                                      Guest
                                    </span>
                                  )}
                                  {p.status !== 'active' && (
                                    <span className="rounded bg-[#6b141b] px-1.5 py-0.5 text-[9px] font-black text-[#ffb9b4] uppercase">
                                      {p.status}
                                    </span>
                                  )}
                                </div>
                                <div className="mt-0.5 truncate font-mono text-[10px] text-[#9bb8d8]">
                                  {p.email ?? p.accountId} • {p.jurisdiction} ({p.countryCode})
                                </div>
                              </div>

                              <div className="flex items-center gap-3 font-mono text-[11px]">
                                <span className="text-[#ffe078]" title="Gold">
                                  {p.gold.toLocaleString()}g
                                </span>
                                <span className="text-[#72e6ff]" title="Gems">
                                  {p.gems.toLocaleString()}💎
                                </span>
                                <span className="text-[#5cf2a4]" title="MMR">
                                  {p.mmr} MMR
                                </span>
                                <span className="hidden text-[#8ea9c9] sm:inline">
                                  {formatRelativeTime(p.lastSeenAt)}
                                </span>
                              </div>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>

                  {/* Right Action Drawer */}
                  <div className="royal-parchment space-y-4 p-4 text-xs">
                    {!selectedPlayer ? (
                      <div className="flex h-full min-h-[260px] flex-col items-center justify-center text-center text-[#9bb8d8]">
                        <Users className="mb-2 h-8 w-8 text-[#ffd262]/60" />
                        <p className="font-bold text-[#dceafc]">Select a Commander</p>
                        <p className="mt-1 max-w-[220px] text-[11px]">
                          Click any row on the left to inspect wallet, stats, moderation status, and
                          account controls.
                        </p>
                      </div>
                    ) : (
                      <>
                        <div className="border-b border-[#e4b144]/25 pb-3">
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="font-royal text-base font-black text-[#ffe799]">
                              {selectedPlayer.displayName}#{selectedPlayer.discriminator}
                            </h3>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-black uppercase ${
                                selectedPlayer.status === 'active'
                                  ? 'bg-[#0a3c29] text-[#6bf2b0]'
                                  : 'bg-[#6b141b] text-[#ffc4c0]'
                              }`}
                            >
                              {selectedPlayer.status}
                            </span>
                          </div>
                          <div className="mt-1 font-mono text-[10px] text-[#8de2ff]">
                            {selectedPlayer.accountId}
                          </div>
                          <div className="mt-0.5 text-[11px] text-[#c6dcf2]">
                            {selectedPlayer.email ?? 'Guest account (no email)'}
                          </div>
                        </div>

                        {/* Wallet & Stats Snapshot */}
                        <div className="grid grid-cols-2 gap-2">
                          <div className="royal-parchment-inset p-2.5 text-center">
                            <div className="text-[10px] text-[#8ea9c9] uppercase">Gold</div>
                            <div className="font-mono text-base font-black text-[#ffe078]">
                              {selectedPlayer.gold.toLocaleString()}
                            </div>
                          </div>
                          <div className="royal-parchment-inset p-2.5 text-center">
                            <div className="text-[10px] text-[#8ea9c9] uppercase">Gems</div>
                            <div className="font-mono text-base font-black text-[#72e6ff]">
                              {selectedPlayer.gems.toLocaleString()}
                            </div>
                          </div>
                          <div className="royal-parchment-inset p-2.5 text-center">
                            <div className="text-[10px] text-[#8ea9c9] uppercase">Record</div>
                            <div className="font-mono text-sm font-black text-[#5cf2a4]">
                              {selectedPlayer.wins}W / {selectedPlayer.matchesPlayed}M
                            </div>
                          </div>
                          <div className="royal-parchment-inset p-2.5 text-center">
                            <div className="text-[10px] text-[#8ea9c9] uppercase">Sessions</div>
                            <div className="font-mono text-sm font-black text-[#dceafc]">
                              {selectedPlayer.activeSessions} active
                            </div>
                          </div>
                        </div>

                        {/* Grant / Adjust Currency Form */}
                        <form
                          onSubmit={(e) => void handleGrantSubmit(e)}
                          className="royal-parchment-inset space-y-2.5 p-3"
                        >
                          <div className="flex items-center gap-1.5 font-royal text-xs font-black text-[#ffe694]">
                            <Coins className="h-3.5 w-3.5 text-[#ffd262]" />
                            Treasury Adjustment (Audited Ledger)
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => setGrantCurrency('gold')}
                              className={
                                grantCurrency === 'gold'
                                  ? 'royal-btn-gold !min-h-[30px] text-[11px]'
                                  : 'royal-btn-parchment !min-h-[30px] text-[11px]'
                              }
                            >
                              <Coins className="h-3 w-3" /> Gold
                            </button>
                            <button
                              type="button"
                              onClick={() => setGrantCurrency('gems')}
                              className={
                                grantCurrency === 'gems'
                                  ? 'royal-btn-sapphire !min-h-[30px] text-[11px]'
                                  : 'royal-btn-parchment !min-h-[30px] text-[11px]'
                              }
                            >
                              <Gem className="h-3 w-3" /> Gems
                            </button>
                          </div>
                          <div className="flex gap-1.5">
                            <input
                              type="number"
                              value={grantAmount}
                              onChange={(e) => setGrantAmount(e.target.value)}
                              className="royal-input flex-1 px-2.5 py-1.5 font-mono"
                              placeholder="Amount (e.g. 500 or -100)"
                            />
                            {['500', '2500'].map((preset) => (
                              <button
                                key={preset}
                                type="button"
                                onClick={() => setGrantAmount(preset)}
                                className="rounded border border-[#e4b144]/40 bg-[#102549] px-2 text-[10px] font-bold text-[#ffe38f] hover:bg-[#19386b]"
                              >
                                +{preset}
                              </button>
                            ))}
                          </div>
                          <input
                            type="text"
                            value={grantReason}
                            onChange={(e) => setGrantReason(e.target.value)}
                            maxLength={90}
                            placeholder="Ledger reason..."
                            className="royal-input w-full px-2.5 py-1.5"
                          />
                          <button
                            type="submit"
                            disabled={actionBusy}
                            className="royal-btn-emerald w-full !min-h-[34px] text-xs"
                          >
                            Apply Currency Adjustment
                          </button>
                        </form>

                        {/* Security & Status Controls */}
                        <div className="space-y-2">
                          <div className="font-royal text-xs font-black text-[#ffe694]">
                            Account &amp; Moderation Controls
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setBattleSearch(selectedPlayer.email ?? selectedPlayer.displayName);
                                setBattleModeFilter('all');
                                setBattlePerfFilter('all');
                                navigateSection('battles');
                              }}
                              className="royal-btn-sapphire col-span-2 !min-h-[34px] text-[11px]"
                            >
                              <Swords className="h-3.5 w-3.5" />
                              View Player&apos;s Battles ({selectedPlayer.matchesPlayed})
                            </button>
                            {selectedPlayer.accountType === 'registered' &&
                              !selectedPlayer.emailVerified && (
                                <button
                                  type="button"
                                  disabled={actionBusy}
                                  onClick={() =>
                                    void runPlayerAction(
                                      () =>
                                        client.adminVerifyPlayerEmail(
                                          selectedPlayer.accountId,
                                          activeKey,
                                        ),
                                      `Email marked verified for ${selectedPlayer.displayName}.`,
                                    )
                                  }
                                  className="royal-btn-emerald col-span-2 !min-h-[34px] text-[11px]"
                                >
                                  <UserCheck className="h-3.5 w-3.5" />
                                  Mark Email Verified
                                </button>
                              )}

                            {selectedPlayer.accountType === 'registered' && (
                              <button
                                type="button"
                                disabled={actionBusy}
                                onClick={() =>
                                  void runPlayerAction(
                                    () =>
                                      client.adminSendPlayerPasswordReset(
                                        selectedPlayer.accountId,
                                        activeKey,
                                      ),
                                    `Password reset email sent to ${selectedPlayer.email}.`,
                                  )
                                }
                                className="royal-btn-sapphire !min-h-[34px] text-[11px]"
                              >
                                <Mail className="h-3.5 w-3.5" />
                                Send Reset
                              </button>
                            )}

                            <button
                              type="button"
                              disabled={actionBusy}
                              onClick={() =>
                                void runPlayerAction(
                                  () =>
                                    client.adminRevokePlayerSessions(
                                      selectedPlayer.accountId,
                                      activeKey,
                                    ),
                                  `Revoked all sessions for ${selectedPlayer.displayName}.`,
                                )
                              }
                              className="royal-btn-brass !min-h-[34px] text-[11px]"
                            >
                              <LogOut className="h-3.5 w-3.5" />
                              Force Sign Out
                            </button>

                            {selectedPlayer.status !== 'active' ? (
                              <button
                                type="button"
                                disabled={actionBusy}
                                onClick={() =>
                                  void runPlayerAction(
                                    () =>
                                      client.adminSetPlayerStatus(
                                        selectedPlayer.accountId,
                                        'active',
                                        activeKey,
                                      ),
                                    `Reactivated ${selectedPlayer.displayName}.`,
                                  )
                                }
                                className="royal-btn-emerald col-span-2 !min-h-[34px] text-[11px]"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Reactivate Account
                              </button>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  disabled={actionBusy || selectedPlayer.isAdmin}
                                  onClick={() =>
                                    void runPlayerAction(
                                      () =>
                                        client.adminSetPlayerStatus(
                                          selectedPlayer.accountId,
                                          'suspended',
                                          activeKey,
                                        ),
                                      `Suspended ${selectedPlayer.displayName} and revoked sessions.`,
                                    )
                                  }
                                  className="royal-btn-parchment !min-h-[34px] text-[11px] font-extrabold text-[#ffd262] disabled:opacity-40"
                                >
                                  Suspend
                                </button>
                                <button
                                  type="button"
                                  disabled={actionBusy || selectedPlayer.isAdmin}
                                  onClick={() =>
                                    void runPlayerAction(
                                      () =>
                                        client.adminSetPlayerStatus(
                                          selectedPlayer.accountId,
                                          'banned',
                                          activeKey,
                                        ),
                                      `Banned ${selectedPlayer.displayName} and revoked sessions.`,
                                    )
                                  }
                                  className="royal-btn-crimson !min-h-[34px] text-[11px] disabled:opacity-40"
                                >
                                  <Ban className="h-3.5 w-3.5" />
                                  Ban Account
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* =============================================================== */}
            {/* SECTION 4: FAIR PLAY & MODERATION (/admin/moderation)           */}
            {/* =============================================================== */}
            {section === 'moderation' && (
              <div className="space-y-4">
                <div className="grid grid-cols-3 gap-3">
                  <div className="royal-parchment-inset p-3.5 text-center">
                    <div className="text-[10px] font-bold text-[#8ea9c9] uppercase">
                      Pending Art. 22 Appeals
                    </div>
                    <div className="mt-1 font-royal text-2xl font-black text-[#ff8b80]">
                      {moderation?.pendingAppealsCount ?? 0}
                    </div>
                  </div>
                  <div className="royal-parchment-inset p-3.5 text-center">
                    <div className="text-[10px] font-bold text-[#8ea9c9] uppercase">
                      Active Anti-Cheat Flags
                    </div>
                    <div className="mt-1 font-royal text-2xl font-black text-[#ffd262]">
                      {moderation?.flaggedCount ?? 0}
                    </div>
                  </div>
                  <div className="royal-parchment-inset p-3.5 text-center">
                    <div className="text-[10px] font-bold text-[#8ea9c9] uppercase">
                      Abuse Reports Logged
                    </div>
                    <div className="mt-1 font-royal text-2xl font-black text-[#72e6ff]">
                      {moderation?.abuseReports.length ?? 0}
                    </div>
                  </div>
                </div>

                {/* Anti-Cheat Reports */}
                <div className="royal-parchment space-y-3 p-4 text-xs">
                  <h2 className="flex items-center gap-2 font-royal text-sm font-black text-[#ffe694]">
                    <ShieldAlert className="h-4 w-4 text-[#ff8b80]" />
                    Statistical Anti-Cheat &amp; GDPR Art. 22 Human Appeal Queue
                  </h2>
                  {!moderation || moderation.antiCheatReports.length === 0 ? (
                    <div className="royal-parchment-inset p-5 text-center text-[#5cf2a4]">
                      Clean battlefield! No anti-cheat anomalies or appeals in queue.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {moderation.antiCheatReports.map((r) => (
                        <div
                          key={r.reportId}
                          className="royal-parchment-inset flex flex-wrap items-start justify-between gap-3 p-3.5"
                        >
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <strong className="text-[#fff3cd]">{r.displayName}</strong>
                              <span className="font-mono text-[10px] text-[#8ea9c9]">
                                ({r.email ?? r.accountId})
                              </span>
                              <span className="rounded bg-[#5c161d] px-2 py-0.5 font-mono text-[10px] font-black text-[#ffc4c0]">
                                Risk {Math.round(r.riskScore * 100)}%
                              </span>
                              <span className="rounded bg-[#122b52] px-2 py-0.5 text-[10px] font-bold text-[#9bd6ff] uppercase">
                                {r.status}
                              </span>
                            </div>
                            <div className="text-[11px] text-[#c6dcf2]">
                              Flags: <span className="font-mono text-[#ffd262]">{r.flags.join(', ') || 'none'}</span>
                            </div>
                            {r.appealText && (
                              <div className="rounded-lg border border-[#72e6ff]/40 bg-[#0b2345] p-2 text-[11px] text-[#dff4ff]">
                                <strong>Player Appeal ({r.appealStatus}):</strong> &ldquo;{r.appealText}&rdquo;
                              </div>
                            )}
                          </div>

                          <div className="flex shrink-0 flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={actionBusy}
                              onClick={async () => {
                                setActionBusy(true);
                                const res = await client.adminResolveAntiCheat(
                                  r.reportId,
                                  'clear',
                                  false,
                                  activeKey,
                                );
                                setActionBusy(false);
                                if (res.ok) {
                                  setNotice(`Report ${r.reportId} cleared & appeal approved.`);
                                  await Promise.all([refreshModeration(), refreshCore(activeKey, days)]);
                                } else setError(res.error);
                              }}
                              className="royal-btn-emerald !min-h-[32px] px-3 text-[11px]"
                            >
                              Approve / Clear
                            </button>
                            <button
                              type="button"
                              disabled={actionBusy}
                              onClick={async () => {
                                setActionBusy(true);
                                const res = await client.adminResolveAntiCheat(
                                  r.reportId,
                                  'sanction',
                                  true,
                                  activeKey,
                                );
                                setActionBusy(false);
                                if (res.ok) {
                                  setNotice(`Report ${r.reportId} sanctioned & account suspended.`);
                                  await Promise.all([refreshModeration(), refreshCore(activeKey, days)]);
                                } else setError(res.error);
                              }}
                              className="royal-btn-crimson !min-h-[32px] px-3 text-[11px]"
                            >
                              Sanction &amp; Suspend
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Abuse Reports */}
                <div className="royal-parchment space-y-2.5 p-4 text-xs">
                  <h2 className="font-royal text-sm font-black text-[#ffe694]">
                    Lobby Chat &amp; Player Abuse Reports
                  </h2>
                  {!moderation || moderation.abuseReports.length === 0 ? (
                    <div className="royal-parchment-inset p-4 text-center text-[#8ea9c9]">
                      No player abuse reports submitted.
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {moderation.abuseReports.map((ab) => (
                        <div
                          key={ab.id}
                          className="royal-parchment-inset flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                        >
                          <div>
                            <strong className="text-[#ff9b93]">{ab.reason}</strong> — Target:{' '}
                            <span className="font-bold text-white">{ab.targetName ?? ab.targetId}</span>{' '}
                            (reported by {ab.reporterName ?? ab.reporterId ?? 'Unknown'})
                            {ab.excerpt && (
                              <div className="mt-0.5 text-[11px] text-[#bfd4ee]">
                                &ldquo;{ab.excerpt}&rdquo;
                              </div>
                            )}
                          </div>
                          <span className="font-mono text-[10px] text-[#8ea9c9]">
                            {formatRelativeTime(ab.createdAt)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* =============================================================== */}
            {/* SECTION 5: GAME-ART EMAIL CAMPAIGNS (/admin/campaigns)          */}
            {/* =============================================================== */}
            {section === 'campaigns' && (
              <div className="space-y-4">
                <div className="royal-parchment flex flex-wrap items-center justify-between gap-3 p-4 text-xs">
                  <div className="space-y-1">
                    <h2 className="flex items-center gap-2 font-royal text-sm font-black text-[#ffe694]">
                      <Sparkles className="h-4 w-4 text-[#ffd262]" />
                      Self-Hosted Stalwart Marketing Dispatch (RFC 8058 1-Click Unsubscribe)
                    </h2>
                    <p className="text-[#c6dcf2]">
                      Mode:{' '}
                      <strong className="font-mono text-[#5cf2a4] uppercase">
                        {campaigns?.emailMode ?? system?.emailMode ?? '—'}
                      </strong>{' '}
                      • Verified Opt-In Subscribers:{' '}
                      <strong className="font-mono text-[#ffe799]">
                        {campaigns?.optedInCount ?? 0}
                      </strong>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="email"
                      value={testEmail}
                      onChange={(e) => setTestEmail(e.target.value)}
                      placeholder="Test recipient email..."
                      className="royal-input w-56 px-3 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={async () => {
                        setActionBusy(true);
                        const res = await client.adminVerifySmtp(activeKey);
                        setActionBusy(false);
                        if (res.ok && res.data.ok) {
                          setNotice(`SMTP connection verified cleanly (${res.data.mode}).`);
                        } else {
                          setError(res.ok ? res.data.error ?? 'SMTP check failed.' : res.error);
                        }
                      }}
                      className="royal-btn-brass !min-h-[34px] px-3 text-xs"
                    >
                      Verify SMTP
                    </button>
                  </div>
                </div>

                {/* 6 Branded Marketing Templates */}
                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                  {(campaigns?.templates ?? []).map((tpl) => {
                    const isConfirming = confirmBroadcastId === tpl.id;
                    return (
                      <div
                        key={tpl.id}
                        className="royal-parchment flex flex-col justify-between gap-3 p-4 text-xs"
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="rounded border border-[#e4b144]/45 bg-[#11274a] px-2 py-0.5 font-mono text-[10px] font-bold text-[#ffe38f]">
                              {tpl.id}
                            </span>
                            <span className="text-[10px] font-bold text-[#72e6ff] uppercase">
                              {tpl.category}
                            </span>
                          </div>
                          <h3 className="font-royal text-sm font-black text-[#fff3cd]">{tpl.name}</h3>
                          <p className="text-[11px] leading-relaxed text-[#bdd4ec]">
                            {tpl.description}
                          </p>
                          <div className="royal-parchment-inset px-2.5 py-1.5 text-[11px] text-[#dceafc]">
                            <span className="text-[#8ea9c9]">Subject:</span> {tpl.defaultSubject}
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-2 border-t border-[#e4b144]/25 pt-3">
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={async () => {
                              setActionBusy(true);
                              setError(null);
                              setNotice(null);
                              const res = await client.adminSendCampaign(
                                { templateId: tpl.id, mode: 'test', testEmail },
                                activeKey,
                              );
                              setActionBusy(false);
                              if (res.ok) setNotice(res.data.message);
                              else setError(res.error);
                            }}
                            className="royal-btn-sapphire flex-1 !min-h-[34px] text-[11px]"
                          >
                            <Send className="h-3.5 w-3.5" />
                            Send Test
                          </button>

                          {!isConfirming ? (
                            <button
                              type="button"
                              disabled={actionBusy || (campaigns?.optedInCount ?? 0) === 0}
                              onClick={() => setConfirmBroadcastId(tpl.id)}
                              className="royal-btn-gold flex-1 !min-h-[34px] text-[11px] disabled:opacity-40"
                            >
                              Broadcast ({campaigns?.optedInCount ?? 0})
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={actionBusy}
                              onClick={async () => {
                                setConfirmBroadcastId(null);
                                setActionBusy(true);
                                setError(null);
                                setNotice(null);
                                const res = await client.adminSendCampaign(
                                  { templateId: tpl.id, mode: 'broadcast' },
                                  activeKey,
                                );
                                setActionBusy(false);
                                if (res.ok) setNotice(res.data.message);
                                else setError(res.error);
                              }}
                              className="royal-btn-crimson flex-1 !min-h-[34px] text-[11px]"
                            >
                              Confirm Live Send!
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Opted-In Subscriber Preview */}
                {campaigns && campaigns.recipientsPreview.length > 0 && (
                  <div className="royal-parchment space-y-2 p-4 text-xs">
                    <h3 className="font-royal text-sm font-black text-[#ffe694]">
                      Verified Marketing Subscribers Preview ({campaigns.optedInCount})
                    </h3>
                    <div className="flex flex-wrap gap-2">
                      {campaigns.recipientsPreview.map((r) => (
                        <span
                          key={r.accountId}
                          className="rounded-lg border border-[#4ee89d]/40 bg-[#0a2d24] px-2.5 py-1 font-mono text-[11px] text-[#c8ffdf]"
                        >
                          {r.displayName} &lt;{r.email}&gt;
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* =============================================================== */}
            {/* SECTION 6: SYSTEM HEALTH & COMPLIANCE (/admin/system)           */}
            {/* =============================================================== */}
            {section === 'system' && system && (
              <div className="space-y-4 text-xs">
                <div className="grid gap-4 lg:grid-cols-2">
                  {/* Runtime & Infrastructure Vitals */}
                  <div className="royal-parchment space-y-3 p-4">
                    <h2 className="flex items-center gap-2 font-royal text-sm font-black text-[#ffe694]">
                      <Database className="h-4 w-4 text-[#72e6ff]" />
                      Backend Runtime &amp; Storage
                    </h2>
                    <div className="space-y-1.5">
                      {[
                        ['Service & Version', `${system.service} v${system.version}`],
                        ['Process Uptime', formatUptime(system.uptimeSec)],
                        ['Node.js Runtime', system.nodeVersion],
                        ['Memory (RSS / Heap)', `${system.memoryRssMb} MB / ${system.memoryHeapMb} MB`],
                        ['SQLite Database Size', formatBytes(system.dbSizeBytes)],
                        ['Mail Transport Mode', system.emailMode.toUpperCase()],
                        [
                          'Cloudflare Turnstile',
                          system.turnstileEnabled ? 'ACTIVE (Enforced)' : 'Standby (Env Unset)',
                        ],
                        [
                          'Admin Access Policy',
                          `${system.adminEmailsCount} email(s) + ${system.adminKeyConfigured ? 'Key Enabled' : 'No Key'}`,
                        ],
                        ['Active Policy Version', system.policyVersions.terms],
                      ].map(([k, v]) => (
                        <div
                          key={k}
                          className="royal-parchment-inset flex items-center justify-between px-3 py-2"
                        >
                          <span className="text-[#b8d0eb]">{k}</span>
                          <strong className="font-mono text-[#ffe799]">{v}</strong>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Maintenance Controls & Public Compliance Endpoints */}
                  <div className="space-y-4">
                    <div className="royal-parchment space-y-3 p-4">
                      <h2 className="flex items-center gap-2 font-royal text-sm font-black text-[#ffe694]">
                        <ServerCog className="h-4 w-4 text-[#ffd262]" />
                        Maintenance &amp; Verification Actions
                      </h2>
                      <p className="text-[#c6dcf2]">
                        Run live diagnostics or trigger the GDPR Art. 5(1)(e) retention sweep
                        (purges expired sessions, old auth tokens, 13-month telemetry, and
                        past-grace deletion requests).
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={async () => {
                            setActionBusy(true);
                            const res = await client.adminVerifySmtp(activeKey);
                            setActionBusy(false);
                            if (res.ok && res.data.ok) {
                              setNotice(`SMTP connection verified (${res.data.mode}).`);
                            } else {
                              setError(res.ok ? res.data.error ?? 'SMTP failed.' : res.error);
                            }
                          }}
                          className="royal-btn-sapphire !min-h-[36px] px-4 text-xs"
                        >
                          <Mail className="h-4 w-4" />
                          Verify Stalwart SMTP
                        </button>
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={async () => {
                            setActionBusy(true);
                            const res = await client.adminRunRetentionPurge(activeKey);
                            setActionBusy(false);
                            if (res.ok) {
                              setNotice(
                                `Retention purge done: ${res.data.purgedSessions} sessions, ${res.data.purgedTickets} tickets, ${res.data.purgedTelemetry} telemetry rows, ${res.data.purgedDeletedAccounts} deleted accounts purged.`,
                              );
                              await refreshCore(activeKey, days);
                            } else {
                              setError(res.error);
                            }
                          }}
                          className="royal-btn-gold !min-h-[36px] px-4 text-xs"
                        >
                          <Trash2 className="h-4 w-4" />
                          Run GDPR Retention Purge
                        </button>
                      </div>
                    </div>

                    <div className="royal-parchment space-y-2.5 p-4">
                      <h2 className="font-royal text-sm font-black text-[#ffe694]">
                        Public Legal, SEO &amp; Health Endpoints
                      </h2>
                      <div className="grid grid-cols-2 gap-2">
                        {[
                          ['Terms of Service', '/tos'],
                          ['Privacy Policy', '/privacy'],
                          ['Refund Policy', '/refund-policy'],
                          ['Cookie Policy', '/cookies'],
                          ['Fair Play Policy', '/fair-play'],
                          ['Accessibility', '/accessibility'],
                          ['robots.txt', '/robots.txt'],
                          ['sitemap.xml', '/sitemap.xml'],
                        ].map(([label, href]) => (
                          <a
                            key={href}
                            href={href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="royal-parchment-inset flex items-center justify-between px-3 py-2 text-[#dceafc] transition hover:border-[#72e6ff] hover:text-white"
                          >
                            <span>{label}</span>
                            <ExternalLink className="h-3.5 w-3.5 text-[#72e6ff]" />
                          </a>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </main>
        </div>
      </div>

      {selectedBattle && (
        <BattleReviewModal
          battle={selectedBattle}
          isAdminView
          onClose={() => setSelectedBattle(null)}
        />
      )}
    </div>
  );
};
