import React from "react";
import {
  Compass,
  Cpu,
  Crown,
  Flame,
  Globe,
  Hammer,
  Shield,
  Sparkles,
  Swords,
  Trophy,
  Users,
  Wrench,
} from "lucide-react";
import { CareerSaveData, ComputedPhysicsStats, EnergyLayer, GameMode } from "@/types/game";
import { BladePreview3D } from "@/components/BladePreview3D";
import { SlantButton } from "@/components/ui/SlantButton";
import { AppRoute } from "@/router/routes";
import { resolveAssetUrl } from "@/config/assets";

interface HubPageProps {
  save: CareerSaveData;
  activeLayer: EnergyLayer;
  physics: ComputedPhysicsStats;
  arenaChosen: boolean;
  forgeEnabled: boolean;
  oracleEnabled: boolean;
  onNavigate: (route: AppRoute) => void;
}

export const HubPage: React.FC<HubPageProps> = ({
  save,
  activeLayer,
  physics,
  arenaChosen,
  forgeEnabled,
  oracleEnabled,
  onNavigate,
}) => {
  const modeCards: Array<{
    id: GameMode;
    title: string;
    subtitle: string;
    desc: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      id: "quick",
      title: "Quick Battle",
      subtitle: "Instant 3D Clash",
      desc: "Pick any stadium dish, tune launch power & angle, and duel AI rivals immediately.",
      icon: Swords,
    },
    {
      id: "career",
      title: "Career Circuit",
      subtitle: "8 Ranked Challengers",
      desc: "Climb the Championship bracket, defeat Boss Bladers & earn credits for parts.",
      icon: Crown,
    },
    {
      id: "tournament",
      title: "Tournament Cup",
      subtitle: "8-Blader Elimination",
      desc: "Fight through Quarterfinals, Semifinals, and Grand Final for the Championship Cup.",
      icon: Trophy,
    },
    {
      id: "local_pvp",
      title: "Local Multiplayer",
      subtitle: "2P Shared Keyboard",
      desc: "Simultaneous P1 (Arrows+Z/X/C+Space+E) vs P2 (WASD+F/G/Y+T+R) clash.",
      icon: Users,
    },
    {
      id: "online_pvp",
      title: "Online PvP",
      subtitle: "Room-Code Network Sync",
      desc: "Connect over WebSocket Relay or Multi-Tab Channel with synchronized launches.",
      icon: Globe,
    },
    {
      id: "practice",
      title: "Practice Arena",
      subtitle: "Live Physics Telemetry",
      desc: "Test MOI, friction, dash trajectories & Spirit Ultimates with live vector stats.",
      icon: Cpu,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Hero Active Loadout & Guided Match Setup */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 hud-chamfer sb-glass border border-[color:var(--sb-border-neon)] p-5 shadow-[var(--sb-glow-cyan)]">
        <div className="lg:col-span-7 flex flex-col justify-between space-y-4">
          <div>
            <div className="inline-flex items-center gap-1.5 px-3 py-0.5 sb-slant bg-gradient-to-r from-cyan-500/20 to-violet-500/20 border border-cyan-400/35 text-cyan-200 text-[10px] font-mono-tech font-bold uppercase tracking-widest mb-3">
              <Sparkles className="w-3 h-3 text-violet-300" />
              <span>Spirit Blade Command Hub · 120Hz Physics</span>
            </div>
            <h1 className="sb-heading text-3xl sm:text-5xl text-white leading-[1.02]">
              PREPARE FOR{" "}
              <span className="bg-[image:var(--sb-gradient-brand)] bg-clip-text text-transparent">
                ARENA CLASH
              </span>
            </h1>
            <p className="text-xs sm:text-sm text-slate-300/90 mt-2.5 max-w-xl leading-relaxed">
              Inspect your Spirit Blade top in the Garage, lock in a stadium dish, calibrate your ripcord launch, or jump directly into any competitive circuit mode below.
            </p>
          </div>

          {/* Active Loadout + Primary Guided Flow Actions */}
          <div className="hud-chamfer bg-[color:var(--sb-navy)]/90 border border-[color:var(--sb-border-violet)] p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              {activeLayer.emblemTexture && (
                <img
                  src={resolveAssetUrl(activeLayer.emblemTexture)}
                  alt={activeLayer.name}
                  className="w-12 h-12 rounded-lg object-cover border border-cyan-400/45 shadow-[0_0_14px_rgba(34,211,238,0.25)]"
                />
              )}
              <div>
                <div className="text-[10px] font-mono-tech uppercase tracking-[0.18em] text-cyan-300/80">
                  Selected Top · {physics.bladeClass}
                </div>
                <div className="sb-heading text-base text-white">
                  {save.p1Build.name}{" "}
                  <span className="text-violet-300 text-xs font-normal ml-1">
                    {physics.totalMassGrams}g
                  </span>
                </div>
                <div className="text-[11px] text-slate-400 font-mono-tech">
                  PWR {physics.powerRank} · {physics.maxRpm} RPM · {save.p1Build.spinDirection.toUpperCase()}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <SlantButton variant="secondary" onClick={() => onNavigate("garage")}>
                <Wrench className="w-3.5 h-3.5 text-cyan-300" />
                <span>Garage</span>
              </SlantButton>
              <SlantButton
                variant="primary"
                onClick={() => onNavigate(arenaChosen ? "launch" : "arena")}
              >
                <Compass className="w-3.5 h-3.5" />
                <span>{arenaChosen ? "Launch Setup" : "Select Arena"}</span>
              </SlantButton>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5">
          <BladePreview3D build={save.p1Build} heightClass="h-60 lg:h-68" />
        </div>
      </div>

      {/* Creation Tools Row (Forge & Spirit Oracle when enabled) */}
      {(forgeEnabled || oracleEnabled) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {forgeEnabled && (
            <button
              type="button"
              onClick={() => onNavigate("forge")}
              className="text-left hud-chamfer sb-glass border border-[color:var(--sb-border-neon)] hover:border-cyan-300 p-4 flex items-center justify-between gap-3 transition cursor-pointer group"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 sb-slant rounded-lg bg-[image:var(--sb-gradient-brand)] flex items-center justify-center text-slate-950">
                  <Hammer className="w-4 h-4" />
                </div>
                <div>
                  <div className="sb-heading text-base text-white group-hover:text-cyan-300 transition">
                    The Forge Workbench
                  </div>
                  <div className="text-xs text-slate-400">
                    Custom metallic finishes, balanced stat tuning &amp; live 3D inspection
                  </div>
                </div>
              </div>
              <span className="sb-heading text-xs text-cyan-300">Open →</span>
            </button>
          )}
          {oracleEnabled && (
            <button
              type="button"
              onClick={() => onNavigate("oracle")}
              className="text-left hud-chamfer sb-glass border border-[color:var(--sb-border-violet)] hover:border-violet-300 p-4 flex items-center justify-between gap-3 transition cursor-pointer group"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 sb-slant rounded-lg bg-gradient-to-br from-violet-500 to-cyan-400 flex items-center justify-center text-slate-950">
                  <Flame className="w-4 h-4" />
                </div>
                <div>
                  <div className="sb-heading text-base text-white group-hover:text-violet-300 transition">
                    Spirit Oracle
                  </div>
                  <div className="text-xs text-slate-400">
                    Channel your blader temperament to resonate with a signature Spirit Beast
                  </div>
                </div>
              </div>
              <span className="sb-heading text-xs text-violet-300">Channel →</span>
            </button>
          )}
        </div>
      )}

      {/* 6 Competitive Modes Grid */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h2 className="sb-heading text-sm text-slate-200 flex items-center gap-2 tracking-wider">
            <Shield className="w-4 h-4 text-cyan-400" />
            <span>Competitive Modes</span>
          </h2>
          <span className="text-[11px] font-mono-tech text-slate-400">
            BURSTS: {save.stats.burstFinishes} · RING-OUTS: {save.stats.ringOuts} · CUPS: {save.stats.tournamentTitles}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {modeCards.map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => onNavigate(card.id)}
                className="text-left hud-chamfer sb-glass border border-[color:var(--sb-border-neon)]/70 hover:border-violet-400/75 p-4 transition transform hover:-translate-y-0.5 hover:shadow-[var(--sb-glow-violet)] cursor-pointer flex flex-col justify-between group"
              >
                <div>
                  <div className="flex items-center justify-between mb-2.5">
                    <div className="w-9 h-9 sb-slant rounded-lg bg-[image:var(--sb-gradient-brand)] flex items-center justify-center shadow-[0_0_16px_rgba(34,211,238,0.25)]">
                      <Icon className="w-4 h-4 text-slate-950" />
                    </div>
                    <span className="text-[9px] font-mono-tech font-bold uppercase tracking-widest text-cyan-200 bg-[color:var(--sb-navy)] border border-cyan-500/25 px-2 py-0.5 rounded">
                      {card.subtitle}
                    </span>
                  </div>
                  <h3 className="sb-heading text-lg text-white group-hover:text-cyan-300 transition">
                    {card.title}
                  </h3>
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed">{card.desc}</p>
                </div>
                <div className="mt-3 sb-heading text-[11px] text-cyan-300 tracking-widest flex items-center gap-1">
                  <span>Enter Mode</span>
                  <span className="group-hover:translate-x-1 transition">→</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
