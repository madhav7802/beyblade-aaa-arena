import rawMapsData from "@/data/maps.json";

export type ArenaMapId = "rail_ring" | "pillar_gates" | "crate_cross" | "twin_orbit";

export const PHASE_1_ACTIVE_MAP_IDS: readonly ArenaMapId[] = ["rail_ring"];
export const ALL_ARENA_MAP_IDS: readonly ArenaMapId[] = [
  "rail_ring",
  "pillar_gates",
  "crate_cross",
  "twin_orbit",
];

export interface RawMapRail {
  r: number;
  from: number;
  to: number;
}

export interface RawMapStructure {
  r: number;
  a: number;
  size: number;
}

export interface RawArenaMap {
  id: string;
  name: string;
  gap: number;
  rails: RawMapRail[];
  pillars: RawMapStructure[];
  blocks: RawMapStructure[];
  gaps: number[];
}

export interface RawArenaMapsFile {
  common: {
    radius: number;
    topRadius: number;
    arenaRadiusInTopRadii?: number;
    spawns: [number, number][];
    gapWidthDeg: number;
    gapCount: number;
  };
  maps: RawArenaMap[];
}

export interface LoadedArenaSpawn {
  x: number;
  z: number;
}

export interface LoadedArenaRail {
  radius: number;
  rNorm: number;
  fromDeg: number;
  toDeg: number;
  fromRad: number;
  toRad: number;
}

export interface LoadedArenaPillar {
  x: number;
  z: number;
  radius: number;
  restitution: number;
}

export interface LoadedArenaBlock {
  x: number;
  z: number;
  halfSize: number;
  sideLength: number;
  maxHp: number;
}

export interface LoadedArenaGap {
  centerDeg: number;
  halfWidthDeg: number;
}

export interface LoadedArenaMap {
  id: ArenaMapId;
  name: string;
  arenaRadius: number;
  topRadius: number;
  spawns: [LoadedArenaSpawn, LoadedArenaSpawn];
  rails: LoadedArenaRail[];
  pillars: LoadedArenaPillar[];
  blocks: LoadedArenaBlock[];
  gaps: LoadedArenaGap[];
}

// Spec Section 1: R = 35 * top's radius (0.78m * 35 = 27.3m; diameter = 35 W)
const DEFAULT_ARENA_RADIUS = 27.3;

/**
 * Spec Section 1 coordinate mapping:
 * Angles: 0° is +x, counter-clockwise. On Three.js floor: (x, z = -y).
 */
export function polarToFloorXZ(
  rFraction: number,
  angleDeg: number,
  arenaRadius: number
): { x: number; z: number } {
  const rad = (angleDeg * Math.PI) / 180;
  const dist = rFraction * arenaRadius;
  return {
    x: dist * Math.cos(rad),
    z: -(dist * Math.sin(rad)),
  };
}

export function loadArenaMap(
  mapId: ArenaMapId,
  arenaRadius = DEFAULT_ARENA_RADIUS
): LoadedArenaMap {
  const data = rawMapsData as RawArenaMapsFile;
  const entry =
    data.maps.find((m) => m.id === mapId) ??
    data.maps.find((m) => m.id === "rail_ring") ??
    data.maps[0];

  const R = arenaRadius * (data.common.radius || 1.0);
  const rawSpawns = data.common.spawns;
  const s0 = rawSpawns[0] ?? [-0.6, 0];
  const s1 = rawSpawns[1] ?? [0.6, 0];

  const spawns: [LoadedArenaSpawn, LoadedArenaSpawn] = [
    { x: s0[0] * R, z: -(s0[1] * R) },
    { x: s1[0] * R, z: -(s1[1] * R) },
  ];

  const halfGapDeg = (data.common.gapWidthDeg || 24) * 0.5;
  const gaps: LoadedArenaGap[] = (entry.gaps ?? []).map((centerDeg) => ({
    centerDeg,
    halfWidthDeg: halfGapDeg,
  }));

  const rails: LoadedArenaRail[] = (entry.rails ?? []).map((rail) => ({
    radius: rail.r * R,
    rNorm: rail.r,
    fromDeg: rail.from,
    toDeg: rail.to,
    fromRad: (rail.from * Math.PI) / 180,
    toRad: (rail.to * Math.PI) / 180,
  }));

  const pillars: LoadedArenaPillar[] = (entry.pillars ?? []).map((pil) => {
    const pos = polarToFloorXZ(pil.r, pil.a, R);
    return {
      x: pos.x,
      z: pos.z,
      radius: pil.size * R,
      restitution: 0.7,
    };
  });

  const blocks: LoadedArenaBlock[] = (entry.blocks ?? []).map((blk) => {
    const pos = polarToFloorXZ(blk.r, blk.a, R);
    const sideLength = 1.7 * blk.size * R;
    return {
      x: pos.x,
      z: pos.z,
      halfSize: sideLength * 0.5,
      sideLength,
      maxHp: 3,
    };
  });

  return {
    id: (entry.id as ArenaMapId) ?? "rail_ring",
    name: entry.name,
    arenaRadius: R,
    topRadius: (data.common.topRadius || 0.05) * R,
    spawns,
    rails,
    pillars,
    blocks,
    gaps,
  };
}

/** Phase 1 entry point: returns only the Rail Ring map definition. */
export function loadRailRingMap(arenaRadius = DEFAULT_ARENA_RADIUS): LoadedArenaMap {
  return loadArenaMap("rail_ring", arenaRadius);
}
