import React, { useEffect } from "react";
import { ArrowLeft, Compass, Flame, Gauge, Zap } from "lucide-react";
import { shouldBlockPageScroll } from "@/engine/inputLayer";
import {
  BladeBuild,
  CareerOpponent,
  ComputedPhysicsStats,
  LaunchParams,
  StadiumConfig,
} from "@/types/game";
import { BladePreview3D } from "@/components/BladePreview3D";
import { SlantButton } from "@/components/ui/SlantButton";

interface LaunchPageProps {
  build: BladeBuild;
  stats: ComputedPhysicsStats;
  stadium: StadiumConfig;
  opponent: CareerOpponent;
  launch: LaunchParams;
  onChangeLaunch: (next: LaunchParams) => void;
  onChangeSpin: (dir: "cw" | "ccw") => void;
  onBackArena: () => void;
  onStartBattle: () => void;
}

export const LaunchPage: React.FC<LaunchPageProps> = ({
  build,
  stats,
  stadium,
  opponent,
  launch,
  onChangeLaunch,
  onChangeSpin,
  onBackArena,
  onStartBattle,
}) => {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (shouldBlockPageScroll(e)) {
        e.preventDefault();
      }
      if ((e.code === "Space" || e.code === "Enter") && !e.repeat) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag !== "BUTTON" && tag !== "A" && tag !== "SELECT") {
          e.preventDefault();
          onStartBattle();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onStartBattle]);

  return (
    <div className="min-h-screen w-full bg-[color:var(--sb-navy-deep)] bg-cyber-grid text-slate-100 flex flex-col justify-between p-4 sm:p-8 relative overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -top-36 left-1/3 h-[420px] w-[620px] rounded-full bg-cyan-500/14 blur-[130px]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -bottom-36 right-0 h-[420px] w-[520px] rounded-full bg-violet-600/18 blur-[130px]"
      />

      {/* Minimal Launch Header (Full Menu Hidden) */}
      <header className="relative z-10 max-w-5xl w-full mx-auto flex items-center justify-between gap-3">
        <SlantButton variant="ghost" onClick={onBackArena} className="px-4 py-2 text-xs">
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Arena</span>
        </SlantButton>
        <div className="text-right">
          <div className="sb-heading text-base text-white">
            SPIRIT <span className="text-[color:var(--sb-cyan)]">BLADE</span>
          </div>
          <div className="font-mono-tech text-[10px] tracking-[0.22em] text-violet-300 uppercase">
            Step 3 of 3 · Launch Calibration
          </div>
        </div>
      </header>

      {/* Center Calibration Deck */}
      <main className="relative z-10 my-auto py-6 max-w-5xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        <div className="lg:col-span-6 space-y-5 hud-chamfer sb-glass border border-[color:var(--sb-border-neon)] p-6 shadow-[var(--sb-glow-cyan)]">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[10px] font-mono-tech uppercase tracking-widest text-cyan-300 mb-1">
              <Gauge className="w-3.5 h-3.5" /> Ripcord Calibration
            </div>
            <h1 className="sb-heading text-3xl text-white">
              SET <span className="bg-[image:var(--sb-gradient-brand)] bg-clip-text text-transparent">LAUNCH VECTOR</span>
            </h1>
          </div>

          <div className="space-y-4">
            <div>
              <div className="flex justify-between text-xs font-mono-tech mb-1.5">
                <span className="text-slate-300 uppercase">Launch Power</span>
                <span className="text-cyan-300 font-bold">{launch.power}%</span>
              </div>
              <input
                type="range"
                min={45}
                max={100}
                value={launch.power}
                onChange={(e) => onChangeLaunch({ ...launch, power: Number(e.target.value) })}
                className="w-full accent-cyan-400 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs font-mono-tech mb-1.5">
                <span className="text-slate-300 uppercase">Bank Shoot Angle</span>
                <span className="text-violet-300 font-bold">{launch.angleDeg}°</span>
              </div>
              <input
                type="range"
                min={-50}
                max={50}
                value={launch.angleDeg}
                onChange={(e) => onChangeLaunch({ ...launch, angleDeg: Number(e.target.value) })}
                className="w-full accent-violet-400 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs font-mono-tech mb-1.5">
                <span className="text-slate-300 uppercase">Stadium Drop Offset</span>
                <span className="text-amber-300 font-bold">{launch.dropRadius.toFixed(1)}m</span>
              </div>
              <input
                type="range"
                min={1.8}
                max={3.4}
                step={0.1}
                value={launch.dropRadius}
                onChange={(e) => onChangeLaunch({ ...launch, dropRadius: Number(e.target.value) })}
                className="w-full accent-amber-400 cursor-pointer"
              />
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-xs font-mono-tech uppercase text-slate-300">Spin Direction</span>
              <div className="flex gap-2">
                {(["ccw", "cw"] as const).map((dir) => (
                  <button
                    key={dir}
                    type="button"
                    onClick={() => {
                      onChangeSpin(dir);
                      onChangeLaunch({ ...launch, spinDir: dir });
                    }}
                    className={`sb-slant px-4 py-1.5 text-xs font-display font-bold uppercase cursor-pointer border transition ${
                      launch.spinDir === dir
                        ? "bg-[image:var(--sb-gradient-brand)] text-slate-950 border-white/60"
                        : "bg-[color:var(--sb-navy)] text-slate-300 border-slate-700 hover:border-cyan-400"
                    }`}
                  >
                    <span className="inline-block">{dir.toUpperCase()}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="pt-2">
            <SlantButton variant="primary" onClick={onStartBattle} className="w-full py-4 text-base">
              <Flame className="w-5 h-5" />
              <span>3 · 2 · 1 · Let It Rip!</span>
            </SlantButton>
          </div>
        </div>

        <div className="lg:col-span-6 space-y-4">
          <div className="hud-chamfer sb-glass border border-[color:var(--sb-border-violet)] p-3">
            <BladePreview3D build={build} heightClass="h-64" />
          </div>

          <div className="hud-chamfer sb-glass border border-[color:var(--sb-border-neon)] p-4 grid grid-cols-2 gap-4 text-xs">
            <div>
              <div className="text-[10px] font-mono-tech uppercase text-cyan-300 flex items-center gap-1 mb-0.5">
                <Zap className="w-3 h-3" /> Your Top
              </div>
              <div className="sb-heading text-sm text-white">{build.name}</div>
              <div className="text-[11px] font-mono-tech text-slate-400">
                PWR {stats.powerRank} · {stats.totalMassGrams}g
              </div>
            </div>
            <div>
              <div className="text-[10px] font-mono-tech uppercase text-rose-300 flex items-center gap-1 mb-0.5">
                <Compass className="w-3 h-3" /> {stadium.name}
              </div>
              <div className="sb-heading text-sm text-white">vs {opponent.bladerName}</div>
              <div className="text-[11px] font-mono-tech text-slate-400">
                {opponent.build.name} · {opponent.title}
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="relative z-10 max-w-5xl w-full mx-auto text-center text-[11px] font-mono-tech text-slate-500">
        SPACE / CLICK LAUNCH · ARROWS/WASD MOVE · X+MOVE DODGE · Z DASH · C GUARD · SPACE JUMP · Q/4/R ARTS · K SPIN · E ULT · ESC PAUSE
      </footer>
    </div>
  );
};
