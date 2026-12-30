import React, { useState } from "react";
import {
  BladeBuild,
  CareerSaveData,
  UpgradeLevels,
} from "@/types/game";
import {
  ENERGY_LAYERS,
  FORGE_DISCS,
  PERFORMANCE_TIPS,
  computeBuildPhysics,
  getDiscById,
  getLayerById,
  getTipById,
  getUpgradeCost,
} from "@/data/partsCatalog";
import { BladePreview3D } from "@/components/BladePreview3D";
import { upgradeStat } from "@/store/gameState";
import { Coins, Lock, RotateCw, Shield, Sparkles, Swords, Wrench, Zap } from "lucide-react";
import { resolveAssetUrl } from "@/config/assets";

interface GarageViewProps {
  save: CareerSaveData;
  onUpdateSave: (next: CareerSaveData) => void;
  onBackToBattle?: () => void;
}

export const GarageView: React.FC<GarageViewProps> = ({ save, onUpdateSave }) => {
  const [editingSlot, setEditingSlot] = useState<"p1" | "p2">("p1");
  const [activeTab, setActiveTab] = useState<"layer" | "disc" | "tip" | "upgrades">("layer");

  const activeBuild: BladeBuild = editingSlot === "p1" ? save.p1Build : save.p2Build;
  const setActiveBuild = (updated: BladeBuild) => {
    onUpdateSave(
      editingSlot === "p1" ? { ...save, p1Build: updated } : { ...save, p2Build: updated }
    );
  };

  const stats = computeBuildPhysics(activeBuild, editingSlot === "p1" ? save.upgrades : undefined);
  const currentLayer = getLayerById(activeBuild.layerId);
  const currentDisc = getDiscById(activeBuild.discId);
  const currentTip = getTipById(activeBuild.tipId);

  const unlockAndEquip = (
    category: "layer" | "disc" | "tip",
    id: string,
    cost: number,
    isUnlocked: boolean
  ) => {
    if (!isUnlocked) {
      if (save.coins < cost) return;
      const next: CareerSaveData = {
        ...save,
        coins: save.coins - cost,
        unlockedLayerIds:
          category === "layer" ? [...save.unlockedLayerIds, id] : save.unlockedLayerIds,
        unlockedDiscIds:
          category === "disc" ? [...save.unlockedDiscIds, id] : save.unlockedDiscIds,
        unlockedTipIds:
          category === "tip" ? [...save.unlockedTipIds, id] : save.unlockedTipIds,
      };
      if (editingSlot === "p1") {
        next.p1Build = {
          ...next.p1Build,
          ...(category === "layer" ? { layerId: id } : {}),
          ...(category === "disc" ? { discId: id } : {}),
          ...(category === "tip" ? { tipId: id } : {}),
        };
      } else {
        next.p2Build = {
          ...next.p2Build,
          ...(category === "layer" ? { layerId: id } : {}),
          ...(category === "disc" ? { discId: id } : {}),
          ...(category === "tip" ? { tipId: id } : {}),
        };
      }
      onUpdateSave(next);
      return;
    }

    setActiveBuild({
      ...activeBuild,
      ...(category === "layer" ? { layerId: id } : {}),
      ...(category === "disc" ? { discId: id } : {}),
      ...(category === "tip" ? { tipId: id } : {}),
    });
  };

  const upgradeItems: Array<{
    key: keyof UpgradeLevels;
    label: string;
    effect: string;
    color: string;
  }> = [
    { key: "attackLevel", label: "Strike Edge Alloy", effect: "+5 Attack Force per tier", color: "text-rose-400" },
    { key: "defenseLevel", label: "Shock-Core Damper", effect: "+5 Defense Guard & +5% Knock Resist", color: "text-sky-400" },
    { key: "staminaLevel", label: "Ceramic Bearing Lube", effect: "+85 Max RPM & -4.5% Spin Decay", color: "text-emerald-400" },
    { key: "burstLockLevel", label: "Titanium Ratchet Lock", effect: "+6 Burst Integrity Resistance", color: "text-amber-400" },
    { key: "awakeningLevel", label: "Spirit Resonator", effect: "+11% Spirit Gauge Charge Rate", color: "text-purple-400" },
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Left Column: 3D Preview + Computed Live Physics Telemetry */}
      <div className="lg:col-span-5 space-y-4">
        <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-4">
          <div className="flex items-center justify-between mb-3">
            <div className="flex gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-800">
              <button
                onClick={() => setEditingSlot("p1")}
                className={`px-3 py-1 rounded-lg text-xs font-bold uppercase cursor-pointer ${
                  editingSlot === "p1" ? "bg-cyan-500 text-slate-950" : "text-slate-400 hover:text-white"
                }`}
              >
                Player 1 Blade
              </button>
              <button
                onClick={() => setEditingSlot("p2")}
                className={`px-3 py-1 rounded-lg text-xs font-bold uppercase cursor-pointer ${
                  editingSlot === "p2" ? "bg-rose-500 text-white" : "text-slate-400 hover:text-white"
                }`}
              >
                P2 / Sparring
              </button>
            </div>

            <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-400/30 text-amber-300 text-xs font-bold">
              <Coins className="w-3.5 h-3.5" /> {save.coins} CR
            </div>
          </div>

          <BladePreview3D build={activeBuild} heightClass="h-60" />

          <div className="mt-3 flex items-center justify-between gap-2">
            <input
              type="text"
              value={activeBuild.name}
              maxLength={24}
              onChange={(e) => setActiveBuild({ ...activeBuild, name: e.target.value })}
              className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 font-display font-bold text-white text-sm w-full focus:outline-none focus:border-cyan-400"
            />
            <button
              onClick={() =>
                setActiveBuild({
                  ...activeBuild,
                  spinDirection: activeBuild.spinDirection === "cw" ? "ccw" : "cw",
                })
              }
              className="shrink-0 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-xs font-bold text-cyan-300 flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCw className="w-3.5 h-3.5" />
              {activeBuild.spinDirection === "cw" ? "RIGHT (CW)" : "LEFT (CCW)"}
            </button>
          </div>

          {/* Assembled Combo Pills */}
          <div className="mt-3 grid grid-cols-3 gap-2 text-[11px]">
            <div className="rounded-lg bg-slate-950/90 border border-slate-800 p-2">
              <div className="text-slate-500 uppercase text-[9px]">Energy Layer</div>
              <div className="font-bold text-white truncate">{currentLayer.name}</div>
            </div>
            <div className="rounded-lg bg-slate-950/90 border border-slate-800 p-2">
              <div className="text-slate-500 uppercase text-[9px]">Forge Disc</div>
              <div className="font-bold text-slate-200 truncate">{currentDisc.name}</div>
            </div>
            <div className="rounded-lg bg-slate-950/90 border border-slate-800 p-2">
              <div className="text-slate-500 uppercase text-[9px]">Perf. Tip</div>
              <div className="font-bold text-cyan-300 truncate">{currentTip.name}</div>
            </div>
          </div>

          {/* Real Computed Physics Metrics */}
          <div className="mt-4 space-y-2.5 text-xs">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <span className="text-slate-400">Combat Class & Power Rank</span>
              <span className="font-display font-bold text-amber-300">
                {stats.bladeClass.toUpperCase()} · PWR {stats.powerRank}
              </span>
            </div>

            {[
              { label: "Attack Force", val: stats.attackForce, max: 140, bar: "bg-rose-500" },
              { label: "Defense Guard", val: stats.defenseGuard, max: 140, bar: "bg-sky-400" },
              { label: "Spin Stamina", val: stats.staminaScore, max: 140, bar: "bg-emerald-400" },
              { label: "Burst Lock Integrity", val: stats.burstLockStrength, max: 140, bar: "bg-amber-400" },
            ].map((row) => (
              <div key={row.label}>
                <div className="flex justify-between text-slate-300 mb-1">
                  <span>{row.label}</span>
                  <span className="font-mono-tech font-bold text-white">{row.val}</span>
                </div>
                <div className="h-2 rounded-full bg-slate-950 overflow-hidden">
                  <div
                    className={`h-full ${row.bar} transition-all duration-300`}
                    style={{ width: `${Math.min(100, (row.val / row.max) * 100)}%` }}
                  />
                </div>
              </div>
            ))}

            <div className="grid grid-cols-3 gap-2 pt-2 text-center">
              <div className="rounded-lg bg-slate-950/90 p-2 border border-slate-800/80">
                <div className="text-[10px] text-slate-400">TOTAL MASS</div>
                <div className="font-mono-tech font-bold text-white">{stats.totalMassGrams}g</div>
              </div>
              <div className="rounded-lg bg-slate-950/90 p-2 border border-slate-800/80">
                <div className="text-[10px] text-slate-400">MAX RPM</div>
                <div className="font-mono-tech font-bold text-cyan-300">{stats.maxRpm}</div>
              </div>
              <div className="rounded-lg bg-slate-950/90 p-2 border border-slate-800/80">
                <div className="text-[10px] text-slate-400">MOI RATIO</div>
                <div className="font-mono-tech font-bold text-purple-300">{stats.inertiaFactor}x</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Right Column: Component Selector & Upgrades */}
      <div className="lg:col-span-7 rounded-2xl bg-slate-900/80 border border-slate-800 p-4 flex flex-col">
        <div className="flex flex-wrap gap-2 mb-4 border-b border-slate-800 pb-3">
          {[
            { id: "layer", label: "Energy Layers", icon: Swords },
            { id: "disc", label: "Forge Discs", icon: Shield },
            { id: "tip", label: "Performance Tips", icon: Zap },
            { id: "upgrades", label: "Core Upgrades", icon: Wrench },
          ].map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as typeof activeTab)}
                className={`px-4 py-2 rounded-xl text-xs font-display font-bold uppercase tracking-wider flex items-center gap-1.5 transition cursor-pointer ${
                  activeTab === tab.id
                    ? "bg-cyan-500 text-slate-950 shadow-[0_0_20px_rgba(34,211,238,0.35)]"
                    : "bg-slate-950 text-slate-300 hover:bg-slate-800 border border-slate-800"
                }`}
              >
                <Icon className="w-3.5 h-3.5" /> {tab.label}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 overflow-y-auto max-h-[540px] pr-1">
          {activeTab === "layer" &&
            ENERGY_LAYERS.map((layer) => {
              const unlocked = save.unlockedLayerIds.includes(layer.id);
              const equipped = activeBuild.layerId === layer.id;
              return (
                <div
                  key={layer.id}
                  onClick={() => unlockAndEquip("layer", layer.id, layer.unlockCost, unlocked)}
                  className={`rounded-xl p-3.5 border transition cursor-pointer ${
                    equipped
                      ? "bg-cyan-500/15 border-cyan-400 shadow-[0_0_20px_rgba(34,211,238,0.18)]"
                      : "bg-slate-950/85 border-slate-800 hover:border-slate-600"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2 mb-1.5">
                    <div className="flex items-center gap-2.5">
                      {layer.emblemTexture ? (
                        <img
                          src={resolveAssetUrl(layer.emblemTexture)}
                          alt={layer.name}
                          className="w-10 h-10 rounded-lg object-cover border border-slate-700"
                        />
                      ) : (
                        <div
                          className="w-10 h-10 rounded-lg border border-white/20 flex items-center justify-center font-display font-bold text-xs"
                          style={{ background: layer.primaryColor }}
                        >
                          {layer.name.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div>
                        <div className="font-display font-bold text-sm text-white">{layer.name}</div>
                        <div className="text-[11px] text-slate-400">{layer.bladeClass} · {layer.massGrams}g</div>
                      </div>
                    </div>
                    {equipped ? (
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-cyan-400 text-slate-950">EQUIPPED</span>
                    ) : !unlocked ? (
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 text-amber-300 flex items-center gap-1">
                        <Lock className="w-3 h-3" /> {layer.unlockCost} CR
                      </span>
                    ) : null}
                  </div>
                  <p className="text-xs text-slate-400 mb-2">{layer.description}</p>
                  <div className="text-[11px] text-amber-300 font-semibold flex items-start gap-1 mb-1">
                    <Sparkles className="w-3 h-3 shrink-0 mt-0.5" />
                    <span>
                      {layer.specialName}: <span className="text-slate-300 font-normal">{layer.specialDesc}</span>
                    </span>
                  </div>
                  <div className="text-[11px] text-cyan-300 font-semibold flex items-start gap-1 mb-2">
                    <Zap className="w-3 h-3 shrink-0 mt-0.5" />
                    <span>
                      Awakening Ability ({layer.awakeningAbilityName}):{" "}
                      <span className="text-slate-300 font-normal">{layer.awakeningAbilityDesc}</span>
                    </span>
                  </div>
                  {layer.cutsceneImage && (
                    <div className="relative h-14 rounded-lg overflow-hidden border border-slate-800">
                      <img
                        src={resolveAssetUrl(layer.cutsceneImage)}
                        alt={`${layer.name} Spirit Cutscene`}
                        className="w-full h-full object-cover opacity-80"
                      />
                      <div className="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-slate-950/35 to-transparent flex items-center px-2.5">
                        <span className="text-[10px] font-display font-bold uppercase tracking-wider text-cyan-200">
                          SPIRIT CUT-IN · {layer.elementLabel}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

          {activeTab === "disc" &&
            FORGE_DISCS.map((disc) => {
              const unlocked = save.unlockedDiscIds.includes(disc.id);
              const equipped = activeBuild.discId === disc.id;
              return (
                <div
                  key={disc.id}
                  onClick={() => unlockAndEquip("disc", disc.id, disc.unlockCost, unlocked)}
                  className={`rounded-xl p-3.5 border transition cursor-pointer ${
                    equipped
                      ? "bg-cyan-500/15 border-cyan-400"
                      : "bg-slate-950/85 border-slate-800 hover:border-slate-600"
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <div className="font-display font-bold text-sm text-white">
                      {disc.name} <span className="text-xs text-slate-400">[{disc.code}]</span>
                    </div>
                    {equipped ? (
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-cyan-400 text-slate-950">EQUIPPED</span>
                    ) : !unlocked ? (
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 text-amber-300 flex items-center gap-1">
                        <Lock className="w-3 h-3" /> {disc.unlockCost} CR
                      </span>
                    ) : null}
                  </div>
                  <p className="text-xs text-slate-400 mb-2">{disc.description}</p>
                  <div className="flex flex-wrap gap-2 text-[11px] font-mono-tech">
                    <span className="px-2 py-0.5 rounded bg-slate-900 text-slate-200">{disc.massGrams}g</span>
                    <span className="px-2 py-0.5 rounded bg-slate-900 text-purple-300">MOI {disc.moiFactor}x</span>
                    <span className="px-2 py-0.5 rounded bg-slate-900 text-emerald-300">Burst +{disc.burstBonus}</span>
                  </div>
                </div>
              );
            })}

          {activeTab === "tip" &&
            PERFORMANCE_TIPS.map((tip) => {
              const unlocked = save.unlockedTipIds.includes(tip.id);
              const equipped = activeBuild.tipId === tip.id;
              return (
                <div
                  key={tip.id}
                  onClick={() => unlockAndEquip("tip", tip.id, tip.unlockCost, unlocked)}
                  className={`rounded-xl p-3.5 border transition cursor-pointer ${
                    equipped
                      ? "bg-cyan-500/15 border-cyan-400"
                      : "bg-slate-950/85 border-slate-800 hover:border-slate-600"
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <div className="font-display font-bold text-sm text-white">
                      {tip.name} <span className="text-xs text-slate-400">[{tip.code}]</span>
                    </div>
                    {equipped ? (
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-cyan-400 text-slate-950">EQUIPPED</span>
                    ) : !unlocked ? (
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 text-amber-300 flex items-center gap-1">
                        <Lock className="w-3 h-3" /> {tip.unlockCost} CR
                      </span>
                    ) : null}
                  </div>
                  <p className="text-xs text-slate-400 mb-2">{tip.description}</p>
                  <div className="flex flex-wrap gap-2 text-[11px] font-mono-tech">
                    <span className="px-2 py-0.5 rounded bg-slate-900 text-rose-300">Grip {tip.orbitalGrip}x</span>
                    <span className="px-2 py-0.5 rounded bg-slate-900 text-emerald-300">Decay {tip.staminaEfficiency}x</span>
                    <span className="px-2 py-0.5 rounded bg-slate-900 text-sky-300">Guard {tip.knockResistance}x</span>
                  </div>
                </div>
              );
            })}

          {activeTab === "upgrades" && (
            <div className="col-span-full space-y-3">
              <div className="text-xs text-slate-400 mb-2">
                Core Upgrades boost Player 1 physics tolerances globally across Quick Battle, Career, Tournament, and PvP.
              </div>
              {upgradeItems.map((u) => {
                const lvl = save.upgrades[u.key];
                const cost = getUpgradeCost(lvl);
                const maxed = lvl >= 5;
                return (
                  <div
                    key={u.key}
                    className="rounded-xl bg-slate-950/90 border border-slate-800 p-3.5 flex items-center justify-between gap-4"
                  >
                    <div>
                      <div className={`font-display font-bold text-sm ${u.color}`}>
                        {u.label} <span className="text-white ml-2">LV {lvl}/5</span>
                      </div>
                      <div className="text-xs text-slate-400">{u.effect}</div>
                      <div className="flex gap-1 mt-2">
                        {[0, 1, 2, 3, 4].map((idx) => (
                          <div
                            key={idx}
                            className={`h-1.5 w-7 rounded-full ${
                              idx < lvl ? "bg-cyan-400" : "bg-slate-800"
                            }`}
                          />
                        ))}
                      </div>
                    </div>

                    <button
                      disabled={maxed || save.coins < cost}
                      onClick={() => onUpdateSave(upgradeStat(save, u.key))}
                      className={`px-4 py-2 rounded-xl font-display font-bold text-xs uppercase transition ${
                        maxed
                          ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                          : save.coins >= cost
                          ? "bg-amber-400 hover:bg-amber-300 text-slate-950 cursor-pointer"
                          : "bg-slate-800 text-slate-500 cursor-not-allowed"
                      }`}
                    >
                      {maxed ? "MAXED" : `UPGRADE (${cost} CR)`}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
