import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { getCyberEnvironment } from "@/engine/ArenaEnvironment";
import { createBlade3DRig } from "@/engine/BladeModel3D";
import { enhanceBeastGlbScene } from "@/engine/BeastSpiritVFX";

interface PairEntry {
  id: string;
  label: string;
  subtitle: string;
  refSheet: string;
  beastRef: string;
  beastGlb: string;
  discId: string;
  tipId: string;
  rimHex: number;
}

const SHOWCASE_PAIRS: PairEntry[] = [
  {
    id: "inferno_drake",
    label: "1. CRIMSON KATANA",
    subtitle: "Samurai White Tiger",
    refSheet: "/assets/models/ref-inferno-drake.jpg",
    beastRef: "/assets/models/inferno-drake-beast-ref.jpg",
    beastGlb: "/assets/models/inferno-drake-beast.glb",
    discId: "aero_blitz",
    tipId: "tip_xtreme_rubber",
    rimHex: 0xff5a1f,
  },
  {
    id: "aegis_leviathan",
    label: "2. CYBER LEVIATHAN",
    subtitle: "Gunmetal Feline-Demon",
    refSheet: "/assets/models/ref-aegis-leviathan.jpg",
    beastRef: "/assets/models/aegis-beast-front.jpg",
    beastGlb: "/assets/models/aegis-leviathan-beast.glb",
    discId: "titan_quad",
    tipId: "tip_wide_defense",
    rimHex: 0x00d8ff,
  },
  {
    id: "vortex_garuda",
    label: "3. TRI-CLAW CYAN",
    subtitle: "Cyber-Lynx Demon",
    refSheet: "/assets/models/ref-vortex-garuda.jpg",
    beastRef: "/assets/models/vortex-garuda-beast-ref.jpg",
    beastGlb: "/assets/models/vortex-garuda-beast.glb",
    discId: "outer_omega",
    tipId: "tip_bearing_sharp",
    rimHex: 0x38bdf8,
  },
  {
    id: "chronos_valkyrie",
    label: "4. ROYAL LION",
    subtitle: "Gold Crowned Sovereign",
    refSheet: "/assets/models/ref-chronos-prism.jpg",
    beastRef: "/assets/models/chronos-prism-beast-ref.jpg",
    beastGlb: "/assets/models/chronos-prism-beast.glb",
    discId: "core_00",
    tipId: "tip_semi_flat",
    rimHex: 0xfacc15,
  },
  {
    id: "raijin_fang",
    label: "5. BRONZE MINOTAUR",
    subtitle: "Crystal Stone Bull",
    refSheet: "/assets/models/ref-raijin-fang.jpg",
    beastRef: "/assets/models/raijin-fang-beast-ref.jpg",
    beastGlb: "/assets/models/raijin-fang-beast.glb",
    discId: "nexus_eccentric",
    tipId: "tip_gear_xtreme",
    rimHex: 0x22d3ee,
  },
  {
    id: "eclipse_scythe",
    label: "6. SILVER WOLF",
    subtitle: "Violet Howling Reaver",
    refSheet: "/assets/models/ref-eclipse-scythe.jpg",
    beastRef: "/assets/models/eclipse-scythe-beast-ref.jpg",
    beastGlb: "/assets/models/eclipse-scythe-beast.glb",
    discId: "outer_omega",
    tipId: "tip_metal_orbit",
    rimHex: 0xc084fc,
  },
  {
    id: "vulcan_torq",
    label: "7. VULCAN FORGE BEAST",
    subtitle: "Armoured Molten Titan",
    refSheet: "/assets/blades/chip-vulcan-torq.png",
    beastRef: "/assets/models/vulcan-torq-beast-ref.jpg",
    beastGlb: "/assets/models/vulcan-torq-beast.glb",
    discId: "titan_quad",
    tipId: "tip_xtreme_rubber",
    rimHex: 0xf97316,
  },
];

export const BeastCheckView: React.FC = () => {
  const bladeMountRef = useRef<HTMLDivElement | null>(null);
  const beastMountRef = useRef<HTMLDivElement | null>(null);

  const [selectedIdx, setSelectedIdx] = useState<number>(0);
  const [angle, setAngle] = useState<"front" | "side" | "orbit">("front");
  const [bladeAngle, setBladeAngle] = useState<"3q" | "top" | "side">("3q");
  const [showAura, setShowAura] = useState<boolean>(false);
  const [playing, setPlaying] = useState<boolean>(false);
  const [animTime, setAnimTime] = useState<number>(0);

  const pair = SHOWCASE_PAIRS[selectedIdx];
  const angleRef = useRef(angle);
  const bladeAngleRef = useRef(bladeAngle);
  const showAuraRef = useRef(showAura);
  const playingRef = useRef(playing);
  angleRef.current = angle;
  bladeAngleRef.current = bladeAngle;
  showAuraRef.current = showAura;
  playingRef.current = playing;

  // Render Live 3D Beyblade GLB
  useEffect(() => {
    const el = bladeMountRef.current;
    if (!el) return;
    const w = el.clientWidth || 360;
    const h = el.clientHeight || 300;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x070b14);
    const camera = new THREE.PerspectiveCamera(36, w / h, 0.1, 30);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setSize(w, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.88;
    el.innerHTML = "";
    el.appendChild(renderer.domElement);

    scene.environment = getCyberEnvironment(renderer);
    scene.environmentIntensity = 0.56;

    const hemi = new THREE.HemisphereLight(0xe2e8f0, 0x0f172a, 0.65);
    const key = new THREE.DirectionalLight(0xfff7ed, 1.24);
    key.position.set(2.4, 3.4, 2.4);
    const fill = new THREE.DirectionalLight(0xe2e8f0, 0.52);
    fill.position.set(-1.6, 1.2, 2.6);
    const rim = new THREE.DirectionalLight(pair.rimHex, 0.95);
    rim.position.set(-2.2, 1.4, -2.0);
    scene.add(hemi, key, fill, rim);

    const rig = createBlade3DRig({
      name: pair.label,
      layerId: pair.id,
      discId: pair.discId,
      tipId: pair.tipId,
      spinDirection: "cw",
    });
    rig.outlineMeshes.forEach((m) => (m.visible = false));
    rig.windRibbons.forEach((m) => (m.visible = false));
    rig.smearRing.visible = false;
    rig.turbineBlades.forEach((m) => (m.visible = false));
    rig.electricArcs.forEach((m) => (m.visible = false));
    if (rig.sparkEmbers) rig.sparkEmbers.visible = false;
    scene.add(rig.root);

    let rafId = 0;
    let prev = performance.now();
    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - prev) / 1000);
      prev = now;
      if (bladeAngleRef.current === "top") {
        camera.position.set(0, 3.35, 0.01);
        camera.lookAt(0, 0.34, 0);
      } else if (bladeAngleRef.current === "side") {
        camera.position.set(3.0, 0.48, 0.0);
        camera.lookAt(0, 0.34, 0);
      } else {
        const a = now * 0.0005;
        camera.position.set(Math.sin(a) * 2.65, 1.88, Math.cos(a) * 2.65);
        camera.lookAt(0, 0.34, 0);
      }
      rig.spinner.rotation.y += showAuraRef.current ? 0.14 : 0.01;
      rig.updateAwakenedAura(now * 0.001, dt, showAuraRef.current ? 1.0 : 0.0);
      renderer.render(scene, camera);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      rig.dispose();
      renderer.forceContextLoss();
      renderer.dispose();
    };
  }, [pair]);

  // Render Live 3D Rigged Beast GLB
  useEffect(() => {
    const el = beastMountRef.current;
    if (!el) return;
    const w = el.clientWidth || 360;
    const h = el.clientHeight || 300;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x070b14);
    const camera = new THREE.PerspectiveCamera(34, w / h, 0.1, 30);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setSize(w, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.95;
    el.innerHTML = "";
    el.appendChild(renderer.domElement);

    scene.environment = getCyberEnvironment(renderer);
    scene.environmentIntensity = 0.48;

    const hemi = new THREE.HemisphereLight(0xe2e8f0, 0x111827, 0.72);
    const key = new THREE.DirectionalLight(0xfffbeb, 1.42);
    key.position.set(1.9, 2.6, 3.4);
    const fill = new THREE.DirectionalLight(0xdbeafe, 0.65);
    fill.position.set(-1.4, -0.4, 3.2);
    const rim = new THREE.DirectionalLight(pair.rimHex, 1.25);
    rim.position.set(-2.4, 1.4, -2.6);
    scene.add(hemi, key, fill, rim);

    let mixer: THREE.AnimationMixer | null = null;
    let action: THREE.AnimationAction | null = null;
    let animClock = 0;

    const loader = new GLTFLoader();
    let cancelled = false;
    void loader.loadAsync(pair.beastGlb).then((gltf) => {
      if (cancelled) return;
      const enhanced = enhanceBeastGlbScene(gltf.scene, {
        emissiveHex: pair.rimHex,
        eyeHex: pair.rimHex,
      });
      enhanced.materials.forEach((mat) => {
        mat.transparent = false;
        mat.opacity = 1;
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

      if (angleRef.current === "front") {
        camera.position.set(0, 0.24, 3.95);
        camera.lookAt(0, 0.18, 0);
      } else if (angleRef.current === "side") {
        camera.position.set(3.95, 0.24, 0);
        camera.lookAt(0, 0.18, 0);
      } else {
        const a = now * 0.0008;
        camera.position.set(Math.sin(a) * 3.95, 0.42, Math.cos(a) * 3.95);
        camera.lookAt(0, 0.18, 0);
      }

      if (mixer && action) {
        if (playingRef.current) {
          animClock = (animClock + dt) % 2.5;
          mixer.setTime(animClock);
          setAnimTime(+animClock.toFixed(2));
        } else {
          mixer.setTime(0.45);
        }
      }
      renderer.render(scene, camera);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      renderer.forceContextLoss();
      renderer.dispose();
    };
  }, [pair]);

  return (
    <div className="min-h-screen bg-[#03060f] text-slate-100 p-5 flex flex-col gap-4">
      <div className="max-w-7xl w-full mx-auto flex flex-wrap items-center justify-between gap-3 border-b border-cyan-500/20 pb-3">
        <div>
          <div className="font-mono-tech text-xs tracking-widest text-cyan-300 uppercase">
            6-BLADE & 6-BEAST PBR GLB LIKENESS VERIFICATION
          </div>
          <h1 className="font-display text-2xl font-bold text-white mt-0.5">
            {pair.label} — {pair.subtitle}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(["3q", "top", "side"] as const).map((b) => (
            <button
              key={b}
              onClick={() => setBladeAngle(b)}
              className={`px-2.5 py-1.5 rounded text-xs font-display font-bold uppercase cursor-pointer ${
                bladeAngle === b ? "bg-emerald-400 text-slate-950" : "bg-slate-900 border border-slate-700 text-slate-300"
              }`}
            >
              BLADE: {b}
            </button>
          ))}
          {(["front", "side", "orbit"] as const).map((m) => (
            <button
              key={m}
              onClick={() => setAngle(m)}
              className={`px-2.5 py-1.5 rounded text-xs font-display font-bold uppercase cursor-pointer ${
                angle === m ? "bg-cyan-400 text-slate-950" : "bg-slate-900 border border-slate-700 text-slate-300"
              }`}
            >
              BEAST: {m}
            </button>
          ))}
          <button
            onClick={() => setShowAura((v) => !v)}
            className={`px-3 py-1.5 rounded text-xs font-display font-bold uppercase cursor-pointer ${
              showAura ? "bg-amber-400 text-slate-950" : "bg-slate-900 border border-amber-500/40 text-amber-300"
            }`}
          >
            {showAura ? "AWAKENED AURA: ON" : "AWAKENED AURA"}
          </button>
          <button
            onClick={() => setPlaying((p) => !p)}
            className={`px-3.5 py-1.5 rounded text-xs font-display font-bold uppercase cursor-pointer ${
              playing ? "bg-amber-400 text-slate-950" : "bg-violet-500 text-white"
            }`}
          >
            {playing ? `PLAYING 2.5s (${animTime}s)` : "PLAY 2.5s BEAST"}
          </button>
          <a
            href="/"
            className="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-xs font-display font-bold uppercase text-white"
          >
            BACK TO ARENA
          </a>
        </div>
      </div>

      <div className="max-w-7xl w-full mx-auto flex flex-wrap gap-2">
        {SHOWCASE_PAIRS.map((item, idx) => (
          <button
            key={item.id}
            onClick={() => setSelectedIdx(idx)}
            className={`px-3 py-1.5 rounded-md text-xs font-display font-bold uppercase cursor-pointer border ${
              idx === selectedIdx
                ? "bg-cyan-500/20 border-cyan-400 text-cyan-200"
                : "bg-slate-950 border-slate-800 text-slate-400 hover:text-white"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="max-w-7xl w-full mx-auto grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl bg-slate-950/90 border border-cyan-500/25 p-3 flex flex-col">
          <div className="font-mono-tech text-[11px] text-cyan-300 mb-2">1. UPLOADED BLADE REF</div>
          <img
            key={`ref-${pair.id}`}
            src={pair.refSheet}
            alt={`${pair.label} Reference`}
            className="w-full h-64 object-contain rounded-lg bg-[#070b14] border border-slate-800"
          />
        </div>

        <div className="rounded-xl bg-slate-950/90 border border-cyan-500/25 p-3 flex flex-col">
          <div className="font-mono-tech text-[11px] text-cyan-300 mb-2">2. LIVE 3D BEYBLADE GLB</div>
          <div ref={bladeMountRef} className="w-full h-64 rounded-lg overflow-hidden border border-slate-800" />
        </div>

        <div className="rounded-xl bg-slate-950/90 border border-amber-400/25 p-3 flex flex-col">
          <div className="font-mono-tech text-[11px] text-amber-300 mb-2">3. BEAST CONCEPT TURNAROUND</div>
          <img
            key={`beast-${pair.id}`}
            src={pair.beastRef}
            alt={`${pair.subtitle} Turnaround`}
            className="w-full h-64 object-contain rounded-lg bg-[#070b14] border border-slate-800"
          />
        </div>

        <div className="rounded-xl bg-slate-950/90 border border-violet-400/35 p-3 flex flex-col">
          <div className="font-mono-tech text-[11px] text-violet-300 mb-2">
            4. LIVE 3D BEAST ({playing ? `${animTime}s / 2.50s` : angle.toUpperCase()})
          </div>
          <div ref={beastMountRef} className="w-full h-64 rounded-lg overflow-hidden border border-slate-800" />
        </div>
      </div>
    </div>
  );
};
