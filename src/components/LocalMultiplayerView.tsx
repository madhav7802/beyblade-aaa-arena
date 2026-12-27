import React, { useState } from "react";
import { CareerSaveData, StadiumId } from "@/types/game";
import { ENERGY_LAYERS, STADIUMS, getStadiumById } from "@/data/partsCatalog";
import { ArenaViewport } from "@/engine/ArenaViewport";
import { Users } from "lucide-react";

interface LocalMultiplayerViewProps {
  save: CareerSaveData;
  onUpdateSave: (next: CareerSaveData) => void;
}

export const LocalMultiplayerView: React.FC<LocalMultiplayerViewProps> = ({
  save,
  onUpdateSave,
}) => {
  const [stadiumId, setStadiumId] = useState<StadiumId>("cyber_caldera");
  const [scores, setScores] = useState({ p1: 0, p2: 0 });
  const [matchKey, setMatchKey] = useState(1);

  const stadium = getStadiumById(stadiumId);

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-slate-900/85 border border-slate-800 p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Users className="w-5 h-5 text-cyan-400" />
          <div>
            <h3 className="font-display font-bold text-white text-base uppercase">
              Local 2-Player Versus
            </h3>
            <div className="text-[11px] text-slate-400">
              P1: <span className="text-cyan-300 font-semibold">Arrows · X+Arrow Dodge · Z Dash · C Guard · Space Jump · E</span> · P2:{" "}
              <span className="text-rose-300 font-semibold">WASD · Y+WASD Dodge · G Dash · F Guard · T Jump · U Counter · R</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div>
            <label className="text-[10px] text-slate-400 block">P2 Blade Layer</label>
            <select
              value={save.p2Build.layerId}
              onChange={(e) => {
                onUpdateSave({
                  ...save,
                  p2Build: { ...save.p2Build, layerId: e.target.value },
                });
                setMatchKey((k) => k + 1);
              }}
              className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
            >
              {ENERGY_LAYERS.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name} ({l.bladeClass})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="text-[10px] text-slate-400 block">Stadium</label>
            <select
              value={stadiumId}
              onChange={(e) => {
                setStadiumId(e.target.value as StadiumId);
                setMatchKey((k) => k + 1);
              }}
              className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
            >
              {STADIUMS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div className="px-4 py-1.5 rounded-xl bg-slate-950 border border-slate-700 font-display font-bold text-sm">
            <span className="text-cyan-300">P1: {scores.p1}</span>
            <span className="mx-2 text-slate-600">—</span>
            <span className="text-rose-300">P2: {scores.p2}</span>
          </div>
        </div>
      </div>

      <ArenaViewport
        stadium={stadium}
        p1Build={save.p1Build}
        p1Upgrades={save.upgrades}
        p2Build={save.p2Build}
        p2Upgrades={save.upgrades}
        p1Name={`P1: ${save.p1Build.name}`}
        p2Name={`P2: ${save.p2Build.name}`}
        p2Mode="local_p2"
        matchKey={matchKey}
        onMatchFinish={(res) => {
          if (res.winner === "p1") setScores((s) => ({ ...s, p1: s.p1 + 1 }));
          else if (res.winner === "p2") setScores((s) => ({ ...s, p2: s.p2 + 1 }));
        }}
        onRematch={() => setMatchKey((k) => k + 1)}
      />
    </div>
  );
};
