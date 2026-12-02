import React, { useState, type CSSProperties } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Flame,
  LogOut,
  Smile,
  Volume2,
  Wind,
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
import { getAllComboModifiers, getAllItems, getAllWeapons, getWeaponConfig } from '@core/index';
import { getTurnOrderPreview } from '@gameplay/index';
import { getAssetUrl } from '@render/assetLoader';
import { battleArt } from '@sprites/battleArt';

export interface BattleHUDProps {
  state: EngineState;
  controlledUnit: UnitState | null;
  canControl: boolean;
  chargingPower: number; // 0 when idle, MIN_POWER..MAX_POWER while charging or dragging
  isCharging: boolean;
  onMove: (dir: -1 | 1) => void;
  onAdjustAngle: (deltaDeg: number) => void;
  onSetAngle?: (angleDeg: number) => void;
  onSelectWeapon: (weaponId: WeaponId) => void;
  onToggleModifier: (modId: ComboModifierId) => void;
  onUseItem: (itemId: ItemId) => void;
  onToggleUltimate: () => void;
  onChargeStart: () => void;
  onChargeRelease: () => void;
  onQuickPowerFire: (power: number) => void;
  onSendEmote: (emoteId: EmoteId) => void;
  onMiniMapJump: (worldX: number, worldY: number) => void;
  onOpenAudio: () => void;
  onExitMenu: () => void;
}

const EMOTES: EmoteId[] = ['gg', 'boom', 'sweat', 'taunt', 'crown', 'freeze'];

export const BattleHUD: React.FC<BattleHUDProps> = ({
  state,
  controlledUnit,
  canControl,
  chargingPower,
  isCharging,
  onMove,
  onAdjustAngle,
  onSetAngle,
  onSelectWeapon,
  onToggleModifier,
  onUseItem,
  onToggleUltimate,
  onChargeStart,
  onChargeRelease,
  onQuickPowerFire,
  onSendEmote,
  onMiniMapJump,
  onOpenAudio,
  onExitMenu,
}) => {
  const [emoteOpen, setEmoteOpen] = useState(false);
  const [weaponOpen, setWeaponOpen] = useState(false);

  const items = getAllItems();
  const combos = getAllComboModifiers();
  const weapons = getAllWeapons();
  const turnOrder = getTurnOrderPreview(state.units, 5);
  const activeUnit = state.units.find((u) => u.id === state.activeUnitId) ?? null;
  const displayUnit = controlledUnit ?? activeUnit;
  const activeWeapon = displayUnit ? getWeaponConfig(displayUnit.weaponId) : weapons[0]!;

  const windMag = Math.abs(state.wind).toFixed(1);
  const windDir = state.wind > 0.15 ? '→' : state.wind < -0.15 ? '←' : '•';
  const timerSec = Math.ceil(state.turnTimerSec);
  const timerUrgent = timerSec <= 5 && state.phase === 'aiming';

  const powerPct =
    isCharging || chargingPower >= MIN_POWER
      ? Math.max(0, Math.min(100, chargingPower))
      : displayUnit?.lastPower ?? 50;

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
          <div className="border-r border-[#e2b55a]/40 pr-2.5 text-left">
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
                      ? 'border-[#57b2f5]/50 bg-[#17558a]/60 text-[#d8f1ff]'
                      : 'border-[#f57a67]/50 bg-[#7a2520]/60 text-[#ffe1dc]'
                }`}
              >
                <span className="max-w-[82px] truncate">{u.name}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Top-Center: Cream Parchment War-Scroll (Turn + Wind + Timer) */}
        <div className="royal-war-scroll" data-testid="hud-wind-timer">
          <div className="text-left">
            <div
              className={`font-royal text-xs font-black leading-tight sm:text-sm ${
                state.suddenDeath
                  ? 'text-[#9d1d14]'
                  : canControl
                    ? 'text-[#8c2313]'
                    : 'text-[#1c4b66]'
              }`}
            >
              {phaseHeadline}
            </div>
            <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-[#0b5c96]">
              <Wind className="h-3.5 w-3.5 shrink-0" />
              <span>
                WIND {windDir} {windMag}
              </span>
            </div>
          </div>

          <div className="h-7 w-px bg-[#b88635]/55" />

          <div className="text-center">
            <div className="text-[9px] font-extrabold uppercase tracking-wider text-[#7a5024]">
              TIME
            </div>
            <div
              className={`font-mono text-lg font-black leading-none sm:text-xl ${
                timerUrgent ? 'animate-pulse text-[#b91c1c]' : 'text-[#4e260f]'
              }`}
            >
              {timerSec}s
            </div>
          </div>
        </div>

        {/* Top-Right: Royal Gilded Mini-Map + Audio & Exit Brass Buttons */}
        <div
          className="royal-navy-panel pointer-events-auto flex items-center gap-2 p-1.5"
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
            {/* Water hazard line */}
            {state.suddenDeathWaterY < WORLD_HEIGHT && (
              <div
                className="absolute inset-x-0 bottom-0 bg-[#0b689d]/60"
                style={{
                  top: `${(state.suddenDeathWaterY / WORLD_HEIGHT) * 100}%`,
                }}
              />
            )}
            {/* Unit blips */}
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

          <button
            type="button"
            onClick={onOpenAudio}
            aria-label="Audio Mixer"
            title="Audio Mixer"
            className="royal-btn-brass !min-h-[44px] !min-w-[44px] !p-0"
          >
            <Volume2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onExitMenu}
            data-testid="hud-exit-btn"
            aria-label="Return to Main Menu"
            title="Return to Main Menu"
            className="royal-btn-brass !min-h-[44px] !min-w-[44px] !p-0"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* =================================================================== */}
      {/* BOTTOM ROYAL ARTILLERY DOCK — battle-v5 Gold/Navy Frame & Ruby FIRE */}
      {/* =================================================================== */}
      {displayUnit && (
        <div className="royal-battle-dock" data-testid="hud-control-dock">
          {/* Floating Emote Wheel Popover */}
          {emoteOpen && (
            <div className="royal-navy-panel absolute -top-16 right-3 z-30 flex items-center gap-1.5 p-1.5">
              {EMOTES.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => {
                    onSendEmote(em);
                    setEmoteOpen(false);
                  }}
                  data-testid={`emote-btn-${em}`}
                  className="rounded border border-[#d8ab50]/60 bg-[#0b203a] p-1 hover:brightness-125"
                >
                  <img src={getAssetUrl(`emote_${em}`) ?? ''} alt={em} className="h-8 w-8" />
                </button>
              ))}
            </div>
          )}

          {/* Floating Royal Weapon Armory Popover */}
          {weaponOpen && (
            <div className="royal-parchment absolute bottom-full left-0 z-30 mb-2 grid max-h-[55vh] w-[min(460px,calc(100vw-20px))] grid-cols-3 gap-1.5 overflow-y-auto p-2.5 sm:grid-cols-4">
              {weapons.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => {
                    onSelectWeapon(w.id);
                    setWeaponOpen(false);
                  }}
                  className={`flex flex-col items-center rounded-lg border-2 p-1.5 text-[10px] font-extrabold transition ${
                    w.id === displayUnit.weaponId
                      ? 'border-[#135c91] bg-[#d6ecfa] text-[#0c2d4c]'
                      : 'border-[#c59a4a] bg-[#fff9e8] text-[#352616] hover:bg-[#f7e7bf]'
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

          {/* ROW 1: AP Meter | AP Combos | 6 Tactical Items | POW Ultimate | Emotes */}
          <div className="royal-hud-tactical-strip">
            {/* AP Meter */}
            <div className="flex shrink-0 items-center gap-1.5">
              <div className="text-[11px] font-black text-[#82f2b4]">
                AP {Math.round(displayUnit.ap)}
              </div>
              <div className="h-2.5 w-14 overflow-hidden rounded-full border border-[#d8ab50]/70 bg-[#081b33]">
                <div
                  className="h-full bg-gradient-to-r from-[#23b26d] to-[#7ef5b4] transition-all"
                  style={{ width: `${(displayUnit.ap / displayUnit.maxAp) * 100}%` }}
                />
              </div>
            </div>

            {/* AP Combo Modifiers */}
            <div className="flex shrink-0 items-center gap-1">
              {combos.map((c) => {
                const active = displayUnit.activeModifiers.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    disabled={!canControl}
                    onClick={() => onToggleModifier(c.id)}
                    data-testid={`combo-btn-${c.id}`}
                    title={`${c.name}: ${c.apCost} AP, +${c.turnDelay} Turn Delay`}
                    className={`min-h-[30px] rounded border px-2 py-0.5 text-[10px] font-extrabold transition ${
                      active
                        ? 'border-[#ffe184] bg-[#c78b22] text-[#1d1002]'
                        : 'border-[#b98e41] bg-[#0b2342] text-[#f4e4bc] hover:brightness-125 disabled:opacity-40'
                    }`}
                  >
                    {c.name} <span className="opacity-75">({c.apCost})</span>
                  </button>
                );
              })}
            </div>

            {/* 6 Tactical Items */}
            <div className="flex shrink-0 items-center gap-1">
              {items.map((item) => {
                const uses = displayUnit.itemUses[item.id] ?? 0;
                const armed =
                  (item.id === 'paper_plane' && displayUnit.teleportArmed) ||
                  (item.id === 'digging_charge' && displayUnit.diggingChargeActive) ||
                  (item.id === 'power_boost' && displayUnit.powerBoostActive);
                const iconUrl = getAssetUrl(item.icon);
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={!canControl || uses <= 0 || displayUnit.ap < item.apCost}
                    onClick={() => onUseItem(item.id)}
                    data-testid={`item-btn-${item.id}`}
                    title={`${item.name} (${item.apCost} AP, +${item.turnDelay} delay): ${item.description}`}
                    className={`relative flex h-8 w-8 shrink-0 items-center justify-center rounded border-2 transition ${
                      armed
                        ? 'border-[#7ff0b6] bg-[#0c6c47]'
                        : 'border-[#c69845] bg-[#0b223f] hover:brightness-125 disabled:opacity-35'
                    }`}
                  >
                    {iconUrl && <img src={iconUrl} alt={item.name} className="h-5 w-5" />}
                    <span className="absolute -bottom-1 -right-1 rounded bg-[#081629] px-1 text-[9px] font-black text-[#ffe082]">
                      {uses}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Rage / POW Ultimate + Emote Wheel */}
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                disabled={!canControl || displayUnit.rage < displayUnit.maxRage}
                onClick={onToggleUltimate}
                data-testid="pow-ultimate-btn"
                className={`flex min-h-[30px] items-center gap-1 rounded border-2 px-2.5 py-0.5 text-[10px] font-black transition ${
                  displayUnit.ultimateArmed
                    ? 'animate-pulse border-[#fff3b5] bg-[#f7c948] text-[#281503]'
                    : displayUnit.rage >= displayUnit.maxRage
                      ? 'border-[#f7c948] bg-[#b65315] text-[#fff6d6] hover:brightness-115'
                      : 'border-[#7c6e4e] bg-[#0b203b] text-[#c8bda1] opacity-65'
                }`}
              >
                <Flame className="h-3.5 w-3.5" />
                <span>POW {Math.round(displayUnit.rage)}%</span>
              </button>

              <button
                type="button"
                onClick={() => setEmoteOpen((o) => !o)}
                data-testid="emote-wheel-toggle"
                className="flex h-8 w-8 items-center justify-center rounded border-2 border-[#c69845] bg-[#0b223f] text-[#ffe18c] hover:brightness-125"
                title="Quick Emotes"
              >
                <Smile className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* ROW 2: Weapon Armory | Move & Angle | Royal Power Gauge | Crimson Ruby FIRE */}
          <div className="royal-hud-main-row">
            {/* Active Weapon Pill */}
            <button
              type="button"
              disabled={!canControl}
              onClick={() => setWeaponOpen((o) => !o)}
              data-testid="hud-weapon-btn"
              className="flex min-h-[46px] shrink-0 items-center gap-2 rounded-lg border-2 border-[#d8ab50] bg-[#0a213d] px-2.5 py-1 text-left transition hover:brightness-115 disabled:opacity-55"
            >
              <img
                src={getAssetUrl(`weapon_${activeWeapon.id}`) ?? ''}
                alt={activeWeapon.name}
                className="h-6 w-9 object-contain"
              />
              <div className="min-w-0">
                <div className="max-w-[92px] truncate text-[11px] font-black text-[#fff3cd]">
                  {activeWeapon.name}
                </div>
                <div className="text-[9px] font-bold text-[#e2c683]">
                  {activeWeapon.minAngleDeg}°–{activeWeapon.maxAngleDeg}°
                </div>
              </div>
            </button>

            {/* Walk & Angle Controls */}
            <div className="flex min-h-[46px] shrink-0 items-center justify-between gap-1 rounded-lg border-2 border-[#c69845] bg-[#0a213d] px-1.5 py-1">
              <button
                type="button"
                disabled={!canControl}
                onClick={() => onMove(-1)}
                data-testid="hud-move-left"
                className="flex h-9 w-9 items-center justify-center rounded border border-[#c69845]/70 bg-[#173e68] text-[#fff0c2] hover:brightness-115 disabled:opacity-40"
                title="Walk Left (A)"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={!canControl}
                onClick={() => onMove(1)}
                data-testid="hud-move-right"
                className="flex h-9 w-9 items-center justify-center rounded border border-[#c69845]/70 bg-[#173e68] text-[#fff0c2] hover:brightness-115 disabled:opacity-40"
                title="Walk Right (D)"
              >
                <ChevronRight className="h-4 w-4" />
              </button>

              <div className="mx-0.5 h-6 w-px bg-[#d5aa58]/40" />

              <button
                type="button"
                disabled={!canControl}
                onClick={() => onAdjustAngle(-3)}
                data-testid="hud-angle-down"
                className="flex h-9 w-9 items-center justify-center rounded border border-[#c69845]/70 bg-[#173e68] text-[#fff0c2] hover:brightness-115 disabled:opacity-40"
                title="Angle Down (S)"
              >
                <ChevronDown className="h-4 w-4" />
              </button>
              <div
                className="min-w-[40px] rounded border border-[#b58d48] bg-[#06162b] px-1.5 py-1 text-center font-mono text-xs font-black text-[#ffe492]"
                data-testid="hud-angle-value"
              >
                {Math.round(displayUnit.aimAngleDeg)}°
              </div>
              <button
                type="button"
                disabled={!canControl}
                onClick={() => onAdjustAngle(3)}
                data-testid="hud-angle-up"
                className="flex h-9 w-9 items-center justify-center rounded border border-[#c69845]/70 bg-[#173e68] text-[#fff0c2] hover:brightness-115 disabled:opacity-40"
                title="Angle Up (W)"
              >
                <ChevronUp className="h-4 w-4" />
              </button>

              {/* Quick brass angle fine-slider on wider viewports */}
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
                  className="ml-1 hidden w-20 cursor-pointer accent-[#ffd064] lg:block"
                />
              )}
            </div>

            {/* Precision Royal Power Gauge (0-100) + Golden Previous-Shot Memory Pin */}
            <div className="royal-hud-power-wrap min-w-0 flex-1">
              <div className="mb-0.5 flex items-center justify-between text-[10px] font-extrabold">
                <span className="text-[#ffeab3]">
                  POWER{' '}
                  <span className="font-mono text-[#fff8dc]" data-testid="hud-power-value">
                    {Math.round(powerPct)}
                  </span>
                  /100
                </span>
                <span className="hidden text-[#cfe5f8] md:inline">
                  Drag from King to Aim • Hold FIRE or Tap Bar
                </span>
                {displayUnit.lastPower !== null && (
                  <span className="text-[#ffe27a]" data-testid="hud-memory-marker-label">
                    Prev: {Math.round(displayUnit.lastPower)}
                  </span>
                )}
              </div>

              <div
                onClick={(e) => {
                  if (!canControl) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  const pct = ((e.clientX - rect.left) / rect.width) * 100;
                  const clamped = Math.max(MIN_POWER, Math.min(MAX_POWER, Math.round(pct)));
                  onQuickPowerFire(clamped);
                }}
                title="Hold SPACE or FIRE button to charge — or click/tap bar for exact power"
                className="royal-hud-power-track"
                data-testid="hud-power-bar"
              >
                {/* Brass Ruler ticks every 10 power */}
                {[10, 20, 30, 40, 50, 60, 70, 80, 90].map((t) => (
                  <div
                    key={t}
                    className="pointer-events-none absolute inset-y-0 w-px bg-[#d8ab50]/35"
                    style={{ left: `${t}%` }}
                  />
                ))}
                {/* Active power fill */}
                <div
                  className="h-full bg-gradient-to-r from-[#ffd064] via-[#ff7a2f] to-[#d23823] transition-[width] duration-75"
                  style={{ width: `${isCharging || chargingPower >= MIN_POWER ? powerPct : 0}%` }}
                />
                {/* Golden Previous-Shot Memory Pin */}
                {displayUnit.lastPower !== null && (
                  <div
                    className="pointer-events-none absolute inset-y-0 w-1 bg-[#fff08a] shadow-[0_0_8px_#fde047]"
                    style={{ left: `${displayUnit.lastPower}%` }}
                    data-testid="hud-power-memory-pin"
                  />
                )}
              </div>
            </div>

            {/* Iconic Jeweled Crimson Ruby FIRE Button */}
            <button
              type="button"
              disabled={!canControl}
              onPointerDown={(e) => {
                e.preventDefault();
                onChargeStart();
              }}
              onPointerUp={(e) => {
                e.preventDefault();
                onChargeRelease();
              }}
              onPointerLeave={() => {
                if (isCharging) onChargeRelease();
              }}
              data-testid="hud-fire-btn"
              className={`royal-fire-btn ${isCharging ? 'scale-95 brightness-110' : ''}`}
            >
              <Zap className="h-4 w-4 fill-current text-[#ffdf87]" />
              <span>{isCharging ? 'RELEASE!' : canControl ? 'HOLD FIRE' : 'WAIT...'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
