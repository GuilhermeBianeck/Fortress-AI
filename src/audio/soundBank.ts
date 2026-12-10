import { TERRAIN_MAT } from '@shared/constants';
import type { ElementType, ElementalReactionType, StorySoundId, WeaponId } from '@shared/types';
import {
  type AudioEngineHost,
  type UiSoundKind,
  type VocalBarkKind,
  type VoiceHandle,
  safeExpTarget,
} from './types';

interface FormantBand {
  freqStart: number;
  freqEnd: number;
  q: number;
  gain: number;
}

export class SoundBank {
  private readonly host: AudioEngineHost;

  constructor(host: AudioEngineHost) {
    this.host = host;
  }

  public playCannonFire(weaponId: WeaponId, isUltimate = false): void {
    const duration = isUltimate ? 0.78 : weaponId === 'scatter_cannon' ? 0.44 : 0.42;
    const voice = this.host.createVoice({
      bus: 'sfx',
      tag: `fire:${weaponId}${isUltimate ? ':ult' : ''}`,
      durationSec: duration,
      gain: isUltimate ? 0.92 : 0.8,
    });
    if (!voice) return;

    switch (weaponId) {
      case 'longbow':
        // Taut linen bowstring twang + feathered arrow slicing air
        this.addToneSweep(voice, 'triangle', 420, 145, 0.14, 0.48);
        this.addToneSweep(voice, 'sine', 840, 310, 0.12, 0.24);
        this.addFilteredNoise(voice, 'white', 'bandpass', 2400, 920, 2.8, 0.22, 0.36, 0.02);
        break;

      case 'war_sling':
        // Funda leather whirl + sharp supersonic whip-crack release!
        this.addFilteredNoise(voice, 'pink', 'bandpass', 620, 1850, 3.2, 0.16, 0.38);
        this.addFilteredNoise(voice, 'white', 'highpass', 2800, 1100, 2.2, 0.09, 0.54, 0.07);
        this.addToneSweep(voice, 'triangle', 1240, 380, 0.1, 0.26, 0.07);
        break;

      case 'throwing_knives':
        // Triple metallic stiletto fan: crisp steel shing-zip-zip!
        for (let i = 0; i < 3; i += 1) {
          const offset = i * 0.042;
          this.addToneSweep(voice, 'sine', 2400 + i * 210, 1180, 0.09, 0.24, offset);
          this.addFilteredNoise(voice, 'white', 'highpass', 3400, 1600, 2.4, 0.11, 0.32, offset);
        }
        break;

      case 'flintlock_musket':
        // Metallic flint hammer click -> sharp black-powder CRACK-BOOM -> powder hiss
        this.addNoteBurst(voice, 'square', 2200, 0, 0.025, 0.22);
        this.addSubThump(voice, 185, 42, 0.24, 0.78, 0.025);
        this.addFilteredNoise(voice, 'white', 'bandpass', 1800, 380, 1.3, 0.28, 0.62, 0.025);
        this.addFilteredNoise(voice, 'pink', 'lowpass', 950, 240, 1.4, 0.32, 0.36, 0.04);
        break;

      case 'blunderbuss':
        // Wide-bore bronze bell-cannon deep roaring grape-shot blast!
        this.addSubThump(voice, 138, 28, 0.34, 0.86);
        this.addFilteredNoise(voice, 'white', 'lowpass', 1450, 210, 1.1, 0.36, 0.66);
        this.addToneSweep(voice, 'sawtooth', 240, 62, 0.24, 0.34);
        this.addFilteredNoise(voice, 'pink', 'bandpass', 2200, 740, 1.6, 0.22, 0.38, 0.03);
        break;

      case 'mortar':
        // Onager Catapult: timber arm creak + heavy coiled-rope torsion THWUMP!
        this.addToneSweep(voice, 'sawtooth', 190, 280, 0.07, 0.18);
        this.addSubThump(voice, 150, 38, 0.28, 0.72, 0.03);
        this.addFilteredNoise(voice, 'white', 'lowpass', 1100, 220, 1.4, 0.24, 0.48, 0.03);
        this.addToneSweep(voice, 'triangle', 310, 115, 0.16, 0.24, 0.03);
        break;

      case 'cluster_bomb':
        this.addSubThump(voice, 175, 52, 0.18, 0.56);
        this.addSubThump(voice, 210, 68, 0.16, 0.44, 0.055);
        this.addFilteredNoise(voice, 'white', 'bandpass', 1450, 720, 2.2, 0.22, 0.42);
        this.addToneSweep(voice, 'square', 520, 240, 0.12, 0.14);
        break;

      case 'bunker_buster':
        this.addSubThump(voice, 130, 36, 0.26, 0.65);
        this.addFmTone(voice, 'sawtooth', 190, 430, 36, 85, 0.34, 0.32);
        this.addFilteredNoise(voice, 'pink', 'bandpass', 780, 1300, 2.0, 0.3, 0.34);
        break;

      case 'boomerang':
        this.addFmTone(voice, 'sine', 640, 960, 14, 140, 0.36, 0.3);
        this.addToneSweep(voice, 'triangle', 880, 520, 0.34, 0.2);
        this.addFilteredNoise(voice, 'pink', 'bandpass', 1600, 700, 4.2, 0.28, 0.28);
        break;

      case 'freeze_ray':
        this.addFilteredNoise(voice, 'white', 'highpass', 2600, 5200, 1.8, 0.34, 0.42);
        this.addToneSweep(voice, 'sine', 1520, 2280, 0.26, 0.24);
        this.addToneSweep(voice, 'triangle', 2280, 3120, 0.24, 0.16);
        this.addSubThump(voice, 190, 82, 0.16, 0.32);
        break;

      case 'gravity_well':
        this.addFmTone(voice, 'sine', 110, 42, 16, 48, 0.38, 0.52);
        this.addToneSweep(voice, 'triangle', 340, 95, 0.36, 0.24);
        this.addFilteredNoise(voice, 'pink', 'bandpass', 420, 140, 3.6, 0.36, 0.34);
        break;

      case 'air_strike':
        this.addToneSweep(voice, 'sine', 880, 2350, 0.3, 0.28);
        this.addNoteBurst(voice, 'square', 1760, 0.02, 0.06, 0.15);
        this.addNoteBurst(voice, 'square', 2093, 0.11, 0.07, 0.15);
        this.addFilteredNoise(voice, 'white', 'bandpass', 1800, 3200, 2.5, 0.22, 0.28);
        break;

      case 'oil_canister':
        this.addSubThump(voice, 165, 58, 0.24, 0.54);
        this.addToneSweep(voice, 'sine', 290, 125, 0.2, 0.3);
        this.addFilteredNoise(voice, 'pink', 'bandpass', 580, 260, 3.0, 0.26, 0.4);
        break;

      case 'tesla_coil':
        this.addFmTone(voice, 'sawtooth', 960, 180, 115, 240, 0.3, 0.34);
        this.addFilteredNoise(voice, 'white', 'highpass', 3200, 1400, 2.6, 0.28, 0.44);
        this.addToneSweep(voice, 'square', 1480, 420, 0.14, 0.18);
        break;

      case 'scatter_cannon':
        for (let i = 0; i < 3; i += 1) {
          const offset = i * 0.038;
          this.addSubThump(voice, 165 - i * 12, 46, 0.15, 0.46, offset);
          this.addFilteredNoise(
            voice,
            'white',
            'bandpass',
            1300 - i * 160,
            420,
            1.6,
            0.14,
            0.34,
            offset,
          );
        }
        break;

      case 'ricochet_disc':
        this.addToneSweep(voice, 'sawtooth', 440, 1380, 0.28, 0.24);
        this.addToneSweep(voice, 'sine', 2150, 1640, 0.26, 0.18);
        this.addFilteredNoise(voice, 'white', 'bandpass', 2400, 3400, 4.5, 0.22, 0.24);
        break;

      case 'gravity_mortar':
        this.addSubThump(voice, 118, 26, 0.36, 0.8);
        this.addToneSweep(voice, 'triangle', 92, 34, 0.34, 0.42);
        this.addFilteredNoise(voice, 'pink', 'lowpass', 720, 160, 1.5, 0.32, 0.46);
        break;
    }

    if (isUltimate) {
      this.addUltimatePowChord(voice);
    }
  }

  public playChargeTick(power0to100: number, hitPreviousMemory = false): void {
    const power = Math.max(0, Math.min(100, Number.isFinite(power0to100) ? power0to100 : 0));
    const voice = this.host.createVoice({
      bus: 'ui',
      tag: hitPreviousMemory ? 'charge:memory' : 'charge:tick',
      durationSec: hitPreviousMemory ? 0.3 : 0.08,
      gain: hitPreviousMemory ? 0.55 : 0.34,
    });
    if (!voice) return;

    const baseFreq = 240 * Math.pow(2, (power / 100) * 1.6);
    this.addToneSweep(voice, 'triangle', baseFreq, baseFreq * 1.12, 0.055, 0.45);
    this.addToneSweep(voice, 'sine', baseFreq * 2, baseFreq * 2.08, 0.045, 0.2);

    if (hitPreviousMemory) {
      // Crisp dual-harmonic bell chime signaling previous-shot memory alignment
      this.addNoteBurst(voice, 'sine', 1174.66, 0, 0.25, 0.48); // D6
      this.addNoteBurst(voice, 'sine', 1760.0, 0.015, 0.24, 0.34); // A6
      this.addNoteBurst(voice, 'triangle', 2349.32, 0.02, 0.16, 0.18); // D7 sparkle
    }
  }

  public playProjectileWhoosh(speedRatio: number): void {
    const ratio = Math.max(0.05, Math.min(2, Number.isFinite(speedRatio) ? speedRatio : 0.5));
    const voice = this.host.createVoice({
      bus: 'sfx',
      tag: 'projectile:whoosh',
      durationSec: 0.3,
      gain: 0.22 + Math.min(0.28, ratio * 0.2),
    });
    if (!voice) return;

    const { ctx, now, output } = voice;
    const buffer = this.host.getPinkNoiseBuffer() ?? this.host.getWhiteNoiseBuffer();
    if (!buffer) return;

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(3.2, now);
    const peakFreq = 460 + ratio * 920;
    const endFreq = 210 + ratio * 220;
    filter.frequency.setValueAtTime(peakFreq * 0.72, now);
    filter.frequency.exponentialRampToValueAtTime(safeExpTarget(peakFreq), now + 0.09);
    filter.frequency.exponentialRampToValueAtTime(safeExpTarget(endFreq), now + 0.28);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.65, now + 0.07);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.29);

    src.connect(filter);
    filter.connect(env);
    env.connect(output);

    voice.trackSource(src);
    voice.trackNode(filter);
    voice.trackNode(env);

    src.start(now);
    src.stop(now + 0.295);
  }

  public playImpact(materialCode: number, radius: number, element: ElementType = 'physical'): void {
    const clampedRadius = Math.max(16, Math.min(140, Number.isFinite(radius) ? radius : 50));
    const sizeScale = 0.62 + ((clampedRadius - 16) / 124) * 0.45;
    const duration = 0.36 + ((clampedRadius - 16) / 124) * 0.28;

    const voice = this.host.createVoice({
      bus: 'sfx',
      tag: `impact:${materialCode}:${element}`,
      durationSec: duration,
      gain: Math.min(1, 0.75 * sizeScale),
    });
    if (!voice) return;

    switch (materialCode) {
      case TERRAIN_MAT.STONE:
      case TERRAIN_MAT.BEDROCK: {
        // Metallic / rocky crunch
        this.addSubThump(voice, 138, 42, duration * 0.65, 0.62);
        this.addFilteredNoise(voice, 'white', 'bandpass', 1480, 480, 2.2, duration * 0.72, 0.48);
        this.addToneSweep(voice, 'triangle', 520, 290, 0.14, 0.26);
        this.addToneSweep(voice, 'square', 812, 460, 0.11, 0.16);
        if (materialCode === TERRAIN_MAT.BEDROCK) {
          this.addNoteBurst(voice, 'sine', 1240, 0, 0.18, 0.22);
        }
        break;
      }

      case TERRAIN_MAT.ICE_SURFACE: {
        // Glassy crystalline chime & shatter
        this.addFilteredNoise(voice, 'white', 'highpass', 3600, 1800, 1.9, duration * 0.68, 0.38);
        this.addNoteBurst(voice, 'sine', 1760, 0, 0.24, 0.3);
        this.addNoteBurst(voice, 'sine', 2637, 0.015, 0.22, 0.24);
        this.addNoteBurst(voice, 'triangle', 3520, 0.03, 0.18, 0.18);
        this.addSubThump(voice, 150, 62, 0.14, 0.34);
        break;
      }

      case TERRAIN_MAT.WATER_HAZARD: {
        // Wet splash + resonant droplet bubbles
        this.addFilteredNoise(voice, 'pink', 'bandpass', 520, 1580, 2.1, duration * 0.78, 0.52);
        this.addFilteredNoise(voice, 'white', 'highpass', 2200, 900, 1.4, duration * 0.45, 0.24, 0.04);
        this.addToneSweep(voice, 'sine', 260, 640, 0.13, 0.24, 0.02);
        this.addToneSweep(voice, 'sine', 340, 780, 0.11, 0.18, 0.09);
        break;
      }

      case TERRAIN_MAT.OIL_SURFACE:
      case TERRAIN_MAT.LAVA_HAZARD: {
        // Fiery woosh + hot sizzle
        this.addSubThump(voice, 128, 32, duration * 0.72, 0.64);
        this.addFilteredNoise(voice, 'pink', 'bandpass', 320, 1280, 1.8, duration * 0.85, 0.54);
        this.addFilteredNoise(voice, 'white', 'highpass', 3400, 2200, 1.6, duration * 0.65, 0.28, 0.03);
        break;
      }

      case TERRAIN_MAT.SOIL:
      case TERRAIN_MAT.AIR:
      default: {
        // Earthy soil thud + dirt crumble
        this.addSubThump(voice, 134, 34, duration * 0.78, 0.76);
        this.addFilteredNoise(voice, 'pink', 'lowpass', 920, 210, 1.3, duration * 0.75, 0.5);
        this.addToneSweep(voice, 'triangle', 180, 64, 0.16, 0.24);
        break;
      }
    }

    // Subtle elemental accent layer
    if (element === 'fire') {
      this.addFilteredNoise(voice, 'pink', 'bandpass', 420, 1150, 1.7, 0.26, 0.28, 0.02);
    } else if (element === 'ice') {
      this.addNoteBurst(voice, 'sine', 2093, 0.01, 0.2, 0.2);
    } else if (element === 'lightning') {
      this.addFmTone(voice, 'sawtooth', 880, 220, 95, 190, 0.18, 0.22);
    } else if (element === 'gravity') {
      this.addToneSweep(voice, 'sine', 110, 32, 0.3, 0.34);
    } else if (element === 'oil') {
      this.addFilteredNoise(voice, 'pink', 'bandpass', 460, 210, 3.0, 0.24, 0.24);
    }
  }

  public playElementalReaction(reaction: ElementalReactionType): void {
    const voice = this.host.createVoice({
      bus: 'sfx',
      tag: `reaction:${reaction}`,
      durationSec: 0.85,
      gain: 0.92,
    });
    if (!voice) return;

    switch (reaction) {
      case 'OIL_FIRE':
        // Explosive inferno roar
        this.addSubThump(voice, 125, 26, 0.52, 0.86);
        this.addFilteredNoise(voice, 'pink', 'bandpass', 240, 1850, 1.5, 0.76, 0.66);
        this.addFilteredNoise(voice, 'white', 'lowpass', 1900, 280, 1.2, 0.62, 0.38, 0.06);
        this.addToneSweep(voice, 'sawtooth', 160, 44, 0.42, 0.26);
        break;

      case 'WATER_LIGHTNING':
        // Crackling thunderclap
        this.addFmTone(voice, 'sawtooth', 1240, 190, 130, 320, 0.32, 0.42);
        this.addFilteredNoise(voice, 'white', 'highpass', 3600, 1600, 2.2, 0.28, 0.48);
        this.addFilteredNoise(voice, 'white', 'bandpass', 2800, 900, 3.0, 0.24, 0.36, 0.14);
        this.addFilteredNoise(voice, 'pink', 'lowpass', 520, 88, 1.1, 0.78, 0.62, 0.05);
        this.addSubThump(voice, 98, 28, 0.56, 0.72, 0.05);
        break;

      case 'ICE_FREEZE': {
        // Crystalline freeze snap + cascading ice chime arpeggio
        this.addFilteredNoise(voice, 'white', 'highpass', 4200, 2100, 2.0, 0.36, 0.42);
        const notes = [1174.66, 1479.98, 1760.0, 2217.46]; // D6, F#6, A6, C#7
        notes.forEach((freq, idx) => {
          this.addNoteBurst(voice, 'sine', freq, idx * 0.045, 0.38, 0.28);
          this.addNoteBurst(voice, 'triangle', freq * 1.5, idx * 0.045 + 0.01, 0.22, 0.12);
        });
        this.addSubThump(voice, 180, 72, 0.16, 0.3);
        break;
      }
    }
  }

  public playVocalBark(kind: VocalBarkKind): void {
    const durationMap: Record<VocalBarkKind, number> = {
      hurt: 0.26,
      ult: 0.46,
      victory: 0.52,
      emote: 0.26,
    };

    const voice = this.host.createVoice({
      bus: 'sfx',
      tag: `vocal:${kind}`,
      durationSec: durationMap[kind],
      gain: 0.66,
    });
    if (!voice) return;

    switch (kind) {
      case 'hurt':
        this.addFormantSyllable(voice, {
          startOffset: 0,
          duration: 0.22,
          pitchStart: 295,
          pitchMid: 235,
          pitchEnd: 145,
          formants: [
            { freqStart: 720, freqEnd: 620, q: 6, gain: 0.75 },
            { freqStart: 1220, freqEnd: 1080, q: 7.5, gain: 0.55 },
            { freqStart: 2480, freqEnd: 2300, q: 9, gain: 0.25 },
          ],
        });
        break;

      case 'ult':
        this.addFormantSyllable(voice, {
          startOffset: 0,
          duration: 0.42,
          pitchStart: 225,
          pitchMid: 435,
          pitchEnd: 385,
          formants: [
            { freqStart: 760, freqEnd: 560, q: 5.5, gain: 0.85 },
            { freqStart: 1320, freqEnd: 2150, q: 7, gain: 0.65 },
            { freqStart: 2700, freqEnd: 2950, q: 9, gain: 0.3 },
          ],
        });
        break;

      case 'victory':
        this.addFormantSyllable(voice, {
          startOffset: 0,
          duration: 0.19,
          pitchStart: 275,
          pitchMid: 385,
          pitchEnd: 420,
          formants: [
            { freqStart: 480, freqEnd: 640, q: 6, gain: 0.72 },
            { freqStart: 1620, freqEnd: 2100, q: 7.5, gain: 0.55 },
          ],
        });
        this.addFormantSyllable(voice, {
          startOffset: 0.2,
          duration: 0.28,
          pitchStart: 350,
          pitchMid: 520,
          pitchEnd: 490,
          formants: [
            { freqStart: 620, freqEnd: 520, q: 5.5, gain: 0.8 },
            { freqStart: 1850, freqEnd: 2350, q: 7.5, gain: 0.6 },
            { freqStart: 2800, freqEnd: 3000, q: 9, gain: 0.28 },
          ],
        });
        break;

      case 'emote':
        this.addFormantSyllable(voice, {
          startOffset: 0,
          duration: 0.22,
          pitchStart: 315,
          pitchMid: 455,
          pitchEnd: 375,
          formants: [
            { freqStart: 500, freqEnd: 620, q: 6.2, gain: 0.7 },
            { freqStart: 1900, freqEnd: 2180, q: 7.5, gain: 0.52 },
            { freqStart: 2680, freqEnd: 2820, q: 9, gain: 0.22 },
          ],
        });
        break;
    }
  }

  public playUiSound(kind: UiSoundKind): void {
    const durationMap: Record<UiSoundKind, number> = {
      click: 0.07,
      hover: 0.045,
      turn_start: 0.42,
      timer_tick: 0.07,
      purchase: 0.54,
      quest_claim: 0.58,
      victory: 0.92,
      defeat: 0.86,
    };

    const voice = this.host.createVoice({
      bus: 'ui',
      tag: `ui:${kind}`,
      durationSec: durationMap[kind],
      gain: kind === 'hover' ? 0.24 : 0.62,
    });
    if (!voice) return;

    switch (kind) {
      case 'click':
        this.addToneSweep(voice, 'triangle', 920, 520, 0.045, 0.55);
        this.addFilteredNoise(voice, 'white', 'highpass', 3200, 2600, 2.0, 0.025, 0.2);
        break;

      case 'hover':
        this.addToneSweep(voice, 'sine', 1046.5, 1174.66, 0.032, 0.36);
        break;

      case 'turn_start':
        // Brassy artillery turn horn (G4 -> D5 fifth)
        this.addWarmHornNote(voice, 392.0, 0, 0.14, 0.45);
        this.addWarmHornNote(voice, 587.33, 0.12, 0.27, 0.56);
        break;

      case 'timer_tick':
        this.addNoteBurst(voice, 'sine', 1318.51, 0, 0.048, 0.48);
        this.addNoteBurst(voice, 'triangle', 2637.02, 0, 0.03, 0.24);
        break;

      case 'purchase': {
        // Economy register chime (E5 -> G#5 -> B5 -> E6)
        const freqs = [659.25, 830.61, 987.77, 1318.51];
        freqs.forEach((f, i) => {
          this.addNoteBurst(voice, 'sine', f, i * 0.055, 0.28, 0.36);
          this.addNoteBurst(voice, 'triangle', f * 2, i * 0.055 + 0.008, 0.16, 0.14);
        });
        break;
      }

      case 'quest_claim': {
        // Ascending reward arpeggio (C5 -> E5 -> G5 -> C6)
        const freqs = [523.25, 659.25, 783.99, 1046.5];
        freqs.forEach((f, i) => {
          this.addNoteBurst(voice, 'triangle', f, i * 0.065, 0.32, 0.38);
          this.addNoteBurst(voice, 'sine', f * 1.5, i * 0.065 + 0.01, 0.2, 0.16);
        });
        break;
      }

      case 'victory': {
        // Triumphant brass + bell fanfare
        const melody = [
          { freq: 523.25, start: 0, dur: 0.14 },
          { freq: 659.25, start: 0.12, dur: 0.14 },
          { freq: 783.99, start: 0.24, dur: 0.16 },
          { freq: 1046.5, start: 0.38, dur: 0.5 },
        ];
        for (const n of melody) {
          this.addWarmHornNote(voice, n.freq, n.start, n.dur, 0.36);
          this.addNoteBurst(voice, 'sine', n.freq * 2, n.start, n.dur * 0.8, 0.16);
        }
        this.addWarmHornNote(voice, 659.25, 0.38, 0.48, 0.22);
        this.addWarmHornNote(voice, 783.99, 0.38, 0.48, 0.22);
        break;
      }

      case 'defeat': {
        // Descending melancholic cadence
        const melody = [
          { freq: 392.0, start: 0, dur: 0.2 },
          { freq: 369.99, start: 0.19, dur: 0.2 },
          { freq: 349.23, start: 0.38, dur: 0.2 },
          { freq: 293.66, start: 0.56, dur: 0.28 },
        ];
        for (const n of melody) {
          this.addWarmHornNote(voice, n.freq, n.start, n.dur, 0.34);
        }
        break;
      }
    }
  }

  public playBossPhaseRoar(): void {
    const voice = this.host.createVoice({
      bus: 'sfx',
      tag: 'boss:phase2',
      durationSec: 0.85,
      gain: 0.9,
    });
    if (!voice) return;

    this.addSubThump(voice, 92, 26, 0.65, 0.85);
    this.addFmTone(voice, 'sawtooth', 148, 72, 28, 64, 0.72, 0.42);
    this.addFilteredNoise(voice, 'pink', 'bandpass', 420, 1100, 2.2, 0.74, 0.46);
  }

  public playSuddenDeathAlarm(): void {
    const voice = this.host.createVoice({
      bus: 'ui',
      tag: 'event:sudden_death',
      durationSec: 0.66,
      gain: 0.72,
    });
    if (!voice) return;

    // Twin urgent war-horn alarm pulses
    this.addWarmHornNote(voice, 440, 0, 0.24, 0.44);
    this.addWarmHornNote(voice, 466.16, 0, 0.24, 0.28); // Dissonant tension semitone
    this.addWarmHornNote(voice, 554.37, 0.28, 0.32, 0.5);
    this.addWarmHornNote(voice, 587.33, 0.28, 0.32, 0.3);
  }

  public playUltimateActivation(): void {
    const voice = this.host.createVoice({
      bus: 'sfx',
      tag: 'event:ultimate_activation',
      durationSec: 0.76,
      gain: 0.88,
    });
    if (!voice) return;

    this.addSubThump(voice, 130, 34, 0.32, 0.7);
    this.addToneSweep(voice, 'sawtooth', 260, 1046.5, 0.26, 0.24);
    this.addUltimatePowChord(voice);
  }

  /** Joyful synthesized Sleigh-Bell Christmas chime for Season 3 holiday cheers & rewards! */
  public playChristmasJingle(): void {
    const voice = this.host.createVoice({
      bus: 'ui',
      tag: 'event:christmas_jingle',
      durationSec: 0.95,
      gain: 0.66,
    });
    if (!voice) return;

    // Bright celesta/sleigh-bell holiday cadence (E6-E6-E6 -> G6 -> C6-D6-E6 sparkle)
    const notes = [
      { freq: 1318.51, start: 0.0, dur: 0.14 },
      { freq: 1318.51, start: 0.12, dur: 0.14 },
      { freq: 1567.98, start: 0.25, dur: 0.18 },
      { freq: 1975.53, start: 0.39, dur: 0.18 },
      { freq: 2093.0, start: 0.52, dur: 0.38 },
    ];
    for (const n of notes) {
      this.addNoteBurst(voice, 'sine', n.freq, n.start, n.dur, 0.26);
      this.addNoteBurst(voice, 'triangle', n.freq * 2, n.start, n.dur * 0.65, 0.1);
    }
    // Crisp sleigh-bell metallic shimmer
    this.addFilteredNoise(voice, 'white', 'highpass', 5200, 6800, 2.4, 0.22, 0.18, 0.02);
    this.addFilteredNoise(voice, 'white', 'highpass', 5600, 7400, 2.4, 0.26, 0.16, 0.25);
  }

  /** Plays any of the 7 unlockable Story Campaign custom Sound Packs & Fanfares. */
  public playStorySound(soundId: StorySoundId): void {
    const isFanfare =
      soundId === 'fanfare_valkyrie_choir' ||
      soundId === 'fanfare_sovereign_coronation' ||
      soundId === 'horn_war_rally';
    const duration =
      soundId === 'fanfare_sovereign_coronation'
        ? 1.55
        : soundId === 'fanfare_valkyrie_choir'
          ? 1.3
          : soundId === 'sfx_dragon_roar'
            ? 1.05
            : soundId === 'horn_war_rally'
              ? 0.92
              : 0.65;

    const voice = this.host.createVoice({
      bus: isFanfare ? 'ui' : 'sfx',
      tag: `story:${soundId}`,
      durationSec: duration,
      gain: isFanfare ? 0.78 : 0.85,
    });
    if (!voice) return;

    switch (soundId) {
      case 'horn_war_rally': {
        // Deep medieval brass war horn rallying fifth (D3 -> A3 -> D4)
        this.addWarmHornNote(voice, 146.83, 0, 0.36, 0.44);
        this.addWarmHornNote(voice, 220.0, 0.14, 0.44, 0.42);
        this.addWarmHornNote(voice, 293.66, 0.3, 0.56, 0.36);
        this.addFilteredNoise(voice, 'pink', 'bandpass', 420, 260, 2.4, 0.4, 0.16, 0.05);
        break;
      }

      case 'sfx_glacial_crack': {
        // Sharp alpine ice fracture + sparkling crystalline shimmer
        this.addSubThump(voice, 175, 52, 0.24, 0.52);
        this.addFilteredNoise(voice, 'white', 'highpass', 3800, 1900, 2.1, 0.34, 0.46);
        const notes = [1567.98, 2093.0, 2637.02, 3135.96]; // G6, C7, E7, G7
        notes.forEach((f, idx) => {
          this.addNoteBurst(voice, 'sine', f, idx * 0.035, 0.32, 0.26);
          this.addNoteBurst(voice, 'triangle', f * 0.5, idx * 0.035, 0.2, 0.14);
        });
        break;
      }

      case 'sfx_thunder_cannon': {
        // Stormspire lightning crackle + rolling bass thunderclap
        this.addSubThump(voice, 130, 24, 0.48, 0.82);
        this.addFmTone(voice, 'sawtooth', 1120, 160, 128, 310, 0.28, 0.4);
        this.addFilteredNoise(voice, 'white', 'highpass', 3400, 1100, 2.2, 0.24, 0.44);
        this.addFilteredNoise(voice, 'pink', 'lowpass', 620, 95, 1.2, 0.6, 0.52, 0.05);
        break;
      }

      case 'sfx_arcane_chime': {
        // Starweaver astral twilight harmonic bell cascade
        const notes = [587.33, 880.0, 1174.66, 1479.98, 1760.0]; // D5, A5, D6, F#6, A6
        notes.forEach((f, idx) => {
          this.addNoteBurst(voice, 'sine', f, idx * 0.042, 0.42, 0.26);
          this.addNoteBurst(voice, 'triangle', f * 1.5, idx * 0.042 + 0.015, 0.26, 0.12);
        });
        this.addToneSweep(voice, 'sine', 293.66, 587.33, 0.36, 0.2);
        break;
      }

      case 'sfx_dragon_roar': {
        // Ferocious magma wyrm draconic war-roar
        this.addSubThump(voice, 115, 28, 0.85, 0.86);
        this.addFmTone(voice, 'sawtooth', 240, 68, 42, 165, 0.92, 0.54);
        this.addFilteredNoise(voice, 'pink', 'bandpass', 540, 1450, 2.6, 0.72, 0.48, 0.04);
        this.addFilteredNoise(voice, 'white', 'bandpass', 1800, 420, 1.9, 0.58, 0.3, 0.12);
        break;
      }

      case 'fanfare_valkyrie_choir': {
        // Radiant sunlit cathedral brass & harmonic triad flourish (G4-B4-D5-G5)
        this.addWarmHornNote(voice, 392.0, 0, 0.34, 0.34);
        this.addWarmHornNote(voice, 493.88, 0.12, 0.38, 0.34);
        this.addWarmHornNote(voice, 587.33, 0.24, 0.48, 0.38);
        this.addWarmHornNote(voice, 783.99, 0.38, 0.84, 0.44);
        this.addNoteBurst(voice, 'sine', 1567.98, 0.4, 0.72, 0.22);
        this.addNoteBurst(voice, 'triangle', 1174.66, 0.42, 0.68, 0.18);
        break;
      }

      case 'fanfare_sovereign_coronation': {
        // Imperial grand coronation brass & chime symphony (C4-E4-G4-C5-E5-G5-C6)
        const brass = [
          { f: 261.63, t: 0.0, d: 0.36, g: 0.36 },
          { f: 329.63, t: 0.14, d: 0.36, g: 0.36 },
          { f: 392.0, t: 0.28, d: 0.4, g: 0.4 },
          { f: 523.25, t: 0.44, d: 0.98, g: 0.46 },
          { f: 659.25, t: 0.48, d: 0.94, g: 0.32 },
          { f: 783.99, t: 0.52, d: 0.9, g: 0.28 },
        ];
        for (const n of brass) {
          this.addWarmHornNote(voice, n.f, n.t, n.d, n.g);
        }
        // Royal bell shimmer over the tonic summit
        this.addNoteBurst(voice, 'sine', 1046.5, 0.46, 0.85, 0.24);
        this.addNoteBurst(voice, 'sine', 1567.98, 0.56, 0.78, 0.2);
        this.addNoteBurst(voice, 'triangle', 2093.0, 0.66, 0.7, 0.16);
        this.addSubThump(voice, 130.81, 65.41, 0.5, 0.42, 0.44);
        break;
      }
    }
  }

  private addUltimatePowChord(voice: VoiceHandle): void {
    const { ctx, now, output } = voice;
    const chord = [261.63, 392.0, 523.25, 659.25]; // C4, G4, C5, E5
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(520, now);
    filter.frequency.exponentialRampToValueAtTime(3800, now + 0.14);
    filter.frequency.exponentialRampToValueAtTime(1200, now + 0.72);
    filter.connect(output);
    voice.trackNode(filter);

    chord.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx < 2 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.005, now + 0.7);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.18, now + 0.04);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.74);

      osc.connect(env);
      env.connect(filter);

      voice.trackSource(osc);
      voice.trackNode(env);

      osc.start(now);
      osc.stop(now + 0.75);
    });
  }

  private addSubThump(
    voice: VoiceHandle,
    startFreq: number,
    endFreq: number,
    duration: number,
    peakGain: number,
    offset = 0,
  ): void {
    const { ctx, now, output } = voice;
    const t0 = now + offset;
    const t1 = t0 + Math.max(0.03, duration);

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(safeExpTarget(startFreq), t0);
    osc.frequency.exponentialRampToValueAtTime(safeExpTarget(endFreq), t1);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(peakGain, t0 + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, t1);

    osc.connect(env);
    env.connect(output);

    voice.trackSource(osc);
    voice.trackNode(env);

    osc.start(t0);
    osc.stop(t1 + 0.01);
  }

  private addToneSweep(
    voice: VoiceHandle,
    type: OscillatorType,
    startFreq: number,
    endFreq: number,
    duration: number,
    peakGain: number,
    offset = 0,
  ): void {
    const { ctx, now, output } = voice;
    const t0 = now + offset;
    const t1 = t0 + Math.max(0.02, duration);

    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(safeExpTarget(startFreq), t0);
    osc.frequency.exponentialRampToValueAtTime(safeExpTarget(endFreq), t1);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(peakGain, t0 + Math.min(0.015, duration * 0.2));
    env.gain.exponentialRampToValueAtTime(0.0001, t1);

    osc.connect(env);
    env.connect(output);

    voice.trackSource(osc);
    voice.trackNode(env);

    osc.start(t0);
    osc.stop(t1 + 0.01);
  }

  private addFmTone(
    voice: VoiceHandle,
    carrierType: OscillatorType,
    startFreq: number,
    endFreq: number,
    modFreq: number,
    modDepth: number,
    duration: number,
    peakGain: number,
    offset = 0,
  ): void {
    const { ctx, now, output } = voice;
    const t0 = now + offset;
    const t1 = t0 + Math.max(0.03, duration);

    const carrier = ctx.createOscillator();
    carrier.type = carrierType;
    carrier.frequency.setValueAtTime(safeExpTarget(startFreq), t0);
    carrier.frequency.exponentialRampToValueAtTime(safeExpTarget(endFreq), t1);

    const mod = ctx.createOscillator();
    mod.type = 'sine';
    mod.frequency.setValueAtTime(safeExpTarget(modFreq), t0);

    const modGain = ctx.createGain();
    modGain.gain.setValueAtTime(modDepth, t0);
    modGain.gain.exponentialRampToValueAtTime(safeExpTarget(modDepth * 0.2), t1);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(peakGain, t0 + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, t1);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(env);
    env.connect(output);

    voice.trackSource(carrier);
    voice.trackSource(mod);
    voice.trackNode(modGain);
    voice.trackNode(env);

    mod.start(t0);
    carrier.start(t0);
    mod.stop(t1 + 0.01);
    carrier.stop(t1 + 0.01);
  }

  private addFilteredNoise(
    voice: VoiceHandle,
    color: 'white' | 'pink',
    filterType: BiquadFilterType,
    freqStart: number,
    freqEnd: number,
    q: number,
    duration: number,
    peakGain: number,
    offset = 0,
  ): void {
    const { ctx, now, output } = voice;
    const buffer =
      color === 'pink'
        ? this.host.getPinkNoiseBuffer() ?? this.host.getWhiteNoiseBuffer()
        : this.host.getWhiteNoiseBuffer();
    if (!buffer) return;

    const t0 = now + offset;
    const t1 = t0 + Math.max(0.02, duration);

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.setValueAtTime(q, t0);
    filter.frequency.setValueAtTime(safeExpTarget(freqStart), t0);
    filter.frequency.exponentialRampToValueAtTime(safeExpTarget(freqEnd), t1);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(peakGain, t0 + Math.min(0.015, duration * 0.15));
    env.gain.exponentialRampToValueAtTime(0.0001, t1);

    src.connect(filter);
    filter.connect(env);
    env.connect(output);

    voice.trackSource(src);
    voice.trackNode(filter);
    voice.trackNode(env);

    src.start(t0);
    src.stop(t1 + 0.01);
  }

  private addNoteBurst(
    voice: VoiceHandle,
    type: OscillatorType,
    freq: number,
    offset: number,
    duration: number,
    peakGain: number,
  ): void {
    const { ctx, now, output } = voice;
    const t0 = now + offset;
    const t1 = t0 + Math.max(0.02, duration);

    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(safeExpTarget(freq), t0);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(peakGain, t0 + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, t1);

    osc.connect(env);
    env.connect(output);

    voice.trackSource(osc);
    voice.trackNode(env);

    osc.start(t0);
    osc.stop(t1 + 0.01);
  }

  private addWarmHornNote(
    voice: VoiceHandle,
    freq: number,
    offset: number,
    duration: number,
    peakGain: number,
  ): void {
    const { ctx, now, output } = voice;
    const t0 = now + offset;
    const t1 = t0 + Math.max(0.04, duration);

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(safeExpTarget(freq), t0);

    const sub = ctx.createOscillator();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(safeExpTarget(freq * 0.5), t0);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.setValueAtTime(1.8, t0);
    filter.frequency.setValueAtTime(safeExpTarget(freq * 1.4), t0);
    filter.frequency.exponentialRampToValueAtTime(safeExpTarget(freq * 4.2), t0 + 0.05);
    filter.frequency.exponentialRampToValueAtTime(safeExpTarget(freq * 1.8), t1);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(peakGain, t0 + 0.02);
    env.gain.exponentialRampToValueAtTime(0.0001, t1);

    osc.connect(filter);
    sub.connect(filter);
    filter.connect(env);
    env.connect(output);

    voice.trackSource(osc);
    voice.trackSource(sub);
    voice.trackNode(filter);
    voice.trackNode(env);

    osc.start(t0);
    sub.start(t0);
    osc.stop(t1 + 0.01);
    sub.stop(t1 + 0.01);
  }

  private addFormantSyllable(
    voice: VoiceHandle,
    params: {
      startOffset: number;
      duration: number;
      pitchStart: number;
      pitchMid: number;
      pitchEnd: number;
      formants: FormantBand[];
    },
  ): void {
    const { ctx, now, output } = voice;
    const t0 = now + params.startOffset;
    const tMid = t0 + params.duration * 0.45;
    const t1 = t0 + params.duration;

    // Glottal source with expressive vocal pitch contour
    const glottis = ctx.createOscillator();
    glottis.type = 'sawtooth';
    glottis.frequency.setValueAtTime(safeExpTarget(params.pitchStart), t0);
    glottis.frequency.exponentialRampToValueAtTime(safeExpTarget(params.pitchMid), tMid);
    glottis.frequency.exponentialRampToValueAtTime(safeExpTarget(params.pitchEnd), t1);

    const masterEnv = ctx.createGain();
    masterEnv.gain.setValueAtTime(0.0001, t0);
    masterEnv.gain.linearRampToValueAtTime(0.65, t0 + 0.022);
    masterEnv.gain.exponentialRampToValueAtTime(0.0001, t1);
    masterEnv.connect(output);

    voice.trackSource(glottis);
    voice.trackNode(masterEnv);

    // Parallel vocal tract formant bandpass resonators
    for (const band of params.formants) {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.setValueAtTime(band.q, t0);
      bp.frequency.setValueAtTime(safeExpTarget(band.freqStart), t0);
      bp.frequency.exponentialRampToValueAtTime(safeExpTarget(band.freqEnd), t1);

      const bandGain = ctx.createGain();
      bandGain.gain.setValueAtTime(band.gain, t0);

      glottis.connect(bp);
      bp.connect(bandGain);
      bandGain.connect(masterEnv);

      voice.trackNode(bp);
      voice.trackNode(bandGain);
    }

    glottis.start(t0);
    glottis.stop(t1 + 0.015);
  }
}
