import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { CareerSaveData } from "@/types/game";
import {
  BladeConfig,
  NORMALIZED_STAT_BUDGET,
  createBladeConfig,
  normalizeBladeStats,
  resolveClosestBeast,
} from "@/schema/bladeConfig";
import { getBladeMoveSet, getDiscById, getLayerById, getTipById } from "@/data/partsCatalog";
import { getCyberEnvironment } from "@/engine/ArenaEnvironment";
import { enhanceBeastGlbScene } from "@/engine/BeastSpiritVFX";
import { resolveAssetUrl } from "@/config/assets";
import { Sparkles, Swords, RotateCcw, Loader2, ShieldAlert } from "lucide-react";

interface SpiritOracleViewProps {
  save: CareerSaveData;
  activeConfig: BladeConfig;
  onSaveBladeConfig: (config: BladeConfig) => void;
  onEnterArena: () => void;
}

type InstinctChoice = "attack" | "defense" | "stamina" | "balance";
type ElementChoice = "fire" | "abyssal" | "wind" | "gold" | "thunder" | "shadow";
type DriverChoice = "grip" | "guard" | "bearing" | "hybrid";

const ELEMENT_MAP: Record<
  ElementChoice,
  { label: string; keywords: string; defaultLayer: string; disk: string; tip: string }
> = {
  fire: {
    label: "Crimson Katana · Blaze",
    keywords: "tiger katana fire crimson",
    defaultLayer: "inferno_drake",
    disk: "aero_blitz",
    tip: "tip_xtreme_rubber",
  },
  abyssal: {
    label: "Abyssal Volt · Leviathan",
    keywords: "leviathan water duskward abyssal shield",
    defaultLayer: "aegis_leviathan",
    disk: "titan_quad",
    tip: "tip_wide_defense",
  },
  wind: {
    label: "Sky-Lynx · Tempest",
    keywords: "lynx wind cyclone garuda sky",
    defaultLayer: "vortex_garuda",
    disk: "outer_omega",
    tip: "tip_bearing_sharp",
  },
  gold: {
    label: "Crowned Lion · Solar",
    keywords: "lion gold royal crown chronos",
    defaultLayer: "chronos_valkyrie",
    disk: "core_00",
    tip: "tip_semi_flat",
  },
  thunder: {
    label: "Bronze Minotaur · Volt",
    keywords: "minotaur bronze thunder lightning bull",
    defaultLayer: "raijin_fang",
    disk: "titan_quad",
    tip: "tip_gear_xtreme",
  },
  shadow: {
    label: "Silver Wolf · Eclipse",
    keywords: "wolf silver shadow violet eclipse",
    defaultLayer: "eclipse_scythe",
    disk: "nexus_eccentric",
    tip: "tip_metal_orbit",
  },
};

const QUICK_PROMPTS = [
  "Duskward Leviathan",
  "Samurai White Tiger",
  "Ancient Bronze Minotaur",
  "Silver Howling Wolf",
  "Royal Crowned Lion",
];

function synthesizeOracleConfig(params: {
  prompt: string;
  instinct: InstinctChoice;
  element: ElementChoice;
  driver: DriverChoice;
  overrideName?: string;
  overrideRingId?: string;
}): BladeConfig {
  const elSpec = ELEMENT_MAP[params.element];
  const combinedConcept = `${params.prompt} ${elSpec.keywords}`.trim();
  const resolved = resolveClosestBeast(combinedConcept, params.overrideRingId || elSpec.defaultLayer);
  const layer = getLayerById(params.overrideRingId || resolved.layerId);

  const diskMap: Record<InstinctChoice, string> = {
    attack: "aero_blitz",
    defense: "titan_quad",
    stamina: "outer_omega",
    balance: "core_00",
  };
  const tipMap: Record<DriverChoice, string> = {
    grip: "tip_xtreme_rubber",
    guard: "tip_wide_defense",
    bearing: "tip_bearing_sharp",
    hybrid: "tip_semi_flat",
  };

  const biasStats = normalizeBladeStats(
    {
      attack:
        layer.attackPower + (params.instinct === "attack" ? 18 : params.instinct === "defense" ? -10 : 0),
      defense:
        layer.defensePower + (params.instinct === "defense" ? 18 : params.instinct === "stamina" ? -6 : 0),
      stamina:
        layer.staminaRating + (params.instinct === "stamina" ? 18 : params.instinct === "attack" ? -8 : 0),
      burstResistance:
        layer.burstResistance + (params.driver === "guard" ? 12 : params.instinct === "balance" ? 8 : 0),
    },
    NORMALIZED_STAT_BUDGET
  );

  const trimmedName = params.prompt.trim();
  const finalName =
    trimmedName.length >= 2
      ? trimmedName.slice(0, 28)
      : params.overrideName && params.overrideName.trim().length >= 2
      ? params.overrideName.trim().slice(0, 28)
      : `${layer.name} Spirit`;
  return createBladeConfig({
    id: `oracle_${layer.id}_${Date.now()}`,
    name: finalName,
    source: "oracle",
    ring: layer.id,
    disk: diskMap[params.instinct] || elSpec.disk,
    tip: tipMap[params.driver] || elSpec.tip,
    colours: params.overrideRingId
      ? {
          primary: layer.primaryColor,
          secondary: layer.secondaryColor,
          emissive: layer.emissiveColor,
        }
      : resolved.colours,
    stats: biasStats,
    beastConcept: combinedConcept,
    spinDirection: layer.id === "eclipse_scythe" ? "ccw" : "cw",
  });
}

export const SpiritOracleView: React.FC<SpiritOracleViewProps> = ({
  activeConfig,
  onSaveBladeConfig,
  onEnterArena,
}) => {
  const [prompt, setPrompt] = useState<string>("");
  const [instinct, setInstinct] = useState<InstinctChoice>("attack");
  const [element, setElement] = useState<ElementChoice>("abyssal");
  const [driver, setDriver] = useState<DriverChoice>("hybrid");
  const [loading, setLoading] = useState<boolean>(false);
  const [oracleResult, setOracleResult] = useState<{
    config: BladeConfig;
    via: "omniroute" | "server" | "fallback";
    lore?: string;
  } | null>(null);

  const beastMountRef = useRef<HTMLDivElement | null>(null);

  // Render the matched 3D Spirit Beast GLB cleanly once result is revealed (disposes cleanly on close)
  useEffect(() => {
    if (!oracleResult) return;
    const el = beastMountRef.current;
    if (!el) return;

    const w = el.clientWidth || 380;
    const h = el.clientHeight || 310;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x050914);
    const camera = new THREE.PerspectiveCamera(34, w / h, 0.1, 30);
    camera.position.set(0, 0.34, 3.85);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setSize(w, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.92;
    el.innerHTML = "";
    el.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.target.set(0, 0.18, 0);
    controls.minDistance = 2.4;
    controls.maxDistance = 5.8;

    scene.environment = getCyberEnvironment(renderer);
    scene.environmentIntensity = 0.48;

    const rimHex = new THREE.Color(oracleResult.config.colours.emissive).getHex();
    const hemi = new THREE.HemisphereLight(0xe2e8f0, 0x0f172a, 0.72);
    const key = new THREE.DirectionalLight(0xfffbeb, 1.38);
    key.position.set(2.0, 2.6, 3.4);
    const fill = new THREE.DirectionalLight(0xdbeafe, 0.62);
    fill.position.set(-1.4, -0.4, 3.2);
    const rim = new THREE.DirectionalLight(rimHex, 1.25);
    rim.position.set(-2.4, 1.4, -2.6);
    scene.add(hemi, key, fill, rim);

    let mixer: THREE.AnimationMixer | null = null;
    let action: THREE.AnimationAction | null = null;
    let animClock = 0;
    let cancelled = false;

    const loader = new GLTFLoader();
    void loader.loadAsync(resolveAssetUrl(oracleResult.config.beast.glbUrl)).then((gltf) => {
      if (cancelled) return;
      const enhanced = enhanceBeastGlbScene(gltf.scene, {
        emissiveHex: rimHex,
        eyeHex: rimHex,
      });
      enhanced.materials.forEach((m) => {
        m.transparent = false;
        m.opacity = 1;
      });
      scene.add(gltf.scene);
      if (gltf.animations.length > 0) {
        mixer = new THREE.AnimationMixer(gltf.scene);
        action = mixer.clipAction(gltf.animations[0]);
        action.play();
        mixer.setTime(0.45);
      }
    });

    let rafId = 0;
    let prev = performance.now();
    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - prev) / 1000);
      prev = now;
      controls.update();
      if (mixer && action) {
        animClock = (animClock + dt) % 2.5;
        mixer.setTime(animClock);
      }
      renderer.render(scene, camera);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      controls.dispose();
      renderer.forceContextLoss();
      renderer.dispose();
    };
  }, [oracleResult]);

  const handleConsultOracle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setLoading(true);

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 2400);

    try {
      const resp = await fetch("/api/oracle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt, instinct, element, driver }),
        signal: controller.signal,
      });
      window.clearTimeout(timeoutId);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = (await resp.json()) as {
        concept?: string;
        ok?: boolean;
        source?: string;
        suggestedName?: string;
        suggestedRingId?: string;
        lore?: string;
      };
      if (!data.ok) throw new Error("Server fallback");

      const cfg = synthesizeOracleConfig({
        prompt,
        instinct,
        element,
        driver,
        overrideName: data.suggestedName,
        overrideRingId: data.suggestedRingId,
      });
      onSaveBladeConfig(cfg);
      setOracleResult({
        config: cfg,
        via: data.source === "omniroute" ? "omniroute" : "server",
        lore: data.lore,
      });
    } catch {
      window.clearTimeout(timeoutId);
      // Deterministic client fallback on server timeout or offline build
      const fallbackCfg = synthesizeOracleConfig({ prompt, instinct, element, driver });
      onSaveBladeConfig(fallbackCfg);
      setOracleResult({ config: fallbackCfg, via: "fallback" });
    } finally {
      setLoading(false);
    }
  };

  // Result replaces the answered form cleanly so no long questionnaire stays above the beast
  if (oracleResult) {
    const { config, via, lore } = oracleResult;
    const layer = getLayerById(config.ring);
    const disc = getDiscById(config.disk);
    const tip = getTipById(config.tip);
    const moves = getBladeMoveSet(config.ring);

    return (
      <div className="hud-chamfer bg-slate-900/95 border border-purple-500/35 p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-5 h-5 text-purple-400" />
            <div>
              <div className="text-[10px] font-mono-tech uppercase tracking-widest text-purple-300">
                SPIRIT ORACLE RESONANCE ·{" "}
                {via === "omniroute"
                  ? "OMNIROUTE AI RESONANCE"
                  : via === "server"
                  ? "SERVER VALIDATED"
                  : "LOCAL FALLBACK ACTIVE"}
              </div>
              <h2 className="font-display text-2xl font-black italic uppercase tracking-wider text-white">
                {config.name} — {config.beast.displayName}
              </h2>
              {lore && <p className="text-xs text-purple-200/85 mt-0.5">{lore}</p>}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              onClick={() => setOracleResult(null)}
              className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-display font-bold uppercase text-slate-200 flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Consult Again
            </button>
            <button
              onClick={() => {
                onSaveBladeConfig(config);
                onEnterArena();
              }}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-purple-400 via-fuchsia-400 to-cyan-400 hover:brightness-110 text-slate-950 font-display font-black text-xs uppercase flex items-center gap-2 cursor-pointer shadow-[0_0_24px_rgba(192,132,252,0.45)]"
            >
              <Swords className="w-4 h-4" /> Enter Arena with this blade
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* 3D Spirit Beast Stage */}
          <div className="lg:col-span-5 rounded-xl bg-slate-950 border border-purple-500/30 p-3 flex flex-col gap-2">
            <div className="flex items-center justify-between text-[10px] font-mono-tech text-purple-300 uppercase">
              <span>AWAKENED SPIRIT MODEL ({config.beast.modelId})</span>
              <span>DRAG TO INSPECT</span>
            </div>
            <div
              ref={beastMountRef}
              className="w-full h-[310px] rounded-lg overflow-hidden border border-slate-800"
            />
          </div>

          {/* Blade Parts, Normalized 260 Budget Stats & Moveset */}
          <div className="lg:col-span-7 space-y-4">
            <div className="grid grid-cols-3 gap-3 text-xs">
              <div className="rounded-xl bg-slate-950 border border-slate-800 p-3">
                <div className="text-[10px] text-slate-400 uppercase font-bold">Energy Ring</div>
                <div className="font-display font-bold text-white mt-0.5">{layer.name}</div>
                <div className="text-[10px] text-cyan-300">{layer.bladeClass}</div>
              </div>
              <div className="rounded-xl bg-slate-950 border border-slate-800 p-3">
                <div className="text-[10px] text-slate-400 uppercase font-bold">Attack Disk</div>
                <div className="font-display font-bold text-white mt-0.5">{disc.name}</div>
                <div className="text-[10px] text-cyan-300">{disc.code} · {disc.massGrams}g</div>
              </div>
              <div className="rounded-xl bg-slate-950 border border-slate-800 p-3">
                <div className="text-[10px] text-slate-400 uppercase font-bold">Performance Tip</div>
                <div className="font-display font-bold text-white mt-0.5">{tip.name}</div>
                <div className="text-[10px] text-cyan-300">{tip.code}</div>
              </div>
            </div>

            <div className="rounded-xl bg-slate-950 border border-slate-800 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-display font-bold uppercase text-purple-300">
                  Special Ultimate: {config.beast.specialName}
                </span>
                <span className="font-mono-tech text-[11px] text-emerald-300">
                  NORMALISED BUDGET:{" "}
                  {config.stats.attack +
                    config.stats.defense +
                    config.stats.stamina +
                    config.stats.burstResistance}
                  /{NORMALIZED_STAT_BUDGET}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-2 text-center">
                {[
                  { label: "ATK", val: config.stats.attack, cls: "text-rose-300" },
                  { label: "DEF", val: config.stats.defense, cls: "text-sky-300" },
                  { label: "STA", val: config.stats.stamina, cls: "text-emerald-300" },
                  { label: "BST", val: config.stats.burstResistance, cls: "text-amber-300" },
                ].map((s) => (
                  <div key={s.label} className="rounded-lg bg-slate-900 border border-slate-800 py-1.5">
                    <div className="text-[9px] text-slate-400 font-bold">{s.label}</div>
                    <div className={`font-mono-tech font-bold text-sm ${s.cls}`}>{s.val}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl bg-slate-950 border border-slate-800 p-3.5">
              <div className="text-[10px] font-display font-bold uppercase tracking-wider text-cyan-300 mb-2">
                Bound Beast Move Set ({layer.elementLabel})
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {moves.map((mv) => (
                  <div key={mv.kind} className="rounded-lg bg-slate-900/90 border border-slate-800 px-2.5 py-2">
                    <div className="text-xs font-display font-bold text-white">{mv.name}</div>
                    <div className="text-[10px] text-slate-400 mt-0.5">{mv.shortEffect}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleConsultOracle}
      className="hud-chamfer bg-slate-900/95 border border-purple-500/35 p-6 space-y-5 max-w-4xl mx-auto"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div className="flex items-center gap-2.5">
          <Sparkles className="w-5 h-5 text-purple-400" />
          <div>
            <h2 className="font-display text-xl font-black italic uppercase tracking-wider text-white">
              Spirit Oracle
            </h2>
            <p className="text-xs text-slate-400">
              Channel your blader instinct to awaken the closest matching 3D Spirit Beast & balanced build (Active: {activeConfig.name}).
            </p>
          </div>
        </div>
        <div className="text-[10px] font-mono-tech text-purple-300 flex items-center gap-1.5">
          <ShieldAlert className="w-3.5 h-3.5" /> Server-Routed + Offline Fallback · Budget {NORMALIZED_STAT_BUDGET}
        </div>
      </div>

      <div className="space-y-2">
        <label className="block text-[11px] font-display font-bold uppercase tracking-wider text-purple-300">
          Spirit Beast Vision / Alias Name
        </label>
        <input
          type="text"
          maxLength={40}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="e.g. Duskward Leviathan, Crimson Katana Tiger, Bronze Minotaur..."
          className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 focus:border-purple-400 outline-none text-sm text-white"
        />
        <div className="flex flex-wrap gap-1.5 pt-1">
          {QUICK_PROMPTS.map((q) => (
            <button
              type="button"
              key={q}
              onClick={() => setPrompt(q)}
              className="px-2.5 py-1 rounded-full bg-slate-950 hover:bg-purple-500/20 border border-slate-800 hover:border-purple-400/50 text-[10px] text-slate-300 cursor-pointer"
            >
              {q}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="space-y-1.5">
          <div className="text-[10px] font-display font-bold uppercase tracking-wider text-cyan-300">
            1. Combat Instinct
          </div>
          {(
            [
              { id: "attack", label: "Aggressive Smash" },
              { id: "defense", label: "Immovable Counter" },
              { id: "stamina", label: "Endless Cyclone" },
              { id: "balance", label: "Adaptive Equilibrium" },
            ] as const
          ).map((item) => (
            <button
              type="button"
              key={item.id}
              onClick={() => setInstinct(item.id)}
              className={`w-full px-3 py-2 rounded-lg border text-left text-xs font-display font-bold cursor-pointer ${
                instinct === item.id
                  ? "bg-purple-500/25 border-purple-400 text-white"
                  : "bg-slate-950 border-slate-800 text-slate-300"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="space-y-1.5">
          <div className="text-[10px] font-display font-bold uppercase tracking-wider text-cyan-300">
            2. Elemental Affinity
          </div>
          <div className="grid grid-cols-1 gap-1.5">
            {(Object.keys(ELEMENT_MAP) as ElementChoice[]).map((key) => (
              <button
                type="button"
                key={key}
                onClick={() => setElement(key)}
                className={`w-full px-3 py-1.5 rounded-lg border text-left text-[11px] font-display font-bold cursor-pointer ${
                  element === key
                    ? "bg-purple-500/25 border-purple-400 text-white"
                    : "bg-slate-950 border-slate-800 text-slate-300"
                }`}
              >
                {ELEMENT_MAP[key].label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="text-[10px] font-display font-bold uppercase tracking-wider text-cyan-300">
            3. Driver Stance
          </div>
          {(
            [
              { id: "grip", label: "Fast Rail Rubber Grip" },
              { id: "guard", label: "Wide Defense Anchor" },
              { id: "bearing", label: "Ceramic Bearing Needle" },
              { id: "hybrid", label: "Balance Semi-Flat" },
            ] as const
          ).map((item) => (
            <button
              type="button"
              key={item.id}
              onClick={() => setDriver(item.id)}
              className={`w-full px-3 py-2 rounded-lg border text-left text-xs font-display font-bold cursor-pointer ${
                driver === item.id
                  ? "bg-purple-500/25 border-purple-400 text-white"
                  : "bg-slate-950 border-slate-800 text-slate-300"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex justify-end pt-2">
        <button
          type="submit"
          disabled={loading}
          className="px-6 py-3 rounded-xl bg-gradient-to-r from-purple-400 to-cyan-400 hover:brightness-110 text-slate-950 font-display font-black text-xs uppercase tracking-wider flex items-center gap-2 cursor-pointer"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
          {loading ? "Channeling Spirit..." : "Awaken Spirit Oracle"}
        </button>
      </div>
    </form>
  );
};

export default SpiritOracleView;
