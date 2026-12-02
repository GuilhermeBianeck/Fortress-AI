import rawAudioConfig from '@config/audio.json';
import {
  type AudioConfigFile,
  type AudioEngineHost,
  type BgmIntensity,
  type BgmTheme,
  safeDisconnectNode,
  safeExpTarget,
  safeStopSource,
  setAudioParamImmediate,
} from './types';

const AUDIO_CONFIG = rawAudioConfig as AudioConfigFile;

export interface BgmThemePattern {
  readonly theme: BgmTheme;
  readonly baseBpm: number;
  readonly scaleName: string;
  /** MIDI note numbers for the scale */
  readonly scaleMidi: readonly number[];
  /** 16-step 8th-note bassline (MIDI note or null for rest) */
  readonly bassPattern: readonly (number | null)[];
  /** 16-step 8th-note arpeggio motif (MIDI note or null for rest) */
  readonly arpPattern: readonly (number | null)[];
  /** 16-step 8th-note intense lead motif activated in 'intense' mode */
  readonly intenseLeadPattern: readonly (number | null)[];
  readonly bassWave: OscillatorType;
  readonly arpWave: OscillatorType;
  readonly leadWave: OscillatorType;
}

const MENU_BASE_BPM = 96;

export const BGM_THEME_PATTERNS: Readonly<Record<BgmTheme, BgmThemePattern>> = {
  menu: {
    theme: 'menu',
    baseBpm: MENU_BASE_BPM,
    scaleName: 'C Major',
    scaleMidi: [60, 62, 64, 65, 67, 69, 71, 72],
    bassPattern: [48, null, 48, null, 45, null, 45, null, 41, null, 43, null, 48, null, 43, null],
    arpPattern: [60, 64, 67, 72, 69, 64, 67, 71, 65, 69, 72, 67, 64, 67, 72, 74],
    intenseLeadPattern: [72, null, 76, 79, 81, null, 79, 76, 77, null, 79, 76, 72, 74, 76, null],
    bassWave: 'triangle',
    arpWave: 'sine',
    leadWave: 'triangle',
  },
  sky: {
    theme: 'sky',
    baseBpm: AUDIO_CONFIG.bgmTempos.sky,
    scaleName: 'D Lydian',
    scaleMidi: [62, 64, 66, 68, 69, 71, 73, 74],
    bassPattern: [50, null, 57, null, 50, null, 54, null, 47, null, 54, null, 49, null, 52, null],
    arpPattern: [62, 66, 69, 74, 68, 69, 73, 74, 64, 68, 71, 74, 66, 69, 73, 76],
    intenseLeadPattern: [74, 78, 81, null, 80, 81, 86, null, 81, 78, 76, 74, 78, 81, 85, 86],
    bassWave: 'triangle',
    arpWave: 'sine',
    leadWave: 'triangle',
  },
  citadel: {
    theme: 'citadel',
    baseBpm: AUDIO_CONFIG.bgmTempos.citadel,
    scaleName: 'A Dorian',
    scaleMidi: [57, 59, 60, 62, 64, 66, 67, 69],
    bassPattern: [45, null, 45, 52, 48, null, 47, null, 43, null, 45, 48, 50, null, 52, null],
    arpPattern: [57, 60, 64, 69, 66, 64, 60, 62, 59, 62, 67, 64, 60, 64, 67, 69],
    intenseLeadPattern: [69, null, 72, 76, 74, 72, 69, null, 71, 74, 76, 79, 76, 74, 72, 69],
    bassWave: 'triangle',
    arpWave: 'triangle',
    leadWave: 'sawtooth',
  },
  cavern: {
    theme: 'cavern',
    baseBpm: AUDIO_CONFIG.bgmTempos.cavern,
    scaleName: 'E Phrygian',
    scaleMidi: [52, 53, 55, 57, 59, 60, 62, 64],
    bassPattern: [40, 40, null, 41, 40, null, 43, null, 40, 40, null, 45, 43, null, 41, null],
    arpPattern: [52, 53, 59, 60, 59, 55, 53, 52, 55, 57, 60, 64, 60, 59, 53, 52],
    intenseLeadPattern: [64, 65, null, 71, 72, 71, 67, 65, 64, 67, 71, 72, 76, 72, 71, 65],
    bassWave: 'sawtooth',
    arpWave: 'triangle',
    leadWave: 'sawtooth',
  },
  canyon: {
    theme: 'canyon',
    baseBpm: AUDIO_CONFIG.bgmTempos.canyon,
    scaleName: 'G Mixolydian',
    scaleMidi: [55, 57, 59, 60, 62, 64, 65, 67],
    bassPattern: [43, null, 43, 50, 48, null, 45, 43, 43, null, 46, 50, 45, null, 48, 50],
    arpPattern: [55, 59, 62, 65, 67, 65, 62, 59, 60, 64, 67, 65, 62, 60, 59, 62],
    intenseLeadPattern: [67, 71, 74, null, 77, 74, 71, 67, 72, 74, 77, 79, 77, 74, 71, 74],
    bassWave: 'triangle',
    arpWave: 'triangle',
    leadWave: 'square',
  },
  fortress: {
    theme: 'fortress',
    baseBpm: AUDIO_CONFIG.bgmTempos.fortress,
    scaleName: 'C Minor',
    scaleMidi: [60, 62, 63, 65, 67, 68, 70, 72],
    bassPattern: [48, null, 48, 48, 44, null, 46, null, 48, null, 43, 46, 44, null, 43, 46],
    arpPattern: [60, 63, 67, 72, 70, 67, 63, 62, 60, 65, 68, 72, 70, 68, 67, 63],
    intenseLeadPattern: [72, 75, 79, null, 80, 79, 75, 74, 72, 77, 80, 79, 75, 74, 72, 79],
    bassWave: 'sawtooth',
    arpWave: 'triangle',
    leadWave: 'sawtooth',
  },
};

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

interface WindAmbienceGraph {
  source: AudioBufferSourceNode;
  filter: BiquadFilterNode;
  lfo: OscillatorNode;
  lfoGain: GainNode;
  gain: GainNode;
}

export class BgmSequencer {
  private readonly host: AudioEngineHost;
  private readonly intenseMultiplier: number;
  private currentTheme: BgmTheme | null = null;
  private intensity: BgmIntensity = 'normal';
  private playing = false;
  private stepIndex = 0;
  private stepTimer: ReturnType<typeof setInterval> | null = null;
  private windStrength = 0;
  private windGraph: WindAmbienceGraph | null = null;
  private activeSources = new Set<AudioScheduledSourceNode>();
  private activeNodes = new Set<AudioNode>();

  constructor(host: AudioEngineHost, intenseMultiplier = AUDIO_CONFIG.bgmTempos.intenseMultiplier) {
    this.host = host;
    this.intenseMultiplier = intenseMultiplier;
  }

  public start(theme: BgmTheme): void {
    const switching = this.playing && this.currentTheme === theme;
    this.clearStepTimer();
    this.currentTheme = theme;
    this.playing = true;
    if (!switching) {
      this.stepIndex = 0;
    }

    this.ensureWindBed();
    this.applyWindParameters();
    this.scheduleLoop();
  }

  public stop(): void {
    this.clearStepTimer();
    this.playing = false;
    this.stopActiveMusicNodes();
    this.teardownWindBed();
  }

  public setIntensity(intensity: BgmIntensity): void {
    if (this.intensity === intensity) return;
    this.intensity = intensity;
    if (this.playing) {
      this.clearStepTimer();
      this.scheduleLoop();
    }
  }

  public setWindAmbience(windStrength: number): void {
    const safeWind = Number.isFinite(windStrength) ? Math.max(-10, Math.min(10, windStrength)) : 0;
    this.windStrength = safeWind;
    if (this.playing) {
      this.ensureWindBed();
    }
    this.applyWindParameters();
  }

  public isPlaying(): boolean {
    return this.playing;
  }

  public getCurrentTheme(): BgmTheme | null {
    return this.currentTheme;
  }

  public getIntensity(): BgmIntensity {
    return this.intensity;
  }

  public getWindStrength(): number {
    return this.windStrength;
  }

  public getStepIndex(): number {
    return this.stepIndex;
  }

  public getBaseTempo(theme: BgmTheme | null = this.currentTheme): number {
    const resolved = theme ?? 'menu';
    return BGM_THEME_PATTERNS[resolved].baseBpm;
  }

  public getCurrentTempo(): number {
    const base = this.getBaseTempo();
    return this.intensity === 'intense' ? base * this.intenseMultiplier : base;
  }

  public getStepIntervalMs(): number {
    // 8th-note steps (2 steps per quarter-note beat)
    const bpm = Math.max(40, this.getCurrentTempo());
    return Math.round(60_000 / bpm / 2);
  }

  public getThemePattern(theme: BgmTheme): BgmThemePattern {
    return BGM_THEME_PATTERNS[theme];
  }

  /**
   * Executes one sequencer step immediately (invoked by internal timer and also usable in tests).
   */
  public triggerStep(): void {
    if (!this.playing || !this.currentTheme) return;
    const pattern = BGM_THEME_PATTERNS[this.currentTheme];
    const step = this.stepIndex % 16;
    this.stepIndex = (this.stepIndex + 1) % 16;

    const ctx = this.host.getContext();
    const musicBus = this.host.getBus('music');
    if (!ctx || !musicBus) return;

    const stepDurSec = Math.max(0.08, this.getStepIntervalMs() / 1000);
    const now = ctx.currentTime;

    // 1. Bassline voice
    const bassNote = pattern.bassPattern[step];
    if (bassNote !== null) {
      this.playMusicTone(
        ctx,
        musicBus,
        pattern.bassWave,
        midiToHz(bassNote),
        now,
        stepDurSec * 1.35,
        0.18,
        520,
      );
    }

    // 2. Theme arpeggio voice
    const arpNote = pattern.arpPattern[step];
    if (arpNote !== null) {
      this.playMusicTone(
        ctx,
        musicBus,
        pattern.arpWave,
        midiToHz(arpNote),
        now,
        stepDurSec * 0.88,
        0.1,
        2400,
      );
    }

    // 3. Intense mode: driving percussion + high-energy lead melody
    if (this.intensity === 'intense') {
      const leadNote = pattern.intenseLeadPattern[step];
      if (leadNote !== null) {
        this.playMusicTone(
          ctx,
          musicBus,
          pattern.leadWave,
          midiToHz(leadNote),
          now,
          stepDurSec * 0.85,
          0.11,
          3200,
        );
      }

      // Four-on-the-floor kick on steps 0, 4, 8, 12
      if (step % 4 === 0) {
        this.playPercussionKick(ctx, musicBus, now);
      }
      // Crisp snare/clap on backbeats 4 and 12, hats on odd steps
      if (step === 4 || step === 12) {
        this.playPercussionNoise(ctx, musicBus, now, 'bandpass', 1800, 0.09, 0.14);
      } else if (step % 2 === 1) {
        this.playPercussionNoise(ctx, musicBus, now, 'highpass', 5800, 0.04, 0.075);
      }
    }
  }

  private scheduleLoop(): void {
    this.clearStepTimer();
    if (!this.playing) return;
    // Play immediate downbeat when starting or shifting intensity, then step cleanly
    this.triggerStep();
    const intervalMs = this.getStepIntervalMs();
    this.stepTimer = setInterval(() => {
      this.triggerStep();
    }, intervalMs);
  }

  private clearStepTimer(): void {
    if (this.stepTimer !== null) {
      clearInterval(this.stepTimer);
      this.stepTimer = null;
    }
  }

  private playMusicTone(
    ctx: AudioContext,
    bus: GainNode,
    wave: OscillatorType,
    freq: number,
    now: number,
    durationSec: number,
    peakGain: number,
    cutoffHz: number,
  ): void {
    const osc = ctx.createOscillator();
    osc.type = wave;
    osc.frequency.setValueAtTime(safeExpTarget(freq), now);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(safeExpTarget(cutoffHz), now);
    filter.Q.setValueAtTime(1.1, now);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(peakGain, now + 0.014);
    env.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(filter);
    filter.connect(env);
    env.connect(bus);

    this.trackTemporaryNodes(osc, [filter, env]);
    osc.start(now);
    osc.stop(now + durationSec + 0.015);
  }

  private playPercussionKick(ctx: AudioContext, bus: GainNode, now: number): void {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(132, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.11);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.24, now + 0.005);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);

    osc.connect(env);
    env.connect(bus);

    this.trackTemporaryNodes(osc, [env]);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  private playPercussionNoise(
    ctx: AudioContext,
    bus: GainNode,
    now: number,
    filterType: BiquadFilterType,
    cutoffHz: number,
    durationSec: number,
    peakGain: number,
  ): void {
    const buffer = this.host.getWhiteNoiseBuffer();
    if (!buffer) return;

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(safeExpTarget(cutoffHz), now);
    filter.Q.setValueAtTime(1.5, now);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(peakGain, now + 0.004);
    env.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    src.connect(filter);
    filter.connect(env);
    env.connect(bus);

    this.trackTemporaryNodes(src, [filter, env]);
    src.start(now);
    src.stop(now + durationSec + 0.01);
  }

  private trackTemporaryNodes(source: AudioScheduledSourceNode, nodes: AudioNode[]): void {
    this.activeSources.add(source);
    for (const node of nodes) {
      this.activeNodes.add(node);
    }

    const cleanup = () => {
      this.activeSources.delete(source);
      safeDisconnectNode(source);
      for (const node of nodes) {
        this.activeNodes.delete(node);
        safeDisconnectNode(node);
      }
    };

    try {
      source.onended = cleanup;
    } catch {
      // Ignore mocked sources without settable onended
    }
  }

  private stopActiveMusicNodes(): void {
    for (const source of [...this.activeSources]) {
      safeStopSource(source);
      safeDisconnectNode(source);
    }
    this.activeSources.clear();

    for (const node of [...this.activeNodes]) {
      safeDisconnectNode(node);
    }
    this.activeNodes.clear();
  }

  private ensureWindBed(): void {
    if (this.windGraph) return;
    const ctx = this.host.ensureContext();
    const ambienceBus = this.host.getBus('ambience');
    const noiseBuffer = this.host.getPinkNoiseBuffer() ?? this.host.getWhiteNoiseBuffer();
    if (!ctx || !ambienceBus || !noiseBuffer) return;

    const now = ctx.currentTime;
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer;
    source.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(1.6, now);

    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(0.18, now);

    const lfoGain = ctx.createGain();
    lfoGain.gain.setValueAtTime(95, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.06, now);

    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(ambienceBus);

    source.start(now);
    lfo.start(now);

    this.windGraph = { source, filter, lfo, lfoGain, gain };
  }

  private applyWindParameters(): void {
    if (!this.windGraph) return;
    const ctx = this.host.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const norm = Math.min(1, Math.abs(this.windStrength) / 10);
    const cutoff = 220 + norm * 780;
    const level = 0.05 + norm * 0.28;
    const lfoRate = 0.14 + norm * 0.34;
    const lfoDepth = 65 + norm * 180;

    setAudioParamImmediate(this.windGraph.filter.frequency, cutoff, now);
    setAudioParamImmediate(this.windGraph.gain.gain, level, now);
    setAudioParamImmediate(this.windGraph.lfo.frequency, lfoRate, now);
    setAudioParamImmediate(this.windGraph.lfoGain.gain, lfoDepth, now);
  }

  private teardownWindBed(): void {
    if (!this.windGraph) return;
    safeStopSource(this.windGraph.source);
    safeStopSource(this.windGraph.lfo);
    safeDisconnectNode(this.windGraph.source);
    safeDisconnectNode(this.windGraph.lfo);
    safeDisconnectNode(this.windGraph.lfoGain);
    safeDisconnectNode(this.windGraph.filter);
    safeDisconnectNode(this.windGraph.gain);
    this.windGraph = null;
  }
}
