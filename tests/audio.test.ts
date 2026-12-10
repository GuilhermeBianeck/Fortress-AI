import { afterEach, describe, expect, it, vi } from 'vitest';
import audioConfig from '@config/audio.json';
import { TERRAIN_MAT } from '@shared/constants';
import { TypedEventBus } from '@shared/events';
import type { ElementType, ElementalReactionType, MapId, WeaponId } from '@shared/types';
import {
  AudioEngine,
  BGM_THEME_PATTERNS,
  getAudioEngine,
  mapIdToBgmTheme,
  resetAudioEngine,
  type BgmTheme,
  type StorageLike,
  type UiSoundKind,
  type VocalBarkKind,
} from '@audio/index';

// ============================================================================
// LIGHTWEIGHT RECORDING WEBAUDIO MOCK
// ============================================================================

class MockAudioParam {
  public value: number;
  public readonly events: Array<{ method: string; args: number[] }> = [];

  constructor(initial = 0) {
    this.value = initial;
  }

  public setValueAtTime(value: number, startTime: number): this {
    this.value = value;
    this.events.push({ method: 'setValueAtTime', args: [value, startTime] });
    return this;
  }

  public linearRampToValueAtTime(value: number, endTime: number): this {
    this.events.push({ method: 'linearRampToValueAtTime', args: [value, endTime] });
    return this;
  }

  public exponentialRampToValueAtTime(value: number, endTime: number): this {
    if (value <= 0) {
      throw new RangeError(`exponentialRampToValueAtTime target must be > 0, received ${value}`);
    }
    this.events.push({ method: 'exponentialRampToValueAtTime', args: [value, endTime] });
    return this;
  }

  public setTargetAtTime(target: number, startTime: number, timeConstant: number): this {
    this.value = target;
    this.events.push({ method: 'setTargetAtTime', args: [target, startTime, timeConstant] });
    return this;
  }

  public cancelScheduledValues(cancelTime: number): this {
    this.events.push({ method: 'cancelScheduledValues', args: [cancelTime] });
    return this;
  }
}

class MockAudioNode {
  public readonly kind: string;
  public readonly connections = new Set<unknown>();
  public disconnectCount = 0;

  constructor(kind: string) {
    this.kind = kind;
  }

  public connect(dest: unknown): unknown {
    this.connections.add(dest);
    return dest;
  }

  public disconnect(): void {
    this.disconnectCount += 1;
    this.connections.clear();
  }
}

class MockGainNode extends MockAudioNode {
  public readonly gain = new MockAudioParam(1);

  constructor() {
    super('GainNode');
  }
}

class MockDynamicsCompressorNode extends MockAudioNode {
  public readonly threshold = new MockAudioParam(-24);
  public readonly knee = new MockAudioParam(30);
  public readonly ratio = new MockAudioParam(12);
  public readonly attack = new MockAudioParam(0.003);
  public readonly release = new MockAudioParam(0.25);

  constructor() {
    super('DynamicsCompressorNode');
  }
}

class MockBiquadFilterNode extends MockAudioNode {
  public type: BiquadFilterType = 'lowpass';
  public readonly frequency = new MockAudioParam(350);
  public readonly Q = new MockAudioParam(1);
  public readonly gain = new MockAudioParam(0);

  constructor() {
    super('BiquadFilterNode');
  }
}

class MockScheduledSourceNode extends MockAudioNode {
  public started = false;
  public startTime: number | null = null;
  public stopCalls: Array<number | undefined> = [];
  public onended: (() => void) | null = null;

  public start(when?: number): void {
    this.started = true;
    this.startTime = when ?? 0;
  }

  public stop(when?: number): void {
    this.stopCalls.push(when);
  }

  public simulateEnded(): void {
    this.onended?.();
  }
}

class MockOscillatorNode extends MockScheduledSourceNode {
  public type: OscillatorType = 'sine';
  public readonly frequency = new MockAudioParam(440);
  public readonly detune = new MockAudioParam(0);

  constructor() {
    super('OscillatorNode');
  }
}

class MockAudioBuffer {
  public readonly numberOfChannels: number;
  public readonly length: number;
  public readonly sampleRate: number;
  private readonly channels: Float32Array[];

  constructor(numberOfChannels: number, length: number, sampleRate: number) {
    this.numberOfChannels = numberOfChannels;
    this.length = length;
    this.sampleRate = sampleRate;
    this.channels = Array.from({ length: numberOfChannels }, () => new Float32Array(length));
  }

  public getChannelData(channel: number): Float32Array {
    return this.channels[channel];
  }
}

class MockBufferSourceNode extends MockScheduledSourceNode {
  public buffer: MockAudioBuffer | null = null;
  public loop = false;

  constructor() {
    super('AudioBufferSourceNode');
  }
}

class MockAudioContext {
  public state: AudioContextState = 'suspended';
  public currentTime = 0;
  public sampleRate = 44100;
  public readonly destination = new MockAudioNode('AudioDestinationNode');

  public readonly gains: MockGainNode[] = [];
  public readonly compressors: MockDynamicsCompressorNode[] = [];
  public readonly oscillators: MockOscillatorNode[] = [];
  public readonly filters: MockBiquadFilterNode[] = [];
  public readonly bufferSources: MockBufferSourceNode[] = [];
  public readonly buffers: MockAudioBuffer[] = [];

  public resumeCalls = 0;
  public closeCalls = 0;

  public async resume(): Promise<void> {
    this.resumeCalls += 1;
    this.state = 'running';
  }

  public async close(): Promise<void> {
    this.closeCalls += 1;
    this.state = 'closed';
  }

  public createGain(): MockGainNode {
    const node = new MockGainNode();
    this.gains.push(node);
    return node;
  }

  public createDynamicsCompressor(): MockDynamicsCompressorNode {
    const node = new MockDynamicsCompressorNode();
    this.compressors.push(node);
    return node;
  }

  public createOscillator(): MockOscillatorNode {
    const node = new MockOscillatorNode();
    this.oscillators.push(node);
    return node;
  }

  public createBiquadFilter(): MockBiquadFilterNode {
    const node = new MockBiquadFilterNode();
    this.filters.push(node);
    return node;
  }

  public createBuffer(channels: number, length: number, sampleRate: number): MockAudioBuffer {
    const buffer = new MockAudioBuffer(channels, length, sampleRate);
    this.buffers.push(buffer);
    return buffer;
  }

  public createBufferSource(): MockBufferSourceNode {
    const node = new MockBufferSourceNode();
    this.bufferSources.push(node);
    return node;
  }

  public asAudioContext(): AudioContext {
    return this as unknown as AudioContext;
  }
}

class MemoryStorage implements StorageLike {
  public readonly map = new Map<string, string>();

  public getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }

  public setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
}

afterEach(() => {
  resetAudioEngine();
  vi.useRealTimers();
});

// ============================================================================
// TEST SUITES
// ============================================================================

describe('AudioEngine — Multi-Bus Routing, Mixer & Persistence', () => {
  it('wires all 5 buses through DynamicsCompressorNode to destination with config/audio.json defaults', () => {
    const mockCtx = new MockAudioContext();
    const engine = new AudioEngine({
      context: mockCtx.asAudioContext(),
      storage: null,
      autoUnlockListeners: false,
    });

    const buses = engine.getBuses();
    const compressor = engine.getCompressor() as unknown as MockDynamicsCompressorNode;

    expect(buses).not.toBeNull();
    expect(compressor).not.toBeNull();
    expect(mockCtx.gains).toHaveLength(5);
    expect(mockCtx.compressors).toHaveLength(1);

    const master = buses!.master as unknown as MockGainNode;
    const sfx = buses!.sfx as unknown as MockGainNode;
    const ambience = buses!.ambience as unknown as MockGainNode;
    const music = buses!.music as unknown as MockGainNode;
    const ui = buses!.ui as unknown as MockGainNode;

    // Verify exact multi-bus routing topology
    expect(sfx.connections.has(master)).toBe(true);
    expect(ambience.connections.has(master)).toBe(true);
    expect(music.connections.has(master)).toBe(true);
    expect(ui.connections.has(master)).toBe(true);
    expect(master.connections.has(compressor)).toBe(true);
    expect(compressor.connections.has(mockCtx.destination)).toBe(true);

    // Verify default volumes from config/audio.json
    expect(master.gain.value).toBeCloseTo(audioConfig.defaultVolumes.master, 6);
    expect(sfx.gain.value).toBeCloseTo(audioConfig.defaultVolumes.sfx, 6);
    expect(ambience.gain.value).toBeCloseTo(audioConfig.defaultVolumes.ambience, 6);
    expect(music.gain.value).toBeCloseTo(audioConfig.defaultVolumes.music, 6);
    expect(ui.gain.value).toBeCloseTo(audioConfig.defaultVolumes.ui, 6);

    // Verify compressor params from config/audio.json
    expect(compressor.threshold.value).toBeCloseTo(audioConfig.compressor.threshold, 6);
    expect(compressor.knee.value).toBeCloseTo(audioConfig.compressor.knee, 6);
    expect(compressor.ratio.value).toBeCloseTo(audioConfig.compressor.ratio, 6);
    expect(compressor.attack.value).toBeCloseTo(audioConfig.compressor.attack, 6);
    expect(compressor.release.value).toBeCloseTo(audioConfig.compressor.release, 6);
    expect(engine.getMaxVoices()).toBe(audioConfig.maxVoices);

    engine.dispose();
  });

  it('propagates volume & mute updates cleanly and persists settings safely to storage', () => {
    const mockCtx = new MockAudioContext();
    const storage = new MemoryStorage();
    const engine = new AudioEngine({
      context: mockCtx.asAudioContext(),
      storage,
      autoUnlockListeners: false,
    });

    const buses = engine.getBuses()!;
    const master = buses.master as unknown as MockGainNode;
    const sfx = buses.sfx as unknown as MockGainNode;
    const music = buses.music as unknown as MockGainNode;
    const ui = buses.ui as unknown as MockGainNode;

    engine.setVolume('sfx', 0.35);
    engine.setVolume('ui', 1.8); // clamped to 1
    engine.setVolume('ambience', -0.4); // clamped to 0
    expect(sfx.gain.value).toBeCloseTo(0.35, 6);
    expect(ui.gain.value).toBeCloseTo(1, 6);
    expect((buses.ambience as unknown as MockGainNode).gain.value).toBeCloseTo(0, 6);

    // Per-bus mute only silences that bus
    engine.setBusMuted('music', true);
    expect(music.gain.value).toBe(0);
    expect(sfx.gain.value).toBeCloseTo(0.35, 6);

    engine.setBusMuted('music', false);
    expect(music.gain.value).toBeCloseTo(audioConfig.defaultVolumes.music, 6);

    // Global mute silences master while preserving bus values
    engine.setMuted(true);
    expect(master.gain.value).toBe(0);
    expect(sfx.gain.value).toBeCloseTo(0.35, 6);

    engine.setMuted(false);
    expect(master.gain.value).toBeCloseTo(audioConfig.defaultVolumes.master, 6);

    engine.setBusMuted('music', true);
    engine.setVolume('master', 0.6);

    // Reload settings in a fresh AudioEngine backed by the same storage
    const mockCtx2 = new MockAudioContext();
    const restored = new AudioEngine({
      context: mockCtx2.asAudioContext(),
      storage,
      autoUnlockListeners: false,
    });

    const loaded = restored.getSettings();
    expect(loaded.master).toBeCloseTo(0.6, 6);
    expect(loaded.sfx).toBeCloseTo(0.35, 6);
    expect(loaded.ui).toBeCloseTo(1, 6);
    expect(loaded.ambience).toBeCloseTo(0, 6);
    expect(loaded.busMuted.music).toBe(true);
    expect((restored.getBus('music') as unknown as MockGainNode).gain.value).toBe(0);
    expect((restored.getBus('master') as unknown as MockGainNode).gain.value).toBeCloseTo(0.6, 6);

    // Corrupt storage falls back cleanly without throwing
    const badStorage = new MemoryStorage();
    badStorage.setItem('fortress_ai_audio_settings_v1', '{not valid json');
    const recovered = new AudioEngine({
      context: new MockAudioContext().asAudioContext(),
      storage: badStorage,
      autoUnlockListeners: false,
    });
    expect(recovered.getSettings().master).toBeCloseTo(audioConfig.defaultVolumes.master, 6);

    engine.dispose();
    restored.dispose();
    recovered.dispose();
  });

  it('unlocks suspended AudioContext via unlock()', async () => {
    const mockCtx = new MockAudioContext();
    expect(mockCtx.state).toBe('suspended');

    const engine = new AudioEngine({
      context: mockCtx.asAudioContext(),
      storage: null,
      autoUnlockListeners: false,
    });
    expect(engine.isUnlocked()).toBe(false);

    const unlocked = await engine.unlock();
    expect(unlocked).toBe(true);
    expect(engine.isUnlocked()).toBe(true);
    expect(mockCtx.state).toBe('running');
    expect(mockCtx.resumeCalls).toBe(1);

    engine.dispose();
  });

  it('auto-unlocks on first window pointerdown gesture and supports global AudioContext discovery, updateSettings, and resetSettings', async () => {
    const createdContexts: MockAudioContext[] = [];
    const listeners = new Map<string, Set<() => void>>();

    const mockWindow = {
      AudioContext: class extends MockAudioContext {
        constructor() {
          super();
          createdContexts.push(this);
        }
      },
      addEventListener(event: string, fn: () => void) {
        let set = listeners.get(event);
        if (!set) {
          set = new Set();
          listeners.set(event, set);
        }
        set.add(fn);
      },
      removeEventListener(event: string, fn: () => void) {
        listeners.get(event)?.delete(fn);
      },
    };

    vi.stubGlobal('window', mockWindow);
    try {
      const engine = new AudioEngine({ storage: null });
      expect(createdContexts).toHaveLength(1);
      expect(engine.isHeadless()).toBe(false);
      expect(engine.isUnlocked()).toBe(false);
      expect(listeners.get('pointerdown')?.size).toBe(1);

      // Simulate first user gesture
      for (const fn of [...(listeners.get('pointerdown') ?? [])]) {
        fn();
      }
      await Promise.resolve();

      expect(createdContexts[0].state).toBe('running');
      expect(engine.isUnlocked()).toBe(true);
      // Gesture listeners removed once unlocked
      expect(listeners.get('pointerdown')?.size).toBe(0);

      // Batch updateSettings & resetSettings
      engine.updateSettings({
        master: 0.4,
        music: 0.25,
        muted: false,
        busMuted: { ui: true },
      });
      expect(engine.getSettings().master).toBeCloseTo(0.4, 6);
      expect(engine.getSettings().music).toBeCloseTo(0.25, 6);
      expect(engine.getSettings().busMuted.ui).toBe(true);
      expect((engine.getBus('ui') as unknown as MockGainNode).gain.value).toBe(0);

      engine.resetSettings();
      expect(engine.getSettings().master).toBeCloseTo(audioConfig.defaultVolumes.master, 6);
      expect(engine.getSettings().busMuted.ui).toBe(false);
      expect((engine.getBus('ui') as unknown as MockGainNode).gain.value).toBeCloseTo(
        audioConfig.defaultVolumes.ui,
        6,
      );

      engine.dispose();
      expect(createdContexts[0].closeCalls).toBe(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('AudioEngine — 16-Voice Polyphony Cap & Voice Stealing', () => {
  it('strictly enforces 16-voice cap and steals oldest voices under 40 rapid blasts', () => {
    const mockCtx = new MockAudioContext();
    const engine = new AudioEngine({
      context: mockCtx.asAudioContext(),
      storage: null,
      autoUnlockListeners: false,
    });

    let maxObserved = 0;
    for (let i = 0; i < 40; i += 1) {
      // Cluster bomb barrage spaced 2ms apart
      mockCtx.currentTime = i * 0.002;
      engine.soundBank.playImpact(TERRAIN_MAT.SOIL, 68, 'fire');
      const currentActive = engine.getActiveVoiceCount();
      maxObserved = Math.max(maxObserved, currentActive);
      expect(currentActive).toBeLessThanOrEqual(16);
    }

    expect(maxObserved).toBe(16);
    expect(engine.getActiveVoiceCount()).toBe(16);
    expect(engine.getTotalVoicesCreated()).toBe(40);
    expect(engine.getStolenVoiceCount()).toBe(24);

    // Oldest 24 voices (IDs 1..24) must have been stolen, leaving newest 16 (IDs 25..40)
    const remainingIds = engine.getActiveVoices().map((v) => v.id);
    expect(remainingIds).toEqual(Array.from({ length: 16 }, (_, idx) => idx + 25));

    // Confirm stolen voices actually called immediate stop() (undefined arg) on their sources
    const immediatelyStoppedSources = [
      ...mockCtx.oscillators,
      ...mockCtx.bufferSources,
    ].filter((src) => src.stopCalls.includes(undefined));
    expect(immediatelyStoppedSources.length).toBeGreaterThanOrEqual(24);

    // Advancing AudioContext time past voice durations expires remaining voices cleanly
    mockCtx.currentTime = 5.0;
    expect(engine.getActiveVoiceCount()).toBe(0);

    engine.dispose();
  });

  it('releases voices automatically when all tracked sources fire onended', () => {
    const mockCtx = new MockAudioContext();
    const engine = new AudioEngine({
      context: mockCtx.asAudioContext(),
      storage: null,
      autoUnlockListeners: false,
    });

    engine.soundBank.playUiSound('click');
    expect(engine.getActiveVoiceCount()).toBe(1);

    // Trigger onended on all created sources
    for (const osc of mockCtx.oscillators) osc.simulateEnded();
    for (const src of mockCtx.bufferSources) src.simulateEnded();

    expect(engine.getActiveVoiceCount()).toBe(0);
    engine.dispose();
  });
});

describe('SoundBank — Procedural Weapon, Material, Elemental, Formant Vocal & UI Synthesis', () => {
  it('synthesizes all 17 medieval weapons, ultimate POW chords, charge memory bells, whoosh, impacts, reactions, formant vocals, and UI cues without invalid WebAudio ramps', () => {
    const mockCtx = new MockAudioContext();
    const engine = new AudioEngine({
      context: mockCtx.asAudioContext(),
      storage: null,
      autoUnlockListeners: false,
    });

    const weapons: WeaponId[] = [
      'mortar',
      'longbow',
      'war_sling',
      'scatter_cannon',
      'throwing_knives',
      'oil_canister',
      'ricochet_disc',
      'flintlock_musket',
      'bunker_buster',
      'freeze_ray',
      'boomerang',
      'blunderbuss',
      'cluster_bomb',
      'tesla_coil',
      'air_strike',
      'gravity_well',
      'gravity_mortar',
    ];

    for (const w of weapons) {
      const oscBefore = mockCtx.oscillators.length;
      const bufBefore = mockCtx.bufferSources.length;
      engine.soundBank.playCannonFire(w, false);
      expect(
        mockCtx.oscillators.length - oscBefore + (mockCtx.bufferSources.length - bufBefore),
      ).toBeGreaterThanOrEqual(2);
    }

    // Ultimate shot adds POW chord oscillators on top of regular shot
    const normalStart = mockCtx.oscillators.length;
    engine.soundBank.playCannonFire('mortar', false);
    const normalOscCount = mockCtx.oscillators.length - normalStart;

    const ultStart = mockCtx.oscillators.length;
    engine.soundBank.playCannonFire('mortar', true);
    const ultOscCount = mockCtx.oscillators.length - ultStart;
    expect(ultOscCount).toBeGreaterThan(normalOscCount);

    // Charge ticks + previous-shot memory bell chime
    const tickStart = mockCtx.oscillators.length;
    engine.soundBank.playChargeTick(50, false);
    const plainTickOscs = mockCtx.oscillators.length - tickStart;

    const memStart = mockCtx.oscillators.length;
    engine.soundBank.playChargeTick(50, true);
    const memoryTickOscs = mockCtx.oscillators.length - memStart;
    expect(memoryTickOscs).toBeGreaterThan(plainTickOscs);

    // Projectile whoosh creates sweeping bandpass filter
    const filtersBeforeWhoosh = mockCtx.filters.length;
    engine.soundBank.playProjectileWhoosh(0.85);
    const whooshFilters = mockCtx.filters.slice(filtersBeforeWhoosh);
    expect(whooshFilters.some((f) => f.type === 'bandpass')).toBe(true);

    // All terrain materials & elements
    const materials = [
      TERRAIN_MAT.AIR,
      TERRAIN_MAT.SOIL,
      TERRAIN_MAT.STONE,
      TERRAIN_MAT.BEDROCK,
      TERRAIN_MAT.OIL_SURFACE,
      TERRAIN_MAT.ICE_SURFACE,
      TERRAIN_MAT.WATER_HAZARD,
      TERRAIN_MAT.LAVA_HAZARD,
    ];
    const elements: ElementType[] = ['physical', 'fire', 'ice', 'lightning', 'oil', 'gravity'];
    materials.forEach((mat, idx) => {
      engine.soundBank.playImpact(mat, 64, elements[idx % elements.length]);
    });

    // Elemental reactions
    const reactions: ElementalReactionType[] = ['OIL_FIRE', 'WATER_LIGHTNING', 'ICE_FREEZE'];
    for (const r of reactions) {
      const before = engine.getTotalVoicesCreated();
      engine.soundBank.playElementalReaction(r);
      expect(engine.getTotalVoicesCreated()).toBe(before + 1);
    }

    // Formant-filtered character vocal barks must create parallel bandpass resonators
    const barks: VocalBarkKind[] = ['hurt', 'ult', 'victory', 'emote'];
    for (const kind of barks) {
      const filterStart = mockCtx.filters.length;
      engine.soundBank.playVocalBark(kind);
      const addedBandpass = mockCtx.filters
        .slice(filterStart)
        .filter((f) => f.type === 'bandpass');
      expect(addedBandpass.length).toBeGreaterThanOrEqual(2);
    }

    // All UI sounds
    const uiKinds: UiSoundKind[] = [
      'click',
      'hover',
      'turn_start',
      'timer_tick',
      'purchase',
      'quest_claim',
      'victory',
      'defeat',
    ];
    for (const kind of uiKinds) {
      const before = engine.getTotalVoicesCreated();
      engine.soundBank.playUiSound(kind);
      expect(engine.getTotalVoicesCreated()).toBe(before + 1);
    }

    engine.dispose();
  });
});

describe('BgmSequencer — Adaptive Themes, Intensity Acceleration & Wind Ambience', () => {
  it('defines distinct themes matching config/audio.json tempos and accelerates 1.22x with percussion/lead in intense mode', () => {
    vi.useFakeTimers();
    const mockCtx = new MockAudioContext();
    const engine = new AudioEngine({
      context: mockCtx.asAudioContext(),
      storage: null,
      autoUnlockListeners: false,
    });

    const themes: BgmTheme[] = ['menu', 'sky', 'citadel', 'cavern', 'canyon', 'fortress'];
    const scales = new Set(themes.map((t) => BGM_THEME_PATTERNS[t].scaleName));
    expect(scales.size).toBe(6);

    const mapIds: MapId[] = [
      'floating_islands',
      'twin_towers',
      'destructible_cavern',
      'narrow_bridge',
      'multi_tier_fortress',
      'emerald_valley',
      'frostpeak_glacier',
      'sunken_colosseum',
      'obsidian_crater',
      'bramble_hollow',
      'whispering_mire',
      'shadow_spire',
      'sovereign_citadel',
      'north_pole_citadel',
    ];
    expect(mapIds.map(mapIdToBgmTheme)).toEqual([
      'sky',
      'citadel',
      'cavern',
      'canyon',
      'fortress',
      'sky',
      'citadel',
      'fortress',
      'cavern',
      'sky',
      'cavern',
      'canyon',
      'fortress',
      'citadel',
    ]);

    // Start sky theme and verify normal tempo matches config/audio.json
    engine.bgm.start('sky');
    expect(engine.bgm.isPlaying()).toBe(true);
    expect(engine.bgm.getCurrentTheme()).toBe('sky');
    expect(engine.bgm.getIntensity()).toBe('normal');
    expect(engine.bgm.getCurrentTempo()).toBeCloseTo(audioConfig.bgmTempos.sky, 6);

    // Wind ambience bed is connected to ambienceBus
    const windLoopSources = mockCtx.bufferSources.filter((s) => s.loop);
    expect(windLoopSources).toHaveLength(1);

    // Updating wind ambience scales filter cutoff and gain
    engine.bgm.setWindAmbience(0);
    const windBus = engine.getBus('ambience') as unknown as MockGainNode;
    const windGainNode = mockCtx.gains.find((g) => g.connections.has(windBus));
    expect(windGainNode).toBeDefined();
    const calmGain = windGainNode!.gain.value;

    engine.bgm.setWindAmbience(-9.5);
    expect(windGainNode!.gain.value).toBeGreaterThan(calmGain);

    // Compare normal vs intense step oscillator/percussion output
    const oscBeforeNormal = mockCtx.oscillators.length;
    const bufBeforeNormal = mockCtx.bufferSources.length;
    engine.bgm.triggerStep();
    const normalStepNodes =
      mockCtx.oscillators.length - oscBeforeNormal + (mockCtx.bufferSources.length - bufBeforeNormal);

    engine.bgm.setIntensity('intense');
    expect(engine.bgm.getIntensity()).toBe('intense');
    expect(engine.bgm.getCurrentTempo()).toBeCloseTo(
      audioConfig.bgmTempos.sky * audioConfig.bgmTempos.intenseMultiplier,
      6,
    );

    // Advance timers to verify intense beats fire percussion & lead
    const oscBeforeIntense = mockCtx.oscillators.length;
    const bufBeforeIntense = mockCtx.bufferSources.length;
    vi.advanceTimersByTime(engine.bgm.getStepIntervalMs() * 4);
    const intenseNodesAdded =
      mockCtx.oscillators.length -
      oscBeforeIntense +
      (mockCtx.bufferSources.length - bufBeforeIntense);
    expect(intenseNodesAdded).toBeGreaterThan(normalStepNodes * 3);
    expect(mockCtx.bufferSources.length).toBeGreaterThan(bufBeforeIntense);

    // Switching themes updates tempo cleanly without duplicating wind ambience bed
    engine.bgm.setIntensity('normal');
    engine.bgm.start('cavern');
    expect(engine.bgm.getCurrentTheme()).toBe('cavern');
    expect(engine.bgm.getCurrentTempo()).toBeCloseTo(audioConfig.bgmTempos.cavern, 6);
    expect(mockCtx.bufferSources.filter((s) => s.loop)).toHaveLength(1);

    // Clean stop tears down wind bed and stops timer completely
    engine.bgm.stop();
    expect(engine.bgm.isPlaying()).toBe(false);
    expect(windLoopSources[0].stopCalls.length).toBeGreaterThanOrEqual(1);

    const oscCountAfterStop = mockCtx.oscillators.length;
    vi.advanceTimersByTime(2000);
    expect(mockCtx.oscillators.length).toBe(oscCountAfterStop);

    engine.dispose();
  });
});

describe('AudioEngine — Event Bus Integration', () => {
  it('reacts to gameplay events, intensifies BGM on SUDDEN_DEATH_STARTED and BOSS_PHASE_CHANGED, and cleanly detaches', () => {
    vi.useFakeTimers();
    const mockCtx = new MockAudioContext();
    const engine = new AudioEngine({
      context: mockCtx.asAudioContext(),
      storage: null,
      autoUnlockListeners: false,
    });
    const bus = new TypedEventBus();
    const detach = engine.attachEventBus(bus, { localTeam: 'alpha' });

    engine.bgm.start('fortress');
    expect(engine.bgm.getIntensity()).toBe('normal');

    bus.emit('PROJECTILE_FIRED', {
      projectileId: 1,
      ownerId: 'u1',
      weaponId: 'tesla_coil',
      x: 300,
      y: 400,
      vx: 420,
      vy: -380,
      angleDeg: 45,
      power: 75,
      isUltimate: false,
    });
    expect(engine.getActiveVoices().some((v) => v.tag === 'fire:tesla_coil')).toBe(true);

    bus.emit('PROJECTILE_IMPACT', {
      projectileId: 1,
      ownerId: 'u1',
      weaponId: 'tesla_coil',
      element: 'lightning',
      x: 900,
      y: 420,
      radius: 72,
      hitMaterial: TERRAIN_MAT.WATER_HAZARD,
      isUltimate: false,
    });
    expect(
      engine.getActiveVoices().some((v) => v.tag === `impact:${TERRAIN_MAT.WATER_HAZARD}:lightning`),
    ).toBe(true);

    bus.emit('ELEMENT_TRIGGERED', {
      reaction: 'WATER_LIGHTNING',
      x: 900,
      y: 420,
      radius: 110,
      sourceUnitId: 'u1',
      affectedUnitIds: ['u2'],
    });
    expect(engine.getActiveVoices().some((v) => v.tag === 'reaction:WATER_LIGHTNING')).toBe(true);

    bus.emit('UNIT_DAMAGED', {
      unitId: 'u2',
      attackerId: 'u1',
      amount: 210,
      remainingHp: 790,
      shieldAbsorbed: 0,
      element: 'lightning',
      isCrit: true,
      isHighAngle: false,
      x: 900,
      y: 420,
    });
    expect(engine.getActiveVoices().some((v) => v.tag === 'vocal:hurt')).toBe(true);

    bus.emit('UNIT_FELL', {
      unitId: 'u2',
      attackerId: 'u1',
      x: 910,
      y: 880,
      reason: 'lava',
      damage: 999,
      ko: true,
    });

    bus.emit('ULTIMATE_TRIGGERED', {
      unitId: 'u1',
      unitName: 'Vanguard',
      team: 'alpha',
      weaponId: 'mortar',
    });
    expect(engine.getActiveVoices().some((v) => v.tag === 'event:ultimate_activation')).toBe(true);

    bus.emit('TURN_STARTED', {
      turnNumber: 3,
      activeUnitId: 'u1',
      wind: 7.5,
      suddenDeath: false,
    });
    expect(engine.bgm.getWindStrength()).toBeCloseTo(7.5, 6);

    // SUDDEN_DEATH_STARTED must intensify BGM & sound alarm
    bus.emit('SUDDEN_DEATH_STARTED', { turnNumber: 14, waterY: 820 });
    expect(engine.bgm.getIntensity()).toBe('intense');
    expect(engine.bgm.getCurrentTempo()).toBeCloseTo(
      audioConfig.bgmTempos.fortress * audioConfig.bgmTempos.intenseMultiplier,
      6,
    );
    expect(engine.getActiveVoices().some((v) => v.tag === 'event:sudden_death')).toBe(true);

    // Reset intensity to verify BOSS_PHASE_CHANGED also triggers intense mode + boss roar
    engine.bgm.setIntensity('normal');
    expect(engine.bgm.getIntensity()).toBe('normal');

    bus.emit('BOSS_PHASE_CHANGED', {
      bossId: 'boss_1',
      phase: 2,
      hp: 1500,
    });
    expect(engine.bgm.getIntensity()).toBe('intense');
    expect(engine.getActiveVoices().some((v) => v.tag === 'boss:phase2')).toBe(true);

    bus.emit('COSMETIC_PURCHASED', { itemId: 'skin_cyber', currency: 'gold', price: 500 });
    bus.emit('QUEST_COMPLETED', {
      questId: 'q_daily_1',
      title: 'Sky Sniper',
      rewardGold: 250,
      rewardXp: 100,
    });
    bus.emit('EMOTE_SENT', { unitId: 'u1', emoteId: 'boom' });

    expect(engine.getActiveVoices().some((v) => v.tag === 'ui:purchase')).toBe(true);
    expect(engine.getActiveVoices().some((v) => v.tag === 'ui:quest_claim')).toBe(true);
    expect(engine.getActiveVoices().some((v) => v.tag === 'vocal:emote')).toBe(true);

    // MATCH_ENDED calms intensity back to normal and plays victory fanfare
    bus.emit('MATCH_ENDED', {
      winnerTeam: 'alpha',
      turns: 15,
      bossDefeated: true,
      pitfallKills: 1,
    });
    expect(engine.bgm.getIntensity()).toBe('normal');
    expect(engine.getActiveVoices().some((v) => v.tag === 'ui:victory')).toBe(true);

    // Detach removes every listener cleanly
    detach();
    const totalBeforeDetachedEvents = engine.getTotalVoicesCreated();
    bus.emit('PROJECTILE_FIRED', {
      projectileId: 99,
      ownerId: 'u1',
      weaponId: 'mortar',
      x: 0,
      y: 0,
      vx: 10,
      vy: -10,
      angleDeg: 45,
      power: 50,
      isUltimate: false,
    });
    bus.emit('SUDDEN_DEATH_STARTED', { turnNumber: 20, waterY: 700 });
    expect(engine.getTotalVoicesCreated()).toBe(totalBeforeDetachedEvents);
    expect(engine.bgm.getIntensity()).toBe('normal');

    engine.dispose();
  });
});

describe('AudioEngine — Headless / Node Safety (No window or AudioContext)', () => {
  it('operates as a completely safe no-op with zero errors when window and AudioContext are undefined', async () => {
    expect(typeof window).toBe('undefined');
    expect((globalThis as Record<string, unknown>).AudioContext).toBeUndefined();

    const engine = getAudioEngine();
    expect(engine.isHeadless()).toBe(true);
    expect(engine.getContext()).toBeNull();
    expect(engine.getBuses()).toBeNull();
    expect(engine.getCompressor()).toBeNull();
    expect(await engine.unlock()).toBe(false);

    // Mixer controls still track settings safely
    engine.setVolume('master', 0.5);
    engine.setMuted(true);
    engine.setBusMuted('sfx', true);
    expect(engine.getSettings().master).toBeCloseTo(0.5, 6);
    expect(engine.getSettings().muted).toBe(true);
    expect(engine.getSettings().busMuted.sfx).toBe(true);

    // All sound bank calls safely no-op without throwing
    expect(() => {
      engine.playCannonFire('mortar', true);
      engine.playChargeTick(82, true);
      engine.playProjectileWhoosh(0.9);
      engine.playImpact(TERRAIN_MAT.ICE_SURFACE, 60, 'ice');
      engine.playElementalReaction('OIL_FIRE');
      engine.playVocalBark('victory');
      engine.playUiSound('purchase');
    }).not.toThrow();

    // BGM sequencer still maintains state safely without AudioContext
    vi.useFakeTimers();
    engine.startBgm('cavern');
    expect(engine.bgm.isPlaying()).toBe(true);
    expect(engine.bgm.getCurrentTheme()).toBe('cavern');
    expect(engine.bgm.getCurrentTempo()).toBeCloseTo(audioConfig.bgmTempos.cavern, 6);

    engine.setBgmIntensity('intense');
    expect(engine.bgm.getCurrentTempo()).toBeCloseTo(
      audioConfig.bgmTempos.cavern * audioConfig.bgmTempos.intenseMultiplier,
      6,
    );
    engine.setWindAmbience(-6);
    expect(engine.bgm.getWindStrength()).toBe(-6);
    vi.advanceTimersByTime(600);
    engine.stopBgm();
    expect(engine.bgm.isPlaying()).toBe(false);

    // Event bus attachment works safely in headless mode
    const bus = new TypedEventBus();
    const detach = engine.attachEventBus(bus);
    expect(() => {
      bus.emit('TURN_STARTED', { turnNumber: 1, activeUnitId: 'u1', wind: 4, suddenDeath: false });
      bus.emit('SUDDEN_DEATH_STARTED', { turnNumber: 14, waterY: 800 });
      bus.emit('BOSS_PHASE_CHANGED', { bossId: 'b1', phase: 2, hp: 1000 });
      bus.emit('MATCH_ENDED', { winnerTeam: 'draw', turns: 18, bossDefeated: false, pitfallKills: 0 });
    }).not.toThrow();

    detach();
    engine.dispose();
  });
});
