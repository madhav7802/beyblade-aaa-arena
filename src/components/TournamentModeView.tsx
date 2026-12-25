import React, { useState } from "react";
import { BladeBuild, CareerSaveData, MatchResultSummary, UpgradeLevels } from "@/types/game";
import { TOURNAMENT_ROSTER, getStadiumById } from "@/data/partsCatalog";
import { ArenaViewport } from "@/engine/ArenaViewport";
import { Award, Play, RotateCcw, Trophy } from "lucide-react";

interface Entrant {
  id: string;
  name: string;
  isPlayer: boolean;
  build: BladeBuild;
  upgrades: UpgradeLevels;
  difficulty: number;
}

interface TournamentModeViewProps {
  save: CareerSaveData;
  onTournamentReward: (champion: boolean, res?: MatchResultSummary) => void;
}

export const TournamentModeView: React.FC<TournamentModeViewProps> = ({
  save,
  onTournamentReward,
}) => {
  const buildEntrants = (): Entrant[] => [
    {
      id: "player",
      name: save.p1Build.name + " (YOU)",
      isPlayer: true,
      build: save.p1Build,
      upgrades: save.upgrades,
      difficulty: 1,
    },
    ...TOURNAMENT_ROSTER.map((r) => ({
      id: r.id,
      name: r.bladerName,
      isPlayer: false,
      build: r.build,
      upgrades: r.upgrades,
      difficulty: r.difficulty,
    })),
  ];

  const [qf, setQf] = useState<Entrant[]>(buildEntrants);
  const [sf, setSf] = useState<(Entrant | null)[]>([null, null, null, null]);
  const [finals, setFinals] = useState<(Entrant | null)[]>([null, null]);
  const [champion, setChampion] = useState<Entrant | null>(null);
  const [eliminated, setEliminated] = useState(false);

  const [roundStage, setRoundStage] = useState<1 | 2 | 3>(1); // 1=QF, 2=SF, 3=Finals
  const [fightingOpp, setFightingOpp] = useState<Entrant | null>(null);
  const [matchKey, setMatchKey] = useState(1);

  const resetBracket = () => {
    setQf(buildEntrants());
    setSf([null, null, null, null]);
    setFinals([null, null]);
    setChampion(null);
    setEliminated(false);
    setRoundStage(1);
    setFightingOpp(null);
  };

  const getCurrentOpponent = (): Entrant | null => {
    if (eliminated || champion) return null;
    if (roundStage === 1) return qf[1];
    if (roundStage === 2) return sf[1];
    return finals[1];
  };

  const simMatch = (a: Entrant, b: Entrant): Entrant => {
    return a.difficulty + Math.random() * 0.25 >= b.difficulty + Math.random() * 0.25 ? a : b;
  };

  const handlePlayerBattleFinish = (res: MatchResultSummary) => {
    const opp = getCurrentOpponent();
    if (!opp) return;
    const playerEntrant = qf[0];

    if (res.winner !== "p1") {
      setEliminated(true);
      setFightingOpp(null);
      onTournamentReward(false, res);
      return;
    }

    if (roundStage === 1) {
      const nextSf = [
        playerEntrant,
        simMatch(qf[2], qf[3]),
        simMatch(qf[4], qf[5]),
        simMatch(qf[6], qf[7]),
      ];
      setSf(nextSf);
      setRoundStage(2);
      setFightingOpp(null);
      onTournamentReward(false, res);
    } else if (roundStage === 2) {
      const nextFinals = [playerEntrant, simMatch(sf[2]!, sf[3]!)];
      setFinals(nextFinals);
      setRoundStage(3);
      setFightingOpp(null);
      onTournamentReward(false, res);
    } else {
      setChampion(playerEntrant);
      setFightingOpp(null);
      onTournamentReward(true, res);
    }
  };

  if (fightingOpp) {
    const stadium =
      roundStage === 1
        ? getStadiumById("cyber_caldera")
        : roundStage === 2
        ? getStadiumById("titanium_bastion")
        : getStadiumById("hyper_vortex");
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between rounded-xl bg-slate-900/90 border border-purple-500/40 px-4 py-2.5">
          <div className="font-display font-bold text-white uppercase">
            {roundStage === 1 ? "QUARTERFINALS" : roundStage === 2 ? "SEMIFINALS" : "GRAND FINAL"} ·{" "}
            {save.p1Build.name} VS {fightingOpp.name}
          </div>
          <button
            onClick={() => setFightingOpp(null)}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 cursor-pointer"
          >
            View Bracket
          </button>
        </div>

        <ArenaViewport
          stadium={stadium}
          p1Build={save.p1Build}
          p1Upgrades={save.upgrades}
          p2Build={fightingOpp.build}
          p2Upgrades={fightingOpp.upgrades}
          p1Name={save.p1Build.name}
          p2Name={fightingOpp.name}
          p2Mode="ai"
          aiDifficulty={fightingOpp.difficulty}
          matchKey={matchKey}
          onMatchFinish={handlePlayerBattleFinish}
          onRematch={() => setMatchKey((k) => k + 1)}
          onExitArena={() => setFightingOpp(null)}
        />
      </div>
    );
  }

  const nextOpp = getCurrentOpponent();

  return (
    <div className="space-y-5">
      <div className="rounded-2xl bg-gradient-to-r from-slate-900 via-purple-950/35 to-slate-900 border border-purple-500/30 p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-black text-white uppercase flex items-center gap-2">
            <Trophy className="w-6 h-6 text-amber-400" /> World Championship Cup (8-Blader Bracket)
          </h2>
          <p className="text-xs text-slate-300 mt-1">
            Win 3 consecutive single-elimination rounds to claim the Cup (+500 CR bonus) & Title!
          </p>
        </div>

        <div className="flex gap-3">
          {nextOpp && (
            <button
              onClick={() => {
                setFightingOpp(nextOpp);
                setMatchKey((k) => k + 1);
              }}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 hover:from-amber-300 hover:to-orange-400 text-slate-950 font-display font-black text-xs uppercase tracking-wider flex items-center gap-2 cursor-pointer shadow-lg"
            >
              <Play className="w-4 h-4 fill-current" /> Fight Round {roundStage} vs {nextOpp.name}
            </button>
          )}
          <button
            onClick={resetBracket}
            className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-display font-bold text-xs uppercase flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" /> New Bracket
          </button>
        </div>
      </div>

      {champion && (
        <div className="rounded-2xl bg-amber-500/15 border border-amber-400/50 p-4 flex items-center justify-center gap-3 text-amber-200 font-display font-black text-lg uppercase">
          <Award className="w-7 h-7 text-amber-400" /> TOURNAMENT CHAMPION CROWNED: {champion.name}!
        </div>
      )}

      {eliminated && (
        <div className="rounded-2xl bg-rose-500/15 border border-rose-500/40 p-4 text-center text-rose-200 font-display font-bold text-sm uppercase">
          Eliminated in Round {roundStage}. Tune your blade in the Workshop or start a New Bracket!
        </div>
      )}

      {/* 3-Column Interactive Bracket Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Quarterfinals */}
        <div className="space-y-3">
          <div className="text-xs font-display font-bold uppercase tracking-widest text-cyan-300">
            Quarterfinals
          </div>
          {[0, 2, 4, 6].map((idx) => (
            <div key={idx} className="rounded-xl bg-slate-900/90 border border-slate-800 p-2.5 space-y-1.5 text-xs">
              <div className={`px-2 py-1 rounded ${qf[idx].isPlayer ? "bg-cyan-500/20 text-cyan-200 font-bold" : "text-slate-300"}`}>
                {qf[idx].name}
              </div>
              <div className="px-2 py-1 rounded bg-slate-950/70 text-slate-300">{qf[idx + 1].name}</div>
            </div>
          ))}
        </div>

        {/* Semifinals */}
        <div className="space-y-3">
          <div className="text-xs font-display font-bold uppercase tracking-widest text-purple-300">
            Semifinals
          </div>
          {[0, 2].map((idx) => (
            <div key={idx} className="rounded-xl bg-slate-900/90 border border-slate-800 p-3 space-y-2 text-xs md:mt-8">
              <div className={`px-2 py-1.5 rounded ${sf[idx]?.isPlayer ? "bg-cyan-500/20 text-cyan-200 font-bold" : "bg-slate-950/70 text-slate-400"}`}>
                {sf[idx]?.name ?? "TBD Winner"}
              </div>
              <div className="px-2 py-1.5 rounded bg-slate-950/70 text-slate-400">
                {sf[idx + 1]?.name ?? "TBD Winner"}
              </div>
            </div>
          ))}
        </div>

        {/* Grand Final */}
        <div className="space-y-3">
          <div className="text-xs font-display font-bold uppercase tracking-widest text-amber-300">
            Grand Final
          </div>
          <div className="rounded-xl bg-slate-900/95 border border-amber-500/35 p-4 space-y-2 text-xs md:mt-20">
            <div className={`px-2.5 py-2 rounded ${finals[0]?.isPlayer ? "bg-cyan-500/20 text-cyan-200 font-bold" : "bg-slate-950/70 text-slate-400"}`}>
              {finals[0]?.name ?? "Finalist A"}
            </div>
            <div className="text-center text-[10px] font-bold text-amber-400">VS</div>
            <div className="px-2.5 py-2 rounded bg-slate-950/70 text-slate-400">
              {finals[1]?.name ?? "Finalist B"}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
