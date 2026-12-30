import React from "react";
import { ArrowRight, Check, Compass, ShieldAlert, Swords } from "lucide-react";
import { CareerOpponent, StadiumConfig, StadiumId } from "@/types/game";
import { CAREER_OPPONENTS, STADIUMS } from "@/data/partsCatalog";
import { SlantButton } from "@/components/ui/SlantButton";
import { ArenaMapMinimap } from "@/components/ui/ArenaMapMinimap";

interface ArenaSelectPageProps {
  selectedStadiumId: StadiumId;
  selectedOpponentId: string;
  aiDifficulty: number;
  onSelectStadium: (id: StadiumId) => void;
  onSelectOpponent: (id: string) => void;
  onSelectDifficulty: (d: number) => void;
  onBackGarage: () => void;
  onProceedLaunch: () => void;
}

export const ArenaSelectPage: React.FC<ArenaSelectPageProps> = ({
  selectedStadiumId,
  selectedOpponentId,
  aiDifficulty,
  onSelectStadium,
  onSelectOpponent,
  onSelectDifficulty,
  onBackGarage,
  onProceedLaunch,
}) => {
  const activeStadium: StadiumConfig =
    STADIUMS.find((s) => s.id === selectedStadiumId) ?? STADIUMS[0];
  const activeOpponent: CareerOpponent =
    CAREER_OPPONENTS.find((o) => o.id === selectedOpponentId) ?? CAREER_OPPONENTS[2];

  return (
    <div className="space-y-5">
      {/* Page Banner */}
      <div className="hud-chamfer sb-glass border border-[color:var(--sb-border-neon)] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 sb-slant rounded-lg bg-[image:var(--sb-gradient-brand)] flex items-center justify-center text-slate-950">
            <Compass className="w-4 h-4" />
          </div>
          <div>
            <div className="text-[10px] font-mono-tech uppercase tracking-[0.22em] text-cyan-300">
              Step 2 of 3 · Stadium &amp; Challenger
            </div>
            <h1 className="sb-heading text-2xl text-white">
              CHOOSE YOUR <span className="text-[color:var(--sb-cyan)]">ARENA</span>
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <SlantButton variant="ghost" onClick={onBackGarage}>
            <span>← Garage</span>
          </SlantButton>
          <SlantButton variant="primary" onClick={onProceedLaunch}>
            <span>Proceed to Launch Setup</span>
            <ArrowRight className="w-4 h-4" />
          </SlantButton>
        </div>
      </div>

      {/* Stadium Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {STADIUMS.map((stadium) => {
          const isSelected = stadium.id === activeStadium.id;
          return (
            <button
              key={stadium.id}
              type="button"
              onClick={() => onSelectStadium(stadium.id)}
              className={`text-left hud-chamfer sb-glass border p-4 transition cursor-pointer flex flex-col justify-between ${
                isSelected
                  ? "border-cyan-400 shadow-[var(--sb-glow-cyan)]"
                  : "border-slate-800 hover:border-violet-400/60"
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2 mb-2.5">
                  <div className="flex items-center gap-2.5">
                    {stadium.mapId ? (
                      <ArenaMapMinimap mapId={stadium.mapId} size={68} />
                    ) : (
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-white/50"
                        style={{ backgroundColor: stadium.neonAccentColor }}
                      />
                    )}
                    {stadium.mapId && (
                      <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 border border-cyan-400/35 text-[9px] font-mono-tech font-bold uppercase text-cyan-300">
                        Tactical Map
                      </span>
                    )}
                  </div>
                  {isSelected && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-cyan-400 text-slate-950 text-[10px] font-mono-tech font-bold uppercase shrink-0">
                      <Check className="w-3 h-3" /> Selected
                    </span>
                  )}
                </div>

                <h2 className="sb-heading text-xl text-white">{stadium.name}</h2>
                <div className="text-[11px] font-mono-tech text-cyan-300/90 uppercase mb-2">
                  {stadium.subtitle}
                </div>
                <p className="text-xs text-slate-300/90 leading-relaxed">{stadium.description}</p>
              </div>

              <div className="mt-4 pt-3 border-t border-slate-800/90 grid grid-cols-3 gap-2 text-[10px] font-mono-tech">
                <div>
                  <div className="text-slate-400 uppercase">Dish</div>
                  <div className="text-white font-bold">{stadium.dishRadius}m</div>
                </div>
                <div>
                  <div className="text-slate-400 uppercase">Friction</div>
                  <div className="text-cyan-300 font-bold">{stadium.floorFrictionMod}x</div>
                </div>
                <div>
                  <div className="text-slate-400 uppercase">Rail Boost</div>
                  <div className="text-violet-300 font-bold">{stadium.xtremeRailBoost}x</div>
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Challenger + Difficulty Selector */}
      <div className="hud-chamfer sb-glass border border-[color:var(--sb-border-violet)] p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
        <div className="lg:col-span-7 space-y-2">
          <div className="flex items-center gap-2 text-[11px] font-mono-tech uppercase tracking-widest text-violet-300">
            <Swords className="w-3.5 h-3.5" /> Challenger Blader
          </div>
          <div className="flex flex-wrap gap-2">
            {CAREER_OPPONENTS.map((opp) => {
              const sel = opp.id === activeOpponent.id;
              return (
                <button
                  key={opp.id}
                  type="button"
                  onClick={() => onSelectOpponent(opp.id)}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-mono-tech transition cursor-pointer ${
                    sel
                      ? "bg-[image:var(--sb-gradient-brand)] text-slate-950 font-bold border-white/60"
                      : "bg-[color:var(--sb-navy)]/85 text-slate-300 border-slate-800 hover:border-cyan-400/50"
                  }`}
                >
                  {opp.bladerName} · {opp.build.name}
                </button>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-5 space-y-2">
          <div className="flex items-center gap-2 text-[11px] font-mono-tech uppercase tracking-widest text-rose-300">
            <ShieldAlert className="w-3.5 h-3.5" /> AI Combat Tier
          </div>
          <div className="flex flex-wrap gap-1.5">
            {[
              { label: "Rookie", val: 0.55 },
              { label: "Hard", val: 0.75 },
              { label: "Pro", val: 0.88 },
              { label: "Nightmare", val: 1.0 },
            ].map((tier) => (
              <button
                key={tier.label}
                type="button"
                onClick={() => onSelectDifficulty(tier.val)}
                className={`px-3 py-1.5 rounded-lg text-xs font-display font-bold uppercase cursor-pointer transition border ${
                  Math.abs(aiDifficulty - tier.val) < 0.04
                    ? "bg-rose-500 text-white border-rose-300 shadow-[0_0_12px_rgba(244,63,94,0.45)]"
                    : "bg-slate-950 text-slate-400 border-slate-800 hover:text-white"
                }`}
              >
                {tier.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
