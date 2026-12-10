import type { MapId } from '@shared/types';

export type SubBusName = 'sfx' | 'ambience' | 'music' | 'ui';
export type AudioBusName = 'master' | SubBusName;

export interface AudioBusMuteFlags {
  sfx: boolean;
  ambience: boolean;
  music: boolean;
  ui: boolean;
}

export interface AudioMixerSettings {
  master: number;
  sfx: number;
  ambience: number;
  music: number;
  ui: number;
  muted: boolean;
  busMuted: AudioBusMuteFlags;
}

export interface AudioCompressorConfig {
  threshold: number;
  knee: number;
  ratio: number;
  attack: number;
  release: number;
}

export interface BgmTemposConfig {
  sky: number;
  citadel: number;
  cavern: number;
  canyon: number;
  fortress: number;
  intenseMultiplier: number;
}

export interface AudioConfigFile {
  maxVoices: number;
  defaultVolumes: {
    master: number;
    sfx: number;
    ambience: number;
    music: number;
    ui: number;
  };
  compressor: AudioCompressorConfig;
  bgmTempos: BgmTemposConfig;
}

export type BgmTheme = 'menu' | 'sky' | 'citadel' | 'cavern' | 'canyon' | 'fortress';
export type BgmIntensity = 'normal' | 'intense';

export type VocalBarkKind = 'hurt' | 'ult' | 'victory' | 'emote';

export type UiSoundKind =
  | 'click'
  | 'hover'
  | 'turn_start'
  | 'timer_tick'
  | 'purchase'
  | 'quest_claim'
  | 'victory'
  | 'defeat';

export interface VoiceCreateOptions {
  bus: SubBusName;
  tag: string;
  durationSec: number;
  gain?: number;
}

export interface VoiceHandle {
  readonly id: number;
  readonly bus: SubBusName;
  readonly tag: string;
  readonly ctx: AudioContext;
  readonly output: GainNode;
  readonly now: number;
  readonly endsAt: number;
  trackSource(source: AudioScheduledSourceNode): void;
  trackNode(node: AudioNode): void;
  stop(): void;
}

export interface AudioEngineHost {
  ensureContext(): AudioContext | null;
  getContext(): AudioContext | null;
  getBus(bus: AudioBusName): GainNode | null;
  createVoice(options: VoiceCreateOptions): VoiceHandle | null;
  getWhiteNoiseBuffer(): AudioBuffer | null;
  getPinkNoiseBuffer(): AudioBuffer | null;
}

export function mapIdToBgmTheme(mapId: MapId): BgmTheme {
  switch (mapId) {
    case 'floating_islands':
      return 'sky';
    case 'twin_towers':
      return 'citadel';
    case 'destructible_cavern':
      return 'cavern';
    case 'narrow_bridge':
      return 'canyon';
    case 'multi_tier_fortress':
      return 'fortress';
    case 'emerald_valley':
      return 'sky';
    case 'frostpeak_glacier':
      return 'citadel';
    case 'sunken_colosseum':
      return 'fortress';
    case 'obsidian_crater':
      return 'cavern';
    case 'bramble_hollow':
      return 'sky';
    case 'whispering_mire':
      return 'cavern';
    case 'shadow_spire':
      return 'canyon';
    case 'sovereign_citadel':
      return 'fortress';
    case 'north_pole_citadel':
      return 'citadel';
  }
}

export function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export function safeExpTarget(value: number): number {
  if (!Number.isFinite(value)) return 0.0001;
  return Math.max(0.0001, value);
}

export function setAudioParamImmediate(param: AudioParam, value: number, now: number): void {
  const safeValue = Number.isFinite(value) ? value : 0;
  try {
    if (typeof param.cancelScheduledValues === 'function') {
      param.cancelScheduledValues(now);
    }
    param.value = safeValue;
    if (typeof param.setValueAtTime === 'function') {
      param.setValueAtTime(safeValue, now);
    }
  } catch {
    try {
      param.value = safeValue;
    } catch {
      // Ignore mocked read-only param errors
    }
  }
}

export function safeStopSource(source: AudioScheduledSourceNode, when?: number): void {
  try {
    if (when !== undefined) {
      source.stop(when);
    } else {
      source.stop();
    }
  } catch {
    // Source may already have stopped or never started
  }
}

export function safeDisconnectNode(node: AudioNode): void {
  try {
    node.disconnect();
  } catch {
    // Node may already be disconnected
  }
}
