import React, { useState } from "react";
import { CareerSaveData, StadiumId } from "@/types/game";
import { ENERGY_LAYERS, STADIUMS, computeBuildPhysics, getStadiumById } from "@/data/partsCatalog";
import { ArenaViewport, TelemetrySnapshot } from "@/engine/ArenaViewport";
import { Activity, Cpu, RotateCcw } from "lucide-react";

interface PracticeArenaViewProps {
  save: CareerSaveData;
}

export const PracticeArenaView: React.FC<PracticeArenaViewProps> = ({ save }) => {
  const [stadiumId, setStadiumId] = useState<StadiumId>("cyber_caldera");
  const [sparringActive, setSparringActive] = useState(true);
  const [infiniteSpin, setInfiniteSpin] = useState(true);
  const [dummyLayerId, setDummyLayerId] = useState("aegis_leviathan");
  const [matchKey, setMatchKey] = useState(1);
  const [telemetry, setTelemetry] = useState<TelemetrySnapshot | null>(null);

  const stadium = getStadiumById(stadiumId);
  const p1Physics = computeBuildPhysics(save.p1Build, save.upgrades);

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-slate-900/85 border border-emerald-500/30 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="flex items-center gap-2 font-display font-bold text-emerald-300 text-sm uppercase">
            <Cpu className="w-5 h-5" /> Practice Physics Sandbox
          </div>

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

          <select
            value={dummyLayerId}
            onChange={(e) => {
              setDummyLayerId(e.target.value);
              setMatchKey((k) => k + 1);
            }}
            className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
          >
            {ENERGY_LAYERS.map((l) => (
              <option key={l.id} value={l.id}>
                Sparring: {l.name}
              </option>
            ))}
          </select>

          <label className="flex items-center gap-1.5 bg-slate-950 px-3 py-1.5 rounded-lg border border-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={sparringActive}
              onChange={(e) => setSparringActive(e.target.checked)}
              className="accent-emerald-400"
            />
            <span>Active Sparring AI</span>
          </label>

          <label className="flex items-center gap-1.5 bg-slate-950 px-3 py-1.5 rounded-lg border border-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={infiniteSpin}
              onChange={(e) => setInfiniteSpin(e.target.checked)}
              className="accent-emerald-400"
            />
            <span>Infinite Endurance</span>
          </label>
        </div>

        <button
          onClick={() => setMatchKey((k) => k + 1)}
          className="px-3.5 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-200 font-display font-bold text-xs uppercase flex items-center gap-1.5 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" /> Reset Sandbox
        </button>
      </div>

      {/* Live Physics Telemetry Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5 text-xs">
        <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-2.5">
          <div className="text-[10px] text-slate-400 flex items-center gap-1">
            <Activity className="w-3 h-3 text-cyan-400" /> P1 LINEAR VEL
          </div>
          <div className="font-mono-tech font-bold text-cyan-300 text-sm">
            {telemetry?.p1Pos.speed ?? "0.00"} m/s
          </div>
        </div>
        <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-2.5">
          <div className="text-[10px] text-slate-400">COORDS (X, Z)</div>
          <div className="font-mono-tech font-bold text-white text-sm">
            {telemetry?.p1Pos.x ?? 0}, {telemetry?.p1Pos.z ?? 0}
          </div>
        </div>
        <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-2.5">
          <div className="text-[10px] text-slate-400">MASS / MOI</div>
          <div className="font-mono-tech font-bold text-purple-300 text-sm">
            {p1Physics.totalMassGrams}g / {p1Physics.inertiaFactor}x
          </div>
        </div>
        <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-2.5">
          <div className="text-[10px] text-slate-400">TIP FRICTION</div>
          <div className="font-mono-tech font-bold text-amber-300 text-sm">
            {p1Physics.tipFriction} μ
          </div>
        </div>
        <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-2.5">
          <div className="text-[10px] text-slate-400">CLASHES LOGGED</div>
          <div className="font-mono-tech font-bold text-white text-sm">
            {telemetry?.clashCount ?? 0}
          </div>
        </div>
        <div className="rounded-xl bg-slate-900/90 border border-slate-800 p-2.5">
          <div className="text-[10px] text-slate-400">PEAK IMPACT</div>
          <div className="font-mono-tech font-bold text-rose-300 text-sm">
            {telemetry?.maxImpactForce ?? 0} N
          </div>
        </div>
      </div>

      <ArenaViewport
        stadium={stadium}
        p1Build={save.p1Build}
        p1Upgrades={save.upgrades}
        p2Build={{
          ...save.p2Build,
          layerId: dummyLayerId,
          name: "Sparring Dummy",
        }}
        p2Upgrades={save.upgrades}
        p1Name={save.p1Build.name}
        p2Name="Sparring Target"
        p2Mode={sparringActive ? "practice_ai" : "practice_dummy"}
        aiDifficulty={0.65}
        unlimitedPractice={infiniteSpin}
        matchKey={matchKey}
        onTelemetry={setTelemetry}
        onRematch={() => setMatchKey((k) => k + 1)}
      />
    </div>
  );
};
