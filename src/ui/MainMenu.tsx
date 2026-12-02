import React, { useState, useSyncExternalStore } from 'react';
import {
  Award,
  Crosshair,
  Crown,
  Flame,
  ScrollText,
  ShieldCheck,
  Shirt,
  ShoppingBag,
  Swords,
  User,
  Users,
  Volume2,
} from 'lucide-react';
import type { PolicyType } from '@shared/platformTypes';
import type { WeaponId } from '@shared/types';
import type { ProfileStore } from '@economy/index';
import { getAssetUrl, type LoadedAssets } from '@render/assetLoader';
import { getAudioEngine } from '@audio/index';
import { getPlatformClient } from '../platform/platformClient';
import { RoyalMenuStage } from '../components/CartoonMenuScene';

export interface MainMenuProps {
  profileStore: ProfileStore;
  assets: LoadedAssets | null;
  callsign: string;
  onCallsignChange: (next: string) => void;
  selectedWeaponId: WeaponId;
  onQuickSkirmish: (mode: 'skirmish_1v1' | 'skirmish_2v2') => void;
  onBossRaid: () => void;
  onOpenLobby: () => void;
  onOpenLoadout: () => void;
  onOpenStore: () => void;
  onOpenWardrobe: () => void;
  onOpenBattlePass: () => void;
  onOpenQuests: () => void;
  onOpenAudio: () => void;
  onOpenAccount: (tab?: 'account' | 'stats' | 'fairplay' | 'privacy') => void;
  onOpenLegal: (policy: PolicyType) => void;
}

type SelectedBattleMode = 'skirmish_1v1' | 'skirmish_2v2' | 'boss_raid' | 'lobby';

export const MainMenu: React.FC<MainMenuProps> = ({
  profileStore,
  callsign,
  onCallsignChange,
  onQuickSkirmish,
  onBossRaid,
  onOpenLobby,
  onOpenLoadout,
  onOpenStore,
  onOpenWardrobe,
  onOpenBattlePass,
  onOpenQuests,
  onOpenAudio,
  onOpenAccount,
  onOpenLegal,
}) => {
  const snap = useSyncExternalStore(profileStore.subscribe, profileStore.getSnapshot);
  const platform = getPlatformClient();
  const pSnap = useSyncExternalStore(platform.subscribe, platform.getSnapshot);
  const [selectedMode, setSelectedMode] = useState<SelectedBattleMode>('skirmish_1v1');
  const audio = getAudioEngine();

  const goldIcon = getAssetUrl('ui_gold');
  const gemIcon = getAssetUrl('ui_gems');
  const bpIcon = getAssetUrl('ui_bp_badge');

  const claimableQuests = snap.quests.filter((q) => q.completed && !q.claimed).length;
  const claimableBp = profileStore.battlePass.getClaimableRewards().length;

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
    <div className="royal-menu-root menu-shell cartoon-lobby" data-testid="main-menu">
      {/* Floating Royal Navy & Gold Brass Top Bar */}
      <div className="royal-menu-topbar">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={clickThen(onOpenBattlePass)}
            className="royal-wallet-pill cursor-pointer transition hover:brightness-110"
          >
            {bpIcon ? (
              <img src={bpIcon} alt="" className="h-5 w-5 object-contain" />
            ) : (
              <Crown className="h-4 w-4 text-amber-300" />
            )}
            <span className="font-royal text-xs sm:text-sm">
              <span className="hidden sm:inline">Season 1 • </span>Tier {snap.battlePass.currentTier}/20
            </span>
            {claimableBp > 0 && (
              <span className="rounded-full bg-[#ffd666] px-1.5 py-0.5 text-[10px] font-black text-[#2a1a05]">
                {claimableBp}
              </span>
            )}
          </button>

          <div className="royal-seal-green royal-menu-seal">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>SKILL-FIRST • ZERO PAY-TO-WIN</span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="royal-wallet-pill text-xs sm:text-sm" data-testid="wallet-gold">
            {goldIcon && <img src={goldIcon} alt="Gold" className="h-4 w-4 object-contain" />}
            <span>{snap.balances.gold.toLocaleString()}</span>
          </div>

          <div className="royal-wallet-pill text-xs sm:text-sm" data-testid="wallet-gems">
            {gemIcon && <img src={gemIcon} alt="Gems" className="h-4 w-4 object-contain" />}
            <span className="text-[#9ae6ff]">{snap.balances.gems.toLocaleString()}</span>
          </div>

          <button
            type="button"
            onClick={clickThen(() => onOpenAccount('account'))}
            data-testid="menu-account-btn"
            title="Account, Login, Career Stats & Privacy"
            className="royal-wallet-pill cursor-pointer text-xs transition hover:brightness-115"
          >
            <User className="h-4 w-4 text-[#ffe082]" />
            <span className="hidden max-w-[110px] truncate sm:inline">
              {pSnap.account?.accountType === 'registered'
                ? pSnap.account.displayName
                : pSnap.isChildSafeMode
                  ? 'Kid-Safe'
                  : 'Account / Stats'}
            </span>
          </button>

          <button
            type="button"
            onClick={clickThen(onOpenAudio)}
            aria-label="Audio mixer and sounds"
            title="Audio Mixer"
            data-testid="menu-audio-btn"
            className="royal-btn-brass !min-h-[44px] !w-[44px] !p-0"
          >
            <Volume2 className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Sunlit Royal Castle Courtyard Stage + Flanking Painted Kings & Cannons */}
      <RoyalMenuStage variant="home">
        <div className="menu-controls royal-menu-controls">
          {/* Commander Name Field on Painted Parchment Strip */}
          <div className="menu-field">
            <label htmlFor="royal-callsign">Commander Name</label>
            <div className="menu-input-wrap">
              <User aria-hidden="true" />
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
            </div>
          </div>

          {/* 4-Mode Royal War Switcher (Direct single-click or select + BATTLE) */}
          <div className="royal-mode-grid" role="group" aria-label="Battle Modes">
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
              <Swords className="h-4 w-4 shrink-0" />
              <span>1v1 Duel</span>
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
              <Users className="h-4 w-4 shrink-0" />
              <span>2v2 Squad</span>
            </button>

            <button
              type="button"
              aria-pressed={selectedMode === 'boss_raid'}
              onClick={clickThen(onBossRaid)}
              data-testid="menu-boss-raid-btn"
              className="royal-mode-tab"
            >
              <Flame className="h-4 w-4 shrink-0" />
              <span>Boss Raid</span>
            </button>

            <button
              type="button"
              aria-pressed={selectedMode === 'lobby'}
              onClick={clickThen(onOpenLobby)}
              data-testid="menu-pvp-lobby-btn"
              className="royal-mode-tab"
            >
              <Crown className="h-4 w-4 shrink-0" />
              <span>PvP Lobby</span>
            </button>
          </div>

          {/* Primary Jeweled Emerald BATTLE CTA */}
          <button
            type="button"
            onClick={launchSelectedMode}
            data-testid="menu-battle-primary-btn"
            className="menu-battle-button royal-menu-battle-cta"
          >
            <Swords aria-hidden="true" />
            <span>{primaryLabel}</span>
          </button>

          {/* Royal War Council Navigation: Armory, Store, Wardrobe, Battle Pass, Quests */}
          <div className="royal-council-grid">
            <button
              type="button"
              onClick={clickThen(onOpenLoadout)}
              data-testid="menu-loadout-btn"
              className="royal-council-btn"
            >
              <Crosshair className="h-5 w-5 text-[#ffd269]" />
              <span>Armory</span>
            </button>

            <button
              type="button"
              onClick={clickThen(onOpenStore)}
              data-testid="menu-store-btn"
              className="royal-council-btn"
            >
              <ShoppingBag className="h-5 w-5 text-[#8de0ff]" />
              <span>Store</span>
            </button>

            <button
              type="button"
              onClick={clickThen(onOpenWardrobe)}
              data-testid="menu-wardrobe-btn"
              className="royal-council-btn"
            >
              <Shirt className="h-5 w-5 text-[#f7b7ff]" />
              <span>Wardrobe</span>
            </button>

            <button
              type="button"
              onClick={clickThen(onOpenBattlePass)}
              data-testid="menu-battlepass-btn"
              className="royal-council-btn"
            >
              <Award className="h-5 w-5 text-[#ffe17d]" />
              <span>Pass</span>
              {claimableBp > 0 && (
                <span className="absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full bg-[#ffd24c] ring-2 ring-[#102d50]" />
              )}
            </button>

            <button
              type="button"
              onClick={clickThen(onOpenQuests)}
              data-testid="menu-quests-btn"
              className="royal-council-btn"
            >
              <ScrollText className="h-5 w-5 text-[#7ef3b5]" />
              <span>Quests</span>
              {claimableQuests > 0 && (
                <span className="absolute right-1 top-1 rounded-full bg-[#4ce699] px-1.5 text-[9px] font-black text-[#08301e]">
                  {claimableQuests}
                </span>
              )}
            </button>
          </div>
        </div>
      </RoyalMenuStage>

      {/* Subtle Royal Trust & Compliance Footer (GDPR / US Privacy / Policies) */}
      <footer
        className="pointer-events-auto fixed bottom-1.5 left-1/2 z-30 flex -translate-x-1/2 flex-wrap items-center justify-center gap-x-3 gap-y-0.5 rounded-full border border-[#d8ab50]/65 bg-[#0c2440]/88 px-3.5 py-1 text-[10px] font-bold text-[#f3e3ba] shadow-md backdrop-blur-xs"
        data-testid="menu-legal-footer"
      >
        <button
          type="button"
          onClick={() => onOpenLegal('terms')}
          data-testid="footer-terms-btn"
          className="hover:text-[#ffe492] hover:underline"
        >
          Terms
        </button>
        <span aria-hidden="true" className="opacity-45">
          •
        </span>
        <button
          type="button"
          onClick={() => onOpenLegal('privacy')}
          data-testid="footer-privacy-btn"
          className="hover:text-[#ffe492] hover:underline"
        >
          Privacy (GDPR/US)
        </button>
        <span aria-hidden="true" className="opacity-45">
          •
        </span>
        <button
          type="button"
          onClick={() => onOpenAccount('privacy')}
          data-testid="footer-privacy-choices-btn"
          className="hover:text-[#ffe492] hover:underline"
        >
          Your Privacy Choices
        </button>
        <span aria-hidden="true" className="opacity-45">
          •
        </span>
        <button
          type="button"
          onClick={() => onOpenLegal('fairPlay')}
          className="hover:text-[#ffe492] hover:underline"
        >
          Fair Play
        </button>
        <span aria-hidden="true" className="opacity-45">
          •
        </span>
        <a
          href="https://www.makeablock.com"
          target="_blank"
          rel="noopener noreferrer"
          className="hover:text-[#ffe492] hover:underline"
        >
          Built by Make A Block
        </a>
        {pSnap.gpcDetected && (
          <>
            <span aria-hidden="true" className="opacity-45">
              •
            </span>
            <span className="text-[#7ef2b6]" data-testid="footer-gpc-badge">
              GPC Honored
            </span>
          </>
        )}
      </footer>
    </div>
  );
};
