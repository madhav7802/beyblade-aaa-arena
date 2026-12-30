import React from "react";
import { ArenaMapId, loadArenaMap } from "@/engine/mapLoader";

interface ArenaMapMinimapProps {
  mapId: ArenaMapId;
  size?: number;
}

function describeArc(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  const step = 12;
  const pts: string[] = [];
  const count = Math.max(2, Math.ceil(Math.abs(endDeg - startDeg) / step));
  for (let i = 0; i <= count; i++) {
    const deg = startDeg + ((endDeg - startDeg) * i) / count;
    const rad = (deg * Math.PI) / 180;
    const px = cx + r * Math.cos(rad);
    const py = cy - r * Math.sin(rad);
    pts.push(`${i === 0 ? "M" : "L"}${px.toFixed(1)},${py.toFixed(1)}`);
  }
  return pts.join(" ");
}

export const ArenaMapMinimap: React.FC<ArenaMapMinimapProps> = ({ mapId, size = 84 }) => {
  const loaded = loadArenaMap(mapId, 1.0);
  const cx = 50;
  const cy = 50;
  const R = 43;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      aria-label={`${loaded.name} tactical schematic`}
      className="shrink-0"
    >
      <circle cx={cx} cy={cy} r={R} fill="#0b1322" stroke="#475569" strokeWidth="1.8" />

      {/* 24° Crimson Ring-Out Gaps */}
      {loaded.gaps.map((g, i) => (
        <path
          key={`gap-${i}`}
          d={describeArc(cx, cy, R, g.centerDeg - g.halfWidthDeg, g.centerDeg + g.halfWidthDeg)}
          fill="none"
          stroke="#f43f5e"
          strokeWidth="3.5"
          strokeLinecap="butt"
        />
      ))}

      {/* Cyan Speed Rails */}
      {loaded.rails.map((rail, i) => (
        <path
          key={`rail-${i}`}
          d={describeArc(cx, cy, rail.rNorm * R, rail.fromDeg, rail.toDeg)}
          fill="none"
          stroke="#22d3ee"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
      ))}

      {/* Destructible 3-HP Amber Blocks (side = 1.7 * size) */}
      {loaded.blocks.map((blk, i) => {
        const side = blk.sideLength * R;
        const bx = cx + blk.x * R - side * 0.5;
        const by = cy + blk.z * R - side * 0.5;
        return (
          <rect
            key={`blk-${i}`}
            x={bx}
            y={by}
            width={side}
            height={side}
            rx="1.2"
            fill="#f59e0b"
            stroke="#78350f"
            strokeWidth="0.9"
          />
        );
      })}

      {/* Solid Pillars (0.7 restitution) */}
      {loaded.pillars.map((pil, i) => (
        <circle
          key={`pil-${i}`}
          cx={cx + pil.x * R}
          cy={cy + pil.z * R}
          r={Math.max(2.2, pil.radius * R)}
          fill="#cbd5e1"
          stroke="#64748b"
          strokeWidth="1"
        />
      ))}

      {/* P1 (left, crimson) & P2 (right, sky blue) Symmetrical Spawns */}
      <circle cx={cx + loaded.spawns[0].x * R} cy={cy + loaded.spawns[0].z * R} r="3.1" fill="#38bdf8" />
      <circle cx={cx + loaded.spawns[1].x * R} cy={cy + loaded.spawns[1].z * R} r="3.1" fill="#f43f5e" />
    </svg>
  );
};
