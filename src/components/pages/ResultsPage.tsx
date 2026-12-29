import React from "react";
import { Coins, Compass, Home, RotateCcw, Sparkles, Trophy } from "lucide-react";
import { MatchResultSummary } from "@/types/game";
import { SlantButton } from "@/components/ui/SlantButton";

interface ResultsPageProps {
  result: MatchResultSummary | null;
  playerName: string;
  opponentName: string;
  stadiumName: string;
  coinsEarned: number;
  xpEarned: number;
  onRematch: () => void;
  onTuneLaunch: () => void;
  onReturnHub: () => void;
}

export const ResultsPage: React.FC<ResultsPageProps> = ({
  result,
  playerName,
  opponentName,
  stadiumName,
  coinsEarned,
  xpEarned,
  onRematch,
  onTuneLaunch,
  onReturnHub,
}) => {
  if (!result) {
    return (
      <div className="hud-chamfer sb-glass border border-[color:var(--sb-border-neon)] p-8 text-center space-y-4 max-w-lg mx-auto mt-10">
        <h1 className="sb-heading text-2xl text-white">No Match Data Yet</h1>
        <p className="text-xs text-slate-300">
          Complete a stadium clash first to view full battle results and rewards.
        </p>
        <SlantButton variant="primary" onClick={onReturnHub}>
          <Home className="w-4 h-4" />
          <span>Return to Hub</span>
        </SlantButton>
      </div>
    );
  }

  const isWin = result.winner === "p1";
  const isDraw = result.winner === "draw";
  const headline = isWin
    ? `${playerName} VICTORY!`
    : isDraw
    ? "DOUBLE DRAW!"
    : `${opponentName} PREVAILS`;

  return (
    <div className="max-w-3xl mx-auto py-6">
      <div className="hud-chamfer sb-glass border border-[color:var(--sb-border-neon)] p-6 sm:p-8 shadow-[var(--sb-glow-cyan)] space-y-6 text-center">
        <div className="inline-flex items-center gap-2 px-4 py-1 sb-slant bg-[image:var(--sb-gradient-brand)] text-slate-950 font-mono-tech font-bold text-xs uppercase tracking-widest">
          <Trophy className="w-3.5 h-3.5" />
          <span>{result.finishType.replace("_", " ")}</span>
        </div>

        <div>
          <div className="text-[11px] font-mono-tech uppercase tracking-[0.22em] text-cyan-300/80 mb-1">
            {stadiumName}
          </div>
          <h1 className="sb-heading text-4xl sm:text-5xl text-white">{headline}</h1>
          <p className="text-xs sm:text-sm text-slate-300 mt-2">
            {result.finishType === "BURST_FINISH"
              ? "Burst Lock shattered under high-energy collision!"
              : result.finishType === "RING_OUT"
              ? "Rival launched cleanly beyond the stadium perimeter!"
              : "Decided by final rotational stamina inside the dish!"}
          </p>
        </div>

        <div className="flex flex-wrap justify-center gap-3">
          <div className="px-4 py-2 rounded-lg bg-amber-500/10 border border-amber-400/35 text-amber-300 font-mono-tech font-bold text-xs flex items-center gap-1.5">
            <Coins className="w-4 h-4" /> +{coinsEarned} Credits
          </div>
          <div className="px-4 py-2 rounded-lg bg-violet-500/15 border border-violet-400/40 text-violet-200 font-mono-tech font-bold text-xs flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-cyan-300" /> +{xpEarned} XP
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="hud-chamfer bg-[color:var(--sb-navy)]/90 border border-slate-800 p-3">
            <div className="text-[10px] font-mono-tech uppercase text-slate-400">Duration</div>
            <div className="sb-heading text-xl text-white mt-0.5">{result.durationSec}s</div>
          </div>
          <div className="hud-chamfer bg-[color:var(--sb-navy)]/90 border border-slate-800 p-3">
            <div className="text-[10px] font-mono-tech uppercase text-slate-400">Clashes</div>
            <div className="sb-heading text-xl text-cyan-300 mt-0.5">{result.clashCount}</div>
          </div>
          <div className="hud-chamfer bg-[color:var(--sb-navy)]/90 border border-slate-800 p-3">
            <div className="text-[10px] font-mono-tech uppercase text-slate-400">Peak Impact</div>
            <div className="sb-heading text-xl text-amber-300 mt-0.5">{result.maxImpactForce} N</div>
          </div>
          <div className="hud-chamfer bg-[color:var(--sb-navy)]/90 border border-slate-800 p-3">
            <div className="text-[10px] font-mono-tech uppercase text-slate-400">Specials Used</div>
            <div className="sb-heading text-xl text-violet-300 mt-0.5">{result.specialsUsed}</div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 text-xs font-mono-tech text-left">
          <div className="p-3 rounded-lg bg-cyan-500/10 border border-cyan-400/30">
            <div className="text-cyan-300 uppercase text-[10px]">{playerName} Remaining</div>
            <div className="text-white font-bold text-base">{result.p1RpmRemaining} RPM</div>
          </div>
          <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-400/30">
            <div className="text-rose-300 uppercase text-[10px]">{opponentName} Remaining</div>
            <div className="text-white font-bold text-base">{result.p2RpmRemaining} RPM</div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <SlantButton variant="primary" onClick={onRematch}>
            <RotateCcw className="w-4 h-4" />
            <span>Rematch</span>
          </SlantButton>
          <SlantButton variant="secondary" onClick={onTuneLaunch}>
            <Compass className="w-4 h-4" />
            <span>Tune Launch</span>
          </SlantButton>
          <SlantButton variant="ghost" onClick={onReturnHub}>
            <Home className="w-4 h-4" />
            <span>Return to Hub</span>
          </SlantButton>
        </div>
      </div>
    </div>
  );
};
