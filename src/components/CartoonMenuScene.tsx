import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  SpringChain,
  computeGroundedShadow,
  evaluateAnticipationLeap,
  resolveLandingKingFacing,
  volumePreservingScale,
} from '@animation/index';
import { getAudioEngine } from '@audio/index';
import { getChristmasKingImage, preloadChristmasKingImage } from '@sprites/aaaArt';
import { livingKings, type LivingKingPart } from '@sprites/livingKings';
import { cartoon } from '../sprites/cartoon';
import { resolveCourtyardTheme, type CourtyardThemeMeta } from '../sprites/courtyardThemes';
import type { KingSide } from '../sprites/kingReactions';
import { royalMenu } from '../sprites/royalMenu';

interface SkyParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  life: number;
  maxLife: number;
  color: string;
  kind: 'mote' | 'spark' | 'star' | 'snow';
}

interface BurstRequest {
  xRatio: number;
  yRatio: number;
  color: string;
}

interface LocalPuff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  age: number;
  maxAge: number;
  color: string;
  alpha: number;
}

/**
 * Grounded 60 FPS Landing Page King Canvas implementing all 12 Principles of Animation:
 *  - ZERO floating: boots locked to groundY with physically coupled contact shadow
 *  - Guaranteed facing: Left King faces RIGHT (+1), Right King ALWAYS faces LEFT (-1) toward center!
 *  - Asymmetric Solid Drawing personalities (non-mirrored timing, blinks, weight shifts & gestures)
 *  - Classic mode: full 6-part articulated Living King skeleton (body, chest, spring-cape, arm, blinking head)
 *  - Christmas mode: 3-zone ground-locked segmented articulation on Nano Banana 3 Santa & Frost Kings
 *    (planted boots + elastic breathing torso + phase-lagging crown/head + cold winter breath puffs!)
 *  - Full 5-stage Pose-to-Pose Cheer Leap: Anticipation crouch -> Curved launch arc -> Apex hang ->
 *    Gravity descent stretch -> Boot-slam squash + horizontal ground dust/snow puffs + overshoot settle!
 */
const LandingKingActor = ({
  side,
  isChristmasMode,
  cheerNonce,
  variant,
}: {
  side: KingSide;
  isChristmasMode: boolean;
  cheerNonce: number;
  variant: 'desktop' | 'portrait';
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cheerStartRef = useRef<number>(-10);
  const lastHandledNonceRef = useRef<number>(cheerNonce);

  useEffect(() => {
    void livingKings.load();
    preloadChristmasKingImage('left');
    preloadChristmasKingImage('right');
  }, []);

  useEffect(() => {
    if (cheerNonce !== lastHandledNonceRef.current) {
      lastHandledNonceRef.current = cheerNonce;
      cheerStartRef.current = performance.now() * 0.001;
    }
  }, [cheerNonce]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const facing = resolveLandingKingFacing(side);
    const isLeft = side === 'left';

    // Principle #9 & #11: Distinct asymmetric personality timing (NO mirrored robotic twins!)
    const breathFreq = isLeft ? 2.15 : 1.78;
    const weightShiftFreq = isLeft ? 0.92 : 0.74;
    const phaseOffset = isLeft ? 0.0 : 1.85;
    const idleBeatPeriod = isLeft ? 5.6 : 6.9;

    // Principle #5 (Follow Through): real spring chain for cape & secondary crown lag
    const capeSpring = new SpringChain({
      segmentCount: 3,
      segmentLength: 10,
      stiffness: 112,
      damping: 9.8,
      restAngle: 0.07,
      minAngle: -0.9,
      maxAngle: 0.95,
    });

    const puffs: LocalPuff[] = [];
    let blinkTimer = isLeft ? 2.4 : 3.3;
    let blinkRemaining = 0;
    let landingDustFired = false;
    let nextBreathMistAt = isLeft ? 1.8 : 3.1;

    let width = 1;
    let height = 1;
    let currentDpr = 1;
    const syncCanvasSize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const nextW = Math.max(1, Math.round(rect.width));
      const nextH = Math.max(1, Math.round(rect.height));
      const targetBufW = Math.max(1, Math.round(nextW * dpr));
      const targetBufH = Math.max(1, Math.round(nextH * dpr));
      if (canvas.width !== targetBufW || canvas.height !== targetBufH || currentDpr !== dpr) {
        width = nextW;
        height = nextH;
        currentDpr = dpr;
        canvas.width = targetBufW;
        canvas.height = targetBufH;
      }
      ctx.setTransform(currentDpr, 0, 0, currentDpr, 0, 0);
    };
    syncCanvasSize();
    window.addEventListener('resize', syncCanvasSize);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncCanvasSize) : null;
    ro?.observe(canvas);

    let rafId = 0;
    let lastTs = performance.now();

    const spawnLandingDust = (gx: number, gy: number) => {
      const count = 9;
      for (let i = 0; i < count; i++) {
        const dir = i % 2 === 0 ? -1 : 1;
        const speed = 28 + Math.random() * 58;
        puffs.push({
          x: gx + dir * (10 + Math.random() * 14),
          y: gy - 2 - Math.random() * 4,
          vx: dir * speed,
          vy: -(8 + Math.random() * 24),
          size: 4 + Math.random() * 6,
          age: 0,
          maxAge: 0.42 + Math.random() * 0.28,
          color: isChristmasMode ? '#eef8ff' : '#d6c4a0',
          alpha: isChristmasMode ? 0.8 : 0.58,
        });
      }
    };

    const spawnBreathMist = (mx: number, my: number) => {
      for (let i = 0; i < 3; i++) {
        puffs.push({
          x: mx + facing * (2 + i * 3),
          y: my + (Math.random() - 0.5) * 3,
          vx: facing * (14 + Math.random() * 14),
          vy: -(12 + Math.random() * 12),
          size: 3.5 + i * 1.6,
          age: 0,
          maxAge: 0.95 + Math.random() * 0.35,
          color: '#e6f6ff',
          alpha: 0.36,
        });
      }
    };

    const drawLivingPart = (
      part: LivingKingPart,
      dx = 0,
      dy = 0,
      rotRad = 0,
      sx = 1,
      sy = 1,
    ) => {
      const img = livingKings.get(side, part);
      const meta = livingKings.metadata(side, part);
      if (!img || !meta) return;
      ctx.save();
      ctx.translate(meta.anchor.x + dx, meta.anchor.y + dy);
      if (rotRad !== 0) ctx.rotate(rotRad);
      if (sx !== 1 || sy !== 1) ctx.scale(sx, sy);
      ctx.drawImage(img, -meta.pivot.x, -meta.pivot.y, meta.width, meta.height);
      ctx.restore();
    };

    const frame = (ts: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;
      const nowSec = ts * 0.001;

      // Guarantee 1:1 pixel aspect ratio on every frame (prevents iOS/mobile flex or URL-bar stretch!)
      syncCanvasSize();
      ctx.clearRect(0, 0, width, height);

      // Ground plane sits firmly near the bottom edge so boots NEVER float in mid-air!
      const groundY = height * 0.93;
      const cx = width * 0.5;
      const maxKingH = height * (variant === 'desktop' ? 0.8 : 0.84);
      const maxKingW = width * 0.9;
      const christmasImg = isChristmasMode ? getChristmasKingImage(side) : null;
      const imgAspect =
        isChristmasMode && christmasImg && christmasImg.naturalHeight > 0
          ? christmasImg.naturalWidth / christmasImg.naturalHeight
          : 0.82;
      const targetKingH = Math.min(maxKingH, maxKingW / Math.max(0.55, imgAspect));

      // Blink timer (Principle #8: Secondary Action)
      if (!prefersReduced) {
        if (blinkRemaining > 0) {
          blinkRemaining = Math.max(0, blinkRemaining - dt);
        } else {
          blinkTimer -= dt;
          if (blinkTimer <= 0) {
            blinkRemaining = 0.13;
            blinkTimer = (isLeft ? 2.9 : 3.4) + Math.random() * 2.1;
          }
        }
      }

      // Cheer 5-stage Pose-to-Pose leap evaluation (1.12s full choreography)
      const cheerElapsed = nowSec - cheerStartRef.current;
      const cheerDuration = 1.12;
      const isCheering = !prefersReduced && cheerElapsed >= 0 && cheerElapsed < cheerDuration;
      const cheerNorm = isCheering ? cheerElapsed / cheerDuration : 0;
      const leap = isCheering
        ? evaluateAnticipationLeap(cheerNorm, targetKingH * 0.145, targetKingH * 0.045)
        : null;

      if (isCheering && leap?.isLandingImpact && !landingDustFired) {
        landingDustFired = true;
        spawnLandingDust(cx, groundY);
        capeSpring.impulse(-4.5);
      } else if (!isCheering) {
        landingDustFired = false;
      }

      // Asymmetric organic idle breathing & subtle stance weight-shift (ZERO vertical boot lift!)
      const breathWave = prefersReduced ? 0 : Math.sin(nowSec * breathFreq + phaseOffset);
      const breathLag = prefersReduced ? 0 : Math.sin(nowSec * breathFreq + phaseOffset - 0.55);
      const shiftWave = prefersReduced ? 0 : Math.sin(nowSec * weightShiftFreq + phaseOffset * 0.7);
      const idleBeatPhase = ((nowSec + phaseOffset) % idleBeatPeriod) / idleBeatPeriod;
      // Short expressive character beat once every ~6s (jolly chuckle or proud regal nod)
      const idleGesture =
        !prefersReduced && !isCheering && idleBeatPhase > 0.78 && idleBeatPhase < 0.94
          ? Math.sin(((idleBeatPhase - 0.78) / 0.16) * Math.PI)
          : 0;

      // Update cape spring with wind + leap velocity (Principle #5 Follow-Through)
      const virtualVy = leap
        ? leap.phase === 'launch'
          ? -190
          : leap.phase === 'fall'
            ? 210
            : 0
        : 0;
      const breeze = (isLeft ? 2.2 : -1.8) + Math.sin(nowSec * 1.6 + phaseOffset) * 1.4;
      capeSpring.step(dt, breeze * facing, shiftWave * 16, virtualVy);

      // Cold winter breath mist puffs in Christmas mode (Principle #8 Secondary Action)
      if (isChristmasMode && !prefersReduced && nowSec >= nextBreathMistAt) {
        nextBreathMistAt = nowSec + (isLeft ? 3.2 : 3.9) + Math.random() * 1.2;
        spawnBreathMist(cx + facing * targetKingH * 0.1, groundY - targetKingH * 0.67);
      }

      // Compute final grounded scale & pose
      const baseBreathSy = 1 + breathWave * 0.022 - idleGesture * (isLeft ? 0.032 : -0.022);
      const idleScale = volumePreservingScale(baseBreathSy);
      const activeSx = leap ? leap.sx : idleScale.sx;
      const activeSy = leap ? leap.sy : idleScale.sy;
      const activeOffsetX = leap ? leap.offsetX * facing : 0;
      const activeOffsetY = leap ? leap.offsetY : 0; // === 0 whenever NOT leaping!
      const activeRot = leap
        ? leap.rotRad * facing
        : (shiftWave * 0.024 + idleGesture * (isLeft ? 0.035 : -0.028)) * facing;

      // 1. Physically Coupled Grounded Contact Shadow directly beneath boots (NEVER leaves the floor!)
      const shadowMetrics = leap
        ? { scaleX: leap.shadowScale, scaleY: leap.shadowScale, alpha: leap.shadowAlpha }
        : computeGroundedShadow(0, activeSx);
      const shadowRx = targetKingH * 0.34 * shadowMetrics.scaleX;
      const shadowRy = Math.max(4.5, targetKingH * 0.068 * shadowMetrics.scaleY);

      ctx.save();
      ctx.translate(cx + activeOffsetX * 0.45, groundY + 1);
      // Soft ambient outer shadow
      const outerGrad = ctx.createRadialGradient(0, 0, shadowRx * 0.15, 0, 0, shadowRx * 1.28);
      outerGrad.addColorStop(0, `rgba(4, 10, 22, ${(0.52 * shadowMetrics.alpha).toFixed(3)})`);
      outerGrad.addColorStop(0.62, `rgba(4, 10, 22, ${(0.28 * shadowMetrics.alpha).toFixed(3)})`);
      outerGrad.addColorStop(1, 'rgba(4, 10, 22, 0)');
      ctx.fillStyle = outerGrad;
      ctx.beginPath();
      ctx.ellipse(0, 0, shadowRx * 1.28, shadowRy * 1.55, 0, 0, Math.PI * 2);
      ctx.fill();
      // Tight boot-sole contact occlusion shadow (grounds feet firmly to stone floor!)
      ctx.fillStyle = `rgba(2, 6, 16, ${(0.64 * shadowMetrics.alpha).toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, shadowRx * 0.78, shadowRy * 0.72, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 2. Render Character anchored strictly at boot-sole pivot (cx + offsetX, groundY + offsetY)
      const hasLivingRig = Boolean(livingKings.get(side, 'body'));

      ctx.save();
      ctx.translate(cx + activeOffsetX, groundY + activeOffsetY);
      ctx.rotate(activeRot);
      // GUARANTEED facing: left King faces RIGHT (+1), right King ALWAYS faces LEFT (-1)!
      ctx.scale(facing, 1);

      if (isChristmasMode && christmasImg) {
        const aspect = christmasImg.naturalWidth / Math.max(1, christmasImg.naturalHeight);
        const drawH = targetKingH;
        const drawW = drawH * aspect;
        const srcW = christmasImg.naturalWidth;
        const srcH = christmasImg.naturalHeight;

        if (isCheering && activeOffsetY < -1) {
          // Airborne leap: unified volume-preserving squash & stretch
          ctx.scale(activeSx, activeSy);
          ctx.drawImage(christmasImg, -drawW * 0.5, -drawH, drawW, drawH);
        } else {
          // Grounded 3-Zone Segmented Articulation (Boots 100% locked to floor, elastic torso, phase-lagging crown/head!)
          const bootFrac = 0.21;
          const headFrac = 0.37;
          const midFrac = 1 - bootFrac - headFrac; // 0.42

          const bootH = drawH * bootFrac;
          const midH = drawH * midFrac;
          const headH = drawH * headFrac;

          const srcBootY = Math.round(srcH * (1 - bootFrac));
          const srcBootH = srcH - srcBootY;
          const srcMidY = Math.round(srcH * headFrac);
          const srcMidH = srcBootY - srcMidY;
          const srcHeadH = srcMidY;

          // Zone A: Planted Boots (y = -bootH .. 0) — ZERO vertical lift, subtle contact compression only!
          const bootSx = 1 + (activeSx - 1) * 0.35;
          const bootSy = 1 / bootSx;
          ctx.save();
          ctx.scale(bootSx, bootSy);
          ctx.drawImage(
            christmasImg,
            0,
            srcBootY - 2,
            srcW,
            srcBootH + 2,
            -drawW * 0.5,
            -bootH - 1,
            drawW,
            bootH + 1,
          );
          ctx.restore();

          // Zone B: Breathing Torso & Ermine Cloak pivoting from ankle/knee joint (y = -bootH)
          const torsoLean = shiftWave * 0.026 + idleGesture * (isLeft ? 0.032 : -0.02);
          ctx.save();
          ctx.translate(0, -bootH);
          ctx.rotate(torsoLean);
          ctx.scale(activeSx, activeSy);
          ctx.drawImage(
            christmasImg,
            0,
            srcMidY - 2,
            srcW,
            srcMidH + 5,
            -drawW * 0.5,
            -midH - 2,
            drawW,
            midH + 4,
          );

          // Zone C: Head, Beard & Crown with Overlapping Action phase lag & curved nod arc!
          const headNod =
            breathLag * 0.035 +
            idleGesture * (isLeft ? -0.055 : 0.048) +
            (leap?.phase === 'anticipation' ? -0.07 : 0);
          const headSquash = volumePreservingScale(1 + breathLag * 0.015);
          ctx.save();
          ctx.translate(0, -midH + 2);
          ctx.rotate(headNod);
          ctx.scale(headSquash.sx, headSquash.sy);
          ctx.drawImage(
            christmasImg,
            0,
            0,
            srcW,
            srcHeadH + 4,
            -drawW * 0.5,
            -headH - 1,
            drawW,
            headH + 3,
          );
          ctx.restore(); // end head
          ctx.restore(); // end torso
        }
      } else if (hasLivingRig) {
        // FULL 6-PART ARTICULATED LIVING KING SKELETON (Classic Mode!)
        const rigScale = targetKingH / Math.max(1, livingKings.unitHeight);
        ctx.scale(rigScale * activeSx, rigScale * activeSy);

        const breathU = breathWave * 4.2;
        const headLagU = breathLag * 5.2;
        const capeAngle =
          capeSpring.getCompositeAngle() * 0.72 + Math.sin(nowSec * 3.4 + phaseOffset) * 0.055;
        const capeStretchX = 1 + Math.min(0.16, Math.abs(capeSpring.getTipAngle()) * 0.14);

        // 1. Billowing Royal Cape (Follow-Through spring inertia)
        drawLivingPart('cape', 0, breathU * 0.45, capeAngle, capeStretchX, 1);

        // 2. Grounded Boots & Royal Tunic Body (feet firmly planted at y = 0)
        drawLivingPart('body', 0, 0, shiftWave * 0.018, 1, 1);

        // 3. Breathing Chest Medallion (Overlapping lag)
        const chestS = 1 + breathWave * 0.028;
        drawLivingPart('chest', 0, breathU * 0.85, 0, chestS, chestS);

        // 4. Expressive Blinking Head & Crown (Overlapping Action + Eye Blink Secondary Action)
        const headPart: LivingKingPart = blinkRemaining > 0 && !isCheering ? 'head_closed' : 'head_open';
        const headRot =
          breathLag * 0.042 +
          idleGesture * (isLeft ? -0.07 : 0.06) +
          (leap?.phase === 'anticipation' ? -0.1 : leap?.phase === 'apex' ? 0.08 : 0);
        drawLivingPart(headPart, shiftWave * 2.2, headLagU, headRot, 1, 1);

        // 5. Articulated Royal Arm swinging in curved Arc (Asymmetric personality & Cheer salute!)
        let armRot = -0.18 + Math.sin(nowSec * breathFreq + phaseOffset - 0.4) * 0.065;
        if (idleGesture > 0) {
          armRot += isLeft ? -idleGesture * 0.52 : -idleGesture * 0.34;
        }
        if (leap) {
          if (leap.phase === 'anticipation') {
            armRot = 0.24; // Pull arm back/down before leaping!
          } else if (leap.phase === 'launch' || leap.phase === 'apex') {
            armRot = -1.78 + Math.sin(cheerNorm * Math.PI * 3) * 0.14; // Triumphant fist skyward!
          } else if (leap.phase === 'fall') {
            armRot = -1.15;
          } else {
            armRot = -0.32;
          }
        }
        drawLivingPart('arm', 0, breathU * 0.72, armRot, 1, 1);
      }

      ctx.restore();

      // 3. Secondary Action Particles: Boot-slam dust/snow puffs & winter breath mist!
      for (let i = puffs.length - 1; i >= 0; i--) {
        const p = puffs[i]!;
        p.age += dt;
        if (p.age >= p.maxAge) {
          puffs.splice(i, 1);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.94;
        p.vy *= 0.96;
        const u = p.age / p.maxAge;
        const fade = u < 0.2 ? u / 0.2 : 1 - (u - 0.2) / 0.8;
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.alpha * fade);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.7 + u * 1.1), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      if (!prefersReduced) {
        rafId = window.requestAnimationFrame(frame);
      }
    };

    rafId = window.requestAnimationFrame(frame);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', syncCanvasSize);
      ro?.disconnect();
    };
  }, [side, isChristmasMode, variant]);

  return (
    <canvas
      ref={canvasRef}
      data-testid={`landing-king-canvas-${variant}-${side}`}
      data-facing={resolveLandingKingFacing(side)}
      className={variant === 'desktop' ? 'royal-hero-king-canvas' : 'royal-portrait-king-canvas'}
      aria-hidden="true"
    />
  );
};

/**
 * Clean, subtle 60 FPS Canvas 2D Atmosphere Engine for the Landing Page (Principle #3 Staging).
 * Respects the painted AAA castle courtyard — renders ONLY gentle circular falling snow (Christmas)
 * or soft drifting warm dust motes (Classic) plus celebratory starbursts when a King is tapped!
 * Always maintains exact 1:1 backing-buffer aspect ratio via ResizeObserver + per-frame sync.
 */
const MenuFxCanvas = ({
  theme,
  burstQueueRef,
}: {
  theme: CourtyardThemeMeta;
  burstQueueRef: React.MutableRefObject<BurstRequest[]>;
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let width = 1;
    let height = 1;
    let currentDpr = 1;
    const syncSize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      const nextW = Math.max(1, Math.round(rect.width));
      const nextH = Math.max(1, Math.round(rect.height));
      const targetBufW = Math.max(1, Math.round(nextW * dpr));
      const targetBufH = Math.max(1, Math.round(nextH * dpr));
      if (canvas.width !== targetBufW || canvas.height !== targetBufH || currentDpr !== dpr) {
        width = nextW;
        height = nextH;
        currentDpr = dpr;
        canvas.width = targetBufW;
        canvas.height = targetBufH;
      }
      ctx.setTransform(currentDpr, 0, 0, currentDpr, 0, 0);
    };
    syncSize();
    window.addEventListener('resize', syncSize);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncSize) : null;
    ro?.observe(canvas);

    const isChristmasSnow = Boolean(theme.isFestiveSnow);
    const particles: SkyParticle[] = [];
    const spawnAmbientMote = (scatterY: boolean) => {
      if (isChristmasSnow) {
        particles.push({
          x: Math.random() * width,
          y: scatterY ? Math.random() * height : -8 - Math.random() * 20,
          vx: (Math.random() - 0.35) * 14,
          vy: 18 + Math.random() * 26,
          size: 1.4 + Math.random() * 2.2,
          alpha: 0.35 + Math.random() * 0.45,
          life: 0,
          maxLife: 6.5 + Math.random() * 5.0,
          color: Math.random() > 0.2 ? '#ffffff' : '#dbeafe',
          kind: 'snow',
        });
        return;
      }
      particles.push({
        x: Math.random() * width,
        y: scatterY ? Math.random() * height : height * (0.55 + Math.random() * 0.45),
        vx: (Math.random() - 0.5) * 12,
        vy: -(10 + Math.random() * 18),
        size: 1.3 + Math.random() * 2.1,
        alpha: 0.28 + Math.random() * 0.38,
        life: 0,
        maxLife: 3.8 + Math.random() * 4.2,
        color: Math.random() > 0.35 ? theme.particlePrimary : theme.particleSecondary,
        kind: 'mote',
      });
    };

    const moteCount = isChristmasSnow
      ? Math.min(48, Math.max(24, Math.round(width / 24)))
      : Math.min(26, Math.max(14, Math.round(width / 42)));
    for (let i = 0; i < moteCount; i++) {
      spawnAmbientMote(true);
    }

    const spawnStarBurst = (bx: number, by: number, accent: string, count = 18) => {
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
        const speed = 50 + Math.random() * 125;
        const color = isChristmasSnow
          ? i % 4 === 0
            ? '#ffffff'
            : i % 4 === 1
              ? '#fde047'
              : i % 4 === 2
                ? '#ef4444'
                : '#34d399'
          : i % 3 === 0
            ? '#ffffff'
            : i % 2 === 0
              ? '#ffe57f'
              : accent;
        particles.push({
          x: bx,
          y: by,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 40,
          size: 2.2 + Math.random() * 2.8,
          alpha: 0.95,
          life: 0,
          maxLife: 0.5 + Math.random() * 0.4,
          color,
          kind: i % 2 === 0 ? 'star' : 'spark',
        });
      }
    };

    let timeSec = 0;
    let lastTs = performance.now();
    let rafId = 0;

    const drawStar = (cx: number, cy: number, r: number) => {
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const rad = i % 2 === 0 ? r : r * 0.42;
        const a = (i * Math.PI) / 4;
        const px = cx + Math.cos(a) * rad;
        const py = cy + Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    };

    const frame = (ts: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;
      timeSec += dt;

      syncSize();
      ctx.clearRect(0, 0, width, height);

      if (burstQueueRef.current.length > 0) {
        for (const req of burstQueueRef.current) {
          spawnStarBurst(req.xRatio * width, req.yRatio * height, req.color, 18);
        }
        burstQueueRef.current.length = 0;
      }

      ctx.save();
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i]!;
        p.life += dt;
        if (p.life >= p.maxLife || (p.kind === 'snow' && p.y > height + 12)) {
          particles.splice(i, 1);
          if (p.kind === 'mote' || p.kind === 'snow') spawnAmbientMote(false);
          continue;
        }
        if (p.kind === 'snow') {
          p.x += (p.vx + Math.sin(timeSec * 1.2 + i * 0.9) * 12) * dt;
          p.y += p.vy * dt;
          if (p.x < -10) p.x = width + 8;
          if (p.x > width + 10) p.x = -8;
        } else if (p.kind === 'mote') {
          p.x += (p.vx + Math.sin(timeSec * 1.5 + i) * 10) * dt;
          p.y += p.vy * dt;
        } else {
          p.vy += 170 * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.vx *= 0.97;
        }

        const t = p.life / p.maxLife;
        const fade = t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85;
        ctx.globalAlpha = Math.max(0, Math.min(1, p.alpha * fade));
        ctx.fillStyle = p.color;

        if (p.kind === 'star') {
          drawStar(p.x, p.y, p.size * (1.1 - t * 0.35));
        } else {
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(0.8, p.size * (p.kind === 'snow' ? 1 : 1 - t * 0.3)), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();

      let motes = 0;
      for (let i = 0; i < particles.length; i++) {
        if (particles[i]!.kind === 'mote' || particles[i]!.kind === 'snow') motes++;
      }
      if (motes < moteCount) spawnAmbientMote(false);

      if (!prefersReduced) {
        rafId = window.requestAnimationFrame(frame);
      }
    };

    rafId = window.requestAnimationFrame(frame);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', syncSize);
      ro?.disconnect();
    };
  }, [theme, burstQueueRef]);

  return <canvas ref={canvasRef} className="royal-menu-fx-canvas" aria-hidden="true" />;
};

export const RoyalMenuStage = ({
  children,
  courtyardThemeId,
  christmasThemeEnabled = false,
}: {
  children: ReactNode;
  variant?: 'home' | 'room' | 'queue';
  courtyardThemeId?: string;
  christmasThemeEnabled?: boolean;
}) => {
  const effectiveCourtyardId = christmasThemeEnabled
    ? 'scene_christmas_wonderland'
    : courtyardThemeId;
  const courtyardTheme = resolveCourtyardTheme(effectiveCourtyardId);
  const isChristmasMode =
    christmasThemeEnabled || courtyardTheme.id === 'scene_christmas_wonderland';
  const [cheerSide, setCheerSide] = useState<KingSide | null>(null);
  const [leftCheerNonce, setLeftCheerNonce] = useState(0);
  const [rightCheerNonce, setRightCheerNonce] = useState(0);
  const cheerTimerRef = useRef<number | null>(null);
  const burstQueueRef = useRef<BurstRequest[]>([]);

  useEffect(() => {
    return () => {
      if (cheerTimerRef.current !== null) {
        window.clearTimeout(cheerTimerRef.current);
      }
    };
  }, []);

  const triggerKingCheer = useCallback(
    (side: KingSide, isPortraitStage: boolean) => {
      setCheerSide(side);
      if (side === 'left') {
        setLeftCheerNonce((n) => n + 1);
      } else {
        setRightCheerNonce((n) => n + 1);
      }
      burstQueueRef.current.push({
        xRatio: side === 'left' ? (isPortraitStage ? 0.25 : 0.14) : isPortraitStage ? 0.75 : 0.86,
        yRatio: isPortraitStage ? 0.31 : 0.72,
        color: isChristmasMode
          ? side === 'left'
            ? '#ef4444'
            : '#38bdf8'
          : side === 'left'
            ? '#ff6b4a'
            : '#5ed4ff',
      });
      try {
        const audio = getAudioEngine();
        void audio.unlock();
        if (isChristmasMode) {
          audio.soundBank.playChristmasJingle();
        } else {
          audio.soundBank.playVocalBark('emote');
        }
      } catch {
        // Headless safe
      }
      if (cheerTimerRef.current !== null) {
        window.clearTimeout(cheerTimerRef.current);
      }
      cheerTimerRef.current = window.setTimeout(() => {
        setCheerSide(null);
      }, 1150);
    },
    [isChristmasMode],
  );

  const base = cartoon.metadata('cannon_base');
  const barrel = cartoon.metadata('cannon_barrel');
  const baseFootPadding =
    base.outputInfo.height - base.outputInfo.bounds.y - base.outputInfo.bounds.height;
  const barrelWidth = 105 / 78;
  const originX = (barrel.pivot.x / barrel.outputInfo.width) * 100;
  const originY = (barrel.pivot.y / barrel.outputInfo.height) * 100;

  const barrelStyle: CSSProperties = {
    position: 'absolute',
    width: `${barrelWidth * 100}%`,
    height: 'auto',
    left: `${(base.pivot.x / base.outputInfo.width) * 100}%`,
    top: `${((base.pivot.y + baseFootPadding) / base.outputInfo.height) * 100}%`,
    transformOrigin: `${originX}% ${originY}%`,
    transform: `translate(${-originX}%, ${-originY}%) rotate(-28deg)`,
  };

  const renderCannon = (side: KingSide) => {
    const recoiling = cheerSide === side;
    return (
      <div
        className={`royal-hero-cannon ${recoiling ? 'is-recoiling' : ''}`}
        aria-hidden="true"
      >
        <div className="royal-cannon-recoil-body">
          <img
            src={cartoon.url('cannon_barrel')}
            alt=""
            draggable={false}
            className="royal-cannon-barrel-img"
            style={barrelStyle}
          />
          <img
            src={cartoon.url('cannon_base')}
            alt=""
            draggable={false}
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: 'auto',
              transform: `translateY(${(baseFootPadding / base.outputInfo.height) * 100}%)`,
            }}
          />
          <span className="royal-cannon-fuse-spark" />
        </div>
      </div>
    );
  };

  const leftKingAlt = isChristmasMode ? 'Santa Sovereign King' : 'Ember Sovereign King';
  const rightKingAlt = isChristmasMode ? 'Frost Sovereign King' : 'Ivory Citadel King';

  return (
    <>
      {/* Responsive Full-Bleed AAA Courtyard Backdrop (9:16 Portrait Hero on iPhone/iPad/Duo, 16:9 Panoramic on Desktop/Landscape) */}
      <picture className="royal-menu-courtyard-pic" aria-hidden="true">
        <source
          media="(max-width: 1023px) and (orientation: portrait), (max-width: 760px)"
          srcSet={courtyardTheme.mobileImageUrl}
        />
        <img
          className="royal-menu-courtyard"
          src={courtyardTheme.imageUrl}
          alt=""
          draggable={false}
          fetchPriority="high"
        />
      </picture>

      {/* Atmospheric Depth + Live 60 FPS Animated Sky Rays, Arcing Cannonballs & Snow/Embers */}
      <div className="royal-menu-atmosphere" aria-hidden="true" />
      <MenuFxCanvas theme={courtyardTheme} burstQueueRef={burstQueueRef} />

      {/* Center Stage: Dedicated Portrait Hero Showcase + Sculpted Control Console */}
      <main className="royal-menu-center">
        <div className="royal-menu-hero-wrap">
          <h1 className="sr-only">FORTRESS BATTLE</h1>

          {/* Gleaming Royal Logo Crest (Staging: steady regal sheen so Kings stay focal!) */}
          <div className="royal-menu-logo-stage">
            <img
              src={royalMenu.url('logo')}
              alt="FORTRESS BATTLE"
              draggable={false}
              className="royal-menu-logo"
            />
          </div>

          {/* Dedicated Grounded Portrait / Tablet / Duo Kings Showcase (Boots Planted + Correct Facing!) */}
          <div
            className="royal-portrait-kings-stage"
            data-testid="mobile-kings-stage"
            aria-label={`${leftKingAlt} and ${rightKingAlt} ready for battle`}
          >
            <button
              type="button"
              onClick={() => triggerKingCheer('left', true)}
              className="royal-portrait-king-btn is-left"
              aria-label={`Cheer ${leftKingAlt}`}
              title={`Tap to cheer ${leftKingAlt}!`}
            >
              <span className="royal-king-ground-glow is-ember" aria-hidden="true" />
              <LandingKingActor
                side="left"
                isChristmasMode={isChristmasMode}
                cheerNonce={leftCheerNonce}
                variant="portrait"
              />
              {renderCannon('left')}
            </button>

            <div className="royal-portrait-vs-crest" aria-hidden="true">
              <span className="royal-vs-spark-ring" />
              <span className="royal-vs-label">{isChristmasMode ? '❄️' : 'VS'}</span>
            </div>

            <button
              type="button"
              onClick={() => triggerKingCheer('right', true)}
              className="royal-portrait-king-btn is-right"
              aria-label={`Cheer ${rightKingAlt}`}
              title={`Tap to cheer ${rightKingAlt}!`}
            >
              <span className="royal-king-ground-glow is-ivory" aria-hidden="true" />
              <LandingKingActor
                side="right"
                isChristmasMode={isChristmasMode}
                cheerNonce={rightCheerNonce}
                variant="portrait"
              />
              {renderCannon('right')}
            </button>
          </div>

          {/* Translucent Frosted Midnight Royal Navy & Forged Gold Console */}
          <div className={`royal-console-frame ${isChristmasMode ? 'is-christmas-console' : ''}`}>
            <div className="royal-console-inner">{children}</div>
          </div>
        </div>
      </main>

      {/* Wide Landscape / Desktop / iPad Landscape Flanking Grounded Royal Kings & Articulated Siege Cannons */}
      <div className="royal-menu-kings-layer" data-testid="desktop-kings-layer">
        <button
          type="button"
          onClick={() => triggerKingCheer('left', false)}
          className="royal-hero-king-group is-left"
          aria-label={`Cheer ${leftKingAlt}`}
          title={`Click to cheer ${leftKingAlt}!`}
        >
          <span className="royal-king-ground-glow is-ember" aria-hidden="true" />
          <LandingKingActor
            side="left"
            isChristmasMode={isChristmasMode}
            cheerNonce={leftCheerNonce}
            variant="desktop"
          />
          {renderCannon('left')}
        </button>

        <button
          type="button"
          onClick={() => triggerKingCheer('right', false)}
          className="royal-hero-king-group is-right"
          aria-label={`Cheer ${rightKingAlt}`}
          title={`Click to cheer ${rightKingAlt}!`}
        >
          <span className="royal-king-ground-glow is-ivory" aria-hidden="true" />
          <LandingKingActor
            side="right"
            isChristmasMode={isChristmasMode}
            cheerNonce={rightCheerNonce}
            variant="desktop"
          />
          {renderCannon('right')}
        </button>
      </div>
    </>
  );
};
