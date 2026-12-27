import React, { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  ENERGY_LAYERS,
  FORGE_DISCS,
  PERFORMANCE_TIPS,
  getBladeMoveSet,
  getDiscById,
  getLayerById,
  getTipById,
} from "@/data/partsCatalog";
import { CareerSaveData, SpinDirection } from "@/types/game";
import {
  BladeColors,
  BladeConfig,
  NORMALIZED_STAT_BUDGET,
  NormalizedBladeStats,
  createBladeConfig,
  normalizeBladeStats,
} from "@/schema/bladeConfig";
import { getCyberEnvironment, getWetFloorRoughnessTexture } from "@/engine/ArenaEnvironment";
import { Blade3DRig, createBlade3DRig } from "@/engine/BladeModel3D";
import { Hammer, RotateCw, Sparkles, Check, Swords, Palette, Sliders } from "lucide-react";

interface ForgeViewProps {
  save: CareerSaveData;
  activeConfig: BladeConfig;
  onSaveBladeConfig: (config: BladeConfig) => void;
  onEnterArena: () => void;
}

const PRESET_PALETTES: Array<{ label: string; colours: BladeColors }> = [
  { label: "Crimson Katana", colours: { primary: "#b91c1c", secondary: "#e2e8f0", emissive: "#ff5a1f" } },
  { label: "Cyber Leviathan", colours: { primary: "#334155", secondary: "#00c8ff", emissive: "#00d8ff" } },
  { label: "Sovereign Gold", colours: { primary: "#eab308", secondary: "#1d4ed8", emissive: "#facc15" } },
  { label: "Eclipse Violet", colours: { primary: "#cbd5e1", secondary: "#7c3aed", emissive: "#c084fc" } },
  { label: "Bronze Minotaur", colours: { primary: "#92400e", secondary: "#22d3ee", emissive: "#22d3ee" } },
  { label: "Sky-Lynx Teal", colours: { primary: "#475569", secondary: "#1bb3eb", emissive: "#38bdf8" } },
];

export const ForgeView: React.FC<ForgeViewProps> = ({
  save,
  activeConfig,
  onSaveBladeConfig,
  onEnterArena,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const activeRigRef = useRef<Blade3DRig | null>(null);

  const [name, setName] = useState<string>(activeConfig.name);
  const [ringId, setRingId] = useState<string>(activeConfig.ring);
  const [diskId, setDiskId] = useState<string>(activeConfig.disk);
  const [tipId, setTipId] = useState<string>(activeConfig.tip);
  const [spinDir, setSpinDir] = useState<SpinDirection>(activeConfig.beast.spinDirection);
  const [colours, setColours] = useState<BladeColors>(activeConfig.colours);
  const [rawStats, setRawStats] = useState<NormalizedBladeStats>(activeConfig.stats);
  const [spinPreview, setSpinPreview] = useState<boolean>(true);
  const [viewAngle, setViewAngle] = useState<"3q" | "side" | "top">("3q");
  const [savedToast, setSavedToast] = useState<boolean>(false);

  const spinRef = useRef(spinPreview);
  spinRef.current = spinPreview;

  const unlockedLayerSet = useMemo(() => new Set(save.unlockedLayerIds), [save.unlockedLayerIds]);
  const unlockedDiscSet = useMemo(() => new Set(save.unlockedDiscIds), [save.unlockedDiscIds]);
  const unlockedTipSet = useMemo(() => new Set(save.unlockedTipIds), [save.unlockedTipIds]);
  const selectedLayer = useMemo(() => getLayerById(ringId), [ringId]);
  const selectedDisc = useMemo(() => getDiscById(diskId), [diskId]);
  const selectedTip = useMemo(() => getTipById(tipId), [tipId]);
  const normalizedStats = useMemo(
    () => normalizeBladeStats(rawStats, NORMALIZED_STAT_BUDGET),
    [rawStats]
  );
  const moves = useMemo(() => getBladeMoveSet(ringId), [ringId]);

  const forgedConfig = useMemo<BladeConfig>(
    () =>
      createBladeConfig({
        id: `forge_${ringId}_${diskId}_${tipId}`,
        name: name || selectedLayer.name,
        source: "forge",
        ring: ringId,
        disk: diskId,
        tip: tipId,
        colours,
        stats: normalizedStats,
        beastConcept: selectedLayer.id,
        spinDirection: spinDir,
      }),
    [name, selectedLayer.name, selectedLayer.id, ringId, diskId, tipId, colours, normalizedStats, spinDir]
  );

  // One-time WebGLRenderer & Scene setup (reused cleanly across all edits; disposes on unmount)
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const w = el.clientWidth || 460;
    const h = el.clientHeight || 360;

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setSize(w, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.88;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    el.innerHTML = "";
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x050914);
    scene.environment = getCyberEnvironment(renderer);
    scene.environmentIntensity = 0.56;

    const camera = new THREE.PerspectiveCamera(34, w / h, 0.1, 30);
    camera.position.set(1.85, 1.38, 2.05);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.target.set(0, 0.36, 0);
    controls.minDistance = 1.65;
    controls.maxDistance = 4.5;

    const hemi = new THREE.HemisphereLight(0xcbd5e1, 0x090d16, 0.62);
    const key = new THREE.DirectionalLight(0xfff5e6, 1.45);
    key.position.set(2.8, 4.2, 2.6);
    key.castShadow = true;
    key.shadow.mapSize.set(512, 512);
    const rim = new THREE.DirectionalLight(0x38bdf8, 1.05);
    rim.position.set(-2.6, 1.8, -2.4);

    // Subtle dark satin forge pedestal
    const stageGeo = new THREE.CylinderGeometry(1.45, 1.62, 0.14, 48);
    const stageMat = new THREE.MeshStandardMaterial({
      color: 0x0c1324,
      metalness: 0.72,
      roughness: 0.38,
      roughnessMap: getWetFloorRoughnessTexture(),
      envMapIntensity: 0.65,
    });
    const stage = new THREE.Mesh(stageGeo, stageMat);
    stage.position.y = -0.09;
    stage.receiveShadow = true;

    const trimGeo = new THREE.TorusGeometry(1.46, 0.016, 8, 48);
    trimGeo.rotateX(Math.PI / 2);
    const trimMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.45 });
    const stageTrim = new THREE.Mesh(trimGeo, trimMat);
    stageTrim.position.y = -0.02;

    scene.add(hemi, key, rim, stage, stageTrim);

    rendererRef.current = renderer;
    sceneRef.current = scene;
    cameraRef.current = camera;
    controlsRef.current = controls;

    const onResize = () => {
      if (!el || !rendererRef.current || !cameraRef.current) return;
      const nw = el.clientWidth || 460;
      const nh = el.clientHeight || 360;
      cameraRef.current.aspect = nw / nh;
      cameraRef.current.updateProjectionMatrix();
      rendererRef.current.setSize(nw, nh);
    };
    window.addEventListener("resize", onResize);

    let rafId = 0;
    let prev = performance.now();
    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - prev) / 1000);
      prev = now;
      controls.update();
      const rig = activeRigRef.current;
      if (rig) {
        if (spinRef.current) {
          rig.spinner.rotation.y += dt * 1.15 * (spinDir === "cw" ? -1 : 1);
        }
        rig.syncEnergy(now * 0.001, dt, dt, spinRef.current ? 0.52 : 0.12, 0.25, 0, spinDir === "cw" ? 1 : -1, false, false, true);
      }
      renderer.render(scene, camera);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      window.removeEventListener("resize", onResize);
      cancelAnimationFrame(rafId);
      controls.dispose();
      if (activeRigRef.current) {
        scene.remove(activeRigRef.current.root);
        activeRigRef.current.dispose();
        activeRigRef.current = null;
      }
      stageGeo.dispose();
      stageMat.dispose();
      trimGeo.dispose();
      trimMat.dispose();
      renderer.forceContextLoss();
      renderer.dispose();
      rendererRef.current = null;
      sceneRef.current = null;
    };
    // Intentionally initialize renderer ONCE on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Swap and dispose ONLY the 3D blade rig whenever parts or colours change (reuses the single renderer)
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    if (activeRigRef.current) {
      scene.remove(activeRigRef.current.root);
      activeRigRef.current.dispose();
      activeRigRef.current = null;
    }

    const rig = createBlade3DRig(
      {
        name: name || selectedLayer.name,
        layerId: ringId,
        discId: diskId,
        tipId: tipId,
        spinDirection: spinDir,
      },
      undefined,
      colours
    );
    rig.outlineMeshes.forEach((m) => (m.visible = false));
    rig.windRibbons.forEach((m) => (m.visible = false));
    rig.smearRing.visible = false;
    rig.turbineBlades.forEach((m) => (m.visible = false));
    rig.electricArcs.forEach((m) => (m.visible = false));
    if (rig.sparkEmbers) rig.sparkEmbers.visible = false;
    scene.add(rig.root);
    activeRigRef.current = rig;
  }, [ringId, diskId, tipId, spinDir, colours, name, selectedLayer.name]);

  // Camera angle preset snaps cleanly while keeping OrbitControls usable
  useEffect(() => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera || !controls) return;
    if (viewAngle === "side") {
      camera.position.set(2.95, 0.45, 0.05);
      controls.target.set(0, 0.34, 0);
    } else if (viewAngle === "top") {
      camera.position.set(0.01, 3.25, 0.01);
      controls.target.set(0, 0.36, 0);
    } else {
      camera.position.set(1.85, 1.38, 2.05);
      controls.target.set(0, 0.36, 0);
    }
    controls.update();
  }, [viewAngle]);

  const handleSelectLayer = (id: string) => {
    const lyr = getLayerById(id);
    setRingId(id);
    setColours({
      primary: lyr.primaryColor,
      secondary: lyr.secondaryColor,
      emissive: lyr.emissiveColor,
    });
    setRawStats({
      attack: lyr.attackPower,
      defense: lyr.defensePower,
      stamina: lyr.staminaRating,
      burstResistance: lyr.burstResistance,
    });
    if (!name || ENERGY_LAYERS.some((l) => l.name === name)) {
      setName(lyr.name);
    }
  };

  const handleSave = () => {
    onSaveBladeConfig(forgedConfig);
    setSavedToast(true);
    window.setTimeout(() => setSavedToast(false), 1800);
  };

  const handleEnterArena = () => {
    onSaveBladeConfig(forgedConfig);
    onEnterArena();
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Left: Single-Renderer Live 3D Forge Chamber */}
      <div className="lg:col-span-5 hud-chamfer bg-slate-900/95 border border-cyan-500/30 p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Hammer className="w-5 h-5 text-cyan-400" />
            <div>
              <h2 className="font-display text-lg font-black italic uppercase tracking-wider text-white">
                The Forge
              </h2>
              <div className="text-[10px] font-mono-tech uppercase text-cyan-300">
                Single-Renderer 3D Craft · Drag to Orbit
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {(["3q", "side", "top"] as const).map((ang) => (
              <button
                key={ang}
                onClick={() => setViewAngle(ang)}
                className={`px-2 py-1 rounded text-[10px] font-display font-bold uppercase cursor-pointer ${
                  viewAngle === ang
                    ? "bg-cyan-400 text-slate-950"
                    : "bg-slate-800 text-slate-300 hover:text-white"
                }`}
              >
                {ang}
              </button>
            ))}
            <button
              onClick={() => setSpinPreview((s) => !s)}
              className={`px-2.5 py-1 rounded text-[10px] font-display font-bold uppercase flex items-center gap-1 cursor-pointer ${
                spinPreview ? "bg-emerald-400 text-slate-950" : "bg-slate-800 text-slate-300"
              }`}
            >
              <RotateCw className="w-3 h-3" /> {spinPreview ? "Spin" : "Still"}
            </button>
          </div>
        </div>

        <div
          ref={mountRef}
          className="w-full h-[330px] rounded-xl overflow-hidden border border-slate-800 bg-[#050914]"
        />

        {/* Bound Beast & Normalized Stat Summary */}
        <div className="rounded-xl bg-slate-950/90 border border-slate-800 p-3 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-display font-bold uppercase text-amber-300 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" /> {selectedLayer.elementLabel}
            </span>
            <span className="font-mono-tech text-[11px] text-cyan-300">
              BUDGET {normalizedStats.attack + normalizedStats.defense + normalizedStats.stamina + normalizedStats.burstResistance}/{NORMALIZED_STAT_BUDGET}
            </span>
          </div>
          <div className="grid grid-cols-4 gap-2 text-center text-[11px]">
            {[
              { label: "ATK", val: normalizedStats.attack, cls: "text-rose-300" },
              { label: "DEF", val: normalizedStats.defense, cls: "text-sky-300" },
              { label: "STA", val: normalizedStats.stamina, cls: "text-emerald-300" },
              { label: "BST", val: normalizedStats.burstResistance, cls: "text-amber-300" },
            ].map((s) => (
              <div key={s.label} className="rounded-lg bg-slate-900 border border-slate-800 py-1.5">
                <div className="text-[9px] text-slate-400 font-bold">{s.label}</div>
                <div className={`font-mono-tech font-bold ${s.cls}`}>{s.val}</div>
              </div>
            ))}
          </div>
          <div className="text-[10px] text-slate-400 pt-1">
            Moves:{" "}
            <span className="text-slate-200">{moves.map((m) => m.name).join(" · ")}</span>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={handleSave}
            className="flex-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-cyan-400/50 text-cyan-200 font-display font-bold text-xs uppercase flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Check className="w-4 h-4" /> {savedToast ? "Saved!" : "Save Blueprint"}
          </button>
          <button
            onClick={handleEnterArena}
            className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-cyan-400 to-sky-500 hover:from-cyan-300 hover:to-sky-400 text-slate-950 font-display font-black text-xs uppercase flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Swords className="w-4 h-4" /> Enter Arena with this blade
          </button>
        </div>
      </div>

      {/* Right: Parts, Colour Metallurgy & Budget-Balanced Stat Controls */}
      <div className="lg:col-span-7 hud-chamfer bg-slate-900/95 border border-cyan-500/25 p-5 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2">
            <label className="block text-[10px] font-display font-bold uppercase tracking-wider text-slate-400 mb-1">
              Forged Blade Name
            </label>
            <input
              type="text"
              maxLength={28}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Enter custom blade name..."
              className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 focus:border-cyan-400 outline-none text-sm font-display font-bold text-white"
            />
          </div>
          <div>
            <label className="block text-[10px] font-display font-bold uppercase tracking-wider text-slate-400 mb-1">
              Spin Rotation
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              {(["cw", "ccw"] as const).map((dir) => (
                <button
                  key={dir}
                  onClick={() => setSpinDir(dir)}
                  className={`py-2 rounded-lg text-xs font-display font-bold uppercase border cursor-pointer ${
                    spinDir === dir
                      ? "bg-cyan-500/20 border-cyan-400 text-cyan-200"
                      : "bg-slate-950 border-slate-800 text-slate-400"
                  }`}
                >
                  {dir.toUpperCase()}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Part Selectors: Ring, Disk, Tip */}
        <div className="space-y-3">
          <div>
            <div className="text-[10px] font-display font-bold uppercase tracking-wider text-cyan-300 mb-1.5">
              1. Energy Ring ({selectedLayer.bladeClass})
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {ENERGY_LAYERS.map((lyr) => {
                const locked = !unlockedLayerSet.has(lyr.id);
                return (
                  <button
                    key={lyr.id}
                    disabled={locked}
                    onClick={() => handleSelectLayer(lyr.id)}
                    className={`p-2 rounded-lg border text-left transition ${
                      ringId === lyr.id
                        ? "bg-cyan-500/20 border-cyan-400 text-white"
                        : locked
                        ? "bg-slate-950/60 border-slate-800/60 text-slate-500 cursor-not-allowed"
                        : "bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-600 cursor-pointer"
                    }`}
                  >
                    <div className="text-xs font-display font-bold truncate">{lyr.name}</div>
                    <div className="text-[10px] text-slate-400 truncate">
                      {locked ? `Unlock in Workshop (${lyr.unlockCost})` : lyr.bladeClass}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <div className="text-[10px] font-display font-bold uppercase tracking-wider text-cyan-300 mb-1.5">
                2. Attack / Forge Disk ({selectedDisc.code})
              </div>
              <div className="space-y-1.5">
                {FORGE_DISCS.map((d) => {
                  const locked = !unlockedDiscSet.has(d.id);
                  return (
                    <button
                      key={d.id}
                      disabled={locked}
                      onClick={() => setDiskId(d.id)}
                      className={`w-full px-2.5 py-1.5 rounded-lg border text-left flex items-center justify-between text-xs ${
                        diskId === d.id
                          ? "bg-cyan-500/20 border-cyan-400 text-white"
                          : locked
                          ? "bg-slate-950/60 border-slate-800/60 text-slate-500 cursor-not-allowed"
                          : "bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-600 cursor-pointer"
                      }`}
                    >
                      <span className="font-display font-bold">{d.name}</span>
                      <span className="font-mono-tech text-[10px] text-slate-400">
                        {locked ? `${d.unlockCost}c` : `${d.massGrams}g`}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="text-[10px] font-display font-bold uppercase tracking-wider text-cyan-300 mb-1.5">
                3. Performance Tip ({selectedTip.code})
              </div>
              <div className="space-y-1.5">
                {PERFORMANCE_TIPS.map((t) => {
                  const locked = !unlockedTipSet.has(t.id);
                  return (
                    <button
                      key={t.id}
                      disabled={locked}
                      onClick={() => setTipId(t.id)}
                      className={`w-full px-2.5 py-1.5 rounded-lg border text-left flex items-center justify-between text-xs ${
                        tipId === t.id
                          ? "bg-cyan-500/20 border-cyan-400 text-white"
                          : locked
                          ? "bg-slate-950/60 border-slate-800/60 text-slate-500 cursor-not-allowed"
                          : "bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-600 cursor-pointer"
                      }`}
                    >
                      <span className="font-display font-bold">{t.name}</span>
                      <span className="font-mono-tech text-[10px] text-slate-400">
                        {locked ? `${t.unlockCost}c` : t.code}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Metallurgy Colours & Budget-Normalised Stat Tuning */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-800">
          <div className="space-y-2">
            <div className="text-[10px] font-display font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
              <Palette className="w-3.5 h-3.5" /> Anodized Metallurgy
            </div>
            <div className="flex flex-wrap gap-1.5">
              {PRESET_PALETTES.map((p) => (
                <button
                  key={p.label}
                  onClick={() => setColours(p.colours)}
                  title={p.label}
                  className="w-6 h-6 rounded-full border border-white/30 cursor-pointer"
                  style={{
                    background: `linear-gradient(135deg, ${p.colours.primary} 45%, ${p.colours.emissive} 55%)`,
                  }}
                />
              ))}
            </div>
            <div className="grid grid-cols-3 gap-2 text-[10px]">
              {(
                [
                  { key: "primary", label: "Armor" },
                  { key: "secondary", label: "Core" },
                  { key: "emissive", label: "Energy" },
                ] as const
              ).map((c) => (
                <label key={c.key} className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 rounded px-2 py-1">
                  <input
                    type="color"
                    value={colours[c.key]}
                    onChange={(e) => setColours((prev) => ({ ...prev, [c.key]: e.target.value }))}
                    className="w-5 h-5 bg-transparent border-0 cursor-pointer"
                  />
                  <span className="text-slate-300 font-bold uppercase">{c.label}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-[10px] font-display font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
              <Sliders className="w-3.5 h-3.5" /> Balanced Stat Bias (Auto-Normalised {NORMALIZED_STAT_BUDGET})
            </div>
            {(
              [
                { key: "attack", label: "Attack" },
                { key: "defense", label: "Defense" },
                { key: "stamina", label: "Stamina" },
                { key: "burstResistance", label: "Burst Lock" },
              ] as const
            ).map((s) => (
              <div key={s.key} className="flex items-center gap-2 text-[10px]">
                <span className="w-16 text-slate-300 font-bold uppercase">{s.label}</span>
                <input
                  type="range"
                  min={30}
                  max={95}
                  value={rawStats[s.key]}
                  onChange={(e) =>
                    setRawStats((prev) => ({ ...prev, [s.key]: Number(e.target.value) }))
                  }
                  className="flex-1 accent-cyan-400"
                />
                <span className="w-6 text-right font-mono-tech text-cyan-300">
                  {normalizedStats[s.key]}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export default ForgeView;
