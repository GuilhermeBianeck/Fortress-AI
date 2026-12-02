import React from 'react';
import { ArrowLeft, Cpu, Crosshair, Map as MapIcon, Play } from 'lucide-react';
import type { AIArchetype, AIDifficulty, MapId, WeaponId } from '@shared/types';
import { getAllMaps, getAllWeapons } from '@core/index';
import { getAssetUrl } from '@render/assetLoader';
import { royalMenu } from '@sprites/royalMenu';

export interface LoadoutConfig {
  mode: 'skirmish_1v1' | 'skirmish_2v2';
  mapId: MapId;
  weaponId: WeaponId;
  aiDifficulty: AIDifficulty;
  aiArchetype: AIArchetype;
}

export interface LoadoutViewProps {
  config: LoadoutConfig;
  onChange: (next: LoadoutConfig) => void;
  onDeploy: () => void;
  onBack: () => void;
}

export const LoadoutView: React.FC<LoadoutViewProps> = ({
  config,
  onChange,
  onDeploy,
  onBack,
}) => {
  const weapons = getAllWeapons();
  const maps = getAllMaps();
  const selectedWeapon = weapons.find((w) => w.id === config.weaponId) ?? weapons[0]!;

  return (
    <div className="royal-screen" data-testid="loadout-view">
      <img src={royalMenu.url('courtyard')} alt="" aria-hidden="true" className="royal-screen-backdrop" />
      <div className="royal-screen-vignette" />

      <header className="royal-header">
        <div className="flex items-center gap-3">
          <button type="button" onClick={onBack} className="royal-btn-brass text-xs uppercase">
            <ArrowLeft className="h-4 w-4" />
            <span>Back</span>
          </button>
          <div>
            <h1 className="royal-title text-base sm:text-xl">ROYAL ARMORY &amp; BATTLEFIELD</h1>
            <p className="hidden text-[11px] text-[#bfd4ee] sm:block">
              Choose from 12 balanced siege weapons, 5 destructible realms, and fair AI tacticians.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onDeploy}
          data-testid="loadout-deploy-btn"
          className="royal-btn-emerald text-xs uppercase sm:text-sm"
        >
          <Play className="h-4 w-4 fill-current" />
          <span>Deploy to Battle</span>
        </button>
      </header>

      <div className="relative z-10 mx-auto grid min-h-0 w-full max-w-7xl flex-1 grid-cols-1 gap-4 overflow-y-auto p-4 lg:grid-cols-12 lg:overflow-hidden lg:p-5">
        {/* 12-Weapon Tactical Armory */}
        <section className="royal-parchment flex flex-col overflow-hidden p-4 lg:col-span-7">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-royal text-sm font-black text-[#ffe694]">
              <Crosshair className="h-4 w-4 text-[#ffd262]" />
              <span>Artillery Arsenal (12 Balanced Ordnance)</span>
            </div>
            <span className="rounded-md border border-[#e3b046]/70 bg-[#08162d] px-2.5 py-0.5 text-xs font-extrabold text-[#ffe494]">
              Angle: {selectedWeapon.minAngleDeg}°–{selectedWeapon.maxAngleDeg}°
            </span>
          </div>

          <div className="grid flex-1 grid-cols-2 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-3">
            {weapons.map((w) => {
              const active = w.id === config.weaponId;
              const imgUrl = getAssetUrl(`weapon_${w.id}`);
              return (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => onChange({ ...config, weaponId: w.id })}
                  data-testid={`weapon-card-${w.id}`}
                  className={`flex flex-col justify-between rounded-xl border-2 p-2.5 text-left transition ${
                    active
                      ? 'border-[#7ce3ff] bg-gradient-to-b from-[#2078df] to-[#0d3f94] shadow-[0_0_16px_rgba(40,152,255,0.52)]'
                      : 'border-[#e0ae46]/55 bg-[#0a1b37]/90 hover:border-[#ffe28a] hover:bg-[#13294d]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate text-xs font-black text-[#f8fbff]">{w.name}</span>
                    <span className="rounded border border-[#e3b046]/60 bg-[#071327]/90 px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-[#ffe492]">
                      {w.element}
                    </span>
                  </div>
                  <div className="my-2 flex h-11 items-center justify-center rounded-lg border border-[#e0ae46]/35 bg-[#061226]/80 p-1">
                    {imgUrl && (
                      <img
                        src={imgUrl}
                        alt={w.name}
                        className="max-h-9 object-contain drop-shadow-[0_2px_4px_rgba(0,0,0,0.65)]"
                      />
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-1 font-mono text-[10px] font-bold text-[#c7ddf5]">
                    <span>DMG {w.baseDamage}</span>
                    <span>CRV {w.carveRadius}</span>
                    <span>DLY {w.turnDelay}</span>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="royal-card-sapphire mt-3 flex flex-wrap items-center justify-between gap-2 p-3 text-xs text-[#dbe9f8]">
            <div>
              <span className="font-royal font-black text-[#ffe48c]">{selectedWeapon.name}:</span>{' '}
              {selectedWeapon.description}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="royal-chip-pill is-sapphire font-mono">DMG {selectedWeapon.baseDamage}</span>
              <span className="royal-chip-pill is-sapphire font-mono">CRV {selectedWeapon.carveRadius}</span>
              <span className="royal-chip-pill is-sapphire font-mono">DLY {selectedWeapon.turnDelay}</span>
            </div>
          </div>
        </section>

        {/* Right: Battlefield Realms, Format & Fair AI */}
        <section className="flex flex-col gap-4 overflow-y-auto pr-1 lg:col-span-5">
          {/* Map Picker */}
          <div className="royal-parchment p-4">
            <div className="mb-2.5 flex items-center gap-2 font-royal text-sm font-black text-[#ffe694]">
              <MapIcon className="h-4 w-4 text-[#72dcff]" />
              <span>Battlefield Realm (5 Destructible Maps)</span>
            </div>
            <div className="space-y-2">
              {maps.map((m) => {
                const active = m.id === config.mapId;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onChange({ ...config, mapId: m.id })}
                    data-testid={`map-card-${m.id}`}
                    className={`flex w-full items-center justify-between rounded-xl border-2 px-3 py-2 text-left transition ${
                      active
                        ? 'border-[#7ce3ff] bg-gradient-to-b from-[#1e74d9] to-[#0d3f94] shadow-[0_0_16px_rgba(40,152,255,0.48)]'
                        : 'border-[#e0ae46]/50 bg-[#0a1b37]/90 hover:border-[#ffe28a] hover:bg-[#13294d]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-black text-[#f8fbff]">{m.name}</div>
                      <div className="text-[11px] text-[#bfd4ee]">{m.description}</div>
                    </div>
                    <span className="ml-2 shrink-0 rounded-md border border-[#e3b046]/70 bg-[#061328] px-2 py-0.5 text-[10px] font-bold uppercase text-[#ffe59e]">
                      {m.hazardType}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Format + AI Tier & Archetype */}
          <div className="royal-parchment p-4">
            <div className="mb-3 flex items-center gap-2 font-royal text-sm font-black text-[#ffe694]">
              <Cpu className="h-4 w-4 text-[#5cf2a4]" />
              <span>Battle Format &amp; Fair AI Rival</span>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <div className="mb-1.5 font-extrabold uppercase tracking-wider text-[#b7cfe9]">
                  Match Format
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {(['skirmish_1v1', 'skirmish_2v2'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => onChange({ ...config, mode: m })}
                      className={
                        config.mode === m
                          ? 'royal-btn-sapphire !min-h-[38px] text-xs'
                          : 'royal-btn-parchment !min-h-[38px] text-xs font-bold'
                      }
                    >
                      {m === 'skirmish_1v1' ? '1v1 Royal Duel' : '2v2 Squad War'}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1.5 font-extrabold uppercase tracking-wider text-[#b7cfe9]">
                  AI Difficulty Tier
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(['easy', 'medium', 'hard'] as const).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => onChange({ ...config, aiDifficulty: d })}
                      className={
                        config.aiDifficulty === d
                          ? 'royal-btn-emerald !min-h-[38px] text-xs uppercase'
                          : 'royal-btn-parchment !min-h-[38px] text-xs font-bold uppercase'
                      }
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1.5 font-extrabold uppercase tracking-wider text-[#b7cfe9]">
                  AI Tactical Archetype
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(['sniper', 'demolitionist', 'tactician'] as const).map((a) => (
                    <button
                      key={a}
                      type="button"
                      onClick={() => onChange({ ...config, aiArchetype: a })}
                      className={
                        config.aiArchetype === a
                          ? 'royal-btn-gold !min-h-[38px] text-xs capitalize'
                          : 'royal-btn-parchment !min-h-[38px] text-xs font-bold capitalize'
                      }
                    >
                      {a}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
