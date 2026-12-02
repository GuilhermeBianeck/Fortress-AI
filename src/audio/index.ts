import { AudioEngine, type AudioEngineOptions } from './audioEngine';

export {
  AudioEngine,
  DEFAULT_AUDIO_STORAGE_KEY,
  type ActiveVoiceInfo,
  type AttachEventBusOptions,
  type AudioBusNodes,
  type AudioEngineOptions,
  type StorageLike,
} from './audioEngine';

export { SoundBank } from './soundBank';

export {
  BGM_THEME_PATTERNS,
  BgmSequencer,
  type BgmThemePattern,
} from './bgmSequencer';

export {
  mapIdToBgmTheme,
  type AudioBusMuteFlags,
  type AudioBusName,
  type AudioCompressorConfig,
  type AudioConfigFile,
  type AudioEngineHost,
  type AudioMixerSettings,
  type BgmIntensity,
  type BgmTemposConfig,
  type BgmTheme,
  type SubBusName,
  type UiSoundKind,
  type VocalBarkKind,
  type VoiceCreateOptions,
  type VoiceHandle,
} from './types';

export { setMenuAmbience, disposeMenuAmbience } from './menuAmbience';
export { setThemeMusic, disposeThemeMusic } from './themeMusic';

let singletonEngine: AudioEngine | null = null;

export function getAudioEngine(options?: AudioEngineOptions): AudioEngine {
  if (!singletonEngine) {
    singletonEngine = new AudioEngine(options);
  }
  return singletonEngine;
}

export function resetAudioEngine(): void {
  if (singletonEngine) {
    singletonEngine.dispose();
    singletonEngine = null;
  }
}
