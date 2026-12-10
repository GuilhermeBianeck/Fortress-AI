import rawAudioConfig from '@config/audio.json';
import { TERRAIN_MAT } from '@shared/constants';
import type { TypedEventBus } from '@shared/events';
import type {
  ElementType,
  ElementalReactionType,
  StorySoundId,
  TeamId,
  WeaponId,
} from '@shared/types';
import { BgmSequencer } from './bgmSequencer';
import { SoundBank } from './soundBank';
import {
  type AudioBusName,
  type AudioConfigFile,
  type AudioEngineHost,
  type AudioMixerSettings,
  type BgmIntensity,
  type BgmTheme,
  type SubBusName,
  type UiSoundKind,
  type VocalBarkKind,
  type VoiceCreateOptions,
  type VoiceHandle,
  clamp01,
  safeDisconnectNode,
  safeStopSource,
  setAudioParamImmediate,
} from './types';

const AUDIO_CONFIG = rawAudioConfig as AudioConfigFile;

export const DEFAULT_AUDIO_STORAGE_KEY = 'fortress_ai_audio_settings_v1';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface AudioEngineOptions {
  context?: AudioContext;
  audioContextFactory?: () => AudioContext | null;
  storage?: StorageLike | null;
  storageKey?: string;
  autoUnlockListeners?: boolean;
  maxVoices?: number;
}

export interface AttachEventBusOptions {
  localTeam?: TeamId;
}

export interface AudioBusNodes {
  master: GainNode;
  sfx: GainNode;
  ambience: GainNode;
  music: GainNode;
  ui: GainNode;
}

export interface ActiveVoiceInfo {
  readonly id: number;
  readonly bus: SubBusName;
  readonly tag: string;
  readonly startedAt: number;
  readonly endsAt: number;
}

interface InternalVoiceRecord {
  id: number;
  bus: SubBusName;
  tag: string;
  startedAt: number;
  endsAt: number;
  stopped: boolean;
  stop: () => void;
}

function createDefaultMixerSettings(): AudioMixerSettings {
  return {
    master: clamp01(AUDIO_CONFIG.defaultVolumes.master),
    sfx: clamp01(AUDIO_CONFIG.defaultVolumes.sfx),
    ambience: clamp01(AUDIO_CONFIG.defaultVolumes.ambience),
    music: clamp01(AUDIO_CONFIG.defaultVolumes.music),
    ui: clamp01(AUDIO_CONFIG.defaultVolumes.ui),
    muted: false,
    busMuted: {
      sfx: false,
      ambience: false,
      music: false,
      ui: false,
    },
  };
}

function getSafeStorage(explicit?: StorageLike | null): StorageLike | null {
  if (explicit !== undefined) return explicit;
  try {
    const g = globalThis as unknown as { localStorage?: StorageLike };
    if (
      g.localStorage &&
      typeof g.localStorage.getItem === 'function' &&
      typeof g.localStorage.setItem === 'function'
    ) {
      return g.localStorage;
    }
  } catch {
    // Storage unavailable (Node, sandboxed iframe, or privacy mode)
  }
  return null;
}

function resolveAudioContextCtor(): (new () => AudioContext) | null {
  const g = globalThis as unknown as {
    AudioContext?: new () => AudioContext;
    webkitAudioContext?: new () => AudioContext;
    window?: {
      AudioContext?: new () => AudioContext;
      webkitAudioContext?: new () => AudioContext;
    };
  };
  return (
    g.AudioContext ??
    g.webkitAudioContext ??
    g.window?.AudioContext ??
    g.window?.webkitAudioContext ??
    null
  );
}

function createDeterministicPrng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class AudioEngine implements AudioEngineHost {
  public readonly soundBank: SoundBank;
  public readonly bgm: BgmSequencer;

  private readonly storage: StorageLike | null;
  private readonly storageKey: string;
  private readonly audioContextFactory?: () => AudioContext | null;
  private readonly maxVoices: number;

  private settings: AudioMixerSettings;
  private ctx: AudioContext | null = null;
  private ownsContext = false;
  private buses: AudioBusNodes | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private unlocked = false;
  private disposed = false;

  private whiteNoiseBuffer: AudioBuffer | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;

  private nextVoiceId = 1;
  private activeVoices = new Map<number, InternalVoiceRecord>();
  private stolenVoiceCount = 0;
  private totalVoicesCreated = 0;

  private unlockListenerCleanup: (() => void) | null = null;
  private impactListeners = new Set<() => void>();
  private settingsListeners = new Set<(settings: AudioMixerSettings) => void>();
  private activeStorySoundPack: StorySoundId | null = null;

  constructor(options: AudioEngineOptions = {}) {
    this.storage = getSafeStorage(options.storage);
    this.storageKey = options.storageKey ?? DEFAULT_AUDIO_STORAGE_KEY;
    this.audioContextFactory = options.audioContextFactory;
    this.maxVoices = Math.max(1, Math.floor(options.maxVoices ?? AUDIO_CONFIG.maxVoices));
    this.settings = this.loadPersistedSettings();

    this.soundBank = new SoundBank(this);
    this.bgm = new BgmSequencer(this, AUDIO_CONFIG.bgmTempos.intenseMultiplier);

    if (options.context) {
      this.attachContext(options.context, false);
    } else {
      this.ensureContext();
    }

    if (options.autoUnlockListeners !== false) {
      this.installAutoUnlockListeners();
    }
  }

  public ensureContext(): AudioContext | null {
    if (this.disposed) return null;
    if (this.ctx) return this.ctx;

    try {
      let created: AudioContext | null = null;
      if (this.audioContextFactory) {
        created = this.audioContextFactory();
      } else {
        const Ctor = resolveAudioContextCtor();
        if (Ctor) {
          created = new Ctor();
        }
      }
      if (created) {
        this.attachContext(created, true);
      }
    } catch {
      // Headless or audio-hardware-absent environment: safely stay in no-op mode
      this.ctx = null;
    }

    return this.ctx;
  }

  public async unlock(): Promise<boolean> {
    if (this.disposed) return false;
    const ctx = this.ensureContext();
    if (!ctx) {
      return false;
    }

    try {
      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        await Promise.resolve(ctx.resume());
      }
      this.unlocked = ctx.state !== 'closed';
      if (this.unlocked) {
        this.removeAutoUnlockListeners();
      }
      return this.unlocked;
    } catch {
      return false;
    }
  }

  public isUnlocked(): boolean {
    if (!this.ctx) return false;
    return this.unlocked || this.ctx.state === 'running';
  }

  public isHeadless(): boolean {
    return this.ctx === null;
  }

  public getContext(): AudioContext | null {
    return this.ctx;
  }

  public getBus(bus: AudioBusName): GainNode | null {
    if (!this.buses) return null;
    return this.buses[bus];
  }

  public getBuses(): Readonly<AudioBusNodes> | null {
    return this.buses;
  }

  public getCompressor(): DynamicsCompressorNode | null {
    return this.compressor;
  }

  public getMaxVoices(): number {
    return this.maxVoices;
  }

  public getActiveVoiceCount(): number {
    this.pruneExpiredVoices();
    return this.activeVoices.size;
  }

  public getActiveVoices(): ActiveVoiceInfo[] {
    this.pruneExpiredVoices();
    return [...this.activeVoices.values()].map((v) => ({
      id: v.id,
      bus: v.bus,
      tag: v.tag,
      startedAt: v.startedAt,
      endsAt: v.endsAt,
    }));
  }

  public getStolenVoiceCount(): number {
    return this.stolenVoiceCount;
  }

  public getTotalVoicesCreated(): number {
    return this.totalVoicesCreated;
  }

  public subscribeCombatImpact(callback: () => void): () => void {
    this.impactListeners.add(callback);
    return () => {
      this.impactListeners.delete(callback);
    };
  }

  public subscribeSettings(callback: (settings: AudioMixerSettings) => void): () => void {
    this.settingsListeners.add(callback);
    return () => {
      this.settingsListeners.delete(callback);
    };
  }

  public notifyCombatImpact(): void {
    for (const cb of this.impactListeners) {
      try {
        cb();
      } catch {
        // Ignore subscriber error
      }
    }
  }

  public getSettings(): AudioMixerSettings {
    return {
      master: this.settings.master,
      sfx: this.settings.sfx,
      ambience: this.settings.ambience,
      music: this.settings.music,
      ui: this.settings.ui,
      muted: this.settings.muted,
      busMuted: { ...this.settings.busMuted },
    };
  }

  public setVolume(bus: AudioBusName, volume: number): void {
    this.settings[bus] = clamp01(volume);
    this.applyMixerGains();
    this.persistSettings();
  }

  public setMuted(muted: boolean): void {
    this.settings.muted = Boolean(muted);
    this.applyMixerGains();
    this.persistSettings();
  }

  public setBusMuted(bus: SubBusName, muted: boolean): void {
    this.settings.busMuted[bus] = Boolean(muted);
    this.applyMixerGains();
    this.persistSettings();
  }

  public updateSettings(partial: Partial<Omit<AudioMixerSettings, 'busMuted'>> & {
    busMuted?: Partial<AudioMixerSettings['busMuted']>;
  }): void {
    if (partial.master !== undefined) this.settings.master = clamp01(partial.master);
    if (partial.sfx !== undefined) this.settings.sfx = clamp01(partial.sfx);
    if (partial.ambience !== undefined) this.settings.ambience = clamp01(partial.ambience);
    if (partial.music !== undefined) this.settings.music = clamp01(partial.music);
    if (partial.ui !== undefined) this.settings.ui = clamp01(partial.ui);
    if (partial.muted !== undefined) this.settings.muted = Boolean(partial.muted);
    if (partial.busMuted) {
      if (partial.busMuted.sfx !== undefined) this.settings.busMuted.sfx = Boolean(partial.busMuted.sfx);
      if (partial.busMuted.ambience !== undefined) {
        this.settings.busMuted.ambience = Boolean(partial.busMuted.ambience);
      }
      if (partial.busMuted.music !== undefined) {
        this.settings.busMuted.music = Boolean(partial.busMuted.music);
      }
      if (partial.busMuted.ui !== undefined) this.settings.busMuted.ui = Boolean(partial.busMuted.ui);
    }

    this.applyMixerGains();
    this.persistSettings();
  }

  public resetSettings(): void {
    this.settings = createDefaultMixerSettings();
    this.applyMixerGains();
    this.persistSettings();
  }

  public createVoice(options: VoiceCreateOptions): VoiceHandle | null {
    if (this.disposed) return null;
    const ctx = this.ensureContext();
    if (!ctx || !this.buses) return null;

    const targetBus = this.buses[options.bus];
    if (!targetBus) return null;

    const now = Number.isFinite(ctx.currentTime) ? ctx.currentTime : 0;
    this.pruneExpiredVoices(now);

    while (this.activeVoices.size >= this.maxVoices) {
      const oldest = this.findOldestVoice();
      if (!oldest) break;
      oldest.stop();
      this.stolenVoiceCount += 1;
    }

    const durationSec = Math.max(0.02, Number.isFinite(options.durationSec) ? options.durationSec : 0.25);
    const id = this.nextVoiceId++;
    const endsAt = now + durationSec + 0.04;

    const output = ctx.createGain();
    setAudioParamImmediate(output.gain, clamp01(options.gain ?? 1), now);
    output.connect(targetBus);

    const sources: AudioScheduledSourceNode[] = [];
    const nodes: AudioNode[] = [output];
    let remainingSources = 0;

    const record: InternalVoiceRecord = {
      id,
      bus: options.bus,
      tag: options.tag,
      startedAt: now,
      endsAt,
      stopped: false,
      stop: () => {
        if (record.stopped) return;
        record.stopped = true;
        this.activeVoices.delete(id);

        const stopTime = Number.isFinite(ctx.currentTime) ? ctx.currentTime : now;
        try {
          if (typeof output.gain.cancelScheduledValues === 'function') {
            output.gain.cancelScheduledValues(stopTime);
          }
          output.gain.value = 0;
          if (typeof output.gain.setValueAtTime === 'function') {
            output.gain.setValueAtTime(0, stopTime);
          }
        } catch {
          // Ignore mocked param error
        }

        for (const src of sources) {
          safeStopSource(src);
          safeDisconnectNode(src);
        }
        for (const node of nodes) {
          safeDisconnectNode(node);
        }
      },
    };

    this.activeVoices.set(id, record);
    this.totalVoicesCreated += 1;

    const handle: VoiceHandle = {
      id,
      bus: options.bus,
      tag: options.tag,
      ctx,
      output,
      now,
      endsAt,
      trackSource: (source: AudioScheduledSourceNode) => {
        if (record.stopped) {
          safeStopSource(source);
          safeDisconnectNode(source);
          return;
        }
        sources.push(source);
        remainingSources += 1;

        const onEnded = () => {
          remainingSources -= 1;
          safeDisconnectNode(source);
          if (remainingSources <= 0 && !record.stopped) {
            record.stopped = true;
            this.activeVoices.delete(id);
            for (const node of nodes) {
              safeDisconnectNode(node);
            }
          }
        };

        try {
          source.onended = onEnded;
        } catch {
          // Ignore mocks with non-writable onended
        }
      },
      trackNode: (node: AudioNode) => {
        if (record.stopped) {
          safeDisconnectNode(node);
          return;
        }
        nodes.push(node);
      },
      stop: record.stop,
    };

    return handle;
  }

  public stopAllVoices(): void {
    for (const voice of [...this.activeVoices.values()]) {
      voice.stop();
    }
    this.activeVoices.clear();
  }

  public getWhiteNoiseBuffer(): AudioBuffer | null {
    if (this.whiteNoiseBuffer) return this.whiteNoiseBuffer;
    const ctx = this.ensureContext();
    if (!ctx || typeof ctx.createBuffer !== 'function') return null;

    try {
      const sampleRate = Number.isFinite(ctx.sampleRate) && ctx.sampleRate > 0 ? ctx.sampleRate : 44100;
      const length = Math.min(sampleRate * 2, 96000);
      const buffer = ctx.createBuffer(1, length, sampleRate);
      if (typeof buffer.getChannelData === 'function') {
        const data = buffer.getChannelData(0);
        const rand = createDeterministicPrng(0x5f3759df);
        for (let i = 0; i < data.length; i += 1) {
          data[i] = rand() * 2 - 1;
        }
      }
      this.whiteNoiseBuffer = buffer;
      return buffer;
    } catch {
      return null;
    }
  }

  public getPinkNoiseBuffer(): AudioBuffer | null {
    if (this.pinkNoiseBuffer) return this.pinkNoiseBuffer;
    const ctx = this.ensureContext();
    if (!ctx || typeof ctx.createBuffer !== 'function') return null;

    try {
      const sampleRate = Number.isFinite(ctx.sampleRate) && ctx.sampleRate > 0 ? ctx.sampleRate : 44100;
      const length = Math.min(sampleRate * 2, 96000);
      const buffer = ctx.createBuffer(1, length, sampleRate);
      if (typeof buffer.getChannelData === 'function') {
        const data = buffer.getChannelData(0);
        const rand = createDeterministicPrng(0x9e3779b9);
        let b0 = 0;
        let b1 = 0;
        let b2 = 0;
        let b3 = 0;
        let b4 = 0;
        let b5 = 0;
        let b6 = 0;
        for (let i = 0; i < data.length; i += 1) {
          const white = rand() * 2 - 1;
          b0 = 0.99886 * b0 + white * 0.0555179;
          b1 = 0.99332 * b1 + white * 0.0750759;
          b2 = 0.969 * b2 + white * 0.153852;
          b3 = 0.8665 * b3 + white * 0.3104856;
          b4 = 0.55 * b4 + white * 0.5329522;
          b5 = -0.7616 * b5 - white * 0.016898;
          const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
          b6 = white * 0.115926;
          data[i] = Math.max(-1, Math.min(1, pink));
        }
      }
      this.pinkNoiseBuffer = buffer;
      return buffer;
    } catch {
      return null;
    }
  }

  public attachEventBus(bus: TypedEventBus, options: AttachEventBusOptions = {}): () => void {
    const unsubscribers: Array<() => void> = [];

    unsubscribers.push(
      bus.on('PROJECTILE_FIRED', (e) => {
        this.soundBank.playCannonFire(e.weaponId, e.isUltimate);
        if (
          this.activeStorySoundPack === 'sfx_thunder_cannon' ||
          this.activeStorySoundPack === 'sfx_arcane_chime'
        ) {
          this.soundBank.playStorySound(this.activeStorySoundPack);
        }
        this.notifyCombatImpact();
      }),
    );

    unsubscribers.push(
      bus.on('PROJECTILE_IMPACT', (e) => {
        this.soundBank.playImpact(e.hitMaterial, e.radius, e.element);
        if (this.activeStorySoundPack === 'sfx_glacial_crack') {
          this.soundBank.playStorySound('sfx_glacial_crack');
        }
        this.notifyCombatImpact();
      }),
    );

    unsubscribers.push(
      bus.on('ELEMENT_TRIGGERED', (e) => {
        this.soundBank.playElementalReaction(e.reaction);
      }),
    );

    unsubscribers.push(
      bus.on('UNIT_DAMAGED', () => {
        this.soundBank.playVocalBark('hurt');
      }),
    );

    unsubscribers.push(
      bus.on('UNIT_FELL', (e) => {
        if (e.reason === 'water') {
          this.soundBank.playImpact(TERRAIN_MAT.WATER_HAZARD, 72, 'physical');
        } else if (e.reason === 'lava') {
          this.soundBank.playImpact(TERRAIN_MAT.LAVA_HAZARD, 78, 'fire');
        } else {
          this.soundBank.playImpact(TERRAIN_MAT.SOIL, 52, 'physical');
        }
        if (e.ko || e.damage > 0) {
          this.soundBank.playVocalBark('hurt');
        }
      }),
    );

    unsubscribers.push(
      bus.on('ULTIMATE_TRIGGERED', () => {
        this.soundBank.playVocalBark('ult');
        this.soundBank.playUltimateActivation();
        if (this.activeStorySoundPack === 'sfx_dragon_roar') {
          this.soundBank.playStorySound('sfx_dragon_roar');
        }
      }),
    );

    unsubscribers.push(
      bus.on('TURN_STARTED', (e) => {
        this.soundBank.playUiSound('turn_start');
        if (this.activeStorySoundPack === 'horn_war_rally' && e.turnNumber <= 2) {
          this.soundBank.playStorySound('horn_war_rally');
        }
        this.bgm.setWindAmbience(e.wind);
        if (e.suddenDeath) {
          this.bgm.setIntensity('intense');
        }
      }),
    );

    unsubscribers.push(
      bus.on('WIND_CHANGED', (e) => {
        this.bgm.setWindAmbience(e.wind);
      }),
    );

    unsubscribers.push(
      bus.on('BOSS_PHASE_CHANGED', () => {
        this.bgm.setIntensity('intense');
        this.soundBank.playBossPhaseRoar();
        this.soundBank.playVocalBark('ult');
      }),
    );

    unsubscribers.push(
      bus.on('SUDDEN_DEATH_STARTED', () => {
        this.bgm.setIntensity('intense');
        this.soundBank.playSuddenDeathAlarm();
      }),
    );

    unsubscribers.push(
      bus.on('MATCH_ENDED', (e) => {
        this.bgm.setIntensity('normal');
        const isVictory =
          e.winnerTeam !== 'draw' &&
          (options.localTeam === undefined || e.winnerTeam === options.localTeam);
        if (isVictory) {
          if (
            this.activeStorySoundPack === 'fanfare_valkyrie_choir' ||
            this.activeStorySoundPack === 'fanfare_sovereign_coronation'
          ) {
            this.soundBank.playStorySound(this.activeStorySoundPack);
          } else {
            this.soundBank.playUiSound('victory');
          }
          this.soundBank.playVocalBark('victory');
        } else {
          this.soundBank.playUiSound('defeat');
        }
      }),
    );

    unsubscribers.push(
      bus.on('COSMETIC_PURCHASED', () => {
        this.soundBank.playUiSound('purchase');
      }),
    );

    unsubscribers.push(
      bus.on('QUEST_COMPLETED', () => {
        this.soundBank.playUiSound('quest_claim');
      }),
    );

    unsubscribers.push(
      bus.on('EMOTE_SENT', () => {
        this.soundBank.playVocalBark('emote');
      }),
    );

    return () => {
      for (const unsub of unsubscribers) {
        unsub();
      }
    };
  }

  // Convenience proxies for ergonomic calls from UI / game loop
  public playCannonFire(weaponId: WeaponId, isUltimate = false): void {
    this.soundBank.playCannonFire(weaponId, isUltimate);
    this.notifyCombatImpact();
  }

  public playChargeTick(power0to100: number, hitPreviousMemory = false): void {
    this.soundBank.playChargeTick(power0to100, hitPreviousMemory);
  }

  public playProjectileWhoosh(speedRatio: number): void {
    this.soundBank.playProjectileWhoosh(speedRatio);
  }

  public playImpact(materialCode: number, radius: number, element: ElementType = 'physical'): void {
    this.soundBank.playImpact(materialCode, radius, element);
    this.notifyCombatImpact();
  }

  public playElementalReaction(reaction: ElementalReactionType): void {
    this.soundBank.playElementalReaction(reaction);
  }

  public playVocalBark(kind: VocalBarkKind): void {
    this.soundBank.playVocalBark(kind);
  }

  public playUiSound(kind: UiSoundKind): void {
    this.soundBank.playUiSound(kind);
  }

  public playStorySound(soundId: StorySoundId): void {
    this.soundBank.playStorySound(soundId);
  }

  public setActiveStorySoundPack(soundId: StorySoundId | null): void {
    this.activeStorySoundPack = soundId;
  }

  public getActiveStorySoundPack(): StorySoundId | null {
    return this.activeStorySoundPack;
  }

  public startBgm(theme: BgmTheme): void {
    this.bgm.start(theme);
  }

  public stopBgm(): void {
    this.bgm.stop();
  }

  public setBgmIntensity(intensity: BgmIntensity): void {
    this.bgm.setIntensity(intensity);
  }

  public setWindAmbience(windStrength: number): void {
    this.bgm.setWindAmbience(windStrength);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.removeAutoUnlockListeners();
    this.bgm.stop();
    this.stopAllVoices();

    if (this.buses) {
      safeDisconnectNode(this.buses.sfx);
      safeDisconnectNode(this.buses.ambience);
      safeDisconnectNode(this.buses.music);
      safeDisconnectNode(this.buses.ui);
      safeDisconnectNode(this.buses.master);
      this.buses = null;
    }
    if (this.compressor) {
      safeDisconnectNode(this.compressor);
      this.compressor = null;
    }

    if (this.ctx && this.ownsContext && typeof this.ctx.close === 'function') {
      try {
        void Promise.resolve(this.ctx.close()).catch(() => undefined);
      } catch {
        // Ignore close errors
      }
    }

    this.ctx = null;
    this.whiteNoiseBuffer = null;
    this.pinkNoiseBuffer = null;
    this.unlocked = false;
  }

  private attachContext(ctx: AudioContext, owns: boolean): void {
    this.ctx = ctx;
    this.ownsContext = owns;
    this.unlocked = ctx.state === 'running';

    const master = ctx.createGain();
    const sfx = ctx.createGain();
    const ambience = ctx.createGain();
    const music = ctx.createGain();
    const ui = ctx.createGain();
    const compressor = ctx.createDynamicsCompressor();

    const now = Number.isFinite(ctx.currentTime) ? ctx.currentTime : 0;
    setAudioParamImmediate(compressor.threshold, AUDIO_CONFIG.compressor.threshold, now);
    setAudioParamImmediate(compressor.knee, AUDIO_CONFIG.compressor.knee, now);
    setAudioParamImmediate(compressor.ratio, AUDIO_CONFIG.compressor.ratio, now);
    setAudioParamImmediate(compressor.attack, AUDIO_CONFIG.compressor.attack, now);
    setAudioParamImmediate(compressor.release, AUDIO_CONFIG.compressor.release, now);

    // Multi-bus WebAudio routing graph:
    // sfxBus / ambienceBus / musicBus / uiBus -> masterGain -> compressor -> destination
    sfx.connect(master);
    ambience.connect(master);
    music.connect(master);
    ui.connect(master);
    master.connect(compressor);
    compressor.connect(ctx.destination);

    this.buses = { master, sfx, ambience, music, ui };
    this.compressor = compressor;
    this.applyMixerGains();
  }

  private applyMixerGains(): void {
    const masterLevel = this.settings.muted ? 0 : this.settings.master;
    const sfxLevel = this.settings.busMuted.sfx ? 0 : this.settings.sfx;
    const ambienceLevel = this.settings.busMuted.ambience ? 0 : this.settings.ambience;
    const musicLevel = this.settings.busMuted.music ? 0 : this.settings.music;
    const uiLevel = this.settings.busMuted.ui ? 0 : this.settings.ui;

    if (this.buses && this.ctx) {
      const now = Number.isFinite(this.ctx.currentTime) ? this.ctx.currentTime : 0;
      setAudioParamImmediate(this.buses.master.gain, masterLevel, now);
      setAudioParamImmediate(this.buses.sfx.gain, sfxLevel, now);
      setAudioParamImmediate(this.buses.ambience.gain, ambienceLevel, now);
      setAudioParamImmediate(this.buses.music.gain, musicLevel, now);
      setAudioParamImmediate(this.buses.ui.gain, uiLevel, now);
    }

    const snapshot = this.getSettings();
    for (const cb of this.settingsListeners) {
      try {
        cb(snapshot);
      } catch {
        // Ignore listener errors
      }
    }
  }

  private pruneExpiredVoices(currentTime?: number): void {
    if (this.activeVoices.size === 0) return;
    const now =
      currentTime ??
      (this.ctx && Number.isFinite(this.ctx.currentTime) ? this.ctx.currentTime : 0);

    for (const voice of [...this.activeVoices.values()]) {
      if (voice.endsAt <= now) {
        voice.stop();
      }
    }
  }

  private findOldestVoice(): InternalVoiceRecord | null {
    let oldest: InternalVoiceRecord | null = null;
    for (const voice of this.activeVoices.values()) {
      if (
        !oldest ||
        voice.startedAt < oldest.startedAt ||
        (voice.startedAt === oldest.startedAt && voice.id < oldest.id)
      ) {
        oldest = voice;
      }
    }
    return oldest;
  }

  private loadPersistedSettings(): AudioMixerSettings {
    const defaults = createDefaultMixerSettings();
    if (!this.storage) return defaults;

    try {
      const raw = this.storage.getItem(this.storageKey);
      if (!raw) return defaults;
      const parsed = JSON.parse(raw) as Partial<AudioMixerSettings> | null;
      if (!parsed || typeof parsed !== 'object') return defaults;

      return {
        master: typeof parsed.master === 'number' ? clamp01(parsed.master) : defaults.master,
        sfx: typeof parsed.sfx === 'number' ? clamp01(parsed.sfx) : defaults.sfx,
        ambience:
          typeof parsed.ambience === 'number' ? clamp01(parsed.ambience) : defaults.ambience,
        music: typeof parsed.music === 'number' ? clamp01(parsed.music) : defaults.music,
        ui: typeof parsed.ui === 'number' ? clamp01(parsed.ui) : defaults.ui,
        muted: typeof parsed.muted === 'boolean' ? parsed.muted : defaults.muted,
        busMuted: {
          sfx:
            typeof parsed.busMuted?.sfx === 'boolean'
              ? parsed.busMuted.sfx
              : defaults.busMuted.sfx,
          ambience:
            typeof parsed.busMuted?.ambience === 'boolean'
              ? parsed.busMuted.ambience
              : defaults.busMuted.ambience,
          music:
            typeof parsed.busMuted?.music === 'boolean'
              ? parsed.busMuted.music
              : defaults.busMuted.music,
          ui:
            typeof parsed.busMuted?.ui === 'boolean'
              ? parsed.busMuted.ui
              : defaults.busMuted.ui,
        },
      };
    } catch {
      return defaults;
    }
  }

  private persistSettings(): void {
    if (!this.storage) return;
    try {
      this.storage.setItem(this.storageKey, JSON.stringify(this.settings));
    } catch {
      // Ignore storage quota / security errors
    }
  }

  private installAutoUnlockListeners(): void {
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') {
      return;
    }

    const events: Array<keyof WindowEventMap> = ['pointerdown', 'keydown', 'touchstart', 'click'];
    const onGesture = () => {
      void this.unlock();
    };

    for (const eventName of events) {
      window.addEventListener(eventName, onGesture, { passive: true });
    }

    this.unlockListenerCleanup = () => {
      for (const eventName of events) {
        window.removeEventListener(eventName, onGesture);
      }
    };
  }

  private removeAutoUnlockListeners(): void {
    if (this.unlockListenerCleanup) {
      this.unlockListenerCleanup();
      this.unlockListenerCleanup = null;
    }
  }
}
