// The 12 Principles of Animation — Pure Kinematic Helpers & Pose-to-Pose Curves
// Shared across Landing Page Kings, In-Game CharacterRig, Story Monsters, BossRig, and Projectiles.
// Zero DOM imports: 100% deterministic and unit-testable.

export type WeightClass = 'nimble' | 'standard' | 'heavy' | 'colossal';

export interface Scale2D {
  sx: number;
  sy: number;
}

export interface GroundedShadowMetrics {
  scaleX: number;
  scaleY: number;
  alpha: number;
}

export interface AnticipationLeapPose {
  /** Horizontal arc displacement in px (sign multiplied by facing). */
  offsetX: number;
  /** Vertical displacement in px (<= 0 means airborne above ground, 0 means planted on ground). */
  offsetY: number;
  /** Volume-preserving horizontal scale (sx * sy === 1). */
  sx: number;
  /** Volume-preserving vertical scale. */
  sy: number;
  /** Body pitch/lean in radians. */
  rotRad: number;
  /** Grounded shadow scale factor (1.0 when planted, shrinks smoothly as height increases). */
  shadowScale: number;
  /** Grounded shadow opacity multiplier. */
  shadowAlpha: number;
  /** True during the exact landing impact window to spawn ground dust/snow puffs. */
  isLandingImpact: boolean;
  /** Current semantic phase of the 5-stage Pose-to-Pose action. */
  phase: 'anticipation' | 'launch' | 'apex' | 'fall' | 'settle';
}

export interface WeightTimingProfile {
  breathRateRad: number;
  breathAmp: number;
  strideRateRad: number;
  anticipationRatio: number;
  squashStrength: number;
}

/** Principle #9 (Timing): Distinct weight/scale profiles so nimble, standard, heavy, and colossal bodies read instantly. */
export const WEIGHT_TIMING_PROFILES: Record<WeightClass, WeightTimingProfile> = {
  nimble: {
    breathRateRad: 4.8,
    breathAmp: 0.032,
    strideRateRad: 13.5,
    anticipationRatio: 0.14,
    squashStrength: 1.15,
  },
  standard: {
    breathRateRad: 2.8,
    breathAmp: 0.026,
    strideRateRad: 10.8,
    anticipationRatio: 0.18,
    squashStrength: 1.0,
  },
  heavy: {
    breathRateRad: 2.15,
    breathAmp: 0.022,
    strideRateRad: 8.4,
    anticipationRatio: 0.22,
    squashStrength: 0.88,
  },
  colossal: {
    breathRateRad: 1.65,
    breathAmp: 0.018,
    strideRateRad: 6.2,
    anticipationRatio: 0.26,
    squashStrength: 0.72,
  },
};

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** Principle #6 (Slow In and Slow Out): Smooth cubic acceleration & deceleration. */
export function easeInOutCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/** Principle #6 (Slow Out): Fast launch decelerating smoothly into apex. */
export function easeOutCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return 1 - Math.pow(1 - x, 3);
}

/** Principle #6 (Slow In): Gravity acceleration from hang into impact. */
export function easeInQuad(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x;
}

/** Principle #10 (Exaggeration): Elastic settle with lively overshoot rather than robotic dead stop. */
export function easeOutBack(t: number, overshoot = 1.70158): number {
  const x = clamp(t, 0, 1);
  const c3 = overshoot + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + overshoot * Math.pow(x - 1, 2);
}

/**
 * Principle #1 (Squash and Stretch): Strict volume/area preservation (sx * sy === 1).
 * Whenever a body compresses vertically (sy < 1), it expands horizontally (sx = 1/sy)
 * and vice-versa during high-speed stretch.
 */
export function volumePreservingScale(sy: number, minSy = 0.74, maxSy = 1.28): Scale2D {
  const clampedSy = clamp(sy, minSy, maxSy);
  return {
    sx: 1 / clampedSy,
    sy: clampedSy,
  };
}

/**
 * Principle #7 (Arcs): Samples a quadratic Bezier curve so jumps, swings, and footsteps
 * always move along organic curved arcs instead of mechanical straight lines.
 */
export function sampleQuadraticArc(
  p0x: number,
  p0y: number,
  p1x: number,
  p1y: number,
  p2x: number,
  p2y: number,
  t: number,
): { x: number; y: number } {
  const u = clamp(t, 0, 1);
  const inv = 1 - u;
  return {
    x: inv * inv * p0x + 2 * inv * u * p1x + u * u * p2x,
    y: inv * inv * p0y + 2 * inv * u * p1y + u * u * p2y,
  };
}

/**
 * Principle #11 (Solid Drawing) & #8 (Secondary Action):
 * Couples ground contact shadow to true elevation and squash width so grounded characters
 * feel firmly planted on the floor and airborne leaps communicate exact height.
 */
export function computeGroundedShadow(
  heightAboveGroundPx: number,
  squashX = 1,
  maxRefHeight = 64,
): GroundedShadowMetrics {
  const h = Math.max(0, heightAboveGroundPx);
  const heightRatio = clamp(h / maxRefHeight, 0, 1);
  const scaleX = Math.max(0.45, (1 - heightRatio * 0.42) * Math.pow(squashX, 0.65));
  const scaleY = Math.max(0.42, 1 - heightRatio * 0.48);
  const alpha = Math.max(0.18, 1 - heightRatio * 0.65);
  return { scaleX, scaleY, alpha };
}

/**
 * Principles #1, #2, #4, #6, #7, #9, #10 combined:
 * Evaluates a full 5-phase Pose-to-Pose grounded leap / celebration cycle over normalized t in [0, 1]:
 *   1. Anticipation crouch (0.00..0.16): feet glued to y=0, deep volume-preserving squash & lean back
 *   2. Explosive launch arc (0.16..0.38): springs upward along curved forward arc with stretch
 *   3. Apex hang-time (0.38..0.54): Slow-In/Slow-Out float at peak of arc
 *   4. Gravity descent (0.54..0.70): accelerates down into floor with fall stretch
 *   5. Impact squash + Overshoot settle (0.70..1.00): heavy boot slam compression + elastic rebound to rest
 */
export function evaluateAnticipationLeap(
  normalizedT: number,
  jumpHeightPx = 28,
  arcForwardPx = 10,
): AnticipationLeapPose {
  const t = clamp(normalizedT, 0, 1);

  if (t < 0.16) {
    // Phase 1: Anticipation crouch — boots planted at y = 0!
    const u = easeInOutCubic(t / 0.16);
    const { sx, sy } = volumePreservingScale(1 - 0.14 * u);
    const shadow = computeGroundedShadow(0, sx);
    return {
      offsetX: -arcForwardPx * 0.25 * u,
      offsetY: 0,
      sx,
      sy,
      rotRad: -0.095 * u,
      shadowScale: shadow.scaleX,
      shadowAlpha: shadow.alpha,
      isLandingImpact: false,
      phase: 'anticipation',
    };
  }

  if (t < 0.38) {
    // Phase 2: Launch upward along curved arc (Slow-Out) with vertical stretch
    const u = (t - 0.16) / 0.22;
    const ease = easeOutCubic(u);
    const arc = sampleQuadraticArc(
      -arcForwardPx * 0.25,
      0,
      arcForwardPx * 0.55,
      -jumpHeightPx * 0.85,
      arcForwardPx,
      -jumpHeightPx,
      ease,
    );
    const stretchPeak = Math.sin(u * Math.PI);
    const { sx, sy } = volumePreservingScale(0.88 + 0.24 * Math.min(1, u * 1.45) + 0.03 * stretchPeak);
    const shadow = computeGroundedShadow(-arc.y, sx);
    return {
      offsetX: arc.x,
      offsetY: arc.y,
      sx,
      sy,
      rotRad: -0.095 * (1 - ease) + 0.075 * ease,
      shadowScale: shadow.scaleX,
      shadowAlpha: shadow.alpha,
      isLandingImpact: false,
      phase: 'launch',
    };
  }

  if (t < 0.54) {
    // Phase 3: Apex hang-time (Slow-In / Slow-Out near peak)
    const u = (t - 0.38) / 0.16;
    const hang = Math.sin(u * Math.PI);
    const offsetY = -jumpHeightPx - hang * 3.5;
    const { sx, sy } = volumePreservingScale(1.03 - hang * 0.03);
    const shadow = computeGroundedShadow(-offsetY, sx);
    return {
      offsetX: arcForwardPx * (1 - u * 0.12),
      offsetY,
      sx,
      sy,
      rotRad: 0.075 * (1 - u) - 0.03 * u,
      shadowScale: shadow.scaleX,
      shadowAlpha: shadow.alpha,
      isLandingImpact: false,
      phase: 'apex',
    };
  }

  if (t < 0.7) {
    // Phase 4: Accelerating gravity descent (Slow-In) with downward stretch
    const u = (t - 0.54) / 0.16;
    const fall = easeInQuad(u);
    const arc = sampleQuadraticArc(
      arcForwardPx * 0.88,
      -jumpHeightPx,
      arcForwardPx * 0.4,
      -jumpHeightPx * 0.35,
      0,
      0,
      fall,
    );
    const { sx, sy } = volumePreservingScale(1.0 + 0.11 * Math.sin(u * Math.PI * 0.85));
    const shadow = computeGroundedShadow(-arc.y, sx);
    return {
      offsetX: arc.x,
      offsetY: arc.y,
      sx,
      sy,
      rotRad: -0.03 * (1 - fall) + 0.055 * fall,
      shadowScale: shadow.scaleX,
      shadowAlpha: shadow.alpha,
      isLandingImpact: false,
      phase: 'fall',
    };
  }

  // Phase 5: Heavy boot-planted landing squash + Exaggeration overshoot rebound to rest
  const u = (t - 0.7) / 0.3;
  // Immediate impact squash dips to 0.84, then damped cosine rebounds to ~1.045 overshoot and settles cleanly at 1.0
  const impactWave = Math.exp(-u * 5.2) * Math.cos(u * Math.PI * 2.15);
  const sy = 1 - 0.16 * impactWave;
  const { sx, sy: clampedSy } = volumePreservingScale(sy);
  const shadow = computeGroundedShadow(0, sx);
  return {
    offsetX: 0,
    offsetY: 0,
    sx,
    sy: clampedSy,
    rotRad: 0.055 * Math.exp(-u * 6) * Math.cos(u * Math.PI * 2),
    shadowScale: shadow.scaleX,
    shadowAlpha: shadow.alpha,
    isLandingImpact: u < 0.12,
    phase: 'settle',
  };
}

/**
 * Principle #11 (Solid Drawing): Guarantees canonical horizontal facing for Landing Page Kings.
 * Left King ALWAYS faces right (+1) toward center; Right King ALWAYS faces left (-1) toward center.
 */
export function resolveLandingKingFacing(side: 'left' | 'right'): 1 | -1 {
  return side === 'left' ? 1 : -1;
}

/**
 * Principle #1 (Squash & Stretch) + #7 (Arcs): Computes velocity-aligned elastic stretch for flying projectiles.
 */
export function computeProjectileVelocityScale(vx: number, vy: number): Scale2D {
  const speed = Math.hypot(vx, vy);
  const stretch = clamp(speed / 1900, 0, 0.24);
  const alongX = 1 + stretch;
  return {
    sx: alongX,
    sy: 1 / alongX,
  };
}
