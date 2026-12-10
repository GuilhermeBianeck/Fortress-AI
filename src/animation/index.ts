export { SpringScalar, SpringChain } from './springPhysics';
export type {
  SpringScalarOptions,
  SpringChainNode,
  SpringChainOptions,
} from './springPhysics';

export {
  CharacterRig,
  CharacterRigManager,
  createCharacterRigState,
  drawCharacterRig,
  getWeaponMuzzlePosition,
  resolveSkinTheme,
} from './rig';
export type {
  AssetImageMap,
  CharacterRigState,
  CharacterSkinTheme,
  FaceExpression,
  RigAnimState,
} from './rig';

export { drawBossMinion, drawBossRig, drawBossTelegraph } from './bossRig';
export type { BossRigRenderOptions } from './bossRig';

export {
  WEIGHT_TIMING_PROFILES,
  clamp,
  computeGroundedShadow,
  computeProjectileVelocityScale,
  easeInOutCubic,
  easeInQuad,
  easeOutBack,
  easeOutCubic,
  evaluateAnticipationLeap,
  resolveLandingKingFacing,
  sampleQuadraticArc,
  volumePreservingScale,
} from './principles';
export type {
  AnticipationLeapPose,
  GroundedShadowMetrics,
  Scale2D,
  WeightClass,
  WeightTimingProfile,
} from './principles';
