import { BladeComboMove, BladeMoveTuning, SpecialMoveType } from "@/types/game";

export type TopActionState = "idle" | "windup" | "active" | "recover" | "stunned";
export type TopActionType =
  | "dash"
  | "guard"
  | "feint"
  | "dodge"
  | "special"
  | "zigzag_blitz"
  | "meteor_strike"
  | "signature_art"
  | "aerial_intercept";
export type ActionDirectionVariant = "neutral" | "forward" | "side" | "back";
export type MovementPatternType = "orbit" | "flower" | "zigzag" | "figure_eight";

export interface DashVariantConfig {
  label: string;
  forwardImpulse: number;
  tangentImpulse: number;
  liftVy: number;
  speedMult: number;
  dmgMult: number;
  knockbackMult: number;
  railOrbit: boolean;
  rpmSteal?: number;
}

export interface BladeDashConfig {
  spiritCost: number;
  windupSec: number;
  activeSec: number;
  recoverSec: number;
  catchFeintDmgMult: number;
  catchFeintStunSec: number;
  neutral: DashVariantConfig;
  forward: DashVariantConfig;
  side: DashVariantConfig;
}

export interface BladeGuardConfig {
  spiritCost: number;
  windupSec: number;
  activeSec: number;
  recoverSec: number;
  dmgReduction: number;
  counterReflectRatio: number;
  stunInflictSec: number;
  recoilImpulse: number;
  velocityDamp: number;
}

export interface BladeFeintConfig {
  spiritCost: number;
  windupSec: number;
  activeSec: number;
  recoverSec: number;
  backImpulse: number;
  tangentImpulse: number;
  guardBreakDmgMult: number;
  stunInflictSec: number;
  rpmRestore: number;
}

export interface BladeDodgeConfig {
  spiritCost: number;
  activeSec: number;
  cooldownSec: number;
  impulse: number;
  counterWindowSec: number;
  counterDmgMult: number;
}

export interface BladeSpecialConfig {
  spiritCost: number;
  windupSec: number;
  activeSec: number;
  recoverSec: number;
  auraDurationSec: number;
  movementPattern: MovementPatternType;
  patternDurationSec: number;
  patternSpeed: number;
  patternRadiusScale: number;
  velScale: number;
  forwardImpulse: number;
  tangentImpulse: number;
  centerPullWeight: number;
  liftVy: number;
  rpmGain: number;
  burstHeal: number;
  aoeRadius: number;
  aoeImpulse: number;
  aoeLiftVy: number;
  stealRadius: number;
  stealRpmRatio: number;
  stealRpmCap: number;
  hitStopSec: number;
}

export const DEFAULT_SPECIAL_PHASE_TIMINGS = {
  windupSec: 0.4,
  hitStopSec: 0.08,
  recoverSec: 0.28,
} as const;

export interface BladeSignatureArtConfig {
  windupSec: number;
  activeSec: number;
  recoverSec: number;
  hitStopSec: number;
  replaceVelocity: boolean;
  velScale: number;
  forwardSpeed: number;
  tangentSpeed: number;
  minVy: number;
  rpmGain: number;
  burstHeal: number;
  surgeSec: number;
  shieldSec: number;
  dashTimer: number;
  aoeRadius: number;
  aoeRadialImpulse: number;
  aoeVy: number;
  stealRpmRatio: number;
  stealRpmCap: number;
  stealBurstHeal: number;
}

export interface BladePassiveProfile {
  name: string;
  description: string;
  preferCloseDrainAi: boolean;
  spinEqualizationOptOut: boolean;
  baseContactStealRpm: number;
  wallDrainScale: number;
  shieldMitigation: number;
  shieldCounterReflect: boolean;
  targetLockStealRpm: number;
}

export interface BladeAwakeningProfile {
  cooldownRate: number;
  maxLinearSpeed: number;
  floorDragScale: number;
  rpmDecayMult: number;
  ringOutImmunity: boolean;
  wallZeroDrain: boolean;
  wallRestitution: number | null;
  sustainRpmPerSec: number;
  vortexPullAccel: number;
  spinStealAuraPerSec: number;
  auraStealClashRpm: number;
  auraStealClashBurstRatio: number;
  clashHitPopVy: number;
  clashHitStopSec: number;
  damageBoostMult: number;
  guardMitigation: number;
  stanceConditionalBalance: boolean;
}

export interface BladeVfxBurstProfile {
  shockWaveVy: number;
  sparkSpeed: number;
  sparkVyBase: number;
  sparkVySpread: number;
}

export type TacticalRoleTag = "OFFENSE" | "DEFENSE" | "STAMINA" | "BALANCE";

export type BladeEnergyPreset =
  | "jagged_cyan_lightning"
  | "twin_slash_embers"
  | "gold_shockwave_crown"
  | "violet_moon_mist"
  | "cyan_runes_shards"
  | "molten_forge_sparks";

export type BladeDodgeTrailPreset =
  | "electric_blink"
  | "claw_afterimage"
  | "gold_shield_flash"
  | "ghost_wolf_blur"
  | "stone_wall_brace";

export interface BladePresentationProfile {
  model: string;
  modelSheet?: string;
  energyVfx: string;
  energyPreset: BladeEnergyPreset;
  movement: string;
  dodgeTrail: string;
  dodgeTrailPreset: BladeDodgeTrailPreset;
  bannerImage?: string;
  tacticalTag: TacticalRoleTag;
}

/** Per-blade canonical config data: passive, new 3 actions + dodge + patterns, classic beast arts, awakening & VFX. */
export interface BladeCombatConfig {
  id: string;
  specialType: SpecialMoveType;
  presentation: BladePresentationProfile;
  passive: BladePassiveProfile;
  awakening: BladeAwakeningProfile;
  actions: {
    dash: BladeDashConfig;
    guard: BladeGuardConfig;
    feint: BladeFeintConfig;
    dodge: BladeDodgeConfig;
    special: BladeSpecialConfig;
  };
  signatureArt: BladeSignatureArtConfig;
  moveTuning: BladeMoveTuning;
  moves: BladeComboMove[];
  vfx: BladeVfxBurstProfile;
}
