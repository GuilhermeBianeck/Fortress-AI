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
            <p className="hidden text-[11px] text-[#e7d6a8] sm:block">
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
            <div className="flex items-center gap-2 font-royal text-sm font-black text-[#123152]">
              <Crosshair className="h-4 w-4 text-[#a35814]" />
              <span>Artillery Arsenal (12 Balanced Ordnance)</span>
            </div>
            <span className="rounded border border-[#c69a4b] bg-[#f4e4bc] px-2 py-0.5 text-xs font-bold text-[#523514]">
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
                  className={`flex flex-col justify-between rounded-lg border-2 p-2.5 text-left transition ${
                    active
                      ? 'border-[#125d94] bg-[#ddf0fc] shadow-md ring-2 ring-[#e3b766]'
                      : 'border-[#c89f52] bg-[#fffbf0] hover:bg-[#f7eac6]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate text-xs font-black text-[#1d2c36]">{w.name}</span>
                    <span className="rounded border border-[#bfa062] bg-[#f3e3ba] px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-[#5c3912]">
                      {w.element}
                    </span>
                  </div>
                  <div className="my-2 flex h-11 items-center justify-center rounded border border-[#d9bc82] bg-[#efe1bc]/70 p-1">
                    {imgUrl && (
                      <img src={imgUrl} alt={w.name} className="max-h-9 object-contain" />
                    )}
                  </div>
                  <div className="grid grid-cols-3 gap-1 font-mono text-[10px] font-bold text-[#5b4730]">
                    <span>DMG {w.baseDamage}</span>
                    <span>CRV {w.carveRadius}</span>
                    <span>DLY {w.turnDelay}</span>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="royal-parchment-inset mt-3 p-3 text-xs text-[#3b2c1d]">
            <span className="font-royal font-black text-[#8f3218]">{selectedWeapon.name}:</span>{' '}
            {selectedWeapon.description}
          </div>
        </section>

        {/* Right: Battlefield Realms, Format & Fair AI */}
        <section className="flex flex-col gap-4 overflow-y-auto pr-1 lg:col-span-5">
          {/* Map Picker */}
          <div className="royal-parchment p-4">
            <div className="mb-2.5 flex items-center gap-2 font-royal text-sm font-black text-[#123152]">
              <MapIcon className="h-4 w-4 text-[#11649a]" />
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
                    className={`flex w-full items-center justify-between rounded-lg border-2 px-3 py-2 text-left transition ${
                      active
                        ? 'border-[#125d94] bg-[#ddf0fc] ring-1 ring-[#e3b766]'
                        : 'border-[#c89f52] bg-[#fffbf0] hover:bg-[#f7eac6]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-black text-[#1a2c38]">{m.name}</div>
                      <div className="text-[11px] text-[#554736]">{m.description}</div>
                    </div>
                    <span className="ml-2 shrink-0 rounded border border-[#b7914a] bg-[#102d50] px-2 py-0.5 text-[10px] font-bold uppercase text-[#ffe59e]">
                      {m.hazardType}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Format + AI Tier & Archetype */}
          <div className="royal-parchment p-4">
            <div className="mb-3 flex items-center gap-2 font-royal text-sm font-black text-[#123152]">
              <Cpu className="h-4 w-4 text-[#0e744e]" />
              <span>Battle Format &amp; Fair AI Rival</span>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <div className="mb-1 font-extrabold text-[#5a3f1d]">Match Format</div>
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
                <div className="mb-1 font-extrabold text-[#5a3f1d]">AI Difficulty Tier</div>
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
                <div className="mb-1 font-extrabold text-[#5a3f1d]">AI Tactical Archetype</div>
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
