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
import {
  BALANCE_CONFIG,
  BladeBalanceStats,
  getBladeBalanceStats,
} from "@/config/balanceConfig";
import { ClashState, resolveClash, updateTilt } from "@/engine/clash.mjs";
import { PhysicsEngineWorld } from "@/engine/PhysicsEngineWorld";
import { LoadedArenaRail, loadArenaMap } from "@/engine/mapLoader";
import {
  createInitialDataMoveRuntime,
  DataMoveRuntime,
  DataMoveSpec,
  DataMoveTimelineEvent,
  getDataMove,
  getDataMoveKnockbackScale,
  getDataMoveSteeringScale,
  interruptDataMove,
  stepDataMove,
  tryStartDataMove,
} from "@/engine/moveEngine";

export type { ActionDirectionVariant, MovementPatternType, TopActionState, TopActionType };

export interface ControlInput {
  moveX: number; // -1..1
  moveZ: number; // -1..1
  /** Primary triangle & special action input. */
  action?: "dash" | "guard" | "special" | null;
  /** True when holding Back relative to movement/opponent (turns Guard into Feint). */
  backHeld?: boolean;
  /** 360° directional vector for X + Arrow Dodge (0.25s i-frames, 0.75s cooldown, 10 SP). */
  dodgeDir?: { x: number; z: number } | null;
  /** Jump, Meteor Slam, and classic Blade Combo Arts. */
  dash?: boolean;
  jump?: boolean;
  special?: boolean;
  dashAimX?: number;
  dashAimZ?: number;
  sharpControl?: boolean;
  comboMove?: ComboMoveKind | null;
  strike?: boolean;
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

export interface BlockHitEvent {
  index: number;
  x: number;
  y: number;
  z: number;
  remainingHp: number;
  broken: boolean;
  dmg: number;
}

export interface RailEvent {
  owner: "p1" | "p2";
  kind: "attach" | "perfect_exit";
  x: number;
  y: number;
  z: number;
}

export interface TargetLockEvent {
  owner: "p1" | "p2";
  kind: "window_open" | "perfect_hit" | "early_hit" | "counter_hit" | "missed";
}

export interface ClashEvent {
  x: number;
  y: number;
  z: number;
  force: number;
  impactDirX: number;
  impactDirZ: number;
  isBurst: boolean;
  isCounterBurst?: boolean;
  attackerId?: "p1" | "p2";
  attackerColorHex?: string;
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
  spin: number;
  balance: BladeBalanceStats;
  burstHp: number;
  maxBurstHp: number;
  armourPips: number;
  maxArmourPips: number;
  armorCooldownTimer: number;
  dashCooldownTimer: number;
  knockbackTimer: number;
  r: number;
  m: number;
  tilt: number;
  tiltV: number;
  tiltDir: number;
  tiltX: number;
  tiltZ: number;
  spinAngle: number;

  // Canonical 5-state machine + unified Spirit meter (0..100) + input buffer
  state: TopActionState;
  stateTimer: number;
  activeAction: TopActionType | null;
  actionVariant: ActionDirectionVariant;
  actionApplied: boolean;
  bufferedAction: "dash" | "guard" | "feint" | "special" | null;
  bufferedBackHeld: boolean;
  bufferedTimer: number;
  spBufferedTimer: number;
  spMeter: number; // Special gauge (0..100), hits charge SP at 2x Ultimate's rate
  spirit: number; // Ultimate gauge (0..100)
  specialBuffTimer: number;
  specialFreezeConsumed: boolean;

  // Responsive 360° Dodge i-frames, Perfect-Dodge Counter & Special Movement Patterns
  dodgeCooldownTimer: number;
  dodgeBufferedTimer: number;
  dodgeBufferDirX: number;
  dodgeBufferDirZ: number;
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

  // Classic Jump, Meteor Slam, Aerial Target-Lock, Counter Window & Blade Arts
  jumpCooldown: number;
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
  railDashTimer: number;
  railDashDir: number;
  attachedRailIdx: number | null;
  attachedRailDir: 1 | -1;
  attachedRailDeg: number;
  railReleaseCooldown: number;
  railSpeedStored: number;
  dataMove: DataMoveRuntime;

  ringOut: boolean;
  bursted: boolean;
  aiAnglePhase: number;
  lastHitAge: number;
  trail: Array<{ x: number; y: number; z: number }>;
}

export interface ArenaBlockState {
  index: number;
  x: number;
  z: number;
  halfSize: number;
  hp: number;
  maxHp: number;
  p1Cooldown: number;
  p2Cooldown: number;
}

export interface ArenaSimulation {
  stadium: StadiumConfig;
  p1: BladeState;
  p2: BladeState;
  clashState: ClashState;
  physicsWorld: PhysicsEngineWorld;
  mapBlocks: ArenaBlockState[];
  mapRails: LoadedArenaRail[];
  elapsed: number;
  lastAwakeningTime: number;
  lastStrongClashTime: number;
  hitStopTimer: number;
  cinematicTimer: number;
  cinematicFocus: "p1" | "p2" | "center" | null;
  ultCutscene: { owner: "p1" | "p2"; remaining: number; move: DataMoveSpec } | null;
  clashDuel: {
    active: boolean;
    timer: number;
    duration: number;
    cooldown: number;
    p1Presses: number;
    aiPresses: number;
    targetPresses: number;
    aiTargetTime: number;
    aiNextPressAt: number;
    markerPos: number;
    markerDir: 1 | -1;
    sweetSpotStart: number;
    sweetSpotEnd: number;
    lastRating: "none" | "perfect" | "great" | "ok" | "miss";
    lastTiming: "" | "early" | "late";
  };
  clashCount: number;
  maxImpactForce: number;
  specialsUsed: number;
  finished: boolean;
  result: MatchResultSummary | null;
}

export const BLADE_COLLISION_RADIUS = BALANCE_CONFIG.physics.topRadius;
export const BLADE_WIDTH_W = BLADE_COLLISION_RADIUS * 2; // 1.56m
export const SPEC_TOP_SPEED_MPS = BALANCE_CONFIG.physics.baseTopSpeedMps; // 9 W/s = 14.04 m/s (~4s to cross 35W arena)
export const SPEC_DASH_SPEED_MPS = BALANCE_CONFIG.physics.baseDashSpeedMps; // 18 W/s = 28.08 m/s for 0.3s
export const SPEC_RAIL_ATTACH_DIST = BALANCE_CONFIG.physics.railAttachBandM; // 0.6 W = 0.936m
const GRAVITY = BALANCE_CONFIG.physics.gravity;

function setBladeSpin(b: BladeState, nextSpin: number): void {
  const clamped = Math.max(0, Math.min(BALANCE_CONFIG.spin.max, nextSpin));
  b.spin = clamped;
  b.rpm = clamped * BALANCE_CONFIG.spin.rpmDisplayScale;
}

function addMeter(b: BladeState, rawAmount: number): void {
  if (rawAmount <= 0) return;
  const mult =
    b.spin < BALANCE_CONFIG.meter.lowSpinThreshold
      ? BALANCE_CONFIG.meter.lowSpinMultiplier
      : 1.0;
  b.spirit = Math.min(BALANCE_CONFIG.meter.max, b.spirit + rawAmount * mult);
  b.spMeter = b.spirit;
}

export interface ArenaPillar {
  x: number;
  z: number;
  radius: number;
  height: number;
  restitution?: number;
}

export function getStadiumPillars(stadium: StadiumConfig): ArenaPillar[] {
  if (stadium.mapId) {
    const m = loadArenaMap(stadium.mapId, stadium.dishRadius);
    return m.pillars.map((pil) => ({
      x: pil.x,
      z: pil.z,
      radius: pil.radius,
      height: 0.95,
      restitution: pil.restitution,
    }));
  }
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
      restitution: 0.85,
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
  if (stadium.mapId) {
    const m = loadArenaMap(stadium.mapId, stadium.dishRadius);
    if (m.gaps.length === 0) return false;
    // Spec Section 1: 0 deg is +x, counter-clockwise; Three.js floor uses z = -y.
    let deg = (Math.atan2(-z, x) * 180) / Math.PI;
    if (deg < 0) deg += 360;
    for (let i = 0; i < m.gaps.length; i++) {
      const g = m.gaps[i];
      let target = g.centerDeg % 360;
      if (target < 0) target += 360;
      const rawDiff = Math.abs(deg - target);
      const diff = Math.min(rawDiff, 360 - rawDiff);
      if (diff <= g.halfWidthDeg) return true;
    }
    return false;
  }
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

  const mapSpec = stadium.mapId ? loadArenaMap(stadium.mapId, stadium.dishRadius) : null;
  const mapBlocks: ArenaBlockState[] = mapSpec
    ? mapSpec.blocks.map((blk, index) => ({
        index,
        x: blk.x,
        z: blk.z,
        halfSize: blk.halfSize,
        hp: blk.maxHp,
        maxHp: blk.maxHp,
        p1Cooldown: 0,
        p2Cooldown: 0,
      }))
    : [];
  const mapRails: LoadedArenaRail[] = mapSpec ? mapSpec.rails : [];

  const initBlade = (
    id: "p1" | "p2",
    build: BladeBuild,
    stats: ComputedPhysicsStats,
    launch: LaunchParams,
    sideSign: number
  ): BladeState => {
    const rad = (launch.angleDeg * Math.PI) / 180;
    const baseRadius = stadium.dishRadius * 0.56;
    let startX = sideSign * baseRadius * Math.cos(rad * 0.5);
    let startZ = sideSign * baseRadius * Math.sin(rad * 0.5);
    if (mapSpec) {
      const sp = id === "p1" ? mapSpec.spawns[0] : mapSpec.spawns[1];
      const cosR = Math.cos(rad * 0.25);
      const sinR = Math.sin(rad * 0.25);
      startX = sp.x * cosR - sp.z * sinR;
      startZ = sp.x * sinR + sp.z * cosR;
    }

    const dirSign = launch.spinDir === "cw" ? -1 : 1;
    const len = Math.hypot(startX, startZ) || 1;
    const tx = (-startZ / len) * dirSign;
    const tz = (startX / len) * dirSign;

    const clampedPower = Math.max(35, Math.min(100, launch.power));
    const powerRatio = clampedPower / 100;
    const balance = getBladeBalanceStats(build.layerId);
    const radialInward = (1.6 + powerRatio * 2.2) * 1.0;
    const orbitalSpeed = (4.2 + balance.speed * 2.2) * powerRatio;

    const startSpin =
      clampedPower >= 98
        ? BALANCE_CONFIG.spin.startPerfect
        : clampedPower >= 93
        ? BALANCE_CONFIG.spin.startGood
        : BALANCE_CONFIG.spin.startMiss;
    const maxRpmDisplay = BALANCE_CONFIG.spin.max * BALANCE_CONFIG.spin.rpmDisplayScale;
    const initialRpm = Math.round(startSpin * BALANCE_CONFIG.spin.rpmDisplayScale);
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
      maxRpm: maxRpmDisplay,
      spin: startSpin,
      balance,
      burstHp: boostedBurstHp,
      maxBurstHp: boostedBurstHp,
      armourPips: BALANCE_CONFIG.armor.maxPips,
      maxArmourPips: BALANCE_CONFIG.armor.maxPips,
      armorCooldownTimer: 0,
      dashCooldownTimer: 0,
      knockbackTimer: 0,
      r: BLADE_COLLISION_RADIUS,
      m: BALANCE_CONFIG.physics.baseMass * balance.weight,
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
      spBufferedTimer: 0,
      spMeter: BALANCE_CONFIG.meter.initial,
      spirit: BALANCE_CONFIG.meter.initial,
      specialBuffTimer: 0,
      specialFreezeConsumed: false,
      dodgeCooldownTimer: 0,
      dodgeBufferedTimer: 0,
      dodgeBufferDirX: 0,
      dodgeBufferDirZ: 0,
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
      jumpCooldown: 0,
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
      railDashTimer: 0,
      railDashDir: 1,
      attachedRailIdx: null,
      attachedRailDir: 1,
      attachedRailDeg: 0,
      railReleaseCooldown: 0,
      railSpeedStored: 0,
      dataMove: createInitialDataMoveRuntime(),
      ringOut: false,
      bursted: false,
      aiAnglePhase: id === "p1" ? 0 : Math.PI,
      lastHitAge: 99,
      trail: [],
    };
  };

  const physicsWorld = new PhysicsEngineWorld(
    stadium.dishRadius,
    p1Stats.totalMassGrams,
    p2Stats.totalMassGrams,
    BLADE_COLLISION_RADIUS,
    mapSpec?.pillars ?? [],
    mapSpec?.blocks ?? []
  );

  return {
    stadium,
    p1: initBlade("p1", p1Build, p1Stats, p1Launch, -1),
    p2: initBlade("p2", p2Build, p2Stats, p2Launch, 1),
    clashState: {},
    physicsWorld,
    mapBlocks,
    mapRails,
    elapsed: 0,
    lastAwakeningTime: -999,
    lastStrongClashTime: -999,
    hitStopTimer: 0,
    cinematicTimer: 0,
    cinematicFocus: null,
    ultCutscene: null,
    clashDuel: {
      active: false,
      timer: 0,
      duration: 3.6,
      cooldown: 0,
      p1Presses: 0,
      aiPresses: 0,
      targetPresses: 3,
      aiTargetTime: 1.1,
      aiNextPressAt: 0.72,
      markerPos: 0.08,
      markerDir: 1,
      sweetSpotStart: 0.34,
      sweetSpotEnd: 0.66,
      lastRating: "none",
      lastTiming: "",
    },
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

  const p1DoingDash = target.activeAction === "dash" && (target.state === "windup" || target.state === "active");
  const p1DoingGuard = target.activeAction === "guard" && (target.state === "windup" || target.state === "active");
  const p1DoingFeint = target.activeAction === "feint" && (target.state === "windup" || target.state === "active");
  const targetWindingUpMove = target.dataMove.phase === "windup" && dist < Math.max(8.5, dishR * 0.38);

  let moveX = 0;
  let moveZ = 0;
  let action: "dash" | "guard" | "special" | null = null;
  let backHeld = false;
  const jump = false;
  let comboMove: ComboMoveKind | null = null;
  let dodgeDir: { x: number; z: number } | null = null;

  if (aiR > dishR * 0.88) {
    moveX = (-ai.x / aiR) * 1.15;
    moveZ = (-ai.z / aiR) * 1.15;
  } else {
    const leadSec = Math.min(0.28, dist / 26);
    const ldx = target.x + target.vx * leadSec - ai.x;
    const ldz = target.z + target.vz * leadSec - ai.z;
    const lDist = Math.hypot(ldx, ldz) || 1;
    const lAimX = ldx / lDist;
    const lAimZ = ldz / lDist;
    const spinSignAi = ai.build.spinDirection === "cw" ? -1 : 1;
    const tangX = -lAimZ * spinSignAi;
    const tangZ = lAimX * spinSignAi;
    // Balanced tactical cadence (~33-42s average round across all stadiums)
    const wantOrbit = dist < 8.4 && ai.lastHitAge < 2.25;
    moveX = wantOrbit ? tangX * 0.86 + lAimX * 0.18 : lAimX * 0.76 + tangX * 0.38;
    moveZ = wantOrbit ? tangZ * 0.86 + lAimZ * 0.18 : lAimZ * 0.76 + tangZ * 0.38;
  }

  if (ai.spirit >= BALANCE_CONFIG.moves.ultCost && dist < Math.max(7.2, dishR * 0.36)) {
    action = "special";
  } else if (
    ai.spMeter >= BALANCE_CONFIG.moves.spCost &&
    ai.dataMove.phase === "ready" &&
    ai.dataMove.cooldowns.sp <= 0 &&
    dist < Math.max(6.8, dishR * 0.34) &&
    ai.spin > 16
  ) {
    comboMove = "signature_art";
  } else if (ai.state === "idle") {
    if (targetWindingUpMove && ai.dodgeCooldownTimer <= 0 && diff >= 0.65) {
      dodgeDir = { x: -aimZ, z: aimX };
    } else if (targetWindingUpMove && diff >= 0.45) {
      action = "guard";
    } else if (p1DoingDash && dist < 4.2 && ai.dodgeCooldownTimer <= 0 && diff >= 0.75) {
      dodgeDir = { x: -aimZ, z: aimX };
    } else if (p1DoingDash && dist < 4.2 && diff >= 0.55) {
      action = "guard";
    } else if (p1DoingGuard && dist < 4.2 && diff >= 0.55) {
      action = "guard";
      backHeld = true;
    } else if (p1DoingFeint && ai.dashCooldownTimer <= 0 && ai.spin > 14 && dist < 6.5 && diff >= 0.55) {
      action = "dash";
    } else if (ai.dashCooldownTimer <= 0 && dist > 2.4 && dist < 7.4 && ai.spin > 24 && ai.lastHitAge > 2.65) {
      action = "dash";
    }
  }

  const mLen = Math.hypot(moveX, moveZ) || 1;
  return {
    moveX: (moveX / mLen) * (0.46 + diff * 0.28),
    moveZ: (moveZ / mLen) * (0.46 + diff * 0.28),
    action,
    backHeld,
    dodgeDir,
    dash: action === "dash",
    jump,
    special: action === "special",
    comboMove,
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
    // Dodge can cancel idle, windup, recover, or non-special active moves for crisp responsiveness
    const canCancelState =
      blade.activeAction !== "special" &&
      blade.activeAction !== "dodge";
    if (!canCancelState || blade.dodgeCooldownTimer > 0) {
      return false;
    }
    blade.dodgeCooldownTimer = BALANCE_CONFIG.moves.dodgeCooldownSec;
    blade.invincibleTimer = BALANCE_CONFIG.moves.dodgeActiveSec;
    blade.perfectDodgeConsumed = false;
    if (
      cfg.presentation.dodgeTrailPreset === "gold_shield_flash" ||
      cfg.presentation.dodgeTrailPreset === "stone_wall_brace"
    ) {
      blade.shieldBuffTimer = Math.max(blade.shieldBuffTimer, 0.36);
    }
    blade.bufferedAction = null;
    blade.bufferedTimer = 0;
    blade.state = "active";
    blade.stateTimer = BALANCE_CONFIG.moves.dodgeActiveSec;
    blade.activeAction = "dodge";
    blade.actionVariant = "neutral";
    blade.actionApplied = false;
    return true;
  }

  if (blade.state !== "idle") return false;

  if (action === "special") {
    if (blade.spirit < BALANCE_CONFIG.moves.ultCost) return false;
    if (sim.elapsed - sim.lastAwakeningTime < 5.0) return false;
    blade.spirit = Math.max(0, blade.spirit - BALANCE_CONFIG.moves.ultCost);
    blade.spMeter = blade.spirit;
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
    blade.specialFreezeConsumed = false;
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
    if (!isFreeCounter && blade.dashCooldownTimer > 0) return false;
    if (blade.spin <= BALANCE_CONFIG.spin.minActionSpin) return false;
    if (!isFreeCounter) {
      setBladeSpin(blade, blade.spin - BALANCE_CONFIG.spin.dashCost);
      blade.dashCooldownTimer = BALANCE_CONFIG.moves.dashCooldownSec;
    }
    blade.state = "windup";
    blade.stateTimer = Math.min(0.04, cfg.actions.dash.windupSec * 0.45);
    blade.activeAction = "dash";
    blade.actionVariant = variant;
    blade.actionApplied = false;
    blade.railDashDir = blade.build.spinDirection === "cw" ? 1 : -1;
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

  if (action === "guard") {
    blade.state = "windup";
    blade.stateTimer = cfg.actions.guard.windupSec;
    blade.activeAction = "guard";
    blade.actionVariant = "neutral";
    blade.actionApplied = false;
    return true;
  }

  // Fallback for direct special check
  return foe !== null && false;
}

/** Advance real-time hit-stop freeze owned inside physics. */
export function advanceHitStop(sim: ArenaSimulation, realDt: number): void {
  const cap = Math.max(0.11, BATTLE_CONFIG.heavyHit.hitStopSec);
  if (sim.hitStopTimer > 0) {
    sim.hitStopTimer = Math.max(0, Math.min(cap, sim.hitStopTimer) - realDt);
  }
}

export function triggerBladeSpecial(sim: ArenaSimulation, blade: BladeState, foe: BladeState): boolean {
  const cfg = getBladeCombatConfig(blade.build.layerId);
  return enterBladeAction(sim, blade, foe, cfg, "special", "neutral");
}

function resolveRequestedInput(
  input: ControlInput,
  b: BladeState,
  foe: BladeState
): { action: "dash" | "guard" | "feint" | "special" | null; variant: ActionDirectionVariant } {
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
  const isBack =
    input.backHeld !== undefined
      ? Boolean(input.backHeld)
      : moveMag > 0.15 && dotForward <= -0.35;

  let req: "dash" | "guard" | "feint" | "special" | null = null;
  if (input.action === "special" || input.special) req = "special";
  else if (input.action === "guard") req = isBack ? "feint" : "guard";
  else if (input.action === "dash" || input.dash) req = "dash";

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
  options?: { unlimitedPractice?: boolean; pauseRpmDrain?: boolean; skipPhysicsWorldStep?: boolean }
): {
  clashes: ClashEvent[];
  triangleCounters: TriangleCounterEvent[];
  dodgeEvents: DodgeTriggerEvent[];
  perfectDodgeEvents: PerfectDodgeEvent[];
  turnEvents: TurnStreakEvent[];
  specialTriggered: "p1" | "p2" | null;
  specialsTriggered: ("p1" | "p2")[];
  dashTriggered: "p1" | "p2" | null;
  jumpTriggered: "p1" | "p2" | null;
  comboTriggered: ComboTriggerEvent | null;
  meteorImpacts: MeteorImpactEvent[];
  targetLockEvent: TargetLockEvent | null;
  blockHits: BlockHitEvent[];
  railEvents: RailEvent[];
  moveTimelineEvents: DataMoveTimelineEvent[];
  ultCutsceneEvent: { owner: "p1" | "p2"; move: DataMoveSpec; stage: "start" | "end" } | null;
  clashDuelEvent: { outcome: "win" | "timeout"; owner: "p1" | "p2" } | null;
} {
  const clashes: ClashEvent[] = [];
  const triangleCounters: TriangleCounterEvent[] = [];
  const dodgeEvents: DodgeTriggerEvent[] = [];
  const perfectDodgeEvents: PerfectDodgeEvent[] = [];
  const turnEvents: TurnStreakEvent[] = [];
  const meteorImpacts: MeteorImpactEvent[] = [];
  const blockHits: BlockHitEvent[] = [];
  const railEvents: RailEvent[] = [];
  const moveTimelineEvents: DataMoveTimelineEvent[] = [];
  let specialTriggered: "p1" | "p2" | null = null;
  const specialsTriggered: ("p1" | "p2")[] = [];
  let dashTriggered: "p1" | "p2" | null = null;
  let jumpTriggered: "p1" | "p2" | null = null;
  let comboTriggered: ComboTriggerEvent | null = null;
  let targetLockEvent: TargetLockEvent | null = null;
  let ultCutsceneEvent: { owner: "p1" | "p2"; move: DataMoveSpec; stage: "start" | "end" } | null = null;
  let clashDuelEvent: { outcome: "win" | "timeout"; owner: "p1" | "p2" } | null = null;

  const emptyResult = () => ({
    clashes,
    triangleCounters,
    dodgeEvents,
    perfectDodgeEvents,
    turnEvents,
    specialTriggered,
    specialsTriggered,
    dashTriggered,
    jumpTriggered,
    comboTriggered,
    meteorImpacts,
    targetLockEvent,
    blockHits,
    railEvents,
    moveTimelineEvents,
    ultCutsceneEvent,
    clashDuelEvent,
  });

  if (sim.finished) {
    return emptyResult();
  }

  // Section 5: ULT 1.2s cut scene freezes both tops, the meter and all timers
  if (sim.ultCutscene && sim.ultCutscene.remaining > 0) {
    sim.ultCutscene.remaining = Math.max(0, sim.ultCutscene.remaining - dt);
    if (sim.ultCutscene.remaining <= 0) {
      const ended = sim.ultCutscene;
      sim.ultCutscene = null;
      ultCutsceneEvent = { owner: ended.owner, move: ended.move, stage: "end" };
    }
    return emptyResult();
  }

  if (sim.cinematicTimer > 0) {
    sim.cinematicTimer = Math.max(0, sim.cinematicTimer - dt);
    if (sim.cinematicTimer === 0) sim.cinematicFocus = null;
  }

  if (sim.hitStopTimer > 0) {
    sim.hitStopTimer = Math.max(0, sim.hitStopTimer - dt);
    return emptyResult();
  }

  sim.elapsed += dt;
  if (sim.clashDuel.cooldown > 0) {
    sim.clashDuel.cooldown = Math.max(0, sim.clashDuel.cooldown - dt);
  }
  if (sim.clashDuel.active) {
    const duel = sim.clashDuel;
    const resolveDuel = (winner: BladeState, loser: BladeState, outcome: "win" | "timeout") => {
      duel.active = false;
      duel.timer = 0;
      const dx = loser.x - winner.x;
      const dz = loser.z - winner.z;
      const d = Math.hypot(dx, dz) || 1;
      const kb = BALANCE_CONFIG.clashDuel.knockbackSpeed / Math.max(0.4, loser.balance.weight);
      loser.vx += (dx / d) * kb;
      loser.vz += (dz / d) * kb;
      loser.vy = Math.max(loser.vy, 3.0);
      loser.lastHitAge = 0;
      loser.knockbackTimer = 0.65;
      if (!options?.unlimitedPractice) {
        setBladeSpin(loser, loser.spin - BALANCE_CONFIG.clashDuel.loserSpinLoss);
      }
      if (BALANCE_CONFIG.clashDuel.winnerMeterBonus > 0) {
        addMeter(winner, BALANCE_CONFIG.clashDuel.winnerMeterBonus);
      }
      clashDuelEvent = { outcome, owner: winner.id };
    };

    // Oscillate marker across the clash bar (Apex Spin rhythm feel)
    duel.markerPos += duel.markerDir * 1.45 * dt;
    if (duel.markerPos >= 1) {
      duel.markerPos = 1;
      duel.markerDir = -1;
    } else if (duel.markerPos <= 0) {
      duel.markerPos = 0;
      duel.markerDir = 1;
    }

    if (p1Input.strike && !sim.p1.ringOut && !sim.p1.bursted) {
      const center = (duel.sweetSpotStart + duel.sweetSpotEnd) * 0.5;
      const halfW = Math.max(0.06, (duel.sweetSpotEnd - duel.sweetSpotStart) * 0.5);
      const signedOffset = duel.markerPos - center;
      const absFrac = Math.abs(signedOffset) / halfW;
      if (absFrac <= 1.0) {
        duel.p1Presses += 1;
        duel.lastRating = absFrac <= 0.35 ? "perfect" : absFrac <= 0.72 ? "great" : "ok";
        duel.lastTiming = absFrac <= 0.35 ? "" : signedOffset < 0 ? "early" : "late";
        const nextCenter = 0.28 + Math.random() * 0.44;
        duel.sweetSpotStart = Math.max(0.08, nextCenter - 0.16);
        duel.sweetSpotEnd = Math.min(0.92, nextCenter + 0.16);
      } else {
        duel.lastRating = "miss";
        duel.lastTiming = signedOffset < 0 ? "early" : "late";
      }
      if (duel.p1Presses >= duel.targetPresses) {
        resolveDuel(sim.p1, sim.p2, "win");
      }
    } else if (p2Input.strike && !sim.p2.ringOut && !sim.p2.bursted) {
      const center = (duel.sweetSpotStart + duel.sweetSpotEnd) * 0.5;
      const halfW = Math.max(0.06, (duel.sweetSpotEnd - duel.sweetSpotStart) * 0.5);
      if (Math.abs(duel.markerPos - center) <= halfW) {
        duel.aiPresses += 1;
        if (duel.aiPresses >= duel.targetPresses) {
          resolveDuel(sim.p2, sim.p1, "timeout");
        }
      }
    }

    if (duel.active) {
      const elapsedDuel = duel.duration - duel.timer;
      if (elapsedDuel >= duel.aiNextPressAt) {
        if (Math.random() < 0.72) duel.aiPresses += 1;
        duel.aiNextPressAt = elapsedDuel + 0.78 + Math.random() * 0.34;
        if (duel.aiPresses >= duel.targetPresses) {
          resolveDuel(sim.p2, sim.p1, "timeout");
        }
      }
    }

    if (duel.active) {
      duel.timer = Math.max(0, duel.timer - dt);
      if (duel.timer <= 0) {
        if (duel.p1Presses >= duel.aiPresses) resolveDuel(sim.p1, sim.p2, "win");
        else resolveDuel(sim.p2, sim.p1, "timeout");
      }
    }
  }
  const pillars = getStadiumPillars(sim.stadium);
  for (let bi = 0; bi < sim.mapBlocks.length; bi++) {
    sim.mapBlocks[bi].p1Cooldown = Math.max(0, sim.mapBlocks[bi].p1Cooldown - dt);
    sim.mapBlocks[bi].p2Cooldown = Math.max(0, sim.mapBlocks[bi].p2Cooldown - dt);
  }
  const preStepSpin1 = sim.p1.spin;
  const preStepSpin2 = sim.p2.spin;

  const updateBladeMotion = (b: BladeState, foe: BladeState, input: ControlInput) => {
    const activeLayer = getLayerById(b.build.layerId);
    const activeCfg = getBladeCombatConfig(activeLayer.id);

    if (b.ringOut || b.bursted) {
      b.vy -= GRAVITY * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      setBladeSpin(b, b.spin - 24 * dt);
      return;
    }

    const isAwakened = b.specialBuffTimer > 0;
    const rate = 1.0;

    b.lastHitAge += dt;
    b.armorCooldownTimer = Math.max(0, b.armorCooldownTimer - dt);
    b.dashCooldownTimer = Math.max(0, b.dashCooldownTimer - dt);
    b.knockbackTimer = Math.max(0, b.knockbackTimer - dt);
    b.specialBuffTimer = Math.max(0, b.specialBuffTimer - dt);
    b.dodgeCooldownTimer = Math.max(0, b.dodgeCooldownTimer - dt * (b.freeCounterTimer > 0 ? 1.5 : 1.0));
    b.dodgeBufferedTimer = Math.max(0, b.dodgeBufferedTimer - dt);
    b.invincibleTimer = Math.max(0, b.invincibleTimer - dt);
    b.freeCounterTimer = Math.max(0, b.freeCounterTimer - dt);
    b.turnLineCooldown = Math.max(0, b.turnLineCooldown - dt);
    b.patternTimer = Math.max(0, b.patternTimer - dt);
    if (b.patternTimer === 0) b.patternType = null;

    b.jumpCooldown = Math.max(0, b.jumpCooldown - dt * rate);
    b.surgeBuffTimer = Math.max(0, b.surgeBuffTimer - dt);
    b.shieldBuffTimer = Math.max(0, b.shieldBuffTimer - dt);
    b.comboArtCooldown = Math.max(0, b.comboArtCooldown - dt * rate);
    b.counterLockActiveTimer = Math.max(0, b.counterLockActiveTimer - dt);
    b.counterCooldownTimer = Math.max(0, b.counterCooldownTimer - dt);
    if (b.counterLockWindowTimer > 0) b.counterLockWindowTimer = Math.max(0, b.counterLockWindowTimer - dt);
    if (b.targetLockWindowTimer > 0) {
      b.targetLockWindowTimer = Math.max(0, b.targetLockWindowTimer - dt);
      if (b.targetLockWindowTimer === 0 && b.aerialTargetTimer <= 0 && !targetLockEvent) {
        targetLockEvent = { owner: b.id, kind: "missed" };
      }
    }

    if (b.bufferedTimer > 0) {
      b.bufferedTimer = Math.max(0, b.bufferedTimer - dt);
      if (b.bufferedTimer === 0) {
        b.bufferedAction = null;
        b.bufferedBackHeld = false;
      }
    }
    if (b.spBufferedTimer > 0) {
      b.spBufferedTimer = Math.max(0, b.spBufferedTimer - dt);
    }

    // 0. Responsive 360° Dodge (X + Arrow or Double-Tap Arrow + 0.18s input buffer!)
    if (input.dodgeDir && (input.dodgeDir.x !== 0 || input.dodgeDir.z !== 0)) {
      const dMag = Math.hypot(input.dodgeDir.x, input.dodgeDir.z) || 1;
      b.dodgeBufferDirX = input.dodgeDir.x / dMag;
      b.dodgeBufferDirZ = input.dodgeDir.z / dMag;
      b.dodgeBufferedTimer = 0.18;
    }
    if (b.dodgeBufferedTimer > 0) {
      if (enterBladeAction(sim, b, foe, activeCfg, "dodge", "neutral")) {
        b.dodgeDirX = b.dodgeBufferDirX;
        b.dodgeDirZ = b.dodgeBufferDirZ;
        b.dodgeBufferedTimer = 0;
        dodgeEvents.push({
          owner: b.id,
          x: b.x,
          y: b.y,
          z: b.z,
          colorHex: activeLayer.emissiveColor,
        });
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

    const groundY = getDishHeight(b.x, b.z, sim.stadium);
    const arrowHeld = Math.hypot(input.moveX, input.moveZ) > 0.15;

    // Physical beat-2 cross-whip for classic Zig-Zag Blitz
    if (b.zigzagPhaseTimer > 0) {
      b.zigzagPhaseTimer = Math.max(0, b.zigzagPhaseTimer - dt);
      if (b.zigzagPhaseTimer <= 0.11 && !b.zigzagCrossTriggered) {
        b.zigzagCrossTriggered = true;
        const zCfg = activeCfg.moveTuning.zigzag;
        b.vx = foeNx * zCfg.crossSpeed;
        b.vz = foeNz * zCfg.crossSpeed;
      }
    }

    // Classic Aerial Target-Lock homing guidance onto rival center
    if (b.aerialTargetTimer > 0 && !foe.ringOut && !foe.bursted) {
      b.aerialTargetTimer = Math.max(0, b.aerialTargetTimer - dt);
      const isPerfectGuide = b.targetLockPerfect;
      const leadTime = isPerfectGuide ? 0.04 : b.aerialTargetTimer > 0.44 ? 0.20 : 0.06;
      const tx = foe.x + foe.vx * leadTime;
      const tz = foe.z + foe.vz * leadTime;
      const hdx = tx - b.x;
      const hdz = tz - b.z;
      const hDist = Math.hypot(hdx, hdz) || 1;
      const chaseSpeed = isPerfectGuide ? 21.5 : b.aerialTargetTimer > 0.44 ? 13.0 : 16.4;
      const steerGain = isPerfectGuide ? 18.5 : 11.5;
      b.vx += ((hdx / hDist) * chaseSpeed - b.vx) * Math.min(1, steerGain * dt);
      b.vz += ((hdz / hDist) * chaseSpeed - b.vz) * Math.min(1, steerGain * dt);
      if (!b.aerialLockDive && (b.aerialTargetTimer <= (isPerfectGuide ? 0.36 : 0.46) || (hDist < 1.55 && b.vy < 4.5))) {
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

    // 1. Classic Jump & Combo Arts (can trigger cleanly whenever idle/airborne)
    let comboHandled = false;
    if (input.comboMove && b.state !== "stunned") {
      const moves = getBladeMoveSet(b.build.layerId);
      const chosenMove = moves.find((m) => m.kind === input.comboMove) ?? moves[0];
      const tuning = activeCfg.moveTuning;

      if (input.comboMove === "zigzag_blitz" && b.comboArtCooldown <= 0 && (b.state === "idle" || b.state === "recover")) {
        const z = tuning.zigzag;
        b.vx = foeTx * z.lateralSpeed + foeNx * z.forwardSpeed;
        b.vz = foeTz * z.lateralSpeed + foeNz * z.forwardSpeed;
        b.zigzagPhaseTimer = 0.24;
        b.zigzagCrossTriggered = false;
        b.surgeBuffTimer = Math.max(b.surgeBuffTimer, z.surgeSec);
        if (z.shieldSec > 0) b.shieldBuffTimer = Math.max(b.shieldBuffTimer, z.shieldSec);
        if (z.rpmBoost > 0) b.rpm = Math.min(b.maxRpm, b.rpm + z.rpmBoost);
        b.comboArtCooldown = 2.6;
        b.spirit = Math.min(100, b.spirit + 8 * b.stats.ultimateChargeRate);
        b.state = "active";
        b.stateTimer = 0.55;
        b.activeAction = "dash";
        b.actionApplied = true;
        b.specialFreezeConsumed = false;
        dashTriggered = b.id;
        comboHandled = true;
        comboTriggered = { owner: b.id, kind: "zigzag_blitz", moveName: chosenMove.name, shortEffect: chosenMove.shortEffect, colorHex: activeLayer.emissiveColor };
      } else if (input.comboMove === "meteor_strike" && b.comboArtCooldown <= 0) {
        const m = tuning.meteor;
        if (b.y <= groundY + 0.35) b.vy = m.hopVy + b.stats.orbitalGrip * 0.5;
        else b.vy = Math.min(-10.5, b.vy - 9.5);
        b.vx = foeNx * m.diveVx;
        b.vz = foeNz * m.diveVx;
        if (m.selfRpmBoost > 0) b.rpm = Math.min(b.maxRpm, b.rpm + m.selfRpmBoost);
        b.meteorDiveActive = true;
        b.jumpCooldown = 1.2;
        b.comboArtCooldown = 2.6;
        b.spirit = Math.min(100, b.spirit + 10 * b.stats.ultimateChargeRate);
        b.state = "active";
        b.stateTimer = 0.65;
        b.activeAction = "dash";
        b.actionApplied = true;
        b.specialFreezeConsumed = false;
        jumpTriggered = b.id;
        dashTriggered = b.id;
        comboHandled = true;
        comboTriggered = { owner: b.id, kind: "meteor_strike", moveName: chosenMove.name, shortEffect: chosenMove.shortEffect, colorHex: activeLayer.emissiveColor };
      } else if (input.comboMove === "signature_art") {
        // Remember an SP press for 0.15s if pressed early before ready/cooldown clears
        b.spBufferedTimer = 0.15;
      } else if ((input.comboMove === "aerial_intercept" || input.comboMove === "target_lock_finisher") && b.comboArtCooldown <= 0) {
        if (input.comboMove === "aerial_intercept" && b.targetLockWindowTimer <= 0) {
          b.targetLockWindowTimer = 0.90;
          targetLockEvent = { owner: b.id, kind: "window_open" };
          comboHandled = true;
        } else {
          const isSweet = b.targetLockWindowTimer >= 0.28 && b.targetLockWindowTimer <= 0.68;
          b.targetLockWindowTimer = 0;
          b.targetLockPerfect = isSweet;
          targetLockEvent = { owner: b.id, kind: isSweet ? "perfect_hit" : "early_hit" };
          const a = tuning.aerial;
          b.vy = Math.max(b.vy, isSweet ? a.perfectVaultVy : a.vaultVy);
          const ls = isSweet ? a.perfectLockSpeed : a.lockSpeed;
          b.vx = foeNx * ls;
          b.vz = foeNz * ls;
          b.aerialTargetTimer = isSweet ? 0.72 : 0.85;
          b.aerialLockDive = false;
          b.comboArtCooldown = 2.6;
          b.spirit = Math.min(100, b.spirit + (isSweet ? 14 : 10) * b.stats.ultimateChargeRate);
          b.state = "active";
          b.stateTimer = 0.68;
          b.activeAction = "dash";
          b.actionApplied = true;
          b.specialFreezeConsumed = false;
          jumpTriggered = b.id;
          dashTriggered = b.id;
          comboHandled = true;
          comboTriggered = {
            owner: b.id,
            kind: isSweet ? "target_lock_finisher" : "aerial_intercept",
            moveName: isSweet ? `${chosenMove.name} ★ PERFECT` : chosenMove.name,
            shortEffect: isSweet ? "Gold Sweet-Spot · +22 DMG!" : chosenMove.shortEffect,
            colorHex: isSweet ? "#facc15" : activeLayer.emissiveColor,
          };
        }
      } else if (
        input.comboMove === "counter_lock_intercept" &&
        (b.counterLockWindowTimer > 0 || b.freeCounterTimer > 0) &&
        b.comboArtCooldown <= 0
      ) {
        b.counterLockWindowTimer = 0;
        b.freeCounterTimer = 0;
        b.vy = Math.max(b.vy, 11.2);
        b.vx = foeNx * 18.8;
        b.vz = foeNz * 18.8;
        b.aerialTargetTimer = 0.66;
        b.aerialLockDive = false;
        b.counterLockActiveTimer = 0.66;
        b.targetLockPerfect = true;
        b.shieldBuffTimer = Math.max(b.shieldBuffTimer, 1.0);
        b.surgeBuffTimer = Math.max(b.surgeBuffTimer, 2.4);
        b.comboArtCooldown = 2.6;
        b.spirit = Math.min(100, b.spirit + 14 * b.stats.ultimateChargeRate);
        b.state = "active";
        b.stateTimer = 0.60;
        b.activeAction = "dash";
        b.actionApplied = true;
        b.specialFreezeConsumed = false;
        targetLockEvent = { owner: b.id, kind: "counter_hit" };
        jumpTriggered = b.id;
        dashTriggered = b.id;
        comboHandled = true;
        comboTriggered = {
          owner: b.id,
          kind: "counter_lock_intercept",
          moveName: "CROSS-COUNTER INTERCEPT",
          shortEffect: "Parry Counter Strike · High DMG!",
          colorHex: "#38bdf8",
        };
      }
    }

    // Drain 0.15s early SP input buffer seamlessly
    if (b.spBufferedTimer > 0 && b.state !== "stunned") {
      const dataSp = getDataMove(b.build.layerId, "sp");
      if (dataSp) {
        if (tryStartDataMove(b.id, b.dataMove, dataSp, b, foe, moveTimelineEvents)) {
          b.spBufferedTimer = 0;
          comboHandled = true;
        }
      } else if (b.comboArtCooldown <= 0 && (b.state === "idle" || b.state === "recover")) {
        const moves = getBladeMoveSet(b.build.layerId);
        const chosenMove = moves.find((m) => m.kind === "signature_art") ?? moves[0];
        const art = activeCfg.signatureArt;
        b.spBufferedTimer = 0;
        b.comboArtCooldown = 3.0;
        b.spirit = Math.min(100, b.spirit + 10 * b.stats.ultimateChargeRate);
        b.state = "windup";
        b.stateTimer = art.windupSec;
        b.activeAction = "signature_art";
        b.actionVariant = "neutral";
        b.actionApplied = false;
        b.specialFreezeConsumed = false;
        comboHandled = true;
        comboTriggered = { owner: b.id, kind: "signature_art", moveName: chosenMove.name, shortEffect: chosenMove.shortEffect, colorHex: activeLayer.emissiveColor };
      }
    }

    // Classic Space Jump (and Airborne Dash -> Meteor Slam!)
    let didJump = false;
    if (!comboHandled && input.jump && b.jumpCooldown <= 0 && b.y <= groundY + 0.30 && b.rpm > 180) {
      b.vy = 10.2 + b.stats.orbitalGrip * 0.85;
      b.jumpCooldown = 1.25;
      b.spirit = Math.min(100, b.spirit + 5 * b.stats.ultimateChargeRate);
      didJump = true;
      jumpTriggered = b.id;
    }

    // Airborne Dash slams down into Meteor Dive (ignore initial 0.45s launch drop & avoid double-spending after Meteor Dive)!
    if (
      !comboHandled &&
      !b.meteorDiveActive &&
      (input.action === "dash" || input.dash) &&
      (didJump || (b.y > groundY + 0.40 && (sim.elapsed > 0.45 || b.jumpCooldown > 0))) &&
      b.spirit >= 15
    ) {
      b.spirit = Math.max(0, b.spirit - 15);
      b.vy = Math.min(-10.5, b.vy - 8.5);
      b.vx += foeNx * 11.2;
      b.vz += foeNz * 11.2;
      b.meteorDiveActive = true;
      b.state = "active";
      b.stateTimer = 0.55;
      b.activeAction = "dash";
      b.actionApplied = true;
      dashTriggered = b.id;
      comboHandled = true;
    }

    // 2. State machine input request + 0.15s input buffer (Dash / Guard / Feint / Special)
    const requested = comboHandled ? { action: null, variant: "neutral" as ActionDirectionVariant } : resolveRequestedInput(input, b, foe);
    if (requested.action && b.state !== "idle") {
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
      const dataUlt = execAction === "special" ? getDataMove(b.build.layerId, "ult") : null;
      if (execAction === "special" && dataUlt) {
        // One ULT at a time; if both press, the first wins and the other keeps its meter
        if (!sim.ultCutscene && tryStartDataMove(b.id, b.dataMove, dataUlt, b, foe, moveTimelineEvents)) {
          b.specialBuffTimer = activeCfg.actions.special.auraDurationSec;
          sim.ultCutscene = { owner: b.id, remaining: 1.2, move: dataUlt };
          sim.specialsUsed += 1;
          sim.lastAwakeningTime = sim.elapsed;
          ultCutsceneEvent = { owner: b.id, move: dataUlt, stage: "start" };
        }
      } else if (
        !(execAction === "special" && sim.ultCutscene) &&
        enterBladeAction(sim, b, foe, activeCfg, execAction, execVariant, arrowHeld)
      ) {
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

    // 3. Advance 5-state machine: idle | windup | active | recover | stunned
    if (b.state !== "idle") {
      const phaseRate =
        b.activeAction === "special" || b.activeAction === "signature_art" ? 1.0 : rate;
      b.stateTimer = Math.max(0, b.stateTimer - dt * phaseRate);

      if (b.state === "windup" && b.stateTimer <= 0) {
        b.state = "active";
        b.actionApplied = false;
        if (b.activeAction === "dash") b.stateTimer = 0.3;
        else if (b.activeAction === "guard") b.stateTimer = activeCfg.actions.guard.activeSec;
        else if (b.activeAction === "feint") b.stateTimer = activeCfg.actions.feint.activeSec;
        else if (b.activeAction === "signature_art") b.stateTimer = activeCfg.signatureArt.activeSec;
        else b.stateTimer = activeCfg.actions.special.activeSec;
      }

      if (b.state === "active") {
        if (!b.actionApplied) {
          b.actionApplied = true;
          if (b.activeAction === "dodge") {
            const dg = activeCfg.actions.dodge;
            const dodgeMag = Math.max(20.0, Math.min(24.5, dg.impulse * 1.65));
            b.vx = b.dodgeDirX * dodgeMag;
            b.vz = b.dodgeDirZ * dodgeMag;
          } else if (b.activeAction === "dash") {
            const v = getDashVariantConfig(activeCfg.actions.dash, b.actionVariant);
            const inMag = Math.hypot(input.moveX, input.moveZ);
            const dashDirX = inMag > 0.15 ? input.moveX / inMag : foeNx;
            const dashDirZ = inMag > 0.15 ? input.moveZ / inMag : foeNz;
            const dashTanX = -dashDirZ;
            const dashTanZ = dashDirX;
            const sideRatio = Math.abs(v.tangentImpulse) > Math.abs(v.forwardImpulse) ? 0.65 : 0.0;
            const dashMag = SPEC_DASH_SPEED_MPS;
            b.vx = dashDirX * dashMag * (1 - sideRatio * 0.4) + dashTanX * Math.sign(v.tangentImpulse || 1) * dashMag * sideRatio;
            b.vz = dashDirZ * dashMag * (1 - sideRatio * 0.4) + dashTanZ * Math.sign(v.tangentImpulse || 1) * dashMag * sideRatio;
            if (v.liftVy > 0) b.vy = Math.max(b.vy, v.liftVy);
            if (v.railOrbit) b.railDashTimer = 0.01;
          } else if (b.activeAction === "guard") {
            const g = activeCfg.actions.guard;
            b.vx *= g.velocityDamp;
            b.vz *= g.velocityDamp;
          } else if (b.activeAction === "feint") {
            const f = activeCfg.actions.feint;
            b.vx = -foeNx * f.backImpulse + foeTx * f.tangentImpulse;
            b.vz = -foeNz * f.backImpulse + foeTz * f.tangentImpulse;
          } else if (b.activeAction === "signature_art") {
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
            if (art.shieldSec > 0) b.shieldBuffTimer = Math.max(b.shieldBuffTimer, art.shieldSec);
            if (art.aoeRadius > 0 && fDist < art.aoeRadius && !foe.ringOut && !foe.bursted) {
              if (art.aoeRadialImpulse !== 0) {
                foe.vx += foeNx * art.aoeRadialImpulse;
                foe.vz += foeNz * art.aoeRadialImpulse;
              }
              if (art.aoeVy > 0) foe.vy = Math.max(foe.vy, art.aoeVy);
              if (art.stealRpmCap > 0) {
                const dr = Math.min(foe.rpm * art.stealRpmRatio, art.stealRpmCap);
                foe.rpm = Math.max(0, foe.rpm - dr);
                b.rpm = Math.min(b.maxRpm, b.rpm + dr);
                if (art.stealBurstHeal > 0) b.burstHp = Math.min(b.maxBurstHp, b.burstHp + art.stealBurstHeal);
              }
              if (art.hitStopSec > 0) {
                sim.hitStopTimer = Math.max(sim.hitStopTimer, art.hitStopSec);
                b.specialFreezeConsumed = true;
              }
            }
            dashTriggered = b.id;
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
            const specialHitRange = Math.max(2.2, sp.aoeRadius, sp.stealRadius);
            if (sp.hitStopSec > 0 && fDist < specialHitRange && !foe.ringOut && !foe.bursted) {
              sim.hitStopTimer = Math.max(sim.hitStopTimer, sp.hitStopSec);
              b.specialFreezeConsumed = true;
            }
          }
        }

        if (b.activeAction === "dodge" && b.invincibleTimer > 0 && !b.perfectDodgeConsumed && !foe.ringOut && !foe.bursted) {
          const relClosing = -((foe.vx - b.vx) * foeNx + (foe.vz - b.vz) * foeNz);
          const nearIncoming = fDist < 2.25 && (relClosing > 3.5 || foe.activeAction === "dash" || foe.activeAction === "special");
          if (nearIncoming) {
            b.perfectDodgeConsumed = true;
            b.freeCounterTimer = activeCfg.actions.dodge.counterWindowSec;
            perfectDodgeEvents.push({ owner: b.id, x: b.x, y: b.y, z: b.z, slowMoSec: 0.4 });
          }
        } else if (b.activeAction === "dash" && !b.ringOut && !b.bursted) {
          const dashCfg = activeCfg.actions.dash;
          if (
            activeCfg.presentation.energyPreset === "twin_slash_embers" &&
            !b.zigzagCrossTriggered &&
            b.stateTimer <= dashCfg.activeSec * 0.5
          ) {
            // Red Tiger: "pounce, double strike" — crisp second strike lunge!
            b.zigzagCrossTriggered = true;
            b.vx = foeNx * 13.8 + foeTx * 2.2;
            b.vz = foeNz * 13.8 + foeTz * 2.2;
            turnEvents.push({ owner: b.id, x: b.x, y: b.y, z: b.z, vx: b.vx, vz: b.vz, colorHex: activeLayer.emissiveColor });
          } else if (
            activeCfg.presentation.energyPreset === "violet_moon_mist" &&
            b.actionVariant !== "forward"
          ) {
            // Silver Wolf: "circling hunt, rear attack" — hooks behind rival's back!
            const fSpd = Math.hypot(foe.vx, foe.vz);
            const rearX = fSpd > 0.4 ? foe.x - (foe.vx / fSpd) * 1.4 : foe.x - foeNx * 1.4;
            const rearZ = fSpd > 0.4 ? foe.z - (foe.vz / fSpd) * 1.4 : foe.z - foeNz * 1.4;
            const rdx = rearX - b.x;
            const rdz = rearZ - b.z;
            const rLen = Math.hypot(rdx, rdz) || 1;
            b.vx += ((rdx / rLen) * 13.2 - b.vx) * Math.min(1, 6.5 * dt);
            b.vz += ((rdz / rLen) * 13.2 - b.vz) * Math.min(1, 6.5 * dt);
          } else if (b.railDashTimer > 0) {
            b.railDashTimer += dt;
            const v = getDashVariantConfig(dashCfg, b.actionVariant);
            const steerSpeed = 12.8 * v.speedMult;
            b.vx += (foeNx * steerSpeed - b.vx) * Math.min(1, 5.5 * dt);
            b.vz += (foeNz * steerSpeed - b.vz) * Math.min(1, 5.5 * dt);
          }
        }
        if (b.stateTimer <= 0) {
          b.zigzagCrossTriggered = false;
        }

        // Gold Lion: "heavy centre hold, roar push" anchors toward stadium core
        if (
          activeCfg.presentation.energyPreset === "gold_shockwave_crown" &&
          (b.activeAction === "guard" || b.activeAction === "special") &&
          b.y <= groundY + 0.18
        ) {
          b.vx += -b.x * 2.4 * dt;
          b.vz += -b.z * 2.4 * dt;
        }

        if (b.stateTimer <= 0) {
          b.railDashTimer = 0;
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
            else if (b.activeAction === "signature_art") b.stateTimer = activeCfg.signatureArt.recoverSec;
            else b.stateTimer = activeCfg.actions.special.recoverSec;
          }
        }
      } else if ((b.state === "recover" || b.state === "stunned") && b.stateTimer <= 0) {
        b.state = "idle";
        b.activeAction = null;
        b.actionVariant = "neutral";
        b.actionApplied = false;
        b.railDashTimer = 0;
      }
    }

    // Active Meteor Dive downward pull
    if (b.meteorDiveActive && b.vy < 1.2) {
      b.vy -= 26 * dt;
      b.vx += foeNx * 12 * dt;
      b.vz += foeNz * 12 * dt;
    }

    // Awakened passive auras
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
    const onFloor = b.y <= groundY + 0.14;
    const { movement } = BATTLE_CONFIG;

    // 4. Bowl gravity + Orbital tangential curl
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
      b.vx += (b.patternAnchorX + tx - b.x) * 9.5 * dt;
      b.vz += (b.patternAnchorZ + tz - b.z) * 9.5 * dt;
    }

    // 5B. Momentum steering (arrows add force scaled by mass & grip)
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
        const moveSteerScale = getDataMoveSteeringScale(b.dataMove);
        const kbSteerScale = b.knockbackTimer > 0.25 ? 0.22 : 1.0;
        const steerForce =
          (input.sharpControl ? 44.0 : 34.0) *
          (0.65 + (b.stats.orbitalGrip / 1.5) * 0.55) *
          massFactor *
          counterTurnBoost *
          (onFloor ? 1.0 : 0.55) *
          recoverScale *
          patternScale *
          moveSteerScale *
          kbSteerScale;
        b.vx += dirX * inputMag * steerForce * dt;
        b.vz += dirZ * inputMag * steerForce * dt;
      }
    }

    // Sharp-angle turn line detection
    const prevSpd = Math.hypot(b.prevVelX, b.prevVelZ);
    const curSpd = Math.hypot(b.vx, b.vz);
    if (prevSpd > 3.6 && curSpd > 3.6 && b.turnLineCooldown <= 0) {
      const dotH = (b.prevVelX * b.vx + b.prevVelZ * b.vz) / (prevSpd * curSpd);
      if (dotH < 0.78) {
        b.turnLineCooldown = 0.09;
        turnEvents.push({ owner: b.id, x: b.x, y: b.y, z: b.z, vx: b.vx, vz: b.vz, colorHex: activeLayer.emissiveColor });
      }
    }
    b.prevVelX = b.vx;
    b.prevVelZ = b.vz;

    // 6. Floor friction & speed cap (uniform across blades; stamina comes from spin drain + stat table)
    const speed = Math.hypot(b.vx, b.vz);
    if (onFloor) {
      const floorDragScale = b.state === "stunned" ? 1.55 : 1.0;
      const drag =
        BALANCE_CONFIG.physics.floorDragBase *
        sim.stadium.floorFrictionMod *
        floorDragScale;
      b.vx *= Math.max(0.1, 1 - drag * dt);
      b.vz *= Math.max(0.1, 1 - drag * dt);
    }

    // Step data-driven Special Move engine (windup -> active -> recover -> cooldown + non-stacking 80ms hit-stop)
    stepDataMove(
      b.id,
      b.dataMove,
      dt,
      sim.stadium.dishRadius,
      b,
      foe,
      ({ move, canRemovePip, markPipRemoved, spinDamageShare }) => {
        if (!options?.unlimitedPractice) {
          const foeInvuln = foe.invincibleTimer > 0;
          const guardMult =
            foe.state === "active" && foe.activeAction === "guard"
              ? BALANCE_CONFIG.moves.guardMitigation
              : 1.0;
          if (!foeInvuln) {
            const baseSpinDmg =
              move.type === "ult" ? BALANCE_CONFIG.spin.ultLoss : BALANCE_CONFIG.spin.spLoss;
            const totalSpinDmg =
              baseSpinDmg * b.balance.attack * spinDamageShare * guardMult;
            setBladeSpin(foe, foe.spin - totalSpinDmg);
            foe.burstHp = Math.max(foe.armourPips > 0 ? 1 : 0, foe.burstHp - move.hit.damage * spinDamageShare * guardMult);
            foe.knockbackTimer = Math.max(foe.knockbackTimer, 0.55);

            addMeter(b, BALANCE_CONFIG.meter.hitLandedGain * spinDamageShare);
            addMeter(foe, BALANCE_CONFIG.meter.hitTakenGain * spinDamageShare);

            // SP & ULT remove at most 1 armor pip per use (max once per 3s); Burst only on heavy hit at 0 pips
            if (canRemovePip && foe.armorCooldownTimer <= 0) {
              if (foe.armourPips > 0) {
                foe.armourPips = Math.max(0, foe.armourPips - 1);
                foe.armorCooldownTimer = BALANCE_CONFIG.armor.pipCooldownSec;
                markPipRemoved();
              } else if (!BALANCE_CONFIG.armor.burstOnlyHeavyAtZeroPips || move.hit.knockback >= 1.2) {
                foe.armourPips = 0;
                foe.burstHp = 0;
                foe.bursted = true;
                foe.vy = 5.4;
                markPipRemoved();
              }
            }
          }
        }
        // Section 5: Never stack two hit-stops
        if (sim.hitStopTimer <= 0) {
          sim.hitStopTimer = BATTLE_CONFIG.heavyHit.hitStopSec;
        }
      },
      moveTimelineEvents
    );

    const activeDataMove = b.dataMove.activeMove;
    const isSpecDash = b.state === "active" && b.activeAction === "dash";
    const isSpecDodge = b.state === "active" && b.activeAction === "dodge";
    const spdStat = b.balance.speed;
    const baseTopSpeed = isSpecDash
      ? BALANCE_CONFIG.physics.baseDashSpeedMps * spdStat
      : isSpecDodge
      ? 24.5 * spdStat
      : b.knockbackTimer > 0
      ? 36.0
      : BALANCE_CONFIG.physics.baseTopSpeedMps * spdStat;
    const maxLinearSpeed =
      activeDataMove && (b.dataMove.phase === "windup" || b.dataMove.phase === "active")
        ? Math.max(baseTopSpeed, activeDataMove.motion.speed * 15.0 * spdStat)
        : baseTopSpeed;
    if (speed > maxLinearSpeed && b.attachedRailIdx === null) {
      b.vx = (b.vx / speed) * maxLinearSpeed;
      b.vz = (b.vz / speed) * maxLinearSpeed;
    }

    // 6B. Map Rail Riding (Attach within 0.6 W moving roughly along it; +30% speed; dash or rail end releases)
    b.railReleaseCooldown = Math.max(0, b.railReleaseCooldown - dt);
    let rodeMapRailThisStep = false;
    if (sim.mapRails.length > 0) {
      const canRideState =
        onFloor &&
        b.state !== "stunned" &&
        b.activeAction !== "dash" &&
        b.activeAction !== "dodge" &&
        b.activeAction !== "zigzag_blitz" &&
        b.activeAction !== "special" &&
        b.activeAction !== "signature_art" &&
        !b.meteorDiveActive;

      if (b.attachedRailIdx !== null && !canRideState) {
        b.attachedRailIdx = null;
        b.railReleaseCooldown = 0.28;
      }

      if (b.attachedRailIdx === null && b.railReleaseCooldown <= 0 && canRideState) {
        const curR = Math.hypot(b.x, b.z);
        const curSpd = Math.hypot(b.vx, b.vz);
        if (curR > 0.25 && curSpd >= 2.0) {
          // 0 deg is +x, CCW with z = -y -> CCW tangent vector is (z/r, -x/r)
          const ccwTx = b.z / curR;
          const ccwTz = -b.x / curR;
          const align = (b.vx * ccwTx + b.vz * ccwTz) / curSpd;
          if (Math.abs(align) >= 0.34) {
            let deg = (Math.atan2(-b.z, b.x) * 180) / Math.PI;
            if (deg < 0) deg += 360;
            const attachBand = SPEC_RAIL_ATTACH_DIST;
            for (let ri = 0; ri < sim.mapRails.length; ri++) {
              const rail = sim.mapRails[ri];
              if (Math.abs(curR - rail.radius) > attachBand) continue;
              let matchedDeg: number | null = null;
              if (deg >= rail.fromDeg && deg <= rail.toDeg) matchedDeg = deg;
              else if (deg + 360 >= rail.fromDeg && deg + 360 <= rail.toDeg) matchedDeg = deg + 360;
              else if (deg - 360 >= rail.fromDeg && deg - 360 <= rail.toDeg) matchedDeg = deg - 360;
              if (matchedDeg !== null) {
                b.attachedRailIdx = ri;
                b.attachedRailDir = align >= 0 ? 1 : -1;
                b.attachedRailDeg = matchedDeg;
                b.railSpeedStored = Math.min(24.0, curSpd * 1.3);
                b.railDashTimer = Math.max(b.railDashTimer, 0.2);
                railEvents.push({ owner: b.id, kind: "attach", x: b.x, y: b.y, z: b.z });
                break;
              }
            }
          }
        }
      }

      if (b.attachedRailIdx !== null) {
        const rail = sim.mapRails[b.attachedRailIdx];
        if (!rail) {
          b.attachedRailIdx = null;
        } else {
          const degPerSec = ((b.attachedRailDir * b.railSpeedStored) / Math.max(0.4, rail.radius)) * (180 / Math.PI);
          b.attachedRailDeg += degPerSec * dt;
          addMeter(b, BALANCE_CONFIG.meter.railGainPerSec * dt);
          b.railDashTimer = Math.max(b.railDashTimer, 0.14);

          const reachedEnd =
            (b.attachedRailDir > 0 && b.attachedRailDeg >= rail.toDeg) ||
            (b.attachedRailDir < 0 && b.attachedRailDeg <= rail.fromDeg);
          const finalDeg = reachedEnd
            ? b.attachedRailDir > 0
              ? rail.toDeg
              : rail.fromDeg
            : b.attachedRailDeg;
          const finalRad = (finalDeg * Math.PI) / 180;
          const rx = rail.radius * Math.cos(finalRad);
          const rz = -(rail.radius * Math.sin(finalRad));
          const ccwTx = Math.sin(finalRad) * -1;
          const ccwTz = -Math.cos(finalRad);

          b.x = rx;
          b.z = rz;
          b.y = getDishHeight(rx, rz, sim.stadium);
          b.vy = 0;
          b.vx = ccwTx * b.attachedRailDir * b.railSpeedStored;
          b.vz = ccwTz * b.attachedRailDir * b.railSpeedStored;
          rodeMapRailThisStep = true;

          if (reachedEnd) {
            b.attachedRailIdx = null;
            b.railReleaseCooldown = 0.28;
            railEvents.push({ owner: b.id, kind: "perfect_exit", x: rx, y: b.y, z: rz });
          }
        }
      }
    }

    // Kinematics & Meteor Dive Crater Impact!
    if (!rodeMapRailThisStep) {
      b.x += b.vx * dt;
      b.z += b.vz * dt;
      b.vy -= GRAVITY * dt;
      b.y += b.vy * dt;
    }

    const newGroundY = getDishHeight(b.x, b.z, sim.stadium);
    if (b.y < newGroundY) {
      b.y = newGroundY;
      b.aerialTargetTimer = 0;
      b.aerialLockDive = false;
      if (b.meteorDiveActive) {
        b.meteorDiveActive = false;
        meteorImpacts.push({ x: b.x, y: newGroundY + 0.08, z: b.z, owner: b.id, colorHex: activeLayer.emissiveColor });
        if (!foe.ringOut && !foe.bursted) {
          const mCfg = activeCfg.moveTuning.meteor;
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
              foe.rpm = Math.max(0, foe.rpm - mCfg.craterRpmDmg * falloff);
              if (mCfg.rpmSteal > 0) {
                const stolen = Math.min(foe.rpm, mCfg.rpmSteal * falloff);
                foe.rpm = Math.max(0, foe.rpm - stolen);
                b.rpm = Math.min(b.maxRpm, b.rpm + stolen);
              }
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

    // Arena Pillars (solid bounce, restitution 0.7 on maps.json arenas)
    const structTopR = sim.stadium.mapId ? BLADE_COLLISION_RADIUS : BLADE_COLLISION_RADIUS * 0.72;
    for (let p = 0; p < pillars.length; p++) {
      const pil = pillars[p];
      const pilBaseY = getDishHeight(pil.x, pil.z, sim.stadium);
      if (b.y < pilBaseY + pil.height) {
        const pdx = b.x - pil.x;
        const pdz = b.z - pil.z;
        const pDist = Math.hypot(pdx, pdz);
        const minPilDist = pil.radius + structTopR;
        if (pDist < minPilDist) {
          const pnx = pDist > 0.0001 ? pdx / pDist : 1;
          const pnz = pDist > 0.0001 ? pdz / pDist : 0;
          b.x = pil.x + pnx * (minPilDist + 0.015);
          b.z = pil.z + pnz * (minPilDist + 0.015);
          const pvn = b.vx * pnx + b.vz * pnz;
          if (pvn < 0) {
            const pilRest = pil.restitution ?? 0.7;
            b.vx -= (1 + pilRest) * pvn * pnx;
            b.vz -= (1 + pilRest) * pvn * pnz;
          }
        }
      }
    }

    // Destructible Map Blocks (3 HP, dash deals 2, returns next round)
    for (let bi = 0; bi < sim.mapBlocks.length; bi++) {
      const blk = sim.mapBlocks[bi];
      if (blk.hp <= 0) continue;
      const blkBaseY = getDishHeight(blk.x, blk.z, sim.stadium);
      if (b.y >= blkBaseY + 0.85) continue;

      const minX = blk.x - blk.halfSize;
      const maxX = blk.x + blk.halfSize;
      const minZ = blk.z - blk.halfSize;
      const maxZ = blk.z + blk.halfSize;
      const closestX = Math.max(minX, Math.min(maxX, b.x));
      const closestZ = Math.max(minZ, Math.min(maxZ, b.z));
      let bdx = b.x - closestX;
      let bdz = b.z - closestZ;
      const bDist = Math.hypot(bdx, bdz);

      let hitBlock = false;
      let nx = 0;
      let nz = 0;
      if (bDist < structTopR) {
        hitBlock = true;
        if (bDist > 0.0001) {
          nx = bdx / bDist;
          nz = bdz / bDist;
          b.x = closestX + nx * (structTopR + 0.015);
          b.z = closestZ + nz * (structTopR + 0.015);
        } else {
          // Center inside block fallback: push out nearest edge cleanly so top never gets trapped
          const dLeft = Math.abs(b.x - minX);
          const dRight = Math.abs(maxX - b.x);
          const dTop = Math.abs(b.z - minZ);
          const dBot = Math.abs(maxZ - b.z);
          const minEdge = Math.min(dLeft, dRight, dTop, dBot);
          if (minEdge === dLeft) { nx = -1; b.x = minX - structTopR - 0.015; }
          else if (minEdge === dRight) { nx = 1; b.x = maxX + structTopR + 0.015; }
          else if (minEdge === dTop) { nz = -1; b.z = minZ - structTopR - 0.015; }
          else { nz = 1; b.z = maxZ + structTopR + 0.015; }
        }
      }

      if (hitBlock) {
        const vn = b.vx * nx + b.vz * nz;
        if (vn < 0) {
          b.vx -= 1.65 * vn * nx;
          b.vz -= 1.65 * vn * nz;
        }
        const cd = b.id === "p1" ? blk.p1Cooldown : blk.p2Cooldown;
        if (cd <= 0) {
          if (b.id === "p1") blk.p1Cooldown = 0.18;
          else blk.p2Cooldown = 0.18;
          const isDashHit =
            (b.activeAction === "dash" ||
              b.activeAction === "zigzag_blitz" ||
              b.activeAction === "signature_art" ||
              b.activeAction === "special") &&
            (b.state === "active" || b.railDashTimer > 0);
          const dmg = isDashHit ? 2 : 1;
          blk.hp = Math.max(0, blk.hp - dmg);
          if (blk.hp <= 0) {
            sim.physicsWorld.destroyBlock(blk.index, blk.x, blkBaseY, blk.z);
          }
          blockHits.push({
            index: blk.index,
            x: blk.x,
            y: blkBaseY + 0.35,
            z: blk.z,
            remainingHp: blk.hp,
            broken: blk.hp <= 0,
            dmg,
          });
        }
      }
    }

    // 7. Rim boundary & Ring-Out pocket
    const newR = Math.hypot(b.x, b.z);
    const isMappedArena = Boolean(sim.stadium.mapId);
    const rimLimit = isMappedArena ? sim.stadium.dishRadius : sim.stadium.dishRadius * 0.94;
    const pocketHit = isAngleInPocket(b.x, b.z, sim.stadium);

    if (isMappedArena) {
      const pocketTrigger = newR >= rimLimit && pocketHit;
      if (pocketTrigger) {
        b.ringOut = true;
        b.vy = Math.max(b.vy, 3.2);
      } else if (!pocketHit && newR >= rimLimit - structTopR) {
        const nx = b.x / newR;
        const nz = b.z / newR;
        const radialOutSpeed = b.vx * nx + b.vz * nz;
        b.x = nx * (rimLimit - structTopR - 0.02);
        b.z = nz * (rimLimit - structTopR - 0.02);
        if (radialOutSpeed > 0) {
          const wallRestitution = 0.80;
          b.vx -= (1 + wallRestitution) * radialOutSpeed * nx;
          b.vz -= (1 + wallRestitution) * radialOutSpeed * nz;
        }
      }
    } else if (newR >= rimLimit) {
      const nx = b.x / newR;
      const nz = b.z / newR;
      const radialOutSpeed = b.vx * nx + b.vz * nz;
      const ringOutThreshold = BALANCE_CONFIG.physics.ringOutSpeedThreshold;
      const knockedIntoPocket =
        pocketHit &&
        b.lastHitAge < 2.2 &&
        sim.elapsed > 4.0 &&
        radialOutSpeed > ringOutThreshold;
      const flyingOverWall =
        sim.stadium.ringOutOpenings > 0 &&
        b.lastHitAge < 2.2 &&
        sim.elapsed > 4.0 &&
        radialOutSpeed > ringOutThreshold &&
        b.y > sim.stadium.bowlDepth + sim.stadium.rimHeight * 1.1;
      if (knockedIntoPocket || flyingOverWall) {
        b.ringOut = true;
        b.vy = Math.max(b.vy, 3.2);
      } else {
        b.x = nx * (rimLimit - 0.03);
        b.z = nz * (rimLimit - 0.03);
        if (radialOutSpeed > 0) {
          const wallRestitution = sim.stadium.arenaShape === "steel_cage" ? 0.92 : 0.80;
          b.vx -= (1 + wallRestitution) * radialOutSpeed * nx;
          b.vz -= (1 + wallRestitution) * radialOutSpeed * nz;
        }
      }
    }

    // 8. SPIN drain: 1/s divided by stamina
    if (!options?.unlimitedPractice && !options?.pauseRpmDrain) {
      const drainPerSec = BALANCE_CONFIG.spin.drainPerSec / Math.max(0.4, b.balance.stamina);
      setBladeSpin(b, b.spin - drainPerSec * dt);
    } else if (options?.unlimitedPractice) {
      setBladeSpin(b, Math.max(35, b.spin));
    }

    // Visual spin integration
    const visualSpinRatio = Math.min(1.15, b.rpm / 3800);
    const radPerSec = b.rpm > BATTLE_CONFIG.spinFinish.spinOutRpmThreshold ? 5.5 + visualSpinRatio * 24.5 : 0;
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

  // 9. Blade-to-Blade Collision Resolution
  const b1 = sim.p1;
  const b2 = sim.p2;
  if (!b1.ringOut && !b2.ringOut && !b1.bursted && !b2.bursted && Math.abs(b2.y - b1.y) < 1.25) {
    const b1PreVx = b1.vx;
    const b1PreVz = b1.vz;
    const b2PreVx = b2.vx;
    const b2PreVz = b2.vz;
    const clashCfg = {
      restitution: BALANCE_CONFIG.physics.clashRestitution,
      minHitSpeed: BALANCE_CONFIG.physics.clashMinHitSpeed,
      hitCooldown: BALANCE_CONFIG.physics.clashCooldownSec,
      maxSpeed: 32,
      maxTilt: 0.42,
      tiltKick: 0.36,
      spring: 105,
      damping: 12,
      step: 1 / 120,
    };
    const hitSpeed = resolveClash(b1, b2, sim.elapsed, sim.clashState, clashCfg);
    if (hitSpeed > 0) {
      b1.knockbackTimer = Math.max(b1.knockbackTimer, hitSpeed >= 4.0 ? 0.55 : 0.25);
      b2.knockbackTimer = Math.max(b2.knockbackTimer, hitSpeed >= 4.0 ? 0.55 : 0.25);
      const kb1 = getDataMoveKnockbackScale(b1.dataMove);
      const kb2 = getDataMoveKnockbackScale(b2.dataMove);
      const boost: number = BALANCE_CONFIG.physics.clashKnockbackBoost;
      if (kb1 !== 1 || boost !== 1) {
        const s1 = kb1 * boost;
        b1.vx = b1PreVx + (b1.vx - b1PreVx) * s1;
        b1.vz = b1PreVz + (b1.vz - b1PreVz) * s1;
      }
      if (kb2 !== 1 || boost !== 1) {
        const s2 = kb2 * boost;
        b2.vx = b2PreVx + (b2.vx - b2PreVx) * s2;
        b2.vz = b2PreVz + (b2.vz - b2PreVz) * s2;
      }
    }
    b1.tiltX = b1.tilt * Math.sin(b1.tiltDir);
    b1.tiltZ = -b1.tilt * Math.cos(b1.tiltDir);
    b2.tiltX = b2.tilt * Math.sin(b2.tiltDir);
    b2.tiltZ = -b2.tilt * Math.cos(b2.tiltDir);

    if (hitSpeed > 0) {
      b1.railDashTimer = 0;
      b2.railDashTimer = 0;
      if (b1.attachedRailIdx !== null) {
        b1.attachedRailIdx = null;
        b1.railReleaseCooldown = 0.25;
      }
      if (b2.attachedRailIdx !== null) {
        b2.attachedRailIdx = null;
        b2.railReleaseCooldown = 0.25;
      }
      const cx = (b1.x + b2.x) * 0.5;
      const cy = (b1.y + b2.y) * 0.5 + 0.15;
      const cz = (b1.z + b2.z) * 0.5;
      const sepDx = b2.x - b1.x;
      const sepDz = b2.z - b1.z;
      const sepDist = Math.hypot(sepDx, sepDz) || 1;
      const normX = sepDx / sepDist;
      const normZ = sepDz / sepDist;
      const tanX = -normZ;
      const tanZ = normX;
      const relVx = b1.vx - b2.vx;
      const relVz = b1.vz - b2.vz;
      const tanSign = relVx * tanX + relVz * tanZ >= 0 ? 1 : -1;
      const impRawX = relVx * 0.65 + tanX * tanSign * 3.5;
      const impRawZ = relVz * 0.65 + tanZ * tanSign * 3.5;
      const impLen = Math.hypot(impRawX, impRawZ) || 1;
      const impactDirX = impRawX / impLen;
      const impactDirZ = impRawZ / impLen;

      const p1Cfg = getBladeCombatConfig(b1.build.layerId);
      const p2Cfg = getBladeCombatConfig(b2.build.layerId);
      const p1Layer = getLayerById(b1.build.layerId);
      const p2Layer = getLayerById(b2.build.layerId);
      const p1Awk = b1.specialBuffTimer > 0;
      const p2Awk = b2.specialBuffTimer > 0;
      const sameSpin = b1.build.spinDirection === b2.build.spinDirection;

      // Direct hit while Meteor Dive, Aerial Lock, or Counter Lock is active triggers Core Slam!
      const getSpecialHitStop = (actor: BladeState, cfg: BladeCombatConfig): number => {
        if (actor.specialFreezeConsumed) return 0;
        if (actor.state === "active" && actor.activeAction === "special") {
          return cfg.actions.special.hitStopSec;
        }
        if (actor.state === "active" && actor.activeAction === "signature_art") {
          return cfg.signatureArt.hitStopSec;
        }
        if (
          actor.meteorDiveActive ||
          actor.aerialTargetTimer > 0 ||
          actor.counterLockActiveTimer > 0 ||
          actor.zigzagPhaseTimer > 0
        ) {
          return cfg.actions.special.hitStopSec;
        }
        return 0;
      };
      const p1SpecialFreezeSec = getSpecialHitStop(b1, p1Cfg);
      const p2SpecialFreezeSec = getSpecialHitStop(b2, p2Cfg);

      if (b1.meteorDiveActive || b1.aerialTargetTimer > 0 || b1.counterLockActiveTimer > 0) {
        const isPerfect = b1.targetLockPerfect;
        const isTargetLock = b1.aerialTargetTimer > 0 || b1.counterLockActiveTimer > 0;
        b1.meteorDiveActive = false;
        b1.aerialTargetTimer = 0;
        b1.aerialLockDive = false;
        b1.counterLockActiveTimer = 0;
        b1.targetLockPerfect = false;
        meteorImpacts.push({ x: cx, y: cy, z: cz, owner: "p1", colorHex: isPerfect ? "#facc15" : p1Layer.emissiveColor });
        b2.vy = Math.max(b2.vy, isPerfect ? 5.6 : isTargetLock ? 4.8 : 4.2);
        if (!options?.unlimitedPractice && !options?.pauseRpmDrain && b2.invincibleTimer <= 0) {
          b2.burstHp = Math.max(0, b2.burstHp - (isPerfect ? 22 : isTargetLock ? 15 : 12));
          b2.rpm = Math.max(0, b2.rpm - (isPerfect ? 190 : isTargetLock ? 130 : 100));
          if (isTargetLock && p1Cfg.passive.targetLockStealRpm > 0) {
            applyCappedSpecialRpmDrain(b1, b2, p1Cfg.passive.targetLockStealRpm);
          }
        }
      }
      if (b2.meteorDiveActive || b2.aerialTargetTimer > 0 || b2.counterLockActiveTimer > 0) {
        const isPerfect2 = b2.targetLockPerfect;
        const isTargetLock2 = b2.aerialTargetTimer > 0 || b2.counterLockActiveTimer > 0;
        b2.meteorDiveActive = false;
        b2.aerialTargetTimer = 0;
        b2.aerialLockDive = false;
        b2.counterLockActiveTimer = 0;
        b2.targetLockPerfect = false;
        meteorImpacts.push({ x: cx, y: cy, z: cz, owner: "p2", colorHex: isPerfect2 ? "#facc15" : p2Layer.emissiveColor });
        b1.vy = Math.max(b1.vy, isPerfect2 ? 5.6 : isTargetLock2 ? 4.8 : 4.2);
        if (!options?.unlimitedPractice && !options?.pauseRpmDrain && b1.invincibleTimer <= 0) {
          b1.burstHp = Math.max(0, b1.burstHp - (isPerfect2 ? 22 : isTargetLock2 ? 15 : 12));
          b1.rpm = Math.max(0, b1.rpm - (isPerfect2 ? 190 : isTargetLock2 ? 130 : 100));
          if (isTargetLock2 && p2Cfg.passive.targetLockStealRpm > 0) {
            applyCappedSpecialRpmDrain(b2, b1, p2Cfg.passive.targetLockStealRpm);
          }
        }
      }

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
      const isDashClash =
        p1Act === "dash" ||
        p2Act === "dash" ||
        p1Act === "special" ||
        p2Act === "special" ||
        p1Act === "signature_art" ||
        p2Act === "signature_art";

      const p1AttackingPre = p1Act === "dash" || p1Act === "special" || b1.dataMove.phase === "active";
      const p2AttackingPre = p2Act === "dash" || p2Act === "special" || b2.dataMove.phase === "active";
      const p1Closing = b1PreVx * normX + b1PreVz * normZ;
      const p2Closing = -(b2PreVx * normX + b2PreVz * normZ);
      if (p1AttackingPre === p2AttackingPre && Math.abs(p1Closing - p2Closing) < 0.35) {
        // Symmetrical head-on clash: both blades land and earn +10 meter
        addMeter(b1, BALANCE_CONFIG.meter.hitLandedGain);
        addMeter(b2, BALANCE_CONFIG.meter.hitLandedGain);
      } else {
        const p1ScoredHit =
          (p1AttackingPre && !p2AttackingPre) ||
          (p1AttackingPre === p2AttackingPre && p1Closing > p2Closing);
        if (p1ScoredHit) {
          addMeter(b1, BALANCE_CONFIG.meter.hitLandedGain);
          addMeter(b2, BALANCE_CONFIG.meter.hitTakenGain);
        } else {
          addMeter(b2, BALANCE_CONFIG.meter.hitLandedGain);
          addMeter(b1, BALANCE_CONFIG.meter.hitTakenGain);
        }
      }

      let p1DmgTakenScale = p1Invincible ? 0.0 : b1.shieldBuffTimer > 0 ? p1Cfg.passive.shieldMitigation : 1.0;
      let p2DmgTakenScale = p2Invincible ? 0.0 : b2.shieldBuffTimer > 0 ? p2Cfg.passive.shieldMitigation : 1.0;
      let p1DmgDealtScale =
        (b1.surgeBuffTimer > 0 ? p1Cfg.moveTuning.zigzag.dmgBoostMult : 1.0) *
        (b1.freeCounterTimer > 0 && p1Act === "dash" ? p1Cfg.actions.dodge.counterDmgMult : 1.0);
      let p2DmgDealtScale =
        (b2.surgeBuffTimer > 0 ? p2Cfg.moveTuning.zigzag.dmgBoostMult : 1.0) *
        (b2.freeCounterTimer > 0 && p2Act === "dash" ? p2Cfg.actions.dodge.counterDmgMult : 1.0);
      if (p1Act === "dash" && b1.freeCounterTimer > 0) b1.freeCounterTimer = 0;
      if (p2Act === "dash" && b2.freeCounterTimer > 0) b2.freeCounterTimer = 0;

      let reflectTo1Ratio = 0;
      let reflectTo2Ratio = 0;

      const cdx = b2.x - b1.x;
      const cdz = b2.z - b1.z;
      const cLen = Math.hypot(cdx, cdz) || 1;
      const cNx = cdx / cLen;
      const cNz = cdz / cLen;

      // Triangle Priority: Guard > Dash, Feint > Guard, Dash > Feint
      if (p1Act === "guard" && p2Act === "dash") {
        p1DmgTakenScale *= 1 - p1Cfg.actions.guard.dmgReduction;
        reflectTo2Ratio += p1Cfg.actions.guard.counterReflectRatio;
        const recoil = p1Cfg.actions.guard.recoilImpulse / Math.max(0.4, b2.balance.weight);
        b2.vx += cNx * recoil;
        b2.vz += cNz * recoil;
        b2.state = "stunned";
        b2.stateTimer = p1Cfg.actions.guard.stunInflictSec;
        b2.activeAction = null;
        triangleCounters.push({ winner: "p1", loser: "p2", outcome: "GUARD_BLOCKED_DASH", x: cx, y: cy, z: cz });
      } else if (p2Act === "guard" && p1Act === "dash") {
        p2DmgTakenScale *= 1 - p2Cfg.actions.guard.dmgReduction;
        reflectTo1Ratio += p2Cfg.actions.guard.counterReflectRatio;
        const recoil = p2Cfg.actions.guard.recoilImpulse / Math.max(0.4, b1.balance.weight);
        b1.vx -= cNx * recoil;
        b1.vz -= cNz * recoil;
        b1.state = "stunned";
        b1.stateTimer = p2Cfg.actions.guard.stunInflictSec;
        b1.activeAction = null;
        triangleCounters.push({ winner: "p2", loser: "p1", outcome: "GUARD_BLOCKED_DASH", x: cx, y: cy, z: cz });
      } else if (p1Act === "feint" && p2Act === "guard") {
        p1DmgDealtScale *= p1Cfg.actions.feint.guardBreakDmgMult;
        b2.state = "stunned";
        b2.stateTimer = p1Cfg.actions.feint.stunInflictSec;
        b2.activeAction = null;
        triangleCounters.push({ winner: "p1", loser: "p2", outcome: "FEINT_BROKE_GUARD", x: cx, y: cy, z: cz });
      } else if (p2Act === "feint" && p1Act === "guard") {
        p2DmgDealtScale *= p2Cfg.actions.feint.guardBreakDmgMult;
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
        if (p1Act === "guard") {
          p1DmgTakenScale *= 1 - BALANCE_CONFIG.moves.guardMitigation;
        } else if (p1Act === "dash") {
          const dv1 = getDashVariantConfig(p1Cfg.actions.dash, b1.actionVariant);
          const kbPush = ((dv1.knockbackMult - 1) * 3.5) / Math.max(0.4, b2.balance.weight);
          b2.vx += cNx * kbPush;
          b2.vz += cNz * kbPush;
        }
        if (p2Act === "guard") {
          p2DmgTakenScale *= 1 - BALANCE_CONFIG.moves.guardMitigation;
        } else if (p2Act === "dash") {
          const dv2 = getDashVariantConfig(p2Cfg.actions.dash, b2.actionVariant);
          const kbPush = ((dv2.knockbackMult - 1) * 3.5) / Math.max(0.4, b1.balance.weight);
          b1.vx -= cNx * kbPush;
          b1.vz -= cNz * kbPush;
        }
      }

      const impactEnergy = (hitSpeed * 1.15 + Math.abs(b1.spin - b2.spin) * 0.05) * (isDashClash ? 1.42 : 1.0);
      const impactForceNorm = Math.min(1.6, impactEnergy / 9.2);
      const isHeavyHit =
        impactForceNorm >= BALANCE_CONFIG.armor.heavyHitMinForce ||
        hitSpeed >= BALANCE_CONFIG.armor.heavyHitMinSpeed;
      const isStrongClash =
        impactForceNorm >= BATTLE_CONFIG.clashCinematic.strongImpactThreshold || hitSpeed >= 5.8;

      // Spin damage: Light hit -3, Heavy hit -6, multiplied by attacker Attack stat
      const baseSpinHit = isHeavyHit
        ? BALANCE_CONFIG.spin.heavyHitLoss
        : BALANCE_CONFIG.spin.lightHitLoss;
      const dmgToB1 = baseSpinHit * b2.balance.attack * p1DmgTakenScale * p2DmgDealtScale;
      const dmgToB2 = baseSpinHit * b1.balance.attack * p2DmgTakenScale * p1DmgDealtScale;

      let isBurst = false;
      const isCounterBurst = false;
      if (!options?.unlimitedPractice && !options?.pauseRpmDrain) {
        let finalLoss1 = dmgToB1;
        let finalLoss2 = dmgToB2;
        if (reflectTo2Ratio > 0) finalLoss2 += dmgToB1 * reflectTo2Ratio;
        if (reflectTo1Ratio > 0) finalLoss1 += dmgToB2 * reflectTo1Ratio;

        setBladeSpin(b1, b1.spin - finalLoss1);
        setBladeSpin(b2, b2.spin - finalLoss2);
        b1.burstHp = Math.max(b1.armourPips > 0 ? 1 : 0, b1.burstHp - finalLoss1 * 2.2);
        b2.burstHp = Math.max(b2.armourPips > 0 ? 1 : 0, b2.burstHp - finalLoss2 * 2.2);

        // ARMOR: 4 pips. A heavy hit removes 1, max once per 3s. Burst only on a heavy hit at 0 pips.
        if (isHeavyHit) {
          if (b1.invincibleTimer <= 0 && b1.armorCooldownTimer <= 0) {
            if (b1.armourPips <= 0) {
              b1.burstHp = 0;
              b1.bursted = true;
              b1.vy = 5.4;
              isBurst = true;
            } else {
              b1.armourPips -= BALANCE_CONFIG.armor.pipLossPerHeavyHit;
              b1.armorCooldownTimer = BALANCE_CONFIG.armor.pipCooldownSec;
            }
          }
          if (b2.invincibleTimer <= 0 && b2.armorCooldownTimer <= 0) {
            if (b2.armourPips <= 0) {
              b2.burstHp = 0;
              b2.bursted = true;
              b2.vy = 5.4;
              isBurst = true;
            } else {
              b2.armourPips -= BALANCE_CONFIG.armor.pipLossPerHeavyHit;
              b2.armorCooldownTimer = BALANCE_CONFIG.armor.pipCooldownSec;
            }
          }
        }
      }

      if (b1.bursted && !sim.finished && !options?.skipPhysicsWorldStep) {
        sim.physicsWorld.spawnBurstParts(
          b1.x,
          b1.y,
          b1.z,
          parseInt(getLayerById(b1.build.layerId).primaryColor.replace("#", ""), 16) || 0x38bdf8,
          parseInt(getLayerById(b1.build.layerId).emissiveColor.replace("#", ""), 16) || 0xfacc15
        );
      }
      if (b2.bursted && !sim.finished && !options?.skipPhysicsWorldStep) {
        sim.physicsWorld.spawnBurstParts(
          b2.x,
          b2.y,
          b2.z,
          parseInt(getLayerById(b2.build.layerId).primaryColor.replace("#", ""), 16) || 0xf43f5e,
          parseInt(getLayerById(b2.build.layerId).emissiveColor.replace("#", ""), 16) || 0xfacc15
        );
      }

      // CLASH DUEL: Apex Spin oscillating multi-press rhythm duel (8s cooldown)
      if (isHeavyHit && !isBurst && !sim.clashDuel.active && sim.clashDuel.cooldown <= 0 && !options?.unlimitedPractice) {
        const duelDur = Math.max(3.4, BALANCE_CONFIG.clashDuel.durationSec);
        sim.clashDuel.active = true;
        sim.clashDuel.duration = duelDur;
        sim.clashDuel.timer = duelDur;
        sim.clashDuel.cooldown = BALANCE_CONFIG.clashDuel.cooldownSec;
        sim.clashDuel.p1Presses = 0;
        sim.clashDuel.aiPresses = 0;
        sim.clashDuel.targetPresses = 3;
        sim.clashDuel.markerPos = 0.06;
        sim.clashDuel.markerDir = 1;
        sim.clashDuel.sweetSpotStart = 0.34;
        sim.clashDuel.sweetSpotEnd = 0.66;
        sim.clashDuel.lastRating = "none";
        sim.clashDuel.lastTiming = "";
        sim.clashDuel.aiNextPressAt = 0.72 + Math.random() * 0.25;
        sim.clashDuel.aiTargetTime = duelDur * 0.5 + (Math.random() > 0.5 ? 1 : -1) * 0.34;
      }

      // Classic 0.8s Counter Ring window opens on heavy incoming hits (with 3.0s cooldown)
      if ((isHeavyHit || (isDashClash && hitSpeed >= 3.8)) && !isBurst) {
        if (b1.counterCooldownTimer <= 0 && b1.counterLockWindowTimer <= 0 && b1.comboArtCooldown <= 0 && dmgToB1 >= dmgToB2 * 0.85) {
          b1.counterLockWindowTimer = BATTLE_CONFIG.gameplay.counterWindowSec;
          b1.counterCooldownTimer = 3.0;
        }
        if (b2.counterCooldownTimer <= 0 && b2.counterLockWindowTimer <= 0 && b2.comboArtCooldown <= 0 && dmgToB2 >= dmgToB1 * 0.85) {
          b2.counterLockWindowTimer = BATTLE_CONFIG.gameplay.counterWindowSec;
          b2.counterCooldownTimer = 3.0;
        }
      }

      const awkClashHitStop = Math.max(
        p1Awk ? p1Cfg.awakening.clashHitStopSec : 0,
        p2Awk ? p2Cfg.awakening.clashHitStopSec : 0
      );
      const specialContactHitStop = Math.max(p1SpecialFreezeSec, p2SpecialFreezeSec);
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
          b1.vx -= cNx * 3.8;
          b1.vz -= cNz * 3.8;
          b2.vx += cNx * 3.8;
          b2.vz += cNz * 3.8;
        }
        if (specialContactHitStop > 0) {
          sim.hitStopTimer = Math.max(sim.hitStopTimer, specialContactHitStop);
          if (p1SpecialFreezeSec > 0) b1.specialFreezeConsumed = true;
          if (p2SpecialFreezeSec > 0) b2.specialFreezeConsumed = true;
        }
        if (isHeavyHit || isStrongClash || triangleCounters.length > 0) {
          sim.hitStopTimer = Math.max(sim.hitStopTimer, BATTLE_CONFIG.heavyHit.hitStopSec);
        } else if (awkClashHitStop > 0) {
          sim.hitStopTimer = awkClashHitStop;
        } else if (isDashClash) {
          sim.hitStopTimer = Math.max(sim.hitStopTimer, 0.012);
        }
      }

      sim.clashCount += 1;
      sim.maxImpactForce = Math.max(sim.maxImpactForce, +(impactEnergy * 18).toFixed(1));
      b1.lastHitAge = 0;
      b2.lastHitAge = 0;

      const attackerId: "p1" | "p2" =
        p1AttackingPre && !p2AttackingPre
          ? "p1"
          : p2AttackingPre && !p1AttackingPre
          ? "p2"
          : dmgToB2 >= dmgToB1
          ? "p1"
          : "p2";
      const attackerColorHex = (attackerId === "p1" ? b1 : b2).build.customColours?.emissive ?? (attackerId === "p1" ? p1Layer : p2Layer).emissiveColor;
      clashes.push({
        x: cx,
        y: cy,
        z: cz,
        force: impactForceNorm,
        impactDirX,
        impactDirZ,
        isBurst,
        isCounterBurst,
        attackerId,
        attackerColorHex,
        isSpecial: p1Awk || p2Awk,
        isDashClash: isDashClash || hitSpeed > 7.5,
        isHeavyHit: isHeavyHit || triangleCounters.length > 0,
        isStrongClash,
      });
    }
  }

  if (options?.pauseRpmDrain) {
    setBladeSpin(sim.p1, Math.max(sim.p1.spin, preStepSpin1));
    setBladeSpin(sim.p2, Math.max(sim.p2.spin, preStepSpin2));
  }

  // Step integrated cannon-es 3D rigid-body world (skipped in headless bot sims)
  if (!options?.skipPhysicsWorldStep) {
    sim.physicsWorld.syncAndStep(
      dt,
      { x: b1.x, y: b1.y, z: b1.z, vx: b1.vx, vy: b1.vy, vz: b1.vz, rpm: b1.rpm, spinDir: b1.build.spinDirection, tilt: b1.tilt },
      { x: b2.x, y: b2.y, z: b2.z, vx: b2.vx, vy: b2.vy, vz: b2.vz, rpm: b2.rpm, spinDir: b2.build.spinDirection, tilt: b2.tilt }
    );
  }

  // 10. Win / Finish evaluation
  if (!options?.unlimitedPractice) {
    const spinOutThresh = BALANCE_CONFIG.spin.spinOutThreshold;
    const p1Dead = b1.ringOut || b1.bursted || b1.spin <= spinOutThresh;
    const p2Dead = b2.ringOut || b2.bursted || b2.spin <= spinOutThresh;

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
        winner =
          b1.rpm > b2.rpm
            ? "p1"
            : b2.rpm > b1.rpm
            ? "p2"
            : preStepSpin1 > preStepSpin2
            ? "p1"
            : preStepSpin2 > preStepSpin1
            ? "p2"
            : "draw";
        finishType = b1.bursted || b2.bursted ? "BURST_FINISH" : b1.ringOut || b2.ringOut ? "RING_OUT" : "SPIN_FINISH";
      }
      sim.finished = true;
      interruptDataMove("p1", b1.dataMove, b1, moveTimelineEvents);
      interruptDataMove("p2", b2.dataMove, b2, moveTimelineEvents);
      const pointsAwarded = finishType === "BURST_FINISH" ? 2 : winner === "draw" ? 0 : 1;
      sim.result = {
        winner,
        finishType,
        pointsAwarded,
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
    jumpTriggered,
    comboTriggered,
    meteorImpacts,
    targetLockEvent,
    blockHits,
    railEvents,
    moveTimelineEvents,
    ultCutsceneEvent,
    clashDuelEvent,
  };
}
