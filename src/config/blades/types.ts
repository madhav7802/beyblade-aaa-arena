import { BladeComboMove, BladeMoveTuning, SpecialMoveType } from "@/types/game";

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
  dashCooldown: number | null;
  airDashCooldown: number | null;
  maxLinearSpeed: number;
  floorDragScale: number;
  rpmDecayMult: number;
  ringOutImmunity: boolean;
  wallZeroDrain: boolean;
  wallRestitution: number | null;
  shieldOrAwakenedWallResist: boolean;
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

export interface BladeUltimateImpulse {
  velScale: number;
  forwardImpulse: number;
  tangentImpulse: number;
  centerPullWeight: number;
  vySet?: number;
  vyMin?: number;
  rpmGain: number;
  burstHeal: number;
  shieldSec: number;
  surgeSec: number;
  repelRadius: number;
  repelImpulse: number;
  repelVy: number;
  pullRadius: number;
  pullImpulse: number;
  stealRadius: number;
  stealRpmRatio: number;
  stealRpmCap: number;
  hitRadius: number;
  hitStopSec: number;
}

export interface BladeSignatureArtConfig {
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

export interface BladeVfxBurstProfile {
  shockWaveVy: number;
  sparkSpeed: number;
  sparkVyBase: number;
  sparkVySpread: number;
}

/** Per-blade canonical gameplay, move tuning, passive, awakening, and VFX profile. */
export interface BladeCombatConfig {
  id: string;
  specialType: SpecialMoveType;
  passive: BladePassiveProfile;
  awakening: BladeAwakeningProfile;
  ultimate: BladeUltimateImpulse;
  signatureArt: BladeSignatureArtConfig;
  moveTuning: BladeMoveTuning;
  moves: BladeComboMove[];
  vfx: BladeVfxBurstProfile;
}
