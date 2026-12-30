import type { BladeConfig } from "@/schema/bladeConfig";

export type BladeClass = "Attack" | "Defense" | "Stamina" | "Balance";

export type GameMode =
  | "quick"
  | "career"
  | "tournament"
  | "local_pvp"
  | "online_pvp"
  | "practice";

export type StadiumId =
  | "rail_ring"
  | "pillar_gates"
  | "crate_cross"
  | "twin_orbit"
  | "cyber_caldera"
  | "hyper_vortex"
  | "titanium_bastion"
  | "magma_crucible"
  | "orbital_cage";

export type ArenaShapeType =
  | "classic_bowl"
  | "cyclone_ridge"
  | "fortress_pillars"
  | "raised_dais"
  | "steel_cage";

export type SpinDirection = "cw" | "ccw";

export type SpecialMoveType =
  | "inferno_overdrive"
  | "aegis_fortress"
  | "vortex_cyclone"
  | "chronos_equilibrium"
  | "thunder_uppercut"
  | "void_drain"
  | "molten_eruption";

export type ComboMoveKind =
  | "dash"
  | "guard"
  | "feint"
  | "special"
  | "zigzag_blitz"
  | "meteor_strike"
  | "signature_art"
  | "aerial_intercept"
  | "target_lock_finisher"
  | "counter_lock_intercept";

export interface BladeComboMove {
  kind: ComboMoveKind;
  name: string;
  comboKeys: string;
  shortEffect: string;
}

export interface BladeMoveTuning {
  zigzag: {
    lateralSpeed: number;
    forwardSpeed: number;
    crossSpeed: number;
    surgeSec: number;
    shieldSec: number;
    rpmBoost: number;
    dmgBoostMult: number;
  };
  meteor: {
    hopVy: number;
    diveVx: number;
    craterRadius: number;
    craterBurstDmg: number;
    craterRpmDmg: number;
    craterKnockback: number;
    pullInward: number;
    rpmSteal: number;
    selfRpmBoost: number;
  };
  aerial: {
    vaultVy: number;
    perfectVaultVy: number;
    lockSpeed: number;
    perfectLockSpeed: number;
    diveVy: number;
    launchRpmBoost: number;
    hitPushScale: number;
  };
}

export interface EnergyLayer {
  id: string;
  name: string;
  subtitle: string;
  bladeClass: BladeClass;
  shapeStyle: "serrated_drake" | "hex_bastion" | "aero_turbine" | "prism_star" | "fang_valkyrie" | "void_scythe";
  primaryColor: string;
  secondaryColor: string;
  emissiveColor: string;
  emblemTexture?: string;
  chipTexture?: string;
  cutsceneImage?: string;
  elementLabel?: string;
  massGrams: number;
  attackPower: number;
  defensePower: number;
  staminaRating: number;
  burstResistance: number;
  recoilFactor: number;
  specialName: string;
  specialDesc: string;
  specialType: SpecialMoveType;
  awakeningAbilityName: string;
  awakeningAbilityDesc: string;
  unlockCost: number;
  description: string;
}

export interface ForgeDisc {
  id: string;
  name: string;
  code: string;
  discStyle: "heavy_core" | "perimeter_ring" | "aerodynamic_fins" | "quad_hammers" | "eccentric_star";
  color: string;
  accentColor: string;
  massGrams: number;
  moiFactor: number; // Moment of inertia multiplier (outward weight distribution)
  attackDelta: number;
  defenseDelta: number;
  staminaDelta: number;
  burstBonus: number;
  unlockCost: number;
  description: string;
}

export interface PerformanceTip {
  id: string;
  name: string;
  code: string;
  tipStyle: "rubber_flat" | "wide_defense" | "bearing_sharp" | "balance_semi_flat" | "xtreme_star" | "metal_ball";
  color: string;
  massGrams: number;
  tipFriction: number;      // Grip against dish -> higher = faster flower/xtreme dash, faster stamina drain
  orbitalGrip: number;      // How aggressively it accelerates along concave slope
  staminaEfficiency: number;// Lower decay rate multiplier (< 1 means longer spin)
  knockResistance: number;  // Resistance to sliding out
  balanceStability: number; // Wobble damping
  unlockCost: number;
  description: string;
}

export interface BladeBuild {
  name: string;
  layerId: string;
  discId: string;
  tipId: string;
  spinDirection: SpinDirection;
  customColours?: {
    primary: string;
    secondary: string;
    emissive: string;
  };
  customStats?: {
    attack: number;
    defense: number;
    stamina: number;
    burstResistance: number;
  };
}

export interface UpgradeLevels {
  attackLevel: number;     // 0..5
  defenseLevel: number;    // 0..5
  staminaLevel: number;    // 0..5
  burstLockLevel: number;  // 0..5
  awakeningLevel: number;  // 0..5
}

export interface ComputedPhysicsStats {
  bladeClass: BladeClass;
  totalMassGrams: number;
  inertiaFactor: number;
  maxRpm: number;
  attackForce: number;
  defenseGuard: number;
  staminaScore: number;
  burstLockStrength: number; // Max burst damage threshold
  tipFriction: number;
  orbitalGrip: number;
  spinDecayMultiplier: number;
  restitution: number;
  recoilFactor: number;
  knockResistance: number;
  ultimateChargeRate: number;
  powerRank: number;
}

export interface LaunchParams {
  power: number;      // 35..100
  angleDeg: number;   // -55..55
  spinDir: SpinDirection;
  dropRadius: number; // 1.4..3.2
}

export type FinishType = "RING_OUT" | "BURST_FINISH" | "SPIN_FINISH" | "DRAW";

export interface MatchResultSummary {
  winner: "p1" | "p2" | "draw";
  finishType: FinishType;
  pointsAwarded?: number;
  durationSec: number;
  p1RpmRemaining: number;
  p2RpmRemaining: number;
  p1BurstRemaining: number;
  p2BurstRemaining: number;
  clashCount: number;
  maxImpactForce: number;
  specialsUsed: number;
}

export interface CareerOpponent {
  id: string;
  rank: number;
  bladerName: string;
  title: string;
  avatarColor: string;
  build: BladeBuild;
  upgrades: UpgradeLevels;
  stadiumId: StadiumId;
  aiDifficulty: number; // 0.45 .. 1.0
  rewardCoins: number;
  rewardXp: number;
  quote: string;
}

export interface StadiumConfig {
  id: StadiumId;
  mapId?: "rail_ring" | "pillar_gates" | "crate_cross" | "twin_orbit";
  name: string;
  subtitle: string;
  arenaShape: ArenaShapeType;
  dishRadius: number;
  bowlDepth: number;
  rimHeight: number;
  xtremeRailBoost: number;
  floorFrictionMod: number;
  ringOutOpenings: number; // angular gaps around rim where ring-out pockets sit
  floorHexColor: string;
  neonAccentColor: string;
  secondaryNeonColor: string;
  description: string;
}

export interface CareerSaveData {
  coins: number;
  xp: number;
  level: number;
  unlockedLayerIds: string[];
  unlockedDiscIds: string[];
  unlockedTipIds: string[];
  upgrades: UpgradeLevels;
  p1Build: BladeBuild;
  p2Build: BladeBuild;
  activeBladeConfig?: BladeConfig;
  defeatedCareerIds: string[];
  stats: {
    wins: number;
    losses: number;
    burstFinishes: number;
    ringOuts: number;
    spinFinishes: number;
    tournamentTitles: number;
  };
  audio: {
    sfxEnabled: boolean;
    bgmEnabled: boolean;
    volume: number;
  };
  controls?: ControlSettings;
}

export interface ControlBindings {
  dash: string;
  special: string;
  ult: string;
  flipSpin: string;
  pause: string;
}

export interface ControlSettings {
  classicControls: boolean;
  buttonSize: number;
  leftHanded: boolean;
  bindings: ControlBindings;
}
