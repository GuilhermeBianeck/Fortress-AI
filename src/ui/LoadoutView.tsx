import React, { useMemo, useState, useSyncExternalStore } from 'react';
import { ArrowLeft, Coins, Cpu, Crosshair, Lock, Map as MapIcon, Play, ShieldCheck, Shuffle, Sparkles, Wind } from 'lucide-react';
import type { AIArchetype, AIDifficulty, MapId, WeaponClass, WeaponId } from '@shared/types';
import { getAllMaps, getAllWeapons } from '@core/index';
import { computeWindExperienceProfile, type WindExperienceProfile } from '@gameplay/index';
import type { ProfileStore } from '@economy/index';
import { getAssetUrl } from '@render/assetLoader';
import { PAGE_BACKDROPS, resolveMapRealmArt } from '@sprites/aaaArt';
import { getAudioEngine } from '@audio/index';

export interface LoadoutConfig {
  mode: 'skirmish_1v1' | 'skirmish_2v2';
  mapId: MapId | 'random';
  weaponId: WeaponId;
  aiDifficulty: AIDifficulty;
  aiArchetype: AIArchetype;
}

export interface LoadoutViewProps {
  config: LoadoutConfig;
  profileStore?: ProfileStore;
  windExperienceProfile?: WindExperienceProfile;
  onChange: (next: LoadoutConfig) => void;
  onDeploy: () => void;
  onBack: () => void;
}

type WeaponClassFilter = 'all' | WeaponClass;

const CLASS_TABS: ReadonlyArray<{ id: WeaponClassFilter; label: string }> = [
  { id: 'all', label: 'All (17)' },
  { id: 'bow', label: 'Bows' },
  { id: 'sling', label: 'Sling' },
  { id: 'blade', label: 'Blades' },
  { id: 'musket', label: 'Muskets' },
  { id: 'siege', label: 'Siege' },
  { id: 'arcane', label: 'Arcane' },
];

const RANK_LABELS: Record<1 | 2 | 3 | 4, { roman: string; style: string }> = {
  1: { roman: 'Rank I', style: 'border-[#94a3b8] bg-[#1e293b] text-[#e2e8f0]' },
  2: { roman: 'Rank II', style: 'border-[#49b4ff] bg-[#0e396b] text-[#9be4ff]' },
  3: { roman: 'Rank III', style: 'border-[#c06eff] bg-[#3c1963] text-[#ecc4ff]' },
  4: { roman: 'Rank IV', style: 'border-[#ffcf56] bg-[#5c3906] text-[#ffe899]' },
};

const EMPTY_SUB = () => () => {};

export const LoadoutView: React.FC<LoadoutViewProps> = ({
  config,
  profileStore,
  windExperienceProfile,
  onChange,
  onDeploy,
  onBack,
}) => {
  const snap = useSyncExternalStore(
    profileStore ? profileStore.subscribe : EMPTY_SUB,
    profileStore ? profileStore.getSnapshot : () => null,
  );
  const matchesPlayed = snap?.matchesPlayed ?? 0;
  const battlePassXp = snap?.battlePass.xp ?? 0;
  const resolvedWindProfile = useMemo(
    () =>
      windExperienceProfile ??
      computeWindExperienceProfile({
        localMatchesPlayed: matchesPlayed,
        battlePassXp,
      }),
    [windExperienceProfile, matchesPlayed, battlePassXp],
  );
  const [classFilter, setClassFilter] = useState<WeaponClassFilter>('all');
  const [inspectedWeaponId, setInspectedWeaponId] = useState<WeaponId>(config.weaponId);
  const [forgeNotice, setForgeNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const weapons = getAllWeapons();
  const maps = getAllMaps();
  const unlockedSet = useMemo(() => {
    if (!snap) return new Set<WeaponId>(weapons.map((w) => w.id));
    return new Set<WeaponId>(snap.unlockedWeaponIds);
  }, [snap, weapons]);

  const filteredWeapons = useMemo(
    () =>
      classFilter === 'all'
        ? weapons
        : weapons.filter((w) => w.weaponClass === classFilter),
    [classFilter, weapons],
  );

  const inspectedWeapon =
    weapons.find((w) => w.id === inspectedWeaponId) ??
    weapons.find((w) => w.id === config.weaponId) ??
    weapons[0]!;
  const inspectedUnlocked = unlockedSet.has(inspectedWeapon.id);
  const selectedMapObj = config.mapId === 'random' ? null : (maps.find((m) => m.id === config.mapId) ?? null);
  const goldBalance = snap?.balances.gold ?? 0;

  const handleWeaponClick = (weaponId: WeaponId) => {
    setInspectedWeaponId(weaponId);
    setForgeNotice(null);
    if (unlockedSet.has(weaponId)) {
      onChange({ ...config, weaponId });
    }
  };

  const handleUnlockWeapon = (weaponId: WeaponId) => {
    if (!profileStore) return;
    const res = profileStore.unlockWeapon(weaponId);
    try {
      const audio = getAudioEngine();
      void audio.unlock();
      audio.soundBank.playUiSound(res.success ? 'purchase' : 'click');
    } catch {
      // ignore
    }
    if (res.success) {
      onChange({ ...config, weaponId });
      setForgeNotice({ kind: 'ok', text: res.message ?? 'Weapon forged & equipped!' });
    } else {
      setForgeNotice({ kind: 'err', text: res.message ?? 'Not enough earned Gold.' });
    }
  };

  return (
    <div className="royal-screen" data-testid="loadout-view">
      <img src={PAGE_BACKDROPS.armory} alt="" aria-hidden="true" className="royal-screen-backdrop" />
      <div className="royal-screen-vignette" />

      <header className="royal-header">
        <div className="flex items-center gap-3">
          <button type="button" data-testid="loadout-back-btn" onClick={onBack} className="royal-btn-brass text-xs uppercase">
            <ArrowLeft className="h-4 w-4" />
            <span>Back</span>
          </button>
          <div>
            <h1 className="royal-title text-base sm:text-xl">MEDIEVAL ARMORY &amp; BATTLEFIELD</h1>
            <p className="hidden text-[11px] text-[#bfd4ee] sm:block">
              17 balanced Old-Age weapons ranked I–IV • Earned Gold only (Zero Gems on weapons!).
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {snap && (
            <div className="royal-wallet-pill text-xs sm:text-sm" data-testid="armory-gold-balance">
              <Coins className="h-4 w-4 text-[#ffd262]" />
              <span>{goldBalance.toLocaleString()}</span>
              <span className="text-[10px] uppercase text-[#e6c97a]">Gold</span>
            </div>
          )}
          <button
            type="button"
            onClick={onDeploy}
            data-testid="loadout-deploy-btn"
            className="royal-btn-emerald text-xs uppercase sm:text-sm"
          >
            <Play className="h-4 w-4 fill-current" />
            <span>Deploy to Battle</span>
          </button>
        </div>
      </header>

      <div className="relative z-10 mx-auto grid min-h-0 w-full max-w-7xl flex-1 grid-cols-1 gap-4 overflow-y-auto p-4 pb-[max(18px,env(safe-area-inset-bottom,0px))] lg:grid-cols-12 lg:overflow-hidden lg:p-5">
        {/* 17-Weapon Old-Age Medieval Armory */}
        <section className="royal-parchment flex flex-col p-4 lg:col-span-7 lg:overflow-hidden">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-royal text-sm font-black text-[#ffe694]">
              <Crosshair className="h-4 w-4 text-[#ffd262]" />
              <span>Old-Age Arsenal ({unlockedSet.size}/{weapons.length} Forged)</span>
            </div>
            <span className="inline-flex items-center gap-1 rounded-md border border-[#4ee89d]/65 bg-[#0a3c29] px-2 py-0.5 text-[10px] font-extrabold uppercase text-[#b8ffda]">
              <ShieldCheck className="h-3 w-3" />
              Earned Gold Unlocks Only
            </span>
          </div>

          {/* Class Filter Tabs */}
          <div className="mb-3 flex flex-wrap items-center gap-1.5">
            {CLASS_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                data-testid={`armory-class-${tab.id}`}
                onClick={() => setClassFilter(tab.id)}
                className={
                  classFilter === tab.id
                    ? 'royal-btn-gold !min-h-[30px] px-2.5 text-[11px] uppercase'
                    : 'royal-btn-parchment !min-h-[30px] px-2.5 text-[11px] font-bold uppercase'
                }
              >
                {tab.label}
              </button>
            ))}
          </div>

          {forgeNotice && (
            <div
              data-testid="armory-forge-notice"
              className={`mb-2.5 rounded-lg border-2 px-3 py-1.5 text-xs font-extrabold ${
                forgeNotice.kind === 'ok'
                  ? 'border-[#4ee89d] bg-[#0a3c29] text-[#c7ffe2]'
                  : 'border-[#ff7366] bg-[#4b1214] text-[#ffe1de]'
              }`}
            >
              {forgeNotice.text}
            </div>
          )}

          <div className="grid max-h-[380px] grid-cols-2 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-3 lg:max-h-none lg:flex-1">
            {filteredWeapons.map((w) => {
              const active = w.id === config.weaponId;
              const inspected = w.id === inspectedWeapon.id;
              const unlocked = unlockedSet.has(w.id);
              const rankMeta = RANK_LABELS[w.rank ?? 1];
              const imgUrl = getAssetUrl(`weapon_${w.id}`);
              return (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => handleWeaponClick(w.id)}
                  data-testid={`weapon-card-${w.id}`}
                  className={`relative flex flex-col justify-between rounded-xl border-2 p-2.5 text-left transition ${
                    active
                      ? 'border-[#7ce3ff] bg-gradient-to-b from-[#2078df] to-[#0d3f94] shadow-[0_0_16px_rgba(40,152,255,0.52)]'
                      : inspected
                        ? 'border-[#ffe28a] bg-[#162f5a]'
                        : unlocked
                          ? 'border-[#e0ae46]/55 bg-[#0a1b37]/90 hover:border-[#ffe28a] hover:bg-[#13294d]'
                          : 'border-[#64748b]/55 bg-[#081326]/85 opacity-90 hover:border-[#fbbf24]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className={`rounded border px-1.5 py-0.5 text-[9px] font-black uppercase ${rankMeta.style}`}>
                      {rankMeta.roman}
                    </span>
                    {unlocked ? (
                      <span className="rounded border border-[#e3b046]/60 bg-[#071327]/90 px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-[#ffe492]">
                        {w.element}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-0.5 rounded border border-[#f5b82e]/70 bg-[#3a2505] px-1.5 py-0.5 font-mono text-[9px] font-black text-[#ffe078]">
                        <Lock className="h-2.5 w-2.5" />
                        {(w.unlockGold ?? 0).toLocaleString()}g
                      </span>
                    )}
                  </div>

                  <div className="my-1.5 flex h-10 items-center justify-center rounded-lg border border-[#e0ae46]/35 bg-[#061226]/80 p-1">
                    {imgUrl && (
                      <img
                        src={imgUrl}
                        alt={w.name}
                        className={`max-h-9 object-contain drop-shadow-[0_2px_4px_rgba(0,0,0,0.65)] ${
                          unlocked ? '' : 'opacity-65 grayscale-[25%]'
                        }`}
                      />
                    )}
                  </div>

                  <div>
                    <div className="truncate text-xs font-black text-[#f8fbff]">{w.name}</div>
                    <div className="mt-1 grid grid-cols-3 gap-1 font-mono text-[10px] font-bold text-[#c7ddf5]">
                      <span>DMG {w.baseDamage}</span>
                      <span>CRV {w.carveRadius}</span>
                      <span>DLY {w.turnDelay}</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Selected / Inspected Weapon Inspector + Gold Forge Action */}
          <div className="royal-card-sapphire mt-3 flex flex-wrap items-center justify-between gap-2.5 p-3 text-xs text-[#dbe9f8]">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-royal font-black text-[#ffe48c]">{inspectedWeapon.name}</span>
                <span className="rounded border border-[#e3b046]/60 bg-[#08162d] px-1.5 py-0.5 text-[10px] font-extrabold text-[#ffe494]">
                  {inspectedWeapon.minAngleDeg}°–{inspectedWeapon.maxAngleDeg}°
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-[#cfe2f8]">{inspectedWeapon.description}</p>
            </div>

            {inspectedUnlocked ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="royal-chip-pill is-sapphire font-mono">DMG {inspectedWeapon.baseDamage}</span>
                <span className="royal-chip-pill is-sapphire font-mono">CRV {inspectedWeapon.carveRadius}</span>
                <span className="royal-chip-pill is-sapphire font-mono">DLY {inspectedWeapon.turnDelay}</span>
                <span
                  className="royal-chip-pill is-sapphire font-mono"
                  title="How strongly crosswinds push this projectile mid-flight"
                >
                  WIND {inspectedWeapon.windFactor <= 0.4 ? 'LOW' : inspectedWeapon.windFactor >= 1.1 ? 'HIGH' : 'MED'}
                </span>
              </div>
            ) : (
              <button
                type="button"
                data-testid={`armory-unlock-${inspectedWeapon.id}`}
                onClick={() => handleUnlockWeapon(inspectedWeapon.id)}
                className={
                  goldBalance >= (inspectedWeapon.unlockGold ?? 0)
                    ? 'royal-btn-gold !min-h-[38px] px-3.5 text-xs uppercase'
                    : 'royal-btn-crimson !min-h-[38px] px-3.5 text-xs uppercase'
                }
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Forge for {(inspectedWeapon.unlockGold ?? 0).toLocaleString()} Gold</span>
              </button>
            )}
          </div>
        </section>

        {/* Right: Battlefield Realms, Format & Fair AI */}
        <section className="flex flex-col gap-4 lg:col-span-5 lg:overflow-y-auto lg:pr-1">
          {/* Map Picker */}
          <div className="royal-parchment p-4">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-royal text-sm font-black text-[#ffe694]">
                <MapIcon className="h-4 w-4 text-[#72dcff]" />
                <span>Battlefield Realm ({maps.length} Destructible Maps)</span>
              </div>
              <span className="rounded border border-[#e3b046]/65 bg-[#071429] px-2 py-0.5 text-[10px] font-black uppercase text-[#ffe492]">
                {selectedMapObj ? selectedMapObj.hazardType : `ALL ${maps.length} REALMS`}
              </span>
            </div>

            {/* Active Realm Painted Panoramic Hero Preview */}
            <div className="relative mb-3 h-28 w-full overflow-hidden rounded-xl border-2 border-[#e7b546]/80 bg-[#071326] shadow-[0_6px_18px_rgba(0,0,0,0.55)]">
              <img
                src={resolveMapRealmArt(config.mapId)}
                alt={selectedMapObj ? selectedMapObj.name : 'Random Realm'}
                className="h-full w-full object-cover transition-transform duration-500"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#050f22]/92 via-[#061228]/30 to-transparent" />
              <div className="absolute inset-x-3 bottom-2 flex items-end justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-royal text-sm font-black text-[#fff3cc] drop-shadow">
                    {selectedMapObj ? selectedMapObj.name : 'Random Realm (Quick Battle)'}
                  </div>
                  <div className="truncate text-[11px] font-semibold text-[#cfe4fb]">
                    {selectedMapObj
                      ? selectedMapObj.description
                      : `Cycles through all ${maps.length} handcrafted destructible realms with no repeats.`}
                  </div>
                </div>
              </div>
            </div>

            <div
              className="max-h-72 space-y-2 overflow-y-auto pb-3 pr-1"
              style={{
                maskImage: 'linear-gradient(180deg, #000 0%, #000 calc(100% - 14px), transparent 100%)',
                WebkitMaskImage: 'linear-gradient(180deg, #000 0%, #000 calc(100% - 14px), transparent 100%)',
              }}
            >
              <button
                type="button"
                onClick={() => onChange({ ...config, mapId: 'random' })}
                data-testid="map-card-random"
                className={`group flex w-full items-center gap-2.5 rounded-xl border-2 p-1.5 pr-2.5 text-left transition ${
                  config.mapId === 'random'
                    ? 'border-[#5cf2a4] bg-gradient-to-r from-[#0f6b47] to-[#083f2b] shadow-[0_0_16px_rgba(78,232,157,0.42)]'
                    : 'border-[#e0ae46]/50 bg-[#0a1b37]/90 hover:border-[#ffe28a] hover:bg-[#13294d]'
                }`}
              >
                <div className="relative h-11 w-20 shrink-0 overflow-hidden rounded-lg border border-[#5cf2a4]/70 bg-[#051b14]">
                  <img
                    src={resolveMapRealmArt('random')}
                    alt=""
                    aria-hidden="true"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-xs font-black text-[#f8fbff]">
                    <Shuffle className="h-3.5 w-3.5 shrink-0 text-[#72f5b4]" />
                    <span className="truncate">Random Realm (Quick Battle)</span>
                  </div>
                  <div className="truncate text-[10.5px] text-[#cfead9]">
                    Fresh random map from all {maps.length} realms every match.
                  </div>
                </div>
                <span className="shrink-0 rounded-md border border-[#5cf2a4]/70 bg-[#052418] px-2 py-0.5 text-[10px] font-bold uppercase text-[#8effca]">
                  RANDOM
                </span>
              </button>
              {maps.map((m) => {
                const active = m.id === config.mapId;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onChange({ ...config, mapId: m.id })}
                    data-testid={`map-card-${m.id}`}
                    className={`group flex w-full items-center gap-2.5 rounded-xl border-2 p-1.5 pr-2.5 text-left transition ${
                      active
                        ? 'border-[#7ce3ff] bg-gradient-to-r from-[#1e74d9] to-[#0d3f94] shadow-[0_0_16px_rgba(40,152,255,0.48)]'
                        : 'border-[#e0ae46]/50 bg-[#0a1b37]/90 hover:border-[#ffe28a] hover:bg-[#13294d]'
                    }`}
                  >
                    <div className="relative h-11 w-20 shrink-0 overflow-hidden rounded-lg border border-[#e3b046]/60 bg-[#061226]">
                      <img
                        src={resolveMapRealmArt(m.id)}
                        alt=""
                        aria-hidden="true"
                        loading="lazy"
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-black text-[#f8fbff]">{m.name}</div>
                      <div className="truncate text-[10.5px] text-[#bfd4ee]">{m.description}</div>
                    </div>
                    <span className="shrink-0 rounded-md border border-[#e3b046]/70 bg-[#061328] px-2 py-0.5 text-[10px] font-bold uppercase text-[#ffe59e]">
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

              {/* Progressive Wind Mastery Status */}
              <div
                data-testid="loadout-wind-progression"
                className="rounded-xl border border-[#72dcff]/45 bg-[#081a36]/90 p-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-extrabold text-[#9be8ff]">
                    <Wind className="h-3.5 w-3.5 shrink-0 text-[#72dcff]" />
                    <span>{resolvedWindProfile.tierLabel}</span>
                  </div>
                  <span className="rounded border border-[#72dcff]/50 bg-[#061328] px-1.5 py-0.5 font-mono text-[10px] font-black text-[#dff7ff]">
                    {Math.round(resolvedWindProfile.windScale * 100)}% WIND (MAX ±{resolvedWindProfile.maxWindCap.toFixed(1)})
                  </span>
                </div>
                <p className="mt-1 text-[11px] leading-snug text-[#bfd8f3]">
                  {resolvedWindProfile.tierSummary}
                </p>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
