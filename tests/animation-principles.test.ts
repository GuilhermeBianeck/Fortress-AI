import { describe, expect, it } from 'vitest';
import {
  CharacterRig,
  WEIGHT_TIMING_PROFILES,
  computeGroundedShadow,
  computeProjectileVelocityScale,
  easeInOutCubic,
  easeOutBack,
  evaluateAnticipationLeap,
  resolveLandingKingFacing,
  sampleQuadraticArc,
  volumePreservingScale,
} from '@animation/index';
import { DEFAULT_COSMETIC_LOADOUT, type UnitState } from '@shared/types';
import { CameraController } from '@render/camera';
import { FINISHER_CINEMATIC_SEC } from '@render/battleRenderer';

function makeUnit(overrides: Partial<UnitState> = {}): UnitState {
  return {
    id: 'king_alpha',
    name: 'Ember King',
    team: 'alpha',
    isAI: false,
    isBoss: false,
    isMinion: false,
    x: 320,
    y: 440,
    vx: 0,
    vy: 0,
    facing: 1,
    slopeAngleRad: 0,
    grounded: true,
    airborneTime: 0,
    fallStartY: 440,
    hp: 1000,
    maxHp: 1000,
    shieldHp: 0,
    ap: 100,
    maxAp: 100,
    rage: 0,
    maxRage: 100,
    turnDelay: 0,
    alive: true,
    weaponId: 'mortar',
    aimAngleDeg: 45,
    lastPower: null,
    lastAngleDeg: null,
    activeModifiers: [],
    powerBoostActive: false,
    diggingChargeActive: false,
    ultimateArmed: false,
    teleportArmed: false,
    itemUses: {
      paper_plane: 2,
      shield: 2,
      heal: 2,
      wind_reversal: 2,
      digging_charge: 2,
      power_boost: 2,
    },
    statuses: [],
    cosmetics: { ...DEFAULT_COSMETIC_LOADOUT },
    ...overrides,
  };
}

describe('The 12 Principles of Animation — Kinematics, Grounding & Facing QA', () => {
  it('Principle #1 (Squash & Stretch): strictly preserves 2D area/volume (sx * sy === 1)', () => {
    for (const sy of [0.78, 0.86, 0.94, 1.0, 1.08, 1.18, 1.24]) {
      const s = volumePreservingScale(sy);
      expect(s.sx * s.sy).toBeCloseTo(1.0, 6);
      if (sy < 1) expect(s.sx).toBeGreaterThan(1);
      if (sy > 1) expect(s.sx).toBeLessThan(1);
    }

    // High-speed ballistic projectiles also conserve volume along their arc
    const fast = computeProjectileVelocityScale(450, -320);
    expect(fast.sx).toBeGreaterThan(1.08);
    expect(fast.sx * fast.sy).toBeCloseTo(1.0, 6);
  });

  it('Principle #2 (Anticipation), #4 (Pose-to-Pose), #7 (Arcs), #10 (Exaggeration): grounded leap crouches before launching in an arc and squashes on impact', () => {
    // Phase 1: Anticipation — feet stay glued to y=0 while body crouches (sy < 1, sx > 1)
    const anticipation = evaluateAnticipationLeap(0.1, 30, 10);
    expect(anticipation.phase).toBe('anticipation');
    expect(anticipation.offsetY).toBe(0);
    expect(anticipation.sy).toBeLessThan(0.95);
    expect(anticipation.sx).toBeGreaterThan(1.05);

    // Phase 2 & 3: Launch & Apex — body genuinely lifts along a curved arc while shadow shrinks on ground
    const launch = evaluateAnticipationLeap(0.28, 30, 10);
    expect(launch.phase).toBe('launch');
    expect(launch.offsetY).toBeLessThan(-10);
    expect(launch.offsetX).toBeGreaterThan(0);
    expect(launch.sy).toBeGreaterThan(1.04);
    expect(launch.shadowScale).toBeLessThan(anticipation.shadowScale);

    const apex = evaluateAnticipationLeap(0.46, 30, 10);
    expect(apex.phase).toBe('apex');
    expect(apex.offsetY).toBeLessThanOrEqual(-30);

    // Phase 5: Impact squash at y=0 followed by Exaggeration overshoot (sy > 1) and clean rest at (1, 1)
    const impact = evaluateAnticipationLeap(0.71, 30, 10);
    expect(impact.phase).toBe('settle');
    expect(impact.offsetY).toBe(0);
    expect(impact.isLandingImpact).toBe(true);
    expect(impact.sy).toBeLessThan(0.9);
    expect(impact.sx).toBeGreaterThan(1.1);

    const settled = evaluateAnticipationLeap(1.0, 30, 10);
    expect(settled.offsetY).toBe(0);
    expect(settled.sy).toBeCloseTo(1.0, 2);
  });

  it('Principle #6 (Slow In / Slow Out) & #7 (Arcs): non-linear easing curves and quadratic arcs', () => {
    // Slow-in: initial quarter covers less than linear 0.25
    expect(easeInOutCubic(0.25)).toBeLessThan(0.2);
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5, 6);
    // Exaggeration overshoot exceeds 1.0 before settling to 1.0
    expect(easeOutBack(0.65)).toBeGreaterThan(1.0);
    expect(easeOutBack(1.0)).toBeCloseTo(1.0, 6);

    // Quadratic arc curves above straight midpoint (0, 0) -> (100, 0)
    const mid = sampleQuadraticArc(0, 0, 50, -40, 100, 0, 0.5);
    expect(mid.x).toBeCloseTo(50, 6);
    expect(mid.y).toBeCloseTo(-20, 6);
  });

  it('Principle #9 (Timing) & #11 (Solid Drawing): distinct weight classes & guaranteed Landing King facing', () => {
    expect(WEIGHT_TIMING_PROFILES.nimble.breathRateRad).toBeGreaterThan(
      WEIGHT_TIMING_PROFILES.standard.breathRateRad,
    );
    expect(WEIGHT_TIMING_PROFILES.standard.breathRateRad).toBeGreaterThan(
      WEIGHT_TIMING_PROFILES.heavy.breathRateRad,
    );
    expect(WEIGHT_TIMING_PROFILES.heavy.breathRateRad).toBeGreaterThan(
      WEIGHT_TIMING_PROFILES.colossal.breathRateRad,
    );

    // Canonical Landing Page facing: Left King faces RIGHT (+1), Right King ALWAYS faces LEFT (-1) toward center!
    expect(resolveLandingKingFacing('left')).toBe(1);
    expect(resolveLandingKingFacing('right')).toBe(-1);

    // Grounded shadow contracts as elevation rises
    const groundShadow = computeGroundedShadow(0, 1.12);
    const highShadow = computeGroundedShadow(48, 0.94);
    expect(groundShadow.scaleX).toBeGreaterThan(highShadow.scaleX);
    expect(groundShadow.alpha).toBeGreaterThan(highShadow.alpha);
  });

  it('CharacterRig embodies Charge Anticipation crouch, Facing-Flip Follow-Through, and Fall-Speed-Scaled Landing Squash', () => {
    const unit = makeUnit();
    const rig = new CharacterRig(unit.x, unit.y);

    // Idle settled
    for (let i = 0; i < 30; i++) rig.update(unit, 1 / 60, 0, 0, true);
    expect(rig.state.squashSpring.value).toBeCloseTo(1.0, 2);

    // Principle #2: Charging shot coils character downward into anticipation crouch!
    for (let i = 0; i < 30; i++) rig.update(unit, 1 / 60, 0, 0.9, true);
    expect(rig.state.squashSpring.value).toBeLessThan(0.93);
    expect(rig.state.torsoLeanSpring.value).toBeLessThan(-0.08);

    // Firing releases into elastic stretch overshoot + recoil + follow-through!
    rig.triggerFire(95, false);
    for (let i = 0; i < 4; i++) rig.update(unit, 1 / 60, 0, 0, true);
    expect(rig.state.squashSpring.value).toBeGreaterThan(0.96);
    expect(rig.state.recoilSpring.value).toBeGreaterThan(0.5);

    // Settle back to idle, then flip facing -> induces turn-weight squash & cape impulse!
    for (let i = 0; i < 120; i++) rig.update(unit, 1 / 60, 0, 0, true);
    unit.facing = -1;
    rig.update(unit, 1 / 60, 0, 0, true);
    rig.update(unit, 1 / 60, 0, 0, true);
    expect(rig.state.squashSpring.value).toBeLessThan(0.99);

    // Steep airborne drop -> stretches while falling, then heavier squash on landing impact!
    unit.grounded = false;
    unit.vy = 260;
    for (let i = 0; i < 18; i++) rig.update(unit, 1 / 60, 0, 0, true);
    expect(rig.state.squashSpring.value).toBeGreaterThan(1.02);

    unit.grounded = true;
    unit.vy = 0;
    const dustOnLand = rig.update(unit, 1 / 60, 0, 0, true);
    expect(dustOnLand).toBe(true);
    for (let i = 0; i < 4; i++) rig.update(unit, 1 / 60, 0, 0, true);
    expect(rig.state.squashSpring.value).toBeLessThan(0.92);
  });

  it('CameraController supports smooth Enemy Scouting glide and Final Execution Kill-Cam lock', () => {
    const cam = new CameraController();
    cam.reset(300, 480, 1.0);

    // Scout enemy on far right of battlefield (portrait mobile 390x844)
    cam.focusScoutTarget(1320, 460, 1.08);
    expect(cam.isFreePanActive()).toBe(true);
    // Smooth glide: moves progressively across frames rather than teleporting in 1 frame
    cam.update(1 / 60, 390, 844);
    expect(cam.x).toBeGreaterThan(300);
    expect(cam.x).toBeLessThan(1200);
    for (let i = 0; i < 90; i++) cam.update(1 / 60, 390, 844);
    expect(cam.x).toBeGreaterThan(1200);

    // Viewport world bounds match current zoom and dimensions
    const bounds = cam.getWorldViewBounds(390, 844);
    expect(bounds.right - bounds.left).toBeCloseTo(bounds.width, 4);
    expect(bounds.left).toBeLessThan(cam.x);
    expect(bounds.right).toBeGreaterThan(cam.x);

    // Final Execution Kill-Cam overrides free-pan, triggers hit-stop, and locks focus tightly!
    cam.focusFinisher(1280, 440, 1.28, 1.65, 95, 0.9);
    expect(cam.isFreePanActive()).toBe(false);
    expect(cam.isHitStopped()).toBe(true);
    const firstFrame = cam.update(1 / 60, 390, 844);
    expect(firstFrame.frozen).toBe(true);

    // Attempting to hijack camera during finisher hold is cleanly ignored
    cam.setTarget(200, 400, 1.0);
    for (let i = 0; i < 45; i++) cam.update(1 / 60, 390, 844);
    expect(cam.x).toBeGreaterThan(1100);
    expect(cam.zoom).toBeGreaterThan(1.1);

    // Cinematic duration gives players ample time to watch the lethal kill before PostMatchModal
    expect(FINISHER_CINEMATIC_SEC).toBeGreaterThanOrEqual(2.5);
  });
});
