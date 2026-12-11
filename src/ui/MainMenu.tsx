import React, { useState, useSyncExternalStore } from 'react';
import {
  Award,
  Compass,
  Crown,
  Flame,
  Pencil,
  Plus,
  ScrollText,
  Shield,
  ShieldCheck,
  Shirt,
  Snowflake,
  Sparkles,
  Star,
  Store,
  Swords,
  User,
  Users,
  Volume2,
  Zap,
} from 'lucide-react';
import type { PolicyType } from '@shared/platformTypes';
import type { WeaponId } from '@shared/types';
import type { ProfileStore } from '@economy/index';
import type { LoadedAssets } from '@render/assetLoader';
import { getAudioEngine } from '@audio/index';
import { BATTLE_MODE_ART, STORY_WORLD_MAP_ART } from '@sprites/aaaArt';
import { STORY_QUESTS, type StoryStore } from '../story';
import { getPlatformClient } from '../platform/platformClient';
import { RoyalMenuStage } from '../components/CartoonMenuScene';

export interface MainMenuProps {
  profileStore: ProfileStore;
  storyStore: StoryStore;
  assets: LoadedAssets | null;
  callsign: string;
  onCallsignChange: (next: string) => void;
  selectedWeaponId: WeaponId;
  onQuickSkirmish: (mode: 'skirmish_1v1' | 'skirmish_2v2') => void;
  onOpenStory: () => void;
  onBossRaid: () => void;
  onOpenLobby: () => void;
  onOpenLoadout: () => void;
  onOpenStore: () => void;
  onOpenWardrobe: () => void;
  onOpenBattlePass: () => void;
  onOpenQuests: () => void;
  onOpenAudio: () => void;
  onOpenAccount: (tab?: 'account' | 'stats' | 'fairplay' | 'privacy') => void;
  onOpenAdmin?: () => void;
  onOpenLegal: (policy: PolicyType) => void;
  christmasThemeEnabled?: boolean;
  onToggleChristmasTheme?: () => void;
}

type SelectedBattleMode = 'skirmish_1v1' | 'skirmish_2v2' | 'boss_raid' | 'lobby';

const ROMAN_TIERS = [
  'I',
  'II',
  'III',
  'IV',
  'V',
  'VI',
  'VII',
  'VIII',
  'IX',
  'X',
  'XI',
  'XII',
  'XIII',
  'XIV',
  'XV',
  'XVI',
  'XVII',
  'XVIII',
  'XIX',
  'XX',
] as const;

const GoldCoinIcon: React.FC<{ className?: string }> = ({ className = 'h-5 w-5 shrink-0' }) => (
  <svg viewBox="0 0 28 28" className={className} aria-hidden="true">
    <defs>
      <linearGradient id="fortressCoinOuter" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#FFF5B8" />
        <stop offset="50%" stopColor="#F5B82E" />
        <stop offset="100%" stopColor="#B86B0A" />
      </linearGradient>
      <linearGradient id="fortressCoinInner" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#FFE98A" />
        <stop offset="100%" stopColor="#DF8B14" />
      </linearGradient>
    </defs>
    <circle cx="14" cy="14" r="12.5" fill="url(#fortressCoinOuter)" stroke="#754106" strokeWidth="1.4" />
    <circle cx="14" cy="14" r="9.3" fill="url(#fortressCoinInner)" stroke="#FFF3B0" strokeWidth="1" />
    <path
      d="M14 7.8l1.75 3.65 4.02.55-2.92 2.82.72 4.0L14 16.92l-3.57 1.9.72-4.0-2.92-2.82 4.02-.55L14 7.8z"
      fill="#FFF8D2"
    />
  </svg>
);

const SapphireGemIcon: React.FC<{ className?: string }> = ({ className = 'h-5 w-5 shrink-0' }) => (
  <svg viewBox="0 0 28 28" className={className} aria-hidden="true">
    <defs>
      <linearGradient id="fortressGemTop" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#D6FBFF" />
        <stop offset="55%" stopColor="#35D0FF" />
        <stop offset="100%" stopColor="#0C78E0" />
      </linearGradient>
    </defs>
    <polygon
      points="7.5,4.5 20.5,4.5 25.5,11 14,24.5 2.5,11"
      fill="url(#fortressGemTop)"
      stroke="#094087"
      strokeWidth="1.4"
      strokeLinejoin="round"
    />
    <polygon points="7.5,4.5 20.5,4.5 18,11 10,11" fill="#B5F6FF" opacity="0.82" />
    <polygon points="10,11 18,11 14,24.5" fill="#1898F5" opacity="0.65" />
    <polygon points="2.5,11 10,11 14,24.5" fill="#0B5BC2" opacity="0.55" />
  </svg>
);

export const MainMenu: React.FC<MainMenuProps> = ({
  profileStore,
  storyStore,
  callsign,
  onCallsignChange,
  onQuickSkirmish,
  onOpenStory,
  onBossRaid,
  onOpenLobby,
  onOpenLoadout,
  onOpenStore,
  onOpenWardrobe,
  onOpenBattlePass,
  onOpenQuests,
  onOpenAudio,
  onOpenAccount,
  onOpenAdmin,
  onOpenLegal,
  christmasThemeEnabled = true,
  onToggleChristmasTheme,
}) => {
  const snap = useSyncExternalStore(profileStore.subscribe, profileStore.getSnapshot);
  const storySnap = useSyncExternalStore(storyStore.subscribe, storyStore.getSnapshot);
  const platform = getPlatformClient();
  const pSnap = useSyncExternalStore(platform.subscribe, platform.getSnapshot);
  const [selectedMode, setSelectedMode] = useState<SelectedBattleMode>('skirmish_1v1');
  const audio = getAudioEngine();

  const claimableQuests = snap.quests.filter((q) => q.completed && !q.claimed).length;
  const claimableBp = snap.claimableBattlePassCount;
  const tierLabel =
    snap.battlePass.currentTier <= 0
      ? '0'
      : (ROMAN_TIERS[Math.min(ROMAN_TIERS.length - 1, snap.battlePass.currentTier - 1)] ??
        String(snap.battlePass.currentTier));
  const rawTierFillPct = Math.round(snap.battlePass.progressToNextTier * 100);
  const tierFillPct = rawTierFillPct > 0 ? Math.max(8, Math.min(100, rawTierFillPct)) : 0;

  const clickThen = (fn: () => void) => () => {
    void audio.unlock();
    audio.soundBank.playUiSound('click');
    fn();
  };

  const launchSelectedMode = () => {
    void audio.unlock();
    audio.soundBank.playUiSound('click');
    if (selectedMode === 'skirmish_1v1') {
      onQuickSkirmish('skirmish_1v1');
    } else if (selectedMode === 'skirmish_2v2') {
      onQuickSkirmish('skirmish_2v2');
    } else if (selectedMode === 'boss_raid') {
      onBossRaid();
    } else {
      onOpenLobby();
    }
  };

  const primaryLabel =
    selectedMode === 'boss_raid'
      ? 'RAID BOSS'
      : selectedMode === 'lobby'
        ? 'PVP LOBBY'
        : selectedMode === 'skirmish_2v2'
          ? '2v2 BATTLE'
          : 'BATTLE';

  return (
    <div
      className={`royal-menu-root ${christmasThemeEnabled ? 'is-christmas-theme' : ''}`}
      data-testid="main-menu"
      data-holiday-theme={christmasThemeEnabled ? 'christmas' : 'classic'}
    >
      {/* Sleek Supercell-Style Top Resource & Navigation Bar */}
      <header className="royal-menu-topbar">
        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* Season Tier Progress Pill */}
          <button
            type="button"
            onClick={clickThen(onOpenBattlePass)}
            className={`royal-tier-pill ${christmasThemeEnabled ? 'is-christmas-pill' : ''}`}
            title={`Open ${snap.battlePass.seasonName}`}
          >
            <span className="royal-tier-crest">
              {christmasThemeEnabled ? (
                <Snowflake className="h-3.5 w-3.5 text-[#fff7d1]" />
              ) : (
                <Star className="h-3.5 w-3.5 fill-white text-white" />
              )}
            </span>
            <span className="flex flex-col text-left">
              <span
                data-testid="menu-tier-label"
                className="whitespace-nowrap font-royal text-[10px] font-black leading-none tracking-wide text-[#fff7d8] sm:text-xs"
              >
                TIER {tierLabel}{' '}
                <span className="text-[#9fc3eb]">/ {snap.battlePass.maxTier}</span>
              </span>
              <span className="royal-tier-xp-track">
                <span
                  className="royal-tier-xp-fill block"
                  style={{ width: `${Math.min(100, tierFillPct)}%` }}
                />
              </span>
            </span>
            {claimableBp > 0 && (
              <span
                data-testid="menu-bp-claimable-badge"
                className="royal-tier-count-badge"
                title={`${claimableBp} unclaimed Battle Pass reward${claimableBp === 1 ? '' : 's'}`}
              >
                {claimableBp}
              </span>
            )}
          </button>

          {/* Festive Christmas Season 3 Banner Pill (Click to open Christmas Pass!) */}
          {christmasThemeEnabled && (
            <button
              type="button"
              onClick={clickThen(onOpenBattlePass)}
              data-testid="menu-christmas-season-pill"
              title="Season 3: Christmas Sovereign Battle Pass"
              className="royal-christmas-season-pill hidden lg:inline-flex"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#fde047]" />
              <span>SEASON 3 • CHRISTMAS</span>
            </button>
          )}

          {/* Ethical Skill-First Seal (Desktop XL) */}
          <div className="royal-seal-green royal-menu-seal hidden xl:inline-flex">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>SKILL-FIRST • ZERO PAY-TO-WIN</span>
          </div>
        </div>

        {/* Gold +, Gems +, Holiday Theme Toggle, Account Plaque, Audio Plaque */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={clickThen(onOpenStore)}
            data-testid="wallet-gold"
            title="Gold Treasury — Open Store"
            className="royal-currency-pill"
          >
            <GoldCoinIcon className="h-4 w-4 sm:h-5 sm:w-5" />
            <span>{snap.balances.gold.toLocaleString()}</span>
            <span className="royal-plus-orb" aria-hidden="true">
              <Plus className="h-3 w-3 stroke-[3.2]" />
            </span>
          </button>

          <button
            type="button"
            onClick={clickThen(onOpenStore)}
            data-testid="wallet-gems"
            title="Gem Vault — Open Store"
            className="royal-currency-pill"
          >
            <SapphireGemIcon className="h-4 w-4 sm:h-5 sm:w-5" />
            <span>{snap.balances.gems.toLocaleString()}</span>
            <span className="royal-plus-orb" aria-hidden="true">
              <Plus className="h-3 w-3 stroke-[3.2]" />
            </span>
          </button>

          {onToggleChristmasTheme && (
            <button
              type="button"
              onClick={() => {
                void audio.unlock();
                if (!christmasThemeEnabled) {
                  audio.soundBank.playChristmasJingle();
                } else {
                  audio.soundBank.playUiSound('click');
                }
                onToggleChristmasTheme();
              }}
              data-testid="menu-holiday-toggle"
              aria-pressed={christmasThemeEnabled}
              aria-label={
                christmasThemeEnabled
                  ? 'Christmas Theme Active — Switch to Classic'
                  : 'Enable Christmas Theme'
              }
              title={
                christmasThemeEnabled
                  ? 'Christmas Theme Active — Click to switch to Classic'
                  : 'Enable Christmas Theme'
              }
              className={`royal-sq-icon-btn ${
                christmasThemeEnabled
                  ? '!border-[#fca5a5]/85 !bg-gradient-to-b !from-[#991b1b]/95 !to-[#450a0a]/95 shadow-[0_0_14px_rgba(239,68,68,0.45)]'
                  : ''
              }`}
            >
              <Snowflake
                className={`h-4 w-4 sm:h-4.5 sm:w-4.5 ${
                  christmasThemeEnabled ? 'text-[#fef08a]' : 'text-[#93c5fd]'
                }`}
              />
              <span className="hidden text-[11px] font-extrabold text-[#fff7d1] sm:inline">
                {christmasThemeEnabled ? 'Xmas' : 'Classic'}
              </span>
            </button>
          )}

          {pSnap.account?.isAdmin && onOpenAdmin && (
            <button
              type="button"
              onClick={clickThen(onOpenAdmin)}
              data-testid="menu-admin-btn"
              title="Open Royal Admin Console (/admin)"
              aria-label="Open Royal Admin Console"
              className="royal-sq-icon-btn !border-[#5cf2a4]/70 !bg-[#0a3c29]/90"
            >
              <Crown className="h-4 w-4 text-[#ffe48c] sm:h-5 sm:w-5" />
              <span className="hidden text-xs font-extrabold text-[#d4ffea] md:inline">Admin</span>
            </button>
          )}

          <button
            type="button"
            onClick={clickThen(() => onOpenAccount('account'))}
            data-testid="menu-account-btn"
            title="Account, Login, Career Stats & Privacy"
            aria-label="Account, Login and Career Stats"
            className="royal-sq-icon-btn"
          >
            <User className="h-4 w-4 text-[#f4f8ff] sm:h-5 sm:w-5" />
            <span className="hidden max-w-[104px] truncate text-xs font-extrabold text-[#f4f8ff] md:inline">
              {pSnap.account?.accountType === 'registered'
                ? pSnap.account.displayName
                : pSnap.isChildSafeMode
                  ? 'Kid-Safe'
                  : 'Account'}
            </span>
          </button>

          <button
            type="button"
            onClick={clickThen(onOpenAudio)}
            aria-label="Audio mixer and sounds"
            title="Audio Mixer"
            data-testid="menu-audio-btn"
            className="royal-sq-icon-btn !px-0"
          >
            <Volume2 className="h-4 w-4 text-[#f4f8ff] sm:h-5 sm:w-5" />
          </button>
        </div>
      </header>

      {/* Equippable Castle Courtyard Stage + Midnight Navy Sculpted Console + Flanking Kings */}
      <RoyalMenuStage
        variant="home"
        courtyardThemeId={snap.loadout.courtyardThemeId}
        christmasThemeEnabled={christmasThemeEnabled}
      >
        {/* Commander Name Divider + Frosted Pearl Input */}
        <div>
          <label htmlFor="royal-callsign" className="royal-commander-divider">
            <span>Commander Name</span>
            <span className="royal-commander-line" aria-hidden="true" />
            <Crown className="h-3.5 w-3.5 shrink-0 fill-[#ffd769] text-[#ffe899]" aria-hidden="true" />
            <span className="royal-commander-line is-right" aria-hidden="true" />
          </label>
          <div className="royal-commander-input-wrap">
            <User
              className="pointer-events-none absolute left-3 h-5 w-5 text-[#223452]"
              aria-hidden="true"
            />
            <input
              id="royal-callsign"
              type="text"
              value={pSnap.isChildSafeMode ? (pSnap.account?.displayName ?? 'RoyalKnight') : callsign}
              disabled={pSnap.isChildSafeMode}
              onChange={(e) => onCallsignChange(e.target.value)}
              placeholder="Commander"
              maxLength={18}
              data-testid="menu-callsign-input"
            />
            <span className="royal-commander-edit-pill" aria-hidden="true">
              <Pencil className="h-3.5 w-3.5" />
            </span>
          </div>
        </div>

        {/* Featured Full-Width Story Campaign Banner + 2x2 Painted Key-Art Royal Mode Cards */}
        <div className="royal-mode-grid" role="group" aria-label="Battle Modes">
          <button
            type="button"
            onClick={clickThen(onOpenStory)}
            data-testid="menu-story-btn"
            className="royal-mode-tab royal-story-hero-tab col-span-full !min-h-[48px] !border-[#facc15] shadow-[0_0_20px_rgba(250,204,21,0.32)] sm:!min-h-[60px]"
          >
            <img
              src={STORY_WORLD_MAP_ART}
              alt=""
              aria-hidden="true"
              className="royal-mode-art object-center"
            />
            <span className="royal-mode-scrim" aria-hidden="true" />
            <span className="royal-mode-content !w-full !justify-between">
              <span className="flex min-w-0 items-center gap-2">
                <Compass className="h-5 w-5 shrink-0 text-[#fde047]" />
                <span className="min-w-0 leading-tight">
                  <span className="block truncate font-royal text-xs font-black tracking-wide text-[#fff7d1] sm:text-sm">
                    Story Campaign{' '}
                    <span className="hidden sm:inline lg:hidden xl:inline">• Road to Citadel</span>
                  </span>
                  <span className="royal-mode-sub !text-[#d9f99d]">
                    20 Quests • Monsters, Perks &amp; Sound Unlocks
                  </span>
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-1.5 rounded-lg border border-[#fde047]/65 bg-[#071833]/88 px-2 py-1 font-mono text-[10px] font-black text-[#ffe68a]">
                <span>
                  {storySnap.completedCount}/{STORY_QUESTS.length}
                </span>
                <span className="inline-flex items-center gap-0.5 text-[#facc15]">
                  <Star className="h-3 w-3 fill-[#facc15] text-[#facc15]" />
                  {storySnap.totalStars}
                </span>
                {storySnap.activePerks.length > 0 && (
                  <span className="inline-flex items-center gap-0.5 text-[#6bf2b0]">
                    <Zap className="h-3 w-3" />
                    {storySnap.activePerks.length}
                  </span>
                )}
              </span>
            </span>
          </button>

          <button
            type="button"
            aria-pressed={selectedMode === 'skirmish_1v1'}
            onClick={clickThen(() => {
              if (selectedMode === 'skirmish_1v1') {
                onQuickSkirmish('skirmish_1v1');
              } else {
                setSelectedMode('skirmish_1v1');
              }
            })}
            data-testid="menu-quick-skirmish-btn"
            className="royal-mode-tab"
          >
            <img src={BATTLE_MODE_ART.skirmish_1v1} alt="" aria-hidden="true" className="royal-mode-art" />
            <span className="royal-mode-scrim" aria-hidden="true" />
            <span className="royal-mode-content">
              <Swords className="h-4 w-4 shrink-0" />
              <span className="min-w-0 leading-tight">
                <span className="block truncate">1v1 Duel</span>
                <span className="royal-mode-sub">14 Random Realms</span>
              </span>
            </span>
          </button>

          <button
            type="button"
            aria-pressed={selectedMode === 'skirmish_2v2'}
            onClick={clickThen(() => {
              if (selectedMode === 'skirmish_2v2') {
                onQuickSkirmish('skirmish_2v2');
              } else {
                setSelectedMode('skirmish_2v2');
              }
            })}
            data-testid="menu-skirmish-2v2-btn"
            className="royal-mode-tab"
          >
            <img src={BATTLE_MODE_ART.skirmish_2v2} alt="" aria-hidden="true" className="royal-mode-art" />
            <span className="royal-mode-scrim" aria-hidden="true" />
            <span className="royal-mode-content">
              <Users className="h-4 w-4 shrink-0" />
              <span className="min-w-0 leading-tight">
                <span className="block truncate">2v2 Squad</span>
                <span className="royal-mode-sub">Allied Artillery</span>
              </span>
            </span>
          </button>

          <button
            type="button"
            aria-pressed={selectedMode === 'boss_raid'}
            onClick={clickThen(onBossRaid)}
            data-testid="menu-boss-raid-btn"
            className="royal-mode-tab"
          >
            <img src={BATTLE_MODE_ART.boss_raid} alt="" aria-hidden="true" className="royal-mode-art" />
            <span className="royal-mode-scrim" aria-hidden="true" />
            <span className="royal-mode-content">
              <Flame className="h-4 w-4 shrink-0" />
              <span className="min-w-0 leading-tight">
                <span className="block truncate">Boss Raid</span>
                <span className="royal-mode-sub">Ironclad Dreadnought</span>
              </span>
            </span>
          </button>

          <button
            type="button"
            aria-pressed={selectedMode === 'lobby'}
            onClick={clickThen(onOpenLobby)}
            data-testid="menu-pvp-lobby-btn"
            className="royal-mode-tab"
          >
            <img src={BATTLE_MODE_ART.lobby} alt="" aria-hidden="true" className="royal-mode-art" />
            <span className="royal-mode-scrim" aria-hidden="true" />
            <span className="royal-mode-content">
              <Crown className="h-4 w-4 shrink-0" />
              <span className="min-w-0 leading-tight">
                <span className="block truncate">PvP Lobby</span>
                <span className="royal-mode-sub">Online War Rooms</span>
              </span>
            </span>
          </button>
        </div>

        {/* Hero Chamfered Octagonal Emerald Crystal BATTLE CTA */}
        <button
          type="button"
          onClick={launchSelectedMode}
          data-testid="menu-battle-primary-btn"
          className="royal-emerald-cta-shell"
        >
          <span className="royal-emerald-cta-bezel">
            <span className="royal-emerald-cta-core">
              <Swords
                className="h-7 w-7 shrink-0 text-[#fff2a6] drop-shadow-[0_2px_2px_rgba(2,54,22,0.85)] sm:h-8 sm:w-8"
                aria-hidden="true"
              />
              <span>{primaryLabel}</span>
            </span>
          </span>
        </button>

        {/* Bottom 5 Square-Rounded Midnight Navy Council Icon Tiles */}
        <div className="royal-council-grid">
          <button
            type="button"
            onClick={clickThen(onOpenLoadout)}
            data-testid="menu-loadout-btn"
            className="royal-council-btn"
          >
            <Swords className="h-6 w-6 text-[#ffd466] drop-shadow-[0_2px_6px_rgba(255,204,72,0.45)]" />
            <span>Armory</span>
          </button>

          <button
            type="button"
            onClick={clickThen(onOpenStore)}
            data-testid="menu-store-btn"
            className="royal-council-btn"
          >
            <Store className="h-6 w-6 text-[#5ae5ff] drop-shadow-[0_2px_6px_rgba(72,220,255,0.5)]" />
            <span>Store</span>
            <span
              className="absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full bg-gradient-to-b from-[#ff6959] to-[#cc1b1b] ring-2 ring-[#0c1d3d]"
              aria-hidden="true"
            />
          </button>

          <button
            type="button"
            onClick={clickThen(onOpenWardrobe)}
            data-testid="menu-wardrobe-btn"
            className="royal-council-btn"
          >
            <Shirt className="h-6 w-6 text-[#da8fff] drop-shadow-[0_2px_6px_rgba(216,132,255,0.48)]" />
            <span>Wardrobe</span>
          </button>

          <button
            type="button"
            onClick={clickThen(onOpenBattlePass)}
            data-testid="menu-battlepass-btn"
            className="royal-council-btn"
          >
            <Award className="h-6 w-6 text-[#ffe066] drop-shadow-[0_2px_6px_rgba(255,216,80,0.48)]" />
            <span>Pass</span>
            {claimableBp > 0 && (
              <span className="absolute right-1 top-1 rounded-full bg-gradient-to-b from-[#fff29e] to-[#f0a818] px-1.5 text-[9px] font-black text-[#261403] ring-1 ring-[#0b1b36]">
                {claimableBp}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={clickThen(onOpenQuests)}
            data-testid="menu-quests-btn"
            className="royal-council-btn"
          >
            <ScrollText className="h-6 w-6 text-[#69f2ab] drop-shadow-[0_2px_6px_rgba(88,240,164,0.48)]" />
            <span>Quests</span>
            {claimableQuests > 0 && (
              <span className="absolute right-1 top-1 rounded-full bg-[#3de891] px-1.5 text-[9px] font-black text-[#062b19] ring-1 ring-[#0b1b36]">
                {claimableQuests}
              </span>
            )}
          </button>
        </div>
      </RoyalMenuStage>

      {/* Sculpted Bottom Royal Legal Dock with Centered 3D Golden Diamond Crest */}
      <footer className="royal-legal-dock" data-testid="menu-legal-footer">
        <span className="royal-legal-diamond" aria-hidden="true" />
        <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-0.5 sm:gap-x-3.5">
          <button
            type="button"
            onClick={() => onOpenLegal('terms')}
            data-testid="footer-terms-btn"
            className="inline-flex items-center gap-1 text-[#e6f0fc] transition hover:text-[#ffe492]"
          >
            <Shield className="h-3.5 w-3.5 text-[#7cdbff]" aria-hidden="true" />
            <span>Terms</span>
          </button>
          <span aria-hidden="true" className="text-[#e7b54a]/45">
            |
          </span>
          <button
            type="button"
            onClick={() => onOpenLegal('privacy')}
            data-testid="footer-privacy-btn"
            className="text-[#e6f0fc] transition hover:text-[#ffe492]"
          >
            Privacy (GDPR/US)
          </button>
          <span aria-hidden="true" className="text-[#e7b54a]/45">
            |
          </span>
          <button
            type="button"
            onClick={() => onOpenLegal('refunds')}
            data-testid="footer-refunds-btn"
            className="text-[#e6f0fc] transition hover:text-[#ffe492]"
          >
            Refunds
          </button>
          <span aria-hidden="true" className="text-[#e7b54a]/45">
            |
          </span>
          <button
            type="button"
            onClick={() => onOpenLegal('cookies')}
            data-testid="footer-cookies-btn"
            className="hidden text-[#e6f0fc] transition hover:text-[#ffe492] sm:inline"
          >
            Cookies
          </button>
          <span aria-hidden="true" className="hidden text-[#e7b54a]/45 sm:inline">
            |
          </span>
          <button
            type="button"
            onClick={() => onOpenAccount('privacy')}
            data-testid="footer-privacy-choices-btn"
            className="text-[#e6f0fc] transition hover:text-[#ffe492]"
          >
            Your Privacy Choices
          </button>
          <span aria-hidden="true" className="text-[#e7b54a]/45">
            |
          </span>
          <button
            type="button"
            onClick={() => onOpenLegal('fairPlay')}
            className="text-[#e6f0fc] transition hover:text-[#ffe492]"
          >
            Fair Play
          </button>
          <span aria-hidden="true" className="hidden text-[#e7b54a]/45 sm:inline">
            |
          </span>
          <a
            href="https://www.makeablock.com"
            target="_blank"
            rel="noopener noreferrer"
            className="hidden text-[#c8dbf0] transition hover:text-[#ffe492] sm:inline"
          >
            Make A Block
          </a>
          {pSnap.gpcDetected && (
            <>
              <span aria-hidden="true" className="text-[#e7b54a]/45">
                |
              </span>
              <span className="font-extrabold text-[#6bf2b0]" data-testid="footer-gpc-badge">
                GPC Honored
              </span>
            </>
          )}
        </div>
      </footer>
    </div>
  );
};
