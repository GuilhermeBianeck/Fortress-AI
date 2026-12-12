import React, { useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Crosshair,
  Eye,
  Flame,
  LogOut,
  Smile,
  Sparkles,
  Volume2,
  Wind,
  X,
  Zap,
} from 'lucide-react';
import { MAX_POWER, MIN_POWER, WORLD_HEIGHT, WORLD_WIDTH } from '@shared/constants';
import type {
  ComboModifierId,
  EmoteId,
  EngineState,
  ItemId,
  UnitState,
  WeaponId,
} from '@shared/types';
import { getAllComboModifiers, getAllItems, getAllWeapons, getMapConfig, getWeaponConfig } from '@core/index';
import {
  describeWindTactics,
  getTurnOrderPreview,
  type WindExperienceProfile,
  type WindSeverityLevel,
} from '@gameplay/index';
import { getAssetUrl } from '@render/assetLoader';
import { battleArt } from '@sprites/battleArt';

export interface BattleHUDProps {
  state: EngineState;
  controlledUnit: UnitState | null;
  canControl: boolean;
  chargingPower: number; // 0 when idle, MIN_POWER..MAX_POWER while charging, scrubbing, or dragging
  isCharging: boolean;
  onMoveHoldStart: (dir: -1 | 1) => void;
  onMoveHoldEnd: () => void;
  onAngleHoldStart: (dir: -1 | 1) => void;
  onAngleHoldEnd: () => void;
  onSetAngle?: (angleDeg: number) => void;
  onSelectWeapon: (weaponId: WeaponId) => void;
  onToggleModifier: (modId: ComboModifierId) => void;
  onUseItem: (itemId: ItemId) => void;
  onToggleUltimate: () => void;
  onChargeStart: () => void;
  onChargeRelease: () => void;
  onPowerScrub: (power: number | null) => void;
  onPowerScrubRelease: (power: number | null) => void;
  onSendEmote: (emoteId: EmoteId) => void;
  onMiniMapJump: (worldX: number, worldY: number) => void;
  onCenterCamera: () => void;
  onScoutEnemy?: () => void;
  scoutingTargetName?: string | null;
  windExperienceProfile?: WindExperienceProfile;
  suppressCoachingAlerts?: boolean;
  onOpenAudio: () => void;
  onExitMenu: () => void;
}

const EMOTES: EmoteId[] = [
  'gg',
  'boom',
  'sweat',
  'taunt',
  'crown',
  'freeze',
  'bullseye',
  'tavern',
  'jester',
];

const COMBO_SHORT_LABEL: Record<ComboModifierId, string> = {
  damage_50: '+50%',
  triple_shot: '×3 Shot',
  double_turn: '+Turn',
};

const COMBO_COMPACT_LABEL: Record<ComboModifierId, string> = {
  damage_50: '+50%',
  triple_shot: '×3',
  double_turn: '+Turn',
};

const COMBO_SUMMARY: Record<ComboModifierId, string> = {
  damage_50: 'Boosts next shot damage by +50% (+30 turn delay).',
  triple_shot: 'Fires 3 rapid shells at 56% damage each (+55 turn delay).',
  double_turn: 'Grants an immediate bonus turn at 90% damage (+65 turn delay).',
};

const ITEM_SHORT_LABEL: Record<ItemId, string> = {
  paper_plane: 'Glider',
  shield: 'Shield',
  heal: 'Elixir',
  wind_reversal: 'Gale',
  digging_charge: 'Keg',
  power_boost: 'Pitch',
};

const ITEM_ARMED_BADGE: Partial<Record<ItemId, string>> = {
  paper_plane: 'GLIDER TELEPORT',
  digging_charge: '2× CRATER',
  power_boost: '+50% FLAME',
};

const WIND_SEVERITY_STYLES: Record<
  WindSeverityLevel,
  { text: string; barLit: string; pillBorder: string; pillBg: string }
> = {
  calm: {
    text: 'text-[#95e5ff]',
    barLit: 'bg-[#7cdfff]',
    pillBorder: 'border-[#7cdfff]/50',
    pillBg: 'bg-[#0b2546]/92',
  },
  breeze: {
    text: 'text-[#73f3c6]',
    barLit: 'bg-[#56ebb7]',
    pillBorder: 'border-[#56ebb7]/55',
    pillBg: 'bg-[#092b29]/92',
  },
  moderate: {
    text: 'text-[#ffe180]',
    barLit: 'bg-[#ffd257]',
    pillBorder: 'border-[#ffd257]/65',
    pillBg: 'bg-[#2c2108]/92',
  },
  strong: {
    text: 'text-[#ffa34b]',
    barLit: 'bg-[#ff9233]',
    pillBorder: 'border-[#ff9233]/75',
    pillBg: 'bg-[#361a07]/94',
  },
  gale: {
    text: 'text-[#ff725e]',
    barLit: 'bg-[#ff5a47] animate-pulse',
    pillBorder: 'border-[#ff6a57]/80',
    pillBg: 'bg-[#3d1012]/95',
  },
};

function computeBarPower(el: HTMLElement, clientX: number): number {
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0) return MIN_POWER;
  const pct = ((clientX - rect.left) / rect.width) * 100;
  return Math.max(MIN_POWER, Math.min(MAX_POWER, Math.round(pct * 10) / 10));
}

export const BattleHUD: React.FC<BattleHUDProps> = ({
  state,
  controlledUnit,
  canControl,
  chargingPower,
  isCharging,
  onMoveHoldStart,
  onMoveHoldEnd,
  onAngleHoldStart,
  onAngleHoldEnd,
  onSetAngle,
  onSelectWeapon,
  onToggleModifier,
  onUseItem,
  onToggleUltimate,
  onChargeStart,
  onChargeRelease,
  onPowerScrub,
  onPowerScrubRelease,
  onSendEmote,
  onMiniMapJump,
  onCenterCamera,
  onScoutEnemy,
  scoutingTargetName = null,
  windExperienceProfile,
  suppressCoachingAlerts = false,
  onOpenAudio,
  onExitMenu,
}) => {
  const [emoteOpen, setEmoteOpen] = useState(false);
  const [weaponOpen, setWeaponOpen] = useState(false);
  const [arsenalGuideOpen, setArsenalGuideOpen] = useState(false);
  const [tacticalFeedback, setTacticalFeedback] = useState<{
    text: string;
    tone: 'pow' | 'armed' | 'info';
  } | null>(null);
  const [dismissedAdvisoryTurn, setDismissedAdvisoryTurn] = useState<number>(0);

  // Pointer capture tracking for interactive Power Bar scrub & FIRE hold button
  const powerTrackRef = useRef<HTMLDivElement | null>(null);
  const powerScrubPointerRef = useRef<number | null>(null);
  const powerScrubCancelledRef = useRef(false);
  const firePointerRef = useRef<number | null>(null);
  const feedbackTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  const showTacticalFeedback = (text: string, tone: 'pow' | 'armed' | 'info' = 'info') => {
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    setTacticalFeedback({ text, tone });
    feedbackTimerRef.current = window.setTimeout(() => {
      setTacticalFeedback(null);
      feedbackTimerRef.current = null;
    }, 3400);
  };

  const items = getAllItems();
  const combos = getAllComboModifiers();
  const weapons = getAllWeapons();
  const turnOrder = getTurnOrderPreview(state.units, 5);
  const activeUnit = state.units.find((u) => u.id === state.activeUnitId) ?? null;
  const displayUnit = controlledUnit ?? activeUnit;
  const activeWeapon = displayUnit ? getWeaponConfig(displayUnit.weaponId) : weapons[0]!;

  const windMag = Math.abs(state.wind).toFixed(1);
  const windDir = state.wind > 0.15 ? '→' : state.wind < -0.15 ? '←' : '•';
  const windInfo = describeWindTactics(
    state.wind,
    canControl && displayUnit ? displayUnit.facing : undefined,
  );
  const windStyle = WIND_SEVERITY_STYLES[windInfo.severity];
  const timerSec = Math.ceil(state.turnTimerSec);
  const timerUrgent = timerSec <= 5 && state.phase === 'aiming';

  const powerActive = isCharging || chargingPower >= MIN_POWER;

  const isBeginnerCoaching = Boolean(windExperienceProfile?.showCoachingTips);
  const shouldShowWindAdvisory =
    !suppressCoachingAlerts &&
    canControl &&
    state.phase === 'aiming' &&
    !powerActive &&
    dismissedAdvisoryTurn !== state.turnNumber &&
    windInfo.coachingTip !== null &&
    (isBeginnerCoaching || windInfo.severity === 'strong' || windInfo.severity === 'gale');

  const windAdvisory = shouldShowWindAdvisory ? windInfo.coachingTip : null;

  // Auto-fade the turn-start wind advisory after 5.2s via async timer callback
  useEffect(() => {
    if (!windAdvisory) return;
    const turnToDismiss = state.turnNumber;
    const timer = window.setTimeout(() => {
      setDismissedAdvisoryTurn(turnToDismiss);
    }, 5200);
    return () => window.clearTimeout(timer);
  }, [state.turnNumber, windAdvisory]);
  const livePower = powerActive ? Math.max(0, Math.min(100, chargingPower)) : 0;
  const shownPowerNum = powerActive ? Math.round(livePower) : Math.round(displayUnit?.lastPower ?? 0);

  const ragePct = displayUnit
    ? Math.max(0, Math.min(100, Math.round((displayUnit.rage / Math.max(1, displayUnit.maxRage)) * 100)))
    : 0;
  const powReady = Boolean(displayUnit && displayUnit.rage >= displayUnit.maxRage);
  const powArmed = Boolean(displayUnit && displayUnit.ultimateArmed && powReady);

  const armedLoadoutBadges: Array<{ key: string; label: string; isPow?: boolean }> = [];
  if (displayUnit) {
    if (powArmed) {
      armedLoadoutBadges.push({ key: 'pow', label: 'POW 1.55×', isPow: true });
    }
    for (const modId of displayUnit.activeModifiers) {
      armedLoadoutBadges.push({
        key: `mod_${modId}`,
        label: COMBO_SHORT_LABEL[modId] ?? modId,
      });
    }
    if (displayUnit.teleportArmed) {
      armedLoadoutBadges.push({ key: 'item_glider', label: ITEM_ARMED_BADGE.paper_plane! });
    }
    if (displayUnit.diggingChargeActive) {
      armedLoadoutBadges.push({ key: 'item_keg', label: ITEM_ARMED_BADGE.digging_charge! });
    }
    if (displayUnit.powerBoostActive) {
      armedLoadoutBadges.push({ key: 'item_pitch', label: ITEM_ARMED_BADGE.power_boost! });
    }
  }

  const dockVars = {
    '--battle-hud-art': `url("${battleArt.url('hud')}")`,
    '--battle-fire-art': `url("${battleArt.url('fire')}")`,
  } as CSSProperties;

  const phaseHeadline = state.suddenDeath
    ? 'SUDDEN DEATH!'
    : canControl
      ? 'YOUR TURN'
      : activeUnit?.isBoss
        ? `${activeUnit.name.toUpperCase()}`
        : `${(activeUnit?.name ?? 'RIVAL').toUpperCase()} TURN`;

  const blurBtn = (e: React.SyntheticEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
  };

  return (
    <div className="royal-hud-root" style={dockVars} data-testid="battle-hud">
      {/* =================================================================== */}
      {/* TOP BAR — Royal Turn Crest | Cream War-Scroll | Mini-Map & Brass UI */}
      {/* =================================================================== */}
      <div className="royal-hud-top">
        {/* Top-Left: Royal Navy & Gold Turn Order Crest */}
        <div
          className="royal-navy-panel royal-hud-turn-desktop pointer-events-auto flex items-center gap-2.5 px-3 py-1.5"
          data-testid="hud-turn-timeline"
        >
          <div className="border-r border-[#e2b55a]/35 pr-2.5 text-left">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#f3d691]">
              Turn {state.turnNumber}
            </div>
            <div className="font-royal text-xs font-black text-[#fff4ce]">
              {activeUnit?.name ?? '—'}
            </div>
          </div>
          <div className="flex items-center gap-1">
            {turnOrder.map((u, idx) => (
              <div
                key={`${u.id}-${idx}`}
                className={`flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-extrabold ${
                  idx === 0
                    ? 'border-[#ffe28a] bg-[#d4972a]/35 text-[#fff6ce]'
                    : u.team === 'alpha'
                      ? 'border-[#57b2f5]/45 bg-[#17558a]/60 text-[#d8f1ff]'
                      : 'border-[#f57a67]/45 bg-[#7a2520]/60 text-[#ffe1dc]'
                }`}
              >
                <span className="max-w-[80px] truncate">{u.name}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Top-Center: Sculpted Royal Navy & Forged Gold Turn / Wind / Timer Crest */}
        <div className="royal-war-scroll" data-testid="hud-wind-timer">
          <div className="text-left">
            <div
              className={`font-royal text-xs font-black leading-tight sm:text-sm ${
                state.suddenDeath
                  ? 'text-[#ff7d6b]'
                  : canControl
                    ? 'text-[#ffe68f]'
                    : 'text-[#8ad8ff]'
              }`}
            >
              {phaseHeadline}
            </div>
            <div className={`flex flex-wrap items-center gap-1.5 text-[11px] font-extrabold ${windStyle.text}`}>
              <Wind className="h-3.5 w-3.5 shrink-0" />
              <span>
                WIND {windDir} {windMag}
              </span>
              {/* 5-bar instant visual wind intensity meter */}
              <span
                className="inline-flex items-end gap-[2px] rounded bg-[#051226]/75 px-1 py-0.5"
                data-testid="hud-wind-meter"
                title={`${windInfo.severityLabel} (${windMag} / 10)`}
                aria-label={`Wind strength ${windInfo.meterBars} of 5 (${windInfo.severityLabel})`}
              >
                {([1, 2, 3, 4, 5] as const).map((bar) => (
                  <span
                    key={bar}
                    style={{ height: `${5 + bar * 1.4}px` }}
                    className={`w-[3px] rounded-[1px] transition-colors ${
                      bar <= windInfo.meterBars ? windStyle.barLit : 'bg-[#214169]/65'
                    }`}
                  />
                ))}
              </span>
              {canControl && windInfo.relation !== 'calm' && (
                <span
                  data-testid="hud-wind-relation"
                  className={`rounded border px-1 py-[1px] text-[9px] font-black uppercase tracking-wide ${
                    windInfo.relation === 'headwind'
                      ? 'border-[#ff9c59]/65 bg-[#3b1908]/85 text-[#ffc599]'
                      : 'border-[#5cecb8]/60 bg-[#082d27]/85 text-[#a7ffe0]'
                  }`}
                >
                  {windInfo.relationShortLabel}
                </span>
              )}
              <span className="hidden text-[#e6b348]/60 sm:inline">•</span>
              <span className="hidden text-[10px] font-bold text-[#ffe6a3] sm:inline" data-testid="hud-map-name">
                {getMapConfig(state.mapId).name}
              </span>
            </div>
          </div>

          <div className="h-7 w-px bg-[#e6b348]/45" />

          <div className="text-center">
            <div className="text-[9px] font-extrabold uppercase tracking-wider text-[#b6cfe9]">
              {state.turnTimerEnabled === false ? 'PACE' : 'TIME'}
            </div>
            <div
              className={`font-mono text-lg font-black leading-none sm:text-xl ${
                state.turnTimerEnabled === false
                  ? 'text-[#7ce3ff]'
                  : timerUrgent
                    ? 'animate-pulse text-[#ff6b5e]'
                    : 'text-[#fff7dc]'
              }`}
            >
              {state.turnTimerEnabled === false ? '∞' : `${timerSec}s`}
            </div>
          </div>
        </div>

        {/* Top-Right: Royal Gilded Mini-Map + Center / Audio / Exit Brass Buttons */}
        <div
          className="royal-navy-panel pointer-events-auto flex items-center gap-1.5 p-1.5"
          data-testid="hud-minimap-controls"
        >
          <div
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const nx = (e.clientX - rect.left) / rect.width;
              const ny = (e.clientY - rect.top) / rect.height;
              onMiniMapJump(nx * WORLD_WIDTH, ny * WORLD_HEIGHT);
            }}
            title="Click mini-map to scout battlefield"
            className="royal-hud-minimap-box relative h-11 w-24 cursor-crosshair overflow-hidden rounded border-2 border-[#d4a548] bg-[#7ebce4]"
          >
            {state.suddenDeathWaterY < WORLD_HEIGHT && (
              <div
                className="absolute inset-x-0 bottom-0 bg-[#0b689d]/60"
                style={{
                  top: `${(state.suddenDeathWaterY / WORLD_HEIGHT) * 100}%`,
                }}
              />
            )}
            {state.units
              .filter((u) => u.alive)
              .map((u) => (
                <div
                  key={u.id}
                  className={`absolute -ml-1 -mt-1 rounded-full ring-1 ring-white ${
                    u.isBoss
                      ? 'h-2.5 w-2.5 bg-[#f59e0b]'
                      : u.team === 'alpha'
                        ? 'h-2 w-2 bg-[#1d4ed8]'
                        : 'h-2 w-2 bg-[#dc2626]'
                  }`}
                  style={{
                    left: `${(u.x / WORLD_WIDTH) * 100}%`,
                    top: `${(u.y / WORLD_HEIGHT) * 100}%`,
                  }}
                />
              ))}
          </div>

          {onScoutEnemy && (
            <button
              type="button"
              onClick={(e) => {
                blurBtn(e);
                onScoutEnemy();
              }}
              data-testid="hud-scout-enemy-btn"
              aria-label={scoutingTargetName ? 'Return to Your King' : 'Scout Enemy'}
              title={
                scoutingTargetName
                  ? 'Next Enemy / Return to Your King (Tab or E)'
                  : 'Scout Enemy before firing (Tab or E)'
              }
              className={`royal-btn-brass !min-h-[36px] !min-w-[36px] !p-0 sm:!min-h-[42px] sm:!min-w-[42px] ${
                scoutingTargetName
                  ? '!border-[#ffe28a] !bg-gradient-to-b !from-[#b91c1c] !to-[#7f1d1d] !text-[#fff7d6] shadow-[0_0_12px_rgba(248,113,113,0.7)]'
                  : ''
              }`}
            >
              <Eye className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={(e) => {
              blurBtn(e);
              onCenterCamera();
            }}
            data-testid="hud-center-camera-btn"
            aria-label="Center Camera on Active King"
            title="Center Camera on Your King (C)"
            className="royal-btn-brass !min-h-[36px] !min-w-[36px] !p-0 sm:!min-h-[42px] sm:!min-w-[42px]"
          >
            <Crosshair className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              blurBtn(e);
              onOpenAudio();
            }}
            aria-label="Audio Mixer"
            title="Audio Mixer"
            className="royal-btn-brass !min-h-[36px] !min-w-[36px] !p-0 sm:!min-h-[42px] sm:!min-w-[42px]"
          >
            <Volume2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              blurBtn(e);
              onExitMenu();
            }}
            data-testid="hud-exit-btn"
            aria-label="Return to Main Menu"
            title="Return to Main Menu"
            className="royal-btn-brass !min-h-[36px] !min-w-[36px] !p-0 sm:!min-h-[42px] sm:!min-w-[42px]"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Non-blocking Turn-Start Wind Gust & Beginner Wind Coaching Pill (hides immediately when aiming/charging!) */}
      {windAdvisory &&
        !scoutingTargetName &&
        canControl &&
        state.phase === 'aiming' &&
        !powerActive &&
        !suppressCoachingAlerts && (
          <div className="pointer-events-none fixed inset-x-0 top-[62px] z-20 flex justify-center px-3 sm:top-[72px]">
            <button
              type="button"
              data-testid="hud-wind-advisory"
              onClick={() => setDismissedAdvisoryTurn(state.turnNumber)}
              className={`pointer-events-auto flex max-w-md items-center gap-2 rounded-xl border px-3 py-1.5 text-left text-[11px] font-bold text-[#f2f8ff] shadow-[0_6px_18px_rgba(0,0,0,0.5)] backdrop-blur-sm transition ${windStyle.pillBorder} ${windStyle.pillBg}`}
            >
              <Wind className={`h-3.5 w-3.5 shrink-0 ${windStyle.text}`} />
              <span className="leading-snug">{windAdvisory}</span>
            </button>
          </div>
        )}

      {/* Floating Scouting Banner cleanly anchored below top bar in open sky */}
      {scoutingTargetName && (
        <div className="pointer-events-none fixed inset-x-0 top-[62px] z-30 flex justify-center px-3 sm:top-[74px]">
          <button
            type="button"
            data-testid="hud-scouting-pill"
            onClick={(e) => {
              blurBtn(e);
              onCenterCamera();
            }}
            className="pointer-events-auto flex items-center gap-1.5 rounded-full border-2 border-[#f5cb69] bg-[#5c1118]/94 px-3.5 py-1 text-[11px] font-extrabold text-[#fff4cc] shadow-[0_6px_18px_rgba(0,0,0,0.52)] backdrop-blur-sm transition hover:brightness-110 active:scale-95"
          >
            <Eye className="h-3.5 w-3.5 shrink-0 text-[#ffd866]" />
            <span>Target: {scoutingTargetName}</span>
            <span className="text-[#fca5a5]">•</span>
            <span className="text-[#fde68a]">Tap to return</span>
          </button>
        </div>
      )}

      {/* =================================================================== */}
      {/* BOTTOM ROYAL ARTILLERY CONSOLE — Sculpted Navy, Brass & Ruby FIRE   */}
      {/* =================================================================== */}
      {displayUnit && (
        <div className="royal-battle-dock" data-testid="hud-control-dock">
          {/* Touch-Friendly Tactical Feedback Pill (POW charging info / Armed confirmation) */}
          {tacticalFeedback && !powerActive && !arsenalGuideOpen && !weaponOpen && !emoteOpen && (
            <div className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-2 w-[min(460px,calc(100vw-20px))] -translate-x-1/2">
              <button
                type="button"
                data-testid="hud-tactical-feedback"
                onClick={() => setTacticalFeedback(null)}
                className={`pointer-events-auto flex w-full items-center justify-center gap-2 rounded-xl border-2 px-3 py-1.5 text-center text-[11px] font-extrabold shadow-[0_8px_22px_rgba(0,0,0,0.62)] backdrop-blur-sm ${
                  tacticalFeedback.tone === 'pow'
                    ? 'border-[#ffd966] bg-[#3b1506]/95 text-[#fff4c2]'
                    : tacticalFeedback.tone === 'armed'
                      ? 'border-[#7ee3ff] bg-[#0b2548]/95 text-[#eaf7ff]'
                      : 'border-[#e2b55a] bg-[#0c1e3a]/95 text-[#fff3ce]'
                }`}
              >
                <Flame className="h-3.5 w-3.5 shrink-0 text-[#ffb84d]" />
                <span className="leading-snug">{tacticalFeedback.text}</span>
              </button>
            </div>
          )}

          {/* Floating Emote Wheel Popover */}
          {emoteOpen && (
            <div className="royal-navy-panel !absolute bottom-full right-0 z-30 mb-2 flex max-w-[calc(100vw-16px)] flex-wrap items-center justify-end gap-1.5 p-1.5">
              {EMOTES.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={(e) => {
                    blurBtn(e);
                    onSendEmote(em);
                    setEmoteOpen(false);
                  }}
                  data-testid={`emote-btn-${em}`}
                  className="rounded border border-[#d8ab50]/65 bg-[#0a213d] p-1 transition hover:brightness-125"
                >
                  <img src={getAssetUrl(`emote_${em}`) ?? ''} alt={em} className="h-8 w-8" />
                </button>
              ))}
            </div>
          )}

          {/* Floating Tactical Arsenal & POW Guide Popover (100% Mobile + Desktop Ability Reference & Quick-Cast!) */}
          {arsenalGuideOpen && (
            <div
              data-testid="hud-arsenal-popover"
              className="royal-arsenal-popover"
            >
              <div className="flex items-center justify-between border-b border-[#e8b84e]/35 bg-[#091830] px-3 py-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-[#ffd86b]" />
                  <div>
                    <div className="font-royal text-xs font-black tracking-wide text-[#fff4cc]">
                      ROYAL TACTICAL ARSENAL &amp; POW
                    </div>
                    <div className="text-[10px] font-bold text-[#9ec5eb]">
                      All 10 abilities available on Mobile &amp; Desktop • AP: {Math.round(displayUnit.ap)}/{displayUnit.maxAp}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    blurBtn(e);
                    setArsenalGuideOpen(false);
                  }}
                  aria-label="Close Tactical Arsenal Guide"
                  className="rounded-lg border border-[#e0ae46]/55 bg-[#13294d] p-1 text-[#ffe79e] hover:brightness-125"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-2.5 overflow-y-auto p-2.5 text-left">
                {/* Section 1: POW Ultimate */}
                <div className="rounded-xl border border-[#f59e0b]/55 bg-gradient-to-r from-[#2c1407] via-[#1c1326] to-[#0d1e3a] p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 font-royal text-xs font-black text-[#ffe48f]">
                        <Flame className="h-3.5 w-3.5 shrink-0 text-[#ff9436]" />
                        <span>POW ULTIMATE • 0 AP</span>
                        <span className="rounded bg-[#061224]/80 px-1.5 py-0.5 font-mono text-[10px] text-[#ffd466]">
                          {ragePct}% / 100%
                        </span>
                      </div>
                      <p className="mt-0.5 text-[10.5px] leading-snug text-[#e2ecf9]">
                        Fills as you land hits (+24%) or absorb enemy fire. At 100%, tap{' '}
                        <strong className="text-[#ffe48f]">POW</strong> next to{' '}
                        <strong className="text-[#ff9c8f]">HOLD FIRE</strong> (or press{' '}
                        <strong className="text-[#ffe48f]">P</strong>) to unleash{' '}
                        <strong className="text-[#ffd666]">1.55× Damage + 1.45× Mega Crater</strong>!
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={!canControl || !powReady}
                      onClick={(e) => {
                        blurBtn(e);
                        onToggleUltimate();
                        setArsenalGuideOpen(false);
                      }}
                      className={`shrink-0 rounded-lg border px-2.5 py-1.5 font-royal text-[10px] font-black ${
                        powArmed
                          ? 'border-[#fff7b8] bg-[#eab308] text-[#241102]'
                          : powReady
                            ? 'border-[#ffd86b] bg-[#d9480f] text-[#fff8dc]'
                            : 'border-[#64748b]/45 bg-[#0f1f38] text-[#94a3b8] opacity-65'
                      }`}
                    >
                      {powArmed ? 'ARMED ✓' : powReady ? 'ARM POW' : `${ragePct}%`}
                    </button>
                  </div>
                </div>

                {/* Section 2: 3 AP Combo Modifiers */}
                <div>
                  <div className="mb-1 text-[10px] font-black uppercase tracking-wider text-[#f3d691]">
                    AP Combo Modifiers (Stack with Weapons)
                  </div>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                    {combos.map((c) => {
                      const active = displayUnit.activeModifiers.includes(c.id);
                      const canAfford = active || displayUnit.ap >= c.apCost;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          disabled={!canControl || !canAfford}
                          onClick={(e) => {
                            blurBtn(e);
                            onToggleModifier(c.id);
                          }}
                          className={`flex flex-col justify-between rounded-lg border p-2 text-left transition ${
                            active
                              ? 'border-[#7ee3ff] bg-[#1455b8]/75 text-white'
                              : 'border-[#e0ae46]/45 bg-[#0c1e3a] text-[#eef5ff] hover:border-[#ffe28a] disabled:opacity-45'
                          }`}
                        >
                          <div className="flex w-full items-center justify-between gap-1">
                            <span className="text-[11px] font-black text-[#fff2c6]">{c.name}</span>
                            <span className="rounded bg-[#061224] px-1.5 py-0.5 text-[9.5px] font-extrabold text-[#7bf7b7]">
                              {c.apCost} AP
                            </span>
                          </div>
                          <span className="mt-1 text-[10px] leading-tight text-[#bfd4ec]">
                            {COMBO_SUMMARY[c.id]}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Section 3: 6 Satchel Supplies */}
                <div>
                  <div className="mb-1 text-[10px] font-black uppercase tracking-wider text-[#f3d691]">
                    Royal Satchel Supplies (Tap Icon on HUD Anytime)
                  </div>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {items.map((item) => {
                      const uses = displayUnit.itemUses[item.id] ?? 0;
                      const armed =
                        (item.id === 'paper_plane' && displayUnit.teleportArmed) ||
                        (item.id === 'digging_charge' && displayUnit.diggingChargeActive) ||
                        (item.id === 'power_boost' && displayUnit.powerBoostActive);
                      const iconUrl = getAssetUrl(item.icon);
                      const canUse = canControl && uses > 0 && displayUnit.ap >= item.apCost;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          disabled={!canUse}
                          onClick={(e) => {
                            blurBtn(e);
                            onUseItem(item.id);
                            setArsenalGuideOpen(false);
                          }}
                          className={`flex items-start gap-2 rounded-lg border p-2 text-left transition ${
                            armed
                              ? 'border-[#7ff7ba] bg-[#0b5c34]/80 text-white'
                              : 'border-[#e0ae46]/45 bg-[#0c1e3a] text-[#eef5ff] hover:border-[#ffe28a] disabled:opacity-45'
                          }`}
                        >
                          {iconUrl && (
                            <img src={iconUrl} alt={item.name} className="mt-0.5 h-6 w-6 shrink-0" />
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="truncate text-[11px] font-black text-[#fff2c6]">
                                {item.name}
                              </span>
                              <span className="shrink-0 rounded bg-[#061224] px-1.5 py-0.5 text-[9.5px] font-extrabold text-[#ffe38e]">
                                {item.apCost} AP • ×{uses}
                              </span>
                            </div>
                            <p className="mt-0.5 text-[10px] leading-tight text-[#bfd4ec]">
                              {item.description}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Floating Royal Weapon Armory Popover */}
          {weaponOpen && (
            <div className="royal-parchment !absolute bottom-full left-0 z-30 mb-2 grid max-h-[52vh] w-[min(480px,calc(100vw-16px))] grid-cols-3 gap-1.5 overflow-y-auto p-2.5 sm:grid-cols-4">
              {weapons.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={(e) => {
                    blurBtn(e);
                    onSelectWeapon(w.id);
                    setWeaponOpen(false);
                  }}
                  className={`flex flex-col items-center rounded-lg border-2 p-1.5 text-[10px] font-extrabold transition ${
                    w.id === displayUnit.weaponId
                      ? 'border-[#7ce3ff] bg-gradient-to-b from-[#2387f0] to-[#0f4ba8] text-white shadow-[0_0_12px_rgba(40,152,255,0.6)]'
                      : 'border-[#e0ae46]/55 bg-[#0a1b36] text-[#eef5ff] hover:border-[#ffe28a] hover:bg-[#13294d]'
                  }`}
                >
                  <img
                    src={getAssetUrl(`weapon_${w.id}`) ?? ''}
                    alt={w.name}
                    className="h-6 object-contain"
                  />
                  <span className="mt-0.5 max-w-full truncate">{w.name}</span>
                </button>
              ))}
            </div>
          )}

          {/* ROW 1: Zero-Overflow Tactical Deck (AP | 3 Combos | All 6 Satchel Items | Arsenal ? & Emotes) */}
          <div className="royal-hud-tactical-strip">
            {/* Gilded AP Meter */}
            <div className="royal-hud-ap-group">
              <span className="royal-hud-ap-label">AP</span>
              <div className="royal-hud-ap-track">
                <div
                  className="royal-hud-ap-fill"
                  style={{ width: `${(displayUnit.ap / displayUnit.maxAp) * 100}%` }}
                />
              </div>
              <span className="royal-hud-ap-val">{Math.round(displayUnit.ap)}</span>
            </div>

            <div className="royal-hud-divider royal-hud-divider-desktop" />

            {/* 3 Concise AP Combo Modifiers (100% visible on Mobile & Desktop) */}
            <div className="royal-hud-combos-group">
              {combos.map((c) => {
                const active = displayUnit.activeModifiers.includes(c.id);
                const lacksAp = !active && displayUnit.ap < c.apCost;
                return (
                  <button
                    key={c.id}
                    type="button"
                    disabled={!canControl}
                    aria-pressed={active}
                    onClick={(e) => {
                      blurBtn(e);
                      if (lacksAp) {
                        showTacticalFeedback(
                          `${c.name} requires ${c.apCost} AP (${Math.round(displayUnit.ap)} AP remaining this turn).`,
                          'info',
                        );
                        return;
                      }
                      onToggleModifier(c.id);
                      if (!active) {
                        showTacticalFeedback(`${c.name} armed! ${COMBO_SUMMARY[c.id]}`, 'armed');
                      }
                    }}
                    data-testid={`combo-btn-${c.id}`}
                    title={`${c.name}: ${c.apCost} AP, +${c.turnDelay} Turn Delay`}
                    className={`royal-tactical-chip ${active ? 'is-active' : ''} ${lacksAp ? 'is-low-ap' : ''}`}
                  >
                    <span className="royal-combo-label-full">{COMBO_SHORT_LABEL[c.id] ?? c.name}</span>
                    <span className="royal-combo-label-compact">{COMBO_COMPACT_LABEL[c.id] ?? c.name}</span>
                    <span className="royal-tactical-cost">{c.apCost}</span>
                  </button>
                );
              })}
            </div>

            <div className="royal-hud-divider royal-hud-divider-desktop" />

            {/* All 6 Royal Satchel Items — 100% visible 6-column grid on Mobile Portrait, inline row on Desktop/Landscape */}
            <div className="royal-hud-items-group">
              {items.map((item) => {
                const uses = displayUnit.itemUses[item.id] ?? 0;
                const armed =
                  (item.id === 'paper_plane' && displayUnit.teleportArmed) ||
                  (item.id === 'digging_charge' && displayUnit.diggingChargeActive) ||
                  (item.id === 'power_boost' && displayUnit.powerBoostActive);
                const iconUrl = getAssetUrl(item.icon);
                const lacksAp = uses > 0 && displayUnit.ap < item.apCost;
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={!canControl || uses <= 0}
                    onClick={(e) => {
                      blurBtn(e);
                      if (lacksAp) {
                        showTacticalFeedback(
                          `${item.name} costs ${item.apCost} AP (${Math.round(displayUnit.ap)} AP remaining).`,
                          'info',
                        );
                        return;
                      }
                      onUseItem(item.id);
                      showTacticalFeedback(`${item.name}: ${item.description}`, 'armed');
                    }}
                    data-testid={`item-btn-${item.id}`}
                    title={`${item.name} (${item.apCost} AP, +${item.turnDelay} delay): ${item.description}`}
                    className={`royal-item-slot ${armed ? 'is-armed' : ''} ${lacksAp ? 'is-low-ap' : ''}`}
                  >
                    <span className="royal-item-ap">{item.apCost}</span>
                    {iconUrl && <img src={iconUrl} alt={item.name} className="royal-item-icon" />}
                    <span className="royal-item-label">{ITEM_SHORT_LABEL[item.id]}</span>
                    <span className="royal-item-count">{uses}</span>
                  </button>
                );
              })}
            </div>

            <div className="royal-hud-divider royal-hud-divider-desktop" />

            {/* Tactical Arsenal Guide (?) & Quick Emotes */}
            <div className="royal-hud-utility-group">
              <button
                type="button"
                onClick={(e) => {
                  blurBtn(e);
                  setWeaponOpen(false);
                  setEmoteOpen(false);
                  setArsenalGuideOpen((o) => !o);
                }}
                data-testid="ability-guide-toggle"
                aria-label="Tactical Arsenal & POW Guide"
                title="Tactical Arsenal & POW Guide — View all abilities & AP costs"
                className={`royal-utility-slot ${arsenalGuideOpen ? 'is-active' : ''}`}
              >
                <span className="font-royal text-xs font-black leading-none">?</span>
              </button>

              <button
                type="button"
                onClick={(e) => {
                  blurBtn(e);
                  setWeaponOpen(false);
                  setArsenalGuideOpen(false);
                  setEmoteOpen((o) => !o);
                }}
                data-testid="emote-wheel-toggle"
                className={`royal-utility-slot ${emoteOpen ? 'is-active' : ''}`}
                title="Quick Emotes"
              >
                <Smile className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* ROW 2: Weapon Crest | Walk & Angle Cluster | Dynamic Royal Power Meter | Heroic POW + Ruby FIRE */}
          <div className="royal-hud-main-row">
            {/* Active Weapon Emblem */}
            <button
              type="button"
              disabled={!canControl}
              onClick={(e) => {
                blurBtn(e);
                setArsenalGuideOpen(false);
                setEmoteOpen(false);
                setWeaponOpen((o) => !o);
              }}
              data-testid="hud-weapon-btn"
              className="royal-weapon-tile"
            >
              <img
                src={getAssetUrl(`weapon_${activeWeapon.id}`) ?? ''}
                alt={activeWeapon.name}
                className="h-7 w-10 shrink-0 object-contain drop-shadow-[0_2px_3px_rgba(0,0,0,0.6)]"
              />
              <div className="min-w-0 text-left">
                <div className="truncate font-royal text-[11px] font-black leading-tight text-[#fff4d1]">
                  {activeWeapon.name}
                </div>
                <div className="text-[10px] font-bold text-[#dfbe75]">
                  {activeWeapon.minAngleDeg}°–{activeWeapon.maxAngleDeg}°
                </div>
              </div>
            </button>

            {/* Smooth Hold-to-Walk & Angle Elevation Cluster */}
            <div className="royal-aim-cluster">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={!canControl}
                  onPointerDown={(e) => {
                    if (!canControl) return;
                    e.preventDefault();
                    e.currentTarget.setPointerCapture?.(e.pointerId);
                    onMoveHoldStart(-1);
                  }}
                  onPointerUp={() => onMoveHoldEnd()}
                  onPointerCancel={() => onMoveHoldEnd()}
                  onClick={blurBtn}
                  data-testid="hud-move-left"
                  className="royal-ctrl-key"
                  title="Hold or Tap to Walk Left (A)"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  disabled={!canControl}
                  onPointerDown={(e) => {
                    if (!canControl) return;
                    e.preventDefault();
                    e.currentTarget.setPointerCapture?.(e.pointerId);
                    onMoveHoldStart(1);
                  }}
                  onPointerUp={() => onMoveHoldEnd()}
                  onPointerCancel={() => onMoveHoldEnd()}
                  onClick={blurBtn}
                  data-testid="hud-move-right"
                  className="royal-ctrl-key"
                  title="Hold or Tap to Walk Right (D)"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              <div className="royal-hud-divider" />

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={!canControl}
                  onPointerDown={(e) => {
                    if (!canControl) return;
                    e.preventDefault();
                    e.currentTarget.setPointerCapture?.(e.pointerId);
                    onAngleHoldStart(-1);
                  }}
                  onPointerUp={() => onAngleHoldEnd()}
                  onPointerCancel={() => onAngleHoldEnd()}
                  onClick={blurBtn}
                  data-testid="hud-angle-down"
                  className="royal-ctrl-key"
                  title="Hold or Tap to Lower Angle (S)"
                >
                  <ChevronDown className="h-4 w-4" />
                </button>
                <output className="royal-angle-readout" data-testid="hud-angle-value">
                  {Math.round(displayUnit.aimAngleDeg)}°
                </output>
                <button
                  type="button"
                  disabled={!canControl}
                  onPointerDown={(e) => {
                    if (!canControl) return;
                    e.preventDefault();
                    e.currentTarget.setPointerCapture?.(e.pointerId);
                    onAngleHoldStart(1);
                  }}
                  onPointerUp={() => onAngleHoldEnd()}
                  onPointerCancel={() => onAngleHoldEnd()}
                  onClick={blurBtn}
                  data-testid="hud-angle-up"
                  className="royal-ctrl-key"
                  title="Hold or Tap to Raise Angle (W)"
                >
                  <ChevronUp className="h-4 w-4" />
                </button>

                {onSetAngle && (
                  <input
                    type="range"
                    aria-label="Cannon elevation angle"
                    disabled={!canControl}
                    min={activeWeapon.minAngleDeg}
                    max={activeWeapon.maxAngleDeg}
                    step={1}
                    value={Math.round(displayUnit.aimAngleDeg)}
                    onChange={(e) => onSetAngle(Number(e.target.value))}
                    className="royal-angle-slider hidden lg:block"
                  />
                )}
              </div>
            </div>

            {/* HERO DYNAMIC 60 FPS ROYAL POWER METER (Hold FIRE / Space OR Drag Bar!) */}
            <div className="royal-hud-power-wrap min-w-0 flex-1">
              <div className="royal-power-header">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className="font-royal text-[11px] font-black tracking-wider text-[#ffe7a6]">
                    POWER
                  </span>
                  <output
                    className={`royal-power-badge ${powerActive ? 'is-charging' : ''}`}
                    data-testid="hud-power-value"
                  >
                    {powerActive ? `${shownPowerNum}%` : displayUnit.lastPower !== null ? `${shownPowerNum}%` : 'READY'}
                  </output>

                  {armedLoadoutBadges.length > 0 && (
                    <div
                      className="flex min-w-0 items-center gap-1 overflow-hidden"
                      data-testid="hud-armed-badges"
                    >
                      {armedLoadoutBadges.map((b) => (
                        <span
                          key={b.key}
                          className={`truncate rounded border px-1.5 py-[1px] text-[9px] font-black uppercase tracking-wide ${
                            b.isPow
                              ? 'border-[#fff29e] bg-[#d97706] text-[#fffbeb] shadow-[0_0_8px_rgba(251,191,36,0.65)]'
                              : 'border-[#7ee3ff]/70 bg-[#12489c]/85 text-[#e6f6ff]'
                          }`}
                        >
                          {b.label}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {armedLoadoutBadges.length === 0 && (
                  <span className="hidden truncate text-[10px] font-semibold text-[#cde3f5] xl:inline">
                    {powerActive
                      ? 'Release to Fire • Drag off to Cancel'
                      : 'Hold FIRE / SPACE • Drag Bar • or Drag King'}
                  </span>
                )}

                {displayUnit.lastPower !== null && (
                  <span className="royal-power-prev" data-testid="hud-memory-marker-label">
                    Prev {Math.round(displayUnit.lastPower)}%
                  </span>
                )}
              </div>

              <div
                ref={powerTrackRef}
                onPointerDown={(e) => {
                  if (!canControl) return;
                  e.preventDefault();
                  powerScrubPointerRef.current = e.pointerId;
                  powerScrubCancelledRef.current = false;
                  e.currentTarget.setPointerCapture?.(e.pointerId);
                  const pow = computeBarPower(e.currentTarget, e.clientX);
                  onPowerScrub(pow);
                }}
                onPointerMove={(e) => {
                  if (powerScrubPointerRef.current !== e.pointerId) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  const offVertical = Math.abs(e.clientY - (rect.top + rect.height * 0.5)) > 64;
                  powerScrubCancelledRef.current = offVertical;
                  if (offVertical) {
                    onPowerScrub(null);
                  } else {
                    onPowerScrub(computeBarPower(e.currentTarget, e.clientX));
                  }
                }}
                onPointerUp={(e) => {
                  if (powerScrubPointerRef.current !== e.pointerId) return;
                  powerScrubPointerRef.current = null;
                  if (powerScrubCancelledRef.current) {
                    powerScrubCancelledRef.current = false;
                    onPowerScrubRelease(null);
                  } else {
                    const pow = computeBarPower(e.currentTarget, e.clientX);
                    onPowerScrubRelease(pow);
                  }
                }}
                onPointerCancel={(e) => {
                  if (powerScrubPointerRef.current !== e.pointerId) return;
                  powerScrubPointerRef.current = null;
                  powerScrubCancelledRef.current = false;
                  onPowerScrubRelease(null);
                }}
                title="Hold FIRE or SPACE to sweep power — or press & drag along this bar"
                className={`royal-hud-power-track ${powerActive ? 'is-charging' : ''} ${
                  !canControl ? 'is-disabled' : ''
                }`}
                data-testid="hud-power-bar"
              >
                {/* Subtle Ghost Bar at Previous Shot Power when idle */}
                {!powerActive && displayUnit.lastPower !== null && (
                  <div
                    className="royal-power-ghost"
                    style={{ width: `${Math.max(0, Math.min(100, displayUnit.lastPower))}%` }}
                  />
                )}

                {/* Dynamic 60 FPS Molten Gold -> Crimson Fill (ZERO CSS transition lag!) */}
                <div
                  className="royal-power-fill"
                  data-testid="hud-power-fill"
                  style={{ width: `${powerActive ? livePower : 0}%` }}
                />

                {/* Engraved Brass Ruler Ticks */}
                {[10, 20, 30, 40, 50, 60, 70, 80, 90].map((t) => (
                  <div
                    key={t}
                    className={`royal-power-tick ${t % 25 === 0 || t === 50 ? 'is-major' : ''}`}
                    style={{ left: `${t}%` }}
                  />
                ))}

                {/* Golden Previous-Shot Memory Pin */}
                {displayUnit.lastPower !== null && (
                  <div
                    className="royal-power-memory-pin"
                    style={{ left: `${displayUnit.lastPower}%` }}
                    data-testid="hud-power-memory-pin"
                  />
                )}

                {/* Glowing Live Indicator Needle riding exact leading edge of power */}
                {powerActive && (
                  <div
                    className="royal-power-needle"
                    style={{ left: `${livePower}%` }}
                    data-testid="hud-power-needle"
                  />
                )}
              </div>
            </div>

            {/* PRIMARY COMBAT TRIGGER CLUSTER: Always-Visible Heroic POW Medallion + Jeweled Ruby FIRE */}
            <div className="royal-hud-fire-cluster">
              <button
                type="button"
                disabled={!canControl}
                aria-pressed={powArmed}
                data-pow-state={powArmed ? 'armed' : powReady ? 'ready' : 'charging'}
                onClick={(e) => {
                  blurBtn(e);
                  if (!powReady) {
                    showTacticalFeedback(
                      `POW Ultimate (${ragePct}% / 100%): Deal or take damage to fill Rage — costs 0 AP for 1.55× Damage & Mega Crater!`,
                      'pow',
                    );
                    return;
                  }
                  const willArm = !displayUnit.ultimateArmed;
                  onToggleUltimate();
                  if (willArm) {
                    showTacticalFeedback(
                      'POW ULTIMATE ARMED! Next shot unleashes 1.55× Damage & 1.45× Mega Crater (0 AP)!',
                      'pow',
                    );
                  }
                }}
                data-testid="pow-ultimate-btn"
                title={
                  powArmed
                    ? 'POW Ultimate ARMED (1.55× Damage, 1.45× Crater) — Tap or press P to disarm'
                    : powReady
                      ? 'POW Ultimate READY (0 AP)! Tap or press P to supercharge your next shot!'
                      : `POW Ultimate charging (${ragePct}% / 100%) — Deal or take damage to fill`
                }
                className={`royal-pow-crest ${
                  powArmed ? 'is-armed' : powReady ? 'is-ready' : ragePct > 0 ? 'is-filling' : ''
                }`}
              >
                <span className="royal-pow-liquid" style={{ width: `${ragePct}%` }} />
                <span className="royal-pow-content">
                  <span className="royal-pow-kicker">
                    {powArmed ? '1.55× ARMED' : powReady ? '0 AP • TAP!' : 'ULTIMATE'}
                  </span>
                  <span className="royal-pow-title">
                    <Flame className="h-3.5 w-3.5 shrink-0" />
                    <span>{powArmed ? 'POW ON' : powReady ? 'POW!' : `POW ${ragePct}%`}</span>
                  </span>
                </span>
                <span className="royal-pow-rail">
                  <span className="royal-pow-rail-fill" style={{ width: `${ragePct}%` }} />
                </span>
              </button>

              {/* Iconic Jeweled Crimson Ruby FIRE Emblem (with full Pointer Capture!) */}
              <button
                type="button"
                disabled={!canControl}
                onPointerDown={(e) => {
                  if (!canControl) return;
                  e.preventDefault();
                  firePointerRef.current = e.pointerId;
                  e.currentTarget.setPointerCapture?.(e.pointerId);
                  onChargeStart();
                }}
                onPointerUp={(e) => {
                  if (firePointerRef.current !== e.pointerId) return;
                  firePointerRef.current = null;
                  e.preventDefault();
                  onChargeRelease();
                }}
                onPointerCancel={(e) => {
                  if (firePointerRef.current !== e.pointerId) return;
                  firePointerRef.current = null;
                  onChargeRelease();
                }}
                onClick={blurBtn}
                data-testid="hud-fire-btn"
                className={`royal-fire-btn ${isCharging ? 'is-charging' : ''} ${
                  powArmed ? 'is-pow-armed' : ''
                }`}
              >
                {powArmed ? (
                  <Flame className="h-4 w-4 shrink-0 fill-current text-[#fff29e]" />
                ) : (
                  <Zap className="h-4 w-4 shrink-0 fill-current text-[#ffdf87]" />
                )}
                <span>
                  {isCharging
                    ? `RELEASE ${Math.round(livePower)}`
                    : !canControl
                      ? 'WAIT...'
                      : powArmed
                        ? 'FIRE POW!'
                        : 'HOLD FIRE'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
