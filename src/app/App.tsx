import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { AdminSectionId, PolicyType } from '@shared/platformTypes';
import type { RoomInfo, SerializedSnapshot } from '@shared/protocol';
import type { MapId, WeaponId } from '@shared/types';
import { getAllMaps, type MatchInitOptions } from '@core/index';
import {
  computeWindExperienceProfile,
  resolveStoryStageWindScale,
} from '@gameplay/index';
import {
  getProfileStore,
  identifyRevenueCatUser,
  initializeNativeMobileShell,
  isCapacitorNativeApp,
} from '@economy/index';
import { STORY_MONSTERS, getStoryStage, getStoryStore, type StoryStageDef } from '../story';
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
import { StoryCampaignView } from '@ui/StoryCampaignView';
import { AudioMixerModal } from '@ui/AudioMixerModal';
import { AccountAndStatsView, type AccountTab } from '@ui/AccountAndStatsView';
import { AdminPortalView } from '@ui/AdminPortalView';
import { LegalCenterModal, TermsAcceptanceModal } from '@ui/LegalCenterModal';
import { RoyalCmpBanner } from '@ui/PrivacyBannerAndAgeGate';
import {
  ADMIN_SECTION_PATHS,
  resolveAdminSectionFromPathname,
} from '../platform/adminRoutes';
import { resolvePolicyFromPathname } from '../platform/legalDocuments';
import { getPlatformClient } from '../platform/platformClient';
import { BattleScene } from './BattleScene';
import { MultiplayerClient } from './multiplayerClient';

type Screen =
  | 'menu'
  | 'story'
  | 'loadout'
  | 'lobby'
  | 'store'
  | 'wardrobe'
  | 'battlepass'
  | 'quests'
  | 'account'
  | 'battle'
  | 'admin';

export const App: React.FC = () => {
  const profileStore = useMemo(() => getProfileStore(), []);
  const storyStore = useMemo(() => getStoryStore(), []);
  const platformClient = useMemo(() => getPlatformClient(), []);
  const profileSnap = useSyncExternalStore(profileStore.subscribe, profileStore.getSnapshot);
  const storySnap = useSyncExternalStore(storyStore.subscribe, storyStore.getSnapshot);
  const platformSnap = useSyncExternalStore(platformClient.subscribe, platformClient.getSnapshot);
  const windExperienceProfile = useMemo(
    () =>
      computeWindExperienceProfile({
        localMatchesPlayed: profileSnap.matchesPlayed,
        storyStagesCompleted: storySnap.completedCount,
        battlePassXp: profileSnap.battlePass.xp,
      }),
    [profileSnap.matchesPlayed, storySnap.completedCount, profileSnap.battlePass.xp],
  );
  const readFreshWindProfile = useCallback(() => {
    const pSnap = profileStore.getSnapshot();
    const sSnap = storyStore.getSnapshot();
    return computeWindExperienceProfile({
      localMatchesPlayed: pSnap.matchesPlayed,
      storyStagesCompleted: sSnap.completedCount,
      battlePassXp: pSnap.battlePass.xp,
    });
  }, [profileStore, storyStore]);
  const mpClientRef = useRef<MultiplayerClient | null>(null);
  if (!mpClientRef.current) {
    mpClientRef.current = new MultiplayerClient();
  }

  const [assets, setAssets] = useState<LoadedAssets | null>(null);
  const [adminSection, setAdminSection] = useState<AdminSectionId>(() => {
    if (typeof window === 'undefined') return 'overview';
    return resolveAdminSectionFromPathname(window.location.pathname) ?? 'overview';
  });
  const [screen, setScreen] = useState<Screen>(() => {
    if (typeof window !== 'undefined' && resolveAdminSectionFromPathname(window.location.pathname)) {
      return 'admin';
    }
    return 'menu';
  });
  const [accountTab, setAccountTab] = useState<AccountTab>('account');
  const [pendingVerifyToken, setPendingVerifyToken] = useState<string | null>(null);
  const [pendingResetToken, setPendingResetToken] = useState<string | null>(null);
  const [legalPolicy, setLegalPolicy] = useState<PolicyType | null>(() => {
    if (typeof window === 'undefined') return null;
    return resolvePolicyFromPathname(window.location.pathname);
  });
  const [legalOpenedFromPath, setLegalOpenedFromPath] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return resolvePolicyFromPathname(window.location.pathname) !== null;
  });
  const [tosGatePendingAction, setTosGatePendingAction] = useState<'lobby' | null>(null);
  const [audioOpen, setAudioOpen] = useState(false);
  const appLoadedTrackedRef = useRef(false);
  const lastTrackedScreenRef = useRef<string | null>(null);
  const [callsign, setCallsign] = useState<string>(() => {
    try {
      return window.localStorage.getItem('fortress_ai_callsign') || 'Commander';
    } catch {
      return 'Commander';
    }
  });
  const [christmasThemeEnabled, setChristmasThemeEnabled] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('fortress_battle_christmas_theme_v1');
      if (saved === 'off') return false;
      return true;
    } catch {
      return true;
    }
  });
  const toggleChristmasTheme = useCallback(() => {
    setChristmasThemeEnabled((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('fortress_battle_christmas_theme_v1', next ? 'on' : 'off');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);
  const [audioSettings, setAudioSettings] = useState<AudioMixerSettings>(() =>
    getAudioEngine().getSettings(),
  );

  // Boot Capacitor 6 native mobile shell (StatusBar, SplashScreen, RevenueCat StoreKit 2 / Play Billing)
  useEffect(() => {
    if (!isCapacitorNativeApp()) return;
    let cancelled = false;
    void initializeNativeMobileShell(
      profileStore.store.getGemBundles(),
      platformClient.getSnapshot().account?.accountId ?? null,
    ).then(() => {
      if (!cancelled) {
        profileStore.refreshNativeBillingProvider();
      }
    });

    // Handle Android hardware Back button cleanly so users return to Main Menu instead of exiting mid-screen
    let removeBackListener: (() => void) | null = null;
    void import('@capacitor/app')
      .then(({ App: CapApp }) =>
        CapApp.addListener('backButton', ({ canGoBack }) => {
          setScreen((cur) => {
            if (cur !== 'menu') return 'menu';
            if (!canGoBack) {
              void CapApp.minimizeApp().catch(() => {});
            }
            return cur;
          });
        }),
      )
      .then((handle) => {
        removeBackListener = () => {
          void handle.remove();
        };
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      removeBackListener?.();
    };
  }, [profileStore, platformClient]);

  // Keep RevenueCat subscriber ID synchronized with Fortress Battle accountId for server-side webhooks
  useEffect(() => {
    void identifyRevenueCatUser(platformSnap.account?.accountId ?? null);
  }, [platformSnap.account?.accountId]);

  const [loadout, setLoadout] = useState<LoadoutConfig>({
    mode: 'skirmish_1v1',
    mapId: 'random',
    weaponId: 'mortar',
    aiDifficulty: 'medium',
    aiArchetype: 'tactician',
  });
  const lastQuickMapRef = useRef<MapId | null>(null);

  const pickRandomMapId = useCallback((): MapId => {
    const allMaps = getAllMaps();
    const pool =
      allMaps.length > 1 && lastQuickMapRef.current
        ? allMaps.filter((m) => m.id !== lastQuickMapRef.current)
        : allMaps;
    const picked = pool[Math.floor(Math.random() * pool.length)]?.id ?? 'floating_islands';
    lastQuickMapRef.current = picked;
    return picked;
  }, []);

  // Active match configuration
  const [matchKey, setMatchKey] = useState(1);
  const [activeMatchOptions, setActiveMatchOptions] = useState<MatchInitOptions | null>(null);
  const [activeSnapshot, setActiveSnapshot] = useState<SerializedSnapshot | null>(null);
  const [isMultiplayerBattle, setIsMultiplayerBattle] = useState(false);
  const [activeStoryStage, setActiveStoryStage] = useState<StoryStageDef | null>(null);
  const [activeStoryWeaponId, setActiveStoryWeaponId] = useState<WeaponId | null>(null);
  const [activeQuestAttemptId, setActiveQuestAttemptId] = useState<string | null>(null);
  const [activeExtendedAimSight, setActiveExtendedAimSight] = useState(false);
  const [storyFocusStage, setStoryFocusStage] = useState<number | undefined>(undefined);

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

  // Sync browser Back/Forward navigation with public legal URLs & Admin Portal routes
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPopState = () => {
      const path = window.location.pathname;
      const matchedAdmin = resolveAdminSectionFromPathname(path);
      if (matchedAdmin) {
        setLegalPolicy(null);
        setLegalOpenedFromPath(false);
        setAdminSection(matchedAdmin);
        setScreen('admin');
        return;
      }
      const matchedPolicy = resolvePolicyFromPathname(path);
      if (matchedPolicy) {
        setLegalPolicy(matchedPolicy);
        setLegalOpenedFromPath(true);
      } else {
        setLegalOpenedFromPath(false);
        setLegalPolicy(null);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const openAdminPortal = useCallback((section: AdminSectionId = 'overview') => {
    setAdminSection(section);
    setScreen('admin');
    if (typeof window !== 'undefined') {
      window.history.replaceState({}, document.title, ADMIN_SECTION_PATHS[section]);
    }
  }, []);

  // Consent-gated funnel telemetry: app_loaded + screen_viewed (0 calls if analytics is OFF)
  useEffect(() => {
    if (!platformSnap.initialized || !platformSnap.consent.analytics || !platformSnap.token) return;
    if (!appLoadedTrackedRef.current) {
      appLoadedTrackedRef.current = true;
      platformClient.trackEvent('app_loaded', 'navigation', {
        initialScreen: screen,
        jurisdiction: platformSnap.privacyContext.jurisdiction,
      });
    }
    if (lastTrackedScreenRef.current !== screen) {
      lastTrackedScreenRef.current = screen;
      platformClient.trackEvent('screen_viewed', 'navigation', { screen });
    }
  }, [
    platformClient,
    platformSnap.initialized,
    platformSnap.consent.analytics,
    platformSnap.token,
    platformSnap.privacyContext.jurisdiction,
    screen,
  ]);

  const handleCloseLegal = useCallback(() => {
    setLegalPolicy(null);
    if (typeof window !== 'undefined' && (legalOpenedFromPath || resolvePolicyFromPathname(window.location.pathname))) {
      window.history.replaceState({}, document.title, '/');
    }
    setLegalOpenedFromPath(false);
  }, [legalOpenedFromPath]);

  const handleOpenLobby = useCallback(() => {
    if (!platformSnap.termsAccepted) {
      setTosGatePendingAction('lobby');
      return;
    }
    setScreen('lobby');
  }, [platformSnap.termsAccepted]);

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
    audio.setActiveStorySoundPack(storyStore.getEquippedSoundId());
    setAudioSettings(audio.getSettings());
    const unsub = audio.subscribeSettings((next) => setAudioSettings(next));
    return () => {
      unsub();
      disposeMenuAmbience();
      disposeThemeMusic();
    };
  }, [storyStore]);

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
        setActiveStoryStage(null);
        setActiveQuestAttemptId(null);
        setActiveExtendedAimSight(false); // STRICT Zero-P2W in PvP!
        setActiveMatchOptions({
          seed,
          mapId,
          mode: 'multiplayer_pvp',
          enableTurnTimer: false,
          units: [],
        });
        setIsMultiplayerBattle(true);
        setMatchKey((k) => k + 1);
        platformClient.trackEvent('match_started', 'gameplay', {
          mode: 'multiplayer_pvp',
          mapId,
        });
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
  }, [screen, isMultiplayerBattle, platformClient]);

  const startLocalSkirmish = useCallback(
    (overrideMode?: 'skirmish_1v1' | 'skirmish_2v2', forceRandomMap = false) => {
      const mode = overrideMode ?? loadout.mode;
      const resolvedMapId: MapId =
        forceRandomMap || loadout.mapId === 'random' ? pickRandomMapId() : loadout.mapId;
      const cosmetics = profileStore.getLoadout();
      const pvePerks = storyStore.getAggregatePvEPerkEffects();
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
          startingShieldHp: pvePerks.openingShieldHp,
          startingApBonus: pvePerks.bonusMaxAp,
          extraItemUses: pvePerks.extraItemUses,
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

      const windExp = readFreshWindProfile();
      setActiveSnapshot(null);
      setIsMultiplayerBattle(false);
      setActiveStoryStage(null);
      setActiveQuestAttemptId(null);
      setActiveExtendedAimSight(pvePerks.extendedAimSight);
      setActiveMatchOptions({
        seed,
        mapId: resolvedMapId,
        mode,
        enableTurnTimer: true,
        windScale: windExp.windScale,
        units,
      });
      setMatchKey((k) => k + 1);
      platformClient.trackEvent('match_started', 'gameplay', {
        mode,
        mapId: resolvedMapId,
        weaponId: loadout.weaponId,
      });
      setScreen('battle');
    },
    [callsign, loadout, pickRandomMapId, platformClient, profileStore, readFreshWindProfile, storyStore],
  );

  const startStoryStage = useCallback(
    (stage: StoryStageDef, chosenWeaponId?: WeaponId) => {
      const cosmetics = profileStore.getLoadout();
      const pvePerks = storyStore.getAggregatePvEPerkEffects();
      const weaponId = chosenWeaponId ?? stage.recommendedWeaponId;
      const seed = (Date.now() & 0x7fffffff) || stage.stage * 7919;
      const playerDisplayName = callsign.trim() || 'Commander';

      const units: MatchInitOptions['units'] = [
        {
          id: 'player_1',
          name: playerDisplayName,
          team: 'alpha',
          isAI: false,
          weaponId,
          cosmetics,
          hp: stage.playerHp,
          startingShieldHp: pvePerks.openingShieldHp,
          startingApBonus: pvePerks.bonusMaxAp,
          extraItemUses: pvePerks.extraItemUses,
        },
      ];

      if (stage.ally) {
        units.push({
          id: 'story_ally_1',
          name: stage.ally.name,
          team: 'alpha',
          isAI: true,
          aiDifficulty: stage.ally.aiDifficulty,
          aiArchetype: stage.ally.aiArchetype,
          weaponId: stage.ally.weaponId,
          hp: stage.ally.hp,
          cosmetics: {
            characterSkinId: stage.ally.characterSkinId,
            weaponSkinId: stage.ally.weaponSkinId,
            trailId: stage.ally.trailId,
            explosionId: stage.ally.explosionId,
            companionId: stage.ally.companionId ?? 'pet_war_falcon',
          },
        });
      }

      const actEnemyDmgScale =
        stage.act === 1 ? 0.56 : stage.act === 2 ? 0.7 : stage.act === 3 ? 0.82 : 0.9;
      const actEnemyCarveScale =
        stage.act === 1 ? 0.6 : stage.act === 2 ? 0.76 : stage.act === 3 ? 0.88 : 0.94;

      stage.enemies.forEach((enemy, idx) => {
        const profile = STORY_MONSTERS[enemy.monsterId];
        units.push({
          id: `story_enemy_${idx + 1}`,
          name: enemy.name ?? profile.name,
          team: 'bravo',
          isAI: true,
          aiDifficulty: enemy.aiDifficulty,
          aiArchetype: enemy.aiArchetype,
          weaponId: enemy.weaponId,
          hp: enemy.hp,
          monsterId: enemy.monsterId,
          monsterScale: enemy.scale ?? profile.defaultScale,
          storyDamageScale: actEnemyDmgScale,
          storyCarveScale: actEnemyCarveScale,
        });
      });

      const windExp = readFreshWindProfile();
      const effectiveStageWindScale = resolveStoryStageWindScale(
        stage.stage,
        stage.windScale,
        windExp,
      );
      const attemptId = `qa_s${stage.stage}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      setActiveSnapshot(null);
      setIsMultiplayerBattle(false);
      setActiveStoryStage(stage);
      setActiveStoryWeaponId(weaponId);
      setActiveQuestAttemptId(attemptId);
      setStoryFocusStage(stage.stage);
      setActiveExtendedAimSight(pvePerks.extendedAimSight);
      setActiveMatchOptions({
        seed,
        mapId: stage.mapId,
        mode: 'story',
        enableTurnTimer: false,
        windScale: effectiveStageWindScale,
        includeBossRaidUnit: stage.includeBossRaidUnit,
        units,
      });
      setMatchKey((k) => k + 1);
      platformClient.trackEvent('match_started', 'gameplay', {
        mode: 'story',
        mapId: stage.mapId,
        weaponId,
        storyStage: stage.stage,
      });
      void platformClient.recordQuestAttempt({
        attemptId,
        stage: stage.stage,
        act: stage.act,
        stageTitle: stage.title,
        mapId: stage.mapId,
        weaponId,
        status: 'started',
        windScale: effectiveStageWindScale,
      });
      setScreen('battle');
    },
    [callsign, platformClient, profileStore, readFreshWindProfile, storyStore],
  );

  const startBossRaid = useCallback(() => {
    const cosmetics = profileStore.getLoadout();
    const pvePerks = storyStore.getAggregatePvEPerkEffects();
    const windExp = readFreshWindProfile();
    const seed = (Date.now() & 0x7fffffff) || 54321;
    const playerDisplayName = callsign.trim() || 'Commander';
    setActiveSnapshot(null);
    setIsMultiplayerBattle(false);
    setActiveStoryStage(null);
    setActiveQuestAttemptId(null);
    setActiveExtendedAimSight(pvePerks.extendedAimSight);
    setActiveMatchOptions({
      seed,
      mapId: 'multi_tier_fortress',
      mode: 'boss_raid',
      enableTurnTimer: true,
      windScale: windExp.windScale,
      units: [
        {
          id: 'player_1',
          name: playerDisplayName,
          team: 'alpha',
          isAI: false,
          weaponId: loadout.weaponId,
          cosmetics,
          hp: 1300,
          startingShieldHp: pvePerks.openingShieldHp,
          startingApBonus: pvePerks.bonusMaxAp,
          extraItemUses: pvePerks.extraItemUses,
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
    platformClient.trackEvent('match_started', 'gameplay', {
      mode: 'boss_raid',
      mapId: 'multi_tier_fortress',
      weaponId: loadout.weaponId,
    });
    setScreen('battle');
  }, [callsign, loadout.weaponId, platformClient, profileStore, readFreshWindProfile, storyStore]);

  const handleReturnMenu = useCallback(() => {
    getAudioEngine().bgm.stop();
    if (isMultiplayerBattle) {
      mpClientRef.current?.send({ type: 'LEAVE_ROOM' });
      setMpRoom(null);
    }
    setIsMultiplayerBattle(false);
    setActiveStoryStage(null);
    setScreen('menu');
  }, [isMultiplayerBattle]);

  const handleReturnStoryMap = useCallback(() => {
    getAudioEngine().bgm.stop();
    setIsMultiplayerBattle(false);
    setStoryFocusStage(storyStore.getSnapshot().highestUnlockedStage);
    setScreen('story');
  }, [storyStore]);

  // Expose DEV / E2E-only deterministic scene launcher for automated store asset capture
  useEffect(() => {
    if (!(import.meta.env.DEV || import.meta.env.VITE_ENABLE_E2E_HOOKS === 'true')) return;
    const win = window as unknown as {
      __FORTRESS_APP__?: {
        openScreen: (next: Screen) => void;
        setChristmasTheme: (enabled: boolean) => void;
        launchMatch: (options: MatchInitOptions, extendedSight?: boolean) => void;
        dismissConsent: () => void;
        unlockShowcaseProfile: () => void;
      };
    };
    win.__FORTRESS_APP__ = {
      openScreen: (next) => {
        setScreen(next);
      },
      setChristmasTheme: (enabled) => {
        setChristmasThemeEnabled(enabled);
        try {
          window.localStorage.setItem('fortress_battle_christmas_theme_v1', enabled ? 'on' : 'off');
        } catch {
          // ignore
        }
      },
      launchMatch: (options, extendedSight = true) => {
        setActiveSnapshot(null);
        setIsMultiplayerBattle(false);
        setActiveStoryStage(null);
        setActiveExtendedAimSight(extendedSight);
        setActiveMatchOptions(options);
        setMatchKey((k) => k + 1);
        setScreen('battle');
      },
      dismissConsent: () => {
        void platformClient.saveConsent(
          { analytics: false, crashDiagnostics: false, marketingEmails: false, doNotSellOrShare: true },
          ['cookies'],
        );
      },
      unlockShowcaseProfile: () => {
        handleCallsignChange('Sir Aldric');
        profileStore.settleMatchRewards(
          {
            won: true,
            damageDealt: 4850,
            pitfallKills: 3,
            elementalReactions: 4,
            highAngleHits: 5,
            bossDefeated: true,
          },
          { matchId: 'showcase_seed_1', applyQuestProgress: true },
        );
        try {
          profileStore.ledger.credit({
            currency: 'gold',
            amount: 42000,
            reason: 'quest_reward',
            itemId: 'e2e_showcase_gold',
            idempotencyKey: 'e2e_showcase_gold_v2',
          });
          for (const itemId of [
            'hero_yeoman_archer',
            'skin_frost_knight',
            'hero_siege_engineer',
            'hero_shieldmaiden',
            'hero_court_magician',
            'hero_highland_maiden',
            'hero_valkyrie_captain',
            'wskin_gilded_royal',
            'wskin_glacial_prism',
            'wskin_dragonbone',
            'trail_solar_flare',
            'trail_frost_petals',
            'exp_supernova_gold',
            'pet_war_falcon',
            'pet_arcane_owl',
            'pet_baby_dragon',
            'weapon_cluster_bomb',
            'weapon_tesla_coil',
            'weapon_freeze_ray',
            'weapon_gravity_mortar',
            'weapon_air_strike',
          ]) {
            try {
              profileStore.purchaseItem(itemId);
            } catch {
              // ignore individual items that are pass/gem gated or already owned
            }
          }
          profileStore.equipCosmetic('hero_valkyrie_captain');
          profileStore.equipCosmetic('wskin_gilded_royal');
          profileStore.equipCosmetic('trail_solar_flare');
          profileStore.equipCosmetic('exp_supernova_gold');
          profileStore.equipCosmetic('pet_war_falcon');
        } catch {
          // ignore if already credited
        }
        // Populate authentic mid-campaign veteran progression (14/20 quests conquered, 42/60 stars!)
        try {
          for (let st = 1; st <= 14; st++) {
            storyStore.completeStage(
              st,
              {
                won: true,
                turns: 4,
                damageDealt: 1620,
                shotsFired: 4,
                shotsHit: 4,
                pitfallKills: 1,
                elementalReactions: 2,
                highAngleHits: 2,
                usedItemCount: 0,
                usedModifierCount: 0,
                remainingHpPct: 94,
                bossDefeated: true,
              },
              profileStore,
            );
          }
          setStoryFocusStage(15);
        } catch {
          // ignore story seeding errors
        }
      },
    };
    return () => {
      delete win.__FORTRESS_APP__;
    };
  }, [handleCallsignChange, platformClient, profileStore, storyStore]);

  return (
    <div className="h-full w-full overflow-hidden">
      {screen === 'menu' && (
        <MainMenu
          profileStore={profileStore}
          storyStore={storyStore}
          assets={assets}
          callsign={callsign}
          onCallsignChange={handleCallsignChange}
          selectedWeaponId={loadout.weaponId}
          onQuickSkirmish={(mode) => startLocalSkirmish(mode, true)}
          onOpenStory={() => {
            setStoryFocusStage(storyStore.getSnapshot().highestUnlockedStage);
            setScreen('story');
          }}
          onBossRaid={startBossRaid}
          onOpenLobby={handleOpenLobby}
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
          onOpenAdmin={() => openAdminPortal('overview')}
          onOpenLegal={(policy) => setLegalPolicy(policy)}
          christmasThemeEnabled={christmasThemeEnabled}
          onToggleChristmasTheme={toggleChristmasTheme}
        />
      )}

      {screen === 'story' && (
        <StoryCampaignView
          storyStore={storyStore}
          profileStore={profileStore}
          armoryWeaponId={loadout.weaponId}
          initialStage={storyFocusStage}
          onLaunchStage={(stage, chosenWeaponId) => startStoryStage(stage, chosenWeaponId)}
          onBack={() => setScreen('menu')}
        />
      )}

      {screen === 'loadout' && (
        <LoadoutView
          config={loadout}
          profileStore={profileStore}
          windExperienceProfile={windExperienceProfile}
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
          christmasThemeEnabled={christmasThemeEnabled}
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
          onOpenAdminAnalytics={() => openAdminPortal('overview')}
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
          storyStage={activeStoryStage}
          storyStore={storyStore}
          questAttemptId={activeQuestAttemptId}
          extendedAimSight={activeExtendedAimSight}
          windExperienceProfile={windExperienceProfile}
          onPlayAgain={() => {
            if (activeStoryStage) {
              startStoryStage(activeStoryStage, activeStoryWeaponId ?? undefined);
            } else if (activeMatchOptions.mode === 'boss_raid') {
              startBossRaid();
            } else {
              startLocalSkirmish();
            }
          }}
          onReturnMenu={activeStoryStage ? handleReturnStoryMap : handleReturnMenu}
          onReturnStoryMap={activeStoryStage ? handleReturnStoryMap : undefined}
          onStoryNextStage={(nextNum) => {
            const nextStage = getStoryStage(nextNum);
            if (nextStage) {
              startStoryStage(nextStage);
            } else {
              handleReturnStoryMap();
            }
          }}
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

      {screen === 'admin' && (
        <AdminPortalView
          initialSection={adminSection}
          onBack={() => {
            if (typeof window !== 'undefined') {
              window.history.replaceState({}, document.title, '/');
            }
            setScreen('menu');
          }}
        />
      )}

      <AudioMixerModal open={audioOpen} onClose={() => setAudioOpen(false)} />

      {legalPolicy && (
        <LegalCenterModal
          initialPolicy={legalPolicy}
          syncUrl={legalOpenedFromPath}
          onClose={handleCloseLegal}
          onOpenPrivacySettings={() => {
            handleCloseLegal();
            setAccountTab('privacy');
            setScreen('account');
          }}
        />
      )}

      {tosGatePendingAction === 'lobby' && !legalPolicy && (
        <TermsAcceptanceModal
          reason="online_gate"
          onCancel={() => setTosGatePendingAction(null)}
          onAccept={async () => {
            await platformClient.acceptTermsAndPrivacy('online_gate');
            setTosGatePendingAction(null);
            setScreen('lobby');
          }}
          onOpenLegal={(policy) => setLegalPolicy(policy)}
        />
      )}

      {tosGatePendingAction === null &&
        platformSnap.needsPolicyReconsent &&
        !legalPolicy &&
        screen !== 'battle' &&
        screen !== 'admin' && (
          <TermsAcceptanceModal
            reason="policy_updated"
            onAccept={async () => {
              await platformClient.acceptTermsAndPrivacy('policy_updated');
            }}
            onOpenLegal={(policy) => setLegalPolicy(policy)}
          />
        )}

      {screen === 'menu' &&
        !legalPolicy &&
        !platformSnap.consentRecorded &&
        !platformSnap.isChildSafeMode && (
          <RoyalCmpBanner
            privacyContext={platformSnap.privacyContext}
            gpcDetected={platformSnap.gpcDetected}
            isChildSafeMode={platformSnap.isChildSafeMode}
            onAcceptAll={() => {
              void platformClient
                .saveConsent(
                  { analytics: true, crashDiagnostics: true, doNotSellOrShare: false },
                  ['cookies', 'privacy'],
                )
                .then(() => {
                  platformClient.trackEvent('cmp_decision', 'navigation', {
                    choice: 'accept_all',
                    analytics: true,
                  });
                });
            }}
            onRejectAll={() =>
              void platformClient.saveConsent(
                { analytics: false, crashDiagnostics: false, marketingEmails: false, doNotSellOrShare: true },
                ['cookies'],
              )
            }
            onSaveCustom={(prefs) => {
              void platformClient.saveConsent(prefs, ['cookies']).then(() => {
                platformClient.trackEvent('cmp_decision', 'navigation', {
                  choice: 'custom',
                  analytics: Boolean(prefs.analytics),
                });
              });
            }}
            onOpenLegal={(policy) => setLegalPolicy(policy)}
          />
        )}
    </div>
  );
};

export default App;
