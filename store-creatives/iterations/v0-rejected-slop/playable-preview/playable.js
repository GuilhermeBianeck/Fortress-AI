/* Fortress Battle — Self-Contained 60fps Playable Instant Preview
 * Features real pixel-destructible terrain carving, drag-to-aim wind ballistics,
 * animated Living Kings, multi-stage explosions, WebAudio BGM + SFX, and End-Card CTA.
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

  // Lightweight local sprites from repository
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

  // ---- WebAudio Multi-Track Royal BGM & Artillery SFX ----
  class PlayableAudio {
    constructor() {
      this.ctx = null;
      this.muted = false;
      this.bgmTimer = null;
      this.step = 0;
      this.bgmNotesPlayed = 0;
      this.sfxTriggered = 0;
      this.active = false;
    }

    ensure() {
      if (this.muted) return null;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      if (!this.ctx) {
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.42;
        this.master.connect(this.ctx.destination);
        this.bgmGain = this.ctx.createGain();
        this.bgmGain.gain.value = 0.45;
        this.bgmGain.connect(this.master);
        this.sfxGain = this.ctx.createGain();
        this.sfxGain.gain.value = 0.85;
        this.sfxGain.connect(this.master);
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      this.active = true;
      if (!this.bgmTimer) {
        this.startBgm();
      }
      return this.ctx;
    }

    startBgm() {
      // D Lydian royal artillery march inspired by src/audio/bgmSequencer.ts
      const bass = [50, null, 57, null, 50, null, 54, null, 47, null, 54, null, 49, null, 52, null];
      const melody = [62, 66, 69, 74, 68, 69, 73, 74, 64, 68, 71, 74, 66, 69, 73, 76];
      const lead = [74, null, 78, 81, null, 81, 86, null, 81, 78, 76, 74, 78, 81, 85, 86];
      const midiToHz = (m) => 440 * Math.pow(2, (m - 69) / 12);

      const tick = () => {
        if (this.muted || !this.ctx) return;
        const now = this.ctx.currentTime;
        const idx = this.step % 16;
        this.step += 1;

        if (bass[idx] !== null) {
          this.tone(this.bgmGain, 'triangle', midiToHz(bass[idx]), now, 0.28, 0.24, 520);
          this.bgmNotesPlayed += 1;
        }
        if (melody[idx] !== null) {
          this.tone(this.bgmGain, 'sine', midiToHz(melody[idx]), now, 0.2, 0.14, 2400);
          this.bgmNotesPlayed += 1;
        }
        if (lead[idx] !== null) {
          this.tone(this.bgmGain, 'sawtooth', midiToHz(lead[idx]), now, 0.18, 0.08, 1900);
        }
        if (idx % 4 === 0) {
          // Royal war drum pulse
          const osc = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(128, now);
          osc.frequency.exponentialRampToValueAtTime(42, now + 0.11);
          g.gain.setValueAtTime(0.001, now);
          g.gain.linearRampToValueAtTime(0.24, now + 0.006);
          g.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
          osc.connect(g);
          g.connect(this.bgmGain);
          osc.start(now);
          osc.stop(now + 0.14);
        }
      };

      tick();
      this.bgmTimer = window.setInterval(tick, 220);
    }

    tone(bus, type, freq, now, dur, peak, cutoff) {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const env = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(cutoff, now);
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(peak, now + 0.012);
      env.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(filter);
      filter.connect(env);
      env.connect(bus);
      osc.start(now);
      osc.stop(now + dur + 0.02);
    }

    duckBgm(amount = 0.2, holdSec = 0.32) {
      if (!this.ctx || !this.bgmGain) return;
      const now = this.ctx.currentTime;
      this.bgmGain.gain.cancelScheduledValues(now);
      this.bgmGain.gain.setValueAtTime(this.bgmGain.gain.value, now);
      this.bgmGain.gain.linearRampToValueAtTime(amount, now + 0.02);
      this.bgmGain.gain.linearRampToValueAtTime(0.45, now + holdSec);
    }

    playFire() {
      const ctx = this.ensure();
      if (!ctx) return;
      this.sfxTriggered += 1;
      this.duckBgm(0.24, 0.25);
      const now = ctx.currentTime;
      // Sub thump + brass blast
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(165, now);
      osc.frequency.exponentialRampToValueAtTime(34, now + 0.26);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.75, now + 0.008);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.3);
      this.noiseBurst(now, 0.24, 1200, 0.45);
    }

    playExplosion() {
      const ctx = this.ensure();
      if (!ctx) return;
      this.sfxTriggered += 1;
      this.duckBgm(0.16, 0.45);
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(124, now);
      osc.frequency.exponentialRampToValueAtTime(26, now + 0.45);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.9, now + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.5);
      this.noiseBurst(now, 0.45, 760, 0.65);
    }

    playVictory() {
      const ctx = this.ensure();
      if (!ctx) return;
      this.sfxTriggered += 1;
      const now = ctx.currentTime;
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        this.tone(this.sfxGain, 'triangle', f, now + i * 0.11, 0.36, 0.38, 3200);
      });
    }

    noiseBurst(now, dur, freq, peak) {
      const sr = this.ctx.sampleRate;
      const len = Math.max(1, Math.floor(sr * dur));
      const buf = this.ctx.createBuffer(1, len, sr);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const filt = this.ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(freq, now);
      filt.frequency.exponentialRampToValueAtTime(140, now + dur);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(peak, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + dur);
      src.connect(filt);
      filt.connect(g);
      g.connect(this.sfxGain);
      src.start(now);
      src.stop(now + dur + 0.02);
    }

    toggleMute() {
      this.muted = !this.muted;
      if (this.master) this.master.gain.value = this.muted ? 0 : 0.42;
      audioToggle.textContent = this.muted ? '🔇 MUTED' : '🔊 SFX & BGM';
    }
  }

  const audio = new PlayableAudio();

  // ---- Pixel-Destructible Terrain Layer ----
  const terrainCanvas = document.createElement('canvas');
  terrainCanvas.width = WORLD_W;
  terrainCanvas.height = WORLD_H;
  const tctx = terrainCanvas.getContext('2d');
  const terrainMask = new Uint8Array(WORLD_W * WORLD_H);

  function buildTerrain() {
    terrainMask.fill(0);
    tctx.clearRect(0, 0, WORLD_W, WORLD_H);

    // Sculpt twin royal fortress islands with central valley ridge
    const heights = new Int32Array(WORLD_W);
    for (let x = 0; x < WORLD_W; x++) {
      const nx = x / WORLD_W;
      let y = 550;
      if (nx < 0.34) {
        y = 470 - Math.sin((nx / 0.34) * Math.PI) * 58;
      } else if (nx > 0.66) {
        y = 468 - Math.sin(((nx - 0.66) / 0.34) * Math.PI) * 62;
      } else {
        const mid = (nx - 0.34) / 0.32;
        y = 535 + Math.sin(mid * Math.PI) * 56 - Math.cos(mid * Math.PI * 3) * 14;
      }
      heights[x] = Math.round(y);
    }

    const grad = tctx.createLinearGradient(0, 390, 0, WORLD_H);
    grad.addColorStop(0, '#5fb84c');
    grad.addColorStop(0.08, '#4d963d');
    grad.addColorStop(0.14, '#7d5636');
    grad.addColorStop(0.45, '#594235');
    grad.addColorStop(0.75, '#465261');
    grad.addColorStop(1, '#26303d');

    tctx.beginPath();
    tctx.moveTo(0, WORLD_H);
    for (let x = 0; x < WORLD_W; x++) tctx.lineTo(x, heights[x]);
    tctx.lineTo(WORLD_W, WORLD_H);
    tctx.closePath();
    tctx.fillStyle = grad;
    tctx.fill();

    // Lush emerald grass crust top lip
    tctx.beginPath();
    for (let x = 0; x < WORLD_W; x++) {
      if (x === 0) tctx.moveTo(x, heights[x]);
      else tctx.lineTo(x, heights[x]);
    }
    tctx.strokeStyle = '#8be866';
    tctx.lineWidth = 8;
    tctx.stroke();

    // Populate bitmask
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

    // Scorched rim ring
    tctx.save();
    tctx.globalCompositeOperation = 'source-atop';
    tctx.strokeStyle = 'rgba(28, 16, 10, 0.82)';
    tctx.lineWidth = 10;
    tctx.beginPath();
    tctx.arc(cx, cy, radius + 3, 0, Math.PI * 2);
    tctx.stroke();
    tctx.restore();
  }

  // ---- Game State ----
  const state = {
    timeLeft: PLAY_DURATION,
    wind: 3.2,
    shotsFired: 0,
    totalDamage: 0,
    cratersCarved: 0,
    ended: false,
    hasInteracted: false,
    shake: 0,
    aiming: false,
    aimAngleDeg: 46,
    aimPower: 72,
    player: { x: 245, y: 420, hp: 1000, maxHp: 1000, recoil: 0 },
    enemy: { x: 1015, y: 416, hp: 900, maxHp: 900, hitFlash: 0 },
    projectiles: [],
    particles: [],
    popups: [],
    shockwaves: [],
    aiCooldown: 2.2,
    rafFrames: 0,
    t: 0,
  };

  function resetGame() {
    buildTerrain();
    state.timeLeft = PLAY_DURATION;
    state.wind = 3.2;
    state.shotsFired = 0;
    state.totalDamage = 0;
    state.cratersCarved = 0;
    state.ended = false;
    state.shake = 0;
    state.aiming = false;
    state.aimAngleDeg = 46;
    state.aimPower = 72;
    state.player = { x: 245, y: surfaceYAt(245), hp: 1000, maxHp: 1000, recoil: 0 };
    state.enemy = { x: 1015, y: surfaceYAt(1015), hp: 900, maxHp: 900, hitFlash: 0 };
    state.projectiles = [];
    state.particles = [];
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
    scoreLabel.textContent = `HP ${Math.max(0, Math.round(state.player.hp))} vs ${Math.max(0, Math.round(state.enemy.hp))}`;
    powerFill.style.width = `${Math.round(state.aimPower)}%`;
    powerPct.textContent = `${Math.round(state.aimPower)}%`;
  }

  function showEndCard(victory) {
    if (state.ended) return;
    state.ended = true;
    endBadge.textContent = victory ? 'ROYAL ARTILLERY VICTORY' : '30-SECOND SIEGE COMPLETE';
    endTitle.textContent = victory ? 'KINGDOM CONQUERED!' : 'READY FOR FULL BATTLE?';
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
    // Muzzle burst
    for (let i = 0; i < 16; i++) {
      const sp = 60 + Math.random() * 190;
      const a = (fromPlayer ? -rad : Math.PI + rad) + (Math.random() - 0.5) * 0.7;
      state.particles.push({
        x: origin.x + (fromPlayer ? 24 : -24),
        y: origin.y - 36,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        size: 4 + Math.random() * 6,
        life: 0.35 + Math.random() * 0.25,
        maxLife: 0.6,
        color: i % 2 === 0 ? '#ffe799' : '#ff7a2f',
      });
    }
    audio.playFire();
  }

  function detonate(x, y, fromPlayer) {
    const radius = 58;
    carveCrater(x, y, radius);
    state.cratersCarved += 1;
    state.shake = Math.min(18, state.shake + 12);
    audio.playExplosion();

    state.shockwaves.push({ x, y, r: 10, maxR: radius * 2.2, life: 0.42, maxLife: 0.42 });

    for (let i = 0; i < 42; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 70 + Math.random() * 280;
      state.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 90,
        size: 4 + Math.random() * 9,
        life: 0.45 + Math.random() * 0.5,
        maxLife: 0.95,
        color: i % 3 === 0 ? '#fff2b0' : i % 3 === 1 ? '#ff7a2f' : '#fa5b42',
      });
    }

    const targets = [
      { unit: state.enemy, isEnemy: true },
      { unit: state.player, isEnemy: false },
    ];
    for (const t of targets) {
      const d = Math.hypot(t.unit.x - x, t.unit.y - 26 - y);
      if (d < radius * 2.15) {
        const dmg = Math.round((1 - d / (radius * 2.25)) * (fromPlayer && t.isEnemy ? 390 : 185));
        if (dmg > 15) {
          t.unit.hp = Math.max(0, t.unit.hp - dmg);
          if (t.isEnemy) {
            state.totalDamage += dmg;
            state.enemy.hitFlash = 0.35;
          }
          state.popups.push({
            x: t.unit.x,
            y: t.unit.y - 76,
            text: `-${dmg}!`,
            color: t.isEnemy ? '#ffe799' : '#fa5b42',
            life: 1.05,
          });
        }
      }
    }

    // Settle units onto newly carved terrain
    state.player.y = surfaceYAt(state.player.x);
    state.enemy.y = surfaceYAt(state.enemy.x);
    state.wind = Math.round(((Math.random() - 0.5) * 12) * 10) / 10;
    syncHud();

    if (state.enemy.hp <= 0) {
      showEndCard(true);
    } else if (state.player.hp <= 0) {
      showEndCard(false);
    }
  }

  // ---- Input (Pointer Drag + Touch + Quick Blast) ----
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

  // ---- Render Loop (60fps) ----
  let lastTs = performance.now();

  function drawKing(unit, isPlayer, t) {
    const breath = Math.sin(t * 2.4 + (isPlayer ? 0 : 1.7)) * 2.2;
    const recoilX = isPlayer ? -unit.recoil * 10 : 0;
    const x = unit.x + recoilX;
    const y = unit.y;

    ctx.save();
    ctx.translate(x, y);

    // Contact shadow
    ctx.fillStyle = 'rgba(5, 12, 26, 0.42)';
    ctx.beginPath();
    ctx.ellipse(0, 2, 30, 8, 0, 0, Math.PI * 2);
    ctx.fill();

    // Draw real Living King sprites if decoded, else stylized royal fallback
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
      ctx.fillStyle = '#ffe799';
      ctx.fillRect(-16, -70, 32, 14);
    }

    // Siege cannon barrel aiming dynamically
    ctx.save();
    ctx.translate(isPlayer ? 14 : -14, -36);
    const angle = isPlayer ? -(state.aimAngleDeg * Math.PI) / 180 : -Math.PI + 0.82;
    ctx.rotate(angle);
    ctx.fillStyle = '#313d4f';
    ctx.strokeStyle = '#f0b840';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.roundRect(-6, -8, 42, 16, 5);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // HP Bar
    const hpRatio = Math.max(0, unit.hp / unit.maxHp);
    ctx.fillStyle = 'rgba(7, 19, 38, 0.88)';
    ctx.strokeStyle = '#f0b840';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-38, -128, 76, 11, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = isPlayer ? '#22eb76' : '#fa5b42';
    ctx.beginPath();
    ctx.roundRect(-36, -126, 72 * hpRatio, 7, 3);
    ctx.fill();

    ctx.restore();
  }

  function drawTrajectoryPreview() {
    const rad = (state.aimAngleDeg * Math.PI) / 180;
    const speed = 220 + state.aimPower * 6.15;
    let px = state.player.x + 24;
    let py = state.player.y - 36;
    let vx = Math.cos(rad) * speed;
    let vy = -Math.sin(rad) * speed;

    ctx.save();
    for (let i = 0; i < 24; i++) {
      const dt = 0.045;
      vx += state.wind * 18 * dt;
      vy += GRAVITY * dt;
      px += vx * dt;
      py += vy * dt;
      const alpha = Math.max(0.08, 1 - i / 25);
      ctx.fillStyle = i % 2 === 0 ? `rgba(255, 231, 153, ${alpha})` : `rgba(114, 230, 255, ${alpha})`;
      ctx.beginPath();
      ctx.arc(px, py, Math.max(2.5, 6 - i * 0.16), 0, Math.PI * 2);
      ctx.fill();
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

      // Periodic rival counter-shot keeps the battlefield kinetic!
      state.aiCooldown -= dt;
      if (state.aiCooldown <= 0 && state.projectiles.length === 0) {
        state.aiCooldown = 4.6;
        fireShot(false, 47 + (Math.random() - 0.5) * 8, 69 + (Math.random() - 0.5) * 10);
      }
    }

    state.player.recoil = Math.max(0, state.player.recoil - dt * 3.8);
    state.enemy.hitFlash = Math.max(0, state.enemy.hitFlash - dt);
    state.shake = Math.max(0, state.shake - dt * 32);

    // Update projectiles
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

    // Update particles & shockwaves
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const pt = state.particles[i];
      pt.vy += 320 * dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.life -= dt;
      if (pt.life <= 0) state.particles.splice(i, 1);
    }
    for (let i = state.shockwaves.length - 1; i >= 0; i--) {
      const sw = state.shockwaves[i];
      sw.life -= dt;
      sw.r = sw.maxR * (1 - sw.life / sw.maxLife);
      if (sw.life <= 0) state.shockwaves.splice(i, 1);
    }
    for (let i = state.popups.length - 1; i >= 0; i--) {
      const pop = state.popups[i];
      pop.y -= 44 * dt;
      pop.life -= dt;
      if (pop.life <= 0) state.popups.splice(i, 1);
    }

    // Render
    resize();
    const scaleX = canvas.width / WORLD_W;
    const scaleY = canvas.height / WORLD_H;
    ctx.save();
    ctx.scale(scaleX, scaleY);
    if (state.shake > 0.2) {
      ctx.translate((Math.random() - 0.5) * state.shake, (Math.random() - 0.5) * state.shake);
    }

    // Painted sky backdrop
    if (sprites.sky && sprites.sky.complete && sprites.sky.naturalWidth > 0) {
      ctx.drawImage(sprites.sky, 0, 0, WORLD_W, WORLD_H);
    } else {
      const bg = ctx.createLinearGradient(0, 0, 0, WORLD_H);
      bg.addColorStop(0, '#0f2c59');
      bg.addColorStop(1, '#5ea8e6');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, WORLD_W, WORLD_H);
    }

    // Ambient drifting clouds / wind streaks
    ctx.fillStyle = 'rgba(255, 252, 232, 0.14)';
    for (let c = 0; c < 4; c++) {
      const cx = ((state.t * (24 + c * 9) + c * 340) % (WORLD_W + 260)) - 130;
      const cy = 110 + c * 52;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 110 + c * 18, 28, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Pixel-destructible terrain
    ctx.drawImage(terrainCanvas, 0, 0);

    // Trajectory arc preview (always gently visible, brighter while dragging)
    drawTrajectoryPreview();

    // Living Kings
    drawKing(state.player, true, state.t);
    drawKing(state.enemy, false, state.t);

    // Projectiles & glowing trails
    for (const p of state.projectiles) {
      for (let j = 0; j < p.trail.length; j++) {
        const tp = p.trail[j];
        const ratio = (j + 1) / p.trail.length;
        ctx.fillStyle = `rgba(255, 168, 62, ${ratio * 0.72})`;
        ctx.beginPath();
        ctx.arc(tp.x, tp.y, 4 + ratio * 7, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#fff5c4';
      ctx.strokeStyle = '#ff7a2f';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Shockwaves & painted fireburst
    for (const sw of state.shockwaves) {
      const alpha = Math.max(0, sw.life / sw.maxLife);
      if (sprites.fireNova && sprites.fireNova.complete && sprites.fireNova.naturalWidth > 0) {
        ctx.save();
        ctx.globalAlpha = alpha * 0.85;
        ctx.globalCompositeOperation = 'lighter';
        ctx.drawImage(sprites.fireNova, sw.x - sw.r, sw.y - sw.r, sw.r * 2, sw.r * 2);
        ctx.restore();
      }
      ctx.strokeStyle = `rgba(255, 231, 153, ${alpha})`;
      ctx.lineWidth = 4 * alpha + 1;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Particles
    for (const pt of state.particles) {
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Floating damage popups
    for (const pop of state.popups) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, pop.life * 1.4);
      ctx.font = '900 30px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#081328';
      ctx.fillText(pop.text, pop.x + 2, pop.y + 2);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
      ctx.restore();
    }

    ctx.restore();
    if (state.rafFrames % 10 === 0) syncHud();
    requestAnimationFrame(step);
  }

  // Expose QA verification bridge
  window.__PLAYABLE_QA__ = {
    getMetrics: () => ({
      rafFrames: state.rafFrames,
      shotsFired: state.shotsFired,
      cratersCarved: state.cratersCarved,
      totalDamage: state.totalDamage,
      audioActive: audio.active,
      audioContextState: audio.ctx ? audio.ctx.state : 'uninitialized',
      bgmNotesPlayed: audio.bgmNotesPlayed,
      sfxTriggered: audio.sfxTriggered,
      endCardVisible: !endCard.classList.contains('hidden'),
    }),
    forceEndCard: () => showEndCard(true),
  };

  resetGame();
  requestAnimationFrame(step);
})();
