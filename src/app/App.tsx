import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { PolicyType } from '@shared/platformTypes';
import type { RoomInfo, SerializedSnapshot } from '@shared/protocol';
import type { MatchInitOptions } from '@core/index';
import { getProfileStore } from '@economy/index';
import { loadAllAssets, type LoadedAssets } from '@render/index';
import {
  disposeMenuAmbience,
  disposeThemeMusic,
  getAudioEngine,
  setMenuAmbience,
  setThemeMusic,
  type AudioMixerSettings,
} from '@audio/index';
import { MainMenu } from '@ui/MainMenu';
import { LoadoutView, type LoadoutConfig } from '@ui/LoadoutView';
import { LobbyView, type LobbyChatEntry } from '@ui/LobbyView';
import { StoreView } from '@ui/StoreView';
import { WardrobeView } from '@ui/WardrobeView';
import { BattlePassView } from '@ui/BattlePassView';
import { QuestsView } from '@ui/QuestsView';
import { AudioMixerModal } from '@ui/AudioMixerModal';
import { AccountAndStatsView, type AccountTab } from '@ui/AccountAndStatsView';
import { LegalCenterModal } from '@ui/LegalCenterModal';
import { RoyalCmpBanner } from '@ui/PrivacyBannerAndAgeGate';
import { getPlatformClient } from '../platform/platformClient';
import { BattleScene } from './BattleScene';
import { MultiplayerClient } from './multiplayerClient';

type Screen =
  | 'menu'
  | 'loadout'
  | 'lobby'
  | 'store'
  | 'wardrobe'
  | 'battlepass'
  | 'quests'
  | 'account'
  | 'battle';

export const App: React.FC = () => {
  const profileStore = useMemo(() => getProfileStore(), []);
  const platformClient = useMemo(() => getPlatformClient(), []);
  const platformSnap = useSyncExternalStore(platformClient.subscribe, platformClient.getSnapshot);
  const mpClientRef = useRef<MultiplayerClient | null>(null);
  if (!mpClientRef.current) {
    mpClientRef.current = new MultiplayerClient();
  }

  const [assets, setAssets] = useState<LoadedAssets | null>(null);
  const [screen, setScreen] = useState<Screen>('menu');
  const [accountTab, setAccountTab] = useState<AccountTab>('account');
  const [pendingVerifyToken, setPendingVerifyToken] = useState<string | null>(null);
  const [pendingResetToken, setPendingResetToken] = useState<string | null>(null);
  const [legalPolicy, setLegalPolicy] = useState<PolicyType | null>(null);
  const [audioOpen, setAudioOpen] = useState(false);
  const [callsign, setCallsign] = useState<string>(() => {
    try {
      return window.localStorage.getItem('fortress_ai_callsign') || 'Commander';
    } catch {
      return 'Commander';
    }
  });
  const [audioSettings, setAudioSettings] = useState<AudioMixerSettings>(() =>
    getAudioEngine().getSettings(),
  );

  const [loadout, setLoadout] = useState<LoadoutConfig>({
    mode: 'skirmish_1v1',
    mapId: 'floating_islands',
    weaponId: 'mortar',
    aiDifficulty: 'medium',
    aiArchetype: 'tactician',
  });

  // Active match configuration
  const [matchKey, setMatchKey] = useState(1);
  const [activeMatchOptions, setActiveMatchOptions] = useState<MatchInitOptions | null>(null);
  const [activeSnapshot, setActiveSnapshot] = useState<SerializedSnapshot | null>(null);
  const [isMultiplayerBattle, setIsMultiplayerBattle] = useState(false);

  // Multiplayer lobby state
  const [mpStatus, setMpStatus] = useState<'disconnected' | 'connecting' | 'connected'>('disconnected');
  const [mpPlayerId, setMpPlayerId] = useState<string | null>(null);
  const [mpRoom, setMpRoom] = useState<RoomInfo | null>(null);
  const [mpChat, setMpChat] = useState<LobbyChatEntry[]>([]);
  const [mpError, setMpError] = useState<string | null>(null);

  const handleClearEmailTokens = useCallback(() => {
    setPendingVerifyToken(null);
    setPendingResetToken(null);
  }, []);

  const handleCallsignChange = useCallback((next: string) => {
    const cleaned = next.slice(0, 18);
    setCallsign(cleaned);
    try {
      window.localStorage.setItem('fortress_ai_callsign', cleaned);
    } catch {
      // Ignore storage errors
    }
  }, []);

  useEffect(() => {
    void platformClient.initialize(callsign);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [platformClient]);

  // Capture one-time email verification or password reset tokens from URL query params
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    const verifyToken = url.searchParams.get('verifyEmailToken');
    const resetToken = url.searchParams.get('resetPasswordToken');
    if (!verifyToken && !resetToken) return;

    if (verifyToken) setPendingVerifyToken(verifyToken);
    if (resetToken) setPendingResetToken(resetToken);
    setAccountTab('account');
    setScreen('account');

    url.searchParams.delete('verifyEmailToken');
    url.searchParams.delete('resetPasswordToken');
    const cleanUrl = `${url.pathname}${url.search}${url.hash}`;
    window.history.replaceState({}, document.title, cleanUrl);
  }, []);

  useEffect(() => {
    let active = true;
    loadAllAssets()
      .then((loaded) => {
        if (active) setAssets(loaded);
      })
      .catch((err) => {
        console.error('[Fortress Battle] Failed loading assets:', err);
      });
    return () => {
      active = false;
    };
  }, []);

  // Sync mastered orchestral menu & battle tracks with AudioEngine mixer settings
  useEffect(() => {
    const audio = getAudioEngine();
    setAudioSettings(audio.getSettings());
    const unsub = audio.subscribeSettings((next) => setAudioSettings(next));
    return () => {
      unsub();
      disposeMenuAmbience();
      disposeThemeMusic();
    };
  }, []);

  useEffect(() => {
    const musicMuted =
      audioSettings.muted ||
      audioSettings.busMuted.music ||
      audioSettings.master <= 0.01 ||
      audioSettings.music <= 0.01;
    const effectiveVol = audioSettings.master * audioSettings.music;

    if (screen === 'battle') {
      setMenuAmbience(false, true);
      setThemeMusic(true, musicMuted, effectiveVol);
    } else {
      setThemeMusic(false, true, effectiveVol);
      setMenuAmbience(true, musicMuted);
    }
  }, [screen, audioSettings]);

  // Wire MultiplayerClient callbacks while in lobby
  useEffect(() => {
    const client = mpClientRef.current!;
    if (screen === 'battle' && isMultiplayerBattle) return;

    client.setCallbacks({
      onStatusChange: (s) => setMpStatus(s),
      onWelcome: (pid) => {
        setMpPlayerId(pid);
        setMpError(null);
      },
      onRoomState: (room) => {
        setMpRoom(room);
        setMpError(null);
      },
      onMatchStarted: ({ seed, mapId, room, snapshot }) => {
        setMpRoom(room);
        setActiveSnapshot(snapshot);
        setActiveMatchOptions({
          seed,
          mapId,
          mode: 'multiplayer_pvp',
          enableTurnTimer: false,
          units: [],
        });
        setIsMultiplayerBattle(true);
        setMatchKey((k) => k + 1);
        setScreen('battle');
      },
      onStateSnapshot: (snapshot) => {
        setActiveSnapshot(snapshot);
        setActiveMatchOptions({
          seed: snapshot.state.seed,
          mapId: snapshot.state.mapId,
          mode: 'multiplayer_pvp',
          enableTurnTimer: false,
          units: [],
        });
        setIsMultiplayerBattle(true);
        setMatchKey((k) => k + 1);
        setScreen('battle');
      },
      onChat: (entry) => {
        setMpChat((prev) => [...prev.slice(-40), entry]);
      },
      onEmote: (entry) => {
        setMpChat((prev) => [
          ...prev.slice(-40),
          {
            playerId: entry.playerId,
            name: entry.name,
            text: `[Emote: ${entry.emoteId}]`,
            emoteId: entry.emoteId,
            timestamp: entry.timestamp,
          },
        ]);
      },
      onError: (message) => setMpError(message),
    });
  }, [screen, isMultiplayerBattle]);

  const startLocalSkirmish = useCallback(
    (overrideMode?: 'skirmish_1v1' | 'skirmish_2v2') => {
      const mode = overrideMode ?? loadout.mode;
      const cosmetics = profileStore.getLoadout();
      const seed = (Date.now() & 0x7fffffff) || 12345;
      const playerDisplayName = callsign.trim() || 'Commander';
      const units: MatchInitOptions['units'] = [
        {
          id: 'player_1',
          name: playerDisplayName,
          team: 'alpha',
          isAI: false,
          weaponId: loadout.weaponId,
          cosmetics,
        },
        {
          id: 'ai_1',
          name: `Ivory ${loadout.aiArchetype.charAt(0).toUpperCase() + loadout.aiArchetype.slice(1)}`,
          team: 'bravo',
          isAI: true,
          aiDifficulty: loadout.aiDifficulty,
          aiArchetype: loadout.aiArchetype,
          weaponId: loadout.weaponId === 'mortar' ? 'bunker_buster' : 'mortar',
          cosmetics: {
            characterSkinId: 'skin_frost_knight',
            weaponSkinId: 'wskin_gilded_royal',
            trailId: 'trail_solar_flare',
            explosionId: 'exp_standard',
          },
        },
      ];

      if (mode === 'skirmish_2v2') {
        units.push(
          {
            id: 'ally_1',
            name: 'Astrid Ironvow',
            team: 'alpha',
            isAI: true,
            aiDifficulty: 'medium',
            aiArchetype: 'sniper',
            weaponId: 'longbow',
            cosmetics: {
              characterSkinId: 'hero_shieldmaiden',
              weaponSkinId: 'wskin_glacial_prism',
              trailId: 'trail_frost_petals',
              explosionId: 'exp_frost_shatter',
              companionId: 'pet_war_falcon',
            },
          },
          {
            id: 'ai_2',
            name: 'Merlin Starweaver',
            team: 'bravo',
            isAI: true,
            aiDifficulty: loadout.aiDifficulty,
            aiArchetype: 'demolitionist',
            weaponId: 'tesla_coil',
            cosmetics: {
              characterSkinId: 'hero_court_magician',
              weaponSkinId: 'wskin_arcane_amethyst',
              trailId: 'trail_plasma_arc',
              explosionId: 'exp_cyber_nova',
              companionId: 'pet_arcane_owl',
            },
          },
        );
      }

      setActiveSnapshot(null);
      setIsMultiplayerBattle(false);
      setActiveMatchOptions({
        seed,
        mapId: loadout.mapId,
        mode,
        enableTurnTimer: true,
        units,
      });
      setMatchKey((k) => k + 1);
      setScreen('battle');
    },
    [callsign, loadout, profileStore],
  );

  const startBossRaid = useCallback(() => {
    const cosmetics = profileStore.getLoadout();
    const seed = (Date.now() & 0x7fffffff) || 54321;
    const playerDisplayName = callsign.trim() || 'Commander';
    setActiveSnapshot(null);
    setIsMultiplayerBattle(false);
    setActiveMatchOptions({
      seed,
      mapId: 'multi_tier_fortress',
      mode: 'boss_raid',
      enableTurnTimer: true,
      units: [
        {
          id: 'player_1',
          name: playerDisplayName,
          team: 'alpha',
          isAI: false,
          weaponId: loadout.weaponId,
          cosmetics,
          hp: 1300,
        },
        {
          id: 'ally_raid',
          name: 'Freya Suncrest',
          team: 'alpha',
          isAI: true,
          aiDifficulty: 'hard',
          aiArchetype: 'sniper',
          weaponId: 'flintlock_musket',
          hp: 1200,
          cosmetics: {
            characterSkinId: 'hero_valkyrie_captain',
            weaponSkinId: 'wskin_gilded_royal',
            trailId: 'trail_valkyrie_feathers',
            explosionId: 'exp_valkyrie_smite',
            companionId: 'pet_war_falcon',
          },
        },
      ],
    });
    setMatchKey((k) => k + 1);
    setScreen('battle');
  }, [callsign, loadout.weaponId, profileStore]);

  const handleReturnMenu = useCallback(() => {
    getAudioEngine().bgm.stop();
    if (isMultiplayerBattle) {
      mpClientRef.current?.send({ type: 'LEAVE_ROOM' });
      setMpRoom(null);
    }
    setIsMultiplayerBattle(false);
    setScreen('menu');
  }, [isMultiplayerBattle]);

  return (
    <div className="h-full w-full overflow-hidden">
      {screen === 'menu' && (
        <MainMenu
          profileStore={profileStore}
          assets={assets}
          callsign={callsign}
          onCallsignChange={handleCallsignChange}
          selectedWeaponId={loadout.weaponId}
          onQuickSkirmish={(mode) => startLocalSkirmish(mode)}
          onBossRaid={startBossRaid}
          onOpenLobby={() => setScreen('lobby')}
          onOpenLoadout={() => setScreen('loadout')}
          onOpenStore={() => setScreen('store')}
          onOpenWardrobe={() => setScreen('wardrobe')}
          onOpenBattlePass={() => setScreen('battlepass')}
          onOpenQuests={() => setScreen('quests')}
          onOpenAudio={() => setAudioOpen(true)}
          onOpenAccount={(tab = 'account') => {
            setAccountTab(tab);
            setScreen('account');
          }}
          onOpenLegal={(policy) => setLegalPolicy(policy)}
        />
      )}

      {screen === 'loadout' && (
        <LoadoutView
          config={loadout}
          profileStore={profileStore}
          onChange={setLoadout}
          onDeploy={() => startLocalSkirmish()}
          onBack={() => setScreen('menu')}
        />
      )}

      {screen === 'lobby' && (
        <LobbyView
          client={mpClientRef.current!}
          cosmetics={profileStore.getLoadout()}
          defaultWeaponId={loadout.weaponId}
          defaultCallsign={callsign}
          onBack={() => setScreen('menu')}
          room={mpRoom}
          status={mpStatus}
          playerId={mpPlayerId}
          chatLog={mpChat}
          errorMsg={mpError}
        />
      )}

      {screen === 'store' && (
        <StoreView
          profileStore={profileStore}
          assets={assets}
          onBack={() => setScreen('menu')}
        />
      )}

      {screen === 'wardrobe' && (
        <WardrobeView
          profileStore={profileStore}
          assets={assets}
          onBack={() => setScreen('menu')}
          onOpenStore={() => setScreen('store')}
        />
      )}

      {screen === 'battlepass' && (
        <BattlePassView
          profileStore={profileStore}
          assets={assets}
          onBack={() => setScreen('menu')}
        />
      )}

      {screen === 'quests' && (
        <QuestsView
          profileStore={profileStore}
          assets={assets}
          onBack={() => setScreen('menu')}
        />
      )}

      {screen === 'account' && (
        <AccountAndStatsView
          initialTab={accountTab}
          initialVerifyToken={pendingVerifyToken}
          initialResetToken={pendingResetToken}
          onClearEmailTokens={handleClearEmailTokens}
          onBack={() => setScreen('menu')}
          onOpenLegal={(policy) => setLegalPolicy(policy)}
          onCallsignSynced={handleCallsignChange}
        />
      )}

      {screen === 'battle' && activeMatchOptions && (
        <BattleScene
          key={matchKey}
          matchOptions={activeMatchOptions}
          initialSnapshot={activeSnapshot}
          multiplayerClient={isMultiplayerBattle ? mpClientRef.current : null}
          localPlayerId={isMultiplayerBattle ? mpPlayerId : null}
          assets={assets}
          profileStore={profileStore}
          onPlayAgain={() => {
            if (activeMatchOptions.mode === 'boss_raid') {
              startBossRaid();
            } else {
              startLocalSkirmish();
            }
          }}
          onReturnMenu={handleReturnMenu}
          onOpenBattlePass={() => {
            handleReturnMenu();
            setScreen('battlepass');
          }}
          onOpenQuests={() => {
            handleReturnMenu();
            setScreen('quests');
          }}
          onOpenAudio={() => setAudioOpen(true)}
        />
      )}

      <AudioMixerModal open={audioOpen} onClose={() => setAudioOpen(false)} />

      {legalPolicy && (
        <LegalCenterModal
          initialPolicy={legalPolicy}
          onClose={() => setLegalPolicy(null)}
          onOpenPrivacySettings={() => {
            setAccountTab('privacy');
            setScreen('account');
          }}
        />
      )}

      {screen === 'menu' && !platformSnap.consentRecorded && !platformSnap.isChildSafeMode && (
        <RoyalCmpBanner
          privacyContext={platformSnap.privacyContext}
          gpcDetected={platformSnap.gpcDetected}
          isChildSafeMode={platformSnap.isChildSafeMode}
          onAcceptAll={() =>
            void platformClient.saveConsent(
              { analytics: true, crashDiagnostics: true, doNotSellOrShare: false },
              ['cookies', 'privacy'],
            )
          }
          onRejectAll={() =>
            void platformClient.saveConsent(
              { analytics: false, crashDiagnostics: false, marketingEmails: false, doNotSellOrShare: true },
              ['cookies'],
            )
          }
          onSaveCustom={(prefs) => void platformClient.saveConsent(prefs, ['cookies'])}
          onOpenLegal={(policy) => setLegalPolicy(policy)}
        />
      )}
    </div>
  );
};

export default App;
