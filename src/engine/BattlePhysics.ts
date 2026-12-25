import {
  BladeBuild,
  ComputedPhysicsStats,
  FinishType,
  LaunchParams,
  MatchResultSummary,
  StadiumConfig,
  UpgradeLevels,
} from "@/types/game";
import { computeBuildPhysics, getLayerById } from "@/data/partsCatalog";

export interface ControlInput {
  moveX: number; // -1..1
  moveZ: number; // -1..1
  dash: boolean;
  jump?: boolean;
  special: boolean;
  dashAimX?: number;
  dashAimZ?: number;
}

export interface ClashEvent {
  x: number;
  y: number;
  z: number;
  force: number;
  isBurst: boolean;
  isSpecial: boolean;
  isDashClash: boolean;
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
  tiltX: number;
  tiltZ: number;
  spinAngle: number;
  energy: number;       // 0..100 for Spirit Awakening
  dashCooldown: number;
  dashActiveTimer: number;
  jumpCooldown: number;
  specialActiveTimer: number;
  specialCooldown: number;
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
  elapsed: number;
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

    // Tangential orbital velocity determined by spin direction + launch angle
    const tangentSign = launch.spinDir === "cw" ? 1 : -1;
    const len = Math.hypot(startX, startZ) || 1;
    const tx = (-startZ / len) * tangentSign;
    const tz = (startX / len) * tangentSign;
    const radialSpeed = -sideSign * (2.6 + (clampedPower / 100) * 3.8);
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
      vx: tx * orbitalSpeed + (startX / len) * radialSpeed * 0.45,
      vy: -2.2,
      vz: tz * orbitalSpeed + (startZ / len) * radialSpeed * 0.45,
      rpm: initialRpm,
      maxRpm: stats.maxRpm,
      burstHp: boostedBurstHp,
      maxBurstHp: boostedBurstHp,
      tiltX: 0,
      tiltZ: 0,
      spinAngle: 0,
      energy: 20,
      dashCooldown: 0,
      dashActiveTimer: 0,
      jumpCooldown: 0,
      specialActiveTimer: 0,
      specialCooldown: 0,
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
    elapsed: 0,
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
    } else if (ai.rpm < target.rpm * 0.85 || ai.build.layerId === "eclipse_scythe") {
      moveX = aimX * 0.72 + tangentX * 0.45;
      moveZ = aimZ * 0.72 + tangentZ * 0.45;
      if (ai.dashCooldown <= 0 && dist < 4.2 && diff >= 0.75) {
        dash = true;
        dashAimX = aimX;
        dashAimZ = aimZ;
      }
    } else {
      const evadeWeight = dist < 2.4 ? -0.55 : 0.15;
      moveX = tangentX * 0.85 + (dx / dist) * evadeWeight;
      moveZ = tangentZ * 0.85 + (dz / dist) * evadeWeight;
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

  // Trigger Spirit Awakening smartly when ready & impactful
  if (ai.energy >= 100 && ai.specialCooldown <= 0) {
    const offensiveRange = dist < 5.2;
    const defensiveNeed = ai.burstHp < ai.maxBurstHp * 0.55 || ai.rpm < target.rpm * 0.85;
    if (cls === "Defense" || cls === "Stamina" ? offensiveRange || defensiveNeed : offensiveRange) {
      special = true;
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
  };
}

export function triggerBladeSpecial(sim: ArenaSimulation, blade: BladeState, foe: BladeState): boolean {
  if (blade.energy < 100 || blade.specialCooldown > 0 || blade.ringOut || blade.bursted) return false;
  const layer = getLayerById(blade.build.layerId);
  blade.energy = 0;
  blade.specialActiveTimer = 3.2;
  blade.specialCooldown = 4.5;
  sim.cinematicTimer = 0.85;
  sim.cinematicFocus = blade.id;
  sim.specialsUsed += 1;

  const dx = foe.x - blade.x;
  const dz = foe.z - blade.z;
  const dist = Math.hypot(dx, dz) || 1;

  switch (layer.specialType) {
    case "inferno_overdrive":
    case "thunder_uppercut":
      blade.vx += (dx / dist) * 9.5;
      blade.vz += (dz / dist) * 9.5;
      blade.rpm = Math.min(blade.maxRpm, blade.rpm + 220);
      break;
    case "aegis_fortress":
      blade.vx *= 0.45;
      blade.vz *= 0.45;
      blade.burstHp = Math.min(blade.maxBurstHp, blade.burstHp + 18);
      break;
    case "vortex_cyclone":
      blade.rpm = Math.min(blade.maxRpm, blade.rpm + 560);
      blade.vx += (-blade.x * 0.65);
      blade.vz += (-blade.z * 0.65);
      break;
    case "chronos_equilibrium":
      blade.rpm = Math.min(blade.maxRpm, blade.rpm + 320);
      blade.vx += (dx / dist) * 6.2;
      blade.vz += (dz / dist) * 6.2;
      blade.burstHp = Math.min(blade.maxBurstHp, blade.burstHp + 10);
      break;
    case "void_drain":
      blade.vx += (dx / dist) * 5.8;
      blade.vz += (dz / dist) * 5.8;
      break;
  }
  return true;
}

export function stepSimulation(
  sim: ArenaSimulation,
  dt: number,
  p1Input: ControlInput,
  p2Input: ControlInput,
  options?: { unlimitedPractice?: boolean }
): {
  clashes: ClashEvent[];
  specialTriggered: "p1" | "p2" | null;
  dashTriggered: "p1" | "p2" | null;
  jumpTriggered: "p1" | "p2" | null;
} {
  const clashes: ClashEvent[] = [];
  let specialTriggered: "p1" | "p2" | null = null;
  let dashTriggered: "p1" | "p2" | null = null;
  let jumpTriggered: "p1" | "p2" | null = null;

  if (sim.finished) {
    return { clashes, specialTriggered, dashTriggered, jumpTriggered };
  }

  if (sim.cinematicTimer > 0) {
    sim.cinematicTimer = Math.max(0, sim.cinematicTimer - dt);
    if (sim.cinematicTimer === 0) sim.cinematicFocus = null;
  }

  // Hit-stop impact freeze feel
  if (sim.hitStopTimer > 0) {
    sim.hitStopTimer = Math.max(0, sim.hitStopTimer - dt);
    return { clashes, specialTriggered, dashTriggered, jumpTriggered };
  }

  sim.elapsed += dt;
  const pillars = getStadiumPillars(sim.stadium);

  // Handle special triggers
  if (p1Input.special && triggerBladeSpecial(sim, sim.p1, sim.p2)) {
    specialTriggered = "p1";
  }
  if (p2Input.special && triggerBladeSpecial(sim, sim.p2, sim.p1)) {
    specialTriggered = specialTriggered ?? "p2";
  }

  const updateBladeMotion = (b: BladeState, foe: BladeState, input: ControlInput) => {
    if (b.ringOut || b.bursted) {
      b.vy -= GRAVITY * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      b.rpm = Math.max(0, b.rpm - 950 * dt);
      return;
    }

    b.dashCooldown = Math.max(0, b.dashCooldown - dt);
    b.dashActiveTimer = Math.max(0, b.dashActiveTimer - dt);
    b.jumpCooldown = Math.max(0, b.jumpCooldown - dt);
    b.specialActiveTimer = Math.max(0, b.specialActiveTimer - dt);
    b.specialCooldown = Math.max(0, b.specialCooldown - dt);
    b.lastHitAge += dt;

    const r = Math.hypot(b.x, b.z);
    const groundY = getDishHeight(b.x, b.z, sim.stadium);
    const onFloor = b.y <= groundY + 0.14;

    // 1. Concave dish slope gravity acceleration toward center
    const normR = Math.min(1.15, r / sim.stadium.dishRadius);
    const slopeStrength =
      (sim.stadium.bowlDepth * 2.05 * Math.pow(Math.max(0.05, normR), 1.05)) /
      sim.stadium.dishRadius;
    if (r > 0.001 && onFloor) {
      const slopeAccel = GRAVITY * slopeStrength;
      b.vx += (-b.x / r) * slopeAccel * dt;
      b.vz += (-b.z / r) * slopeAccel * dt;

      // 2. Gyroscopic orbital tangential curl from tip grip + spin direction
      const spinSign = b.build.spinDirection === "cw" ? 1 : -1;
      const rpmRatio = b.rpm / Math.max(1000, b.maxRpm);
      const orbitalMag = (2.8 + b.stats.orbitalGrip * 3.1) * rpmRatio * normR;
      b.vx += (-b.z / r) * spinSign * orbitalMag * dt;
      b.vz += (b.x / r) * spinSign * orbitalMag * dt;

      // 3. Xtreme Rail outer rim catapult boost for Attack / high-grip tips
      if (normR > 0.74 && normR < 0.96) {
        const railFactor = sim.stadium.xtremeRailBoost * b.stats.tipFriction * 3.4 * rpmRatio;
        b.vx += (-b.z / r) * spinSign * railFactor * dt;
        b.vz += (b.x / r) * spinSign * railFactor * dt;
      }
    }

    // 4. Player / AI steering force (tilt angle acceleration)
    const steerScale = (6.8 + b.stats.orbitalGrip * 2.2) * (0.4 + 0.6 * (b.rpm / b.maxRpm));
    b.vx += input.moveX * steerScale * dt;
    b.vz += input.moveZ * steerScale * dt;

    // 5. Simultaneous JUMP & DASH mechanics (can jump alone, dash alone, or Jump+Dash together!)
    const didJump = Boolean(input.jump && b.jumpCooldown <= 0 && b.y <= groundY + 0.24 && b.rpm > 200);
    if (didJump) {
      b.vy = 8.4 + b.stats.orbitalGrip * 0.7;
      b.jumpCooldown = 1.25;
      b.rpm = Math.max(180, b.rpm - 35);
      b.energy = Math.min(100, b.energy + 6 * b.stats.ultimateChargeRate);
      jumpTriggered = b.id;
    }

    if (input.dash && b.dashCooldown <= 0 && b.rpm > 300) {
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
      const isAerial = didJump || b.y > groundY + 0.25;
      const dashImpulse = (6.6 + b.stats.orbitalGrip * 2.9) * (isAerial ? 1.18 : 1.0);
      b.vx += (dx / dLen) * dashImpulse;
      b.vz += (dz / dLen) * dashImpulse;
      if (isAerial && !didJump) b.vy = Math.max(b.vy, 2.6);
      b.rpm = Math.max(180, b.rpm - 65);
      b.dashCooldown = b.id === "p2" ? 1.2 : 1.35;
      b.dashActiveTimer = 0.62;
      b.energy = Math.min(100, b.energy + 8 * b.stats.ultimateChargeRate);
      dashTriggered = b.id;
    }

    // 6. Floor friction & speed cap
    const speed = Math.hypot(b.vx, b.vz);
    if (onFloor) {
      const drag =
        (0.28 + b.stats.tipFriction * 0.24) * sim.stadium.floorFrictionMod * (b.stats.bladeClass === "Stamina" ? 0.65 : 1);
      const damping = Math.max(0.1, 1 - drag * dt);
      b.vx *= damping;
      b.vz *= damping;
    }

    const maxLinearSpeed = 16.5;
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
      if (b.vy < -2.4) {
        b.vy = -b.vy * 0.34;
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
      const knockedIntoPocket = pocketHit && b.lastHitAge < 1.1 && radialOutSpeed > 4.6;
      const flyingOverWall =
        sim.stadium.ringOutOpenings > 0 &&
        b.lastHitAge < 1.1 &&
        radialOutSpeed > 3.6 &&
        b.y > sim.stadium.bowlDepth + sim.stadium.rimHeight * 1.18;
      if (knockedIntoPocket || flyingOverWall) {
        b.ringOut = true;
        b.vy = Math.max(b.vy, 3.2);
      } else {
        // Elastic rebound off arena guard wall
        b.x = nx * (rimLimit - 0.03);
        b.z = nz * (rimLimit - 0.03);
        if (radialOutSpeed > 0) {
          const wallRestitution = sim.stadium.arenaShape === "steel_cage" ? 0.92 : 0.80;
          b.vx -= (1 + wallRestitution) * radialOutSpeed * nx;
          b.vz -= (1 + wallRestitution) * radialOutSpeed * nz;
          b.rpm = Math.max(0, b.rpm - Math.min(75, radialOutSpeed * 7));
        }
      }
    }

    // 8. Angular momentum & RPM decay (rebalanced for longer tactical battles)
    if (!options?.unlimitedPractice) {
      const lowSpinPenalty = b.rpm < 750 ? 1.3 : 1.0;
      const moveFrictionDrain = speed * b.stats.tipFriction * 1.05;
      const baseDecay = 27 * b.stats.spinDecayMultiplier * lowSpinPenalty;
      b.rpm = Math.max(0, b.rpm - (baseDecay + moveFrictionDrain) * dt);
    } else {
      b.rpm = Math.max(1200, b.rpm);
    }

    // Passive Spirit Awakening charge
    b.energy = Math.min(100, b.energy + 6.5 * b.stats.ultimateChargeRate * dt);

    // Visual tilt & spin integration
    const spinDir = b.build.spinDirection === "cw" ? -1 : 1;
    const radPerSec = (b.rpm / 60) * Math.PI * 2 * 0.22; // scaled visually for crisp blade strobing
    b.spinAngle += spinDir * radPerSec * dt;

    const wobble = b.rpm < 950 ? ((950 - b.rpm) / 950) * 0.26 : 0.025;
    const targetTiltZ = -b.vx * 0.032 + Math.sin(sim.elapsed * 14 + b.aiAnglePhase) * wobble;
    const targetTiltX = b.vz * 0.032 + Math.cos(sim.elapsed * 14 + b.aiAnglePhase) * wobble;
    b.tiltX += (targetTiltX - b.tiltX) * Math.min(1, dt * 14);
    b.tiltZ += (targetTiltZ - b.tiltZ) * Math.min(1, dt * 14);

    // Floor trail recording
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
  if (!b1.ringOut && !b2.ringOut && !b1.bursted && !b2.bursted) {
    const dx = b2.x - b1.x;
    const dz = b2.z - b1.z;
    const dy = b2.y - b1.y;
    const dist = Math.hypot(dx, dz);
    const minDist = BLADE_COLLISION_RADIUS * 2;

    if (dist < minDist && Math.abs(dy) < 1.25) {
      const nx = dist > 0.0001 ? dx / dist : 1;
      const nz = dist > 0.0001 ? dz / dist : 0;

      // Separate overlap symmetrically weighted by mass
      const m1 = b1.stats.totalMassGrams;
      const m2 = b2.stats.totalMassGrams;
      const invM1 = 1 / m1;
      const invM2 = 1 / m2;
      const overlap = minDist - dist + 0.015;
      b1.x -= nx * overlap * (invM1 / (invM1 + invM2));
      b1.z -= nz * overlap * (invM1 / (invM1 + invM2));
      b2.x += nx * overlap * (invM2 / (invM1 + invM2));
      b2.z += nz * overlap * (invM2 / (invM1 + invM2));

      const rvx = b2.vx - b1.vx;
      const rvz = b2.vz - b1.vz;
      const velAlongNormal = rvx * nx + rvz * nz;

      if (velAlongNormal < 0.8) {
        const isDashClash = b1.dashActiveTimer > 0 || b2.dashActiveTimer > 0;
        const closingSpeed = Math.max(2.4, Math.abs(velAlongNormal));
        const e = Math.min(0.98, (b1.stats.restitution + b2.stats.restitution) * 0.52);

        // Tangential spin shear between rotating rims
        const spinFactor1 = (b1.rpm / 3200) * (b1.build.spinDirection === "cw" ? 1 : -1);
        const spinFactor2 = (b2.rpm / 3200) * (b2.build.spinDirection === "cw" ? 1 : -1);
        const sameSpin = b1.build.spinDirection === b2.build.spinDirection;

        // Stat-modulated impulse
        const p1AttackMult =
          (0.75 + b1.stats.attackForce / 140) *
          (b1.specialActiveTimer > 0 ? 1.45 : 1) /
          b2.stats.knockResistance;
        const p2AttackMult =
          (0.75 + b2.stats.attackForce / 140) *
          (b2.specialActiveTimer > 0 ? 1.45 : 1) /
          b1.stats.knockResistance;

        const baseJ = (-(1 + e) * Math.min(-2.2, velAlongNormal)) / (invM1 + invM2);
        let j = Math.max(120, Math.min(680, Math.abs(baseJ)));

        // Dash Clash: crisp, hard, fast exchange with controlled small knockback so blades stay in melee range
        if (isDashClash) {
          j = Math.min(j, 255);
          b1.vx *= 0.42;
          b1.vz *= 0.42;
          b2.vx *= 0.42;
          b2.vz *= 0.42;
          b1.dashCooldown = Math.max(0.25, b1.dashCooldown - 0.35);
          b2.dashCooldown = Math.max(0.25, b2.dashCooldown - 0.35);
        }

        b1.vx -= (j * invM1 * p2AttackMult) * nx;
        b1.vz -= (j * invM1 * p2AttackMult) * nz;
        b2.vx += (j * invM2 * p1AttackMult) * nx;
        b2.vz += (j * invM2 * p1AttackMult) * nz;

        if (isDashClash) {
          // Cap separation rebound velocity for tight, fast close-quarters follow-ups
          const capSpeed = (b: BladeState) => {
            const sp = Math.hypot(b.vx, b.vz);
            if (sp > 6.2) {
              b.vx = (b.vx / sp) * 6.2;
              b.vz = (b.vz / sp) * 6.2;
            }
          };
          capSpeed(b1);
          capSpeed(b2);
        }

        // Tangential shear deflection (produces dramatic orbit ricochets)
        const tx = -nz;
        const tz = nx;
        const shearForce =
          (spinFactor1 + spinFactor2) * (sameSpin ? 2.8 : 1.1) * (isDashClash ? 0.48 : 1.0);
        b1.vx += tx * shearForce * 0.55;
        b1.vz += tz * shearForce * 0.55;
        b2.vx -= tx * shearForce * 0.55;
        b2.vz -= tz * shearForce * 0.55;

        // Crisp controlled hop on heavy hits (kept low during Dash Clash for fast follow-ups)
        if (isDashClash) {
          b1.vy = Math.max(b1.vy, 1.35 * Math.min(1.1, p2AttackMult));
          b2.vy = Math.max(b2.vy, 1.35 * Math.min(1.1, p1AttackMult));
        } else if (closingSpeed > 6.5) {
          b1.vy = Math.max(b1.vy, 2.2 * p2AttackMult);
          b2.vy = Math.max(b2.vy, 2.2 * p1AttackMult);
        }

        // Stamina impact drain + Burst Integrity damage
        const p1Layer = getLayerById(b1.build.layerId);
        const p2Layer = getLayerById(b2.build.layerId);

        const impactEnergy =
          (closingSpeed * 0.95 + Math.abs(b1.rpm - b2.rpm) * 0.0025) *
          (isDashClash ? 1.28 : 1.0);
        const p1GuardMitigation = p1Layer.specialType === "aegis_fortress" && b1.specialActiveTimer > 0 ? 0.45 : 1;
        const p2GuardMitigation = p2Layer.specialType === "aegis_fortress" && b2.specialActiveTimer > 0 ? 0.45 : 1;

        const dmgToB1 =
          impactEnergy *
          (b2.stats.attackForce / Math.max(40, b1.stats.defenseGuard)) *
          (sameSpin ? 1.0 : 1.24) *
          p1GuardMitigation;
        const dmgToB2 =
          impactEnergy *
          (b1.stats.attackForce / Math.max(40, b2.stats.defenseGuard)) *
          (sameSpin ? 1.0 : 1.24) *
          p2GuardMitigation;

        if (!options?.unlimitedPractice) {
          b1.burstHp = Math.max(0, b1.burstHp - dmgToB1 * 0.52);
          b2.burstHp = Math.max(0, b2.burstHp - dmgToB2 * 0.52);
          b1.rpm = Math.max(0, b1.rpm - (24 + dmgToB1 * 8));
          b2.rpm = Math.max(0, b2.rpm - (24 + dmgToB2 * 8));
        }

        // Spin-steal mechanic for Eclipse Scythe / opposite spin
        if (!sameSpin) {
          if (p1Layer.id === "eclipse_scythe") {
            const steal = b1.specialActiveTimer > 0 ? 180 : 85;
            b1.rpm = Math.min(b1.maxRpm, b1.rpm + steal);
            b2.rpm = Math.max(0, b2.rpm - steal * 0.7);
          }
          if (p2Layer.id === "eclipse_scythe") {
            const steal = b2.specialActiveTimer > 0 ? 180 : 85;
            b2.rpm = Math.min(b2.maxRpm, b2.rpm + steal);
            b1.rpm = Math.max(0, b1.rpm - steal * 0.7);
          }
        }

        b1.energy = Math.min(100, b1.energy + 18 * b1.stats.ultimateChargeRate);
        b2.energy = Math.min(100, b2.energy + 18 * b2.stats.ultimateChargeRate);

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

        // Hit-stop freeze-frame feel on heavy clashes or bursts (ultra-snappy 18ms punch on Dash Clashes)
        if (isBurst) {
          sim.hitStopTimer = 0.14;
          sim.cinematicTimer = 1.1;
          sim.cinematicFocus = "center";
        } else if (isDashClash) {
          sim.hitStopTimer = 0.018;
        } else if (impactEnergy > 6.0) {
          sim.hitStopTimer = 0.042;
        }

        sim.clashCount += 1;
        sim.maxImpactForce = Math.max(sim.maxImpactForce, +(impactEnergy * 18).toFixed(1));
        b1.lastHitAge = 0;
        b2.lastHitAge = 0;

        clashes.push({
          x: (b1.x + b2.x) * 0.5,
          y: (b1.y + b2.y) * 0.5 + 0.15,
          z: (b1.z + b2.z) * 0.5,
          force: Math.min(1.5, impactEnergy / 10),
          isBurst,
          isSpecial: b1.specialActiveTimer > 0 || b2.specialActiveTimer > 0,
          isDashClash: isDashClash || closingSpeed > 7.5,
        });
      }
    }
  }

  // 10. Win / Finish Condition Evaluation (skipped in Practice Sandbox mode)
  if (!options?.unlimitedPractice) {
    const p1Dead = b1.ringOut || b1.bursted || b1.rpm <= 18;
    const p2Dead = b2.ringOut || b2.bursted || b2.rpm <= 18;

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

  return { clashes, specialTriggered, dashTriggered, jumpTriggered };
}
