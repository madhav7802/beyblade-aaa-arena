import rawMoves from "@/data/moves.json";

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
  hitApplied: boolean;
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
    hitApplied: false,
    dirX: 1,
    dirZ: 0,
  };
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

/**
 * Step 1 (Press): Check meter & cooldown. Spend once on entry, enter windup.
 */
export function tryStartDataMove(
  owner: "p1" | "p2",
  rt: DataMoveRuntime,
  move: DataMoveSpec,
  actor: { x: number; y: number; z: number; spirit: number; rpm: number; ringOut: boolean; bursted: boolean },
  foe: { x: number; z: number },
  outEvents: DataMoveTimelineEvent[]
): boolean {
  if (actor.ringOut || actor.bursted || actor.rpm <= 150) return false;
  if (rt.phase !== "ready" || rt.cooldownTimer > 0) return false;
  if (actor.spirit < move.cost) return false;

  // Spend once on entry
  actor.spirit = Math.max(0, actor.spirit - move.cost);

  const dx = foe.x - actor.x;
  const dz = foe.z - actor.z;
  const d = Math.hypot(dx, dz) || 1;

  rt.activeMove = move;
  rt.phase = "windup";
  rt.phaseTimer = move.windup;
  rt.hitApplied = false;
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
  rt.phase = "ready";
  rt.activeMove = null;
  rt.phaseTimer = 0;
  rt.hitApplied = false;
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
  },
  onImpactHit: (hit: {
    move: DataMoveSpec;
    dirX: number;
    dirZ: number;
  }) => void,
  outEvents: DataMoveTimelineEvent[]
): void {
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

      if (mv.motion.kind === "lunge") {
        const lungeSpd = mv.motion.speed * 10.5;
        actor.vx = rt.dirX * lungeSpd;
        actor.vz = rt.dirZ * lungeSpd;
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
    // Active hit-box check (one hit per target per move, on real contact only)
    if (!rt.hitApplied && !foe.ringOut && !foe.bursted && Math.abs(foe.y - actor.y) < 1.2) {
      const hdx = foe.x - actor.x;
      const hdz = foe.z - actor.z;
      const dist = Math.hypot(hdx, hdz);
      const hitEnvelope = actor.r + foe.r + Math.max(0.08, mv.hit.radius * arenaRadius * 0.35);
      if (dist <= hitEnvelope) {
        rt.hitApplied = true;
        const ix = dist > 0.001 ? hdx / dist : rt.dirX;
        const iz = dist > 0.001 ? hdz / dist : rt.dirZ;
        const kbSpeed = mv.hit.knockback * 9.5;
        foe.vx += ix * kbSpeed;
        foe.vz += iz * kbSpeed;
        foe.lastHitAge = 0;

        onImpactHit({ move: mv, dirX: ix, dirZ: iz });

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
    rt.activeMove = null;
    rt.hitApplied = false;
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
