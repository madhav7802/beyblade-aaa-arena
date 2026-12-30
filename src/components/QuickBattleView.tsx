import React, { useState } from "react";
import { CareerSaveData, MatchResultSummary, StadiumId } from "@/types/game";
import { CAREER_OPPONENTS, DEFAULT_UPGRADES, STADIUMS, getStadiumById } from "@/data/partsCatalog";
import { ArenaViewport } from "@/engine/ArenaViewport";
import { ArenaMapMinimap } from "@/components/ui/ArenaMapMinimap";
import { ALL_ARENA_MAP_IDS } from "@/engine/mapLoader";

interface QuickBattleViewProps {
  save: CareerSaveData;
  onRecordMatch: (res: MatchResultSummary, coinReward: number, xpReward: number) => void;
}

export const QuickBattleView: React.FC<QuickBattleViewProps> = ({ save, onRecordMatch }) => {
  const [stadiumId, setStadiumId] = useState<StadiumId>("cyber_caldera");
  const [opponentIdx, setOpponentIdx] = useState(2);
  const [difficulty, setDifficulty] = useState(0.88);
  const [matchKey, setMatchKey] = useState(1);

  const opp = CAREER_OPPONENTS[opponentIdx] ?? CAREER_OPPONENTS[0];
  const stadium = getStadiumById(stadiumId);

  // Boost Quick Battle AI core levels dynamically on Pro / Nightmare difficulties
  const bonusTier = difficulty >= 0.95 ? 4 : difficulty >= 0.85 ? 2 : 0;
  const scaledUpgrades = {
    attackLevel: Math.min(5, (opp.upgrades?.attackLevel ?? 0) + bonusTier),
    defenseLevel: Math.min(5, (opp.upgrades?.defenseLevel ?? 0) + bonusTier),
    staminaLevel: Math.min(5, (opp.upgrades?.staminaLevel ?? 0) + bonusTier),
    burstLockLevel: Math.min(5, (opp.upgrades?.burstLockLevel ?? 0) + bonusTier),
    awakeningLevel: Math.min(5, (opp.upgrades?.awakeningLevel ?? 0) + bonusTier),
  };

  return (
    <div className="space-y-2">
      {/* Compact Single-Row Anime Match Bar */}
      <div className="hud-chamfer bg-slate-900/90 border border-cyan-500/20 px-3 py-1.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-display font-bold uppercase tracking-widest text-cyan-400">
              Stadium
            </span>
            <select
              title={stadium.description}
              value={stadiumId}
              onChange={(e) => {
                setStadiumId(e.target.value as StadiumId);
                setMatchKey((k) => k + 1);
              }}
              className="bg-slate-950 border border-slate-700/80 rounded-lg px-2.5 py-1 text-xs font-semibold text-white focus:border-cyan-400 focus:outline-none"
            >
              {STADIUMS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} — {s.subtitle}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[10px] font-display font-bold uppercase tracking-widest text-rose-400">
              Rival
            </span>
            <select
              value={opponentIdx}
              onChange={(e) => {
                setOpponentIdx(Number(e.target.value));
                setMatchKey((k) => k + 1);
              }}
              className="bg-slate-950 border border-slate-700/80 rounded-lg px-2.5 py-1 text-xs font-semibold text-white focus:border-rose-400 focus:outline-none"
            >
              {CAREER_OPPONENTS.map((o, idx) => (
                <option key={o.id} value={idx}>
                  {o.bladerName} ({o.build.name})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[10px] font-display font-bold uppercase tracking-widest text-slate-400">
            AI Tier
          </span>
          <div className="flex items-center gap-1 bg-slate-950 p-1 rounded-lg border border-slate-800">
            {[
              { label: "Rookie", val: 0.55 },
              { label: "Hard", val: 0.75 },
              { label: "Pro", val: 0.88 },
              { label: "Nightmare", val: 1.0 },
            ].map((tier) => (
              <button
                key={tier.label}
                onClick={() => {
                  setDifficulty(tier.val);
                  setMatchKey((k) => k + 1);
                }}
                className={`px-2.5 py-0.5 rounded text-[11px] font-display font-bold uppercase cursor-pointer transition ${
                  Math.abs(difficulty - tier.val) < 0.04
                    ? "bg-rose-500 text-white shadow-[0_0_10px_rgba(244,63,94,0.45)]"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                {tier.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Compact Visual Map Picker for the 4 maps.json arenas */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {ALL_ARENA_MAP_IDS.map((mId) => {
          const st = getStadiumById(mId);
          const active = stadiumId === mId;
          return (
            <button
              key={mId}
              type="button"
              onClick={() => {
                setStadiumId(mId);
                setMatchKey((k) => k + 1);
              }}
              className={`px-2.5 py-1.5 rounded-xl border text-left flex items-center gap-2 transition cursor-pointer ${
                active
                  ? "bg-cyan-950/70 border-cyan-400 shadow-[0_0_16px_rgba(34,211,238,0.28)]"
                  : "bg-slate-900/80 border-slate-800 hover:border-cyan-500/50"
              }`}
            >
              <ArenaMapMinimap mapId={mId} size={36} />
              <div className="min-w-0">
                <div className="text-xs font-display font-bold uppercase text-white truncate">
                  {st.name}
                </div>
                <div className="text-[10px] font-mono-tech text-cyan-300/85 truncate">
                  {st.subtitle.replace("Map Spec · ", "")}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      <ArenaViewport
        stadium={stadium}
        p1Build={save.p1Build}
        p1Upgrades={save.upgrades}
        p2Build={opp.build}
        p2Upgrades={scaledUpgrades}
        p1Name={save.p1Build.name}
        p2Name={opp.bladerName}
        p2Mode="ai"
        aiDifficulty={difficulty}
        matchKey={matchKey}
        onMatchFinish={(res) =>
          onRecordMatch(res, res.winner === "p1" ? 95 : 25, res.winner === "p1" ? 70 : 20)
        }
        onRematch={() => setMatchKey((k) => k + 1)}
      />
    </div>
  );
};
