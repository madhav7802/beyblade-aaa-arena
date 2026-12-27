import {
  BladeBuild,
  ComboMoveKind,
  ComputedPhysicsStats,
  FinishType,
  LaunchParams,
  MatchResultSummary,
  StadiumConfig,
  UpgradeLevels,
} from "@/types/game";
import {
  computeBuildPhysics,
  getBladeCombatConfig,
  getBladeMoveSet,
  getBladeMoveTuning,
  getLayerById,
} from "@/data/partsCatalog";
import { BATTLE_CONFIG } from "@/engine/battleConfig";
import { ClashState, resolveClash, updateTilt } from "@/engine/clash.mjs";

export interface ControlInput {
  moveX: number; // -1..1
  moveZ: number; // -1..1
  dash: boolean;
  jump?: boolean;
  special: boolean;
  dashAimX?: number;
  dashAimZ?: number;
  sharpControl?: boolean;
  comboMove?: ComboMoveKind | null;
}

export interface ComboTriggerEvent {
  owner: "p1" | "p2";
  kind: ComboMoveKind;
  moveName: string;
  shortEffect: string;
  colorHex: string;
}

export interface MeteorImpactEvent {
  x: number;
  y: number;
  z: number;
  owner: "p1" | "p2";
  colorHex: string;
}

export interface ClashEvent {
  x: number;
  y: number;
  z: number;
  force: number;
  isBurst: boolean;
  isSpecial: boolean;
  isDashClash: boolean;
  isHeavyHit: boolean;
  isStrongClash: boolean;
}

export interface TargetLockEvent {
  owner: "p1" | "p2";
  kind: "window_open" | "perfect_hit" | "early_hit" | "counter_hit" | "missed";
}

export interface BladeState {
  id: "p1" | "p2";
  build: BladeBuild;
  stats: ComputedPhysicsStats;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rpm: number;
  maxRpm: number;
  burstHp: number;
  maxBurstHp: number;
  r: number;
  m: number;
  tilt: number;
  tiltV: number;
  tiltDir: number;
  tiltX: number;
  tiltZ: number;
  spinAngle: number;
  energy: number;       // 0..100 for Spirit Awakening
  comboCount: number;
  comboWindowTimer: number;
  recentDamageTaken: number;
  damageWindowTimer: number;
  awakeningUnlocked: boolean;
  awakeningReason: "3x COMBO" | "FAST HP DROP" | null;
  dashCooldown: number;
  dashActiveTimer: number;
  railDashTimer: number;
  railDashDir: number;
  jumpCooldown: number;
  specialActiveTimer: number;
  specialCooldown: number;
  surgeBuffTimer: number;
  shieldBuffTimer: number;
  comboArtCooldown: number;
  meteorDiveActive: boolean;
  aerialTargetTimer: number;
  aerialLockDive: boolean;
  targetLockWindowTimer: number;
  targetLockPerfect: boolean;
  counterLockWindowTimer: number;
  counterLockActiveTimer: number;
  counterCooldownTimer: number;
  zigzagPhaseTimer: number;
  zigzagCrossTriggered: boolean;
  ringOut: boolean;
  bursted: boolean;
  aiAnglePhase: number;
  lastHitAge: number;
  trail: Array<{ x: number; y: number; z: number }>;
}

export interface ArenaSimulation {
  stadium: StadiumConfig;
  p1: BladeState;
  p2: BladeState;
  clashState: ClashState;
  elapsed: number;
  lastAwakeningTime: number;
  hitStopTimer: number;
  cinematicTimer: number;
  cinematicFocus: "p1" | "p2" | "center" | null;
  clashCount: number;
  maxImpactForce: number;
  specialsUsed: number;
  finished: boolean;
  result: MatchResultSummary | null;
}

export const BLADE_COLLISION_RADIUS = 0.78;
const GRAVITY = 22.0;

export interface ArenaPillar {
  x: number;
  z: number;
  radius: number;
  height: number;
}

export function getStadiumPillars(stadium: StadiumConfig): ArenaPillar[] {
  if (stadium.arenaShape !== "fortress_pillars") return [];
  const pr = stadium.dishRadius * 0.45;
  const pillars: ArenaPillar[] = [];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    pillars.push({
      x: Math.cos(a) * pr,
      z: Math.sin(a) * pr,
      radius: 0.65,
      height: 0.92,
    });
  }
  return pillars;
}

export function getDishHeight(x: number, z: number, stadium: StadiumConfig): number {
  const r = Math.hypot(x, z);
  const normR = Math.min(1.15, r / stadium.dishRadius);
  const exponent = stadium.arenaShape === "cyclone_ridge" ? 2.35 : 2.05;
  const baseBowl = stadium.bowlDepth * Math.pow(normR, exponent);
  const ridgeBoost = normR > 0.76 ? Math.pow((normR - 0.76) / 0.24, 2) * 0.34 : 0;

  // Dual-tier raised center combat dais on Magma Crucible
  let daisBoost = 0;
  if (stadium.arenaShape === "raised_dais") {
    if (normR < 0.24) {
      daisBoost = 0.42;
    } else if (normR < 0.34) {
      const t = (normR - 0.24) / 0.1;
      daisBoost = 0.42 * (1 - t);
    }
  }

  return baseBowl + ridgeBoost + daisBoost;
}

export function isAngleInPocket(x: number, z: number, stadium: StadiumConfig): boolean {
  if (stadium.ringOutOpenings <= 0) return false;
  const angle = Math.atan2(z, x); // -PI..PI
  const normalized = angle < 0 ? angle + Math.PI * 2 : angle;
  const sector = (Math.PI * 2) / stadium.ringOutOpenings;
  const offset = normalized % sector;
  // Pocket takes ~26 degrees per opening
  const halfPocketWidth = 0.23;
  return offset < halfPocketWidth || offset > sector - halfPocketWidth;
}

export function createInitialSimulation(
  stadium: StadiumConfig,
  p1Build: BladeBuild,
  p1Upgrades: UpgradeLevels,
  p1Launch: LaunchParams,
  p2Build: BladeBuild,
  p2Upgrades: UpgradeLevels,
  p2Launch: LaunchParams
): ArenaSimulation {
  const p1Stats = computeBuildPhysics(p1Build, p1Upgrades);
  const p2Stats = computeBuildPhysics(p2Build, p2Upgrades);

  const initBlade = (
    id: "p1" | "p2",
    build: BladeBuild,
    stats: ComputedPhysicsStats,
    launch: LaunchParams,
    sideSign: number
  ): BladeState => {
    const clampedPower = Math.max(35, Math.min(100, launch.power));
    const powerRatio = 0.48 + (clampedPower / 100) * 0.57;
    const radAngle = (launch.angleDeg * Math.PI) / 180;

    const dropR = Math.min(stadium.dishRadius * 0.58, Math.max(stadium.dishRadius * 0.34, launch.dropRadius));
    const startX = sideSign * dropR * Math.cos(radAngle * 0.45);
    const startZ = sideSign * dropR * Math.sin(radAngle * 0.45) + (id === "p1" ? 0.8 : -0.8);

    // Tangential orbital velocity determined by spin direction + symmetric inward bowl entry
    const tangentSign = launch.spinDir === "cw" ? 1 : -1;
    const len = Math.hypot(startX, startZ) || 1;
    const tx = (-startZ / len) * tangentSign;
    const tz = (startX / len) * tangentSign;
    const radialInward = 1.6 + (clampedPower / 100) * 1.9;
    const orbitalSpeed = (3.8 + stats.orbitalGrip * 2.2) * powerRatio;

    const initialRpm = Math.round(stats.maxRpm * (0.65 + (clampedPower / 100) * 0.35));
    const boostedBurstHp = Math.round(stats.burstLockStrength * 2.4);

    return {
      id,
      build: { ...build, spinDirection: launch.spinDir },
      stats,
      x: startX,
      y: getDishHeight(startX, startZ, stadium) + 0.55,
      z: startZ,
      vx: tx * orbitalSpeed - (startX / len) * radialInward,
      vy: -2.2,
      vz: tz * orbitalSpeed - (startZ / len) * radialInward,
      rpm: initialRpm,
      maxRpm: stats.maxRpm,
      burstHp: boostedBurstHp,
      maxBurstHp: boostedBurstHp,
      r: BLADE_COLLISION_RADIUS,
      m: stats.totalMassGrams,
      tilt: 0,
      tiltV: 0,
      tiltDir: 0,
      tiltX: 0,
      tiltZ: 0,
      spinAngle: 0,
      energy: 20,
      comboCount: 0,
      comboWindowTimer: 0,
      recentDamageTaken: 0,
      damageWindowTimer: 0,
      awakeningUnlocked: false,
      awakeningReason: null,
      dashCooldown: 0,
      dashActiveTimer: 0,
      railDashTimer: 0,
      railDashDir: 1,
      jumpCooldown: 0,
      specialActiveTimer: 0,
      specialCooldown: 0,
      surgeBuffTimer: 0,
      shieldBuffTimer: 0,
      comboArtCooldown: 0,
      meteorDiveActive: false,
      aerialTargetTimer: 0,
      aerialLockDive: false,
      targetLockWindowTimer: 0,
      targetLockPerfect: false,
      counterLockWindowTimer: 0,
      counterLockActiveTimer: 0,
      counterCooldownTimer: 0,
      zigzagPhaseTimer: 0,
      zigzagCrossTriggered: false,
      ringOut: false,
      bursted: false,
      aiAnglePhase: id === "p1" ? 0 : Math.PI,
      lastHitAge: 99,
      trail: [],
    };
  };

  return {
    stadium,
    p1: initBlade("p1", p1Build, p1Stats, p1Launch, -1),
    p2: initBlade("p2", p2Build, p2Stats, p2Launch, 1),
    clashState: {},
    elapsed: 0,
    lastAwakeningTime: -999,
    hitStopTimer: 0,
    cinematicTimer: 0,
    cinematicFocus: null,
    clashCount: 0,
    maxImpactForce: 0,
    specialsUsed: 0,
    finished: false,
    result: null,
  };
}

export function computeAiInput(
  ai: BladeState,
  target: BladeState,
  difficulty: number,
  practicePassive: boolean,
  stadium?: StadiumConfig
): ControlInput {
  if (practicePassive) {
    return { moveX: 0, moveZ: 0, dash: false, special: false };
  }

  const diff = Math.max(0.35, Math.min(1.0, difficulty));
  const dx = target.x - ai.x;
  const dz = target.z - ai.z;
  const dist = Math.hypot(dx, dz) || 1;
  const aiR = Math.hypot(ai.x, ai.z) || 0.001;
  const targetR = Math.hypot(target.x, target.z) || 0.001;

  // Predictive intercept lead (aims where player will be so dashes land squarely)
  const leadTime = (0.10 + diff * 0.22) * Math.min(1.2, dist / 3.8);
  const leadX = target.x + target.vx * leadTime;
  const leadZ = target.z + target.vz * leadTime;
  const ldx = leadX - ai.x;
  const ldz = leadZ - ai.z;
  const leadDist = Math.hypot(ldx, ldz) || 1;
  const aimX = ldx / leadDist;
  const aimZ = ldz / leadDist;

  // Nearest Ring-Out pocket awareness for hazard avoidance & pocket-dunking
  let nearPocket = false;
  let pocketX = target.x;
  let pocketZ = target.z;
  if (stadium && stadium.ringOutOpenings > 0) {
    nearPocket = aiR > stadium.dishRadius * 0.68 && isAngleInPocket(ai.x, ai.z, stadium);
    let bestPocketDist = Infinity;
    for (let i = 0; i < stadium.ringOutOpenings; i++) {
      const pAngle = (i / stadium.ringOutOpenings) * Math.PI * 2;
      const px = Math.cos(pAngle) * stadium.dishRadius;
      const pz = Math.sin(pAngle) * stadium.dishRadius;
      const d = Math.hypot(px - target.x, pz - target.z);
      if (d < bestPocketDist) {
        bestPocketDist = d;
        pocketX = px;
        pocketZ = pz;
      }
    }
  }

  let moveX = 0;
  let moveZ = 0;
  let dash = false;
  let jump = false;
  let dashAimX = aimX;
  let dashAimZ = aimZ;
  let special = false;

  // Priority 1: Emergency Jump-Dash Recovery if pushed near a Ring-Out Pocket!
  if (nearPocket) {
    moveX = -ai.x / aiR;
    moveZ = -ai.z / aiR;
    if (ai.dashCooldown <= 0 && ai.rpm > 450 && diff >= 0.55) {
      dash = true;
      if (ai.jumpCooldown <= 0 && diff >= 0.75) jump = true;
      dashAimX = moveX;
      dashAimZ = moveZ;
    }
    return { moveX, moveZ, dash, jump, special, dashAimX, dashAimZ };
  }

  // Closing speed detection (is player charging right at AI?)
  const playerClosingSpeed = (target.vx * -dx + target.vz * -dz) / dist;
  const cls = ai.stats.bladeClass;

  if (cls === "Attack") {
    const toPocketX = pocketX - target.x;
    const toPocketZ = pocketZ - target.z;
    const tpLen = Math.hypot(toPocketX, toPocketZ) || 1;
    moveX = aimX - (toPocketX / tpLen) * 0.28 * diff;
    moveZ = aimZ - (toPocketZ / tpLen) * 0.28 * diff;

    if (ai.dashCooldown <= 0 && dist > 1.4 && dist < 6.4 && ai.rpm > 650) {
      dash = true;
      dashAimX = aimX;
      dashAimZ = aimZ;
      // Tactical aerial Jump-Dash vault ambush when charging from mid-range
      if (ai.jumpCooldown <= 0 && diff >= 0.72 && dist > 2.6 && Math.random() < 0.45) {
        jump = true;
      }
    }
  } else if (cls === "Defense") {
    const distFromCenter = aiR;
    if (dist < 3.0 && (playerClosingSpeed > 2.2 || targetR > 1.8)) {
      moveX = aimX;
      moveZ = aimZ;
      if (ai.dashCooldown <= 0 && ai.rpm > 550 && diff >= 0.55) {
        dash = true;
        dashAimX = aimX;
        dashAimZ = aimZ;
      }
    } else if (distFromCenter > 1.4) {
      moveX = (-ai.x / aiR) * 0.85 + aimX * 0.22;
      moveZ = (-ai.z / aiR) * 0.85 + aimZ * 0.22;
    } else {
      moveX = aimX * 0.45 + (-ai.z / aiR) * 0.35;
      moveZ = aimZ * 0.45 + (ai.x / aiR) * 0.35;
    }
  } else if (cls === "Stamina") {
    const tangentX = -ai.z / aiR;
    const tangentZ = ai.x / aiR;
    if (playerClosingSpeed > 4.2 && dist < 2.8 && ai.dashCooldown <= 0 && diff >= 0.65) {
      moveX = -dx / dist + tangentX * 1.1;
      moveZ = -dz / dist + tangentZ * 1.1;
      dash = true;
      if (ai.jumpCooldown <= 0) jump = true; // Evasive Jump-Dash over incoming attacker!
      const dL = Math.hypot(moveX, moveZ) || 1;
      dashAimX = moveX / dL;
      dashAimZ = moveZ / dL;
    } else if (ai.rpm < target.rpm * 0.85 || getBladeCombatConfig(ai.build.layerId).passive.preferCloseDrainAi) {
      moveX = aimX * 0.72 + tangentX * 0.45;
      moveZ = aimZ * 0.72 + tangentZ * 0.45;
      if (ai.dashCooldown <= 0 && dist < 4.2 && diff >= 0.75) {
        dash = true;
        dashAimX = aimX;
        dashAimZ = aimZ;
      }
    } else if (aiR > 3.2) {
      // Stamina needle holds the calm center dish instead of scraping centrifugal energy into the outer rim
      moveX = (-ai.x / aiR) * 0.75 + aimX * 0.42;
      moveZ = (-ai.z / aiR) * 0.75 + aimZ * 0.42;
    } else {
      const evadeWeight = dist < 1.25 ? -0.20 : 0.48;
      moveX = tangentX * 0.55 + (dx / dist) * evadeWeight;
      moveZ = tangentZ * 0.55 + (dz / dist) * evadeWeight;
    }
  } else {
    const advantage = ai.rpm >= target.rpm * 0.86 || target.burstHp < ai.burstHp;
    if (advantage) {
      moveX = aimX * 0.92;
      moveZ = aimZ * 0.92;
      if (ai.dashCooldown <= 0 && dist > 1.4 && dist < 5.6 && ai.rpm > 600) {
        dash = true;
        dashAimX = aimX;
        dashAimZ = aimZ;
        if (ai.jumpCooldown <= 0 && diff >= 0.8 && dist > 2.8 && Math.random() < 0.35) {
          jump = true;
        }
      }
    } else {
      moveX = (-ai.x / aiR) * 0.68 + aimX * 0.35;
      moveZ = (-ai.z / aiR) * 0.68 + aimZ * 0.35;
      if (ai.dashCooldown <= 0 && dist < 2.8 && diff >= 0.7) {
        dash = true;
        dashAimX = aimX;
        dashAimZ = aimZ;
      }
    }
  }

  // Trigger Spirit Awakening smartly when unlocked & ready (100%)
  if (ai.awakeningUnlocked && ai.energy >= 100 && ai.specialCooldown <= 0) {
    const offensiveRange = dist < 5.6;
    const defensiveNeed = ai.burstHp < ai.maxBurstHp * 0.55 || ai.rpm < target.rpm * 0.88;
    if (cls === "Defense" || cls === "Stamina" ? offensiveRange || defensiveNeed : offensiveRange) {
      special = true;
    }
  }

  // Competitive AI uses its own blade's combo moves & timed counters (Pro / Nightmare tiers)
  let comboMove: ComboMoveKind | null = null;
  if (diff >= 0.65 && ai.rpm > 380 && ai.comboArtCooldown <= 0) {
    if (ai.counterLockWindowTimer > 0 && ai.counterLockWindowTimer < 0.62 && Math.random() < diff * 0.72) {
      comboMove = "counter_lock_intercept";
    } else if (!special && dist < 4.8 && dist > 1.4 && ai.dashCooldown <= 0.15) {
      if (cls === "Attack" && dist > 2.6 && Math.random() < 0.08 * diff) {
        comboMove = Math.random() < 0.55 ? "zigzag_blitz" : "signature_art";
      } else if (cls === "Defense" && dist < 3.0 && playerClosingSpeed > 2.0 && Math.random() < 0.10 * diff) {
        comboMove = "signature_art";
      } else if ((cls === "Stamina" || cls === "Balance") && dist < 3.6 && Math.random() < 0.06 * diff) {
        comboMove = Math.random() < 0.5 ? "signature_art" : "meteor_strike";
      }
    }
  }

  const mLen = Math.hypot(moveX, moveZ) || 1;
  return {
    moveX: (moveX / mLen) * (0.72 + diff * 0.38),
    moveZ: (moveZ / mLen) * (0.72 + diff * 0.38),
    dash,
    jump,
    special,
    dashAimX,
    dashAimZ,
    comboMove,
  };
}

const specialDrainDealtMap = new WeakMap<BladeState, number>();

function applyCappedSpecialRpmDrain(attacker: BladeState, victim: BladeState, requestedDrain: number): number {
  const maxDrain = victim.maxRpm * BATTLE_CONFIG.gameplay.maxSpecialRpmDrainFraction;
  const dealtSoFar = specialDrainDealtMap.get(attacker) ?? 0;
  const remaining = Math.max(0, maxDrain - dealtSoFar);
  const actual = Math.min(victim.rpm, requestedDrain, remaining);
  if (actual > 0) {
    victim.rpm = Math.max(0, victim.rpm - actual);
    attacker.rpm = Math.min(attacker.maxRpm, attacker.rpm + actual * 0.85);
    specialDrainDealtMap.set(attacker, dealtSoFar + actual);
  }
  return actual;
}

export function triggerBladeSpecial(sim: ArenaSimulation, blade: BladeState, foe: BladeState): boolean {
  if (
    !blade.awakeningUnlocked ||
    blade.energy < 100 ||
    blade.specialCooldown > 0 ||
    sim.elapsed - sim.lastAwakeningTime < 5.0 ||
    blade.ringOut ||
    blade.bursted
  ) {
    return false;
  }
  const layer = getLayerById(blade.build.layerId);
  specialDrainDealtMap.set(blade, 0);
  sim.lastAwakeningTime = sim.elapsed;
  blade.energy = 0;
  blade.awakeningUnlocked = false;
  blade.awakeningReason = null;
  blade.comboCount = 0;
  blade.comboWindowTimer = 0;
  blade.recentDamageTaken = 0;
  blade.damageWindowTimer = 0;
  blade.specialActiveTimer = 5.5;
  blade.specialCooldown = 10.0;
  sim.cinematicTimer = 0.85;
  sim.cinematicFocus = blade.id;
  sim.specialsUsed += 1;

  const dx = foe.x - blade.x;
  const dz = foe.z - blade.z;
  const dist = Math.hypot(dx, dz) || 1;
  const nx = dx / dist;
  const nz = dz / dist;
  const tx = -nz;
  const tz = nx;

  const ult = getBladeCombatConfig(layer.id).ultimate;
  if (ult.velScale !== 1) {
    blade.vx *= ult.velScale;
    blade.vz *= ult.velScale;
  }
  if (ult.vySet !== undefined) {
    blade.vy = ult.vySet;
  } else if (ult.vyMin !== undefined) {
    blade.vy = Math.max(blade.vy, ult.vyMin);
  }
  blade.vx +=
    nx * ult.forwardImpulse +
    tx * ult.tangentImpulse -
    blade.x * ult.centerPullWeight;
  blade.vz +=
    nz * ult.forwardImpulse +
    tz * ult.tangentImpulse -
    blade.z * ult.centerPullWeight;
  if (ult.rpmGain > 0) blade.rpm = Math.min(blade.maxRpm, blade.rpm + ult.rpmGain);
  if (ult.burstHeal > 0) blade.burstHp = Math.min(blade.maxBurstHp, blade.burstHp + ult.burstHeal);
  if (ult.shieldSec > 0) blade.shieldBuffTimer = Math.max(blade.shieldBuffTimer, ult.shieldSec);
  if (ult.surgeSec > 0) blade.surgeBuffTimer = Math.max(blade.surgeBuffTimer, ult.surgeSec);
  if (ult.repelRadius > 0 && dist < ult.repelRadius) {
    foe.vx += nx * ult.repelImpulse;
    foe.vz += nz * ult.repelImpulse;
    if (ult.repelVy > 0) foe.vy = Math.max(foe.vy, ult.repelVy);
  }
  if (ult.pullRadius > 0 && dist < ult.pullRadius) {
    foe.vx -= nx * ult.pullImpulse;
    foe.vz -= nz * ult.pullImpulse;
  }
  if (ult.stealRadius > 0 && dist < ult.stealRadius) {
    applyCappedSpecialRpmDrain(blade, foe, Math.min(foe.maxRpm * ult.stealRpmRatio, ult.stealRpmCap));
  }
  if (ult.hitStopSec > 0 && dist < ult.hitRadius) {
    sim.hitStopTimer = Math.max(sim.hitStopTimer, ult.hitStopSec);
  }
  return true;
}

export function stepSimulation(
  sim: ArenaSimulation,
  dt: number,
  p1Input: ControlInput,
  p2Input: ControlInput,
  options?: { unlimitedPractice?: boolean; pauseRpmDrain?: boolean }
): {
  clashes: ClashEvent[];
  specialTriggered: "p1" | "p2" | null;
  specialsTriggered: ("p1" | "p2")[];
  awakeningUnlocked: "p1" | "p2" | null;
  dashTriggered: "p1" | "p2" | null;
  jumpTriggered: "p1" | "p2" | null;
  comboTriggered: ComboTriggerEvent | null;
  meteorImpacts: MeteorImpactEvent[];
  targetLockEvent: TargetLockEvent | null;
} {
  const clashes: ClashEvent[] = [];
  const meteorImpacts: MeteorImpactEvent[] = [];
  let specialTriggered: "p1" | "p2" | null = null;
  const specialsTriggered: ("p1" | "p2")[] = [];
  let awakeningUnlocked: "p1" | "p2" | null = null;
  let dashTriggered: "p1" | "p2" | null = null;
  let jumpTriggered: "p1" | "p2" | null = null;
  let comboTriggered: ComboTriggerEvent | null = null;
  let targetLockEvent: TargetLockEvent | null = null;

  if (sim.finished) {
    return {
      clashes,
      specialTriggered,
      specialsTriggered,
      awakeningUnlocked,
      dashTriggered,
      jumpTriggered,
      comboTriggered,
      meteorImpacts,
      targetLockEvent,
    };
  }

  if (sim.cinematicTimer > 0) {
    sim.cinematicTimer = Math.max(0, sim.cinematicTimer - dt);
    if (sim.cinematicTimer === 0) sim.cinematicFocus = null;
  }

  // Hit-stop impact freeze feel
  if (sim.hitStopTimer > 0) {
    sim.hitStopTimer = Math.max(0, sim.hitStopTimer - dt);
    return {
      clashes,
      specialTriggered,
      specialsTriggered,
      awakeningUnlocked,
      dashTriggered,
      jumpTriggered,
      comboTriggered,
      meteorImpacts,
      targetLockEvent,
    };
  }

  sim.elapsed += dt;
  const pillars = getStadiumPillars(sim.stadium);

  // Handle special triggers (never drop dual simultaneous activations)
  if (p1Input.special && triggerBladeSpecial(sim, sim.p1, sim.p2)) {
    specialsTriggered.push("p1");
    specialTriggered = "p1";
  }
  if (p2Input.special && triggerBladeSpecial(sim, sim.p2, sim.p1)) {
    specialsTriggered.push("p2");
    specialTriggered = specialTriggered ?? "p2";
  }

  const preStepRpm1 = sim.p1.rpm;
  const preStepRpm2 = sim.p2.rpm;

  const addCappedPreAwakenEnergy = (b: BladeState, delta: number) => {
    const cap = b.awakeningUnlocked ? 100 : 92;
    b.energy = Math.min(cap, b.energy + delta);
  };

  const evaluateAwakeningCondition = (b: BladeState) => {
    if (b.awakeningUnlocked || b.specialActiveTimer > 0 || b.ringOut || b.bursted) return;
    if (b.comboCount >= 3 && b.comboWindowTimer > 0) {
      b.awakeningUnlocked = true;
      b.awakeningReason = "3x COMBO";
      b.energy = 100;
      awakeningUnlocked = b.id;
    } else if (
      (b.recentDamageTaken >= b.maxBurstHp * 0.16 && b.damageWindowTimer > 0) ||
      b.burstHp <= b.maxBurstHp * 0.52
    ) {
      b.awakeningUnlocked = true;
      b.awakeningReason = "FAST HP DROP";
      b.energy = 100;
      awakeningUnlocked = b.id;
    }
  };

  const updateBladeMotion = (b: BladeState, foe: BladeState, input: ControlInput) => {
    if (b.ringOut || b.bursted) {
      b.vy -= GRAVITY * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      b.rpm = Math.max(0, b.rpm - 950 * dt);
      return;
    }

    const activeLayer = getLayerById(b.build.layerId);
    const activeCfg = getBladeCombatConfig(activeLayer.id);
    const isAwakened = b.specialActiveTimer > 0;
    const cdRate = isAwakened ? activeCfg.awakening.cooldownRate : 1.0;

    b.dashCooldown = Math.max(0, b.dashCooldown - dt * cdRate);
    b.dashActiveTimer = Math.max(0, b.dashActiveTimer - dt);
    b.jumpCooldown = Math.max(0, b.jumpCooldown - dt * cdRate);
    b.specialActiveTimer = Math.max(0, b.specialActiveTimer - dt);
    b.specialCooldown = Math.max(0, b.specialCooldown - dt);
    b.surgeBuffTimer = Math.max(0, b.surgeBuffTimer - dt);
    b.shieldBuffTimer = Math.max(0, b.shieldBuffTimer - dt);
    b.comboArtCooldown = Math.max(0, b.comboArtCooldown - dt * cdRate);
    b.counterLockActiveTimer = Math.max(0, b.counterLockActiveTimer - dt);
    b.counterCooldownTimer = Math.max(0, b.counterCooldownTimer - dt);
    b.lastHitAge += dt;

    // Timed Lock-On Window countdown (0.90s lock -> [0.22s..0.62s] elapsed / [0.28..0.68] remaining = Sweet Spot)
    if (b.targetLockWindowTimer > 0) {
      b.targetLockWindowTimer = Math.max(0, b.targetLockWindowTimer - dt);
      if (b.targetLockWindowTimer === 0 && b.aerialTargetTimer <= 0 && !targetLockEvent) {
        targetLockEvent = { owner: b.id, kind: "missed" };
      }
    }

    // Counter window decays strictly after triggering on heavy incoming hits (3.0s cooldown)
    if (b.counterLockWindowTimer > 0) {
      b.counterLockWindowTimer = Math.max(0, b.counterLockWindowTimer - dt);
    }

    // Physical beat-2 cross-whip for Zig-Zag Dash Clash (tuned per blade's beast nature)
    if (b.zigzagPhaseTimer > 0) {
      b.zigzagPhaseTimer = Math.max(0, b.zigzagPhaseTimer - dt);
      if (b.zigzagPhaseTimer <= 0.11 && !b.zigzagCrossTriggered) {
        b.zigzagCrossTriggered = true;
        const zCfg = getBladeMoveTuning(b.build.layerId).zigzag;
        const fx = foe.x - b.x;
        const fz = foe.z - b.z;
        const fLen = Math.hypot(fx, fz) || 1;
        b.vx = (fx / fLen) * zCfg.crossSpeed;
        b.vz = (fz / fLen) * zCfg.crossSpeed;
        b.dashActiveTimer = 0.68;
      }
    }

    // Aerial Target-Lock & Timed Finisher active homing guidance (locks reliably onto opponent center!)
    if (b.aerialTargetTimer > 0 && !foe.ringOut && !foe.bursted) {
      b.aerialTargetTimer = Math.max(0, b.aerialTargetTimer - dt);
      const isPerfectGuide = b.targetLockPerfect;
      const leadTime = isPerfectGuide ? 0.04 : b.aerialTargetTimer > 0.44 ? 0.20 : 0.06;
      const tx = foe.x + foe.vx * leadTime;
      const tz = foe.z + foe.vz * leadTime;
      const hdx = tx - b.x;
      const hdz = tz - b.z;
      const hDist = Math.hypot(hdx, hdz) || 1;
      const hNx = hdx / hDist;
      const hNz = hdz / hDist;
      const chaseSpeed = isPerfectGuide
        ? 21.5
        : b.aerialTargetTimer > 0.44
        ? 13.0
        : 16.4;
      const steerGain = isPerfectGuide ? 18.5 : 11.5;
      b.vx += (hNx * chaseSpeed - b.vx) * Math.min(1, steerGain * dt);
      b.vz += (hNz * chaseSpeed - b.vz) * Math.min(1, steerGain * dt);

      if (
        !b.aerialLockDive &&
        (b.aerialTargetTimer <= (isPerfectGuide ? 0.36 : 0.46) || (hDist < 1.55 && b.vy < 4.5))
      ) {
        b.aerialLockDive = true;
        b.vy = Math.min(b.vy, isPerfectGuide ? -19.5 : -17.2);
      } else if (b.aerialLockDive) {
        const yDiff = foe.y - b.y;
        const targetVy = Math.max(-22, Math.min(-6, yDiff * 8.0));
        b.vy += (targetVy - b.vy) * Math.min(1, 14 * dt);
      }
      if (b.aerialTargetTimer === 0) {
        b.aerialLockDive = false;
        b.targetLockPerfect = false;
      }
    }

    if (b.comboWindowTimer > 0) {
      b.comboWindowTimer = Math.max(0, b.comboWindowTimer - dt);
      if (b.comboWindowTimer === 0) b.comboCount = 0;
    }
    if (b.damageWindowTimer > 0) {
      b.damageWindowTimer = Math.max(0, b.damageWindowTimer - dt);
      if (b.damageWindowTimer === 0) b.recentDamageTaken = 0;
    }

    // Active blade-specific Awakening Passive Auras (config-driven)
    if (isAwakened && !foe.ringOut && !foe.bursted) {
      if (activeCfg.awakening.sustainRpmPerSec > 0) {
        b.rpm = Math.min(b.maxRpm, b.rpm + activeCfg.awakening.sustainRpmPerSec * dt);
      }
      const fdx = foe.x - b.x;
      const fdz = foe.z - b.z;
      const fDist = Math.hypot(fdx, fdz) || 1;
      if (activeCfg.awakening.vortexPullAccel > 0 && fDist < 4.5) {
        foe.vx -= (fdx / fDist) * activeCfg.awakening.vortexPullAccel * dt;
        foe.vz -= (fdz / fDist) * activeCfg.awakening.vortexPullAccel * dt;
      }
      if (activeCfg.awakening.spinStealAuraPerSec > 0 && fDist < 3.4 && !options?.pauseRpmDrain) {
        applyCappedSpecialRpmDrain(b, foe, activeCfg.awakening.spinStealAuraPerSec * dt);
      }
    }

    const r = Math.hypot(b.x, b.z);
    const groundY = getDishHeight(b.x, b.z, sim.stadium);
    const onFloor = b.y <= groundY + 0.14;
    const { movement } = BATTLE_CONFIG;

    // 1. Concave dish slope gravity acceleration toward center
    const normR = Math.min(1.15, r / sim.stadium.dishRadius);
    const slopeStrength =
      (sim.stadium.bowlDepth *
        movement.bowlGravityScale *
        Math.pow(Math.max(movement.centerPullMinSlope, normR), 1.05)) /
      sim.stadium.dishRadius;
    if (r > 0.001 && onFloor) {
      const slopeAccel = GRAVITY * slopeStrength;
      b.vx += (-b.x / r) * slopeAccel * dt;
      b.vz += (-b.z / r) * slopeAccel * dt;

      // 2. Gyroscopic orbital tangential curl from tip grip + spin direction
      const spinSign = b.build.spinDirection === "cw" ? 1 : -1;
      const rpmRatio = b.rpm / Math.max(1000, b.maxRpm);
      const orbitalMag =
        (movement.orbitalCurlBase + b.stats.orbitalGrip * movement.orbitalCurlGripScale) *
        rpmRatio *
        Math.max(0.22, normR);
      b.vx += (-b.z / r) * spinSign * orbitalMag * dt;
      b.vz += (b.x / r) * spinSign * orbitalMag * dt;

      // 2B. Natural stadium chase pull so circling tops gravitate toward each other into clashes
      if (!foe.ringOut && !foe.bursted && b.rpm > 180) {
        const cdx = foe.x - b.x;
        const cdz = foe.z - b.z;
        const cDist = Math.hypot(cdx, cdz);
        if (cDist > 0.45 && cDist < movement.chaseRangeMax) {
          const chaseGain =
            movement.chaseAttractionBase *
            rpmRatio *
            (0.55 + 0.45 * (cDist / movement.chaseRangeMax));
          b.vx += (cdx / cDist) * chaseGain * dt;
          b.vz += (cdz / cDist) * chaseGain * dt;
        }
      }

      // 3. Xtreme Rail outer rim banking catapult & curved bowl traction preservation
      if (normR > movement.xtremeRailMinNormR && normR < movement.xtremeRailMaxNormR) {
        const railFactor = sim.stadium.xtremeRailBoost * b.stats.tipFriction * 3.65 * rpmRatio;
        const speedTan = (-b.z / r) * b.vx + (b.x / r) * b.vz;
        const bankPreserve = Math.sign(speedTan || spinSign) * Math.min(3.5, Math.abs(speedTan) * 0.22);
        b.vx += (-b.z / r) * (spinSign * railFactor + bankPreserve) * dt;
        b.vz += (b.x / r) * (spinSign * railFactor + bankPreserve) * dt;
      }

      // 3B. Dynamic low-RPM spin drift & wobble destabilization below threshold
      if (rpmRatio < movement.spinDriftLowRpmRatio) {
        const instability =
          (movement.spinDriftLowRpmRatio - rpmRatio) / movement.spinDriftLowRpmRatio;
        const wAng = sim.elapsed * 10.5 + b.aiAnglePhase;
        const wPush = instability * instability * movement.spinDriftImpulse;
        b.vx += Math.cos(wAng) * wPush * dt;
        b.vz += Math.sin(wAng) * wPush * dt;
      }
    }

    // 4. Player / AI steering force (sharp counter-cut & drift carve for keyboard controls)
    const inMag = Math.hypot(input.moveX, input.moveZ);
    const rpmFactor = b.rpm / Math.max(1000, b.maxRpm);
    if (input.sharpControl && inMag > 0.04) {
      const dirX = input.moveX / inMag;
      const dirZ = input.moveZ / inMag;
      const effort = Math.min(1, inMag);

      // Project velocity onto desired direction vs orthogonal drift
      const proj = b.vx * dirX + b.vz * dirZ;
      const perpX = b.vx - proj * dirX;
      const perpZ = b.vz - proj * dirZ;
      const perpDamp = Math.exp(-(onFloor ? 6.2 : 3.2) * dt * effort);

      // High-bite counter-thrust when reversing momentum; crisp acceleration into cut
      const reverseBoost = proj < 0 ? 1.85 : 1.0;
      const sharpSteer =
        (16.2 + b.stats.orbitalGrip * 3.8) *
        (0.48 + 0.52 * rpmFactor) *
        (onFloor ? 1.0 : 0.72) *
        effort *
        reverseBoost;

      const nextProj = proj + sharpSteer * dt;
      b.vx = dirX * nextProj + perpX * perpDamp;
      b.vz = dirZ * nextProj + perpZ * perpDamp;
    } else {
      const steerScale = (6.8 + b.stats.orbitalGrip * 2.2) * (0.4 + 0.6 * rpmFactor);
      b.vx += input.moveX * steerScale * dt;
      b.vz += input.moveZ * steerScale * dt;
    }

    // 5. Key-Combo Special Move Execution + Jump / Dash mechanics
    const rFoeX = foe.x - b.x;
    const rFoeZ = foe.z - b.z;
    const rFoeDist = Math.hypot(rFoeX, rFoeZ) || 1;
    const foeNx = rFoeX / rFoeDist;
    const foeNz = rFoeZ / rFoeDist;
    const foeTx = -foeNz;
    const foeTz = foeNx;

    let comboHandled = false;
    if (input.comboMove && b.rpm > 260) {
      const moves = getBladeMoveSet(b.build.layerId);
      const tuning = getBladeMoveTuning(b.build.layerId);
      const chosenMove = moves.find((m) => m.kind === input.comboMove) ?? moves[0];

      if (input.comboMove === "zigzag_blitz" && b.comboArtCooldown <= 0) {
        const zCfg = tuning.zigzag;
        const jukeSign = (b.vx * foeTx + b.vz * foeTz) >= 0 ? -1 : 1;
        b.vx = foeTx * jukeSign * zCfg.lateralSpeed + foeNx * zCfg.forwardSpeed;
        b.vz = foeTz * jukeSign * zCfg.lateralSpeed + foeNz * zCfg.forwardSpeed;
        b.zigzagPhaseTimer = 0.22;
        b.zigzagCrossTriggered = false;
        b.surgeBuffTimer = zCfg.surgeSec;
        if (zCfg.shieldSec > 0) b.shieldBuffTimer = Math.max(b.shieldBuffTimer, zCfg.shieldSec);
        if (zCfg.rpmBoost > 0) b.rpm = Math.min(b.maxRpm, b.rpm + zCfg.rpmBoost);
        b.dashActiveTimer = 0.72;
        b.dashCooldown = 1.05;
        b.comboArtCooldown = 3.2;
        b.rpm = Math.max(180, b.rpm - 18);
        addCappedPreAwakenEnergy(b, 10 * b.stats.ultimateChargeRate);
        dashTriggered = b.id;
        comboHandled = true;
        comboTriggered = {
          owner: b.id,
          kind: "zigzag_blitz",
          moveName: chosenMove.name,
          shortEffect: chosenMove.shortEffect,
          colorHex: activeLayer.emissiveColor,
        };
      } else if (
        input.comboMove === "meteor_strike" &&
        (b.y <= groundY + 0.35 ? b.jumpCooldown <= 0.55 : true) &&
        b.dashCooldown <= 0.6
      ) {
        const mCfg = tuning.meteor;
        if (b.y <= groundY + 0.35) {
          b.vy = mCfg.hopVy + b.stats.orbitalGrip * 0.5;
        } else {
          b.vy = Math.min(-10.5, b.vy - 9.5);
        }
        b.vx = foeNx * mCfg.diveVx;
        b.vz = foeNz * mCfg.diveVx;
        if (mCfg.selfRpmBoost > 0) b.rpm = Math.min(b.maxRpm, b.rpm + mCfg.selfRpmBoost);
        b.meteorDiveActive = true;
        b.jumpCooldown = 1.4;
        b.dashCooldown = 1.35;
        b.dashActiveTimer = 0.85;
        b.rpm = Math.max(180, b.rpm - 22);
        addCappedPreAwakenEnergy(b, 12 * b.stats.ultimateChargeRate);
        jumpTriggered = b.id;
        dashTriggered = b.id;
        comboHandled = true;
        comboTriggered = {
          owner: b.id,
          kind: "meteor_strike",
          moveName: chosenMove.name,
          shortEffect: chosenMove.shortEffect,
          colorHex: activeLayer.emissiveColor,
        };
      } else if (input.comboMove === "signature_art" && b.comboArtCooldown <= 0) {
        const art = activeCfg.signatureArt;
        if (art.replaceVelocity) {
          b.vx = foeNx * art.forwardSpeed + foeTx * art.tangentSpeed;
          b.vz = foeNz * art.forwardSpeed + foeTz * art.tangentSpeed;
        } else {
          if (art.velScale !== 1) {
            b.vx *= art.velScale;
            b.vz *= art.velScale;
          }
          b.vx += foeNx * art.forwardSpeed + foeTx * art.tangentSpeed;
          b.vz += foeNz * art.forwardSpeed + foeTz * art.tangentSpeed;
        }
        if (art.minVy > 0) b.vy = Math.max(b.vy, art.minVy);
        if (art.rpmGain > 0) b.rpm = Math.min(b.maxRpm, b.rpm + art.rpmGain);
        if (art.burstHeal > 0) b.burstHp = Math.min(b.maxBurstHp, b.burstHp + art.burstHeal);
        if (art.surgeSec > 0) b.surgeBuffTimer = Math.max(b.surgeBuffTimer, art.surgeSec);
        if (art.shieldSec > 0) b.shieldBuffTimer = art.shieldSec;
        b.dashActiveTimer = art.dashTimer;
        if (art.aoeRadius > 0 && rFoeDist < art.aoeRadius && !foe.ringOut && !foe.bursted) {
          if (art.aoeRadialImpulse !== 0) {
            foe.vx += foeNx * art.aoeRadialImpulse;
            foe.vz += foeNz * art.aoeRadialImpulse;
          }
          if (art.aoeVy > 0) foe.vy = Math.max(foe.vy, art.aoeVy);
          if (art.stealRpmCap > 0) {
            const drainRpm = Math.min(foe.rpm * art.stealRpmRatio, art.stealRpmCap);
            foe.rpm = Math.max(0, foe.rpm - drainRpm);
            b.rpm = Math.min(b.maxRpm, b.rpm + drainRpm);
            if (art.stealBurstHeal > 0) {
              b.burstHp = Math.min(b.maxBurstHp, b.burstHp + art.stealBurstHeal);
            }
          }
        }
        b.dashCooldown = Math.max(b.dashCooldown, 0.85);
        b.comboArtCooldown = 3.2;
        b.rpm = Math.max(180, b.rpm - 50);
        addCappedPreAwakenEnergy(b, 10 * b.stats.ultimateChargeRate);
        dashTriggered = b.id;
        comboHandled = true;
        comboTriggered = {
          owner: b.id,
          kind: "signature_art",
          moveName: chosenMove.name,
          shortEffect: chosenMove.shortEffect,
          colorHex: activeLayer.emissiveColor,
        };
      } else if (
        (input.comboMove === "aerial_intercept" || input.comboMove === "target_lock_finisher") &&
        b.comboArtCooldown <= 0
      ) {
        if (input.comboMove === "aerial_intercept" && b.targetLockWindowTimer <= 0) {
          // Arm Timed Target-Lock Reticle window (0.90s total; 0.28..0.68 remaining = Golden Sweet Spot!)
          b.targetLockWindowTimer = 0.90;
          b.targetLockPerfect = false;
          if (b.y <= groundY + 0.35) {
            b.vy = 5.4;
          }
          targetLockEvent = { owner: b.id, kind: "window_open" };
          comboHandled = true;
        } else {
          // Execute Lock-On Dive (from Golden Sweet Spot [X] or direct follow-up [C]) tuned per blade
          const aCfg = tuning.aerial;
          const isPerfectSweetSpot =
            b.targetLockWindowTimer >= 0.28 && b.targetLockWindowTimer <= 0.68;
          b.targetLockWindowTimer = 0;
          b.targetLockPerfect = isPerfectSweetSpot;
          const predX = foe.x + foe.vx * (isPerfectSweetSpot ? 0.08 : 0.20) - b.x;
          const predZ = foe.z + foe.vz * (isPerfectSweetSpot ? 0.08 : 0.20) - b.z;
          const predDist = Math.hypot(predX, predZ) || 1;
          const pNx = predX / predDist;
          const pNz = predZ / predDist;
          if (b.y <= groundY + 0.45) {
            b.vy = isPerfectSweetSpot ? aCfg.perfectVaultVy : aCfg.vaultVy + b.stats.orbitalGrip * 0.35;
          } else {
            b.vy = Math.max(b.vy, isPerfectSweetSpot ? 8.2 : 7.0);
          }
          const launchSpd = isPerfectSweetSpot ? aCfg.perfectLockSpeed : aCfg.lockSpeed;
          b.vx = pNx * launchSpd;
          b.vz = pNz * launchSpd;
          b.aerialTargetTimer = isPerfectSweetSpot ? 0.64 : 0.74;
          b.aerialLockDive = false;
          b.meteorDiveActive = true;
          if (aCfg.launchRpmBoost > 0) {
            b.rpm = Math.min(b.maxRpm, b.rpm + aCfg.launchRpmBoost);
          }
          b.jumpCooldown = 1.25;
          b.dashCooldown = 1.05;
          b.dashActiveTimer = isPerfectSweetSpot ? 0.85 : 0.78;
          b.comboArtCooldown = isPerfectSweetSpot ? 1.55 : 1.75;
          b.surgeBuffTimer = Math.max(b.surgeBuffTimer, isPerfectSweetSpot ? 2.8 : 2.1);
          b.rpm = Math.max(180, b.rpm - 55);
          addCappedPreAwakenEnergy(b, (isPerfectSweetSpot ? 18 : 13) * b.stats.ultimateChargeRate);
          jumpTriggered = b.id;
          dashTriggered = b.id;
          comboHandled = true;
          targetLockEvent = {
            owner: b.id,
            kind: isPerfectSweetSpot ? "perfect_hit" : "early_hit",
          };
          comboTriggered = {
            owner: b.id,
            kind: isPerfectSweetSpot ? "target_lock_finisher" : "aerial_intercept",
            moveName: isPerfectSweetSpot ? "PERFECT TARGET LOCK" : chosenMove.name,
            shortEffect: isPerfectSweetSpot
              ? "+65% CRIT HOMING LOCK · SUPERSONIC IMPACT"
              : chosenMove.shortEffect,
            colorHex: isPerfectSweetSpot ? "#facc15" : activeLayer.emissiveColor,
          };
        }
      } else if (
        input.comboMove === "counter_lock_intercept" &&
        b.counterLockWindowTimer > 0 &&
        b.comboArtCooldown <= 0
      ) {
        // Timed Cross-Counter Lock inside 0.48s reaction window!
        b.counterLockWindowTimer = 0;
        b.counterLockActiveTimer = 0.48;
        b.targetLockPerfect = true;
        b.aerialTargetTimer = 0.46;
        b.aerialLockDive = true;
        const predX = foe.x + foe.vx * 0.06 - b.x;
        const predZ = foe.z + foe.vz * 0.06 - b.z;
        const predDist = Math.hypot(predX, predZ) || 1;
        const pNx = predX / predDist;
        const pNz = predZ / predDist;
        const perpX = -pNz;
        const perpZ = pNx;
        b.vx = pNx * 18.6 + perpX * 3.8;
        b.vz = pNz * 18.6 + perpZ * 3.8;
        b.vy = Math.max(b.vy, 5.2);
        b.dashActiveTimer = 0.65;
        b.comboArtCooldown = 1.6;
        b.counterCooldownTimer = 3.0;
        b.surgeBuffTimer = Math.max(b.surgeBuffTimer, 2.4);
        b.rpm = Math.max(180, b.rpm - 14);
        addCappedPreAwakenEnergy(b, 16 * b.stats.ultimateChargeRate);
        dashTriggered = b.id;
        comboHandled = true;
        targetLockEvent = { owner: b.id, kind: "counter_hit" };
        comboTriggered = {
          owner: b.id,
          kind: "counter_lock_intercept",
          moveName: "CROSS-COUNTER LOCK",
          shortEffect: "TIMED INTERCEPT · GUARANTEED CORE HIT",
          colorHex: "#38bdf8",
        };
      }
    }

    // Standard Jump & Dash mechanics (simultaneous or standalone)
    const didJump = Boolean(!comboHandled && input.jump && b.jumpCooldown <= 0 && b.y <= groundY + 0.24 && b.rpm > 200);
    if (didJump) {
      b.vy = 8.4 + b.stats.orbitalGrip * 0.7;
      b.jumpCooldown = 1.25;
      b.rpm = Math.max(180, b.rpm - 12);
      addCappedPreAwakenEnergy(b, 6 * b.stats.ultimateChargeRate);
      jumpTriggered = b.id;
    }

    if (!comboHandled && input.dash && b.dashCooldown <= 0 && b.rpm > 300) {
      const isAerial = didJump || b.y > groundY + 0.25;
      const awkDashCd = isAwakened ? activeCfg.awakening.dashCooldown : null;
      const awkAirCd = isAwakened ? activeCfg.awakening.airDashCooldown : null;
      if (!isAerial) {
        // Step 4 Rail Dash: 0.35s ease to bowl rim -> rim circle -> inward strike
        b.railDashTimer = 0.001;
        b.railDashDir = b.build.spinDirection === "cw" ? 1 : -1;
        b.dashActiveTimer = 1.38;
        b.dashCooldown = awkDashCd ?? (b.id === "p2" ? 1.45 : 1.55);
        b.rpm = Math.max(180, b.rpm - 20);
        addCappedPreAwakenEnergy(b, 8 * b.stats.ultimateChargeRate);
        dashTriggered = b.id;
      } else {
        const dx =
          input.dashAimX !== undefined
            ? input.dashAimX
            : input.moveX !== 0 || input.moveZ !== 0
            ? input.moveX
            : foe.x - b.x;
        const dz =
          input.dashAimZ !== undefined
            ? input.dashAimZ
            : input.moveX !== 0 || input.moveZ !== 0
            ? input.moveZ
            : foe.z - b.z;
        const dLen = Math.hypot(dx, dz) || 1;
        const dashImpulse = (6.6 + b.stats.orbitalGrip * 2.9) * 1.18;
        b.vx += (dx / dLen) * dashImpulse;
        b.vz += (dz / dLen) * dashImpulse;
        if (!didJump) {
          b.vy = Math.min(-7.5, b.vy);
          b.meteorDiveActive = true;
        }
        b.rpm = Math.max(180, b.rpm - 20);
        b.dashCooldown = awkAirCd ?? (b.id === "p2" ? 1.2 : 1.35);
        b.dashActiveTimer = 0.62;
        addCappedPreAwakenEnergy(b, 8 * b.stats.ultimateChargeRate);
        dashTriggered = b.id;
      }
    }

    // Rail Dash curve steering (0..0.35s ease to rim -> 0.35..0.72s rim circle -> 0.72..1.15s strike enemy)
    if (b.railDashTimer > 0 && !b.ringOut && !b.bursted) {
      b.railDashTimer += dt;
      const rimTargetR = sim.stadium.dishRadius * 0.84;
      const rNow = Math.hypot(b.x, b.z);
      const rx = rNow > 0.05 ? b.x / rNow : 1;
      const rz = rNow > 0.05 ? b.z / rNow : 0;
      const tx = -rz * b.railDashDir;
      const tz = rx * b.railDashDir;
      if (b.railDashTimer <= 0.35) {
        const k = b.railDashTimer / 0.35;
        const radVel = (rimTargetR - rNow) * (5.2 + k * 4.5);
        const tanVel = 6.0 + k * 6.5;
        b.vx += (rx * radVel + tx * tanVel - b.vx) * Math.min(1, 14 * dt);
        b.vz += (rz * radVel + tz * tanVel - b.vz) * Math.min(1, 14 * dt);
      } else if (b.railDashTimer <= 0.68) {
        const radHold = (rimTargetR - rNow) * 9.0;
        const tanVel = 12.6;
        b.vx += (rx * radHold + tx * tanVel - b.vx) * Math.min(1, 15 * dt);
        b.vz += (rz * radHold + tz * tanVel - b.vz) * Math.min(1, 15 * dt);
      } else if (b.railDashTimer <= 1.38) {
        const sdx = foe.x - b.x;
        const sdz = foe.z - b.z;
        const sLen = Math.hypot(sdx, sdz) || 1;
        b.vx += ((sdx / sLen) * 14.0 - b.vx) * Math.min(1, 20 * dt);
        b.vz += ((sdz / sLen) * 14.0 - b.vz) * Math.min(1, 20 * dt);
      } else {
        b.railDashTimer = 0;
      }
    }

    // Active Meteor Dive gravity dive-assist (steers down cleanly toward foe)
    if (b.meteorDiveActive && b.vy < 1.2) {
      b.vy -= 26 * dt;
      b.vx += foeNx * 12 * dt;
      b.vz += foeNz * 12 * dt;
    }

    // 6. Floor friction & speed cap (config-driven awakened drag & top velocity)
    const speed = Math.hypot(b.vx, b.vz);
    if (onFloor) {
      const floorDragScale = isAwakened ? activeCfg.awakening.floorDragScale : 1.0;
      const drag =
        (0.28 + b.stats.tipFriction * 0.24) *
        sim.stadium.floorFrictionMod *
        (b.stats.bladeClass === "Stamina" ? 0.65 : 1) *
        floorDragScale;
      const damping = Math.max(0.1, 1 - drag * dt);
      b.vx *= damping;
      b.vz *= damping;
    }

    const maxLinearSpeed = isAwakened ? activeCfg.awakening.maxLinearSpeed : 16.5;
    if (speed > maxLinearSpeed) {
      b.vx = (b.vx / speed) * maxLinearSpeed;
      b.vz = (b.vz / speed) * maxLinearSpeed;
    }

    // Integrate horizontal + vertical
    b.x += b.vx * dt;
    b.z += b.vz * dt;
    b.vy -= GRAVITY * dt;
    b.y += b.vy * dt;

    const newGroundY = getDishHeight(b.x, b.z, sim.stadium);
    if (b.y < newGroundY) {
      b.y = newGroundY;
      b.aerialTargetTimer = 0;
      b.aerialLockDive = false;
      if (b.meteorDiveActive) {
        b.meteorDiveActive = false;
        meteorImpacts.push({
          x: b.x,
          y: newGroundY + 0.08,
          z: b.z,
          owner: b.id,
          colorHex: activeLayer.emissiveColor,
        });
        if (!foe.ringOut && !foe.bursted) {
          const mCfg = getBladeMoveTuning(b.build.layerId).meteor;
          const mx = foe.x - b.x;
          const mz = foe.z - b.z;
          const mDist = Math.hypot(mx, mz);
          if (mDist < mCfg.craterRadius) {
            const mNx = mDist > 0.01 ? mx / mDist : 1;
            const mNz = mDist > 0.01 ? mz / mDist : 0;
            const falloff = 1 - (mDist / mCfg.craterRadius) * 0.45;
            if (mCfg.pullInward > 0) {
              foe.vx -= mNx * mCfg.pullInward * falloff;
              foe.vz -= mNz * mCfg.pullInward * falloff;
            } else {
              foe.vx += mNx * mCfg.craterKnockback * falloff;
              foe.vz += mNz * mCfg.craterKnockback * falloff;
            }
            foe.vy = Math.max(foe.vy, 5.2 * falloff);
            foe.lastHitAge = 0;
            if (!options?.unlimitedPractice) {
              const mDmg = mCfg.craterBurstDmg * falloff;
              foe.burstHp = Math.max(0, foe.burstHp - mDmg);
              const rpmLoss = mCfg.craterRpmDmg * falloff;
              foe.rpm = Math.max(0, foe.rpm - rpmLoss);
              if (mCfg.rpmSteal > 0) {
                const stolen = Math.min(foe.rpm, mCfg.rpmSteal * falloff);
                foe.rpm = Math.max(0, foe.rpm - stolen);
                b.rpm = Math.min(b.maxRpm, b.rpm + stolen);
              }
              foe.recentDamageTaken += mDmg;
              foe.damageWindowTimer = 2.0;
              if (foe.burstHp <= 0) {
                foe.bursted = true;
                foe.vy = 5.4;
              }
            }
          }
        }
        sim.hitStopTimer = Math.max(sim.hitStopTimer, 0.042);
        b.vy = 0;
      } else if (b.vy < -2.4) {
        // Curved dish landing micro-bounce + radial bowl momentum transfer
        const landR = Math.hypot(b.x, b.z);
        if (landR > 0.15) {
          const slopeKick = (sim.stadium.bowlDepth / sim.stadium.dishRadius) * Math.abs(b.vy) * 0.32;
          b.vx += (-b.x / landR) * slopeKick;
          b.vz += (-b.z / landR) * slopeKick;
        }
        b.vy = -b.vy * 0.22;
      } else {
        b.vy = 0;
      }
    }

    // 6B. Inner Arena Fortress Pillar Collisions (vaultable by jumping!)
    for (let p = 0; p < pillars.length; p++) {
      const pil = pillars[p];
      const pilBaseY = getDishHeight(pil.x, pil.z, sim.stadium);
      if (b.y < pilBaseY + pil.height) {
        const pdx = b.x - pil.x;
        const pdz = b.z - pil.z;
        const pDist = Math.hypot(pdx, pdz);
        const minPilDist = pil.radius + BLADE_COLLISION_RADIUS * 0.72;
        if (pDist < minPilDist && pDist > 0.0001) {
          const pnx = pdx / pDist;
          const pnz = pdz / pDist;
          b.x = pil.x + pnx * (minPilDist + 0.02);
          b.z = pil.z + pnz * (minPilDist + 0.02);
          const pvn = b.vx * pnx + b.vz * pnz;
          if (pvn < 0) {
            b.vx -= 1.85 * pvn * pnx;
            b.vz -= 1.85 * pvn * pnz;
          }
        }
      }
    }

    // 7. Rim boundary & Ring-Out pocket check (requires actual heavy outward knockback, safe for arena jumps)
    const newR = Math.hypot(b.x, b.z);
    const rimLimit = sim.stadium.dishRadius * 0.94;
    if (newR >= rimLimit) {
      const nx = b.x / newR;
      const nz = b.z / newR;
      const radialOutSpeed = b.vx * nx + b.vz * nz;
      const pocketHit = isAngleInPocket(b.x, b.z, sim.stadium);
      const knockedIntoPocket =
        pocketHit &&
        b.lastHitAge < 1.1 &&
        sim.elapsed > 7.0 &&
        (radialOutSpeed > 11.2 || (b.burstHp < b.maxBurstHp * 0.45 && radialOutSpeed > 7.4));
      const flyingOverWall =
        sim.stadium.ringOutOpenings > 0 &&
        b.lastHitAge < 1.1 &&
        sim.elapsed > 7.0 &&
        (radialOutSpeed > 11.0 || (b.burstHp < b.maxBurstHp * 0.45 && radialOutSpeed > 7.2)) &&
        b.y > sim.stadium.bowlDepth + sim.stadium.rimHeight * 1.25;
      const ringOutImmune = isAwakened && activeCfg.awakening.ringOutImmunity;
      if (!ringOutImmune && (knockedIntoPocket || flyingOverWall)) {
        b.ringOut = true;
        b.vy = Math.max(b.vy, 3.2);
      } else {
        // Elastic rebound off arena guard wall
        b.x = nx * (rimLimit - 0.03);
        b.z = nz * (rimLimit - 0.03);
        if (radialOutSpeed > 0) {
          const wallResistActive =
            (isAwakened && activeCfg.awakening.wallZeroDrain) ||
            (activeCfg.awakening.shieldOrAwakenedWallResist && b.shieldBuffTimer > 0);
          const wallRestitution =
            wallResistActive && activeCfg.awakening.wallRestitution !== null
              ? activeCfg.awakening.wallRestitution
              : sim.stadium.arenaShape === "steel_cage"
              ? 0.92
              : 0.80;
          b.vx -= (1 + wallRestitution) * radialOutSpeed * nx;
          b.vz -= (1 + wallRestitution) * radialOutSpeed * nz;
          // Preserve tangential stadium-wall rail banking glide for fast Attack blades
          const wallSpinSign = b.build.spinDirection === "cw" ? 1 : -1;
          const wallTx = -nz * wallSpinSign;
          const wallTz = nx * wallSpinSign;
          b.vx += wallTx * Math.min(2.2, radialOutSpeed * 0.24);
          b.vz += wallTz * Math.min(2.2, radialOutSpeed * 0.24);
          if (!wallResistActive) {
            b.rpm = Math.max(
              0,
              b.rpm - Math.min(22, radialOutSpeed * 2.1 * activeCfg.passive.wallDrainScale)
            );
          }
        }
      }
    }

    // 8. Angular momentum & RPM decay (balanced for 45-60s competitive matches; paused during Awakening cinematic)
    if (!options?.unlimitedPractice && !options?.pauseRpmDrain) {
      const lowSpinPenalty = b.rpm < 280 ? 1.42 : b.rpm < 850 ? 1.12 : 1.0;
      const clampDecayMult = Math.min(1.18, Math.max(0.56, b.stats.spinDecayMultiplier));
      const classStaminaMult = b.stats.bladeClass === "Stamina" ? 0.78 : 1.0;
      const decayMult = (isAwakened ? activeCfg.awakening.rpmDecayMult : 1.0) * classStaminaMult;
      const baseDecay = 12.2 * clampDecayMult * lowSpinPenalty;
      const moveFrictionDrain = speed * Math.min(1.18, b.stats.tipFriction) * 0.28;
      b.rpm = Math.max(0, b.rpm - (baseDecay + moveFrictionDrain) * decayMult * dt);
    } else if (options?.unlimitedPractice) {
      b.rpm = Math.max(1200, b.rpm);
    }

    // Pre-Awakening Spirit charge builds up to 92%; full 100% requires Combo Surge or Rapid HP Drop!
    addCappedPreAwakenEnergy(b, 6.5 * b.stats.ultimateChargeRate * dt);
    evaluateAwakeningCondition(b);

    // Visual tilt & high-clarity anti-aliasing spin integration (stops cleanly at 0 RPM)
    const spinDir = b.build.spinDirection === "cw" ? -1 : 1;
    const visualSpinRatio = Math.min(1.15, b.rpm / 3800);
    const radPerSec =
      b.rpm > BATTLE_CONFIG.spinFinish.spinOutRpmThreshold
        ? 5.5 + visualSpinRatio * 24.5
        : 0;
    b.spinAngle += spinDir * radPerSec * dt;

    // Smooth clash-stumble tilt recovery via clash.ts (never tips onto its edge)
    updateTilt(b, dt);
    b.tiltX = b.tilt * Math.sin(b.tiltDir);
    b.tiltZ = -b.tilt * Math.cos(b.tiltDir);

    // Floor trail recording
    if (b.trail.length === 0 || Math.hypot(b.x - b.trail[0].x, b.z - b.trail[0].z) > 0.16) {
      b.trail.unshift({ x: b.x, y: b.y + 0.04, z: b.z });
      if (b.trail.length > 26) b.trail.pop();
    }
  };

  updateBladeMotion(sim.p1, sim.p2, p1Input);
  updateBladeMotion(sim.p2, sim.p1, p2Input);

  // 9. Blade-to-Blade Collision Resolution (exclusively via resolveClash in clash.ts)
  const b1 = sim.p1;
  const b2 = sim.p2;
  if (!b1.ringOut && !b2.ringOut && !b1.bursted && !b2.bursted && Math.abs(b2.y - b1.y) < 1.25) {
    const hitSpeed = resolveClash(b1, b2, sim.elapsed, sim.clashState);

    // Sync tiltX/tiltZ right after any clash kick
    b1.tiltX = b1.tilt * Math.sin(b1.tiltDir);
    b1.tiltZ = -b1.tilt * Math.cos(b1.tiltDir);
    b2.tiltX = b2.tilt * Math.sin(b2.tiltDir);
    b2.tiltZ = -b2.tilt * Math.cos(b2.tiltDir);

    // Apply damage and clash VFX ONLY when resolveClash returns > 0
    if (hitSpeed > 0) {
      b1.railDashTimer = 0;
      b2.railDashTimer = 0;
      const isDashClash = b1.dashActiveTimer > 0 || b2.dashActiveTimer > 0;
      const sameSpin = b1.build.spinDirection === b2.build.spinDirection;
      const p1Layer = getLayerById(b1.build.layerId);
      const p2Layer = getLayerById(b2.build.layerId);
      const p1Cfg = getBladeCombatConfig(p1Layer.id);
      const p2Cfg = getBladeCombatConfig(p2Layer.id);
      const p1Awk = b1.specialActiveTimer > 0;
      const p2Awk = b2.specialActiveTimer > 0;

      const p1SurgeMult = b1.surgeBuffTimer > 0 ? p1Cfg.moveTuning.zigzag.dmgBoostMult : 1.0;
      const p2SurgeMult = b2.surgeBuffTimer > 0 ? p2Cfg.moveTuning.zigzag.dmgBoostMult : 1.0;

      // Direct hit while Meteor Dive, Aerial Lock, or Counter Lock is active triggers Core Slam
      if (b1.meteorDiveActive || b1.aerialTargetTimer > 0 || b1.counterLockActiveTimer > 0) {
        const isPerfectHit = b1.targetLockPerfect;
        const isTargetLock = b1.aerialTargetTimer > 0 || b1.counterLockActiveTimer > 0;
        b1.meteorDiveActive = false;
        b1.aerialTargetTimer = 0;
        b1.aerialLockDive = false;
        b1.counterLockActiveTimer = 0;
        b1.targetLockPerfect = false;
        meteorImpacts.push({
          x: (b1.x + b2.x) * 0.5,
          y: Math.min(b1.y, b2.y) + 0.1,
          z: (b1.z + b2.z) * 0.5,
          owner: "p1",
          colorHex: isPerfectHit ? "#facc15" : p1Layer.emissiveColor,
        });
        b2.vy = Math.max(b2.vy, isPerfectHit ? 5.6 : isTargetLock ? 4.8 : 4.2);
        if (!options?.unlimitedPractice && !options?.pauseRpmDrain) {
          const burstDmg = isPerfectHit ? 22 : isTargetLock ? 15 : 12;
          const rpmDmg = isPerfectHit ? 190 : isTargetLock ? 130 : 100;
          b2.burstHp = Math.max(0, b2.burstHp - burstDmg);
          b2.rpm = Math.max(0, b2.rpm - rpmDmg);
          if (isTargetLock && p1Cfg.passive.targetLockStealRpm > 0) {
            applyCappedSpecialRpmDrain(b1, b2, p1Cfg.passive.targetLockStealRpm);
          }
        }
      }
      if (b2.meteorDiveActive || b2.aerialTargetTimer > 0 || b2.counterLockActiveTimer > 0) {
        const isPerfectHit2 = b2.targetLockPerfect;
        const isTargetLock2 = b2.aerialTargetTimer > 0 || b2.counterLockActiveTimer > 0;
        b2.meteorDiveActive = false;
        b2.aerialTargetTimer = 0;
        b2.aerialLockDive = false;
        b2.counterLockActiveTimer = 0;
        b2.targetLockPerfect = false;
        meteorImpacts.push({
          x: (b1.x + b2.x) * 0.5,
          y: Math.min(b1.y, b2.y) + 0.1,
          z: (b1.z + b2.z) * 0.5,
          owner: "p2",
          colorHex: isPerfectHit2 ? "#facc15" : p2Layer.emissiveColor,
        });
        b1.vy = Math.max(b1.vy, isPerfectHit2 ? 5.6 : isTargetLock2 ? 4.8 : 4.2);
        if (!options?.unlimitedPractice && !options?.pauseRpmDrain) {
          const burstDmg2 = isPerfectHit2 ? 22 : isTargetLock2 ? 15 : 12;
          const rpmDmg2 = isPerfectHit2 ? 190 : isTargetLock2 ? 130 : 100;
          b1.burstHp = Math.max(0, b1.burstHp - burstDmg2);
          b1.rpm = Math.max(0, b1.rpm - rpmDmg2);
          if (isTargetLock2 && p2Cfg.passive.targetLockStealRpm > 0) {
            applyCappedSpecialRpmDrain(b2, b1, p2Cfg.passive.targetLockStealRpm);
          }
        }
      }

      if (p1Awk && p1Cfg.awakening.clashHitPopVy > 0) b2.vy = Math.max(b2.vy, p1Cfg.awakening.clashHitPopVy);
      if (p2Awk && p2Cfg.awakening.clashHitPopVy > 0) b1.vy = Math.max(b1.vy, p2Cfg.awakening.clashHitPopVy);

      // Stamina impact drain + Burst Integrity damage + Config-Driven Defense/Attack Modifiers
      const impactEnergy =
        (hitSpeed * 0.95 + Math.abs(b1.rpm - b2.rpm) * 0.0022) *
        (isDashClash ? 1.25 : 1.0);
      const getGuardMitigation = (
        self: BladeState,
        foe: BladeState,
        awk: boolean,
        cfg: ReturnType<typeof getBladeCombatConfig>
      ) => {
        if (self.shieldBuffTimer > 0) return cfg.passive.shieldMitigation;
        if (!awk) return 1.0;
        if (cfg.awakening.stanceConditionalBalance) {
          return self.rpm < foe.rpm ? cfg.awakening.guardMitigation : 1.0;
        }
        return cfg.awakening.guardMitigation;
      };
      const getAwkDmgMult = (
        self: BladeState,
        foe: BladeState,
        awk: boolean,
        cfg: ReturnType<typeof getBladeCombatConfig>
      ) => {
        if (!awk) return 1.0;
        if (cfg.awakening.stanceConditionalBalance) {
          return self.rpm >= foe.rpm ? cfg.awakening.damageBoostMult : 1.0;
        }
        return cfg.awakening.damageBoostMult;
      };
      const p1GuardMitigation = getGuardMitigation(b1, b2, p1Awk, p1Cfg);
      const p2GuardMitigation = getGuardMitigation(b2, b1, p2Awk, p2Cfg);
      const p1BlazingDmgBoost = getAwkDmgMult(b2, b1, p2Awk, p2Cfg) * p2SurgeMult;
      const p2BlazingDmgBoost = getAwkDmgMult(b1, b2, p1Awk, p1Cfg) * p1SurgeMult;

      const dmgToB1 =
        impactEnergy *
        (b2.stats.attackForce / Math.max(40, b1.stats.defenseGuard)) *
        (sameSpin ? 1.0 : 1.18) *
        p1GuardMitigation *
        p1BlazingDmgBoost;
      const dmgToB2 =
        impactEnergy *
        (b1.stats.attackForce / Math.max(40, b2.stats.defenseGuard)) *
        (sameSpin ? 1.0 : 1.18) *
        p2GuardMitigation *
        p2BlazingDmgBoost;

      if (!options?.unlimitedPractice && !options?.pauseRpmDrain) {
        let burstLoss1 = dmgToB1 * 0.14;
        let burstLoss2 = dmgToB2 * 0.14;

        // Tidal Counter-Bastion (config passive): reflects 45% shock recoil + 30% burst shock onto attacker
        const p1Reflect = p1Cfg.passive.shieldCounterReflect && (b1.shieldBuffTimer > 0 || p1Awk);
        const p2Reflect = p2Cfg.passive.shieldCounterReflect && (b2.shieldBuffTimer > 0 || p2Awk);
        if (p1Reflect && !p2Reflect) {
          burstLoss2 += burstLoss1 * 0.30;
          const rdx = b2.x - b1.x;
          const rdz = b2.z - b1.z;
          const rLen = Math.hypot(rdx, rdz) || 1;
          b2.vx += (rdx / rLen) * 2.4;
          b2.vz += (rdz / rLen) * 2.4;
        }
        if (p2Reflect && !p1Reflect) {
          burstLoss1 += burstLoss2 * 0.30;
          const rdx = b1.x - b2.x;
          const rdz = b1.z - b2.z;
          const rLen = Math.hypot(rdx, rdz) || 1;
          b1.vx += (rdx / rLen) * 2.4;
          b1.vz += (rdz / rLen) * 2.4;
        }

        b1.burstHp = Math.max(0, b1.burstHp - burstLoss1);
        b2.burstHp = Math.max(0, b2.burstHp - burstLoss2);
        b1.rpm = Math.max(0, b1.rpm - (7.5 + dmgToB1 * 1.95) * p1GuardMitigation);
        b2.rpm = Math.max(0, b2.rpm - (7.5 + dmgToB2 * 1.95) * p2GuardMitigation);

        // Opposite-spin rubber/POM spin-equalization contact transfer (balanced scrape)
        if (!sameSpin && !p1Cfg.passive.spinEqualizationOptOut && !p2Cfg.passive.spinEqualizationOptOut) {
          if (b1.rpm < b2.rpm * 0.80 && b1.rpm > 140) {
            const eq1 = Math.min(5, (b2.rpm - b1.rpm) * 0.02);
            b1.rpm = Math.min(b1.maxRpm, b1.rpm + eq1);
            b2.rpm = Math.max(0, b2.rpm - eq1 * 0.5);
          } else if (b2.rpm < b1.rpm * 0.80 && b2.rpm > 140) {
            const eq2 = Math.min(5, (b1.rpm - b2.rpm) * 0.02);
            b2.rpm = Math.min(b2.maxRpm, b2.rpm + eq2);
            b1.rpm = Math.max(0, b1.rpm - eq2 * 0.5);
          }
        }

        // Fast-HP-Drop Awakening condition tracking (2.0s rolling damage window)
        b1.recentDamageTaken += burstLoss1;
        b1.damageWindowTimer = 2.0;
        b2.recentDamageTaken += burstLoss2;
        b2.damageWindowTimer = 2.0;
      }

      // Config-driven contact & awakened spin-steal passive
      if (!options?.pauseRpmDrain) {
        const applyClashSteal = (
          thief: BladeState,
          victim: BladeState,
          thiefAwk: boolean,
          cfg: ReturnType<typeof getBladeCombatConfig>
        ) => {
          if (thiefAwk && cfg.awakening.auraStealClashRpm > 0) {
            applyCappedSpecialRpmDrain(thief, victim, cfg.awakening.auraStealClashRpm);
            if (cfg.awakening.auraStealClashBurstRatio > 0) {
              thief.burstHp = Math.min(
                thief.maxBurstHp,
                thief.burstHp + thief.maxBurstHp * cfg.awakening.auraStealClashBurstRatio
              );
            }
          } else if (!sameSpin && cfg.passive.baseContactStealRpm > 0) {
            const steal = Math.min(victim.rpm, cfg.passive.baseContactStealRpm);
            thief.rpm = Math.min(thief.maxRpm, thief.rpm + steal);
            victim.rpm = Math.max(0, victim.rpm - steal * 0.5);
          }
        };
        applyClashSteal(b1, b2, p1Awk, p1Cfg);
        applyClashSteal(b2, b1, p2Awk, p2Cfg);
      }

      // Multi-Hit Combo Attack Awakening tracking
      const p1Speed = Math.hypot(b1.vx, b1.vz);
      const p2Speed = Math.hypot(b2.vx, b2.vz);
      if (b1.dashActiveTimer > 0 || p1Speed >= p2Speed * 0.85) {
        b1.comboCount += 1;
        b1.comboWindowTimer = 2.4;
      }
      if (b2.dashActiveTimer > 0 || p2Speed >= p1Speed * 0.85) {
        b2.comboCount += 1;
        b2.comboWindowTimer = 2.4;
      }

      addCappedPreAwakenEnergy(b1, 16 * b1.stats.ultimateChargeRate);
      addCappedPreAwakenEnergy(b2, 16 * b2.stats.ultimateChargeRate);
      evaluateAwakeningCondition(b1);
      evaluateAwakeningCondition(b2);

      let isBurst = false;
      if (!options?.unlimitedPractice) {
        if (b1.burstHp <= 0) {
          b1.bursted = true;
          b1.vy = 5.4;
          isBurst = true;
        }
        if (b2.burstHp <= 0) {
          b2.bursted = true;
          b2.vy = 5.4;
          isBurst = true;
        }
      }

      const impactForceNorm = Math.min(1.5, impactEnergy / 10);
      const isHeavyHit = impactForceNorm >= BATTLE_CONFIG.heavyHit.impactForceThreshold || hitSpeed >= 5.2;
      const isStrongClash =
        !isBurst && (impactForceNorm >= BATTLE_CONFIG.clashCinematic.strongImpactThreshold || hitSpeed >= 6.8);

      // Counter prompt ONLY on heavy incoming hits, with strict 3.0s cooldown
      if (isHeavyHit || (isDashClash && hitSpeed >= 3.8)) {
        if (
          b1.counterCooldownTimer <= 0 &&
          b1.counterLockWindowTimer <= 0 &&
          b1.comboArtCooldown <= 0 &&
          (b2.dashActiveTimer > 0 || dmgToB1 >= dmgToB2 * 0.85)
        ) {
          b1.counterLockWindowTimer = BATTLE_CONFIG.gameplay.counterWindowSec;
          b1.counterCooldownTimer = 3.0;
        }
        if (
          b2.counterCooldownTimer <= 0 &&
          b2.counterLockWindowTimer <= 0 &&
          b2.comboArtCooldown <= 0 &&
          (b1.dashActiveTimer > 0 || dmgToB2 >= dmgToB1 * 0.85)
        ) {
          b2.counterLockWindowTimer = BATTLE_CONFIG.gameplay.counterWindowSec;
          b2.counterCooldownTimer = 3.0;
        }
      }

      // Heavy-hit 80ms hit-stop & burst freeze feel from unified config
      const awkClashHitStop = Math.max(
        p1Awk ? p1Cfg.awakening.clashHitStopSec : 0,
        p2Awk ? p2Cfg.awakening.clashHitStopSec : 0
      );
      if (isBurst) {
        sim.hitStopTimer = 0.11;
        sim.cinematicTimer = 1.1;
        sim.cinematicFocus = "center";
      } else if (isHeavyHit) {
        sim.hitStopTimer = Math.max(sim.hitStopTimer, BATTLE_CONFIG.heavyHit.hitStopSec);
      } else if (awkClashHitStop > 0) {
        sim.hitStopTimer = awkClashHitStop;
      } else if (isDashClash) {
        sim.hitStopTimer = 0.012;
      }

      sim.clashCount += 1;
      sim.maxImpactForce = Math.max(sim.maxImpactForce, +(impactEnergy * 18).toFixed(1));
      b1.lastHitAge = 0;
      b2.lastHitAge = 0;

      clashes.push({
        x: (b1.x + b2.x) * 0.5,
        y: (b1.y + b2.y) * 0.5 + 0.15,
        z: (b1.z + b2.z) * 0.5,
        force: impactForceNorm,
        isBurst,
        isSpecial: b1.specialActiveTimer > 0 || b2.specialActiveTimer > 0,
        isDashClash: isDashClash || hitSpeed > 7.5,
        isHeavyHit,
        isStrongClash,
      });
    }
  }

  if (options?.pauseRpmDrain) {
    sim.p1.rpm = Math.max(sim.p1.rpm, preStepRpm1);
    sim.p2.rpm = Math.max(sim.p2.rpm, preStepRpm2);
  }

  // 10. Win / Finish Condition Evaluation (Spin Finish at true 0 RPM from BATTLE_CONFIG)
  if (!options?.unlimitedPractice) {
    const spinOutRpm = BATTLE_CONFIG.spinFinish.spinOutRpmThreshold;
    const p1Dead = b1.ringOut || b1.bursted || b1.rpm <= spinOutRpm;
    const p2Dead = b2.ringOut || b2.bursted || b2.rpm <= spinOutRpm;

    if (p1Dead || p2Dead) {
      let winner: "p1" | "p2" | "draw" = "draw";
      let finishType: FinishType = "DRAW";

      if (p1Dead && !p2Dead) {
        winner = "p2";
        finishType = b1.bursted ? "BURST_FINISH" : b1.ringOut ? "RING_OUT" : "SPIN_FINISH";
      } else if (p2Dead && !p1Dead) {
        winner = "p1";
        finishType = b2.bursted ? "BURST_FINISH" : b2.ringOut ? "RING_OUT" : "SPIN_FINISH";
      } else {
        winner = b1.rpm > b2.rpm ? "p1" : b2.rpm > b1.rpm ? "p2" : "draw";
        finishType = b1.bursted || b2.bursted ? "BURST_FINISH" : b1.ringOut || b2.ringOut ? "RING_OUT" : "SPIN_FINISH";
      }

      sim.finished = true;
      sim.result = {
        winner,
        finishType,
        durationSec: +sim.elapsed.toFixed(1),
        p1RpmRemaining: Math.round(b1.rpm),
        p2RpmRemaining: Math.round(b2.rpm),
        p1BurstRemaining: Math.round((b1.burstHp / b1.maxBurstHp) * 100),
        p2BurstRemaining: Math.round((b2.burstHp / b2.maxBurstHp) * 100),
        clashCount: sim.clashCount,
        maxImpactForce: sim.maxImpactForce,
        specialsUsed: sim.specialsUsed,
      };
    }
  }

  return {
    clashes,
    specialTriggered,
    specialsTriggered,
    awakeningUnlocked,
    dashTriggered,
    jumpTriggered,
    comboTriggered,
    meteorImpacts,
    targetLockEvent,
  };
}
