import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { AfterimagePass } from "three/examples/jsm/postprocessing/AfterimagePass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { getCyberEnvironment } from "@/engine/ArenaEnvironment";
import {
  BladeBuild,
  LaunchParams,
  MatchResultSummary,
  StadiumConfig,
  UpgradeLevels,
} from "@/types/game";
import { getLayerById } from "@/data/partsCatalog";
import {
  ArenaSimulation,
  ControlInput,
  computeAiInput,
  createInitialSimulation,
  getDishHeight,
  stepSimulation,
} from "@/engine/BattlePhysics";
import { Blade3DRig, createBlade3DRig } from "@/engine/BladeModel3D";
import { buildStadiumMesh } from "@/engine/StadiumBuilder3D";
import { soundEngine } from "@/audio/SoundEngine";
import { Camera, Flame, RotateCcw, Shield, Sparkles, Trophy, Zap } from "lucide-react";

export type CameraMode = "action" | "worm" | "top" | "orbit";

export interface TelemetrySnapshot {
  elapsed: number;
  p1Rpm: number;
  p2Rpm: number;
  p1BurstPct: number;
  p2BurstPct: number;
  p1Energy: number;
  p2Energy: number;
  p1Pos: { x: number; y: number; z: number; speed: number };
  p2Pos: { x: number; y: number; z: number; speed: number };
  clashCount: number;
  maxImpactForce: number;
}

interface ArenaViewportProps {
  stadium: StadiumConfig;
  p1Build: BladeBuild;
  p1Upgrades: UpgradeLevels;
  p2Build: BladeBuild;
  p2Upgrades: UpgradeLevels;
  p1Name: string;
  p2Name: string;
  p2Mode: "ai" | "local_p2" | "online_remote" | "practice_ai" | "practice_dummy";
  aiDifficulty?: number;
  unlimitedPractice?: boolean;
  onMatchFinish?: (result: MatchResultSummary) => void;
  onTelemetry?: (t: TelemetrySnapshot) => void;
  onLocalInput?: (input: ControlInput, launch?: LaunchParams) => void;
  remoteInputRef?: React.MutableRefObject<ControlInput>;
  remoteLaunchTrigger?: LaunchParams | null;
  onRematch?: () => void;
  onExitArena?: () => void;
  matchKey?: number;
}

interface PoolSlot {
  mesh: THREE.Mesh;
  active: boolean;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  growRate: number;
  baseOpacity: number;
}

export const ArenaViewport: React.FC<ArenaViewportProps> = ({
  stadium,
  p1Build,
  p1Upgrades,
  p2Build,
  p2Upgrades,
  p1Name,
  p2Name,
  p2Mode,
  aiDifficulty = 0.72,
  unlimitedPractice = false,
  onMatchFinish,
  onTelemetry,
  onLocalInput,
  remoteInputRef,
  remoteLaunchTrigger,
  onRematch,
  onExitArena,
  matchKey = 0,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const p1TagRef = useRef<HTMLDivElement | null>(null);
  const p2TagRef = useRef<HTMLDivElement | null>(null);
  const flashOverlayRef = useRef<HTMLDivElement | null>(null);
  const speedLinesOverlayRef = useRef<HTMLDivElement | null>(null);
  const slowMoOverlayRef = useRef<HTMLDivElement | null>(null);

  // Direct HUD DOM refs (zero React re-renders during 60fps battle)
  const p1RpmTextRef = useRef<HTMLSpanElement | null>(null);
  const p1RpmBarRef = useRef<HTMLDivElement | null>(null);
  const p1BurstTextRef = useRef<HTMLSpanElement | null>(null);
  const p1BurstBarRef = useRef<HTMLDivElement | null>(null);
  const p1EnergyTextRef = useRef<HTMLSpanElement | null>(null);
  const p1EnergyBarRef = useRef<HTMLDivElement | null>(null);
  const p2RpmTextRef = useRef<HTMLSpanElement | null>(null);
  const p2RpmBarRef = useRef<HTMLDivElement | null>(null);
  const p2BurstTextRef = useRef<HTMLSpanElement | null>(null);
  const p2BurstBarRef = useRef<HTMLDivElement | null>(null);
  const p2EnergyTextRef = useRef<HTMLSpanElement | null>(null);
  const p2EnergyBarRef = useRef<HTMLDivElement | null>(null);
  const clockMetaRef = useRef<HTMLDivElement | null>(null);
  const clockTimeRef = useRef<HTMLDivElement | null>(null);
  const p1SpecialBtnRef = useRef<HTMLButtonElement | null>(null);
  const p2SpecialBtnRef = useRef<HTMLButtonElement | null>(null);
  const containerSizeRef = useRef({ w: 960, h: 540 });

  const simRef = useRef<ArenaSimulation | null>(null);
  const resetSceneMatchRef = useRef<(() => void) | null>(null);
  const phaseRef = useRef<"prelaunch" | "countdown" | "battling" | "finished">("prelaunch");
  const cameraModeRef = useRef<CameraMode>("action");
  const orbitYawRef = useRef<number>(0);
  const orbitPitchRef = useRef<number>(0.62);

  // Refs synced to latest props so Rematch/AI changes NEVER rebuild the WebGL scene
  const aiDifficultyRef = useRef(aiDifficulty);
  const p2ModeRef = useRef(p2Mode);
  const unlimitedPracticeRef = useRef(unlimitedPractice);
  const onMatchFinishRef = useRef(onMatchFinish);
  const onTelemetryRef = useRef(onTelemetry);
  const onLocalInputRef = useRef(onLocalInput);
  const p1UpgradesRef = useRef(p1Upgrades);
  const p2UpgradesRef = useRef(p2Upgrades);
  const p1NameRef = useRef(p1Name);
  const p2NameRef = useRef(p2Name);

  useEffect(() => {
    aiDifficultyRef.current = aiDifficulty;
    p2ModeRef.current = p2Mode;
    unlimitedPracticeRef.current = unlimitedPractice;
    onMatchFinishRef.current = onMatchFinish;
    onTelemetryRef.current = onTelemetry;
    onLocalInputRef.current = onLocalInput;
    p1UpgradesRef.current = p1Upgrades;
    p2UpgradesRef.current = p2Upgrades;
    p1NameRef.current = p1Name;
    p2NameRef.current = p2Name;
  }, [
    aiDifficulty,
    p2Mode,
    unlimitedPractice,
    onMatchFinish,
    onTelemetry,
    onLocalInput,
    p1Upgrades,
    p2Upgrades,
    p1Name,
    p2Name,
  ]);

  const [phase, setPhase] = useState<"prelaunch" | "countdown" | "battling" | "finished">("prelaunch");
  const [countdownText, setCountdownText] = useState<string>("3");
  const [cameraMode, setCameraMode] = useState<CameraMode>("action");
  const [bannerText, setBannerText] = useState<string | null>(null);
  const [cutscene, setCutscene] = useState<{
    owner: "p1" | "p2";
    ownerName: string;
    bladeName: string;
    elementLabel: string;
    specialName: string;
    image: string;
    accentColor: string;
  } | null>(null);

  const [p1Launch, setP1Launch] = useState<LaunchParams>({
    power: 88,
    angleDeg: 18,
    spinDir: p1Build.spinDirection,
    dropRadius: 3.2,
  });

  const [p2Launch, setP2Launch] = useState<LaunchParams>({
    power: 86,
    angleDeg: -16,
    spinDir: p2Build.spinDirection,
    dropRadius: 3.2,
  });

  const [hud, setHud] = useState<TelemetrySnapshot>({
    elapsed: 0,
    p1Rpm: 3400,
    p2Rpm: 3400,
    p1BurstPct: 100,
    p2BurstPct: 100,
    p1Energy: 20,
    p2Energy: 20,
    p1Pos: { x: 0, y: 0, z: 0, speed: 0 },
    p2Pos: { x: 0, y: 0, z: 0, speed: 0 },
    clashCount: 0,
    maxImpactForce: 0,
  });
  const [result, setResult] = useState<MatchResultSummary | null>(null);

  // Sync camera mode ref
  useEffect(() => {
    cameraModeRef.current = cameraMode;
  }, [cameraMode]);

  // Instant 0ms Rematch Reset (does NOT destroy WebGLRenderer, ShadowMap, or Shader Cache!)
  useEffect(() => {
    phaseRef.current = "prelaunch";
    setPhase("prelaunch");
    setResult(null);
    setBannerText(null);
    setCutscene(null);
    if (slowMoOverlayRef.current) slowMoOverlayRef.current.style.opacity = "0";
    if (speedLinesOverlayRef.current) speedLinesOverlayRef.current.style.opacity = "0";
    setP1Launch((prev) => ({ ...prev, spinDir: p1Build.spinDirection }));
    setP2Launch((prev) => ({ ...prev, spinDir: p2Build.spinDirection }));
    resetSceneMatchRef.current?.();
  }, [matchKey, stadium, p1Build, p2Build]);

  // Auto-launch if remote opponent triggered launch in Online PvP
  useEffect(() => {
    if (remoteLaunchTrigger && phaseRef.current === "prelaunch" && p2Mode === "online_remote") {
      setP2Launch(remoteLaunchTrigger);
    }
  }, [remoteLaunchTrigger, p2Mode]);

  const startLaunchSequence = () => {
    if (phaseRef.current !== "prelaunch") return;
    phaseRef.current = "countdown";
    setPhase("countdown");
    soundEngine.startBgm();
    onLocalInput?.({ moveX: 0, moveZ: 0, dash: false, special: false }, p1Launch);

    const aiPower = 72 + aiDifficulty * 25;
    const resolvedP2Launch: LaunchParams =
      p2Mode === "local_p2" || p2Mode === "online_remote"
        ? p2Launch
        : {
            power: Math.round(aiPower),
            angleDeg: Math.round((Math.random() - 0.5) * 38),
            spinDir: p2Build.spinDirection,
            dropRadius: 2.25,
          };

    simRef.current = createInitialSimulation(
      stadium,
      p1Build,
      p1Upgrades,
      p1Launch,
      p2Build,
      p2Upgrades,
      resolvedP2Launch
    );

    const steps = ["3", "2", "1", "LET IT RIP!"];
    let idx = 0;
    setCountdownText(steps[0]);
    const timer = window.setInterval(() => {
      idx += 1;
      if (idx < steps.length) {
        setCountdownText(steps[idx]);
        if (idx === steps.length - 1) {
          soundEngine.playLaunch();
          phaseRef.current = "battling";
          setPhase("battling");
          window.setTimeout(() => setCountdownText(""), 550);
          window.clearInterval(timer);
        }
      }
    }, 480);
  };

  const triggerManualSpecial = (who: "p1" | "p2") => {
    const sim = simRef.current;
    if (!sim || phaseRef.current !== "battling") return;
    if (who === "p1" && sim.p1.energy >= 100) {
      pendingActionsRef.current.p1Special = true;
    } else if (who === "p2" && sim.p2.energy >= 100) {
      pendingActionsRef.current.p2Special = true;
    }
  };

  const triggerManualDash = (who: "p1" | "p2") => {
    if (phaseRef.current !== "battling") return;
    if (who === "p1") pendingActionsRef.current.p1Dash = true;
    else pendingActionsRef.current.p2Dash = true;
  };

  const triggerManualJump = (who: "p1" | "p2") => {
    if (phaseRef.current !== "battling") return;
    if (who === "p1") pendingActionsRef.current.p1Jump = true;
    else pendingActionsRef.current.p2Jump = true;
  };

  const triggerManualJumpDash = (who: "p1" | "p2") => {
    if (phaseRef.current !== "battling") return;
    if (who === "p1") {
      pendingActionsRef.current.p1Jump = true;
      pendingActionsRef.current.p1Dash = true;
    } else {
      pendingActionsRef.current.p2Jump = true;
      pendingActionsRef.current.p2Dash = true;
    }
  };

  const pendingActionsRef = useRef({
    p1Dash: false,
    p1Jump: false,
    p1Special: false,
    p2Dash: false,
    p2Jump: false,
    p2Special: false,
  });

  // Main WebGL Three.js Scene + 120Hz Physics Loop
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 960;
    const height = container.clientHeight || 540;
    containerSizeRef.current = { w: width, h: height };

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x03060f);
    scene.fog = new THREE.FogExp2(0x030714, 0.022);

    const camera = new THREE.PerspectiveCamera(46, width / height, 0.1, 140);
    camera.position.set(0, 7.2, 10.8);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.96;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    // HDR Studio & Cyber-Arena IBL Environment Reflections
    scene.environment = getCyberEnvironment(renderer);

    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    const afterimagePass = new AfterimagePass(0.0);
    composer.addPass(afterimagePass);
    // Razor-sharp grim bloom (high 1.08 threshold so only sparks, lashes & awakenings bloom cleanly)
    const bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.28, 0.24, 1.08);
    composer.addPass(bloomPass);
    // Lightweight single-pass UE5 Color Grading + Crisp Lens Vignette
    const ue5GradePass = new ShaderPass({
      uniforms: {
        tDiffuse: { value: null },
        uClashPulse: { value: 0 },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D tDiffuse;
        uniform float uClashPulse;
        varying vec2 vUv;
        void main() {
          vec4 tex = texture2D(tDiffuse, vUv);
          vec3 col = max(tex.rgb, 0.0);
          // HDR-safe Filmic contrast S-curve (apply curve in [0..1] only so HDR blooms >1.0 never invert negative!)
          vec3 hdrOver = max(col - 1.0, 0.0);
          vec3 ldr = min(col, 1.0);
          vec3 sLdr = ldr * ldr * (3.0 - 2.0 * ldr);
          col = mix(ldr, sLdr, 0.16) + hdrOver;
          float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
          vec3 sat = mix(vec3(luma), col, 1.12);
          col = max(sat, 0.0);
          col += vec3(-0.008, 0.002, 0.014) * (1.0 - smoothstep(0.0, 0.45, luma));
          // Subtle perimeter vignette tightening during heavy clashes
          float dist = distance(vUv, vec2(0.5));
          float vig = smoothstep(0.86, 0.34, dist);
          col *= mix(0.76 - min(0.12, uClashPulse * 0.08), 1.0, vig);
          gl_FragColor = vec4(max(col, 0.0), tex.a);
        }
      `,
    });
    composer.addPass(ue5GradePass);
    composer.addPass(new OutputPass());

    // Grim Moody Industrial GI, Shadows & Controlled Rim Lighting
    const hemi = new THREE.HemisphereLight(0x64748b, 0x050811, 0.68);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xf1f5f9, 2.15);
    keyLight.position.set(7, 17, 9);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 40;
    keyLight.shadow.camera.left = -11.5;
    keyLight.shadow.camera.right = 11.5;
    keyLight.shadow.camera.top = 11.5;
    keyLight.shadow.camera.bottom = -11.5;
    keyLight.shadow.bias = -0.0006;
    scene.add(keyLight);

    const rimCyan = new THREE.PointLight(new THREE.Color(stadium.neonAccentColor), 1.9, 34);
    rimCyan.position.set(-10, 5.5, -7);
    scene.add(rimCyan);

    const rimPink = new THREE.PointLight(new THREE.Color(stadium.secondaryNeonColor), 1.6, 32);
    rimPink.position.set(10, 5.5, 7);
    scene.add(rimPink);

    // Stadium & Blades
    const builtStadium = buildStadiumMesh(stadium);
    scene.add(builtStadium.group);

    const p1Rig: Blade3DRig = createBlade3DRig(p1Build, "player");
    const p2Rig: Blade3DRig = createBlade3DRig(p2Build, "enemy");
    scene.add(p1Rig.root, p2Rig.root);

    // Volumetric 3D Tapered Ribbon Energy Trails (Zero-allocation vertex buffer updates)
    const TRAIL_SEGMENTS = 26;
    const createRibbonTrail = (hex: string) => {
      const geo = new THREE.BufferGeometry();
      const positions = new Float32Array(TRAIL_SEGMENTS * 2 * 3);
      const indices: number[] = [];
      for (let i = 0; i < TRAIL_SEGMENTS - 1; i++) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, b, c, b, d, c);
      }
      geo.setIndex(indices);
      geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(hex),
        transparent: true,
        opacity: 0.34,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      scene.add(mesh);
      return mesh;
    };

    const p1Layer = getLayerById(p1Build.layerId);
    const p2Layer = getLayerById(p2Build.layerId);
    const p1TrailMesh = createRibbonTrail(p1Layer.emissiveColor);
    const p2TrailMesh = createRibbonTrail(p2Layer.emissiveColor);

    // Preload Cutscene Artworks off-screen so Special triggers have zero decode hitch
    [p1Layer.cutsceneImage, p2Layer.cutsceneImage].forEach((src) => {
      if (src) {
        const img = new Image();
        img.src = src;
      }
    });

    // Reset/init simulation cleanly
    const initPreviewSim = () => {
      simRef.current = createInitialSimulation(
        stadium,
        p1Build,
        p1UpgradesRef.current,
        p1Launch,
        p2Build,
        p2UpgradesRef.current,
        p2Launch
      );
    };
    initPreviewSim();

    // === ZERO-ALLOCATION PRE-WARMED VFX, DEBRIS & ENVIRONMENTAL DESTRUCTION POOLS ===
    const sparkGeo = new THREE.BoxGeometry(0.08, 0.05, 0.58);
    const dustGeo = new THREE.DodecahedronGeometry(0.11, 0);
    const inkGeo = new THREE.OctahedronGeometry(0.085, 0);
    const debrisGeo = new THREE.TetrahedronGeometry(0.095, 0);
    const scorchGeo = new THREE.RingGeometry(0.08, 0.62, 18);
    scorchGeo.rotateX(-Math.PI / 2);
    const ringGeo = new THREE.RingGeometry(0.18, 0.56, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const slashGeo = new THREE.PlaneGeometry(1.8, 0.28);
    const domeGeo = new THREE.SphereGeometry(0.55, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.65);
    const boltGeo = new THREE.BoxGeometry(0.06, 0.06, 1.35);

    const vfxGroup = new THREE.Group();
    scene.add(vfxGroup);

    // Volumetric ambient glowing air motes swirling gently inside stadium beams (single GPU Points draw call)
    const MOTE_COUNT = 160;
    const motePositions = new Float32Array(MOTE_COUNT * 3);
    for (let i = 0; i < MOTE_COUNT; i++) {
      const a = Math.random() * Math.PI * 2;
      const rad = Math.random() * (stadium.dishRadius * 1.15);
      motePositions[i * 3] = Math.cos(a) * rad;
      motePositions[i * 3 + 1] = 0.6 + Math.random() * 5.2;
      motePositions[i * 3 + 2] = Math.sin(a) * rad;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute("position", new THREE.BufferAttribute(motePositions, 3));
    const moteMat = new THREE.PointsMaterial({
      color: new THREE.Color(stadium.neonAccentColor),
      size: 0.075,
      transparent: true,
      opacity: 0.36,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ambientMotes = new THREE.Points(moteGeo, moteMat);
    scene.add(ambientMotes);

    const sparkPool: PoolSlot[] = [];
    const chipPool: PoolSlot[] = [];
    const dustPool: PoolSlot[] = [];
    const debrisPool: PoolSlot[] = [];
    const scorchPool: PoolSlot[] = [];
    const wavePool: PoolSlot[] = [];
    const slashPool: PoolSlot[] = [];
    const domePool: PoolSlot[] = [];
    const boltPool: PoolSlot[] = [];

    const makeSlot = (geo: THREE.BufferGeometry, additive: boolean, doubleSide = false): PoolSlot => {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 1,
        side: doubleSide ? THREE.DoubleSide : THREE.FrontSide,
        blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = true; // briefly visible for shader pre-compile
      mesh.position.set(0, -50, 0);
      vfxGroup.add(mesh);
      return {
        mesh,
        active: false,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 0.3,
        growRate: 0,
        baseOpacity: 0.95,
      };
    };

    for (let i = 0; i < 84; i++) sparkPool.push(makeSlot(sparkGeo, true));
    for (let i = 0; i < 20; i++) chipPool.push(makeSlot(inkGeo, false));
    for (let i = 0; i < 18; i++) dustPool.push(makeSlot(dustGeo, false));
    for (let i = 0; i < 18; i++) debrisPool.push(makeSlot(debrisGeo, false));
    for (let i = 0; i < 16; i++) scorchPool.push(makeSlot(scorchGeo, true, true));
    for (let i = 0; i < 14; i++) wavePool.push(makeSlot(ringGeo, true, true));
    for (let i = 0; i < 8; i++) slashPool.push(makeSlot(slashGeo, true, true));
    for (let i = 0; i < 6; i++) domePool.push(makeSlot(domeGeo, true, true));
    for (let i = 0; i < 16; i++) boltPool.push(makeSlot(boltGeo, true));

    // Pre-compile all WebGL shaders (PBR + Shadows + Particles + Scorch + Debris + Clash Domes) BEFORE battle!
    renderer.compile(scene, camera);
    const allPools = [
      ...sparkPool,
      ...chipPool,
      ...dustPool,
      ...debrisPool,
      ...scorchPool,
      ...wavePool,
      ...slashPool,
      ...domePool,
      ...boltPool,
    ];
    allPools.forEach((slot) => {
      slot.mesh.visible = false;
    });

    const allocSlot = (pool: PoolSlot[]): PoolSlot => {
      for (let i = 0; i < pool.length; i++) {
        if (!pool[i].active) return pool[i];
      }
      return pool[0]; // recycle oldest smoothly if saturated
    };

    let clashPulse = 0;
    let slowMoTimer = 0;
    let cutsceneSlowMoTimer = 0;
    let finishSlowMoTimer = 0;
    let fovKickTimer = 0;
    let currentTimeScale = 1.0;
    let pendingResultTriggered = false;
    let shakeIntensity = 0;
    let flashResetTimer: number | null = null;
    let speedLinesResetTimer: number | null = null;
    let slowMoBadgeResetTimer: number | null = null;

    const triggerScreenFlash = (cssColor: string) => {
      const el = flashOverlayRef.current;
      if (!el) return;
      el.style.boxShadow = `inset 0 0 110px 28px ${cssColor}`;
      el.style.opacity = "0.75";
      if (flashResetTimer) window.clearTimeout(flashResetTimer);
      flashResetTimer = window.setTimeout(() => {
        if (flashOverlayRef.current) flashOverlayRef.current.style.opacity = "0";
      }, 280);
    };

    const triggerSpeedLines = (ms: number) => {
      const el = speedLinesOverlayRef.current;
      if (!el) return;
      el.style.opacity = "0.85";
      if (speedLinesResetTimer) window.clearTimeout(speedLinesResetTimer);
      speedLinesResetTimer = window.setTimeout(() => {
        if (speedLinesOverlayRef.current) speedLinesOverlayRef.current.style.opacity = "0";
      }, ms);
    };

    const showSlowMoBadge = (text: string | null, autoHideMs?: number) => {
      const el = slowMoOverlayRef.current;
      if (!el) return;
      if (!text) {
        el.style.opacity = "0";
        return;
      }
      el.textContent = text;
      el.style.opacity = "1";
      if (slowMoBadgeResetTimer) window.clearTimeout(slowMoBadgeResetTimer);
      if (autoHideMs) {
        slowMoBadgeResetTimer = window.setTimeout(() => {
          if (slowMoOverlayRef.current) slowMoOverlayRef.current.style.opacity = "0";
        }, autoHideMs);
      }
    };

    resetSceneMatchRef.current = () => {
      initPreviewSim();
      clashPulse = 0;
      slowMoTimer = 0;
      cutsceneSlowMoTimer = 0;
      finishSlowMoTimer = 0;
      currentTimeScale = 1.0;
      pendingResultTriggered = false;
      shakeIntensity = 0;
      afterimagePass.enabled = false;
      afterimagePass.uniforms["damp"].value = 0;
      hudAccum = 0.05;
      allPools.forEach((s) => {
        s.active = false;
        s.mesh.visible = false;
      });
      [p1Rig, p2Rig].forEach((rig) => {
        rig.layerGroup.position.set(0, 0, 0);
        rig.layerGroup.rotation.set(0, 0, 0);
        rig.discGroup.position.set(0, 0, 0);
      });
      (p1TrailMesh.geometry.attributes.position as THREE.BufferAttribute).array.fill(0);
      p1TrailMesh.geometry.attributes.position.needsUpdate = true;
      (p2TrailMesh.geometry.attributes.position as THREE.BufferAttribute).array.fill(0);
      p2TrailMesh.geometry.attributes.position.needsUpdate = true;
    };

    const spawnClashVfx = (
      x: number,
      y: number,
      z: number,
      force: number,
      isBurst: boolean,
      isDashClash: boolean
    ) => {
      clashPulse = Math.min(1.65, clashPulse + (isBurst ? 1.5 : isDashClash ? 1.25 : 0.75 + force * 0.4));

      const sparkCount = isBurst ? 22 : Math.round(9 + force * 6);
      for (let i = 0; i < sparkCount; i++) {
        const s = allocSlot(sparkPool);
        s.active = true;
        s.mesh.visible = true;
        s.mesh.position.set(x, y, z);
        const angle = Math.random() * Math.PI * 2;
        const speed = (isBurst ? 13.5 : 7.5) * (0.45 + Math.random() * 0.95);
        s.mesh.rotation.set(0, -angle, 0);
        s.mesh.scale.setScalar(1);
        (s.mesh.material as THREE.MeshBasicMaterial).color.setHex(
          i % 2 === 0 ? 0xffffff : isBurst ? 0xfacc15 : 0x38bdf8
        );
        s.vx = Math.cos(angle) * speed;
        s.vy = 2.6 + Math.random() * 6.0;
        s.vz = Math.sin(angle) * speed;
        s.life = 0;
        s.maxLife = isBurst ? 0.68 : 0.34;
        s.growRate = 0;
        s.baseOpacity = 0.95;
      }

      const chipCount = isBurst ? 8 : 4;
      for (let i = 0; i < chipCount; i++) {
        const c = allocSlot(chipPool);
        c.active = true;
        c.mesh.visible = true;
        c.mesh.position.set(x, y, z);
        const angle = Math.random() * Math.PI * 2;
        const speed = 5 + Math.random() * 6;
        (c.mesh.material as THREE.MeshBasicMaterial).color.setHex(0x090d1a);
        c.vx = Math.cos(angle) * speed;
        c.vy = 2.2 + Math.random() * 4.0;
        c.vz = Math.sin(angle) * speed;
        c.life = 0;
        c.maxLife = 0.36;
        c.growRate = 0;
        c.baseOpacity = 0.9;
      }

      const dustCount = isBurst ? 6 : 3;
      for (let i = 0; i < dustCount; i++) {
        const d = allocSlot(dustPool);
        d.active = true;
        d.mesh.visible = true;
        d.mesh.position.set(x, y, z);
        const angle = Math.random() * Math.PI * 2;
        (d.mesh.material as THREE.MeshBasicMaterial).color.setHex(0x94a3b8);
        d.vx = Math.cos(angle) * 3.5;
        d.vy = 1.0 + Math.random() * 1.8;
        d.vz = Math.sin(angle) * 3.5;
        d.life = 0;
        d.maxLife = 0.45;
        d.growRate = 1.5;
        d.baseOpacity = 0.45;
      }

      // Dual-Layer Shockwave Ring
      const outer = allocSlot(wavePool);
      outer.active = true;
      outer.mesh.visible = true;
      outer.mesh.position.set(x, y + 0.08, z);
      outer.mesh.scale.setScalar(1);
      (outer.mesh.material as THREE.MeshBasicMaterial).color.setHex(isBurst ? 0xfacc15 : 0x22d3ee);
      outer.vx = 0;
      outer.vy = 0;
      outer.vz = 0;
      outer.life = 0;
      outer.maxLife = isBurst ? 0.58 : 0.30;
      outer.growRate = isBurst ? 18 : 11;
      outer.baseOpacity = 0.92;

      const inner = allocSlot(wavePool);
      inner.active = true;
      inner.mesh.visible = true;
      inner.mesh.position.set(x, y + 0.14, z);
      inner.mesh.scale.setScalar(1);
      (inner.mesh.material as THREE.MeshBasicMaterial).color.setHex(0xffffff);
      inner.vx = 0;
      inner.vy = 0;
      inner.vz = 0;
      inner.life = 0;
      inner.maxLife = 0.22;
      inner.growRate = 14;
      inner.baseOpacity = 0.82;

      if (force > 0.45 || isBurst) {
        for (let k = 0; k < 2; k++) {
          const sl = allocSlot(slashPool);
          sl.active = true;
          sl.mesh.visible = true;
          sl.mesh.position.set(x, y + 0.26, z);
          sl.mesh.rotation.set(0.35, k === 0 ? 0.6 : -0.6, k === 0 ? 0.55 : -0.55);
          sl.mesh.scale.setScalar(1);
          (sl.mesh.material as THREE.MeshBasicMaterial).color.setHex(isBurst ? 0xfef08a : 0xe0f2fe);
          sl.vx = 0;
          sl.vy = 0.4;
          sl.vz = 0;
          sl.life = 0;
          sl.maxLife = isBurst ? 0.32 : 0.18;
          sl.growRate = 3.2;
          sl.baseOpacity = 0.9;
        }
      }

      // === DASH CLASH ENERGY SURGE ANIMATION (Dual Plasma Clash Domes + Crackling Energy Bolts) ===
      if (isDashClash || isBurst) {
        const domeColors = [0x22d3ee, isBurst ? 0xfacc15 : 0xf43f5e];
        for (let d = 0; d < 2; d++) {
          const dome = allocSlot(domePool);
          dome.active = true;
          dome.mesh.visible = true;
          dome.mesh.position.set(x, y - 0.05, z);
          dome.mesh.rotation.set(0, d * 1.1, 0);
          dome.mesh.scale.setScalar(0.85 + d * 0.25);
          (dome.mesh.material as THREE.MeshBasicMaterial).color.setHex(domeColors[d]);
          dome.vx = 0;
          dome.vy = 0;
          dome.vz = 0;
          dome.life = 0;
          dome.maxLife = isBurst ? 0.55 : 0.38;
          dome.growRate = isBurst ? 9.5 : 7.2 - d * 1.4;
          dome.baseOpacity = 0.55 - d * 0.12;
        }

        const boltCount = isBurst ? 14 : 10;
        for (let b = 0; b < boltCount; b++) {
          const bolt = allocSlot(boltPool);
          bolt.active = true;
          bolt.mesh.visible = true;
          bolt.mesh.position.set(x, y + 0.24, z);
          const angle = (b / boltCount) * Math.PI * 2 + Math.random() * 0.4;
          const speed = 10 + Math.random() * 7;
          bolt.mesh.rotation.set((Math.random() - 0.5) * 0.8, -angle, (Math.random() - 0.5) * 0.7);
          bolt.mesh.scale.set(1, 1, 0.9 + Math.random() * 0.7);
          (bolt.mesh.material as THREE.MeshBasicMaterial).color.setHex(
            b % 3 === 0 ? 0xffffff : b % 2 === 0 ? 0x38bdf8 : 0xfacc15
          );
          bolt.vx = Math.cos(angle) * speed;
          bolt.vy = 2.0 + Math.random() * 4.5;
          bolt.vz = Math.sin(angle) * speed;
          bolt.life = 0;
          bolt.maxLife = 0.28 + Math.random() * 0.14;
          bolt.growRate = 1.6;
          bolt.baseOpacity = 0.95;
        }
      }

      // === ENVIRONMENTAL DESTRUCTION: MOLTEN FLOOR SCORCH MARK & METAL DEBRIS SHRAPNEL ===
      if (force > 0.35 || isDashClash || isBurst) {
        const sc = allocSlot(scorchPool);
        sc.active = true;
        sc.mesh.visible = true;
        const dishY = getDishHeight(x, z, stadium);
        sc.mesh.position.set(x, dishY + 0.035, z);
        sc.mesh.rotation.set(0, Math.random() * Math.PI * 2, 0);
        sc.mesh.scale.setScalar(isBurst ? 1.85 : isDashClash ? 1.35 : 0.95);
        (sc.mesh.material as THREE.MeshBasicMaterial).color.setHex(
          isBurst ? 0xf97316 : isDashClash ? 0x38bdf8 : 0xfb923c
        );
        sc.vx = 0;
        sc.vy = 0;
        sc.vz = 0;
        sc.life = 0;
        sc.maxLife = isBurst ? 4.2 : 2.8;
        sc.growRate = 0.18;
        sc.baseOpacity = isBurst ? 0.62 : 0.42;

        const debCount = isBurst ? 8 : isDashClash ? 5 : 3;
        for (let k = 0; k < debCount; k++) {
          const db = allocSlot(debrisPool);
          db.active = true;
          db.mesh.visible = true;
          db.mesh.position.set(x, y + 0.12, z);
          const da = Math.random() * Math.PI * 2;
          const ds = (isBurst ? 9.5 : 6.2) * (0.5 + Math.random() * 0.8);
          db.mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
          db.mesh.scale.setScalar(0.8 + Math.random() * 0.6);
          (db.mesh.material as THREE.MeshBasicMaterial).color.setHex(
            k % 2 === 0 ? 0x94a3b8 : 0xf59e0b
          );
          db.vx = Math.cos(da) * ds;
          db.vy = 3.2 + Math.random() * 4.5;
          db.vz = Math.sin(da) * ds;
          db.life = 0;
          db.maxLife = 0.85 + Math.random() * 0.35;
          db.growRate = 0;
          db.baseOpacity = 0.92;
        }
      }
    };

    const spawnElementalBurst = (x: number, y: number, z: number, colorHex: string) => {
      clashPulse = 1.5;
      triggerScreenFlash(colorHex);
      for (let w = 0; w < 2; w++) {
        const wave = allocSlot(wavePool);
        wave.active = true;
        wave.mesh.visible = true;
        wave.mesh.position.set(x, y + 0.15 + w * 0.25, z);
        wave.mesh.scale.setScalar(1);
        (wave.mesh.material as THREE.MeshBasicMaterial).color.set(colorHex);
        wave.vx = 0;
        wave.vy = 1.5 * w;
        wave.vz = 0;
        wave.life = 0;
        wave.maxLife = 0.55;
        wave.growRate = 17 - w * 4;
        wave.baseOpacity = 0.92;
      }
    };

    // Keyboard Input Tracking (Arrow Keys move, Spacebar = Jump, X = Dash, E = Spirit)
    const keys = new Set<string>();
    const onKeyDown = (e: KeyboardEvent) => {
      keys.add(e.code);
      if (
        phaseRef.current === "battling" &&
        (e.code === "Space" ||
          e.code === "ArrowUp" ||
          e.code === "ArrowDown" ||
          e.code === "ArrowLeft" ||
          e.code === "ArrowRight")
      ) {
        e.preventDefault();
      }
      if (e.code === "KeyX" && phaseRef.current === "battling") {
        pendingActionsRef.current.p1Dash = true;
      }
      if (e.code === "Space" && phaseRef.current === "battling") {
        pendingActionsRef.current.p1Jump = true;
      }
      if (e.code === "KeyE" && phaseRef.current === "battling") {
        pendingActionsRef.current.p1Special = true;
      }
      if (p2ModeRef.current === "local_p2" && phaseRef.current === "battling") {
        if (e.code === "KeyG") pendingActionsRef.current.p2Dash = true;
        if (e.code === "KeyF") pendingActionsRef.current.p2Jump = true;
        if (e.code === "KeyR") pendingActionsRef.current.p2Special = true;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => keys.delete(e.code);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);

    let pointerDragging = false;
    let lastPointerX = 0;
    let lastPointerY = 0;
    const onPointerDown = (e: PointerEvent) => {
      pointerDragging = true;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!pointerDragging) return;
      orbitYawRef.current += (e.clientX - lastPointerX) * 0.008;
      orbitPitchRef.current = Math.max(
        0.28,
        Math.min(1.18, orbitPitchRef.current + (e.clientY - lastPointerY) * 0.006)
      );
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
    };
    const onPointerUp = () => {
      pointerDragging = false;
    };
    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 960;
      const h = container.clientHeight || 540;
      containerSizeRef.current = { w, h };
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      composer.setSize(w, h);
    };
    window.addEventListener("resize", onResize);

    let animId = 0;
    let lastTime = performance.now();
    let hudAccum = 0;
    const projVec = new THREE.Vector3();

    const animate = (now: number) => {
      animId = requestAnimationFrame(animate);
      const rawDt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const sim = simRef.current;
      if (!sim) {
        composer.render();
        return;
      }

      // Neon stadium lights & bloom stay grim and sharp at rest, blinking ONLY when blades clash!
      clashPulse = Math.max(0, clashPulse - rawDt * 3.4);
      builtStadium.updateVisuals(now * 0.001, clashPulse);
      const blinkGate = clashPulse > 0.03 && Math.sin(now * 0.056) > 0 ? 1 : 0;
      bloomPass.strength = 0.24 + clashPulse * 0.34 * blinkGate;
      ue5GradePass.uniforms["uClashPulse"].value = clashPulse;
      rimCyan.intensity = 1.9 + clashPulse * 3.2 * blinkGate;
      rimPink.intensity = 1.6 + clashPulse * 2.8 * blinkGate;
      ambientMotes.rotation.y += rawDt * 0.06;

      // Ultra-slow cinematic time-scale with smooth ease-out back to 1.0x normal speed after cutscenes & impacts
      if (cutsceneSlowMoTimer > 0) cutsceneSlowMoTimer = Math.max(0, cutsceneSlowMoTimer - rawDt);
      if (slowMoTimer > 0) slowMoTimer = Math.max(0, slowMoTimer - rawDt);
      if (finishSlowMoTimer > 0) finishSlowMoTimer = Math.max(0, finishSlowMoTimer - rawDt);

      const targetScale =
        cutsceneSlowMoTimer > 0
          ? 0.06
          : finishSlowMoTimer > 0
          ? 0.14
          : slowMoTimer > 0
          ? 0.22
          : 1.0;

      const easeRate = targetScale < currentTimeScale ? 24 : 3.2;
      currentTimeScale += (targetScale - currentTimeScale) * (1 - Math.exp(-easeRate * rawDt));
      const simFrameDt = rawDt * currentTimeScale;

      if (phaseRef.current === "prelaunch") {
        // Gentle floating showcase preview of both tops at drop spots
        const previewTime = now * 0.002;
        p1Rig.root.position.set(sim.p1.x, sim.p1.y + Math.sin(previewTime) * 0.08, sim.p1.z);
        p2Rig.root.position.set(sim.p2.x, sim.p2.y + Math.cos(previewTime) * 0.08, sim.p2.z);
        p1Rig.spinner.rotation.y += rawDt * 12;
        p2Rig.spinner.rotation.y -= rawDt * 12;
      } else if (phaseRef.current === "battling") {
        // Build P1 keyboard input: Arrow Keys move, X = Dash, Spacebar = Jump (WASD also aliases outside Local 2P)
        const allowWasdAlias = p2ModeRef.current !== "local_p2";
        const moveRight = keys.has("ArrowRight") || (allowWasdAlias && keys.has("KeyD"));
        const moveLeft = keys.has("ArrowLeft") || (allowWasdAlias && keys.has("KeyA"));
        const moveDown = keys.has("ArrowDown") || (allowWasdAlias && keys.has("KeyS"));
        const moveUp = keys.has("ArrowUp") || (allowWasdAlias && keys.has("KeyW"));
        const p1Input: ControlInput = {
          moveX: (moveRight ? 1 : 0) - (moveLeft ? 1 : 0),
          moveZ: (moveDown ? 1 : 0) - (moveUp ? 1 : 0),
          dash: pendingActionsRef.current.p1Dash || keys.has("KeyX"),
          jump: pendingActionsRef.current.p1Jump || keys.has("Space"),
          special: pendingActionsRef.current.p1Special,
        };
        pendingActionsRef.current.p1Dash = false;
        pendingActionsRef.current.p1Jump = false;
        pendingActionsRef.current.p1Special = false;

        if (p1Input.dash || p1Input.jump || p1Input.special || p1Input.moveX !== 0 || p1Input.moveZ !== 0) {
          onLocalInputRef.current?.(p1Input);
        }

        // Build P2 input depending on mode
        let p2Input: ControlInput;
        if (p2ModeRef.current === "local_p2") {
          p2Input = {
            moveX: (keys.has("KeyD") ? 1 : 0) - (keys.has("KeyA") ? 1 : 0),
            moveZ: (keys.has("KeyS") ? 1 : 0) - (keys.has("KeyW") ? 1 : 0),
            dash: pendingActionsRef.current.p2Dash || keys.has("KeyG"),
            jump: pendingActionsRef.current.p2Jump || keys.has("KeyF"),
            special: pendingActionsRef.current.p2Special,
          };
          pendingActionsRef.current.p2Dash = false;
          pendingActionsRef.current.p2Jump = false;
          pendingActionsRef.current.p2Special = false;
        } else if (p2ModeRef.current === "online_remote" && remoteInputRef) {
          p2Input = { ...remoteInputRef.current };
          remoteInputRef.current.dash = false;
          remoteInputRef.current.jump = false;
          remoteInputRef.current.special = false;
        } else {
          p2Input = computeAiInput(
            sim.p2,
            sim.p1,
            aiDifficultyRef.current,
            p2ModeRef.current === "practice_dummy",
            sim.stadium
          );
        }

        // Sub-step at 120Hz for crisp collisions (tick hitStopTimer in real time & cap <= 24ms so it never freezes slow-mo!)
        if (!sim.finished) {
          if (sim.hitStopTimer > 0) {
            sim.hitStopTimer = Math.max(0, Math.min(0.024, sim.hitStopTimer) - rawDt);
          }
          const subSteps = 2;
          const subDt = simFrameDt / subSteps;
          for (let s = 0; s < subSteps; s++) {
            const stepOut = stepSimulation(
              sim,
              subDt,
              s === 0 ? p1Input : { ...p1Input, dash: false, jump: false, special: false },
              s === 0 ? p2Input : { ...p2Input, dash: false, jump: false, special: false },
              { unlimitedPractice: unlimitedPracticeRef.current }
            );
            if (sim.hitStopTimer > 0.024) sim.hitStopTimer = 0.024;

            stepOut.clashes.forEach((c) => {
              spawnClashVfx(c.x, c.y, c.z, c.force, c.isBurst, c.isDashClash);
              if (c.isBurst) {
                soundEngine.playBurst();
                shakeIntensity = 0.65;
                slowMoTimer = 0.45;
                triggerScreenFlash("rgba(250, 204, 21, 0.42)");
                showSlowMoBadge("CRITICAL BURST IMPACT", 900);
                setBannerText("BURST FINISH!!");
              } else {
                soundEngine.playClash(c.force);
                shakeIntensity = Math.max(shakeIntensity, Math.min(0.38, c.force * 0.27));
                if (c.isDashClash) {
                  // Crisp, fast, hard Dash Clash punch — no sluggish slow-mo drag
                  fovKickTimer = 0.16;
                  triggerSpeedLines(320);
                  triggerScreenFlash("rgba(56, 189, 248, 0.34)");
                } else if (c.force > 0.92) {
                  slowMoTimer = 0.22;
                  triggerScreenFlash("rgba(34, 211, 238, 0.28)");
                }
              }
            });

            if (stepOut.jumpTriggered) {
              soundEngine.playJump();
            }

            if (stepOut.dashTriggered) {
              soundEngine.playDash();
              triggerSpeedLines(stepOut.jumpTriggered ? 440 : 360);
            }

            if (stepOut.specialTriggered) {
              soundEngine.playAwakening();
              const who = stepOut.specialTriggered;
              const activeBlade = who === "p1" ? sim.p1 : sim.p2;
              const activeLayer =
                who === "p1" ? getLayerById(p1Build.layerId) : getLayerById(p2Build.layerId);
              cutsceneSlowMoTimer = 1.35;
              currentTimeScale = 0.06;
              spawnElementalBurst(
                activeBlade.x,
                activeBlade.y,
                activeBlade.z,
                activeLayer.emissiveColor
              );
              if (activeLayer.cutsceneImage) {
                setCutscene({
                  owner: who,
                  ownerName: who === "p1" ? p1NameRef.current : p2NameRef.current,
                  bladeName: activeLayer.name,
                  elementLabel: activeLayer.elementLabel ?? activeLayer.subtitle,
                  specialName: activeLayer.specialName,
                  image: activeLayer.cutsceneImage,
                  accentColor: activeLayer.emissiveColor,
                });
                window.setTimeout(() => setCutscene(null), 1450);
              } else {
                setBannerText(`${activeLayer.specialName}!`);
                window.setTimeout(() => setBannerText(null), 1400);
              }
              triggerSpeedLines(1400);
            }
          }
        }

        // Dramatic slow-mo knockout finale before displaying Result modal
        if (sim.finished && sim.result && !pendingResultTriggered) {
          pendingResultTriggered = true;
          finishSlowMoTimer = 0.92;
          showSlowMoBadge(
            sim.result.finishType === "BURST_FINISH"
              ? "ULTRA SLOW-MO · BURST!"
              : sim.result.finishType === "RING_OUT"
              ? "ULTRA SLOW-MO · RING OUT!"
              : "FINAL SPIN FINISH"
          );
          if (sim.result.finishType === "RING_OUT") {
            soundEngine.playBurst();
            shakeIntensity = 0.45;
            triggerScreenFlash("rgba(244, 63, 94, 0.35)");
          }
        }

        if (sim.finished && sim.result && pendingResultTriggered && finishSlowMoTimer <= 0.05 && phaseRef.current === "battling") {
          phaseRef.current = "finished";
          showSlowMoBadge(null);
          setPhase("finished");
          setResult(sim.result);
          soundEngine.playVictory(sim.result.winner === "p1");
          onMatchFinishRef.current?.(sim.result);
        }
      }

      // Sync 3D blade rigs, speed-responsive motion blur, elemental auras & tapered 3D ribbon trails
      const syncRig = (
        rig: Blade3DRig,
        state: ArenaSimulation["p1"],
        trailMesh: THREE.Mesh,
        isP1: boolean
      ) => {
        rig.root.position.set(state.x, state.y, state.z);
        rig.root.rotation.set(state.tiltX, 0, state.tiltZ);
        rig.spinner.rotation.y = state.spinAngle;

        const rpmNorm = Math.min(1, state.rpm / Math.max(1000, state.maxRpm));
        const linearSpeed = Math.hypot(state.vx, state.vz);
        const speedNorm = Math.min(1, linearSpeed / 12.5);

        (rig.smearRing.material as THREE.MeshBasicMaterial).opacity = rpmNorm * 0.24 + speedNorm * 0.14;
        rig.turbineBlades.forEach((tb, idx) => {
          const mat = tb.material as THREE.MeshBasicMaterial;
          mat.opacity = 0.08 + rpmNorm * 0.16 + speedNorm * 0.22;
          tb.scale.setScalar(1 + speedNorm * 0.12 + idx * 0.02);
        });
        rig.windRibbons.forEach((r, idx) => {
          r.rotation.z += simFrameDt * (9 + idx * 5) * rpmNorm;
          (r.material as THREE.MeshBasicMaterial).opacity = rpmNorm * 0.22;
        });
        rig.electricArcs.forEach((arc, idx) => {
          arc.visible = !state.bursted && state.rpm > 120;
          arc.rotation.y += rawDt * (idx === rig.electricArcs.length - 1 ? 5.2 : 8.5 * (idx % 2 === 0 ? 1 : -1));
          const mat = arc.material as THREE.MeshBasicMaterial;
          mat.opacity =
            (0.28 + rpmNorm * 0.45 + (state.dashActiveTimer > 0 ? 0.25 : 0)) *
            Math.abs(Math.sin(now * 0.02 + idx * 1.7));
        });
        if (rig.sparkEmbers) {
          rig.sparkEmbers.visible = !state.bursted && state.rpm > 120;
          rig.sparkEmbers.rotation.y -= rawDt * (4.5 + rpmNorm * 4.0);
        }

        // Elemental Spirit Awakening Aura Shell
        rig.auraShell.visible = state.specialActiveTimer > 0 && !state.bursted;
        if (rig.auraShell.visible) {
          rig.auraShell.rotation.y += rawDt * 6.5;
          const pulse = 1.0 + Math.sin(now * 0.018) * 0.12;
          rig.auraShell.scale.setScalar(pulse);
        }

        // Forward Sonic Dash Energy Cone & Mach Shock Rings during X-Dash
        rig.dashEnergyGroup.visible = state.dashActiveTimer > 0 && !state.bursted && !state.ringOut;
        if (rig.dashEnergyGroup.visible) {
          if (linearSpeed > 0.4) {
            rig.dashEnergyGroup.rotation.y = Math.atan2(state.vx, state.vz);
          }
          const surge = 0.96 + Math.sin(now * 0.04) * 0.12 + speedNorm * 0.22;
          rig.dashEnergyGroup.scale.set(surge, surge, surge * 1.15);
        }

        // Ground Contact Shadow fades when airborne
        const groundHeight = Math.max(0, state.y - 0.1);
        (rig.contactShadow.material as THREE.MeshBasicMaterial).opacity = Math.max(
          0.18,
          0.78 - groundHeight * 0.15
        );

        if (rig.ownerHalo) {
          rig.ownerHalo.visible = !state.bursted && !state.ringOut;
          rig.ownerHalo.rotation.y += rawDt * (isP1 ? 2.4 : -2.4);
        }

        // Burst explosion piece separation (runs cleanly during finish slow-mo!)
        if (state.bursted) {
          rig.layerGroup.position.y = Math.min(2.6, rig.layerGroup.position.y + simFrameDt * 5.2);
          rig.layerGroup.position.x += simFrameDt * (isP1 ? -2.8 : 2.8);
          rig.layerGroup.rotation.z += simFrameDt * 8.5;
          rig.discGroup.position.x -= simFrameDt * 1.6;
          rig.discGroup.position.y = Math.min(1.2, rig.discGroup.position.y + simFrameDt * 2.4);
        } else {
          rig.layerGroup.position.set(0, 0, 0);
          rig.layerGroup.rotation.set(0, 0, 0);
          rig.discGroup.position.set(0, 0, 0);
        }

        // Update 3D Tapered Energy Ribbon Geometry
        const arr = (trailMesh.geometry.attributes.position as THREE.BufferAttribute).array as Float32Array;
        for (let i = 0; i < TRAIL_SEGMENTS; i++) {
          const pt = state.trail[i] ?? state.trail[state.trail.length - 1] ?? state;
          const nextPt = state.trail[Math.min(state.trail.length - 1, i + 1)] ?? pt;
          let tx = nextPt.x - pt.x;
          let tz = nextPt.z - pt.z;
          const len = Math.hypot(tx, tz) || 1;
          tx /= len;
          tz /= len;
          const px = -tz;
          const pz = tx;
          const halfWidth = (1 - i / TRAIL_SEGMENTS) * (0.14 + speedNorm * 0.22);
          const idx6 = i * 6;
          arr[idx6] = pt.x + px * halfWidth;
          arr[idx6 + 1] = pt.y + 0.08;
          arr[idx6 + 2] = pt.z + pz * halfWidth;
          arr[idx6 + 3] = pt.x - px * halfWidth;
          arr[idx6 + 4] = pt.y + 0.08;
          arr[idx6 + 5] = pt.z - pz * halfWidth;
        }
        trailMesh.geometry.attributes.position.needsUpdate = true;
      };

      syncRig(p1Rig, sim.p1, p1TrailMesh, true);
      syncRig(p2Rig, sim.p2, p2TrailMesh, false);

      // Velocity-responsive Screen-Space Motion Blur (AfterimagePass spikes during clashes & dashes)
      const peakVel = Math.max(
        Math.hypot(sim.p1.vx, sim.p1.vz),
        Math.hypot(sim.p2.vx, sim.p2.vz)
      );
      const targetBlur =
        cutsceneSlowMoTimer > 0 || slowMoTimer > 0 || finishSlowMoTimer > 0
          ? 0.44
          : peakVel > 7.5 || sim.p1.specialActiveTimer > 0 || sim.p2.specialActiveTimer > 0
          ? 0.36
          : 0.0;
      const dampUniform = afterimagePass.uniforms["damp"];
      dampUniform.value += (targetBlur - dampUniform.value) * Math.min(1, rawDt * 10);
      afterimagePass.enabled = dampUniform.value > 0.018;

      // Step pooled particles, floor scorch marks & bouncing shrapnel debris
      const pDt = rawDt * Math.max(0.16, currentTimeScale);
      for (let i = 0; i < scorchPool.length; i++) {
        const sc = scorchPool[i];
        if (!sc.active) continue;
        sc.life += rawDt;
        if (sc.life >= sc.maxLife) {
          sc.active = false;
          sc.mesh.visible = false;
          continue;
        }
        (sc.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(
          0,
          sc.baseOpacity * (1 - sc.life / sc.maxLife)
        );
      }
      for (let i = 0; i < debrisPool.length; i++) {
        const db = debrisPool[i];
        if (!db.active) continue;
        db.life += pDt;
        if (db.life >= db.maxLife) {
          db.active = false;
          db.mesh.visible = false;
          continue;
        }
        db.vy -= 18 * pDt;
        db.mesh.position.x += db.vx * pDt;
        db.mesh.position.y += db.vy * pDt;
        db.mesh.position.z += db.vz * pDt;
        db.mesh.rotation.x += 12 * pDt;
        db.mesh.rotation.z += 9 * pDt;
        const floorY = getDishHeight(db.mesh.position.x, db.mesh.position.z, sim.stadium) + 0.06;
        if (db.mesh.position.y < floorY) {
          db.mesh.position.y = floorY;
          db.vy = Math.abs(db.vy) * 0.42;
          db.vx *= 0.72;
          db.vz *= 0.72;
        }
        (db.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(
          0,
          db.baseOpacity * (1 - db.life / db.maxLife)
        );
      }
      for (let i = 0; i < allPools.length; i++) {
        const p = allPools[i];
        if (!p.active || p.vx === 0 && p.vy === 0 && p.vz === 0 && p.maxLife > 1.2) continue;
        if (scorchPool.includes(p) || debrisPool.includes(p)) continue;
        p.life += pDt;
        if (p.life >= p.maxLife) {
          p.active = false;
          p.mesh.visible = false;
          continue;
        }
        p.vy -= 14 * pDt;
        p.mesh.position.x += p.vx * pDt;
        p.mesh.position.y += p.vy * pDt;
        p.mesh.position.z += p.vz * pDt;
        if (p.growRate > 0) {
          const s = 1 + p.life * p.growRate;
          p.mesh.scale.set(s, s, s);
        }
        const mat = p.mesh.material as THREE.MeshBasicMaterial;
        mat.opacity = Math.max(0, p.baseOpacity * (1 - p.life / p.maxLife));
      }

      // Dynamic Cinematic Camera Rig (Wall-safe framing across Action, Low-Cam, Top, Orbit & Slow-Mo)
      const camPosTarget = new THREE.Vector3();
      const midX = (sim.p1.x + sim.p2.x) * 0.5;
      const midY = (sim.p1.y + sim.p2.y) * 0.5;
      const midZ = (sim.p1.z + sim.p2.z) * 0.5;
      const lookTarget = new THREE.Vector3(midX * 0.45, midY * 0.4 + 0.3, midZ * 0.45);
      let desiredTilt = 0;
      let targetFov = 46;

      const setInteriorCloseup = (fx: number, fy: number, fz: number) => {
        // Approach from stadium center toward focus so camera stays cleanly inside walls/pylons
        const rFocus = Math.hypot(fx, fz);
        const ix = rFocus > 0.2 ? -fx / rFocus : 0.45;
        const iz = rFocus > 0.2 ? -fz / rFocus : 0.89;
        // Perpendicular offset for dramatic 3/4 diagonal framing
        const px = -iz;
        const pz = ix;
        camPosTarget.set(
          fx + ix * 3.1 + px * 1.4,
          fy + 2.05,
          fz + iz * 3.1 + pz * 1.4
        );
        lookTarget.set(fx, fy + 0.3, fz);
      };

      if (finishSlowMoTimer > 0 && sim.result) {
        const loser = sim.result.winner === "p1" ? sim.p2 : sim.p1;
        setInteriorCloseup(loser.x, loser.y, loser.z);
        desiredTilt = -0.10;
        targetFov = 52;
      } else if (sim.cinematicTimer > 0 && sim.cinematicFocus) {
        const focus =
          sim.cinematicFocus === "p1"
            ? sim.p1
            : sim.cinematicFocus === "p2"
            ? sim.p2
            : { x: midX, y: 0.5, z: midZ };
        setInteriorCloseup(focus.x, focus.y, focus.z);
        desiredTilt = -0.09;
        targetFov = 51;
      } else if (cameraModeRef.current === "worm") {
        // Clear low-angle sweep just above rim height so guard walls & pylons never block sightlines
        const angle = now * 0.00025 + orbitYawRef.current;
        const lowRadius = stadium.dishRadius + 0.75;
        const lowHeight = stadium.bowlDepth + stadium.rimHeight + 1.15;
        camPosTarget.set(Math.cos(angle) * lowRadius, lowHeight, Math.sin(angle) * lowRadius);
        lookTarget.set(midX * 0.55, 0.45, midZ * 0.55);
        desiredTilt = Math.sin(now * 0.0012) * 0.065;
        targetFov = 50;
      } else if (cameraModeRef.current === "top") {
        // True overhead arena view scaled to fit entire circular bowl neatly between HUD bars
        const topHeight = stadium.dishRadius * 2.65;
        camPosTarget.set(Math.sin(orbitYawRef.current) * 1.35, topHeight, Math.cos(orbitYawRef.current) * 1.35);
        lookTarget.set(0, 0.25, 0);
        targetFov = 46;
      } else if (cameraModeRef.current === "orbit") {
        // Spherical 360-degree turntable with yaw + pitch dragging centered on stadium
        const rOrbit = stadium.dishRadius * 1.95;
        const yaw = orbitYawRef.current;
        const pitch = orbitPitchRef.current;
        camPosTarget.set(
          Math.sin(yaw) * Math.cos(pitch) * rOrbit,
          Math.sin(pitch) * rOrbit + 0.6,
          Math.cos(yaw) * Math.cos(pitch) * rOrbit
        );
        lookTarget.set(0, 0.35, 0);
      } else {
        // Balanced Pro Broadcast Action Camera (clean spherical orbit + full dish visibility between HUD bars)
        const distBlades = Math.hypot(sim.p1.x - sim.p2.x, sim.p1.z - sim.p2.z);
        const rAction = Math.max(
          stadium.dishRadius * 1.65,
          Math.min(stadium.dishRadius * 2.15, stadium.dishRadius * 1.62 + distBlades * 0.32)
        );
        const yaw = orbitYawRef.current;
        const pitch = 0.62;
        camPosTarget.set(
          Math.sin(yaw) * Math.cos(pitch) * rAction,
          Math.sin(pitch) * rAction + 0.5,
          Math.cos(yaw) * Math.cos(pitch) * rAction
        );
        if (peakVel > 7.5) targetFov = 50;
      }

      if (fovKickTimer > 0) {
        fovKickTimer = Math.max(0, fovKickTimer - rawDt);
        targetFov += 4.2 * (fovKickTimer / 0.16);
      }

      const camSmooth = 1 - Math.exp(-7.5 * rawDt);
      camera.position.lerp(camPosTarget, camSmooth);
      if (Math.abs(targetFov - camera.fov) > 0.02) {
        camera.fov += (targetFov - camera.fov) * (1 - Math.exp(-6 * rawDt));
        camera.updateProjectionMatrix();
      }

      if (shakeIntensity > 0.005) {
        camera.position.x += (Math.random() - 0.5) * shakeIntensity;
        camera.position.y += (Math.random() - 0.5) * shakeIntensity;
        shakeIntensity *= 0.86;
      }
      camera.lookAt(lookTarget);
      camera.rotation.z += (desiredTilt - camera.rotation.z) * (1 - Math.exp(-7 * rawDt));
      camera.updateMatrixWorld();

      // GPU-composited floating overhead YOU / ENEMY badges (zero layout reflow!)
      const { w: vpW, h: vpH } = containerSizeRef.current;
      const projectTag = (el: HTMLDivElement | null, state: ArenaSimulation["p1"]) => {
        if (!el) return;
        if (state.ringOut || state.bursted) {
          el.style.opacity = "0";
          return;
        }
        projVec.set(state.x, state.y + 0.98, state.z);
        projVec.project(camera);
        if (projVec.z > 1) {
          el.style.opacity = "0";
          return;
        }
        const xPx = (projVec.x * 0.5 + 0.5) * vpW;
        const yPx = (-projVec.y * 0.5 + 0.5) * vpH;
        el.style.opacity = "1";
        el.style.transform = `translate3d(${xPx.toFixed(1)}px, ${yPx.toFixed(1)}px, 0) translate(-50%, -100%)`;
      };
      projectTag(p1TagRef.current, sim.p1);
      projectTag(p2TagRef.current, sim.p2);

      // Update HUD directly via DOM refs at 20Hz (ZERO React re-renders during live battle!)
      hudAccum += rawDt;
      if (hudAccum >= 0.05) {
        hudAccum = 0;
        const p1Rpm = Math.round(sim.p1.rpm);
        const p2Rpm = Math.round(sim.p2.rpm);
        const p1Burst = Math.round((sim.p1.burstHp / sim.p1.maxBurstHp) * 100);
        const p2Burst = Math.round((sim.p2.burstHp / sim.p2.maxBurstHp) * 100);
        const p1Eng = Math.round(sim.p1.energy);
        const p2Eng = Math.round(sim.p2.energy);

        if (p1RpmTextRef.current) p1RpmTextRef.current.textContent = `${p1Rpm} RPM`;
        if (p1RpmBarRef.current) p1RpmBarRef.current.style.width = `${Math.min(100, (p1Rpm / 4100) * 100).toFixed(1)}%`;
        if (p1BurstTextRef.current) p1BurstTextRef.current.textContent = `${p1Burst}%`;
        if (p1BurstBarRef.current) {
          p1BurstBarRef.current.style.width = `${p1Burst}%`;
          p1BurstBarRef.current.style.backgroundColor = p1Burst < 35 ? "#f43f5e" : "#34d399";
        }
        if (p1EnergyTextRef.current) p1EnergyTextRef.current.textContent = `${p1Eng}%`;
        if (p1EnergyBarRef.current) p1EnergyBarRef.current.style.width = `${p1Eng}%`;
        if (p1SpecialBtnRef.current) {
          const ready = p1Eng >= 100;
          p1SpecialBtnRef.current.disabled = !ready;
          p1SpecialBtnRef.current.dataset.ready = ready ? "true" : "false";
        }

        if (p2RpmTextRef.current) p2RpmTextRef.current.textContent = `${p2Rpm} RPM`;
        if (p2RpmBarRef.current) p2RpmBarRef.current.style.width = `${Math.min(100, (p2Rpm / 4100) * 100).toFixed(1)}%`;
        if (p2BurstTextRef.current) p2BurstTextRef.current.textContent = `${p2Burst}%`;
        if (p2BurstBarRef.current) {
          p2BurstBarRef.current.style.width = `${p2Burst}%`;
          p2BurstBarRef.current.style.backgroundColor = p2Burst < 35 ? "#f43f5e" : "#34d399";
        }
        if (p2EnergyTextRef.current) p2EnergyTextRef.current.textContent = `${p2Eng}%`;
        if (p2EnergyBarRef.current) p2EnergyBarRef.current.style.width = `${p2Eng}%`;
        if (p2SpecialBtnRef.current) {
          const ready2 = p2Eng >= 100;
          p2SpecialBtnRef.current.disabled = !ready2;
          p2SpecialBtnRef.current.dataset.ready = ready2 ? "true" : "false";
        }

        if (clockTimeRef.current) clockTimeRef.current.textContent = `${sim.elapsed.toFixed(1)}s`;
        if (clockMetaRef.current) clockMetaRef.current.textContent = `BATTLE TIME · ${sim.clashCount} CLASHES`;

        if (onTelemetryRef.current) {
          onTelemetryRef.current({
            elapsed: +sim.elapsed.toFixed(1),
            p1Rpm,
            p2Rpm,
            p1BurstPct: p1Burst,
            p2BurstPct: p2Burst,
            p1Energy: p1Eng,
            p2Energy: p2Eng,
            p1Pos: {
              x: +sim.p1.x.toFixed(2),
              y: +sim.p1.y.toFixed(2),
              z: +sim.p1.z.toFixed(2),
              speed: +Math.hypot(sim.p1.vx, sim.p1.vz).toFixed(2),
            },
            p2Pos: {
              x: +sim.p2.x.toFixed(2),
              y: +sim.p2.y.toFixed(2),
              z: +sim.p2.z.toFixed(2),
              speed: +Math.hypot(sim.p2.vx, sim.p2.vz).toFixed(2),
            },
            clashCount: sim.clashCount,
            maxImpactForce: sim.maxImpactForce,
          });
        }
      }

      composer.render();
    };

    animId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(animId);
      if (flashResetTimer) window.clearTimeout(flashResetTimer);
      if (speedLinesResetTimer) window.clearTimeout(speedLinesResetTimer);
      if (slowMoBadgeResetTimer) window.clearTimeout(slowMoBadgeResetTimer);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("resize", onResize);
      p1Rig.dispose();
      p2Rig.dispose();
      builtStadium.dispose();
      p1TrailMesh.geometry.dispose();
      (p1TrailMesh.material as THREE.Material).dispose();
      p2TrailMesh.geometry.dispose();
      (p2TrailMesh.material as THREE.Material).dispose();
      allPools.forEach((s) => (s.mesh.material as THREE.Material).dispose());
      moteGeo.dispose();
      moteMat.dispose();
      sparkGeo.dispose();
      dustGeo.dispose();
      inkGeo.dispose();
      debrisGeo.dispose();
      scorchGeo.dispose();
      ringGeo.dispose();
      slashGeo.dispose();
      domeGeo.dispose();
      boltGeo.dispose();
      afterimagePass.dispose();
      ue5GradePass.dispose();
      renderer.dispose();
    };
  }, [stadium, p1Build, p2Build]);

  const p1Layer = getLayerById(p1Build.layerId);
  const p2Layer = getLayerById(p2Build.layerId);

  return (
    <div className="relative w-full h-[570px] lg:h-[640px] rounded-2xl overflow-hidden border border-cyan-500/25 bg-[#03060f] shadow-[0_0_40px_rgba(0,0,0,0.7)] select-none">
      {/* Three.js Canvas Mount */}
      <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {/* Screen-Projected Floating Overhead Ownership Pointers (Sleek Anime Micro-Tags) */}
      <div
        ref={p1TagRef}
        className="pointer-events-none absolute left-0 top-0 will-change-transform flex flex-col items-center"
        style={{ transform: "translate3d(320px, 260px, 0) translate(-50%, -100%)" }}
      >
        <div className="px-2 py-0.5 -skew-x-6 bg-cyan-400 text-slate-950 font-display font-black text-[10px] tracking-wider uppercase shadow-[0_0_10px_rgba(34,211,238,0.65)] border border-white/60 whitespace-nowrap">
          <span className="inline-block skew-x-6">YOU · {p1Name}</span>
        </div>
        <div className="w-0 h-0 border-l-[5px] border-r-[5px] border-t-[6px] border-l-transparent border-r-transparent border-t-cyan-400" />
      </div>

      <div
        ref={p2TagRef}
        className="pointer-events-none absolute left-0 top-0 will-change-transform flex flex-col items-center"
        style={{ transform: "translate3d(620px, 260px, 0) translate(-50%, -100%)" }}
      >
        <div className="px-2 py-0.5 -skew-x-6 bg-rose-600 text-white font-display font-black text-[10px] tracking-wider uppercase shadow-[0_0_10px_rgba(244,63,94,0.65)] border border-white/40 whitespace-nowrap">
          <span className="inline-block skew-x-6">{p2Mode === "local_p2" ? "P2" : "ENEMY"} · {p2Name}</span>
        </div>
        <div className="w-0 h-0 border-l-[5px] border-r-[5px] border-t-[6px] border-l-transparent border-r-transparent border-t-rose-500" />
      </div>

      {/* Screen-Space Impact / Awakening Vignette Flash (Ref-driven, zero React re-render) */}
      <div
        ref={flashOverlayRef}
        className="pointer-events-none absolute inset-0 transition-opacity duration-200"
        style={{ opacity: 0 }}
      />

      {/* Anime Spirit Awakening Cutscene Cut-In (Matched by Top & Beast Nature) */}
      {cutscene && (
        <div className="pointer-events-none absolute inset-0 z-30 bg-slate-950/75">
          {/* Cinema Letterbox Bars */}
          <div className="absolute top-0 left-0 right-0 h-10 bg-black/90" />
          <div className="absolute bottom-0 left-0 right-0 h-10 bg-black/90" />

          {/* Diagonal Spirit Awakening Cut-In Strip */}
          <div
            className="animate-cutscene-bar absolute top-1/2 left-[-6%] right-[-6%] h-[54%] overflow-hidden border-y-4 shadow-[0_0_50px_rgba(0,0,0,0.9)]"
            style={{
              borderColor: cutscene.accentColor,
              boxShadow: `0 0 42px ${cutscene.accentColor}`,
            }}
          >
            <img
              src={cutscene.image}
              alt={cutscene.bladeName}
              className="w-full h-full object-cover animate-cutscene-art"
            />
            <div
              className="absolute inset-0"
              style={{
                background:
                  "linear-gradient(90deg, rgba(2,6,23,0.92) 0%, rgba(2,6,23,0.45) 44%, rgba(2,6,23,0.15) 100%)",
              }}
            />

            {/* Cutscene Typography Overlay */}
            <div className="absolute inset-0 flex flex-col justify-center px-10 md:px-16">
              <div className="flex items-center gap-2 mb-1.5">
                <span
                  className="px-2.5 py-0.5 rounded text-[11px] font-display font-black uppercase tracking-widest text-slate-950"
                  style={{ backgroundColor: cutscene.accentColor }}
                >
                  {cutscene.owner === "p1" ? "PLAYER 1 · SPIRIT AWAKENING" : "ENEMY · SPIRIT AWAKENING"}
                </span>
                <span className="text-xs font-bold uppercase tracking-widest text-slate-300">
                  {cutscene.ownerName}
                </span>
              </div>

              <div className="text-xs md:text-sm font-display font-bold uppercase tracking-[0.22em] text-amber-300">
                {cutscene.elementLabel} · {cutscene.bladeName}
              </div>

              <div
                className="font-display text-3xl md:text-5xl font-black italic uppercase tracking-wider text-white drop-shadow-[0_4px_18px_rgba(0,0,0,0.95)] mt-0.5"
                style={{ textShadow: `0 0 24px ${cutscene.accentColor}` }}
              >
                {cutscene.specialName}!
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Slow-Motion Cinematic Indicator Badge (Ref-driven) */}
      <div
        ref={slowMoOverlayRef}
        className="pointer-events-none absolute bottom-20 left-1/2 -translate-x-1/2 px-4 py-1 rounded-full bg-amber-500/90 text-slate-950 font-display font-black text-xs tracking-widest uppercase shadow-[0_0_25px_rgba(251,191,36,0.75)] transition-opacity duration-150"
        style={{ opacity: 0 }}
      />

      {/* Anime Radial Speed-Lines Overlay on Dashes & Awakenings (Ref-driven) */}
      <div
        ref={speedLinesOverlayRef}
        className="pointer-events-none absolute inset-0 animate-speed-lines transition-opacity duration-150"
        style={{
          opacity: 0,
          background:
            "repeating-conic-gradient(from 0deg, rgba(56,189,248,0.18) 0deg 2deg, transparent 2deg 11deg)",
          maskImage: "radial-gradient(circle, transparent 34%, black 75%)",
          WebkitMaskImage: "radial-gradient(circle, transparent 34%, black 75%)",
        }}
      />

      {/* TOP ANIME VS BROADCAST HUD (Compact wing cards keeping stadium top view clear) */}
      <div className="pointer-events-none absolute top-2.5 left-2.5 right-2.5 flex items-start justify-between gap-2">
        {/* P1 Left Wing */}
        <div className="w-[36%] max-w-[310px] hud-wing-left bg-slate-950/92 border-l-4 border-y border-r border-cyan-400/50 px-3 py-2 shadow-lg">
          <div className="flex items-center justify-between text-[11px] mb-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: p1Layer.primaryColor }}
              />
              <span className="font-display font-black tracking-wider text-white uppercase truncate">
                {p1Name}
              </span>
              <span className="px-1 py-0.2 rounded text-[9px] font-bold bg-cyan-500/20 text-cyan-300 shrink-0">
                {p1Layer.bladeClass}
              </span>
            </div>
            <span ref={p1RpmTextRef} className="font-mono-tech font-bold text-cyan-300 ml-2 shrink-0">
              {hud.p1Rpm} RPM
            </span>
          </div>

          <div className="h-2 w-full bg-slate-800/90 overflow-hidden mb-1.5 rounded-sm">
            <div
              ref={p1RpmBarRef}
              className="h-full bg-gradient-to-r from-cyan-500 to-sky-300"
              style={{ width: `${Math.min(100, (hud.p1Rpm / 4100) * 100)}%` }}
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5 text-[9px]">
            <div>
              <div className="flex justify-between text-slate-400 mb-0.5 font-semibold">
                <span>BURST</span>
                <span ref={p1BurstTextRef} className="font-mono-tech text-emerald-300">
                  {hud.p1BurstPct}%
                </span>
              </div>
              <div className="h-1 rounded-full bg-slate-800 overflow-hidden">
                <div
                  ref={p1BurstBarRef}
                  className="h-full"
                  style={{ width: `${hud.p1BurstPct}%`, backgroundColor: "#34d399" }}
                />
              </div>
            </div>
            <div>
              <div className="flex justify-between text-slate-400 mb-0.5 font-semibold">
                <span>SPIRIT [E]</span>
                <span ref={p1EnergyTextRef} className="font-mono-tech text-amber-300">
                  {hud.p1Energy}%
                </span>
              </div>
              <div className="h-1 rounded-full bg-slate-800 overflow-hidden">
                <div
                  ref={p1EnergyBarRef}
                  className="h-full bg-amber-400"
                  style={{ width: `${hud.p1Energy}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Center Compact Clock & Camera Switcher */}
        <div className="pointer-events-auto flex flex-col items-center gap-1">
          <div className="px-4 py-1 hud-chamfer bg-slate-950/94 border border-slate-700/90 text-center shadow-lg">
            <div ref={clockMetaRef} className="text-[8px] uppercase tracking-[0.2em] text-cyan-300/80 font-bold">
              BATTLE TIME · {hud.clashCount} CLASHES
            </div>
            <div ref={clockTimeRef} className="font-display text-lg font-black italic text-white leading-tight">
              {hud.elapsed.toFixed(1)}s
            </div>
          </div>
          <div className="flex items-center gap-0.5 bg-slate-950/90 border border-slate-800 rounded-md p-0.5">
            {(["action", "worm", "top", "orbit"] as CameraMode[]).map((cam) => (
              <button
                key={cam}
                onClick={() => setCameraMode(cam)}
                title={`Camera: ${cam}`}
                className={`px-2 py-0.5 rounded text-[9px] font-display font-bold uppercase transition cursor-pointer ${
                  cameraMode === cam
                    ? "bg-cyan-400 text-slate-950"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                {cam === "worm" ? "Low-Cam" : cam}
              </button>
            ))}
          </div>
        </div>

        {/* P2 Right Wing */}
        <div className="w-[36%] max-w-[310px] hud-wing-right bg-slate-950/92 border-r-4 border-y border-l border-rose-500/50 px-3 py-2 shadow-lg">
          <div className="flex items-center justify-between text-[11px] mb-1">
            <span ref={p2RpmTextRef} className="font-mono-tech font-bold text-rose-300 mr-2 shrink-0">
              {hud.p2Rpm} RPM
            </span>
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="px-1 py-0.2 rounded text-[9px] font-bold bg-rose-500/20 text-rose-300 shrink-0">
                {p2Layer.bladeClass}
              </span>
              <span className="font-display font-black tracking-wider text-white uppercase truncate">
                {p2Name}
              </span>
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: p2Layer.primaryColor }}
              />
            </div>
          </div>

          <div className="h-2 w-full bg-slate-800/90 overflow-hidden mb-1.5 rounded-sm">
            <div
              ref={p2RpmBarRef}
              className="h-full bg-gradient-to-r from-rose-500 to-orange-400 ml-auto"
              style={{ width: `${Math.min(100, (hud.p2Rpm / 4100) * 100)}%` }}
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5 text-[9px]">
            <div>
              <div className="flex justify-between text-slate-400 mb-0.5 font-semibold">
                <span>BURST</span>
                <span ref={p2BurstTextRef} className="font-mono-tech text-emerald-300">
                  {hud.p2BurstPct}%
                </span>
              </div>
              <div className="h-1 rounded-full bg-slate-800 overflow-hidden">
                <div
                  ref={p2BurstBarRef}
                  className="h-full"
                  style={{ width: `${hud.p2BurstPct}%`, backgroundColor: "#34d399" }}
                />
              </div>
            </div>
            <div>
              <div className="flex justify-between text-slate-400 mb-0.5 font-semibold">
                <span>SPIRIT</span>
                <span ref={p2EnergyTextRef} className="font-mono-tech text-amber-300">
                  {hud.p2Energy}%
                </span>
              </div>
              <div className="h-1 rounded-full bg-slate-800 overflow-hidden">
                <div
                  ref={p2EnergyBarRef}
                  className="h-full bg-amber-400"
                  style={{ width: `${hud.p2Energy}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Countdown Callout */}
      {countdownText && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="animate-clash-banner font-display text-6xl md:text-7xl font-black italic tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-cyan-300 via-white to-amber-300 drop-shadow-[0_0_28px_rgba(34,211,238,0.8)]">
            {countdownText}
          </div>
        </div>
      )}

      {/* Special / Burst Dramatic Banner */}
      {bannerText && (
        <div className="pointer-events-none absolute top-28 left-1/2 -translate-x-1/2">
          <div className="animate-clash-banner px-8 py-2 rounded-xl bg-gradient-to-r from-cyan-600/90 via-blue-600/90 to-amber-500/90 border border-white/50 shadow-[0_0_35px_rgba(56,189,248,0.75)]">
            <span className="font-display text-2xl font-black tracking-widest italic text-white uppercase">
              {bannerText}
            </span>
          </div>
        </div>
      )}

      {/* PRE-LAUNCH INTERACTIVE LAUNCHER CONTROLS (Tidy compact AAA strips) */}
      {phase === "prelaunch" && (
        <div className="absolute bottom-3 left-3 right-3 flex flex-col md:flex-row items-stretch md:items-end justify-between gap-3">
          {/* P1 Launch Tuner */}
          <div className="w-full md:w-[270px] hud-chamfer bg-slate-950/94 border border-cyan-500/40 px-3 py-2.5 shadow-xl">
            <div className="flex items-center justify-between mb-1.5">
              <span className="font-display font-bold text-[10px] tracking-widest text-cyan-300 uppercase">
                P1 Ripcord Setup
              </span>
              <div className="flex gap-1">
                {(["cw", "ccw"] as const).map((dir) => (
                  <button
                    key={dir}
                    onClick={() => setP1Launch((l) => ({ ...l, spinDir: dir }))}
                    className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase cursor-pointer ${
                      p1Launch.spinDir === dir
                        ? "bg-cyan-400 text-slate-950"
                        : "bg-slate-800 text-slate-300"
                    }`}
                  >
                    {dir === "cw" ? "CW ↻" : "CCW ↺"}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5 text-[11px]">
              <div>
                <div className="flex justify-between text-slate-300">
                  <span>Power</span>
                  <span className="font-mono-tech text-cyan-300 font-bold">{p1Launch.power}%</span>
                </div>
                <input
                  type="range"
                  min={40}
                  max={100}
                  value={p1Launch.power}
                  onChange={(e) => setP1Launch((l) => ({ ...l, power: Number(e.target.value) }))}
                  className="w-full accent-cyan-400 h-1.5"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <div className="flex justify-between text-slate-300">
                    <span>Angle</span>
                    <span className="font-mono-tech text-cyan-300">{p1Launch.angleDeg}°</span>
                  </div>
                  <input
                    type="range"
                    min={-50}
                    max={50}
                    value={p1Launch.angleDeg}
                    onChange={(e) => setP1Launch((l) => ({ ...l, angleDeg: Number(e.target.value) }))}
                    className="w-full accent-cyan-400 h-1.5"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-slate-300">
                    <span>Offset</span>
                    <span className="font-mono-tech text-cyan-300">{p1Launch.dropRadius.toFixed(1)}m</span>
                  </div>
                  <input
                    type="range"
                    min={1.8}
                    max={4.5}
                    step={0.1}
                    value={p1Launch.dropRadius}
                    onChange={(e) => setP1Launch((l) => ({ ...l, dropRadius: Number(e.target.value) }))}
                    className="w-full accent-cyan-400 h-1.5"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Center Slanted Anime Launch Trigger Button */}
          <div className="flex flex-col items-center gap-1.5">
            <button
              onClick={startLaunchSequence}
              className="animate-pulse-glow -skew-x-10 px-8 py-3 rounded-lg bg-gradient-to-r from-cyan-400 via-sky-300 to-blue-500 hover:from-cyan-300 hover:to-blue-400 text-slate-950 font-display font-black text-lg tracking-widest uppercase transition transform hover:scale-[1.03] active:scale-[0.98] shadow-2xl border border-white/60 cursor-pointer"
            >
              <span className="inline-block skew-x-10">3 · 2 · 1 · LET IT RIP!</span>
            </button>
            <span className="text-[10px] font-mono-tech text-slate-300 bg-slate-950/90 px-3 py-0.5 rounded-full border border-slate-800">
              ARROWS Move · SPACE Jump · X Dash · SPACE+X Jump-Dash · E Spirit{p2Mode === "local_p2" ? " | P2: WASD Move · F Jump · G Dash · R Ult" : ""}
            </span>
          </div>

          {/* P2 Local Launch Setup (shown in Local PvP) */}
          {p2Mode === "local_p2" ? (
            <div className="w-full md:w-[300px] rounded-xl bg-slate-950/94 border border-rose-500/40 p-3.5 shadow-xl">
              <div className="flex items-center justify-between mb-2">
                <span className="font-display font-bold text-xs tracking-wider text-rose-300 uppercase">
                  P2 Launcher Setup
                </span>
                <div className="flex gap-1">
                  {(["cw", "ccw"] as const).map((dir) => (
                    <button
                      key={dir}
                      onClick={() => setP2Launch((l) => ({ ...l, spinDir: dir }))}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                        p2Launch.spinDir === dir
                          ? "bg-rose-400 text-slate-950"
                          : "bg-slate-800 text-slate-300"
                      }`}
                    >
                      {dir.toUpperCase()}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-2 text-xs">
                <div>
                  <div className="flex justify-between text-slate-300 mb-0.5">
                    <span>P2 Launch Power</span>
                    <span className="font-mono-tech text-rose-300 font-bold">{p2Launch.power}%</span>
                  </div>
                  <input
                    type="range"
                    min={40}
                    max={100}
                    value={p2Launch.power}
                    onChange={(e) => setP2Launch((l) => ({ ...l, power: Number(e.target.value) }))}
                    className="w-full accent-rose-400"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-slate-300 mb-0.5">
                    <span>P2 Bank Angle</span>
                    <span className="font-mono-tech text-rose-300">{p2Launch.angleDeg}°</span>
                  </div>
                  <input
                    type="range"
                    min={-50}
                    max={50}
                    value={p2Launch.angleDeg}
                    onChange={(e) => setP2Launch((l) => ({ ...l, angleDeg: Number(e.target.value) }))}
                    className="w-full accent-rose-400"
                  />
                </div>
              </div>
            </div>
          ) : (
            <div className="hidden md:flex items-center gap-2 rounded-xl bg-slate-950/75 border border-slate-800 px-4 py-2.5 text-xs text-slate-300">
              <Camera className="w-4 h-4 text-cyan-400" />
              <span>Drag arena to rotate view · {stadium.name}</span>
            </div>
          )}
        </div>
      )}

      {/* LIVE BATTLE ACTION BUTTONS */}
      {phase === "battling" && (
        <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between pointer-events-none">
          <div className="pointer-events-auto flex flex-wrap items-center gap-2">
            <button
              onClick={() => triggerManualJump("p1")}
              className="px-3.5 py-2.5 rounded-xl bg-slate-900/90 hover:bg-emerald-500/25 border border-emerald-400/50 text-emerald-200 font-display font-bold text-xs tracking-wider uppercase transition cursor-pointer"
            >
              JUMP [SPACE]
            </button>
            <button
              onClick={() => triggerManualDash("p1")}
              className="px-3.5 py-2.5 rounded-xl bg-slate-900/90 hover:bg-cyan-500/25 border border-cyan-400/50 text-cyan-200 font-display font-bold text-xs tracking-wider uppercase flex items-center gap-1.5 transition cursor-pointer"
            >
              <Zap className="w-4 h-4 text-cyan-400" /> X-DASH [X]
            </button>
            <button
              onClick={() => triggerManualJumpDash("p1")}
              className="px-3.5 py-2.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-300/70 text-white font-display font-black text-xs tracking-wider uppercase transition cursor-pointer"
            >
              JUMP+DASH [SPACE+X]
            </button>
            <button
              ref={p1SpecialBtnRef}
              onClick={() => triggerManualSpecial("p1")}
              disabled
              data-ready="false"
              className="px-4 py-2.5 rounded-xl font-display font-bold text-xs tracking-wider uppercase flex items-center gap-1.5 transition bg-slate-900/90 border border-slate-700 text-slate-500 cursor-not-allowed data-[ready=true]:bg-gradient-to-r data-[ready=true]:from-amber-400 data-[ready=true]:to-orange-500 data-[ready=true]:text-slate-950 data-[ready=true]:border-amber-300 data-[ready=true]:shadow-[0_0_25px_rgba(251,191,36,0.7)] data-[ready=true]:cursor-pointer"
            >
              <Flame className="w-4 h-4" /> {p1Layer.specialName} [E]
            </button>
          </div>

          <div className="pointer-events-auto flex items-center gap-2">
            {p2Mode === "local_p2" && (
              <>
                <button
                  onClick={() => triggerManualJump("p2")}
                  className="px-3 py-2.5 rounded-xl bg-slate-900/90 hover:bg-rose-500/25 border border-rose-400/50 text-rose-200 font-display font-bold text-xs uppercase cursor-pointer"
                >
                  P2 Jump [F]
                </button>
                <button
                  onClick={() => triggerManualDash("p2")}
                  className="px-3 py-2.5 rounded-xl bg-slate-900/90 hover:bg-rose-500/25 border border-rose-400/50 text-rose-200 font-display font-bold text-xs uppercase cursor-pointer"
                >
                  P2 Dash [G]
                </button>
                <button
                  ref={p2SpecialBtnRef}
                  onClick={() => triggerManualSpecial("p2")}
                  disabled
                  data-ready="false"
                  className="px-3.5 py-2.5 rounded-xl font-display font-bold text-xs uppercase bg-slate-900/90 border border-slate-700 text-slate-500 data-[ready=true]:bg-rose-500 data-[ready=true]:text-white data-[ready=true]:cursor-pointer"
                >
                  P2 Ult [R]
                </button>
              </>
            )}
            {onExitArena && (
              <button
                onClick={onExitArena}
                className="px-3 py-2 rounded-xl bg-slate-950/85 hover:bg-slate-800 border border-slate-700 text-xs text-slate-300 cursor-pointer"
              >
                End Match
              </button>
            )}
          </div>
        </div>
      )}

      {/* MATCH RESULT OVERLAY (AAA Anime Broadcast Modal) */}
      {phase === "finished" && result && (
        <div className="absolute inset-0 bg-slate-950/80 flex items-center justify-center p-4">
          <div className="w-full max-w-md hud-chamfer bg-slate-900/98 border-2 border-cyan-400/50 p-6 text-center shadow-[0_0_60px_rgba(34,211,238,0.24)]">
            <div className="inline-flex items-center gap-2 px-3 py-1 -skew-x-6 bg-amber-400 text-slate-950 text-[11px] font-display font-black tracking-widest uppercase mb-3">
              <Trophy className="w-3.5 h-3.5 skew-x-6" />
              <span className="skew-x-6">{result.finishType.replace("_", " ")}</span>
            </div>
            <h2 className="font-display text-3xl font-black italic tracking-wide text-white uppercase mb-1">
              {result.winner === "p1"
                ? `${p1Name} WINS!`
                : result.winner === "p2"
                ? `${p2Name} WINS!`
                : "DOUBLE DRAW!"}
            </h2>
            <p className="text-xs text-slate-400 mb-4">
              {result.finishType === "BURST_FINISH"
                ? "Blade lock shattered cleanly on high-energy impact!"
                : result.finishType === "RING_OUT"
                ? "Launched out of the stadium boundary pocket!"
                : "Outlasted opponent rotational stamina in the bowl!"}
            </p>

            <div className="grid grid-cols-3 gap-2 hud-chamfer bg-slate-950 border border-slate-800 p-3 mb-5 text-xs">
              <div>
                <div className="text-slate-400 text-[9px] uppercase tracking-wider">Duration</div>
                <div className="font-mono-tech font-bold text-white text-sm">{result.durationSec}s</div>
              </div>
              <div>
                <div className="text-slate-400 text-[9px] uppercase tracking-wider">Clashes</div>
                <div className="font-mono-tech font-bold text-cyan-300 text-sm">{result.clashCount}</div>
              </div>
              <div>
                <div className="text-slate-400 text-[9px] uppercase tracking-wider">Peak Impact</div>
                <div className="font-mono-tech font-bold text-amber-300 text-sm">{result.maxImpactForce} N</div>
              </div>
            </div>

            <div className="flex items-center justify-center gap-3">
              {onRematch && (
                <button
                  onClick={onRematch}
                  className="px-6 py-2.5 -skew-x-6 bg-gradient-to-r from-cyan-400 to-blue-500 hover:from-cyan-300 hover:to-blue-400 text-slate-950 font-display font-black text-sm tracking-wider uppercase flex items-center gap-2 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4 skew-x-6" />
                  <span className="skew-x-6">Rematch</span>
                </button>
              )}
              {onExitArena && (
                <button
                  onClick={onExitArena}
                  className="px-6 py-2.5 -skew-x-6 bg-slate-800 hover:bg-slate-700 text-slate-200 font-display font-bold text-sm tracking-wider uppercase cursor-pointer"
                >
                  <span className="inline-block skew-x-6">Continue</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
