// Damped harmonic spring solver for flowing capes, scarves, hat plumes, and weapon recoil.
// Pure math — zero DOM dependencies, safe for Node tests and 60fps browser animation loops.

export interface SpringScalarOptions {
  initial?: number;
  target?: number;
  stiffness?: number;
  damping?: number;
  min?: number;
  max?: number;
}

const MAX_SUBSTEP_DT = 1 / 120;
const MAX_FRAME_DT = 0.1;

function clampValue(v: number, min?: number, max?: number): number {
  let out = v;
  if (min !== undefined && out < min) out = min;
  if (max !== undefined && out > max) out = max;
  return out;
}

/**
 * 1D critically/under-damped harmonic spring solver with fixed sub-stepping
 * so it remains unconditionally stable across varying frame rates.
 */
export class SpringScalar {
  public value: number;
  public velocity: number;
  public target: number;
  public stiffness: number;
  public damping: number;
  public min?: number;
  public max?: number;

  constructor(options: SpringScalarOptions = {}) {
    this.value = options.initial ?? 0;
    this.velocity = 0;
    this.target = options.target ?? this.value;
    this.stiffness = options.stiffness ?? 140;
    this.damping = options.damping ?? 14;
    this.min = options.min;
    this.max = options.max;
  }

  public setTarget(target: number): void {
    this.target = clampValue(target, this.min, this.max);
  }

  public impulse(deltaVelocity: number): void {
    this.velocity += deltaVelocity;
  }

  public reset(value: number): void {
    const clamped = clampValue(value, this.min, this.max);
    this.value = clamped;
    this.target = clamped;
    this.velocity = 0;
  }

  public step(dtSec: number): number {
    if (dtSec <= 0) return this.value;
    const clampedDt = Math.min(dtSec, MAX_FRAME_DT);
    const steps = Math.max(1, Math.ceil(clampedDt / MAX_SUBSTEP_DT));
    const h = clampedDt / steps;

    for (let i = 0; i < steps; i++) {
      const displacement = this.value - this.target;
      const accel = -this.stiffness * displacement - this.damping * this.velocity;
      // Semi-implicit Euler integration (symplectic — preserves stability)
      this.velocity += accel * h;
      this.value += this.velocity * h;

      if (this.min !== undefined && this.value < this.min) {
        this.value = this.min;
        if (this.velocity < 0) this.velocity *= -0.25;
      } else if (this.max !== undefined && this.value > this.max) {
        this.value = this.max;
        if (this.velocity > 0) this.velocity *= -0.25;
      }
    }

    return this.value;
  }

  public isSettled(posEps = 1e-3, velEps = 1e-3): boolean {
    return Math.abs(this.value - this.target) <= posEps && Math.abs(this.velocity) <= velEps;
  }
}

export interface SpringChainNode {
  angle: number;
  velocity: number;
  restAngle: number;
  length: number;
}

export interface SpringChainOptions {
  segmentCount?: number;
  segmentLength?: number;
  stiffness?: number;
  damping?: number;
  restAngle?: number;
  minAngle?: number;
  maxAngle?: number;
}

/**
 * Multi-segment angular spring chain for capes, scarves, and helmet plumes.
 * Reacts smoothly to character velocity, wind gusts, jump airtime, and firing recoil.
 */
export class SpringChain {
  public readonly nodes: SpringChainNode[];
  public stiffness: number;
  public damping: number;
  public minAngle: number;
  public maxAngle: number;
  private phase = 0;

  constructor(options: SpringChainOptions = {}) {
    const count = Math.max(1, options.segmentCount ?? 3);
    const segLen = options.segmentLength ?? 14;
    const rest = options.restAngle ?? 0;

    this.stiffness = options.stiffness ?? 110;
    this.damping = options.damping ?? 11;
    this.minAngle = options.minAngle ?? -1.25;
    this.maxAngle = options.maxAngle ?? 1.25;

    this.nodes = [];
    for (let i = 0; i < count; i++) {
      this.nodes.push({
        angle: rest,
        velocity: 0,
        restAngle: rest,
        length: segLen,
      });
    }
  }

  public impulse(deltaAngularVelocity: number): void {
    for (let i = 0; i < this.nodes.length; i++) {
      // Tip segments whip slightly more than root
      const weight = 0.75 + i * 0.25;
      this.nodes[i].velocity += deltaAngularVelocity * weight;
    }
  }

  public reset(angle = 0): void {
    const clamped = clampValue(angle, this.minAngle, this.maxAngle);
    for (const node of this.nodes) {
      node.angle = clamped;
      node.velocity = 0;
    }
    this.phase = 0;
  }

  /**
   * Advances the angular spring chain given local-space flow inputs.
   * @param dtSec Frame delta seconds
   * @param localWindX Wind projected along the unit's facing direction (+ blows forward, - blows back)
   * @param localVelX Unit velocity along facing direction (moving forward trails cape backward)
   * @param velY Unit vertical velocity (falling lifts cape upward)
   */
  public step(dtSec: number, localWindX: number, localVelX: number, velY: number): void {
    if (dtSec <= 0) return;
    const clampedDt = Math.min(dtSec, MAX_FRAME_DT);
    const steps = Math.max(1, Math.ceil(clampedDt / MAX_SUBSTEP_DT));
    const h = clampedDt / steps;

    // Aerodynamic forcing: wind pushes cape in wind direction; forward motion trails cape behind.
    const aeroForce = localWindX * 0.052 - localVelX * 0.0038 + Math.max(0, velY) * 0.0022;
    const flutterSpeed = 4.2 + Math.abs(localWindX) * 0.7 + Math.abs(localVelX) * 0.025;
    const flutterAmp = 0.04 + Math.min(0.22, Math.abs(localWindX) * 0.014 + Math.abs(localVelX) * 0.0008);

    for (let s = 0; s < steps; s++) {
      this.phase += h * flutterSpeed;
      for (let i = 0; i < this.nodes.length; i++) {
        const node = this.nodes[i];
        const parentAngle = i === 0 ? node.restAngle : this.nodes[i - 1].angle;
        const flutter = Math.sin(this.phase - i * 0.95) * flutterAmp * (0.6 + i * 0.35);
        const target = clampValue(
          parentAngle + aeroForce * (0.7 + i * 0.3) + flutter,
          this.minAngle,
          this.maxAngle
        );

        const segStiffness = this.stiffness * (1 - i * 0.12);
        const segDamping = this.damping * (1 - i * 0.08);
        const accel = -segStiffness * (node.angle - target) - segDamping * node.velocity;

        node.velocity += accel * h;
        node.angle += node.velocity * h;

        if (node.angle < this.minAngle) {
          node.angle = this.minAngle;
          if (node.velocity < 0) node.velocity *= -0.2;
        } else if (node.angle > this.maxAngle) {
          node.angle = this.maxAngle;
          if (node.velocity > 0) node.velocity *= -0.2;
        }
      }
    }
  }

  /** Weighted average bend angle of the chain (radians), convenient for single-sprite cape rotation. */
  public getCompositeAngle(): number {
    if (this.nodes.length === 0) return 0;
    let sum = 0;
    let weightSum = 0;
    for (let i = 0; i < this.nodes.length; i++) {
      const w = 1 + i * 0.4;
      sum += this.nodes[i].angle * w;
      weightSum += w;
    }
    return sum / weightSum;
  }

  /** Returns the tip node angle for secondary billowing scale/skew effects. */
  public getTipAngle(): number {
    return this.nodes.length > 0 ? this.nodes[this.nodes.length - 1].angle : 0;
  }
}
