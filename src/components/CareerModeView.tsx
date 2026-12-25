import React, { useState } from "react";
import { CareerOpponent, CareerSaveData, MatchResultSummary } from "@/types/game";
import { CAREER_OPPONENTS, computeBuildPhysics, getLayerById, getStadiumById } from "@/data/partsCatalog";
import { ArenaViewport } from "@/engine/ArenaViewport";
import { CheckCircle2, Coins, Crown, Play, ShieldAlert, Sparkles } from "lucide-react";

interface CareerModeViewProps {
  save: CareerSaveData;
  onCareerVictory: (opp: CareerOpponent, res: MatchResultSummary) => void;
  onRecordLoss: (res: MatchResultSummary) => void;
}

export const CareerModeView: React.FC<CareerModeViewProps> = ({
  save,
  onCareerVictory,
  onRecordLoss,
}) => {
  const [activeOpp, setActiveOpp] = useState<CareerOpponent | null>(null);
  const [matchKey, setMatchKey] = useState(1);

  if (activeOpp) {
    const stadium = getStadiumById(activeOpp.stadiumId);
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between rounded-xl bg-slate-900/90 border border-amber-500/30 px-4 py-2.5">
          <div>
            <span className="text-[10px] uppercase tracking-widest text-amber-300 font-bold">
              CAREER RANK {activeOpp.rank} CHALLENGE
            </span>
            <h3 className="font-display font-bold text-white text-base">
              VS {activeOpp.bladerName} — "{activeOpp.quote}"
            </h3>
          </div>
          <button
            onClick={() => setActiveOpp(null)}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
          >
            Back to Ladder
          </button>
        </div>

        <ArenaViewport
          stadium={stadium}
          p1Build={save.p1Build}
          p1Upgrades={save.upgrades}
          p2Build={activeOpp.build}
          p2Upgrades={activeOpp.upgrades}
          p1Name={save.p1Build.name}
          p2Name={activeOpp.bladerName}
          p2Mode="ai"
          aiDifficulty={activeOpp.aiDifficulty}
          matchKey={matchKey}
          onMatchFinish={(res) => {
            if (res.winner === "p1") {
              onCareerVictory(activeOpp, res);
            } else {
              onRecordLoss(res);
            }
          }}
          onRematch={() => setMatchKey((k) => k + 1)}
          onExitArena={() => setActiveOpp(null)}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-gradient-to-r from-slate-900 via-slate-900/90 to-cyan-950/50 border border-cyan-500/25 p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-black text-white uppercase tracking-wide flex items-center gap-2">
            <Crown className="w-6 h-6 text-amber-400" /> National Career Circuit
          </h2>
          <p className="text-xs text-slate-300 mt-1">
            Defeat ranked circuit bosses to earn Credits & XP for Workshop parts and Core Upgrades.
          </p>
        </div>
        <div className="flex gap-3 text-xs font-bold">
          <div className="px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-cyan-300">
            Cleared: {save.defeatedCareerIds.length}/{CAREER_OPPONENTS.length}
          </div>
          <div className="px-3.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-amber-300">
            Blader Level {save.level} ({save.xp} XP)
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {CAREER_OPPONENTS.map((opp, idx) => {
          const cleared = save.defeatedCareerIds.includes(opp.id);
          const prevCleared = idx === 0 || save.defeatedCareerIds.includes(CAREER_OPPONENTS[idx - 1].id);
          const layer = getLayerById(opp.build.layerId);
          const stats = computeBuildPhysics(opp.build, opp.upgrades);
          const stadium = getStadiumById(opp.stadiumId);

          return (
            <div
              key={opp.id}
              className={`rounded-2xl p-4 border transition flex flex-col justify-between ${
                cleared
                  ? "bg-emerald-950/20 border-emerald-500/35"
                  : prevCleared
                  ? "bg-slate-900/90 border-cyan-500/35 shadow-[0_0_25px_rgba(34,211,238,0.08)]"
                  : "bg-slate-950/70 border-slate-800/80 opacity-65"
              }`}
            >
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-slate-800 text-slate-200">
                    RANK #{opp.rank}
                  </span>
                  {cleared && (
                    <span className="text-emerald-400 text-xs font-bold flex items-center gap-1">
                      <CheckCircle2 className="w-4 h-4" /> DEFEATED
                    </span>
                  )}
                </div>

                <h3 className="font-display text-lg font-black text-white">{opp.bladerName}</h3>
                <div className="text-xs text-cyan-300 font-semibold mb-2">
                  {opp.title} · {opp.build.name} ({layer.bladeClass})
                </div>
                <p className="text-xs text-slate-400 italic mb-3">"{opp.quote}"</p>

                <div className="grid grid-cols-2 gap-2 text-[11px] rounded-xl bg-slate-950/85 p-2.5 border border-slate-800 mb-3">
                  <div>
                    <span className="text-slate-500">Power Rank:</span>{" "}
                    <span className="text-white font-bold">{stats.powerRank}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">Arena:</span>{" "}
                    <span className="text-cyan-300 font-semibold">{stadium.name}</span>
                  </div>
                  <div className="flex items-center gap-1 text-amber-300 font-bold">
                    <Coins className="w-3 h-3" /> +{opp.rewardCoins} CR
                  </div>
                  <div className="flex items-center gap-1 text-purple-300 font-bold">
                    <Sparkles className="w-3 h-3" /> +{opp.rewardXp} XP
                  </div>
                </div>
              </div>

              <button
                disabled={!prevCleared}
                onClick={() => {
                  setActiveOpp(opp);
                  setMatchKey((k) => k + 1);
                }}
                className={`w-full py-2.5 rounded-xl font-display font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition ${
                  prevCleared
                    ? "bg-gradient-to-r from-cyan-400 to-blue-500 hover:from-cyan-300 hover:to-blue-400 text-slate-950 cursor-pointer"
                    : "bg-slate-900 text-slate-500 cursor-not-allowed"
                }`}
              >
                {prevCleared ? (
                  <>
                    <Play className="w-4 h-4 fill-current" /> {cleared ? "Rematch Boss" : "Challenge Boss"}
                  </>
                ) : (
                  <>
                    <ShieldAlert className="w-4 h-4" /> Defeat Rank #{opp.rank - 1} First
                  </>
                )}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};
