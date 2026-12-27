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
import { computeBuildPhysics, getBladeCombatConfig, getLayerById } from "@/data/partsCatalog";
import {
  ActionDirectionVariant,
  BladeCombatConfig,
  BladeDashConfig,
  DashVariantConfig,
  MovementPatternType,
  TopActionState,
  TopActionType,
} from "@/config/blades/types";
import { BATTLE_CONFIG } from "@/engine/battleConfig";
import { ClashState, resolveClash, updateTilt } from "@/engine/clash.mjs";

export type { ActionDirectionVariant, MovementPatternType, TopActionState, TopActionType };

export interface ControlInput {
  moveX: number; // -1..1
  moveZ: number; // -1..1
  /** Primary 3-action input. */
  action?: "dash" | "guard" | "special" | null;
  /** True when holding Back relative to movement/opponent (turns Guard into Feint). */
  backHeld?: boolean;
  /** Double-tap arrow vector for sidestep dodge (0.25s i-frames, 1s cooldown). */
  dodgeDir?: { x: number; z: number } | null;
  /** Optional fallback fields for remote/legacy callers. */
  dash?: boolean;
  jump?: boolean;
  special?: boolean;
  dashAimX?: number;
  dashAimZ?: number;
  sharpControl?: boolean;
}

export interface DodgeTriggerEvent {
  owner: "p1" | "p2";
  x: number;
  y: number;
  z: number;
  colorHex: string;
}

export interface PerfectDodgeEvent {
  owner: "p1" | "p2";
  x: number;
  y: number;
  z: number;
  slowMoSec: number;
}

export interface TurnStreakEvent {
  owner: "p1" | "p2";
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  colorHex: string;
}

export interface ComboTriggerEvent {
  owner: "p1" | "p2";
  kind: ComboMoveKind;
  moveName: string;
  shortEffect: string;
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

export interface TriangleCounterEvent {
  winner: "p1" | "p2";
  loser: "p1" | "p2";
  outcome: "GUARD_BLOCKED_DASH" | "FEINT_BROKE_GUARD" | "DASH_CAUGHT_FEINT";
  x: number;
  y: number;
  z: number;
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

  // Canonical 5-state machine + single Spirit meter (0..100) + input buffer
  state: TopActionState;
  stateTimer: number;
  activeAction: TopActionType | null;
  actionVariant: ActionDirectionVariant;
  actionApplied: boolean;
  bufferedAction: "dash" | "guard" | "feint" | "special" | null;
  bufferedBackHeld: boolean;
  bufferedTimer: number;
  spirit: number;
  specialBuffTimer: number;

  // Dodge i-frames, Perfect-Dodge free counter & Special Movement Patterns
  dodgeCooldownTimer: number;
  invincibleTimer: number;
  freeCounterTimer: number;
  perfectDodgeConsumed: boolean;
  dodgeDirX: number;
  dodgeDirZ: number;
  patternType: MovementPatternType | null;
  patternTimer: number;
  patternPhase: number;
  patternAnchorX: number;
  patternAnchorZ: number;
  prevVelX: number;
  prevVelZ: number;
  turnLineCooldown: number;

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
  lastStrongClashTime: number;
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
  const angle = Math.atan2(z, x);
  const normalized = angle < 0 ? angle + Math.PI * 2 : angle;
  const sector = (Math.PI * 2) / stadium.ringOutOpenings;
  const offset = normalized % sector;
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
    const rad = (launch.angleDeg * Math.PI) / 180;
    const baseRadius = stadium.dishRadius * 0.56;
    const startX = sideSign * baseRadius * Math.cos(rad * 0.5);
    const startZ = sideSign * baseRadius * Math.sin(rad * 0.5) + sideSign * 0.7;

    const dirSign = launch.spinDir === "cw" ? -1 : 1;
    const len = Math.hypot(startX, startZ) || 1;
    const tx = (-startZ / len) * dirSign;
    const tz = (startX / len) * dirSign;

    const clampedPower = Math.max(35, Math.min(100, launch.power));
    const powerRatio = clampedPower / 100;
    const radialInward = (1.6 + powerRatio * 2.2) * (stats.bladeClass === "Attack" ? 1.15 : 0.85);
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
      state: "idle",
      stateTimer: 0,
      activeAction: null,
      actionVariant: "neutral",
      actionApplied: false,
      bufferedAction: null,
      bufferedBackHeld: false,
      bufferedTimer: 0,
      spirit: 25,
      specialBuffTimer: 0,
      dodgeCooldownTimer: 0,
      invincibleTimer: 0,
      freeCounterTimer: 0,
      perfectDodgeConsumed: false,
      dodgeDirX: 0,
      dodgeDirZ: 0,
      patternType: null,
      patternTimer: 0,
      patternPhase: 0,
      patternAnchorX: 0,
      patternAnchorZ: 0,
      prevVelX: 0,
      prevVelZ: 0,
      turnLineCooldown: 0,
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
    lastStrongClashTime: -999,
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

function getDashVariantConfig(dashCfg: BladeDashConfig, variant: ActionDirectionVariant): DashVariantConfig {
  if (variant === "forward") return dashCfg.forward;
  if (variant === "side") return dashCfg.side;
  return dashCfg.neutral;
}

export function computeAiInput(
  ai: BladeState,
  target: BladeState,
  difficulty: number,
  practicePassive: boolean,
  stadium?: StadiumConfig
): ControlInput {
  if (practicePassive || ai.ringOut || ai.bursted || ai.state === "stunned") {
    return { moveX: 0, moveZ: 0, action: null, dash: false, jump: false, special: false };
  }

  const diff = Math.max(0.25, Math.min(1.0, difficulty));
  const dx = target.x - ai.x;
  const dz = target.z - ai.z;
  const dist = Math.hypot(dx, dz) || 1;
  const aimX = dx / dist;
  const aimZ = dz / dist;
  const aiR = Math.hypot(ai.x, ai.z) || 0.001;
  const dishR = stadium ? stadium.dishRadius : 7.8;

  const relVx = target.vx - ai.vx;
  const relVz = target.vz - ai.vz;
  const playerClosingSpeed = -(relVx * aimX + relVz * aimZ);
  const cls = ai.stats.bladeClass;
  const cfg = getBladeCombatConfig(ai.build.layerId);

  let moveX = 0;
  let moveZ = 0;
  let action: "dash" | "guard" | "special" | null = null;
  let backHeld = false;

  if (aiR > dishR * 0.77) {
    moveX = (-ai.x / aiR) * 1.1;
    moveZ = (-ai.z / aiR) * 1.1;
  } else if (cls === "Attack") {
    const tangX = -aimZ * (ai.build.spinDirection === "cw" ? -1 : 1);
    const tangZ = aimX * (ai.build.spinDirection === "cw" ? -1 : 1);
    const aggressive = ai.rpm > 520;
    moveX = aimX * (aggressive ? 1.0 : 0.4) + tangX * 0.35;
    moveZ = aimZ * (aggressive ? 1.0 : 0.4) + tangZ * 0.35;
  } else if (cls === "Defense") {
    moveX = (-ai.x / aiR) * 0.8 + aimX * 0.4;
    moveZ = (-ai.z / aiR) * 0.8 + aimZ * 0.4;
  } else if (cls === "Stamina") {
    const tangX = -ai.z / aiR;
    const tangZ = ai.x / aiR;
    if (ai.rpm < target.rpm * 0.85 || cfg.passive.preferCloseDrainAi) {
      moveX = aimX * 0.75 + tangX * 0.45;
      moveZ = aimZ * 0.75 + tangZ * 0.45;
    } else if (aiR > 3.2) {
      moveX = (-ai.x / aiR) * 0.75 + aimX * 0.42;
      moveZ = (-ai.z / aiR) * 0.75 + aimZ * 0.42;
    } else {
      moveX = tangX * 0.65 + aimX * 0.35;
      moveZ = tangZ * 0.65 + aimZ * 0.35;
    }
  } else {
    const lead = ai.rpm >= target.rpm * 0.9 || ai.burstHp >= target.burstHp;
    moveX = lead ? aimX * 0.9 : (-ai.x / aiR) * 0.6 + aimX * 0.4;
    moveZ = lead ? aimZ * 0.9 : (-ai.z / aiR) * 0.6 + aimZ * 0.4;
  }

  // Deterministic 3-action triangle AI when idle
  if (ai.state === "idle") {
    const p1DoingDash = target.activeAction === "dash" && (target.state === "windup" || target.state === "active");
    const p1DoingGuard = target.activeAction === "guard" && (target.state === "windup" || target.state === "active");
    const p1DoingFeint = target.activeAction === "feint" && (target.state === "windup" || target.state === "active");

    if (ai.spirit >= cfg.actions.special.spiritCost && dist < 5.6) {
      action = "special";
    } else if (p1DoingDash && dist < 3.4 && diff >= 0.45) {
      action = "guard"; // Guard > Dash
    } else if (p1DoingGuard && dist < 3.4 && diff >= 0.55) {
      action = "guard";
      backHeld = true; // Feint (Guard + back) > Guard
    } else if (p1DoingFeint && ai.spirit >= cfg.actions.dash.spiritCost && dist < 4.5 && diff >= 0.55) {
      action = "dash"; // Dash > Feint
    } else if (playerClosingSpeed > 4.5 && dist < 2.6 && cls === "Defense") {
      action = "guard";
    } else if (
      ai.spirit >= cfg.actions.dash.spiritCost &&
      dist > 1.3 &&
      dist < 5.4 &&
      ai.rpm > 450 &&
      ai.lastHitAge > 0.65
    ) {
      action = "dash";
    }
  }

  const mLen = Math.hypot(moveX, moveZ) || 1;
  return {
    moveX: (moveX / mLen) * (0.72 + diff * 0.38),
    moveZ: (moveZ / mLen) * (0.72 + diff * 0.38),
    action,
    backHeld,
    dash: action === "dash",
    jump: action === "guard",
    special: action === "special",
    dashAimX: aimX,
    dashAimZ: aimZ,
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

function enterBladeAction(
  sim: ArenaSimulation,
  blade: BladeState,
  foe: BladeState,
  cfg: BladeCombatConfig,
  action: TopActionType,
  variant: ActionDirectionVariant,
  arrowHeld = false
): boolean {
  if (blade.ringOut || blade.bursted || blade.state === "stunned") return false;

  if (action === "dodge") {
    if (
      blade.dodgeCooldownTimer > 0 ||
      (blade.state !== "idle" && blade.state !== "recover") ||
      blade.spirit < cfg.actions.dodge.spiritCost
    ) {
      return false;
    }
    blade.spirit = Math.max(0, blade.spirit - cfg.actions.dodge.spiritCost);
    blade.dodgeCooldownTimer = cfg.actions.dodge.cooldownSec;
    blade.invincibleTimer = cfg.actions.dodge.activeSec;
    blade.perfectDodgeConsumed = false;
    blade.state = "active";
    blade.stateTimer = cfg.actions.dodge.activeSec;
    blade.activeAction = "dodge";
    blade.actionVariant = "neutral";
    blade.actionApplied = false;
    return true;
  }

  if (blade.state !== "idle") return false;

  if (action === "special") {
    if (blade.spirit < cfg.actions.special.spiritCost) return false;
    if (sim.elapsed - sim.lastAwakeningTime < 5.0) {
      return false;
    }
    blade.spirit = Math.max(0, blade.spirit - cfg.actions.special.spiritCost);
    specialDrainDealtMap.set(blade, 0);
    sim.lastAwakeningTime = sim.elapsed;
    sim.cinematicTimer = 0.85;
    sim.cinematicFocus = blade.id;
    sim.specialsUsed += 1;
    blade.state = "windup";
    blade.stateTimer = cfg.actions.special.windupSec;
    blade.activeAction = "special";
    blade.actionVariant = "neutral";
    blade.actionApplied = false;
    blade.specialBuffTimer = cfg.actions.special.auraDurationSec;
    if (arrowHeld) {
      blade.patternType = cfg.actions.special.movementPattern;
      blade.patternTimer = cfg.actions.special.patternDurationSec;
      blade.patternPhase = Math.atan2(blade.z, blade.x);
      blade.patternAnchorX = blade.x * 0.25;
      blade.patternAnchorZ = blade.z * 0.25;
    }
    return true;
  }

  if (action === "dash") {
    const isFreeCounter = blade.freeCounterTimer > 0;
    const cost = isFreeCounter ? 0 : cfg.actions.dash.spiritCost;
    if (blade.spirit < cost || blade.rpm <= 180) return false;
    blade.spirit = Math.max(0, blade.spirit - cost);
    blade.state = "windup";
    blade.stateTimer = cfg.actions.dash.windupSec;
    blade.activeAction = "dash";
    blade.actionVariant = variant;
    blade.actionApplied = false;
    return true;
  }

  if (action === "feint") {
    blade.state = "windup";
    blade.stateTimer = cfg.actions.feint.windupSec;
    blade.activeAction = "feint";
    blade.actionVariant = "back";
    blade.actionApplied = false;
    return true;
  }

  // Guard
  blade.state = "windup";
  blade.stateTimer = cfg.actions.guard.windupSec;
  blade.activeAction = "guard";
  blade.actionVariant = "neutral";
  blade.actionApplied = false;
  return true;
}

/** Advance real-time hit-stop freeze owned inside physics. */
export function advanceHitStop(sim: ArenaSimulation, realDt: number): void {
  const cap = Math.max(0.11, BATTLE_CONFIG.heavyHit.hitStopSec);
  if (sim.hitStopTimer > 0) {
    sim.hitStopTimer = Math.max(0, Math.min(cap, sim.hitStopTimer) - realDt);
  }
}

/** Public helper for triggering Special cleanly via state machine. */
export function triggerBladeSpecial(sim: ArenaSimulation, blade: BladeState, foe: BladeState): boolean {
  const cfg = getBladeCombatConfig(blade.build.layerId);
  return enterBladeAction(sim, blade, foe, cfg, "special", "neutral");
}

function resolveRequestedInput(
  input: ControlInput,
  b: BladeState,
  foe: BladeState
): { action: TopActionType | null; variant: ActionDirectionVariant } {
  const fdx = foe.x - b.x;
  const fdz = foe.z - b.z;
  const fLen = Math.hypot(fdx, fdz) || 1;
  const nx = fdx / fLen;
  const nz = fdz / fLen;
  const tx = -nz;
  const tz = nx;

  const moveMag = Math.hypot(input.moveX, input.moveZ);
  const moveNx = moveMag > 0.15 ? input.moveX / moveMag : 0;
  const moveNz = moveMag > 0.15 ? input.moveZ / moveMag : 0;
  const dotForward = moveNx * nx + moveNz * nz;
  const dotSide = Math.abs(moveNx * tx + moveNz * tz);
  const isBack = Boolean(input.backHeld) || (moveMag > 0.15 && dotForward <= -0.35);

  let req: TopActionType | null = null;
  if (input.action === "special" || input.special) req = "special";
  else if (input.action === "guard" || input.jump) {
    req = isBack ? "feint" : "guard";
  } else if (input.action === "dash" || input.dash) {
    req = "dash";
  }

  if (req === "dash") {
    if (dotForward >= 0.45) return { action: "dash", variant: "forward" };
    if (dotSide >= 0.45) return { action: "dash", variant: "side" };
    return { action: "dash", variant: "neutral" };
  }

  if (req === "feint") return { action: "feint", variant: "back" };
  if (req === "guard") return { action: "guard", variant: "neutral" };
  if (req === "special") return { action: "special", variant: "neutral" };
  return { action: null, variant: "neutral" };
}

export function stepSimulation(
  sim: ArenaSimulation,
  dt: number,
  p1Input: ControlInput,
  p2Input: ControlInput,
  options?: { unlimitedPractice?: boolean; pauseRpmDrain?: boolean }
): {
  clashes: ClashEvent[];
  triangleCounters: TriangleCounterEvent[];
  dodgeEvents: DodgeTriggerEvent[];
  perfectDodgeEvents: PerfectDodgeEvent[];
  turnEvents: TurnStreakEvent[];
  specialTriggered: "p1" | "p2" | null;
  specialsTriggered: ("p1" | "p2")[];
  dashTriggered: "p1" | "p2" | null;
  comboTriggered: ComboTriggerEvent | null;
} {
  const clashes: ClashEvent[] = [];
  const triangleCounters: TriangleCounterEvent[] = [];
  const dodgeEvents: DodgeTriggerEvent[] = [];
  const perfectDodgeEvents: PerfectDodgeEvent[] = [];
  const turnEvents: TurnStreakEvent[] = [];
  let specialTriggered: "p1" | "p2" | null = null;
  const specialsTriggered: ("p1" | "p2")[] = [];
  let dashTriggered: "p1" | "p2" | null = null;
  let comboTriggered: ComboTriggerEvent | null = null;

  if (sim.finished) {
    return {
      clashes,
      triangleCounters,
      dodgeEvents,
      perfectDodgeEvents,
      turnEvents,
      specialTriggered,
      specialsTriggered,
      dashTriggered,
      comboTriggered,
    };
  }

  if (sim.cinematicTimer > 0) {
    sim.cinematicTimer = Math.max(0, sim.cinematicTimer - dt);
    if (sim.cinematicTimer === 0) sim.cinematicFocus = null;
  }

  if (sim.hitStopTimer > 0) {
    sim.hitStopTimer = Math.max(0, sim.hitStopTimer - dt);
    return {
      clashes,
      triangleCounters,
      dodgeEvents,
      perfectDodgeEvents,
      turnEvents,
      specialTriggered,
      specialsTriggered,
      dashTriggered,
      comboTriggered,
    };
  }

  sim.elapsed += dt;
  const pillars = getStadiumPillars(sim.stadium);
  const preStepRpm1 = sim.p1.rpm;
  const preStepRpm2 = sim.p2.rpm;

  const updateBladeMotion = (b: BladeState, foe: BladeState, input: ControlInput) => {
    const activeLayer = getLayerById(b.build.layerId);
    const activeCfg = getBladeCombatConfig(activeLayer.id);

    if (b.ringOut || b.bursted) {
      b.vy -= GRAVITY * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      b.rpm = Math.max(0, b.rpm - 950 * dt);
      return;
    }

    b.lastHitAge += dt;
    b.specialBuffTimer = Math.max(0, b.specialBuffTimer - dt);
    b.dodgeCooldownTimer = Math.max(0, b.dodgeCooldownTimer - dt);
    b.invincibleTimer = Math.max(0, b.invincibleTimer - dt);
    b.freeCounterTimer = Math.max(0, b.freeCounterTimer - dt);
    b.turnLineCooldown = Math.max(0, b.turnLineCooldown - dt);
    b.patternTimer = Math.max(0, b.patternTimer - dt);
    if (b.patternTimer === 0) b.patternType = null;
    if (b.bufferedTimer > 0) {
      b.bufferedTimer = Math.max(0, b.bufferedTimer - dt);
      if (b.bufferedTimer === 0) {
        b.bufferedAction = null;
        b.bufferedBackHeld = false;
      }
    }
    const isAwakened = b.specialBuffTimer > 0;
    const rate = isAwakened ? activeCfg.awakening.cooldownRate : 1.0;

    // 0. Double-Tap Arrow Dodge (takes priority in idle or recover)
    if (input.dodgeDir && (input.dodgeDir.x !== 0 || input.dodgeDir.z !== 0)) {
      const dMag = Math.hypot(input.dodgeDir.x, input.dodgeDir.z) || 1;
      if (enterBladeAction(sim, b, foe, activeCfg, "dodge", "neutral")) {
        b.dodgeDirX = input.dodgeDir.x / dMag;
        b.dodgeDirZ = input.dodgeDir.z / dMag;
        dodgeEvents.push({
          owner: b.id,
          x: b.x,
          y: b.y,
          z: b.z,
          colorHex: activeLayer.emissiveColor,
        });
      }
    }

    // 1. State machine input request + 0.15s input buffering while busy
    const arrowHeld = Math.hypot(input.moveX, input.moveZ) > 0.15;
    const requested = resolveRequestedInput(input, b, foe);
    if (requested.action && requested.action !== "dodge" && b.state !== "idle") {
      b.bufferedAction = requested.action;
      b.bufferedBackHeld = Boolean(input.backHeld);
      b.bufferedTimer = 0.15;
    }

    let execAction = requested.action;
    let execVariant = requested.variant;
    if (!execAction && b.state === "idle" && b.bufferedAction && b.bufferedTimer > 0) {
      const bufferedInput: ControlInput = {
        ...input,
        action: b.bufferedAction === "feint" ? "guard" : b.bufferedAction,
        backHeld: b.bufferedBackHeld || b.bufferedAction === "feint",
      };
      const resolvedBuffered = resolveRequestedInput(bufferedInput, b, foe);
      execAction = resolvedBuffered.action;
      execVariant = resolvedBuffered.variant;
    }

    if (execAction && b.state === "idle") {
      b.bufferedAction = null;
      b.bufferedBackHeld = false;
      b.bufferedTimer = 0;
      if (enterBladeAction(sim, b, foe, activeCfg, execAction, execVariant, arrowHeld)) {
        if (execAction === "special") {
          specialsTriggered.push(b.id);
          specialTriggered = specialTriggered ?? b.id;
          comboTriggered = {
            owner: b.id,
            kind: "special",
            moveName: activeLayer.specialName,
            shortEffect: arrowHeld
              ? `${activeCfg.actions.special.movementPattern.toUpperCase()} PATTERN · 100 SP`
              : "100 Spirit Ultimate",
            colorHex: activeLayer.emissiveColor,
          };
        } else if (execAction === "dash") {
          dashTriggered = b.id;
          const v = getDashVariantConfig(activeCfg.actions.dash, execVariant);
          comboTriggered = {
            owner: b.id,
            kind: "dash",
            moveName: v.label,
            shortEffect: b.freeCounterTimer > 0 ? "FREE COUNTER DASH!" : "25 Spirit Dash",
            colorHex: activeLayer.emissiveColor,
          };
        } else if (execAction === "feint" || execAction === "guard") {
          comboTriggered = {
            owner: b.id,
            kind: execAction,
            moveName: execAction === "feint" ? "Feint Back-Step" : "Guard Stance",
            shortEffect: execAction === "feint" ? "Beats Guard" : "Blocks Dash",
            colorHex: activeLayer.emissiveColor,
          };
        }
      }
    }

    // Direction vectors to foe
    const fdx = foe.x - b.x;
    const fdz = foe.z - b.z;
    const fDist = Math.hypot(fdx, fdz) || 1;
    const foeNx = fdx / fDist;
    const foeNz = fdz / fDist;
    const spinSign = b.build.spinDirection === "cw" ? -1 : 1;
    const foeTx = -foeNz * spinSign;
    const foeTz = foeNx * spinSign;

    // 2. Advance 5-state machine: idle | windup | active | recover | stunned
    if (b.state !== "idle") {
      b.stateTimer = Math.max(0, b.stateTimer - dt * rate);

      if (b.state === "windup" && b.stateTimer <= 0) {
        b.state = "active";
        b.actionApplied = false;
        if (b.activeAction === "dash") b.stateTimer = activeCfg.actions.dash.activeSec;
        else if (b.activeAction === "guard") b.stateTimer = activeCfg.actions.guard.activeSec;
        else if (b.activeAction === "feint") b.stateTimer = activeCfg.actions.feint.activeSec;
        else if (b.activeAction === "special") b.stateTimer = activeCfg.actions.special.activeSec;
      }

      if (b.state === "active") {
        if (!b.actionApplied) {
          b.actionApplied = true;
          if (b.activeAction === "dodge") {
            const dg = activeCfg.actions.dodge;
            b.vx = b.dodgeDirX * dg.impulse;
            b.vz = b.dodgeDirZ * dg.impulse;
          } else if (b.activeAction === "dash") {
            const v = getDashVariantConfig(activeCfg.actions.dash, b.actionVariant);
            b.vx += foeNx * v.forwardImpulse + foeTx * v.tangentImpulse;
            b.vz += foeNz * v.forwardImpulse + foeTz * v.tangentImpulse;
            if (v.liftVy > 0) b.vy = Math.max(b.vy, v.liftVy);
          } else if (b.activeAction === "guard") {
            const g = activeCfg.actions.guard;
            b.vx *= g.velocityDamp;
            b.vz *= g.velocityDamp;
          } else if (b.activeAction === "feint") {
            const f = activeCfg.actions.feint;
            b.vx = -foeNx * f.backImpulse + foeTx * f.tangentImpulse;
            b.vz = -foeNz * f.backImpulse + foeTz * f.tangentImpulse;
          } else if (b.activeAction === "special") {
            const sp = activeCfg.actions.special;
            b.vx *= sp.velScale;
            b.vz *= sp.velScale;
            b.vx += foeNx * sp.forwardImpulse + foeTx * sp.tangentImpulse - b.x * sp.centerPullWeight;
            b.vz += foeNz * sp.forwardImpulse + foeTz * sp.tangentImpulse - b.z * sp.centerPullWeight;
            if (sp.liftVy !== 0) b.vy = sp.liftVy < 0 ? sp.liftVy : Math.max(b.vy, sp.liftVy);
            if (sp.rpmGain > 0) b.rpm = Math.min(b.maxRpm, b.rpm + sp.rpmGain);
            if (sp.burstHeal > 0) b.burstHp = Math.min(b.maxBurstHp, b.burstHp + sp.burstHeal);
            if (sp.aoeRadius > 0 && fDist < sp.aoeRadius && !foe.ringOut && !foe.bursted) {
              foe.vx += foeNx * sp.aoeImpulse;
              foe.vz += foeNz * sp.aoeImpulse;
              if (sp.aoeLiftVy > 0) foe.vy = Math.max(foe.vy, sp.aoeLiftVy);
            }
            if (sp.stealRadius > 0 && fDist < sp.stealRadius && !foe.ringOut && !foe.bursted) {
              applyCappedSpecialRpmDrain(b, foe, Math.min(foe.maxRpm * sp.stealRpmRatio, sp.stealRpmCap));
            }
            if (sp.hitStopSec > 0 && fDist < 3.4) {
              sim.hitStopTimer = Math.max(sim.hitStopTimer, sp.hitStopSec);
            }
          }
        }

        // Ongoing smooth steering during active rail Dash or Perfect-Dodge trigger near foe
        if (b.activeAction === "dodge" && b.invincibleTimer > 0 && !b.perfectDodgeConsumed && !foe.ringOut && !foe.bursted) {
          const relClosing = -((foe.vx - b.vx) * foeNx + (foe.vz - b.vz) * foeNz);
          const nearIncoming =
            fDist < 2.2 &&
            (relClosing > 3.6 || foe.activeAction === "dash" || foe.activeAction === "special");
          if (nearIncoming) {
            b.perfectDodgeConsumed = true;
            b.freeCounterTimer = activeCfg.actions.dodge.counterWindowSec;
            perfectDodgeEvents.push({
              owner: b.id,
              x: b.x,
              y: b.y,
              z: b.z,
              slowMoSec: 0.4,
            });
          }
        } else if (b.activeAction === "dash") {
          const v = getDashVariantConfig(activeCfg.actions.dash, b.actionVariant);
          if (v.railOrbit && !b.ringOut && !b.bursted) {
            const steerSpeed = 12.8 * v.speedMult;
            b.vx += (foeNx * steerSpeed - b.vx) * Math.min(1, 5.5 * dt);
            b.vz += (foeNz * steerSpeed - b.vz) * Math.min(1, 5.5 * dt);
          }
        }

        if (b.stateTimer <= 0) {
          if (b.activeAction === "dodge") {
            b.state = "idle";
            b.activeAction = null;
            b.actionVariant = "neutral";
            b.actionApplied = false;
          } else {
            b.state = "recover";
            if (b.activeAction === "dash") b.stateTimer = activeCfg.actions.dash.recoverSec;
            else if (b.activeAction === "guard") b.stateTimer = activeCfg.actions.guard.recoverSec;
            else if (b.activeAction === "feint") b.stateTimer = activeCfg.actions.feint.recoverSec;
            else b.stateTimer = activeCfg.actions.special.recoverSec;
          }
        }
      } else if ((b.state === "recover" || b.state === "stunned") && b.stateTimer <= 0) {
        b.state = "idle";
        b.activeAction = null;
        b.actionVariant = "neutral";
        b.actionApplied = false;
      }
    }

    // Awakened passive auras (config-driven)
    if (isAwakened && !foe.ringOut && !foe.bursted) {
      if (activeCfg.awakening.sustainRpmPerSec > 0) {
        b.rpm = Math.min(b.maxRpm, b.rpm + activeCfg.awakening.sustainRpmPerSec * dt);
      }
      if (activeCfg.awakening.vortexPullAccel > 0 && fDist < 4.5) {
        foe.vx -= foeNx * activeCfg.awakening.vortexPullAccel * dt;
        foe.vz -= foeNz * activeCfg.awakening.vortexPullAccel * dt;
      }
      if (activeCfg.awakening.spinStealAuraPerSec > 0 && fDist < 3.4 && !options?.pauseRpmDrain) {
        applyCappedSpecialRpmDrain(b, foe, activeCfg.awakening.spinStealAuraPerSec * dt);
      }
    }

    const r = Math.hypot(b.x, b.z);
    const groundY = getDishHeight(b.x, b.z, sim.stadium);
    const onFloor = b.y <= groundY + 0.14;
    const { movement } = BATTLE_CONFIG;

    // 3. Dish slope gravity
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

      // 4. Orbital tangential curl
      const rpmRatio = Math.min(1.1, b.rpm / 3200);
      const tx = (-b.z / r) * spinSign;
      const tz = (b.x / r) * spinSign;
      const orbitalCurl =
        (movement.orbitalCurlBase + b.stats.orbitalGrip * movement.orbitalCurlGripScale) *
        (0.35 + normR * 0.85) *
        rpmRatio;
      b.vx += tx * orbitalCurl * dt;
      b.vz += tz * orbitalCurl * dt;
    }

    // 5. Special Movement Patterns (orbit, flower, zigzag, figure_eight) + Arrow Nudging
    if (b.patternType && b.patternTimer > 0 && b.state !== "stunned") {
      const spCfg = activeCfg.actions.special;
      b.patternPhase += spCfg.patternSpeed * dt;
      const pR = sim.stadium.dishRadius * spCfg.patternRadiusScale;
      const inputMag = Math.min(1, Math.hypot(input.moveX, input.moveZ));
      if (inputMag > 0.05) {
        b.patternAnchorX = Math.max(-2.2, Math.min(2.2, b.patternAnchorX + input.moveX * 2.4 * dt));
        b.patternAnchorZ = Math.max(-2.2, Math.min(2.2, b.patternAnchorZ + input.moveZ * 2.4 * dt));
      }
      let tx = 0;
      let tz = 0;
      const t = b.patternPhase;
      if (b.patternType === "orbit") {
        tx = Math.cos(t) * pR;
        tz = Math.sin(t) * pR;
      } else if (b.patternType === "flower") {
        const petalR = pR * (0.38 + 0.62 * Math.abs(Math.cos(2 * t)));
        tx = Math.cos(t) * petalR;
        tz = Math.sin(t) * petalR;
      } else if (b.patternType === "zigzag") {
        const zig = Math.asin(Math.sin(t * 2.1)) * (2 / Math.PI);
        tx = Math.cos(t * 0.45) * pR * 0.85 - Math.sin(t * 0.45) * zig * (pR * 0.72);
        tz = Math.sin(t * 0.45) * pR * 0.85 + Math.cos(t * 0.45) * zig * (pR * 0.72);
      } else {
        tx = Math.sin(t) * pR;
        tz = Math.sin(2 * t) * (pR * 0.56);
      }
      const goalX = b.patternAnchorX + tx;
      const goalZ = b.patternAnchorZ + tz;
      const kPull = 9.5;
      b.vx += (goalX - b.x) * kPull * dt;
      b.vz += (goalZ - b.z) * kPull * dt;
    }

    // 5B. Directional momentum steering (arrows add force proportional to traction & mass, never instant snap)
    if (b.state !== "stunned") {
      const inputMag = Math.min(1, Math.hypot(input.moveX, input.moveZ));
      if (inputMag > 0.01 && b.rpm > 120) {
        const dirX = input.moveX / Math.max(1, inputMag);
        const dirZ = input.moveZ / Math.max(1, inputMag);
        const recoverScale = b.state === "recover" ? 0.45 : 1.0;
        const massFactor = Math.max(0.82, Math.min(1.22, 62 / Math.max(40, b.m)));
        const velDotDir = b.vx * dirX + b.vz * dirZ;
        const counterTurnBoost = velDotDir < 0 ? 1.28 : 1.0;
        const patternScale = b.patternTimer > 0 ? 0.65 : 1.0;
        const steerForce =
          (input.sharpControl ? 23.0 : 18.0) *
          (0.65 + (b.stats.orbitalGrip / 1.5) * 0.55) *
          massFactor *
          counterTurnBoost *
          (onFloor ? 1.0 : 0.55) *
          recoverScale *
          patternScale;
        b.vx += dirX * inputMag * steerForce * dt;
        b.vz += dirZ * inputMag * steerForce * dt;
      }
    }

    // Sharp-angle turn line detection for visual VFX events
    const prevSpd = Math.hypot(b.prevVelX, b.prevVelZ);
    const curSpd = Math.hypot(b.vx, b.vz);
    if (prevSpd > 3.6 && curSpd > 3.6 && b.turnLineCooldown <= 0) {
      const dotH = (b.prevVelX * b.vx + b.prevVelZ * b.vz) / (prevSpd * curSpd);
      if (dotH < 0.78) {
        b.turnLineCooldown = 0.09;
        turnEvents.push({
          owner: b.id,
          x: b.x,
          y: b.y,
          z: b.z,
          vx: b.vx,
          vz: b.vz,
          colorHex: activeLayer.emissiveColor,
        });
      }
    }
    b.prevVelX = b.vx;
    b.prevVelZ = b.vz;

    // 6. Floor friction & speed cap
    const speed = Math.hypot(b.vx, b.vz);
    if (onFloor) {
      const floorDragScale =
        (isAwakened ? activeCfg.awakening.floorDragScale : 1.0) *
        (b.state === "stunned" ? 1.65 : 1.0);
      const drag =
        (0.28 + b.stats.tipFriction * 0.24) *
        sim.stadium.floorFrictionMod *
        (b.stats.bladeClass === "Stamina" ? 0.65 : 1) *
        floorDragScale;
      b.vx *= Math.max(0.1, 1 - drag * dt);
      b.vz *= Math.max(0.1, 1 - drag * dt);
    }

    const maxLinearSpeed = isAwakened ? activeCfg.awakening.maxLinearSpeed : 16.5;
    if (speed > maxLinearSpeed) {
      b.vx = (b.vx / speed) * maxLinearSpeed;
      b.vz = (b.vz / speed) * maxLinearSpeed;
    }

    // Integrate kinematics
    b.x += b.vx * dt;
    b.z += b.vz * dt;
    b.vy -= GRAVITY * dt;
    b.y += b.vy * dt;

    const newGroundY = getDishHeight(b.x, b.z, sim.stadium);
    if (b.y < newGroundY) {
      b.y = newGroundY;
      b.vy = b.vy < -2.4 ? -b.vy * 0.22 : 0;
    }

    // Inner Fortress Pillars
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

    // 7. Rim boundary & Ring-Out pocket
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
        b.x = nx * (rimLimit - 0.03);
        b.z = nz * (rimLimit - 0.03);
        if (radialOutSpeed > 0) {
          const wallResist = isAwakened && activeCfg.awakening.wallZeroDrain;
          const wallRestitution =
            wallResist && activeCfg.awakening.wallRestitution !== null
              ? activeCfg.awakening.wallRestitution
              : sim.stadium.arenaShape === "steel_cage"
              ? 0.92
              : 0.80;
          b.vx -= (1 + wallRestitution) * radialOutSpeed * nx;
          b.vz -= (1 + wallRestitution) * radialOutSpeed * nz;
          if (!wallResist) {
            b.rpm = Math.max(
              0,
              b.rpm - Math.min(22, radialOutSpeed * 2.1 * activeCfg.passive.wallDrainScale)
            );
          }
        }
      }
    }

    // 8. RPM spin decay (paused in Practice / Awakening cinematic; Spirit builds strictly on clashes!)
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

    // Visual spin integration
    const visualSpinRatio = Math.min(1.15, b.rpm / 3800);
    const radPerSec =
      b.rpm > BATTLE_CONFIG.spinFinish.spinOutRpmThreshold
        ? 5.5 + visualSpinRatio * 24.5
        : 0;
    b.spinAngle += spinSign * radPerSec * dt;

    updateTilt(b, dt);
    b.tiltX = b.tilt * Math.sin(b.tiltDir);
    b.tiltZ = -b.tilt * Math.cos(b.tiltDir);

    if (b.trail.length === 0 || Math.hypot(b.x - b.trail[0].x, b.z - b.trail[0].z) > 0.16) {
      b.trail.unshift({ x: b.x, y: b.y + 0.04, z: b.z });
      if (b.trail.length > 26) b.trail.pop();
    }
  };

  updateBladeMotion(sim.p1, sim.p2, p1Input);
  updateBladeMotion(sim.p2, sim.p1, p2Input);

  // 9. Blade-to-Blade Collision Resolution (clash.mjs + Dash > Feint > Guard > Dash)
  const b1 = sim.p1;
  const b2 = sim.p2;
  if (!b1.ringOut && !b2.ringOut && !b1.bursted && !b2.bursted && Math.abs(b2.y - b1.y) < 1.25) {
    const hitSpeed = resolveClash(b1, b2, sim.elapsed, sim.clashState);
    b1.tiltX = b1.tilt * Math.sin(b1.tiltDir);
    b1.tiltZ = -b1.tilt * Math.cos(b1.tiltDir);
    b2.tiltX = b2.tilt * Math.sin(b2.tiltDir);
    b2.tiltZ = -b2.tilt * Math.cos(b2.tiltDir);

    if (hitSpeed > 0) {
      const cx = (b1.x + b2.x) * 0.5;
      const cy = (b1.y + b2.y) * 0.5 + 0.15;
      const cz = (b1.z + b2.z) * 0.5;

      const p1Cfg = getBladeCombatConfig(b1.build.layerId);
      const p2Cfg = getBladeCombatConfig(b2.build.layerId);
      const p1Awk = b1.specialBuffTimer > 0;
      const p2Awk = b2.specialBuffTimer > 0;
      const sameSpin = b1.build.spinDirection === b2.build.spinDirection;

      const p1Invincible = b1.invincibleTimer > 0;
      const p2Invincible = b2.invincibleTimer > 0;
      if (p1Invincible && !b1.perfectDodgeConsumed) {
        b1.perfectDodgeConsumed = true;
        b1.freeCounterTimer = p1Cfg.actions.dodge.counterWindowSec;
        perfectDodgeEvents.push({ owner: "p1", x: b1.x, y: b1.y, z: b1.z, slowMoSec: 0.4 });
      }
      if (p2Invincible && !b2.perfectDodgeConsumed) {
        b2.perfectDodgeConsumed = true;
        b2.freeCounterTimer = p2Cfg.actions.dodge.counterWindowSec;
        perfectDodgeEvents.push({ owner: "p2", x: b2.x, y: b2.y, z: b2.z, slowMoSec: 0.4 });
      }

      const p1Act = b1.state === "active" ? b1.activeAction : null;
      const p2Act = b2.state === "active" ? b2.activeAction : null;
      const isDashClash = p1Act === "dash" || p2Act === "dash" || p1Act === "special" || p2Act === "special";

      // One Spirit meter: gains ONLY on real clashes!
      const spiritGain = 14 + Math.min(12, hitSpeed * 1.15);
      b1.spirit = Math.min(100, b1.spirit + spiritGain * b1.stats.ultimateChargeRate);
      b2.spirit = Math.min(100, b2.spirit + spiritGain * b2.stats.ultimateChargeRate);

      let p1DmgTakenScale = p1Invincible ? 0.0 : 1.0;
      let p2DmgTakenScale = p2Invincible ? 0.0 : 1.0;
      let p1DmgDealtScale = b1.freeCounterTimer > 0 && p1Act === "dash" ? p1Cfg.actions.dodge.counterDmgMult : 1.0;
      let p2DmgDealtScale = b2.freeCounterTimer > 0 && p2Act === "dash" ? p2Cfg.actions.dodge.counterDmgMult : 1.0;
      if (p1Act === "dash" && b1.freeCounterTimer > 0) b1.freeCounterTimer = 0;
      if (p2Act === "dash" && b2.freeCounterTimer > 0) b2.freeCounterTimer = 0;
      let reflectTo1Ratio = 0;
      let reflectTo2Ratio = 0;

      const cdx = b2.x - b1.x;
      const cdz = b2.z - b1.z;
      const cLen = Math.hypot(cdx, cdz) || 1;
      const cNx = cdx / cLen;
      const cNz = cdz / cLen;

      // Apply Triangle Priority: Guard > Dash, Feint > Guard, Dash > Feint
      if (p1Act === "guard" && p2Act === "dash") {
        p1DmgTakenScale *= 1 - p1Cfg.actions.guard.dmgReduction;
        reflectTo2Ratio += p1Cfg.actions.guard.counterReflectRatio;
        b2.vx += cNx * p1Cfg.actions.guard.recoilImpulse;
        b2.vz += cNz * p1Cfg.actions.guard.recoilImpulse;
        b2.state = "stunned";
        b2.stateTimer = p1Cfg.actions.guard.stunInflictSec;
        b2.activeAction = null;
        triangleCounters.push({ winner: "p1", loser: "p2", outcome: "GUARD_BLOCKED_DASH", x: cx, y: cy, z: cz });
      } else if (p2Act === "guard" && p1Act === "dash") {
        p2DmgTakenScale *= 1 - p2Cfg.actions.guard.dmgReduction;
        reflectTo1Ratio += p2Cfg.actions.guard.counterReflectRatio;
        b1.vx -= cNx * p2Cfg.actions.guard.recoilImpulse;
        b1.vz -= cNz * p2Cfg.actions.guard.recoilImpulse;
        b1.state = "stunned";
        b1.stateTimer = p2Cfg.actions.guard.stunInflictSec;
        b1.activeAction = null;
        triangleCounters.push({ winner: "p2", loser: "p1", outcome: "GUARD_BLOCKED_DASH", x: cx, y: cy, z: cz });
      } else if (p1Act === "feint" && p2Act === "guard") {
        p1DmgDealtScale *= p1Cfg.actions.feint.guardBreakDmgMult;
        b1.rpm = Math.min(b1.maxRpm, b1.rpm + p1Cfg.actions.feint.rpmRestore);
        b2.state = "stunned";
        b2.stateTimer = p1Cfg.actions.feint.stunInflictSec;
        b2.activeAction = null;
        triangleCounters.push({ winner: "p1", loser: "p2", outcome: "FEINT_BROKE_GUARD", x: cx, y: cy, z: cz });
      } else if (p2Act === "feint" && p1Act === "guard") {
        p2DmgDealtScale *= p2Cfg.actions.feint.guardBreakDmgMult;
        b2.rpm = Math.min(b2.maxRpm, b2.rpm + p2Cfg.actions.feint.rpmRestore);
        b1.state = "stunned";
        b1.stateTimer = p2Cfg.actions.feint.stunInflictSec;
        b1.activeAction = null;
        triangleCounters.push({ winner: "p2", loser: "p1", outcome: "FEINT_BROKE_GUARD", x: cx, y: cy, z: cz });
      } else if (p1Act === "dash" && p2Act === "feint") {
        p1DmgDealtScale *= p1Cfg.actions.dash.catchFeintDmgMult;
        b2.state = "stunned";
        b2.stateTimer = p1Cfg.actions.dash.catchFeintStunSec;
        b2.activeAction = null;
        triangleCounters.push({ winner: "p1", loser: "p2", outcome: "DASH_CAUGHT_FEINT", x: cx, y: cy, z: cz });
      } else if (p2Act === "dash" && p1Act === "feint") {
        p2DmgDealtScale *= p2Cfg.actions.dash.catchFeintDmgMult;
        b1.state = "stunned";
        b1.stateTimer = p2Cfg.actions.dash.catchFeintStunSec;
        b1.activeAction = null;
        triangleCounters.push({ winner: "p2", loser: "p1", outcome: "DASH_CAUGHT_FEINT", x: cx, y: cy, z: cz });
      } else {
        // Non-triangle passive guard / dash multiplier
        if (p1Act === "guard") {
          p1DmgTakenScale *= 1 - p1Cfg.actions.guard.dmgReduction * 0.65;
        } else if (p1Act === "dash") {
          const dv1 = getDashVariantConfig(p1Cfg.actions.dash, b1.actionVariant);
          p1DmgDealtScale *= dv1.dmgMult;
          b2.vx += cNx * (dv1.knockbackMult - 1) * 3.5;
          b2.vz += cNz * (dv1.knockbackMult - 1) * 3.5;
          if (dv1.rpmSteal && dv1.rpmSteal > 0) applyCappedSpecialRpmDrain(b1, b2, dv1.rpmSteal);
        }
        if (p2Act === "guard") {
          p2DmgTakenScale *= 1 - p2Cfg.actions.guard.dmgReduction * 0.65;
        } else if (p2Act === "dash") {
          const dv2 = getDashVariantConfig(p2Cfg.actions.dash, b2.actionVariant);
          p2DmgDealtScale *= dv2.dmgMult;
          b1.vx -= cNx * (dv2.knockbackMult - 1) * 3.5;
          b1.vz -= cNz * (dv2.knockbackMult - 1) * 3.5;
          if (dv2.rpmSteal && dv2.rpmSteal > 0) applyCappedSpecialRpmDrain(b2, b1, dv2.rpmSteal);
        }
      }

      if (p1Awk && p1Cfg.awakening.clashHitPopVy > 0) b2.vy = Math.max(b2.vy, p1Cfg.awakening.clashHitPopVy);
      if (p2Awk && p2Cfg.awakening.clashHitPopVy > 0) b1.vy = Math.max(b1.vy, p2Cfg.awakening.clashHitPopVy);

      const getAwkGuard = (self: BladeState, foe: BladeState, awk: boolean, cfg: BladeCombatConfig) => {
        if (!awk) return 1.0;
        if (cfg.awakening.stanceConditionalBalance) {
          return self.rpm < foe.rpm ? cfg.awakening.guardMitigation : 1.0;
        }
        return cfg.awakening.guardMitigation;
      };
      const getAwkBoost = (self: BladeState, foe: BladeState, awk: boolean, cfg: BladeCombatConfig) => {
        if (!awk) return 1.0;
        if (cfg.awakening.stanceConditionalBalance) {
          return self.rpm >= foe.rpm ? cfg.awakening.damageBoostMult : 1.0;
        }
        return cfg.awakening.damageBoostMult;
      };

      const impactEnergy = (hitSpeed * 0.95 + Math.abs(b1.rpm - b2.rpm) * 0.0022) * (isDashClash ? 1.25 : 1.0);
      const dmgToB1 =
        impactEnergy *
        (b2.stats.attackForce / Math.max(40, b1.stats.defenseGuard)) *
        (sameSpin ? 1.0 : 1.18) *
        p1DmgTakenScale *
        p2DmgDealtScale *
        getAwkGuard(b1, b2, p1Awk, p1Cfg) *
        getAwkBoost(b2, b1, p2Awk, p2Cfg);
      const dmgToB2 =
        impactEnergy *
        (b1.stats.attackForce / Math.max(40, b2.stats.defenseGuard)) *
        (sameSpin ? 1.0 : 1.18) *
        p2DmgTakenScale *
        p1DmgDealtScale *
        getAwkGuard(b2, b1, p2Awk, p2Cfg) *
        getAwkBoost(b1, b2, p1Awk, p1Cfg);

      let isBurst = false;
      if (!options?.unlimitedPractice && !options?.pauseRpmDrain) {
        let burstLoss1 = dmgToB1 * 0.14;
        let burstLoss2 = dmgToB2 * 0.14;
        if (reflectTo2Ratio > 0) burstLoss2 += burstLoss1 * reflectTo2Ratio;
        if (reflectTo1Ratio > 0) burstLoss1 += burstLoss2 * reflectTo1Ratio;

        b1.burstHp = Math.max(0, b1.burstHp - burstLoss1);
        b2.burstHp = Math.max(0, b2.burstHp - burstLoss2);
        b1.rpm = Math.max(0, b1.rpm - (7.5 + dmgToB1 * 1.95) * p1DmgTakenScale);
        b2.rpm = Math.max(0, b2.rpm - (7.5 + dmgToB2 * 1.95) * p2DmgTakenScale);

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

        const applyClashSteal = (
          thief: BladeState,
          victim: BladeState,
          thiefAwk: boolean,
          cfg: BladeCombatConfig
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

      const awkClashHitStop = Math.max(
        p1Awk ? p1Cfg.awakening.clashHitStopSec : 0,
        p2Awk ? p2Cfg.awakening.clashHitStopSec : 0
      );
      if (isBurst) {
        sim.hitStopTimer = 0.11;
        sim.cinematicTimer = 1.1;
        sim.cinematicFocus = "center";
      } else {
        if (isStrongClash && sim.elapsed - sim.lastStrongClashTime >= BATTLE_CONFIG.clashCinematic.cooldownSec) {
          sim.lastStrongClashTime = sim.elapsed;
          const kuVy = BATTLE_CONFIG.clashCinematic.knockupVy;
          b1.vy = Math.max(b1.vy, kuVy);
          b2.vy = Math.max(b2.vy, kuVy);
          b1.vx -= cNx * 2.2;
          b1.vz -= cNz * 2.2;
          b2.vx += cNx * 2.2;
          b2.vz += cNz * 2.2;
        }
        if (isHeavyHit || triangleCounters.length > 0) {
          sim.hitStopTimer = Math.max(sim.hitStopTimer, BATTLE_CONFIG.heavyHit.hitStopSec);
        } else if (awkClashHitStop > 0) {
          sim.hitStopTimer = awkClashHitStop;
        } else if (isDashClash) {
          sim.hitStopTimer = 0.012;
        }
      }

      sim.clashCount += 1;
      sim.maxImpactForce = Math.max(sim.maxImpactForce, +(impactEnergy * 18).toFixed(1));
      b1.lastHitAge = 0;
      b2.lastHitAge = 0;

      clashes.push({
        x: cx,
        y: cy,
        z: cz,
        force: impactForceNorm,
        isBurst,
        isSpecial: p1Awk || p2Awk,
        isDashClash: isDashClash || hitSpeed > 7.5,
        isHeavyHit: isHeavyHit || triangleCounters.length > 0,
        isStrongClash,
      });
    }
  }

  if (options?.pauseRpmDrain) {
    sim.p1.rpm = Math.max(sim.p1.rpm, preStepRpm1);
    sim.p2.rpm = Math.max(sim.p2.rpm, preStepRpm2);
  }

  // 10. Win / Finish evaluation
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
    triangleCounters,
    dodgeEvents,
    perfectDodgeEvents,
    turnEvents,
    specialTriggered,
    specialsTriggered,
    dashTriggered,
    comboTriggered,
  };
}
