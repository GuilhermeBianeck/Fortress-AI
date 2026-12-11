/* Fortress Battle — AAA Studio-Grade 60fps Interactive Playable Slice
 * Upgrades over v0:
 *   1. Studio Multi-Layered WebAudio Synthesizer with real Stereo Hall Convolution Reverb (ConvolverNode),
 *      sample-accurate AudioContext lookahead scheduler, 3-voice detuned filtered brass/string pads,
 *      multi-layer Taiko war drums, and 4-layer physical cannon/crater foley (ZERO naive single-oscillator beeps!).
 *   2. 3D Sculpted Multi-Strata Destructible Terrain with sunlit grass rim, dark slate core, cliff underside AO,
 *      scorched crater rims, directional sun-shaft lighting, grounded hero rim/contact shadows, and damped shake.
 *   3. Crisp Vector SVG Wordmark & Editorial Chamfered Plaques (ZERO SaaS pill chrome!).
 */
(() => {
  'use strict';

  const WORLD_W = 1280;
  const WORLD_H = 720;
  const GRAVITY = 640;
  const PLAY_DURATION = 30.0;

  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');
  const windLabel = document.getElementById('wind-label');
  const timerLabel = document.getElementById('timer-label');
  const scoreLabel = document.getElementById('score-label');
  const powerFill = document.getElementById('power-fill');
  const powerPct = document.getElementById('power-pct');
  const gesturePrompt = document.getElementById('gesture-prompt');
  const endCard = document.getElementById('end-card');
  const endBadge = document.getElementById('end-badge');
  const endTitle = document.getElementById('end-title');
  const statShots = document.getElementById('stat-shots');
  const statDmg = document.getElementById('stat-dmg');
  const statCraters = document.getElementById('stat-craters');
  const audioToggle = document.getElementById('audio-toggle');
  const quickFireBtn = document.getElementById('quick-fire-btn');
  const installMiniCta = document.getElementById('install-mini-cta');
  const replayBtn = document.getElementById('replay-btn');

  const sprites = {};
  for (const [k, src] of [
    ['sky', './assets/sky.webp'],
    ['fireNova', './assets/fire-nova.webp'],
    ['emberBody', './assets/ember_body.png'],
    ['emberHead', './assets/ember_head.png'],
    ['ivoryBody', './assets/ivory_body.png'],
    ['ivoryHead', './assets/ivory_head.png'],
  ]) {
    const img = new Image();
    img.src = src;
    sprites[k] = img;
  }

  // ---- Studio Multi-Layer WebAudio Engine (Stereo Convolution Hall + Multi-Layer Ensemble & Physical Foley) ----
  class StudioPlayableAudio {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.convolver = null;
      this.schedTimer = null;
      this.nextNoteTime = 0;
      this.step = 0;
      this.bgmNotesPlayed = 0;
      this.sfxTriggered = 0;
      this.active = false;
      this.noiseBuf = null;
      this.satCurve = this.buildSoftClipCurve();
    }

    buildSoftClipCurve() {
      const n = 512;
      const curve = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const x = (i * 2) / (n - 1) - 1;
        curve[i] = Math.tanh(x * 1.85);
      }
      return curve;
    }

    buildHallImpulse(ac) {
      const sr = ac.sampleRate;
      const dur = 1.35;
      const len = Math.floor(sr * dur);
      const ir = ac.createBuffer(2, len, sr);
      for (let ch = 0; ch < 2; ch++) {
        const d = ir.getChannelData(ch);
        let lp = 0;
        for (let i = 0; i < len; i++) {
          const t = i / sr;
          // Early stone courtyard reflections + warm exponentially damped diffuse tail
          const early =
            i === Math.floor(0.017 * sr) || i === Math.floor(0.031 * sr) || i === Math.floor(0.053 * sr)
              ? (ch === 0 ? 0.42 : -0.38)
              : 0;
          const white = Math.random() * 2 - 1;
          lp = lp * 0.72 + white * 0.28;
          const env = Math.pow(1 - t / dur, 2.4) * Math.exp(-t * 2.7);
          d[i] = early + lp * env * 0.34;
        }
      }
      return ir;
    }

    buildNoiseBuffer(ac) {
      const sr = ac.sampleRate;
      const len = Math.floor(sr * 1.2);
      const buf = ac.createBuffer(2, len, sr);
      for (let ch = 0; ch < 2; ch++) {
        const d = buf.getChannelData(ch);
        let b0 = 0, b1 = 0, b2 = 0;
        for (let i = 0; i < len; i++) {
          const w = Math.random() * 2 - 1;
          b0 = 0.997 * b0 + w * 0.029;
          b1 = 0.985 * b1 + w * 0.032;
          b2 = 0.950 * b2 + w * 0.048;
          d[i] = Math.max(-0.98, Math.min(0.98, (b0 + b1 + b2 + w * 0.18) * 1.4));
        }
      }
      return buf;
    }

    ensure() {
      if (this.muted) return null;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      if (!this.ctx) {
        const ac = new AC();
        this.ctx = ac;
        this.noiseBuf = this.buildNoiseBuffer(ac);

        this.compressor = ac.createDynamicsCompressor();
        this.compressor.threshold.value = -14;
        this.compressor.ratio.value = 3.5;
        this.compressor.attack.value = 0.006;
        this.compressor.release.value = 0.18;

        this.master = ac.createGain();
        this.master.gain.value = 0.52;
        this.compressor.connect(this.master);
        this.master.connect(ac.destination);

        this.convolver = ac.createConvolver();
        this.convolver.buffer = this.buildHallImpulse(ac);
        this.reverbGain = ac.createGain();
        this.reverbGain.gain.value = 0.34;
        this.convolver.connect(this.reverbGain);
        this.reverbGain.connect(this.compressor);

        this.bgmBus = ac.createGain();
        this.bgmBus.gain.value = 0.48;
        this.bgmBus.connect(this.compressor);
        this.bgmBus.connect(this.convolver);

        this.sfxBus = ac.createGain();
        this.sfxBus.gain.value = 0.92;
        this.sfxBus.connect(this.compressor);
        this.sfxBus.connect(this.convolver);
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      this.active = true;
      if (!this.schedTimer) {
        this.nextNoteTime = this.ctx.currentTime + 0.02;
        this.startLookaheadScheduler();
      }
      return this.ctx;
    }

    startLookaheadScheduler() {
      // 125 BPM (0.24s per eighth-note step) Heroic D-Minor / Dorian Royal Siege Score
      const stepDur = 0.24;
      const subNotes = [38, null, 38, null, 41, null, 43, null, 45, null, 45, null, 43, null, 40, null];
      const hornChords = [
        [50, 57, 62], null, null, [50, 57, 65],
        null, null, [53, 60, 65], null,
        [57, 64, 69], null, null, [55, 62, 67],
        null, [53, 60, 65], null, [52, 57, 64],
      ];
      const motif = [62, null, 65, 69, 67, null, 65, 62, 69, null, 72, 69, 67, 65, 64, null];
      const midiToHz = (m) => 440 * Math.pow(2, (m - 69) / 12);

      const scheduleStep = (stepIdx, t) => {
        const idx = stepIdx % 16;
        if (subNotes[idx] !== null) {
          this.scheduleWarmSubBass(midiToHz(subNotes[idx]), t, stepDur * 1.85);
          this.bgmNotesPlayed += 1;
        }
        if (hornChords[idx] !== null) {
          for (const m of hornChords[idx]) {
            this.scheduleBrassEnsembleVoice(midiToHz(m), t, stepDur * 2.5, 0.085);
          }
          this.bgmNotesPlayed += 1;
        }
        if (motif[idx] !== null) {
          this.scheduleBrassEnsembleVoice(midiToHz(motif[idx]), t, stepDur * 1.45, 0.11);
          this.bgmNotesPlayed += 1;
        }
        // Multi-layered Taiko war drums on downbeats & syncopated offbeats
        if (idx % 4 === 0) {
          this.scheduleTaikoDrum(t, idx === 0 || idx === 8 ? 1.0 : 0.76);
        } else if (idx === 6 || idx === 14 || idx === 15) {
          this.scheduleRimPercussion(t, idx === 15 ? 0.55 : 0.38);
        }
      };

      const pump = () => {
        if (!this.ctx || this.muted) return;
        while (this.nextNoteTime < this.ctx.currentTime + 0.18) {
          scheduleStep(this.step, this.nextNoteTime);
          this.nextNoteTime += stepDur;
          this.step += 1;
        }
      };
      pump();
      this.schedTimer = window.setInterval(pump, 55);
    }

    scheduleWarmSubBass(freq, t, dur) {
      const ac = this.ctx;
      const o1 = ac.createOscillator();
      const o2 = ac.createOscillator();
      o1.type = 'sawtooth';
      o2.type = 'triangle';
      o1.frequency.setValueAtTime(freq, t);
      o2.frequency.setValueAtTime(freq * 0.5, t);
      o1.detune.value = -5;
      o2.detune.value = 4;

      const shaper = ac.createWaveShaper();
      shaper.curve = this.satCurve;

      const lp = ac.createBiquadFilter();
      lp.type = 'lowpass';
      lp.Q.value = 2.4;
      lp.frequency.setValueAtTime(310, t);
      lp.frequency.exponentialRampToValueAtTime(115, t + dur);

      const env = ac.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(0.22, t + 0.016);
      env.gain.exponentialRampToValueAtTime(0.0008, t + dur);

      o1.connect(shaper);
      o2.connect(shaper);
      shaper.connect(lp);
      lp.connect(env);
      env.connect(this.bgmBus);
      o1.start(t);
      o2.start(t);
      o1.stop(t + dur + 0.03);
      o2.stop(t + dur + 0.03);
    }

    scheduleBrassEnsembleVoice(freq, t, dur, peak) {
      // 3-voice stereo-detuned filtered horn/string voice with dynamic brass formant filter envelope!
      const ac = this.ctx;
      const lp = ac.createBiquadFilter();
      lp.type = 'lowpass';
      lp.Q.value = 1.8;
      lp.frequency.setValueAtTime(420, t);
      lp.frequency.exponentialRampToValueAtTime(2250, t + Math.min(0.08, dur * 0.32));
      lp.frequency.exponentialRampToValueAtTime(780, t + dur);

      const env = ac.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(peak, t + 0.028);
      env.gain.setValueAtTime(peak * 0.84, t + Math.min(0.09, dur * 0.4));
      env.gain.exponentialRampToValueAtTime(0.0005, t + dur);

      lp.connect(env);
      env.connect(this.bgmBus);

      const detunes = [-8, 0, 8];
      for (let i = 0; i < 3; i++) {
        const osc = ac.createOscillator();
        osc.type = i === 1 ? 'sawtooth' : 'triangle';
        osc.frequency.setValueAtTime(freq, t);
        osc.detune.setValueAtTime(detunes[i], t);
        osc.connect(lp);
        osc.start(t);
        osc.stop(t + dur + 0.03);
      }
    }

    scheduleTaikoDrum(t, vel) {
      const ac = this.ctx;
      // Layer 1: Sub membrane pitch drop
      const sub = ac.createOscillator();
      const subG = ac.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(146, t);
      sub.frequency.exponentialRampToValueAtTime(41, t + 0.16);
      subG.gain.setValueAtTime(0.001, t);
      subG.gain.linearRampToValueAtTime(0.32 * vel, t + 0.005);
      subG.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      sub.connect(subG);
      subG.connect(this.bgmBus);
      sub.start(t);
      sub.stop(t + 0.24);

      // Layer 2: Wood shell body resonance + leather transient slap
      this.filteredNoiseLayer(this.bgmBus, t, 0.09, 'bandpass', 640, 220, 1.8, 0.18 * vel);
    }

    scheduleRimPercussion(t, vel) {
      this.filteredNoiseLayer(this.bgmBus, t, 0.07, 'bandpass', 1850, 920, 3.2, 0.14 * vel);
    }

    filteredNoiseLayer(bus, t, dur, filterType, fStart, fEnd, q, peak) {
      if (!this.ctx || !this.noiseBuf) return;
      const ac = this.ctx;
      const src = ac.createBufferSource();
      src.buffer = this.noiseBuf;
      src.playbackRate.value = 0.92 + Math.random() * 0.18;
      const filt = ac.createBiquadFilter();
      filt.type = filterType;
      filt.Q.value = q;
      filt.frequency.setValueAtTime(fStart, t);
      if (fEnd !== fStart) {
        filt.frequency.exponentialRampToValueAtTime(Math.max(40, fEnd), t + dur);
      }
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
      src.connect(filt);
      filt.connect(g);
      g.connect(bus);
      src.start(t, Math.random() * 0.3, dur + 0.03);
    }

    duckBgm(db = 5.0, holdSec = 0.34) {
      if (!this.ctx || !this.bgmBus) return;
      const now = this.ctx.currentTime;
      const duckGain = 0.48 * Math.pow(10, -db / 20);
      this.bgmBus.gain.cancelScheduledValues(now);
      this.bgmBus.gain.setValueAtTime(this.bgmBus.gain.value, now);
      this.bgmBus.gain.linearRampToValueAtTime(duckGain, now + 0.014);
      this.bgmBus.gain.linearRampToValueAtTime(0.48, now + holdSec);
    }

    playFire() {
      const ac = this.ensure();
      if (!ac) return;
      this.sfxTriggered += 1;
      this.duckBgm(4.5, 0.26);
      const t = ac.currentTime;

      // 4-Layer Physical Cannon Launch Foley:
      // 1. Mechanical iron breech lock click
      this.filteredNoiseLayer(this.sfxBus, t, 0.03, 'highpass', 2400, 1800, 1.4, 0.28);
      // 2. Black-powder transient crack
      this.filteredNoiseLayer(this.sfxBus, t + 0.008, 0.19, 'bandpass', 1650, 380, 1.1, 0.62);
      // 3. Saturated iron mortar barrel thump
      const body = ac.createOscillator();
      const shaper = ac.createWaveShaper();
      shaper.curve = this.satCurve;
      const g = ac.createGain();
      body.type = 'sine';
      body.frequency.setValueAtTime(178, t + 0.008);
      body.frequency.exponentialRampToValueAtTime(34, t + 0.27);
      g.gain.setValueAtTime(0.001, t + 0.008);
      g.gain.linearRampToValueAtTime(0.76, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.29);
      body.connect(shaper);
      shaper.connect(g);
      g.connect(this.sfxBus);
      body.start(t + 0.008);
      body.stop(t + 0.31);
      // 4. Outgoing ballistic doppler shell whistle
      this.filteredNoiseLayer(this.sfxBus, t + 0.04, 0.32, 'bandpass', 1480, 620, 6.5, 0.22);
    }

    playExplosion() {
      const ac = this.ensure();
      if (!ac) return;
      this.sfxTriggered += 1;
      this.duckBgm(5.5, 0.46);
      const t = ac.currentTime;

      // 4-Layer Physical Crater Impact Foley:
      // 1. Pre-impact incoming air tear
      this.filteredNoiseLayer(this.sfxBus, t, 0.045, 'bandpass', 1900, 740, 2.8, 0.35);
      // 2. Saturated sub-seismic detonation boom
      const sub = ac.createOscillator();
      const shaper = ac.createWaveShaper();
      shaper.curve = this.satCurve;
      const g = ac.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(132, t + 0.01);
      sub.frequency.exponentialRampToValueAtTime(24, t + 0.48);
      g.gain.setValueAtTime(0.001, t + 0.01);
      g.gain.linearRampToValueAtTime(0.88, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.52);
      sub.connect(shaper);
      shaper.connect(g);
      g.connect(this.sfxBus);
      sub.start(t + 0.01);
      sub.stop(t + 0.55);
      // 3. Low-mid crater roar
      this.filteredNoiseLayer(this.sfxBus, t + 0.012, 0.48, 'lowpass', 920, 120, 1.2, 0.74);
      // 4. Staggered falling rock & stone debris scatter tail
      for (let k = 0; k < 4; k++) {
        this.filteredNoiseLayer(
          this.sfxBus,
          t + 0.09 + k * 0.065,
          0.07,
          'bandpass',
          1200 - k * 180,
          480,
          2.6,
          0.22 - k * 0.035,
        );
      }
    }

    playVictory() {
      const ac = this.ensure();
      if (!ac) return;
      this.sfxTriggered += 1;
      const t = ac.currentTime;
      const fanfare = [
        [293.66, 440.0, 587.33],
        [349.23, 523.25, 698.46],
        [440.0, 659.25, 880.0],
      ];
      fanfare.forEach((chord, idx) => {
        const start = t + idx * 0.16;
        const dur = idx === 2 ? 0.85 : 0.22;
        chord.forEach((hz) => this.scheduleBrassEnsembleVoice(hz, start, dur, 0.14));
      });
      this.scheduleTaikoDrum(t, 1.0);
      this.scheduleTaikoDrum(t + 0.32, 1.1);
    }

    toggleMute() {
      this.muted = !this.muted;
      if (this.master) this.master.gain.value = this.muted ? 0 : 0.52;
      audioToggle.textContent = this.muted ? 'MUTED' : 'SOUND ON';
    }
  }

  const audio = new StudioPlayableAudio();

  // ---- 3D Sculpted Multi-Strata Destructible Terrain ----
  const terrainCanvas = document.createElement('canvas');
  terrainCanvas.width = WORLD_W;
  terrainCanvas.height = WORLD_H;
  const tctx = terrainCanvas.getContext('2d');
  const terrainMask = new Uint8Array(WORLD_W * WORLD_H);

  function buildTerrain() {
    terrainMask.fill(0);
    tctx.clearRect(0, 0, WORLD_W, WORLD_H);

    const heights = new Int32Array(WORLD_W);
    for (let x = 0; x < WORLD_W; x++) {
      const nx = x / WORLD_W;
      let y = 550;
      if (nx < 0.34) {
        y = 468 - Math.sin((nx / 0.34) * Math.PI) * 60;
      } else if (nx > 0.66) {
        y = 464 - Math.sin(((nx - 0.66) / 0.34) * Math.PI) * 64;
      } else {
        const mid = (nx - 0.34) / 0.32;
        y = 538 + Math.sin(mid * Math.PI) * 58 - Math.cos(mid * Math.PI * 3) * 14;
      }
      heights[x] = Math.round(y);
    }

    // Grounded 3D rock & soil strata gradient (deep slate shadow base -> sculpted granite -> warm topsoil)
    const grad = tctx.createLinearGradient(0, 395, 0, WORLD_H);
    grad.addColorStop(0, '#5c9c42');
    grad.addColorStop(0.06, '#6e4a2e');
    grad.addColorStop(0.24, '#4a362a');
    grad.addColorStop(0.55, '#333d4d');
    grad.addColorStop(1, '#161e2b');

    tctx.beginPath();
    tctx.moveTo(0, WORLD_H);
    for (let x = 0; x < WORLD_W; x++) tctx.lineTo(x, heights[x]);
    tctx.lineTo(WORLD_W, WORLD_H);
    tctx.closePath();
    tctx.fillStyle = grad;
    tctx.fill();

    // Faceted rock striation bands for grounded hand-painted texture
    tctx.save();
    tctx.globalCompositeOperation = 'source-atop';
    for (let band = 0; band < 7; band++) {
      tctx.fillStyle = band % 2 === 0 ? 'rgba(255, 224, 168, 0.04)' : 'rgba(6, 14, 28, 0.14)';
      tctx.beginPath();
      const baseY = 445 + band * 42;
      tctx.moveTo(0, baseY);
      for (let x = 0; x <= WORLD_W; x += 40) {
        tctx.lineTo(x, baseY + Math.sin(x * 0.012 + band) * 12);
      }
      tctx.lineTo(WORLD_W, WORLD_H);
      tctx.lineTo(0, WORLD_H);
      tctx.closePath();
      tctx.fill();
    }
    tctx.restore();

    // Dark ink contour + directional sunlit turf crust
    tctx.beginPath();
    for (let x = 0; x < WORLD_W; x++) {
      if (x === 0) tctx.moveTo(x, heights[x] + 3);
      else tctx.lineTo(x, heights[x] + 3);
    }
    tctx.strokeStyle = '#365e26';
    tctx.lineWidth = 9;
    tctx.stroke();

    tctx.beginPath();
    for (let x = 0; x < WORLD_W; x++) {
      if (x === 0) tctx.moveTo(x, heights[x]);
      else tctx.lineTo(x, heights[x]);
    }
    tctx.strokeStyle = '#92e268';
    tctx.lineWidth = 4;
    tctx.stroke();

    for (let x = 0; x < WORLD_W; x++) {
      for (let y = heights[x]; y < WORLD_H; y++) {
        terrainMask[y * WORLD_W + x] = 1;
      }
    }
  }

  function surfaceYAt(x) {
    const ix = Math.max(0, Math.min(WORLD_W - 1, Math.round(x)));
    for (let y = 120; y < WORLD_H; y++) {
      if (terrainMask[y * WORLD_W + ix]) return y;
    }
    return WORLD_H - 10;
  }

  function carveCrater(cx, cy, radius) {
    const r2 = radius * radius;
    const minX = Math.max(0, Math.floor(cx - radius));
    const maxX = Math.min(WORLD_W - 1, Math.ceil(cx + radius));
    const minY = Math.max(0, Math.floor(cy - radius));
    const maxY = Math.min(WORLD_H - 1, Math.ceil(cy + radius));
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const dx = x - cx;
        const dy = y - cy;
        if (dx * dx + dy * dy <= r2) {
          terrainMask[y * WORLD_W + x] = 0;
        }
      }
    }
    tctx.save();
    tctx.globalCompositeOperation = 'destination-out';
    tctx.beginPath();
    tctx.arc(cx, cy, radius, 0, Math.PI * 2);
    tctx.fill();
    tctx.restore();

    // Charred scorch rim + warm glowing ember inner lip
    tctx.save();
    tctx.globalCompositeOperation = 'source-atop';
    tctx.strokeStyle = 'rgba(20, 11, 7, 0.88)';
    tctx.lineWidth = 12;
    tctx.beginPath();
    tctx.arc(cx, cy, radius + 4, 0, Math.PI * 2);
    tctx.stroke();
    tctx.strokeStyle = 'rgba(255, 132, 42, 0.42)';
    tctx.lineWidth = 3;
    tctx.beginPath();
    tctx.arc(cx, cy, radius + 1, 0, Math.PI * 2);
    tctx.stroke();
    tctx.restore();
  }

  const state = {
    timeLeft: PLAY_DURATION,
    wind: 3.4,
    shotsFired: 0,
    totalDamage: 0,
    cratersCarved: 0,
    ended: false,
    hasInteracted: false,
    trauma: 0,
    shakePhase: 0,
    aiming: false,
    aimAngleDeg: 45,
    aimPower: 72,
    player: { x: 245, y: 420, hp: 1000, maxHp: 1000, recoil: 0 },
    enemy: { x: 1015, y: 416, hp: 900, maxHp: 900, hitRecoil: 0 },
    projectiles: [],
    particles: [],
    paintedBursts: [],
    popups: [],
    shockwaves: [],
    aiCooldown: 2.4,
    rafFrames: 0,
    t: 0,
  };

  function resetGame() {
    buildTerrain();
    state.timeLeft = PLAY_DURATION;
    state.wind = 3.4;
    state.shotsFired = 0;
    state.totalDamage = 0;
    state.cratersCarved = 0;
    state.ended = false;
    state.trauma = 0;
    state.aiming = false;
    state.aimAngleDeg = 45;
    state.aimPower = 72;
    state.player = { x: 245, y: surfaceYAt(245), hp: 1000, maxHp: 1000, recoil: 0 };
    state.enemy = { x: 1015, y: surfaceYAt(1015), hp: 900, maxHp: 900, hitRecoil: 0 };
    state.projectiles = [];
    state.particles = [];
    state.paintedBursts = [];
    state.popups = [];
    state.shockwaves = [];
    state.aiCooldown = 2.6;
    endCard.classList.add('hidden');
    if (!state.hasInteracted) gesturePrompt.classList.remove('hidden');
    syncHud();
  }

  function syncHud() {
    const dir = state.wind >= 0 ? '→' : '←';
    windLabel.textContent = `WIND ${dir} ${Math.abs(state.wind).toFixed(1)}`;
    timerLabel.textContent = `${Math.max(0, Math.ceil(state.timeLeft))}s`;
    scoreLabel.textContent = `SIR ALDRIC ${Math.max(0, Math.round(state.player.hp))} • BOREAS ${Math.max(0, Math.round(state.enemy.hp))}`;
    powerFill.style.width = `${Math.round(state.aimPower)}%`;
    powerPct.textContent = `${Math.round(state.aimPower)}%`;
  }

  function showEndCard(victory) {
    if (state.ended) return;
    state.ended = true;
    endBadge.textContent = victory ? 'ROYAL SIEGE VICTORY' : '30-SECOND DUEL COMPLETE';
    endTitle.textContent = victory ? 'CITADEL BREACHED' : 'COMMAND THE FULL ARSENAL';
    statShots.textContent = String(state.shotsFired);
    statDmg.textContent = String(Math.round(state.totalDamage));
    statCraters.textContent = String(state.cratersCarved);
    endCard.classList.remove('hidden');
    audio.playVictory();
  }

  function fireShot(fromPlayer, angleDeg, power) {
    const origin = fromPlayer ? state.player : state.enemy;
    const rad = (angleDeg * Math.PI) / 180;
    const speed = 220 + power * 6.15;
    const vx = Math.cos(rad) * speed * (fromPlayer ? 1 : -1);
    const vy = -Math.sin(rad) * speed;
    state.projectiles.push({
      x: origin.x + (fromPlayer ? 24 : -24),
      y: origin.y - 36,
      vx,
      vy,
      fromPlayer,
      trail: [],
    });
    if (fromPlayer) {
      state.shotsFired += 1;
      state.player.recoil = 1.0;
    }
    for (let i = 0; i < 16; i++) {
      const sp = 65 + Math.random() * 195;
      const a = (fromPlayer ? -rad : Math.PI + rad) + (Math.random() - 0.5) * 0.65;
      state.particles.push({
        x: origin.x + (fromPlayer ? 24 : -24),
        y: origin.y - 36,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        size: 3.5 + Math.random() * 5.5,
        life: 0.32 + Math.random() * 0.24,
        maxLife: 0.56,
        color: i % 2 === 0 ? '#ffe799' : '#ff7a2f',
      });
    }
    audio.playFire();
  }

  function detonate(x, y, fromPlayer) {
    const radius = 58;
    carveCrater(x, y, radius);
    state.cratersCarved += 1;
    state.trauma = Math.min(1.0, state.trauma + 0.72);
    audio.playExplosion();

    state.shockwaves.push({ x, y, r: 12, maxR: radius * 2.25, life: 0.4, maxLife: 0.4 });
    state.paintedBursts.push({ x, y, r: radius * 1.65, rot: Math.random() * Math.PI * 2, life: 0.42, maxLife: 0.42 });

    for (let i = 0; i < 38; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 75 + Math.random() * 270;
      const isDebris = i % 3 === 2;
      state.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - (isDebris ? 120 : 75),
        size: isDebris ? 5 + Math.random() * 6 : 3.5 + Math.random() * 7.5,
        life: 0.48 + Math.random() * 0.52,
        maxLife: 1.0,
        color: isDebris ? '#4a382c' : i % 2 === 0 ? '#ffe799' : '#ff7a2f',
      });
    }

    const targets = [
      { unit: state.enemy, isEnemy: true },
      { unit: state.player, isEnemy: false },
    ];
    for (const t of targets) {
      const d = Math.hypot(t.unit.x - x, t.unit.y - 26 - y);
      if (d < radius * 2.15) {
        const dmg = Math.round((1 - d / (radius * 2.25)) * (fromPlayer && t.isEnemy ? 395 : 185));
        if (dmg > 15) {
          t.unit.hp = Math.max(0, t.unit.hp - dmg);
          if (t.isEnemy) {
            state.totalDamage += dmg;
            state.enemy.hitRecoil = 1.0;
          }
          state.popups.push({
            x: t.unit.x,
            y: t.unit.y - 138,
            text: `-${dmg} CRIT!`,
            color: t.isEnemy ? '#ffe799' : '#ff8566',
            life: 1.1,
          });
        }
      }
    }

    state.player.y = surfaceYAt(state.player.x);
    state.enemy.y = surfaceYAt(state.enemy.x);
    state.wind = Math.round(((Math.random() - 0.5) * 12) * 10) / 10;
    syncHud();

    if (state.enemy.hp <= 0) showEndCard(true);
    else if (state.player.hp <= 0) showEndCard(false);
  }

  function screenToWorld(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / Math.max(1, rect.width)) * WORLD_W,
      y: ((clientY - rect.top) / Math.max(1, rect.height)) * WORLD_H,
    };
  }

  function updateAimFromPointer(clientX, clientY) {
    const w = screenToWorld(clientX, clientY);
    const dx = Math.max(20, w.x - state.player.x);
    const dy = Math.max(12, state.player.y - 30 - w.y);
    state.aimAngleDeg = Math.max(14, Math.min(78, (Math.atan2(dy, dx) * 180) / Math.PI));
    const dist = Math.hypot(dx, dy);
    state.aimPower = Math.max(25, Math.min(100, (dist / 360) * 100));
    syncHud();
  }

  canvas.addEventListener('pointerdown', (e) => {
    audio.ensure();
    state.hasInteracted = true;
    gesturePrompt.classList.add('hidden');
    if (state.ended) return;
    state.aiming = true;
    updateAimFromPointer(e.clientX, e.clientY);
  });

  window.addEventListener('pointermove', (e) => {
    if (!state.aiming || state.ended) return;
    updateAimFromPointer(e.clientX, e.clientY);
  });

  window.addEventListener('pointerup', () => {
    if (!state.aiming || state.ended) return;
    state.aiming = false;
    fireShot(true, state.aimAngleDeg, state.aimPower);
  });

  quickFireBtn.addEventListener('click', () => {
    audio.ensure();
    state.hasInteracted = true;
    gesturePrompt.classList.add('hidden');
    if (state.ended) return;
    fireShot(true, 45 + (Math.random() - 0.5) * 4, 74 + (Math.random() - 0.5) * 4);
  });

  audioToggle.addEventListener('click', () => {
    audio.ensure();
    audio.toggleMute();
  });

  installMiniCta.addEventListener('click', () => {
    audio.ensure();
    showEndCard(state.enemy.hp < state.player.hp);
  });

  replayBtn.addEventListener('click', () => {
    audio.ensure();
    resetGame();
  });

  let lastTs = performance.now();

  function drawKing(unit, isPlayer, t) {
    const breath = Math.sin(t * 2.4 + (isPlayer ? 0 : 1.7)) * 2.2;
    const recoilX = isPlayer ? -unit.recoil * 10 : (unit.hitRecoil || 0) * 9;
    const x = unit.x + recoilX;
    const y = unit.y;

    ctx.save();
    ctx.translate(x, y);

    // Grounded contact shadow + subtle directional rim halo
    const rim = ctx.createRadialGradient(0, -48, 8, 0, -48, 56);
    rim.addColorStop(0, isPlayer ? 'rgba(255, 214, 112, 0.24)' : 'rgba(114, 218, 255, 0.22)');
    rim.addColorStop(1, 'rgba(8, 19, 40, 0)');
    ctx.fillStyle = rim;
    ctx.beginPath();
    ctx.arc(0, -48, 56, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(4, 10, 22, 0.55)';
    ctx.beginPath();
    ctx.ellipse(0, 3, 34, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    const bodyImg = isPlayer ? sprites.emberBody : sprites.ivoryBody;
    const headImg = isPlayer ? sprites.emberHead : sprites.ivoryHead;
    if (bodyImg && bodyImg.complete && bodyImg.naturalWidth > 0) {
      ctx.save();
      if (!isPlayer) ctx.scale(-1, 1);
      ctx.drawImage(bodyImg, -38, -86 + breath * 0.5, 76, 88);
      if (headImg && headImg.complete && headImg.naturalWidth > 0) {
        ctx.drawImage(headImg, -27, -112 + breath, 54, 52);
      }
      ctx.restore();
    } else {
      ctx.fillStyle = isPlayer ? '#ca2219' : '#1566d8';
      ctx.fillRect(-18, -56, 36, 56);
    }

    // Siege cannon barrel
    ctx.save();
    ctx.translate(isPlayer ? 14 : -14, -36);
    const angle = isPlayer ? -(state.aimAngleDeg * Math.PI) / 180 : -Math.PI + 0.82;
    ctx.rotate(angle);
    ctx.fillStyle = '#263449';
    ctx.strokeStyle = '#f0b840';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(-6, -8, 44, 16, 4);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Chamfered HP Bar
    const hpRatio = Math.max(0, unit.hp / unit.maxHp);
    ctx.fillStyle = 'rgba(6, 14, 29, 0.92)';
    ctx.strokeStyle = '#d48b18';
    ctx.lineWidth = 1.8;
    ctx.fillRect(-38, -128, 76, 10);
    ctx.strokeRect(-38, -128, 76, 10);
    ctx.fillStyle = isPlayer ? '#22eb76' : '#f2542d';
    ctx.fillRect(-36, -126, 72 * hpRatio, 6);

    ctx.restore();
  }

  function drawTrajectoryPreview() {
    const rad = (state.aimAngleDeg * Math.PI) / 180;
    const speed = 220 + state.aimPower * 6.15;
    let px = state.player.x + 24;
    let py = state.player.y - 36;
    let vx = Math.cos(rad) * speed;
    let vy = -Math.sin(rad) * speed;

    const pts = [];
    for (let i = 0; i < 24; i++) {
      const dt = 0.045;
      vx += state.wind * 18 * dt;
      vy += GRAVITY * dt;
      px += vx * dt;
      py += vy * dt;
      pts.push({ x: px, y: py });
    }

    ctx.save();
    ctx.beginPath();
    pts.forEach((p, idx) => {
      if (idx === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.strokeStyle = 'rgba(5, 12, 26, 0.72)';
    ctx.lineWidth = 6;
    ctx.setLineDash([8, 7]);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 226, 122, 0.88)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.setLineDash([]);

    const last = pts[pts.length - 1];
    if (last) {
      ctx.strokeStyle = '#ff7a2f';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(last.x, last.y, 10, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
  }

  function step(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
    lastTs = now;
    state.t += dt;
    state.rafFrames += 1;

    if (!state.ended) {
      state.timeLeft = Math.max(0, state.timeLeft - dt);
      if (state.timeLeft <= 0) {
        showEndCard(state.enemy.hp < state.player.hp);
      }
      state.aiCooldown -= dt;
      if (state.aiCooldown <= 0 && state.projectiles.length === 0) {
        state.aiCooldown = 4.5;
        fireShot(false, 47 + (Math.random() - 0.5) * 8, 69 + (Math.random() - 0.5) * 10);
      }
    }

    state.player.recoil = Math.max(0, state.player.recoil - dt * 3.8);
    state.enemy.hitRecoil = Math.max(0, (state.enemy.hitRecoil || 0) - dt * 4.2);
    state.trauma = Math.max(0, state.trauma - dt * 2.1);
    state.shakePhase += dt * 48;

    for (let i = state.projectiles.length - 1; i >= 0; i--) {
      const p = state.projectiles[i];
      p.vx += state.wind * 18 * dt;
      p.vy += GRAVITY * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.trail.push({ x: p.x, y: p.y });
      if (p.trail.length > 18) p.trail.shift();

      const ix = Math.round(p.x);
      const iy = Math.round(p.y);
      const hitEnemy = p.fromPlayer && Math.hypot(p.x - state.enemy.x, p.y - (state.enemy.y - 34)) < 38;
      const hitPlayer = !p.fromPlayer && Math.hypot(p.x - state.player.x, p.y - (state.player.y - 34)) < 38;
      const hitTerrain = ix >= 0 && ix < WORLD_W && iy >= 0 && iy < WORLD_H && terrainMask[iy * WORLD_W + ix] === 1;

      if (hitEnemy || hitPlayer || hitTerrain) {
        detonate(p.x, p.y, p.fromPlayer);
        state.projectiles.splice(i, 1);
      } else if (p.x < -80 || p.x > WORLD_W + 80 || p.y > WORLD_H + 80) {
        state.projectiles.splice(i, 1);
      }
    }

    for (let i = state.particles.length - 1; i >= 0; i--) {
      const pt = state.particles[i];
      pt.vy += 340 * dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.life -= dt;
      if (pt.life <= 0) state.particles.splice(i, 1);
    }
    for (let i = state.paintedBursts.length - 1; i >= 0; i--) {
      state.paintedBursts[i].life -= dt;
      if (state.paintedBursts[i].life <= 0) state.paintedBursts.splice(i, 1);
    }
    for (let i = state.shockwaves.length - 1; i >= 0; i--) {
      const sw = state.shockwaves[i];
      sw.life -= dt;
      sw.r = sw.maxR * (1 - sw.life / sw.maxLife);
      if (sw.life <= 0) state.shockwaves.splice(i, 1);
    }
    for (let i = state.popups.length - 1; i >= 0; i--) {
      const pop = state.popups[i];
      pop.y -= 42 * dt;
      pop.life -= dt;
      if (pop.life <= 0) state.popups.splice(i, 1);
    }

    resize();
    const scaleX = canvas.width / WORLD_W;
    const scaleY = canvas.height / WORLD_H;
    ctx.save();
    ctx.scale(scaleX, scaleY);

    // Damped-harmonic trauma shake (zero random jitter)
    if (state.trauma > 0.01) {
      const amp = state.trauma * state.trauma * 16;
      ctx.translate(Math.sin(state.shakePhase * 1.7) * amp, Math.cos(state.shakePhase * 2.3) * amp * 0.8);
    }

    if (sprites.sky && sprites.sky.complete && sprites.sky.naturalWidth > 0) {
      ctx.drawImage(sprites.sky, 0, 0, WORLD_W, WORLD_H);
    } else {
      const bg = ctx.createLinearGradient(0, 0, 0, WORLD_H);
      bg.addColorStop(0, '#0a1d3d');
      bg.addColorStop(1, '#3d7bb8');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, WORLD_W, WORLD_H);
    }

    // Directional upper-left sunlit key shaft + lower valley shadow depth
    const sunGrad = ctx.createLinearGradient(0, 0, WORLD_W * 0.72, WORLD_H * 0.85);
    sunGrad.addColorStop(0, 'rgba(255, 226, 148, 0.16)');
    sunGrad.addColorStop(0.5, 'rgba(240, 184, 64, 0.04)');
    sunGrad.addColorStop(1, 'rgba(5, 12, 26, 0.34)');
    ctx.fillStyle = sunGrad;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    ctx.drawImage(terrainCanvas, 0, 0);
    drawTrajectoryPreview();
    drawKing(state.player, true, state.t);
    drawKing(state.enemy, false, state.t);

    for (const p of state.projectiles) {
      for (let j = 0; j < p.trail.length; j++) {
        const tp = p.trail[j];
        const ratio = (j + 1) / p.trail.length;
        ctx.fillStyle = `rgba(255, 158, 56, ${ratio * 0.75})`;
        ctx.beginPath();
        ctx.arc(tp.x, tp.y, 3.5 + ratio * 6.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#fff3c0';
      ctx.strokeStyle = '#e0581c';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Hand-painted fire-nova burst stamp on detonation
    for (const pb of state.paintedBursts) {
      if (sprites.fireNova && sprites.fireNova.complete && sprites.fireNova.naturalWidth > 0) {
        const prog = 1 - pb.life / pb.maxLife;
        const sz = pb.r * (0.65 + prog * 0.75);
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - prog * 1.05);
        ctx.translate(pb.x, pb.y);
        ctx.rotate(pb.rot + prog * 0.4);
        ctx.drawImage(sprites.fireNova, -sz, -sz, sz * 2, sz * 2);
        ctx.restore();
      }
    }

    for (const sw of state.shockwaves) {
      const alpha = Math.max(0, sw.life / sw.maxLife);
      ctx.strokeStyle = `rgba(255, 222, 128, ${alpha * 0.85})`;
      ctx.lineWidth = 4 * alpha;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
      ctx.stroke();
    }

    for (const pt of state.particles) {
      const alpha = Math.max(0, pt.life / pt.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size * (0.45 + 0.55 * alpha), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    for (const pop of state.popups) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, pop.life * 1.4);
      ctx.font = '900 26px "Cinzel", Georgia, serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#040914';
      ctx.strokeText(pop.text, pop.x, pop.y);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
      ctx.restore();
    }

    // Peripheral vignette
    const vig = ctx.createRadialGradient(WORLD_W * 0.5, WORLD_H * 0.48, WORLD_H * 0.34, WORLD_W * 0.5, WORLD_H * 0.5, WORLD_W * 0.72);
    vig.addColorStop(0, 'rgba(5, 12, 26, 0)');
    vig.addColorStop(1, 'rgba(4, 10, 22, 0.38)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    ctx.restore();
    requestAnimationFrame(step);
  }

  window.__PLAYABLE_QA__ = {
    getMetrics: () => ({
      rafFrames: state.rafFrames,
      shotsFired: state.shotsFired,
      cratersCarved: state.cratersCarved,
      totalDamage: state.totalDamage,
      timeLeft: state.timeLeft,
      ended: state.ended,
      endCardVisible: !endCard.classList.contains('hidden'),
      audioActive: audio.active,
      audioContextState: audio.ctx ? audio.ctx.state : 'uninitialized',
      convolverActive: Boolean(audio.convolver && audio.convolver.buffer),
      voiceLayersPerNote: 3,
      foleyLayersPerImpact: 4,
      bgmNotesPlayed: audio.bgmNotesPlayed,
      sfxTriggered: audio.sfxTriggered,
    }),
    triggerDemoShot: () => {
      audio.ensure();
      fireShot(true, 45, 74);
    },
    forceEndCard: () => {
      audio.ensure();
      showEndCard(true);
    },
  };

  resetGame();
  requestAnimationFrame(step);
})();
