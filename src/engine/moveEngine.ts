import rawMoves from "@/data/moves.json";
import { BALANCE_CONFIG } from "@/config/balanceConfig";

export type DataMovePhase = "ready" | "windup" | "active" | "recover" | "cooldown";
export type DataMoveTimelineKind = "windup" | "active" | "impact" | "recover" | "end" | "interrupt";

export type DataMotionKind =
  | "lunge"
  | "double_dash"
  | "guard_stance"
  | "roar_wave"
  | "moon_orbit"
  | "pack_hunt"
  | "brace_stance"
  | "stampede"
  | "zigzag_dash"
  | "storm_break";

export interface DataMoveSpec {
  id: string;
  name: string;
  blade: string;
  bladeAlias?: string;
  type: "sp" | "ult";
  cost: number;
  cooldown: number;
  windup: number;
  active: number;
  recover: number;
  motion: {
    kind: DataMotionKind;
    speed: number;
    knockbackScale?: number;
  };
  hit: {
    radius: number;
    damage: number;
    knockback: number;
  };
  fx: {
    trail: string;
    impact: string;
  };
  banner?: string;
  colorHex: string;
}

export interface DataMoveRuntime {
  phase: DataMovePhase;
  activeMove: DataMoveSpec | null;
  phaseTimer: number;
  cooldownTimer: number;
  cooldowns: { sp: number; ult: number };
  hitApplied: boolean;
  pipRemoved: boolean;
  dashStep: number;
  dirX: number;
  dirZ: number;
}

export interface DataMoveTimelineEvent {
  owner: "p1" | "p2";
  event: DataMoveTimelineKind;
  move: DataMoveSpec;
  x: number;
  y: number;
  z: number;
  dirX: number;
  dirZ: number;
  colorHex: string;
}

const CATALOG: DataMoveSpec[] = (rawMoves as { moves: DataMoveSpec[] }).moves;

export function createInitialDataMoveRuntime(): DataMoveRuntime {
  return {
    phase: "ready",
    activeMove: null,
    phaseTimer: 0,
    cooldownTimer: 0,
    cooldowns: { sp: 0, ult: 0 },
    hitApplied: false,
    pipRemoved: false,
    dashStep: 0,
    dirX: 1,
    dirZ: 0,
  };
}

/**
 * Resolve the banner image strictly for THIS blade/move.
 * If move banner art or layer art is missing, fall back to the blade's own rendered 3D model
 * (never another blade's art).
 */
export function resolveMoveBannerArt(
  moveBanner?: string | null,
  layerBanner?: string | null,
  ownModelPortrait?: string | null
): string {
  if (typeof moveBanner === "string") {
    const trimmed = moveBanner.trim();
    if (trimmed.length > 0) return trimmed;
    // Empty string on moveBanner explicitly marks missing banner art -> own 3D model
    return ownModelPortrait?.trim() || "";
  }
  if (typeof layerBanner === "string" && layerBanner.trim().length > 0) {
    return layerBanner.trim();
  }
  return ownModelPortrait?.trim() || "";
}

export function getDataMove(
  bladeLayerId: string,
  moveType: "sp" | "ult"
): DataMoveSpec | null {
  return (
    CATALOG.find(
      (m) =>
        m.type === moveType &&
        (m.blade === bladeLayerId || m.bladeAlias === bladeLayerId)
    ) ?? null
  );
}

export function getDataMoveSteeringScale(rt: DataMoveRuntime): number {
  if (rt.phase === "recover") return 0.4;
  if (rt.phase === "windup") return 0.55;
  return 1.0;
}

export function getDataMoveKnockbackScale(rt: DataMoveRuntime): number {
  if (rt.phase === "active" && typeof rt.activeMove?.motion.knockbackScale === "number") {
    return rt.activeMove.motion.knockbackScale;
  }
  return 1.0;
}

/**
 * Step 1 (Press): Check meter & cooldown. Spend once on entry, enter windup.
 */
export function tryStartDataMove(
  owner: "p1" | "p2",
  rt: DataMoveRuntime,
  move: DataMoveSpec,
  actor: { x: number; y: number; z: number; spirit: number; spMeter?: number; rpm: number; ringOut: boolean; bursted: boolean },
  foe: { x: number; z: number },
  outEvents: DataMoveTimelineEvent[]
): boolean {
  if (actor.ringOut || actor.bursted || actor.rpm <= BALANCE_CONFIG.spin.minActionSpin * BALANCE_CONFIG.spin.rpmDisplayScale) return false;
  // Disallow overlapping moves while in windup/active/recover, allow ULT even during SP cooldown
  if (rt.phase === "windup" || rt.phase === "active" || rt.phase === "recover") return false;
  const slotCd = move.type === "ult" ? rt.cooldowns.ult : rt.cooldowns.sp;
  if (slotCd > 0) return false;

  const cost = move.type === "ult" ? BALANCE_CONFIG.moves.ultCost : BALANCE_CONFIG.moves.spCost;
  if (move.type === "sp") {
    const spAvail = typeof actor.spMeter === "number" ? actor.spMeter : actor.spirit;
    if (spAvail < cost) return false;
    if (typeof actor.spMeter === "number") {
      actor.spMeter = Math.max(0, actor.spMeter - cost);
      actor.spirit = actor.spMeter;
    } else {
      actor.spirit = Math.max(0, actor.spirit - cost);
    }
  } else {
    if (actor.spirit < cost) return false;
    // Spend once on entry
    actor.spirit = Math.max(0, actor.spirit - cost);
    if (typeof actor.spMeter === "number") {
      actor.spMeter = actor.spirit;
    }
  }

  const dx = foe.x - actor.x;
  const dz = foe.z - actor.z;
  const d = Math.hypot(dx, dz) || 1;

  rt.activeMove = move;
  rt.phase = "windup";
  rt.phaseTimer = move.windup;
  rt.hitApplied = false;
  rt.pipRemoved = false;
  rt.dashStep = 0;
  rt.dirX = dx / d;
  rt.dirZ = dz / d;

  outEvents.push({
    owner,
    event: "windup",
    move,
    x: actor.x,
    y: actor.y,
    z: actor.z,
    dirX: rt.dirX,
    dirZ: rt.dirZ,
    colorHex: move.colorHex,
  });
  return true;
}

function positionBehindFoeStrike(
  actor: { x: number; z: number; vx: number; vz: number; r: number },
  foe: { x: number; z: number; vx: number; vz: number; r: number },
  arenaRadius: number,
  flankSign: number,
  strikeSpeed: number
): { dirX: number; dirZ: number } {
  const fSpd = Math.hypot(foe.vx, foe.vz);
  const fdx = foe.x - actor.x;
  const fdz = foe.z - actor.z;
  const fDist = Math.hypot(fdx, fdz) || 1;
  // Base forward vector of foe (direction foe faces/moves), so behind is -fwd
  const fwdX = fSpd > 0.3 ? foe.vx / fSpd : fdx / fDist;
  const fwdZ = fSpd > 0.3 ? foe.vz / fSpd : fdz / fDist;
  const px = -fwdZ;
  const pz = fwdX;
  const behindDist = actor.r + foe.r + 0.38;
  let bx = foe.x - fwdX * behindDist + px * flankSign * 0.45;
  let bz = foe.z - fwdZ * behindDist + pz * flankSign * 0.45;
  const maxSafeR = Math.max(2.0, arenaRadius * 0.84);
  const br = Math.hypot(bx, bz);
  if (br > maxSafeR) {
    bx = (bx / br) * maxSafeR;
    bz = (bz / br) * maxSafeR;
  }
  actor.x = bx;
  actor.z = bz;
  const sdx = foe.x - actor.x;
  const sdz = foe.z - actor.z;
  const sd = Math.hypot(sdx, sdz) || 1;
  const dirX = sdx / sd;
  const dirZ = sdz / sd;
  actor.vx = dirX * strikeSpeed;
  actor.vz = dirZ * strikeSpeed;
  return { dirX, dirZ };
}

/**
 * Interrupt (Step 6): burst, ring out, or round end cancels the move cleanly.
 */
export function interruptDataMove(
  owner: "p1" | "p2",
  rt: DataMoveRuntime,
  actor: { x: number; y: number; z: number },
  outEvents: DataMoveTimelineEvent[]
): void {
  if (!rt.activeMove || (rt.phase !== "windup" && rt.phase !== "active" && rt.phase !== "recover")) {
    return;
  }
  const mv = rt.activeMove;
  rt.phase = rt.cooldowns.sp > 0 || rt.cooldowns.ult > 0 ? "cooldown" : "ready";
  rt.activeMove = null;
  rt.phaseTimer = 0;
  rt.hitApplied = false;
  rt.pipRemoved = false;
  rt.dashStep = 0;
  outEvents.push({
    owner,
    event: "interrupt",
    move: mv,
    x: actor.x,
    y: actor.y,
    z: actor.z,
    dirX: rt.dirX,
    dirZ: rt.dirZ,
    colorHex: mv.colorHex,
  });
}

/**
 * Advance shared move state machine on the fixed 1/120s physics step.
 */
export function stepDataMove(
  owner: "p1" | "p2",
  rt: DataMoveRuntime,
  dt: number,
  arenaRadius: number,
  actor: {
    x: number;
    y: number;
    z: number;
    vx: number;
    vz: number;
    r: number;
    rpm: number;
    ringOut: boolean;
    bursted: boolean;
  },
  foe: {
    x: number;
    y: number;
    z: number;
    vx: number;
    vz: number;
    r: number;
    burstHp: number;
    maxBurstHp: number;
    rpm: number;
    bursted: boolean;
    ringOut: boolean;
    lastHitAge: number;
    dataMove?: DataMoveRuntime;
    balance?: { weight: number };
  },
  onImpactHit: (hit: {
    move: DataMoveSpec;
    dirX: number;
    dirZ: number;
    canRemovePip: boolean;
    markPipRemoved: () => void;
    spinDamageShare: number;
  }) => void,
  outEvents: DataMoveTimelineEvent[]
): void {
  // Tick per-type cooldowns independently so SP cooldown doesn't lock out ULT
  if (rt.cooldowns.sp > 0) rt.cooldowns.sp = Math.max(0, rt.cooldowns.sp - dt);
  if (rt.cooldowns.ult > 0) rt.cooldowns.ult = Math.max(0, rt.cooldowns.ult - dt);

  // Handle cooldown state
  if (rt.phase === "cooldown") {
    rt.cooldownTimer = Math.max(0, rt.cooldownTimer - dt);
    if (rt.cooldownTimer <= 0) {
      rt.phase = "ready";
    }
    return;
  }
  if (rt.cooldownTimer > 0) {
    rt.cooldownTimer = Math.max(0, rt.cooldownTimer - dt);
  }

  if (rt.phase === "ready" || !rt.activeMove) return;

  if (actor.ringOut || actor.bursted) {
    interruptDataMove(owner, rt, actor, outEvents);
    return;
  }

  const mv = rt.activeMove;
  rt.phaseTimer = Math.max(0, rt.phaseTimer - dt);

  if (rt.phase === "windup") {
    if (rt.phaseTimer <= 0) {
      // Transition to Active
      const dx = foe.x - actor.x;
      const dz = foe.z - actor.z;
      const d = Math.hypot(dx, dz) || 1;
      rt.dirX = dx / d;
      rt.dirZ = dz / d;
      rt.phase = "active";
      rt.phaseTimer = mv.active;
      rt.hitApplied = false;
      rt.dashStep = 1;

      if (mv.motion.kind === "lunge") {
        const lungeSpd = mv.motion.speed * 13.8;
        actor.vx = rt.dirX * lungeSpd;
        actor.vz = rt.dirZ * lungeSpd;
      } else if (mv.motion.kind === "double_dash") {
        const dashSpd = mv.motion.speed * 13.6;
        const px = -rt.dirZ;
        const pz = rt.dirX;
        actor.vx = (rt.dirX + px * 0.14) * dashSpd;
        actor.vz = (rt.dirZ + pz * 0.14) * dashSpd;
      } else if (mv.motion.kind === "guard_stance" || mv.motion.kind === "brace_stance") {
        actor.vx *= 0.45;
        actor.vz *= 0.45;
      } else if (mv.motion.kind === "roar_wave") {
        actor.vx *= 0.35;
        actor.vz *= 0.35;
      } else if (mv.motion.kind === "moon_orbit") {
        const tanX = -rt.dirZ;
        const tanZ = rt.dirX;
        const orbSpd = mv.motion.speed * 11.4;
        actor.vx = tanX * orbSpd + rt.dirX * 2.8;
        actor.vz = tanZ * orbSpd + rt.dirZ * 2.8;
      } else if (mv.motion.kind === "pack_hunt") {
        const res = positionBehindFoeStrike(actor, foe, arenaRadius, 1, mv.motion.speed * 13.8);
        rt.dirX = res.dirX;
        rt.dirZ = res.dirZ;
      } else if (mv.motion.kind === "stampede") {
        const rushSpd = mv.motion.speed * 14.0;
        actor.vx = rt.dirX * rushSpd;
        actor.vz = rt.dirZ * rushSpd;
      } else if (mv.motion.kind === "zigzag_dash") {
        const px = -rt.dirZ;
        const pz = rt.dirX;
        const turnSpd = mv.motion.speed * 13.6;
        actor.vx = (rt.dirX * 0.78 + px * 0.62) * turnSpd;
        actor.vz = (rt.dirZ * 0.78 + pz * 0.62) * turnSpd;
      } else if (mv.motion.kind === "storm_break") {
        // Blink into strike range near rival first, then pause briefly before area burst
        const res = positionBehindFoeStrike(actor, foe, arenaRadius, 0.4, 2.0);
        rt.dirX = res.dirX;
        rt.dirZ = res.dirZ;
      }

      outEvents.push({
        owner,
        event: "active",
        move: mv,
        x: actor.x,
        y: actor.y,
        z: actor.z,
        dirX: rt.dirX,
        dirZ: rt.dirZ,
        colorHex: mv.colorHex,
      });
    }
    return;
  }

  if (rt.phase === "active") {
    // Double-dash second strike trigger at midpoint of active window (re-aim at foe & re-arm hit)
    if (
      mv.motion.kind === "double_dash" &&
      rt.dashStep === 1 &&
      rt.phaseTimer <= mv.active * 0.5
    ) {
      rt.dashStep = 2;
      rt.hitApplied = false;
      const dx2 = foe.x - actor.x;
      const dz2 = foe.z - actor.z;
      const d2 = Math.hypot(dx2, dz2) || 1;
      rt.dirX = dx2 / d2;
      rt.dirZ = dz2 / d2;
      const px = -rt.dirZ;
      const pz = rt.dirX;
      const dashSpd2 = mv.motion.speed * 14.2;
      actor.vx = (rt.dirX - px * 0.14) * dashSpd2;
      actor.vz = (rt.dirZ - pz * 0.14) * dashSpd2;
      outEvents.push({
        owner,
        event: "active",
        move: mv,
        x: actor.x,
        y: actor.y,
        z: actor.z,
        dirX: rt.dirX,
        dirZ: rt.dirZ,
        colorHex: mv.colorHex,
      });
    }

    if (mv.motion.kind === "guard_stance" || mv.motion.kind === "brace_stance") {
      const holdDamp = Math.max(0.5, 1 - 0.55 * dt);
      actor.vx *= holdDamp;
      actor.vz *= holdDamp;
    } else if (mv.motion.kind === "moon_orbit") {
      const dxo = foe.x - actor.x;
      const dzo = foe.z - actor.z;
      const dOrb = Math.hypot(dxo, dzo) || 1;
      const rNx = dxo / dOrb;
      const rNz = dzo / dOrb;
      const tanX = -rNz;
      const tanZ = rNx;
      const desiredR = rt.hitApplied ? actor.r + foe.r + 1.15 : actor.r + foe.r + 0.14;
      const radErr = dOrb - desiredR;
      const orbSpd = mv.motion.speed * 11.0;
      actor.vx = tanX * orbSpd + rNx * Math.max(-5.5, Math.min(7.5, radErr * 4.5));
      actor.vz = tanZ * orbSpd + rNz * Math.max(-5.5, Math.min(7.5, radErr * 4.5));
    } else if (mv.motion.kind === "pack_hunt") {
      if (rt.dashStep === 1 && rt.phaseTimer <= (mv.active * 2) / 3) {
        rt.dashStep = 2;
        rt.hitApplied = false;
        const res = positionBehindFoeStrike(actor, foe, arenaRadius, -1, mv.motion.speed * 14.0);
        rt.dirX = res.dirX;
        rt.dirZ = res.dirZ;
        outEvents.push({
          owner,
          event: "active",
          move: mv,
          x: actor.x,
          y: actor.y,
          z: actor.z,
          dirX: rt.dirX,
          dirZ: rt.dirZ,
          colorHex: mv.colorHex,
        });
      } else if (rt.dashStep === 2 && rt.phaseTimer <= mv.active / 3) {
        rt.dashStep = 3;
        rt.hitApplied = false;
        const res = positionBehindFoeStrike(actor, foe, arenaRadius, 0, mv.motion.speed * 14.6);
        rt.dirX = res.dirX;
        rt.dirZ = res.dirZ;
        outEvents.push({
          owner,
          event: "active",
          move: mv,
          x: actor.x,
          y: actor.y,
          z: actor.z,
          dirX: rt.dirX,
          dirZ: rt.dirZ,
          colorHex: mv.colorHex,
        });
      }
    } else if (mv.motion.kind === "stampede" && !rt.hitApplied) {
      const rushSpd = mv.motion.speed * 14.0;
      actor.vx = rt.dirX * rushSpd;
      actor.vz = rt.dirZ * rushSpd;
    } else if (mv.motion.kind === "zigzag_dash") {
      if (rt.dashStep === 1 && rt.phaseTimer <= (mv.active * 2) / 3) {
        rt.dashStep = 2;
        const dx = foe.x - actor.x;
        const dz = foe.z - actor.z;
        const d = Math.hypot(dx, dz) || 1;
        rt.dirX = dx / d;
        rt.dirZ = dz / d;
        const px = -rt.dirZ;
        const pz = rt.dirX;
        const turnSpd = mv.motion.speed * 14.0;
        actor.vx = (rt.dirX * 0.76 - px * 0.65) * turnSpd;
        actor.vz = (rt.dirZ * 0.76 - pz * 0.65) * turnSpd;
        outEvents.push({
          owner,
          event: "active",
          move: mv,
          x: actor.x,
          y: actor.y,
          z: actor.z,
          dirX: rt.dirX,
          dirZ: rt.dirZ,
          colorHex: mv.colorHex,
        });
      } else if (rt.dashStep === 2 && rt.phaseTimer <= mv.active / 3) {
        rt.dashStep = 3;
        const dx = foe.x - actor.x;
        const dz = foe.z - actor.z;
        const d = Math.hypot(dx, dz) || 1;
        rt.dirX = dx / d;
        rt.dirZ = dz / d;
        const turnSpd = mv.motion.speed * 14.6;
        actor.vx = rt.dirX * turnSpd;
        actor.vz = rt.dirZ * turnSpd;
        outEvents.push({
          owner,
          event: "active",
          move: mv,
          x: actor.x,
          y: actor.y,
          z: actor.z,
          dirX: rt.dirX,
          dirZ: rt.dirZ,
          colorHex: mv.colorHex,
        });
      }
    } else if (mv.motion.kind === "storm_break") {
      if (rt.dashStep === 1 && rt.phaseTimer <= mv.active * 0.6) {
        rt.dashStep = 2;
        const dx = foe.x - actor.x;
        const dz = foe.z - actor.z;
        const d = Math.hypot(dx, dz) || 1;
        rt.dirX = dx / d;
        rt.dirZ = dz / d;
        actor.vx *= 0.25;
        actor.vz *= 0.25;
        outEvents.push({
          owner,
          event: "active",
          move: mv,
          x: actor.x,
          y: actor.y,
          z: actor.z,
          dirX: rt.dirX,
          dirZ: rt.dirZ,
          colorHex: mv.colorHex,
        });
      }
    }

    // Active hit-box check (one hit per target per move/dash, on real contact only)
    const stormBurstArmed = mv.motion.kind !== "storm_break" || rt.dashStep >= 2;
    if (stormBurstArmed && !rt.hitApplied && !foe.ringOut && !foe.bursted && Math.abs(foe.y - actor.y) < 1.2) {
      const hdx = foe.x - actor.x;
      const hdz = foe.z - actor.z;
      const dist = Math.hypot(hdx, hdz);
      const topWidthW = actor.r * 2;
      const specHitRadius = Math.max(actor.r + foe.r + 0.12, 1.2 * topWidthW);
      const hitEnvelope =
        mv.motion.kind === "roar_wave" ||
        mv.motion.kind === "storm_break" ||
        mv.motion.kind === "guard_stance" ||
        mv.motion.kind === "brace_stance"
          ? Math.max(specHitRadius, mv.hit.radius * 18)
          : specHitRadius;
      if (dist <= hitEnvelope) {
        rt.hitApplied = true;
        const ix = dist > 0.001 ? hdx / dist : rt.dirX;
        const iz = dist > 0.001 ? hdz / dist : rt.dirZ;
        const foeKbScale = foe.dataMove ? getDataMoveKnockbackScale(foe.dataMove) : 1.0;
        const foeWeight = foe.balance?.weight ?? 1.0;
        const moveKbCfgScale =
          mv.type === "ult" ? BALANCE_CONFIG.moves.ultKnockbackScale : BALANCE_CONFIG.moves.spKnockbackScale;
        const kbSpeed =
          (mv.hit.knockback * BALANCE_CONFIG.moves.moveHitSpeedBase * moveKbCfgScale * foeKbScale) /
          Math.max(0.4, foeWeight);
        foe.vx += ix * kbSpeed;
        foe.vz += iz * kbSpeed;
        foe.lastHitAge = 0;

        const maxHitsForKind =
          mv.motion.kind === "pack_hunt" ? 3 : mv.motion.kind === "double_dash" ? 2 : 1;
        onImpactHit({
          move: mv,
          dirX: ix,
          dirZ: iz,
          canRemovePip: !rt.pipRemoved,
          markPipRemoved: () => {
            rt.pipRemoved = true;
          },
          spinDamageShare: 1 / maxHitsForKind,
        });

        outEvents.push({
          owner,
          event: "impact",
          move: mv,
          x: (actor.x + foe.x) * 0.5,
          y: Math.max(actor.y, foe.y) + 0.12,
          z: (actor.z + foe.z) * 0.5,
          dirX: ix,
          dirZ: iz,
          colorHex: mv.colorHex,
        });
      }
    }

    if (rt.phaseTimer <= 0) {
      rt.phase = "recover";
      rt.phaseTimer = mv.recover;
      outEvents.push({
        owner,
        event: "recover",
        move: mv,
        x: actor.x,
        y: actor.y,
        z: actor.z,
        dirX: rt.dirX,
        dirZ: rt.dirZ,
        colorHex: mv.colorHex,
      });
    }
    return;
  }

  if (rt.phase === "recover" && rt.phaseTimer <= 0) {
    rt.phase = "cooldown";
    rt.cooldownTimer = mv.cooldown;
    if (mv.type === "ult") rt.cooldowns.ult = mv.cooldown;
    else rt.cooldowns.sp = mv.cooldown;
    rt.activeMove = null;
    rt.hitApplied = false;
    rt.pipRemoved = false;
    rt.dashStep = 0;
    outEvents.push({
      owner,
      event: "end",
      move: mv,
      x: actor.x,
      y: actor.y,
      z: actor.z,
      dirX: rt.dirX,
      dirZ: rt.dirZ,
      colorHex: mv.colorHex,
    });
  }
}
