import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { AfterimagePass } from "three/examples/jsm/postprocessing/AfterimagePass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import {
  createArenaLightProbe,
  getCyberEnvironment,
  getEnergyCrackTexture,
  getEnergyRibbonTexture,
} from "@/engine/ArenaEnvironment";
import {
  BladeBuild,
  ComboMoveKind,
  ControlBindings,
  ControlSettings,
  LaunchParams,
  MatchResultSummary,
  StadiumConfig,
  UpgradeLevels,
} from "@/types/game";
import { loadControlSettings, saveControlSettings } from "@/store/gameState";
import { resolveAssetUrl } from "@/config/assets";
import { getBladeCombatConfig, getBladeMoveSet, getLayerById } from "@/data/partsCatalog";
import {
  ArenaSimulation,
  BLADE_COLLISION_RADIUS,
  ControlInput,
  TopActionType,
  advanceHitStop,
  computeAiInput,
  createInitialSimulation,
  getDishHeight,
  stepSimulation,
} from "@/engine/BattlePhysics";
import { CFG as CLASH_CFG } from "@/engine/clash.mjs";
import { Blade3DRig, createBlade3DRig, preloadAllBladeModels, renderBladePortrait } from "@/engine/BladeModel3D";
import { createBeastSpiritRig, createSummoningCircleRig, getBladeVfxTheme, preloadAllBeastModels } from "@/engine/BeastSpiritVFX";
import { buildStadiumMesh } from "@/engine/StadiumBuilder3D";
import { createSharedVfxSystem } from "@/engine/VfxSystem3D";
import { createBattleVFX } from "@/engine/battle-vfx.mjs";
import { BATTLE_CONFIG } from "@/engine/battleConfig";
import { BALANCE_CONFIG } from "@/config/balanceConfig";
import { getDataMove, resolveMoveBannerArt } from "@/engine/moveEngine";
import {
  DEFAULT_CONTROL_SETTINGS,
  InputMode,
  JoystickVisualState,
  UnifiedInputState,
  detectInitialInputMode,
  formatKeyCodeLabel,
  shouldBlockPageScroll,
} from "@/engine/inputLayer";
import { soundEngine } from "@/audio/SoundEngine";
import { Camera, Flame, Maximize2, Minimize2, Pause, Play, RotateCcw, Settings, Shield, Sparkles, Trophy, Zap } from "lucide-react";

export type CameraMode = "action" | "worm" | "top" | "orbit";
export type QualityPreset = "low" | "medium" | "high";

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
  fullScreen?: boolean;
  initialLaunch?: LaunchParams;
  autoStart?: boolean;
  hideBuiltInResults?: boolean;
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
  fullScreen = false,
  initialLaunch,
  autoStart = false,
  hideBuiltInResults = false,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const p1TagRef = useRef<HTMLDivElement | null>(null);
  const p2TagRef = useRef<HTMLDivElement | null>(null);
  const p2TagLabelRef = useRef<HTMLSpanElement | null>(null);
  const p2TagArrowRef = useRef<HTMLDivElement | null>(null);
  const p1MoveTagRef = useRef<HTMLSpanElement | null>(null);
  const p2MoveTagRef = useRef<HTMLSpanElement | null>(null);
  const critTagRef = useRef<HTMLDivElement | null>(null);
  const flashOverlayRef = useRef<HTMLDivElement | null>(null);
  const speedLinesOverlayRef = useRef<HTMLDivElement | null>(null);
  const slowMoOverlayRef = useRef<HTMLDivElement | null>(null);
  const clashLockBoxRef = useRef<HTMLDivElement | null>(null);
  const clashLockMarkerRef = useRef<HTMLDivElement | null>(null);
  const clashLockZoneRef = useRef<HTMLDivElement | null>(null);
  const clashLockMetaRef = useRef<HTMLDivElement | null>(null);
  const bannerBoxRef = useRef<HTMLDivElement | null>(null);
  const bannerTextRef = useRef<HTMLSpanElement | null>(null);

  // Direct HUD DOM refs (zero React re-renders during 60fps battle)
  const p1RpmTextRef = useRef<HTMLSpanElement | null>(null);
  const p1RpmBarRef = useRef<HTMLDivElement | null>(null);
  const p1BurstTextRef = useRef<HTMLSpanElement | null>(null);
  const p1BurstBarRef = useRef<HTMLDivElement | null>(null);
  const p1PipsRef = useRef<HTMLDivElement | null>(null);
  const p1EnergyTextRef = useRef<HTMLSpanElement | null>(null);
  const p1EnergyBarRef = useRef<HTMLDivElement | null>(null);
  const p2RpmTextRef = useRef<HTMLSpanElement | null>(null);
  const p2RpmBarRef = useRef<HTMLDivElement | null>(null);
  const p2BurstTextRef = useRef<HTMLSpanElement | null>(null);
  const p2BurstBarRef = useRef<HTMLDivElement | null>(null);
  const p2PipsRef = useRef<HTMLDivElement | null>(null);
  const p2EnergyTextRef = useRef<HTMLSpanElement | null>(null);
  const p2EnergyBarRef = useRef<HTMLDivElement | null>(null);
  const launchTimingPosRef = useRef<number>(0.5);
  const launchTimingMarkerRef = useRef<HTMLDivElement | null>(null);
  const launchTimingZoneRef = useRef<HTMLSpanElement | null>(null);
  const clockMetaRef = useRef<HTMLDivElement | null>(null);
  const clockTimeRef = useRef<HTMLDivElement | null>(null);
  const perfBadgeRef = useRef<HTMLDivElement | null>(null);
  const p1SpecialBtnRef = useRef<HTMLButtonElement | null>(null);
  const p2SpecialBtnRef = useRef<HTMLButtonElement | null>(null);
  const p1DashBtnRef = useRef<HTMLButtonElement | null>(null);
  const p1LockBtnRef = useRef<HTMLButtonElement | null>(null);
  const p1CounterBtnRef = useRef<HTMLButtonElement | null>(null);
  const p1BuffBadgeRef = useRef<HTMLDivElement | null>(null);
  const containerSizeRef = useRef({ w: 960, h: 540 });
  const p1PortraitRef = useRef<string | null>(null);
  const p2PortraitRef = useRef<string | null>(null);

  const simRef = useRef<ArenaSimulation | null>(null);
  const resetSceneMatchRef = useRef<(() => void) | null>(null);
  const phaseRef = useRef<"prelaunch" | "countdown" | "battling" | "finished">("prelaunch");
  const cameraModeRef = useRef<CameraMode>("action");
  const qualityPresetRef = useRef<QualityPreset>("medium");
  const reducedFlashRef = useRef<boolean>(false);
  const hasViewedAwakeningRef = useRef<boolean>(false);
  const skipAwakeningRef = useRef<(() => void) | null>(null);
  const toWorldMoveRef = useRef<((nx: number, ny: number) => [number, number]) | null>(null);
  const applyQualityRef = useRef<((preset: QualityPreset) => void) | null>(null);
  const orbitYawRef = useRef<number>(0.18);
  const orbitPitchRef = useRef<number>(0.42);
  const cameraZoomRef = useRef<number>(1.0);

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
  const [paused, setPaused] = useState<boolean>(false);
  const [expandedView, setExpandedView] = useState<boolean>(false);
  const pausedRef = useRef<boolean>(false);
  const [inputMode, setInputMode] = useState<InputMode>(() => detectInitialInputMode());
  const [p1SpinDir, setP1SpinDir] = useState<"cw" | "ccw">(p1Build.spinDirection);
  const inputLayerRef = useRef<UnifiedInputState | null>(null);
  const joyVisualRef = useRef<HTMLDivElement | null>(null);
  const joyKnobRef = useRef<HTMLDivElement | null>(null);
  const touchDashBtnRef = useRef<HTMLButtonElement | null>(null);
  const touchSpBtnRef = useRef<HTMLButtonElement | null>(null);
  const touchUltBtnRef = useRef<HTMLButtonElement | null>(null);
  const touchDashLabelRef = useRef<HTMLSpanElement | null>(null);
  const touchDashFillRef = useRef<HTMLDivElement | null>(null);
  const touchDashRingRef = useRef<SVGCircleElement | null>(null);
  const touchSpFillRef = useRef<HTMLDivElement | null>(null);
  const touchSpRingRef = useRef<SVGCircleElement | null>(null);
  const touchUltFillRef = useRef<HTMLDivElement | null>(null);
  const touchUltRingRef = useRef<SVGCircleElement | null>(null);
  const modernDashBtnRef = useRef<HTMLButtonElement | null>(null);
  const modernDashLabelRef = useRef<HTMLSpanElement | null>(null);
  const modernSpBtnRef = useRef<HTMLButtonElement | null>(null);
  const modernSpFillRef = useRef<HTMLDivElement | null>(null);
  const modernUltBtnRef = useRef<HTMLButtonElement | null>(null);
  const modernUltFillRef = useRef<HTMLDivElement | null>(null);
  const [controlSettings, setControlSettings] = useState<ControlSettings>(() => loadControlSettings());
  const controlSettingsRef = useRef<ControlSettings>(controlSettings);
  controlSettingsRef.current = controlSettings;
  const [showControlsModal, setShowControlsModal] = useState<boolean>(false);
  const showControlsModalRef = useRef<boolean>(false);
  showControlsModalRef.current = showControlsModal;
  const [listeningBindKey, setListeningBindKey] = useState<keyof ControlBindings | null>(null);
  const updateControlSettings = (updater: (prev: ControlSettings) => ControlSettings) => {
    setControlSettings((prev) => {
      const next = saveControlSettings(updater(prev));
      controlSettingsRef.current = next;
      return next;
    });
  };
  useEffect(() => {
    if (!listeningBindKey) return;
    const onCapture = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === "Unidentified") return;
      updateControlSettings((prev) => ({
        ...prev,
        bindings: { ...prev.bindings, [listeningBindKey]: e.code },
      }));
      setListeningBindKey(null);
    };
    window.addEventListener("keydown", onCapture, { capture: true });
    return () => window.removeEventListener("keydown", onCapture, { capture: true });
  }, [listeningBindKey]);
  const flipSpinLastMsRef = useRef<number>(-10000);
  const triggerFlipSpinRef = useRef<() => void>(() => {});
  const togglePauseRef = useRef<() => void>(() => {});
  const triggerConfirmRef = useRef<() => void>(() => {});
  const triggerUnifiedSpecialRef = useRef<() => void>(() => {});
  const [countdownText, setCountdownText] = useState<string>("3");
  const [cameraMode, setCameraMode] = useState<CameraMode>("action");
  const [cameraLockOn, setCameraLockOn] = useState<boolean>(true);
  const cameraLockOnRef = useRef<boolean>(true);
  cameraLockOnRef.current = cameraLockOn;
  const [cameraShoulder, setCameraShoulder] = useState<0 | 1 | -1>(0);
  const cameraShoulderRef = useRef<0 | 1 | -1>(0);
  cameraShoulderRef.current = cameraShoulder;
  const [qualityPreset, setQualityPreset] = useState<QualityPreset>("medium");
  const [reducedFlash, setReducedFlash] = useState<boolean>(false);
  const [enemyMoveWarn, setEnemyMoveWarn] = useState<{ label: string; colorHex: string } | null>(null);
  const enemyWarnTimeoutRef = useRef<number | null>(null);
  const triggerEnemyMoveWarnRef = useRef<(label: string, colorHex: string) => void>(() => {});
  triggerEnemyMoveWarnRef.current = (label: string, colorHex: string) => {
    setEnemyMoveWarn({ label, colorHex });
    if (enemyWarnTimeoutRef.current) window.clearTimeout(enemyWarnTimeoutRef.current);
    enemyWarnTimeoutRef.current = window.setTimeout(() => {
      setEnemyMoveWarn(null);
    }, 900);
  };
  const [canSkipAwakening, setCanSkipAwakening] = useState<boolean>(false);
  const [showMoveSet, setShowMoveSet] = useState<boolean>(BATTLE_CONFIG.hud.moveListDefaultOpen);
  const [finishBanner, setFinishBanner] = useState<{
    finishTitle: string;
    subtitle: string;
    winnerName: string;
    scoreLine: string;
    variant: "burst" | "spin" | "ringout";
  } | null>(null);
  const [cutscene, setCutscene] = useState<{
    uid: number;
    owner: "p1" | "p2";
    badgeLabel: string;
    ownerName: string;
    bladeName: string;
    elementLabel: string;
    specialName: string;
    abilityName: string;
    abilityDesc: string;
    image: string;
    fallbackImage: string;
    tacticalTag: string;
    accentColor: string;
    durationMs: number;
  } | null>(null);
  const cutsceneTimeoutRef = useRef<number | null>(null);
  const cutscenePriorityUntilRef = useRef<number>(0);
  const cutsceneUidRef = useRef<number>(0);

  const announceCutscene = (
    opts: {
      owner: "p1" | "p2";
      badgeLabel: string;
      ownerName: string;
      bladeName: string;
      elementLabel: string;
      specialName: string;
      abilityName: string;
      abilityDesc: string;
      image?: string;
      accentColor: string;
      durationMs: number;
      exactDuration?: boolean;
      priority?: boolean;
      priorityDurationMs?: number;
    }
  ) => {
    const nowMs = performance.now();
    const clampedDuration = opts.exactDuration
      ? opts.durationMs
      : Math.min(opts.durationMs, BATTLE_CONFIG.hud.bannerDurationMs);
    if (!opts.priority && nowMs < cutscenePriorityUntilRef.current) return;
    if (opts.priority) {
      cutscenePriorityUntilRef.current = nowMs + Math.min(opts.priorityDurationMs ?? clampedDuration, clampedDuration);
    }
    if (cutsceneTimeoutRef.current) window.clearTimeout(cutsceneTimeoutRef.current);
    cutsceneUidRef.current += 1;
    const ownerBuild = opts.owner === "p1" ? p1Build : p2Build;
    const fallbackLayer = getLayerById(ownerBuild.layerId);
    const ownerCfg = getBladeCombatConfig(ownerBuild.layerId);
    const ownerModelPortrait = opts.owner === "p1" ? p1PortraitRef.current : p2PortraitRef.current;
    // Always show THIS blade's dedicated 16:9 banner first; if missing, show its own 3D model (never another blade's art)
    const bannerSrc = resolveMoveBannerArt(
      opts.image ?? ownerCfg.presentation.bannerImage,
      fallbackLayer.cutsceneImage,
      ownerModelPortrait
    );
    setCutscene({
      uid: cutsceneUidRef.current,
      owner: opts.owner,
      badgeLabel: opts.badgeLabel,
      ownerName: opts.ownerName,
      bladeName: opts.bladeName,
      elementLabel: opts.elementLabel,
      specialName: opts.specialName,
      abilityName: opts.abilityName,
      abilityDesc: opts.abilityDesc,
      image: bannerSrc,
      fallbackImage: ownerModelPortrait || "",
      tacticalTag: ownerCfg.presentation.tacticalTag,
      accentColor: opts.accentColor,
      durationMs: clampedDuration,
    });
    cutsceneTimeoutRef.current = window.setTimeout(() => {
      setCutscene(null);
      cutscenePriorityUntilRef.current = 0;
    }, clampedDuration);
  };
  const announceCutsceneRef = useRef(announceCutscene);
  announceCutsceneRef.current = announceCutscene;

  const [p1Launch, setP1Launch] = useState<LaunchParams>(() =>
    initialLaunch
      ? { ...initialLaunch, spinDir: p1Build.spinDirection }
      : {
          power: 88,
          angleDeg: 18,
          spinDir: p1Build.spinDirection,
          dropRadius: 3.2,
        }
  );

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

  // Sync camera mode & quality toggle refs
  useEffect(() => {
    cameraModeRef.current = cameraMode;
  }, [cameraMode]);

  useEffect(() => {
    qualityPresetRef.current = qualityPreset;
    applyQualityRef.current?.(qualityPreset);
  }, [qualityPreset]);

  useEffect(() => {
    reducedFlashRef.current = reducedFlash;
  }, [reducedFlash]);

  const serializeBuildKey = (b: BladeBuild) =>
    `${b.name}|${b.layerId}|${b.discId}|${b.tipId}|${b.spinDirection}|${JSON.stringify(b.customColours ?? null)}`;
  const stadiumKey = stadium.id;
  const p1BuildKey = serializeBuildKey(p1Build);
  const p2BuildKey = serializeBuildKey(p2Build);

  // Instant 0ms Rematch Reset (does NOT destroy WebGLRenderer, ShadowMap, or Shader Cache!)
  useEffect(() => {
    phaseRef.current = "prelaunch";
    setPhase("prelaunch");
    setResult(null);
    cutscenePriorityUntilRef.current = 0;
    if (cutsceneTimeoutRef.current) window.clearTimeout(cutsceneTimeoutRef.current);
    setCutscene(null);
    if (bannerBoxRef.current) bannerBoxRef.current.style.opacity = "0";
    if (slowMoOverlayRef.current) slowMoOverlayRef.current.style.opacity = "0";
    if (speedLinesOverlayRef.current) speedLinesOverlayRef.current.style.opacity = "0";
    setP1Launch((prev) => ({ ...(initialLaunch ?? prev), spinDir: p1Build.spinDirection }));
    setP2Launch((prev) => ({ ...prev, spinDir: p2Build.spinDirection }));
    setP1SpinDir(p1Build.spinDirection);
    pausedRef.current = false;
    setPaused(false);
    soundEngine.setPaused(false);
    inputLayerRef.current?.clearHeld();
    resetSceneMatchRef.current?.();
    if (autoStart) {
      const t = window.setTimeout(() => {
        startLaunchSequence(initialLaunch ? { ...initialLaunch, spinDir: p1Build.spinDirection } : undefined);
      }, 100);
      return () => window.clearTimeout(t);
    }
  }, [matchKey, stadiumKey, p1BuildKey, p2BuildKey]);

  // Auto-launch if remote opponent triggered launch in Online PvP
  useEffect(() => {
    if (remoteLaunchTrigger && phaseRef.current === "prelaunch" && p2Mode === "online_remote") {
      setP2Launch(remoteLaunchTrigger);
    }
  }, [remoteLaunchTrigger, p2Mode]);

  const startLaunchSequence = (overrideP1Launch?: LaunchParams) => {
    if (phaseRef.current !== "prelaunch") return;
    let launchVerdict: string | null = null;
    let launchCfg: LaunchParams;
    if (overrideP1Launch) {
      launchCfg = overrideP1Launch;
    } else {
      const pos = launchTimingPosRef.current;
      const isPerfect = Math.abs(pos - 0.5) <= 0.08;
      const isGood = Math.abs(pos - 0.18) <= 0.09 || Math.abs(pos - 0.82) <= 0.09;
      const timedPower = isPerfect
        ? BALANCE_CONFIG.spin.startPerfect
        : isGood
        ? BALANCE_CONFIG.spin.startGood
        : BALANCE_CONFIG.spin.startMiss;
      launchVerdict = isPerfect
        ? `PERFECT · ${BALANCE_CONFIG.spin.startPerfect} SPIN`
        : isGood
        ? `GOOD · ${BALANCE_CONFIG.spin.startGood} SPIN`
        : `MISS · ${BALANCE_CONFIG.spin.startMiss} SPIN`;
      launchCfg = { ...p1Launch, power: timedPower };
      setP1Launch(launchCfg);
    }
    phaseRef.current = "countdown";
    setPhase("countdown");
    soundEngine.preloadAnnouncerClips();
    soundEngine.setPaused(false);
    soundEngine.startBgm();
    onLocalInput?.({ moveX: 0, moveZ: 0, dash: false, special: false }, launchCfg);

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
      launchCfg,
      p2Build,
      p2Upgrades,
      resolvedP2Launch
    );

    const steps = ["3", "2", "1", "LET IT RIP!"];
    let idx = 0;
    setCountdownText(steps[0]);
    const timer = window.setInterval(() => {
      if (pausedRef.current) return;
      idx += 1;
      if (idx < steps.length) {
        setCountdownText(steps[idx]);
        if (idx === steps.length - 1) {
          soundEngine.playLaunch();
          phaseRef.current = "battling";
          setPhase("battling");
          const launchLayer = getLayerById(p1Build.layerId);
          announceCutscene({
            owner: "p1",
            badgeLabel: "PLAYER 1 · LAUNCH IGNITION",
            ownerName: p1Name,
            bladeName: launchLayer.name,
            elementLabel: launchLayer.elementLabel ?? launchLayer.subtitle,
            specialName: "LET IT RIP!",
            abilityName: launchVerdict ?? `${launchCfg.power}% RIPCORD`,
            abilityDesc: `${launchCfg.spinDir.toUpperCase()} Spin · ${launchCfg.angleDeg}° Launch Bank`,
            image: launchLayer.cutsceneImage,
            accentColor: "#22d3ee",
            durationMs: 1150,
          });
          window.setTimeout(() => setCountdownText(""), 420);
          window.clearInterval(timer);
        }
      }
    }, 480);
  };

  const triggerManualSpecial = (who: "p1" | "p2") => {
    const sim = simRef.current;
    if (!sim || phaseRef.current !== "battling" || pausedRef.current) return;
    if (who === "p1" && sim.p1.spirit >= 100 && sim.p1.state === "idle") {
      pendingActionsRef.current.p1Action = "special";
    } else if (who === "p2" && sim.p2.spirit >= 100 && sim.p2.state === "idle") {
      pendingActionsRef.current.p2Action = "special";
    }
  };

  const triggerManualDash = (who: "p1" | "p2") => {
    if (phaseRef.current !== "battling" || pausedRef.current) return;
    if (who === "p1") {
      const sim = simRef.current;
      if (sim && sim.clashDuel.active) {
        pendingActionsRef.current.p1Strike = true;
        soundEngine.playJump();
      } else if (sim && sim.p1.targetLockWindowTimer > 0) {
        pendingActionsRef.current.p1ComboMove = "target_lock_finisher";
      } else {
        pendingActionsRef.current.p1Action = "dash";
      }
    } else {
      pendingActionsRef.current.p2Action = "dash";
    }
  };

  const triggerManualGuard = (who: "p1" | "p2", backHeld = false) => {
    if (phaseRef.current !== "battling" || pausedRef.current) return;
    if (who === "p1") {
      pendingActionsRef.current.p1Action = "guard";
      pendingActionsRef.current.p1BackHeld = backHeld;
    } else {
      pendingActionsRef.current.p2Action = "guard";
      pendingActionsRef.current.p2BackHeld = backHeld;
    }
  };

  const triggerManualJump = (who: "p1" | "p2") => {
    if (phaseRef.current !== "battling" || pausedRef.current) return;
    if (who === "p1") pendingActionsRef.current.p1Jump = true;
    else pendingActionsRef.current.p2Jump = true;
  };

  const triggerManualDodge = () => {
    const sim = simRef.current;
    if (!sim || phaseRef.current !== "battling" || pausedRef.current) return;
    const vx = sim.p1.vx;
    const vz = sim.p1.vz;
    const spd = Math.hypot(vx, vz);
    if (spd > 0.25) {
      pendingActionsRef.current.p1DodgeDir = { x: vx / spd, z: vz / spd };
    } else {
      const fdx = sim.p2.x - sim.p1.x;
      const fdz = sim.p2.z - sim.p1.z;
      const fDist = Math.hypot(fdx, fdz) || 1;
      pendingActionsRef.current.p1DodgeDir = { x: -fdz / fDist, z: fdx / fDist };
    }
  };

  const triggerManualCombo = (who: "p1" | "p2", kind: ComboMoveKind) => {
    if (phaseRef.current !== "battling" || pausedRef.current) return;
    if (who === "p1") pendingActionsRef.current.p1ComboMove = kind;
    else pendingActionsRef.current.p2ComboMove = kind;
  };

  const triggerManualMoveCard = (who: "p1" | "p2", kind: ComboMoveKind) => {
    if (phaseRef.current !== "battling" || pausedRef.current) return;
    if (kind === "special") triggerManualSpecial(who);
    else if (kind === "guard") triggerManualGuard(who, false);
    else if (kind === "feint") triggerManualGuard(who, true);
    else if (kind === "dash") triggerManualDash(who);
    else triggerManualCombo(who, kind);
  };

  const triggerUnifiedSpecial = () => {
    const sim = simRef.current;
    if (!sim || phaseRef.current !== "battling" || pausedRef.current) return;
    if (sim.p1.targetLockWindowTimer > 0) {
      pendingActionsRef.current.p1ComboMove = "target_lock_finisher";
    } else if (sim.p1.counterLockWindowTimer > 0 || sim.p1.freeCounterTimer > 0) {
      pendingActionsRef.current.p1ComboMove = "counter_lock_intercept";
    } else {
      pendingActionsRef.current.p1ComboMove = "signature_art";
    }
  };
  triggerUnifiedSpecialRef.current = triggerUnifiedSpecial;

  const triggerFlipSpin = () => {
    const sim = simRef.current;
    if (phaseRef.current === "prelaunch") {
      const next: "cw" | "ccw" = p1Launch.spinDir === "cw" ? "ccw" : "cw";
      setP1Launch((l) => ({ ...l, spinDir: next }));
      setP1SpinDir(next);
      return;
    }
    if (!sim || phaseRef.current !== "battling" || pausedRef.current) return;
    const nowMs = performance.now();
    if (nowMs - flipSpinLastMsRef.current < 4500) return;
    flipSpinLastMsRef.current = nowMs;
    const nextDir: "cw" | "ccw" = sim.p1.build.spinDirection === "cw" ? "ccw" : "cw";
    sim.p1.build = { ...sim.p1.build, spinDirection: nextDir };
    sim.p1.railDashDir = nextDir === "cw" ? 1 : -1;
    setP1SpinDir(nextDir);
    soundEngine.playJump();
  };
  triggerFlipSpinRef.current = triggerFlipSpin;

  const togglePauseMatch = () => {
    if (phaseRef.current !== "battling" && phaseRef.current !== "countdown") return;
    const next = !pausedRef.current;
    pausedRef.current = next;
    setPaused(next);
    soundEngine.setPaused(next);
    inputLayerRef.current?.clearHeld();
    pendingActionsRef.current.p1Action = null;
    pendingActionsRef.current.p1BackHeld = false;
    pendingActionsRef.current.p1DodgeDir = null;
    pendingActionsRef.current.p1Jump = false;
    pendingActionsRef.current.p1ComboMove = null;
    pendingActionsRef.current.p1Strike = false;
    pendingActionsRef.current.p2Action = null;
    pendingActionsRef.current.p2BackHeld = false;
    pendingActionsRef.current.p2DodgeDir = null;
    pendingActionsRef.current.p2Jump = false;
    pendingActionsRef.current.p2ComboMove = null;
  };
  togglePauseRef.current = togglePauseMatch;

  const triggerConfirm = () => {
    if (phaseRef.current === "prelaunch") {
      startLaunchSequence();
      return;
    }
    const sim = simRef.current;
    if (!sim || phaseRef.current !== "battling" || pausedRef.current) return;
    if (sim.clashDuel.active) {
      pendingActionsRef.current.p1Strike = true;
      soundEngine.playJump();
    } else if (sim.p1.targetLockWindowTimer > 0) {
      pendingActionsRef.current.p1ComboMove = "target_lock_finisher";
    } else if (sim.p1.counterLockWindowTimer > 0 || sim.p1.freeCounterTimer > 0) {
      pendingActionsRef.current.p1ComboMove = "counter_lock_intercept";
    } else if (sim.p1.y > getDishHeight(sim.p1.x, sim.p1.z, sim.stadium) + 0.35) {
      pendingActionsRef.current.p1ComboMove = "meteor_strike";
    } else {
      pendingActionsRef.current.p1Action = "dash";
    }
  };
  triggerConfirmRef.current = triggerConfirm;

  const pendingActionsRef = useRef<{
    p1Action: TopActionType | null;
    p1BackHeld: boolean;
    p1DodgeDir: { x: number; z: number } | null;
    p1Jump: boolean;
    p1ComboMove: ComboMoveKind | null;
    p1Strike: boolean;
    p2Action: TopActionType | null;
    p2BackHeld: boolean;
    p2DodgeDir: { x: number; z: number } | null;
    p2Jump: boolean;
    p2ComboMove: ComboMoveKind | null;
  }>({
    p1Action: null,
    p1BackHeld: false,
    p1DodgeDir: null,
    p1Jump: false,
    p1ComboMove: null,
    p1Strike: false,
    p2Action: null,
    p2BackHeld: false,
    p2DodgeDir: null,
    p2Jump: false,
    p2ComboMove: null,
  });

  // Main WebGL Three.js Scene + 120Hz Physics Loop
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 960;
    const height = container.clientHeight || 540;
    containerSizeRef.current = { w: width, h: height };

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x02040a);
    scene.fog = new THREE.FogExp2(0x02050c, 0.0042);

    const camera = new THREE.PerspectiveCamera(60, width / height, 0.1, 450);
    camera.position.set(0, 7.2, 10.8);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.35));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = BATTLE_CONFIG.flash.exposure;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    // Balanced studio HDRI environment (prevents harsh metallic pinpoint glare)
    scene.environment = getCyberEnvironment(renderer);
    scene.environmentIntensity = 0.48;
    const arenaLightProbe = createArenaLightProbe();
    scene.add(arenaLightProbe);

    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    const afterimagePass = new AfterimagePass(0.0);
    composer.addPass(afterimagePass);
    // Strict low-glare selective bloom (high 1.55 threshold, low 0.10 strength)
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      BATTLE_CONFIG.flash.bloomStrengthBase,
      BATTLE_CONFIG.flash.bloomRadius,
      BATTLE_CONFIG.flash.bloomThreshold
    );
    composer.addPass(bloomPass);
    // Stage 5 Post-Process Volume: UE5 Filmic Color-Grading LUT, Subtle Chromatic Impact Kick & Vignette
    const ue5GradePass = new ShaderPass({
      uniforms: {
        tDiffuse: { value: null },
        uClashPulse: { value: 0 },
        uChromaticPulse: { value: 0 },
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
        uniform float uChromaticPulse;
        varying vec2 vUv;
        void main() {
          vec2 dir = vUv - vec2(0.5);
          float dist = length(dir);
          vec2 offset = dir * (uChromaticPulse * 0.0045 * dist);
          float rCh = texture2D(tDiffuse, vUv + offset).r;
          vec4 baseTex = texture2D(tDiffuse, vUv);
          float bCh = texture2D(tDiffuse, vUv - offset).b;
          vec3 col = max(vec3(rCh, baseTex.g, bCh), 0.0);

          // HDR-safe Filmic contrast S-curve + 3-way Shadow/Mid/Highlight Color Grading LUT
          vec3 hdrOver = max(col - 1.0, 0.0);
          vec3 ldr = min(col, 1.0);
          vec3 sLdr = ldr * ldr * (3.0 - 2.0 * ldr);
          col = mix(ldr, sLdr, 0.18) + hdrOver;

          float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
          col = mix(vec3(luma), col, 1.14);
          // Cool steel shadows + clean warm-gold specular highlights
          col += vec3(-0.010, 0.002, 0.016) * (1.0 - smoothstep(0.0, 0.42, luma));
          col += vec3(0.018, 0.010, -0.006) * smoothstep(0.55, 1.0, luma);

          float vig = smoothstep(0.88, 0.34, dist);
          col *= mix(0.75 - min(0.12, uClashPulse * 0.08), 1.0, vig);
          // Clamp peak HDR luminance before OutputPass so stacked additive sparks never wash to pure white
          col = col / (1.0 + col * 0.18);
          col = min(col, vec3(1.12));
          gl_FragColor = vec4(max(col, 0.0), baseTex.a);
        }
      `,
    });
    composer.addPass(ue5GradePass);
    composer.addPass(new OutputPass());

    // Lumen-Style Warm-Key / Cool-Sky GI, Soft Contact Shadows & Balanced Silhouette Rim Lights
    const hemi = new THREE.HemisphereLight(0x8fa8c8, 0x060a14, 0.48);
    scene.add(hemi);

    const shadowHalf = Math.max(18, stadium.dishRadius * 1.18);
    const keyLight = new THREE.DirectionalLight(0xfff5e4, 2.15);
    keyLight.position.set(shadowHalf * 0.42, shadowHalf * 1.15, shadowHalf * 0.48);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.radius = 2.8;
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = shadowHalf * 3.2;
    keyLight.shadow.camera.left = -shadowHalf;
    keyLight.shadow.camera.right = shadowHalf;
    keyLight.shadow.camera.top = shadowHalf;
    keyLight.shadow.camera.bottom = -shadowHalf;
    keyLight.shadow.bias = -0.0018;
    keyLight.shadow.normalBias = 0.04;
    scene.add(keyLight);

    const lightSpan = Math.max(24, stadium.dishRadius * 2.4);
    const topFillLight = new THREE.PointLight(0xeef6ff, 1.35, lightSpan);
    topFillLight.position.set(0, Math.max(8.5, stadium.dishRadius * 0.42), 0);
    scene.add(topFillLight);

    const rimCyan = new THREE.PointLight(0x38bdf8, 1.05, lightSpan * 1.15);
    rimCyan.position.set(-stadium.dishRadius * 1.1, Math.max(6.5, stadium.dishRadius * 0.34), -stadium.dishRadius * 0.72);
    scene.add(rimCyan);

    const rimCool = new THREE.PointLight(0xfb923c, 0.85, lightSpan * 1.15);
    rimCool.position.set(stadium.dishRadius * 1.1, Math.max(6.2, stadium.dishRadius * 0.32), stadium.dishRadius * 0.75);
    scene.add(rimCool);

    const p1EdgeFlashLight = new THREE.PointLight(0x38bdf8, 0, 7.5);
    const p2EdgeFlashLight = new THREE.PointLight(0xfb7185, 0, 7.5);
    scene.add(p1EdgeFlashLight, p2EdgeFlashLight);

    const redStrobeLight = new THREE.PointLight(0xef4444, 0, lightSpan * 1.15);
    redStrobeLight.position.set(0, Math.max(10.0, stadium.dishRadius * 0.52), 0);
    scene.add(redStrobeLight);

    // Stadium & Larger High-Contrast Blades
    const builtStadium = buildStadiumMesh(stadium);
    scene.add(builtStadium.group);

    const p1Rig: Blade3DRig = createBlade3DRig(p1Build, "player", p1Build.customColours);
    const p2Rig: Blade3DRig = createBlade3DRig(p2Build, "enemy", p2Build.customColours);
    p1Rig.root.scale.setScalar(1.22);
    p2Rig.root.scale.setScalar(1.22);
    scene.add(p1Rig.root, p2Rig.root);

    // Pre-allocated Beast Awakening VFX Rigs (Dissolve/Fresnel 3D Beasts + Floor Summoning Circle)
    const summonCircle = createSummoningCircleRig();
    scene.add(summonCircle.group);
    const p1AwakenBeast = createBeastSpiritRig(p1Build.layerId, p1Name);
    const p2AwakenBeast = createBeastSpiritRig(p2Build.layerId, p2Name);
    p1AwakenBeast.group.visible = false;
    p2AwakenBeast.group.visible = false;
    scene.add(p1AwakenBeast.group, p2AwakenBeast.group);

    // Stage 3 Unified Shared GPU Particle & Shockwave Shader System
    const sharedVfx = createSharedVfxSystem();
    scene.add(sharedVfx.group);

    // Drop-in Battle VFX overlay (impact spikes/rings, slow-motion aware & pauses during hit-stop)
    const vfx = createBattleVFX(scene);
    const vfxContactVec = new THREE.Vector3();

    // Aerial Target-Lock Reticle & Gold Sweet-Spot Timing Ring around Rival
    const targetLockGroup = new THREE.Group();
    const lockReticleMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uProgress: { value: 0.5 },
        uSweetSpot: { value: 0 },
        uLocked: { value: 0 },
      },
      transparent: true,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uProgress;
        uniform float uSweetSpot;
        uniform float uLocked;
        varying vec2 vUv;
        void main() {
          vec2 p = (vUv - 0.5) * 2.0;
          float r = length(p);
          float ang = atan(p.y, p.x);
          float shrinkR = mix(0.46, 0.94, clamp(uProgress, 0.0, 1.0));
          float outerRing = exp(-pow((r - shrinkR) / 0.028, 2.0));
          float coreRing = exp(-pow((r - 0.46) / 0.024, 2.0)) * 0.9;
          float ticks = exp(-pow((r - 0.62) / 0.14, 2.0)) * pow(max(0.0, cos(ang * 4.0 + uTime * 3.5)), 18.0);
          vec3 cyan = vec3(0.22, 0.74, 0.97);
          vec3 gold = vec3(0.98, 0.80, 0.12);
          vec3 red = vec3(0.96, 0.25, 0.37);
          vec3 col = mix(cyan, gold, clamp(uSweetSpot + uLocked * 0.5, 0.0, 1.0));
          col = mix(col, red, ticks * 0.45);
          float alpha = (outerRing + coreRing + ticks * 0.7) * smoothstep(1.0, 0.90, r) * 0.78;
          gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.82));
        }
      `,
    });
    const lockReticlePlane = new THREE.Mesh(new THREE.PlaneGeometry(2.65, 2.65), lockReticleMat);
    lockReticlePlane.rotation.x = -Math.PI / 2;
    const lockBeamMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(0x38bdf8) },
        uIntensity: { value: 0.25 },
      },
      transparent: true,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uIntensity;
        varying vec2 vUv;
        void main() {
          float vFade = smoothstep(0.0, 0.22, vUv.y) * smoothstep(1.0, 0.25, vUv.y);
          gl_FragColor = vec4(uColor, vFade * uIntensity * 0.26);
        }
      `,
    });
    const lockBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.22, 4.4, 16, 1, true),
      lockBeamMat
    );
    lockBeam.position.y = 2.2;
    targetLockGroup.add(lockReticlePlane, lockBeam);
    targetLockGroup.visible = false;
    scene.add(targetLockGroup);

    // 0.8s Counter Window Shrinking Ring Cue around Player 1's top
    const counterRingGeo = new THREE.RingGeometry(0.68, 0.86, 48);
    counterRingGeo.rotateX(-Math.PI / 2);
    const counterRingMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.86,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const counterRingMesh = new THREE.Mesh(counterRingGeo, counterRingMat);
    counterRingMesh.visible = false;
    scene.add(counterRingMesh);

    // Pre-allocated Energy Shield Spheres (Guard / Vault Bastion energy dome)
    const shieldSphereGeo = new THREE.IcosahedronGeometry(0.92, 1);
    const createShieldSphere = (hexColor: string) => {
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(hexColor),
        transparent: true,
        opacity: 0.24,
        wireframe: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const m = new THREE.Mesh(shieldSphereGeo, mat);
      m.visible = false;
      scene.add(m);
      return m;
    };
    const p1LayerInfoInit = getLayerById(p1Build.layerId);
    const p2LayerInfoInit = getLayerById(p2Build.layerId);
    const p1ShieldSphere = createShieldSphere(p1Build.customColours?.emissive ?? p1LayerInfoInit.emissiveColor);
    const p2ShieldSphere = createShieldSphere(p2Build.customColours?.emissive ?? p2LayerInfoInit.emissiveColor);

    // Pre-allocated Awakening Sequence FX: Light Orb Charge, Fresnel Energy Pillar & Comet Strike Orb
    const awakenOrbGeo = new THREE.SphereGeometry(0.42, 20, 16);
    const awakenOrbMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const awakenLightOrb = new THREE.Mesh(awakenOrbGeo, awakenOrbMat);
    awakenLightOrb.visible = false;
    scene.add(awakenLightOrb);

    const awakenPillarGeo = new THREE.CylinderGeometry(0.52, 0.96, 4.8, 24, 1, true);
    const awakenPillarMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(0x38bdf8) },
        uIntensity: { value: 0.0 },
        uTime: { value: 0.0 },
      },
      transparent: true,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uIntensity;
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          float vert = smoothstep(0.0, 0.14, vUv.y) * smoothstep(1.0, 0.30, vUv.y);
          float ribs = 0.7 + 0.3 * sin(vUv.x * 37.7 + uTime * 9.0);
          float alpha = vert * ribs * uIntensity * 0.38;
          gl_FragColor = vec4(uColor, clamp(alpha, 0.0, 0.42));
        }
      `,
    });
    const awakenPillar = new THREE.Mesh(awakenPillarGeo, awakenPillarMat);
    awakenPillar.visible = false;
    scene.add(awakenPillar);

    const awakenStrikeOrbMat = new THREE.MeshBasicMaterial({
      color: 0xff5a1f,
      transparent: true,
      opacity: 0.56,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const awakenStrikeOrb = new THREE.Mesh(awakenOrbGeo, awakenStrikeOrbMat);
    awakenStrikeOrb.visible = false;
    scene.add(awakenStrikeOrb);

    // Contact-point flash sprites (attacker colour outer burst + white core, <20% screen height, 0.15s soft fade)
    const createSoftGlowTexture = () => {
      const c = document.createElement("canvas");
      c.width = 128;
      c.height = 128;
      const ctx = c.getContext("2d");
      if (ctx) {
        const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
        g.addColorStop(0.0, "rgba(255,255,255,1)");
        g.addColorStop(0.28, "rgba(255,255,255,0.85)");
        g.addColorStop(0.62, "rgba(255,255,255,0.28)");
        g.addColorStop(1.0, "rgba(255,255,255,0)");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 128, 128);
      }
      const tex = new THREE.CanvasTexture(c);
      tex.needsUpdate = true;
      return tex;
    };
    const contactFlashTex = createSoftGlowTexture();
    const contactFlashOuterMat = new THREE.SpriteMaterial({
      map: contactFlashTex,
      color: 0x38bdf8,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
    });
    const contactFlashCoreMat = new THREE.SpriteMaterial({
      map: contactFlashTex,
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
    });
    const contactFlashOuter = new THREE.Sprite(contactFlashOuterMat);
    const contactFlashCore = new THREE.Sprite(contactFlashCoreMat);
    contactFlashOuter.visible = false;
    contactFlashCore.visible = false;
    contactFlashOuter.renderOrder = 32;
    contactFlashCore.renderOrder = 33;
    scene.add(contactFlashOuter, contactFlashCore);

    // Pooled 3D meshes synced to cannon-es rigid-body debris shards & burst top parts
    const physDebrisGeo = new THREE.BoxGeometry(0.65, 0.32, 0.65);
    const physDebrisMeshes: THREE.Mesh[] = Array.from({ length: 20 }, () => {
      const m = new THREE.Mesh(
        physDebrisGeo,
        new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.45, metalness: 0.45 })
      );
      m.visible = false;
      m.castShadow = true;
      scene.add(m);
      return m;
    });

    // Volumetric 3D Tapered Ribbon Energy Trails (Zero-allocation vertex buffer updates + Apex Spin energy filament core)
    const TRAIL_SEGMENTS = 26;
    const energyRibbonTex = getEnergyRibbonTexture();
    const createRibbonTrail = (hex: string, initialOpacity = 0.24) => {
      const geo = new THREE.BufferGeometry();
      const positions = new Float32Array(TRAIL_SEGMENTS * 2 * 3);
      const uvs = new Float32Array(TRAIL_SEGMENTS * 2 * 2);
      const indices: number[] = [];
      for (let i = 0; i < TRAIL_SEGMENTS; i++) {
        const u = i / (TRAIL_SEGMENTS - 1);
        const uvIdx = i * 4;
        uvs[uvIdx] = u;
        uvs[uvIdx + 1] = 0;
        uvs[uvIdx + 2] = u;
        uvs[uvIdx + 3] = 1;
        if (i < TRAIL_SEGMENTS - 1) {
          const a = i * 2;
          const b = a + 1;
          const c = a + 2;
          const d = a + 3;
          indices.push(a, b, c, b, d, c);
        }
      }
      geo.setIndex(indices);
      geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uColor: { value: new THREE.Color(hex) },
          uOpacity: { value: initialOpacity },
          uRibbonTex: { value: energyRibbonTex },
        },
        transparent: true,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform vec3 uColor;
          uniform float uOpacity;
          uniform sampler2D uRibbonTex;
          varying vec2 vUv;
          void main() {
            float crossFade = smoothstep(0.0, 0.42, vUv.y) * smoothstep(1.0, 0.58, vUv.y);
            float texFil = texture2D(uRibbonTex, vec2(vUv.y, vUv.x)).a;
            float tailFade = pow(clamp(1.0 - vUv.x, 0.0, 1.0), 1.55);
            float headSoft = smoothstep(0.0, 0.08, vUv.x);
            float coreWhite = smoothstep(0.38, 0.5, vUv.y) * smoothstep(0.62, 0.5, vUv.y);
            vec3 finalCol = mix(uColor, vec3(1.0), coreWhite * 0.42 * texFil);
            float a = crossFade * (0.45 + 0.55 * texFil) * tailFade * headSoft * uOpacity;
            gl_FragColor = vec4(finalCol, a);
          }
        `,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      scene.add(mesh);
      return mesh;
    };

    const p1Layer = getLayerById(p1Build.layerId);
    const p2Layer = getLayerById(p2Build.layerId);
    const p1TrailHex = p1Build.customColours?.emissive ?? p1Layer.emissiveColor;
    const p2TrailHex = p2Build.customColours?.emissive ?? p2Layer.emissiveColor;
    const p1TrailMesh = createRibbonTrail(p1TrailHex, 0.22);
    const p2TrailMesh = createRibbonTrail(p2TrailHex, 0.22);
    const p1TipTrailMesh = createRibbonTrail("#ffffff", 0.90);
    const p2TipTrailMesh = createRibbonTrail("#ffffff", 0.90);
    const p1BaseTrailColor = new THREE.Color(p1TrailHex);
    const p2BaseTrailColor = new THREE.Color(p2TrailHex);
    const railBlueTrailColor = new THREE.Color(0x38bdf8);
    let p1LastMoveLabel = "";
    let p1LastMoveColor = p1TrailHex;
    let p1LastMoveStart = 0;
    let p1LastMoveUntil = 0;
    let p2LastMoveLabel = "";
    let p2LastMoveColor = p2TrailHex;
    let p2LastMoveStart = 0;
    let p2LastMoveUntil = 0;
    const critTagState = {
      text: "",
      color: "#facc15",
      x: 0,
      y: 1.2,
      z: 0,
      start: 0,
      until: 0,
    };
    const triggerMoveTag = (owner: "p1" | "p2", label: string, colorHex: string) => {
      const sim = simRef.current;
      const nowElapsed = sim ? sim.elapsed : 0;
      const cleanHex = colorHex.startsWith("#") ? colorHex : `#${colorHex}`;
      if (owner === "p1") {
        p1LastMoveLabel = label.toUpperCase();
        p1LastMoveColor = cleanHex;
        p1LastMoveStart = nowElapsed;
        p1LastMoveUntil = nowElapsed + BATTLE_CONFIG.moveTags.durationSec;
      } else {
        p2LastMoveLabel = label.toUpperCase();
        p2LastMoveColor = cleanHex;
        p2LastMoveStart = nowElapsed;
        p2LastMoveUntil = nowElapsed + BATTLE_CONFIG.moveTags.durationSec;
      }
    };

    // Preload Cutscene Artworks off-screen so Special triggers have zero decode hitch
    const p1CfgInit = getBladeCombatConfig(p1Build.layerId);
    const p2CfgInit = getBladeCombatConfig(p2Build.layerId);
    [
      p1CfgInit.presentation.bannerImage ?? p1Layer.cutsceneImage,
      p2CfgInit.presentation.bannerImage ?? p2Layer.cutsceneImage,
      getDataMove(p1Build.layerId, "sp")?.banner,
      getDataMove(p1Build.layerId, "ult")?.banner,
      getDataMove(p2Build.layerId, "sp")?.banner,
      getDataMove(p2Build.layerId, "ult")?.banner,
    ].forEach((src) => {
      if (src) {
        const img = new Image();
        img.src = resolveAssetUrl(src);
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
    const sparkGeo = new THREE.ConeGeometry(0.022, 0.42, 4).rotateX(Math.PI / 2);
    const dustGeo = new THREE.DodecahedronGeometry(0.11, 0);
    const inkGeo = new THREE.OctahedronGeometry(0.085, 0);
    const debrisGeo = new THREE.TetrahedronGeometry(0.095, 0);
    const scorchGeo = new THREE.RingGeometry(0.08, 0.62, 18);
    scorchGeo.rotateX(-Math.PI / 2);
    const crackGeo = new THREE.PlaneGeometry(3.2, 3.2);
    crackGeo.rotateX(-Math.PI / 2);
    const energyCrackTex = getEnergyCrackTexture();
    const apexPillarGeo = new THREE.CylinderGeometry(0.85, 1.45, 9.5, 24, 1, true);
    const apexSlashGeo = new THREE.TorusGeometry(2.2, 0.22, 6, 28, Math.PI * 0.78);
    apexSlashGeo.rotateX(Math.PI / 2);
    const diveConeGeo = new THREE.ConeGeometry(0.92, 2.8, 16, 1, true);
    diveConeGeo.rotateX(Math.PI);
    const ringGeo = new THREE.RingGeometry(0.18, 0.56, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const slashGeo = new THREE.PlaneGeometry(1.8, 0.28);
    const domeGeo = new THREE.SphereGeometry(0.55, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.65);
    const boltGeo = new THREE.BoxGeometry(0.06, 0.06, 1.35);
    const turnLineGeo = new THREE.BoxGeometry(0.032, 0.024, 1.05);
    const ghostTopGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.0, 0.0),
        new THREE.Vector2(0.11, 0.06),
        new THREE.Vector2(0.36, 0.13),
        new THREE.Vector2(0.46, 0.22),
        new THREE.Vector2(0.76, 0.27),
        new THREE.Vector2(0.78, 0.34),
        new THREE.Vector2(0.50, 0.39),
        new THREE.Vector2(0.0, 0.41),
      ],
      16
    );

    const vfxGroup = new THREE.Group();
    scene.add(vfxGroup);

    // Volumetric ambient circular bokeh air motes (zero square GPU pixels)
    const MOTE_COUNT = 140;
    const motePositions = new Float32Array(MOTE_COUNT * 3);
    const motePhase = new Float32Array(MOTE_COUNT);
    for (let i = 0; i < MOTE_COUNT; i++) {
      const a = Math.random() * Math.PI * 2;
      const rad = Math.random() * (stadium.dishRadius * 1.15);
      motePositions[i * 3] = Math.cos(a) * rad;
      motePositions[i * 3 + 1] = 0.6 + Math.random() * 5.2;
      motePositions[i * 3 + 2] = Math.sin(a) * rad;
      motePhase[i] = Math.random() * Math.PI * 2;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute("position", new THREE.BufferAttribute(motePositions, 3));
    moteGeo.setAttribute("aPhase", new THREE.BufferAttribute(motePhase, 1));
    const moteMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(stadium.neonAccentColor) },
        uTime: { value: 0 },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      vertexShader: `
        attribute float aPhase;
        uniform float uTime;
        varying float vPulse;
        void main() {
          vPulse = 0.4 + 0.6 * sin(uTime * 1.8 + aPhase * 2.0);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(24.0 / max(1.0, -mv.z), 2.0, 7.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        varying float vPulse;
        void main() {
          vec2 c = gl_PointCoord - vec2(0.5);
          float d2 = dot(c, c);
          if (d2 > 0.25) discard;
          float falloff = exp(-d2 * 20.0);
          gl_FragColor = vec4(uColor, falloff * vPulse * 0.24);
        }
      `,
    });
    const ambientMotes = new THREE.Points(moteGeo, moteMat);
    scene.add(ambientMotes);

    applyQualityRef.current = (preset: QualityPreset) => {
      builtStadium.setQualityPreset(preset);
      const isLow = preset === "low";
      const isHigh = preset === "high";
      bloomPass.enabled = !isLow;
      ambientMotes.visible = !isLow;
      renderer.shadowMap.enabled = !isLow;
      keyLight.castShadow = !isLow;
      const desiredShadowRes = isHigh ? 1024 : 512;
      if (keyLight.shadow.mapSize.x !== desiredShadowRes) {
        keyLight.shadow.mapSize.set(desiredShadowRes, desiredShadowRes);
        keyLight.shadow.radius = isHigh ? 3.2 : 2.2;
        keyLight.shadow.map?.dispose();
        keyLight.shadow.map = null;
      }
      scene.environmentIntensity = isHigh ? 0.58 : isLow ? 0.40 : 0.48;
      arenaLightProbe.intensity = isHigh ? 0.72 : isLow ? 0.48 : 0.62;
      renderer.setPixelRatio(
        isLow
          ? 1
          : isHigh
          ? Math.min(window.devicePixelRatio, 1.5)
          : Math.min(window.devicePixelRatio, 1.25)
      );
      if (isLow) {
        afterimagePass.enabled = false;
        afterimagePass.uniforms["damp"].value = 0;
      }
    };
    applyQualityRef.current(qualityPresetRef.current);

    const sparkPool: PoolSlot[] = [];
    const chipPool: PoolSlot[] = [];
    const dustPool: PoolSlot[] = [];
    const debrisPool: PoolSlot[] = [];
    const scorchPool: PoolSlot[] = [];
    const crackPool: PoolSlot[] = [];
    const surgePillarPool: PoolSlot[] = [];
    const apexSlashPool: PoolSlot[] = [];
    const diveCones: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }> = [];
    const wavePool: PoolSlot[] = [];
    const slashPool: PoolSlot[] = [];
    const domePool: PoolSlot[] = [];
    const boltPool: PoolSlot[] = [];
    const afterimagePool: PoolSlot[] = [];
    const turnLinePool: PoolSlot[] = [];
    const dashRingPool: PoolSlot[] = [];
    const dashGhostPool: PoolSlot[] = [];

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

    const makeGhostSlot = (geo: THREE.BufferGeometry): PoolSlot => {
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uColor: { value: new THREE.Color(0x38bdf8) },
          uOpacity: { value: 0.24 },
        },
        transparent: true,
        side: THREE.FrontSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        vertexShader: `
          varying vec3 vViewN;
          varying vec3 vViewDir;
          void main() {
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            vViewN = normalize(normalMatrix * normal);
            vViewDir = normalize(-mv.xyz);
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: `
          uniform vec3 uColor;
          uniform float uOpacity;
          varying vec3 vViewN;
          varying vec3 vViewDir;
          void main() {
            float fresnel = pow(clamp(1.0 - abs(dot(normalize(vViewN), normalize(vViewDir))), 0.0, 1.0), 1.65);
            float alpha = (0.14 + 0.86 * fresnel) * uOpacity;
            gl_FragColor = vec4(mix(uColor, vec3(1.0), fresnel * 0.45), alpha);
          }
        `,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = true;
      mesh.position.set(0, -50, 0);
      vfxGroup.add(mesh);
      return {
        mesh,
        active: false,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 0.24,
        growRate: 0,
        baseOpacity: 0.24,
      };
    };

    for (let i = 0; i < 84; i++) sparkPool.push(makeSlot(sparkGeo, true));
    for (let i = 0; i < 20; i++) chipPool.push(makeSlot(inkGeo, false));
    for (let i = 0; i < 18; i++) dustPool.push(makeSlot(dustGeo, false));
    for (let i = 0; i < 18; i++) debrisPool.push(makeSlot(debrisGeo, false));
    for (let i = 0; i < 16; i++) scorchPool.push(makeSlot(scorchGeo, true, true));
    for (let i = 0; i < 10; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        map: energyCrackTex,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(crackGeo, mat);
      mesh.visible = true;
      mesh.position.set(0, -50, 0);
      vfxGroup.add(mesh);
      crackPool.push({
        mesh,
        active: false,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 2.4,
        growRate: 0.25,
        baseOpacity: 0.72,
      });
    }
    for (let i = 0; i < 14; i++) wavePool.push(makeSlot(ringGeo, true, true));
    for (let i = 0; i < 4; i++) surgePillarPool.push(makeSlot(apexPillarGeo, true, true));
    for (let i = 0; i < 6; i++) apexSlashPool.push(makeSlot(apexSlashGeo, true, true));
    for (let i = 0; i < 2; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xfb7185,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(diveConeGeo, mat);
      mesh.visible = false;
      vfxGroup.add(mesh);
      diveCones.push({ mesh, mat });
    }
    for (let i = 0; i < 8; i++) slashPool.push(makeSlot(slashGeo, true, true));
    for (let i = 0; i < 6; i++) domePool.push(makeSlot(domeGeo, true, true));
    for (let i = 0; i < 16; i++) boltPool.push(makeSlot(boltGeo, true));
    for (let i = 0; i < 6; i++) afterimagePool.push(makeSlot(domeGeo, true, true));
    for (let i = 0; i < 18; i++) turnLinePool.push(makeSlot(turnLineGeo, true));
    for (let i = 0; i < 10; i++) dashRingPool.push(makeSlot(ringGeo, true, true));
    for (let i = 0; i < 10; i++) dashGhostPool.push(makeGhostSlot(ghostTopGeo));

    // Pre-compile ALL WebGL shaders cleanly BEFORE battle (including hidden Awakening Beast, Summon Circle, Dash Cone & Bloom/Afterimage passes!)
    summonCircle.group.visible = true;
    summonCircle.update(0, 0.5, 0.5, 0.5);
    p1AwakenBeast.group.visible = true;
    p2AwakenBeast.group.visible = true;
    p1Rig.auraShell.visible = true;
    p2Rig.auraShell.visible = true;
    p1Rig.dashEnergyGroup.visible = true;
    p2Rig.dashEnergyGroup.visible = true;
    sharedVfx.emitShockwave(0, -100, 0, 0x38bdf8, 1.0, 0.5);

    let disposed = false;
    renderer.compile(scene, camera);
    afterimagePass.enabled = true;
    composer.render();
    afterimagePass.enabled = false;

    sharedVfx.reset();
    summonCircle.update(0, 0, 0, 0);
    p1AwakenBeast.group.visible = false;
    p2AwakenBeast.group.visible = false;
    p1Rig.auraShell.visible = false;
    p2Rig.auraShell.visible = false;
    p1Rig.dashEnergyGroup.visible = false;
    p2Rig.dashEnergyGroup.visible = false;

    // Preload ONLY active match blade & beast GLB models upfront + pre-cache 3D portraits before countdown
    const activeLayerIds = Array.from(new Set([p1Build.layerId, p2Build.layerId]));
    void Promise.all([
      preloadAllBladeModels(activeLayerIds),
      preloadAllBeastModels(activeLayerIds),
    ]).then(async () => {
      if (disposed) return;
      const p1WasVis = p1AwakenBeast.group.visible;
      const p2WasVis = p2AwakenBeast.group.visible;
      p1AwakenBeast.group.visible = true;
      p2AwakenBeast.group.visible = true;
      await renderer.compileAsync(scene, camera);
      if (disposed) return;
      p1AwakenBeast.group.visible = p1WasVis;
      p2AwakenBeast.group.visible = p2WasVis;
      const p1Url = await renderBladePortrait(p1Build, renderer);
      if (!disposed && p1Url) p1PortraitRef.current = p1Url;
      await new Promise((r) => setTimeout(r, 16));
      if (disposed) return;
      const p2Url = await renderBladePortrait(p2Build, renderer);
      if (!disposed && p2Url) p2PortraitRef.current = p2Url;
      warmupFrames = 4;
      maxFrameMs = 0;
      stutterCount = 0;
    });

    const scorchSet = new Set<PoolSlot>(scorchPool);
    const debrisSet = new Set<PoolSlot>(debrisPool);
    const sparkSet = new Set<PoolSlot>(sparkPool);
    const turnLineSet = new Set<PoolSlot>(turnLinePool);
    const ghostSet = new Set<PoolSlot>(dashGhostPool);
    const allPools = [
      ...sparkPool,
      ...chipPool,
      ...dustPool,
      ...debrisPool,
      ...scorchPool,
      ...crackPool,
      ...surgePillarPool,
      ...apexSlashPool,
      ...wavePool,
      ...slashPool,
      ...domePool,
      ...boltPool,
      ...afterimagePool,
      ...turnLinePool,
      ...dashRingPool,
      ...dashGhostPool,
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

    const spawnPoolParticle = (
      pool: PoolSlot[],
      x: number,
      y: number,
      z: number,
      colorHex: number,
      opts: {
        vx?: number;
        vy?: number;
        vz?: number;
        rx?: number;
        ry?: number;
        rz?: number;
        scale?: number;
        maxLife?: number;
        growRate?: number;
        opacity?: number;
      }
    ) => {
      const slot = allocSlot(pool);
      slot.active = true;
      slot.mesh.visible = true;
      slot.mesh.position.set(x, y, z);
      slot.mesh.rotation.set(opts.rx ?? 0, opts.ry ?? 0, opts.rz ?? 0);
      slot.mesh.scale.setScalar(opts.scale ?? 1.0);
      if (slot.mesh.material instanceof THREE.ShaderMaterial) {
        slot.mesh.material.uniforms["uColor"].value.setHex(colorHex);
        slot.mesh.material.uniforms["uOpacity"].value = opts.opacity ?? 0.24;
      } else {
        (slot.mesh.material as THREE.MeshBasicMaterial).color.setHex(colorHex);
      }
      slot.vx = opts.vx ?? 0;
      slot.vy = opts.vy ?? 0;
      slot.vz = opts.vz ?? 0;
      slot.life = 0;
      slot.maxLife = opts.maxLife ?? 0.3;
      slot.growRate = opts.growRate ?? 0;
      slot.baseOpacity = opts.opacity ?? 0.85;
    };

    // Pooled bespoke Energy VFX per blade preset
    const emitBladeSignatureVfx = (actor: ArenaSimulation["p1"]) => {
      const preset = getBladeCombatConfig(actor.build.layerId).presentation.energyPreset;
      const x = actor.x;
      const y = actor.y;
      const z = actor.z;
      if (preset === "jagged_cyan_lightning") {
        for (let i = 0; i < 4; i++) {
          const ang = (i / 4) * Math.PI * 2 + Math.random() * 0.5;
          spawnPoolParticle(boltPool, x + Math.cos(ang) * 0.45, y + 0.3, z + Math.sin(ang) * 0.45, i % 2 === 0 ? 0x00e5ff : 0xbae6fd, {
            rx: Math.random() * 0.8,
            ry: ang,
            rz: (Math.random() - 0.5) * 1.4,
            vx: actor.vx * 0.35,
            vy: 0.6,
            vz: actor.vz * 0.35,
            maxLife: 0.22,
            opacity: 0.92,
          });
        }
      } else if (preset === "twin_slash_embers") {
        for (let i = 0; i < 2; i++) {
          spawnPoolParticle(slashPool, x, y + 0.24 + i * 0.14, z, i === 0 ? 0xef4444 : 0xff5a1f, {
            rx: 0.25 - i * 0.5,
            ry: Math.atan2(actor.vx, actor.vz) + (i === 0 ? 0.45 : -0.45),
            scale: 1.25,
            maxLife: 0.26,
            growRate: 3.5,
            opacity: 0.88,
          });
        }
        for (let i = 0; i < 6; i++) {
          const ang = Math.random() * Math.PI * 2;
          sharedVfx.emitParticle({
            x,
            y: y + 0.18,
            z,
            vx: Math.cos(ang) * 3.8,
            vy: 2.0 + Math.random() * 2.2,
            vz: Math.sin(ang) * 3.8,
            life: 0.42,
            size: 0.28,
            colorHex: i % 2 === 0 ? 0xff3b1f : 0xfbbf24,
            mode: 1,
          });
        }
      } else if (preset === "gold_shockwave_crown") {
        spawnPoolParticle(wavePool, x, y + 0.16, z, 0xfacc15, {
          scale: 0.95,
          maxLife: 0.34,
          growRate: 10.5,
          opacity: 0.78,
        });
        for (let i = 0; i < 5; i++) {
          const ang = (i / 5) * Math.PI * 2;
          spawnPoolParticle(boltPool, x + Math.cos(ang) * 0.5, y + 0.45, z + Math.sin(ang) * 0.5, i % 2 === 0 ? 0xfacc15 : 0xfef08a, {
            rx: 0.12,
            ry: ang,
            rz: 0.18,
            vy: 2.2,
            scale: 1.15,
            maxLife: 0.28,
            opacity: 0.86,
          });
        }
      } else if (preset === "violet_moon_mist") {
        for (let i = 0; i < 2; i++) {
          spawnPoolParticle(slashPool, x, y + 0.22, z, i === 0 ? 0xa855f7 : 0xe879f9, {
            ry: Math.atan2(actor.vx, actor.vz) + i * Math.PI * 0.7,
            scale: 1.35,
            maxLife: 0.30,
            growRate: 3.0,
            opacity: 0.84,
          });
        }
        for (let i = 0; i < 4; i++) {
          const ang = (i / 4) * Math.PI * 2;
          spawnPoolParticle(dustPool, x + Math.cos(ang) * 0.42, y + 0.18, z + Math.sin(ang) * 0.42, 0x7c3aed, {
            vx: Math.cos(ang) * 2.4,
            vy: 0.8,
            vz: Math.sin(ang) * 2.4,
            scale: 1.2,
            maxLife: 0.44,
            growRate: 1.8,
            opacity: 0.48,
          });
        }
      } else if (preset === "cyan_runes_shards") {
        spawnPoolParticle(wavePool, x, y + 0.14, z, 0x22d3ee, {
          scale: 1.0,
          maxLife: 0.32,
          growRate: 8.8,
          opacity: 0.76,
        });
        for (let i = 0; i < 5; i++) {
          const ang = (i / 5) * Math.PI * 2 + Math.random() * 0.3;
          spawnPoolParticle(debrisPool, x + Math.cos(ang) * 0.35, y + 0.2, z + Math.sin(ang) * 0.35, i % 2 === 0 ? 0x92400e : 0xb45309, {
            rx: Math.random() * 2,
            ry: ang,
            rz: Math.random() * 2,
            vx: Math.cos(ang) * 5.2,
            vy: 3.0 + Math.random() * 2.0,
            vz: Math.sin(ang) * 5.2,
            scale: 1.05,
            maxLife: 0.42,
            opacity: 0.9,
          });
        }
      }
    };

    // Pooled Dodge Trail per blade preset (electric blink, claw mark, gold shield flash, wolf blur, stone brace)
    const emitBladeDodgeTrail = (actor: ArenaSimulation["p1"], x: number, y: number, z: number, colorHex: string) => {
      const preset = getBladeCombatConfig(actor.build.layerId).presentation.dodgeTrailPreset;
      const baseColorNum = parseInt(colorHex.replace("#", ""), 16) || 0x38bdf8;
      spawnPoolParticle(dashGhostPool, x, y + 0.02, z, baseColorNum, {
        rx: actor.tiltX,
        ry: actor.spinAngle,
        rz: actor.tiltZ,
        scale: 1.0,
        maxLife: BATTLE_CONFIG.trails.ghostLifeSec,
        growRate: 0.28,
        opacity: BATTLE_CONFIG.trails.ghostMaxOpacity,
      });

      if (preset === "electric_blink") {
        for (let b = 0; b < 5; b++) {
          const ang = (b / 5) * Math.PI * 2 + Math.random() * 0.4;
          spawnPoolParticle(boltPool, x + Math.cos(ang) * 0.35, y + 0.28, z + Math.sin(ang) * 0.35, b % 2 === 0 ? 0x00e5ff : 0xe0f2fe, {
            rx: Math.random() * 1.1,
            ry: ang,
            rz: (Math.random() - 0.5) * 1.2,
            vx: actor.vx * 0.25,
            vy: 0.4,
            vz: actor.vz * 0.25,
            scale: 1.1,
            maxLife: 0.22,
            opacity: 0.94,
          });
        }
        spawnPoolParticle(wavePool, x, y + 0.14, z, 0x00e5ff, {
          scale: 0.8,
          maxLife: 0.24,
          growRate: 8.5,
          opacity: 0.72,
        });
      } else if (preset === "claw_afterimage") {
        const moveAng = Math.atan2(actor.vx, actor.vz);
        for (let c = -1; c <= 1; c++) {
          spawnPoolParticle(turnLinePool, x + Math.cos(moveAng) * c * 0.26, y + 0.24, z - Math.sin(moveAng) * c * 0.26, 0xef4444, {
            ry: moveAng,
            scale: 1.3,
            maxLife: 0.28,
            opacity: 0.92,
          });
        }
        spawnPoolParticle(slashPool, x, y + 0.2, z, 0xff5a1f, {
          ry: moveAng,
          scale: 1.15,
          maxLife: 0.24,
          growRate: 3.0,
          opacity: 0.85,
        });
      } else if (preset === "gold_shield_flash") {
        spawnPoolParticle(domePool, x, y + 0.18, z, 0xfacc15, {
          scale: 1.2,
          maxLife: 0.26,
          growRate: 3.2,
          opacity: 0.62,
        });
        spawnPoolParticle(wavePool, x, y + 0.14, z, 0xfef08a, {
          scale: 0.9,
          maxLife: 0.26,
          growRate: 7.8,
          opacity: 0.74,
        });
      } else if (preset === "ghost_wolf_blur") {
        const vSpd = Math.hypot(actor.vx, actor.vz) || 1;
        const nx = actor.vx / vSpd;
        const nz = actor.vz / vSpd;
        for (let g = 1; g <= 2; g++) {
          spawnPoolParticle(afterimagePool, x - nx * g * 0.42, y + 0.16, z - nz * g * 0.42, g === 1 ? 0xa855f7 : 0xc084fc, {
            scale: 1.25 - g * 0.12,
            maxLife: 0.30 + g * 0.04,
            growRate: 1.2,
            opacity: 0.52,
          });
        }
        spawnPoolParticle(dustPool, x, y + 0.16, z, 0x7c3aed, {
          scale: 1.25,
          maxLife: 0.38,
          growRate: 1.6,
          opacity: 0.46,
        });
      } else if (preset === "stone_wall_brace") {
        spawnPoolParticle(scorchPool, x, getDishHeight(x, z, stadium) + 0.03, z, 0xd97706, {
          scale: 1.15,
          maxLife: 1.8,
          growRate: 0.1,
          opacity: 0.45,
        });
        spawnPoolParticle(wavePool, x, y + 0.14, z, 0x22d3ee, {
          scale: 0.85,
          maxLife: 0.26,
          growRate: 8.2,
          opacity: 0.72,
        });
        for (let d = 0; d < 4; d++) {
          const ang = (d / 4) * Math.PI * 2 + 0.3;
          spawnPoolParticle(debrisPool, x + Math.cos(ang) * 0.3, y + 0.18, z + Math.sin(ang) * 0.3, 0x92400e, {
            rx: 1.0,
            ry: ang,
            vx: Math.cos(ang) * 4.4,
            vy: 2.6,
            vz: Math.sin(ang) * 4.4,
            scale: 1.0,
            maxLife: 0.36,
            opacity: 0.9,
          });
        }
      }
    };

    let clashPulse = 0;
    let physicsAccumulator = 0;
    let lastAwakeningWallMs = -10000;
    let slowMoTimer = 0;
    let cutsceneSlowMoTimer = 0;
    let finishSlowMoTimer = 0;
    let finishBannerTimer = 0;
    let p1BurstT = 0;
    let p2BurstT = 0;
    let fovKickTimer = 0;
    let heavyZoomTimer = 0;
    let heavyZoomTarget: { x: number; y: number; z: number } | null = null;
    let tipSparkAccum = 0;
    let dashRingAccum = 0;
    let dashGhostAccum = 0;
    let currentTimeScale = 1.0;
    let clashCineCooldown = 0;
    let lastFlashAtMs = -10000;
    let contactFlashTimer = 0;
    let edgeLightTimer = 0;
    let arenaDimTimer = 0;
    let contactFlashColorHex = 0x38bdf8;
    const flashParseColor = new THREE.Color();
    let clashCine: {
      active: boolean;
      t: number;
      cx: number;
      cy: number;
      cz: number;
      startYaw: number;
    } | null = null;
    let pendingResultTriggered = false;
    let shakeIntensity = 0;
    let flashResetTimer: number | null = null;
    let speedLinesResetTimer: number | null = null;
    let slowMoBadgeResetTimer: number | null = null;
    let bannerResetTimer: number | null = null;

    const showBanner = (text: string | null, autoHideMs = 1350) => {
      if (!text) {
        if (bannerBoxRef.current) bannerBoxRef.current.style.opacity = "0";
        return;
      }
      const lyr = getLayerById(p1Build.layerId);
      announceCutsceneRef.current({
        owner: "p1",
        badgeLabel: "ARENA ANNOUNCEMENT",
        ownerName: p1NameRef.current,
        bladeName: lyr.name,
        elementLabel: lyr.elementLabel ?? lyr.subtitle,
        specialName: text,
        abilityName: "BATTLE FEED",
        abilityDesc: lyr.subtitle,
        image: lyr.cutsceneImage,
        accentColor: lyr.emissiveColor,
        durationMs: autoHideMs,
      });
    };

    type AwakeningSequenceState = {
      active: boolean;
      owner: "p1" | "p2";
      t: number;
      variantHint: string;
      theme: ReturnType<typeof getBladeVfxTheme>;
      chargeParticleAccum: number;
      roarFired: boolean;
      strikeFired: boolean;
      strikeImpactDone: boolean;
      aftermathFired: boolean;
      orbitStartYaw: number;
      behindDirX: number;
      behindDirZ: number;
    };
    let awakenSeq: AwakeningSequenceState | null = null;
    const awakenQueue: Array<"p1" | "p2"> = [];

    const beginAwakeningSequence = (
      who: "p1" | "p2",
      simState: ArenaSimulation,
      ultMoveBanner?: { name: string; cost: number; banner?: string; colorHex: string }
    ) => {
      const nowAwkMs = performance.now();
      if ((awakenSeq && awakenSeq.active) || (!ultMoveBanner && nowAwkMs - lastAwakeningWallMs < 5000)) {
        if ((!awakenSeq || awakenSeq.owner !== who) && !awakenQueue.includes(who)) {
          awakenQueue.push(who);
        }
        return;
      }
      lastAwakeningWallMs = nowAwkMs;
      soundEngine.playAwakening();
      const activeBlade = who === "p1" ? simState.p1 : simState.p2;
      const activeLayer =
        who === "p1" ? getLayerById(p1Build.layerId) : getLayerById(p2Build.layerId);
      const ownerLabel = who === "p1" ? p1NameRef.current : p2NameRef.current;
      const theme = getBladeVfxTheme(activeBlade.build.layerId, ownerLabel);
      summonCircle.setThemeColors(theme.primaryHex, theme.emissiveHex, theme.secondaryHex);

      // Compute fixed unit direction behind top relative to current camera so Beast rises cleanly behind it
      const dirX = activeBlade.x - camera.position.x;
      const dirZ = activeBlade.z - camera.position.z;
      const dirLen = Math.hypot(dirX, dirZ) || 1;

      awakenSeq = {
        active: true,
        owner: who,
        t: 0,
        variantHint: ownerLabel,
        theme,
        chargeParticleAccum: 0,
        roarFired: false,
        strikeFired: false,
        strikeImpactDone: false,
        aftermathFired: false,
        orbitStartYaw: orbitYawRef.current,
        behindDirX: dirX / dirLen,
        behindDirZ: dirZ / dirLen,
      };
      skipAwakeningRef.current = () => {
        if (!awakenSeq || !awakenSeq.active || awakenSeq.t >= 2.3) return;
        awakenSeq.t = 2.3;
        awakenSeq.strikeFired = true;
        currentTimeScale = 1.0;
        setCutscene(null);
      };

      setCanSkipAwakening(hasViewedAwakeningRef.current);
      spawnElementalBurst(
        activeBlade.x,
        activeBlade.y,
        activeBlade.z,
        activeBlade.build.layerId
      );
      announceCutsceneRef.current({
        owner: who,
        badgeLabel: who === "p1" ? "P1 BEAST AWAKENING" : "ENEMY BEAST AWAKENING",
        ownerName: ownerLabel,
        bladeName: activeBlade.build.name || (ownerLabel.toUpperCase().includes("VULCAN") ? "Vulcan Torq" : activeLayer.name),
        elementLabel: ownerLabel.toUpperCase().includes("VULCAN")
          ? "MOLTEN FORGE"
          : activeLayer.elementLabel ?? activeLayer.subtitle,
        specialName: ultMoveBanner
          ? ultMoveBanner.name.toUpperCase()
          : ownerLabel.toUpperCase().includes("VULCAN")
          ? "MOLTEN FORGE ERUPTION"
          : activeLayer.specialName,
        abilityName: ultMoveBanner ? `${ultMoveBanner.cost} SPIRIT` : activeLayer.awakeningAbilityName,
        abilityDesc: activeLayer.awakeningAbilityDesc,
        image: ultMoveBanner?.banner ?? activeLayer.cutsceneImage,
        accentColor: ultMoveBanner?.colorHex ?? (ownerLabel.toUpperCase().includes("VULCAN")
          ? "#f97316"
          : activeLayer.emissiveColor),
        durationMs: Math.max(1400, BATTLE_CONFIG.hud.bannerDurationMs),
        exactDuration: true,
        priority: true,
        priorityDurationMs: 1400,
      });
      triggerSpeedLines(650);
    };

    const triggerContactFlash = (x: number, y: number, z: number, cssOrHex: string | number) => {
      const colorNum =
        typeof cssOrHex === "number"
          ? cssOrHex
          : flashParseColor.set(cssOrHex || "#38bdf8").getHex();

      const spawnFlashSparks = (count: number) => {
        for (let i = 0; i < count; i++) {
          const sSlot = allocSlot(sparkPool);
          sSlot.active = true;
          sSlot.mesh.visible = true;
          const ang = (i / Math.max(1, count)) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
          const spd = 7.2 + (i % 3) * 2.5;
          sSlot.mesh.position.set(x + Math.cos(ang) * 0.2, y + 0.14, z + Math.sin(ang) * 0.2);
          sSlot.mesh.rotation.set(0, -ang, 0);
          sSlot.mesh.scale.setScalar(0.95);
          (sSlot.mesh.material as THREE.MeshBasicMaterial).color.setHex(i % 3 === 0 ? 0xffffff : colorNum);
          sSlot.vx = Math.cos(ang) * spd;
          sSlot.vy = 2.4 + (i % 4) * 0.85;
          sSlot.vz = Math.sin(ang) * spd;
          sSlot.life = 0;
          sSlot.maxLife = 0.28;
          sSlot.growRate = 0;
          sSlot.baseOpacity = 0.85;
        }
      };

      // Reduce flashing: replace contact flash with a soft shockwave ring + sparks (never strobes or dims)
      if (reducedFlashRef.current) {
        sharedVfx.emitShockwave(x, y + 0.14, z, colorNum, 7.5, 0.34, 0.80);
        spawnFlashSparks(12);
        return;
      }

      // >= 0.5s cooldown between flashes: if more events arrive early, skip the flash and keep the sparks
      const nowMs = performance.now();
      if (nowMs - lastFlashAtMs < 500) {
        spawnFlashSparks(10);
        return;
      }
      lastFlashAtMs = nowMs;

      contactFlashColorHex = colorNum;
      contactFlashOuterMat.color.setHex(colorNum);
      contactFlashOuterMat.opacity = 0.92;
      contactFlashCoreMat.opacity = 0.96;
      contactFlashOuter.position.set(x, y + 0.15, z);
      contactFlashCore.position.set(x, y + 0.15, z);
      contactFlashOuter.visible = true;
      contactFlashCore.visible = true;
      contactFlashTimer = 0.15;
      edgeLightTimer = 0.15;
      arenaDimTimer = 0.20;
      // Replaces "speed lines only" at 0.00s: show flash and speed lines together
      triggerSpeedLines(280);
    };

    const triggerSpeedLines = (ms: number) => {
      if (reducedFlashRef.current) return;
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
      physicsAccumulator = 0;
      lastAwakeningWallMs = -10000;
      slowMoTimer = 0;
      cutsceneSlowMoTimer = 0;
      finishSlowMoTimer = 0;
      finishBannerTimer = 0;
      p1BurstT = 0;
      p2BurstT = 0;
      fovKickTimer = 0;
      heavyZoomTimer = 0;
      heavyZoomTarget = null;
      tipSparkAccum = 0;
      dashRingAccum = 0;
      dashGhostAccum = 0;
      clashCineCooldown = 0;
      clashCine = null;
      awakenSeq = null;
      awakenQueue.length = 0;
      targetLockGroup.visible = false;
      counterRingMesh.visible = false;
      p1ShieldSphere.visible = false;
      p2ShieldSphere.visible = false;
      awakenLightOrb.visible = false;
      awakenPillar.visible = false;
      awakenStrikeOrb.visible = false;
      setFinishBanner(null);
      p1LastMoveLabel = "";
      p1LastMoveColor = p1TrailHex;
      p1LastMoveStart = 0;
      p1LastMoveUntil = 0;
      p2LastMoveLabel = "";
      p2LastMoveColor = p2TrailHex;
      p2LastMoveStart = 0;
      p2LastMoveUntil = 0;
      critTagState.until = 0;
      critTagState.text = "";
      fpsFrames = 0;
      fpsAccum = 0;
      maxFrameMs = 0;
      stutterCount = 0;
      warmupFrames = 10;
      summonCircle.update(0, 0, 0, 0);
      builtStadium.mapBlocks.forEach((blk) => {
        blk.group.visible = true;
        blk.bodyMat.color.setHex(0xf59e0b);
        blk.bodyMat.emissive.setHex(0xd97706);
        blk.hpFillMesh.scale.x = 1;
        blk.hpFillMat.color.setHex(0xfacc15);
      });
      p1AwakenBeast.group.visible = false;
      p2AwakenBeast.group.visible = false;
      (scene.background as THREE.Color).setHex(0x02040a);
      hemi.intensity = 0.54;
      keyLight.intensity = 2.15;
      topFillLight.intensity = 0.90;
      rimCyan.intensity = 1.35;
      rimCool.intensity = 0.95;
      setCanSkipAwakening(false);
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
      vfx.reset();
      sharedVfx.reset();
      [p1Rig, p2Rig].forEach((rig) => {
        rig.spinner.visible = true;
        rig.layerGroup.position.set(0, 0, 0);
        rig.layerGroup.rotation.set(0, 0, 0);
        rig.discGroup.position.set(0, 0, 0);
      });
      (p1TrailMesh.geometry.attributes.position as THREE.BufferAttribute).array.fill(0);
      p1TrailMesh.geometry.attributes.position.needsUpdate = true;
      (p2TrailMesh.geometry.attributes.position as THREE.BufferAttribute).array.fill(0);
      p2TrailMesh.geometry.attributes.position.needsUpdate = true;
      (p1TipTrailMesh.geometry.attributes.position as THREE.BufferAttribute).array.fill(0);
      p1TipTrailMesh.geometry.attributes.position.needsUpdate = true;
      (p2TipTrailMesh.geometry.attributes.position as THREE.BufferAttribute).array.fill(0);
      p2TipTrailMesh.geometry.attributes.position.needsUpdate = true;
    };

    const spawnClashVfx = (
      x: number,
      y: number,
      z: number,
      force: number,
      isBurst: boolean,
      isDashClash: boolean,
      dirX = 1,
      dirZ = 0
    ) => {
      clashPulse = Math.min(1.0, clashPulse + (isBurst ? 0.95 : isDashClash ? 0.65 : 0.42 + force * 0.22));
      const p1ColHex = p1BaseTrailColor.getHex();
      const p2ColHex = p2BaseTrailColor.getHex();
      sharedVfx.emitCollision(
        x,
        y,
        z,
        force,
        isDashClash ? p1ColHex : p2ColHex,
        isDashClash,
        isBurst,
        dirX,
        dirZ
      );

      // Pooled spark spray focused along the real impact direction (forward jet + minor ricochet)
      const isLightClash = !isBurst && !isDashClash && force < BATTLE_CONFIG.heavyHit.impactForceThreshold;
      const sparkCount = isLightClash
        ? 6
        : Math.min(BATTLE_CONFIG.flash.maxClashParticles - 4, isBurst ? 14 : Math.round(7 + force * 4));
      const baseAngle = Math.atan2(dirZ, dirX);
      for (let i = 0; i < sparkCount; i++) {
        const s = allocSlot(sparkPool);
        s.active = true;
        s.mesh.visible = true;
        const forwardJet = i % 4 !== 3;
        const angle = (forwardJet ? baseAngle : baseAngle + Math.PI) + (Math.random() - 0.5) * 0.72;
        s.mesh.position.set(x + Math.cos(angle) * 0.24, y + 0.10, z + Math.sin(angle) * 0.24);
        const speed = (isBurst ? 11.5 : 8.2) * (0.68 + Math.random() * 0.56);
        s.mesh.rotation.set(0, -angle, 0);
        s.mesh.scale.setScalar(0.85);
        (s.mesh.material as THREE.MeshBasicMaterial).color.setHex(
          isBurst && i % 3 === 2 ? 0xfacc15 : i % 3 === 1 ? 0xf97316 : i % 2 === 0 ? p1ColHex : p2ColHex
        );
        s.vx = Math.cos(angle) * speed;
        s.vy = 2.2 + Math.random() * 3.8;
        s.vz = Math.sin(angle) * speed;
        s.life = 0;
        s.maxLife = isBurst ? 0.42 : 0.25;
        s.growRate = 0;
        s.baseOpacity = 0.76;
      }

      const chipCount = isBurst ? 4 : 2;
      for (let i = 0; i < chipCount; i++) {
        const c = allocSlot(chipPool);
        c.active = true;
        c.mesh.visible = true;
        c.mesh.position.set(x, y, z);
        const angle = Math.random() * Math.PI * 2;
        const speed = 5 + Math.random() * 5;
        (c.mesh.material as THREE.MeshBasicMaterial).color.setHex(0x090d1a);
        c.vx = Math.cos(angle) * speed;
        c.vy = 2.2 + Math.random() * 3.5;
        c.vz = Math.sin(angle) * speed;
        c.life = 0;
        c.maxLife = 0.32;
        c.growRate = 0;
        c.baseOpacity = 0.85;
      }

      // Single crisp colored shockwave ring (no pure-white dome or giant slash overlays)
      const outer = allocSlot(wavePool);
      outer.active = true;
      outer.mesh.visible = true;
      outer.mesh.position.set(x, y + 0.08, z);
      outer.mesh.scale.setScalar(0.9);
      (outer.mesh.material as THREE.MeshBasicMaterial).color.setHex(isBurst ? 0xfacc15 : 0x22d3ee);
      outer.vx = 0;
      outer.vy = 0;
      outer.vz = 0;
      outer.life = 0;
      outer.maxLife = isBurst ? 0.42 : 0.24;
      outer.growRate = isBurst ? 11 : 7.5;
      outer.baseOpacity = 0.55;

      // === ENVIRONMENTAL DESTRUCTION: FLOOR SCRATCH & SCORCH DECALS ===
      if (force > 0.30 || isDashClash || isBurst) {
        const sc = allocSlot(scorchPool);
        sc.active = true;
        sc.mesh.visible = true;
        const dishY = getDishHeight(x, z, stadium);
        sc.mesh.position.set(x, dishY + 0.035, z);
        sc.mesh.rotation.set(0, Math.random() * Math.PI * 2, 0);
        sc.mesh.scale.setScalar(isBurst ? 1.45 : isDashClash ? 1.15 : 0.82);
        (sc.mesh.material as THREE.MeshBasicMaterial).color.setHex(
          isBurst ? 0xf97316 : isDashClash ? 0x38bdf8 : 0xf59e0b
        );
        sc.vx = 0;
        sc.vy = 0;
        sc.vz = 0;
        sc.life = 0;
        sc.maxLife = isBurst ? 3.5 : 2.2;
        sc.growRate = 0.14;
        sc.baseOpacity = isBurst ? 0.48 : 0.32;
      }
    };

    const spawnElementalBurst = (x: number, y: number, z: number, layerId: string) => {
      const theme = getBladeVfxTheme(layerId);
      const bladeCfg = getBladeCombatConfig(layerId);
      clashPulse = Math.min(1.0, clashPulse + 0.85);

      const wave = allocSlot(wavePool);
      wave.active = true;
      wave.mesh.visible = true;
      wave.mesh.position.set(x, y + 0.14, z);
      wave.mesh.scale.setScalar(0.95);
      (wave.mesh.material as THREE.MeshBasicMaterial).color.setHex(theme.primaryHex);
      wave.vx = 0;
      wave.vy = bladeCfg.vfx.shockWaveVy;
      wave.vz = 0;
      wave.life = 0;
      wave.maxLife = 0.42;
      wave.growRate = 10;
      wave.baseOpacity = 0.52;

      for (let s = 0; s < 10; s++) {
        const sp = allocSlot(sparkPool);
        sp.active = true;
        sp.mesh.visible = true;
        const ang = (s / 10) * Math.PI * 2 + Math.random() * 0.25;
        sp.mesh.position.set(x + Math.cos(ang) * 0.35, y + 0.16, z + Math.sin(ang) * 0.35);
        const spd = bladeCfg.vfx.sparkSpeed;
        sp.mesh.rotation.set(0, -ang, 0);
        sp.mesh.scale.setScalar(0.85);
        (sp.mesh.material as THREE.MeshBasicMaterial).color.setHex(
          s % 2 === 0 ? theme.emissiveHex : theme.sparkHex
        );
        sp.vx = Math.cos(ang) * spd;
        sp.vy = bladeCfg.vfx.sparkVyBase + Math.random() * bladeCfg.vfx.sparkVySpread;
        sp.vz = Math.sin(ang) * spd;
        sp.life = 0;
        sp.maxLife = 0.38;
        sp.growRate = 0;
        sp.baseOpacity = 0.72;
      }
    };

    const spawnEnergyCrack = (x: number, z: number, colorHex: number, scale = 1.0) => {
      const ck = allocSlot(crackPool);
      ck.active = true;
      ck.mesh.visible = true;
      const dishY = getDishHeight(x, z, stadium);
      ck.mesh.position.set(x, dishY + 0.042, z);
      ck.mesh.rotation.set(0, Math.random() * Math.PI * 2, 0);
      ck.mesh.scale.setScalar(scale);
      (ck.mesh.material as THREE.MeshBasicMaterial).color.setHex(colorHex);
      ck.vx = 0;
      ck.vy = 0;
      ck.vz = 0;
      ck.life = 0;
      ck.maxLife = 2.4;
      ck.growRate = 0.12;
      ck.baseOpacity = 0.72;
    };

    const spawnSurgePillar = (x: number, z: number, colorHex: number, maxLife = 0.55) => {
      const p = allocSlot(surgePillarPool);
      p.active = true;
      p.mesh.visible = true;
      const dishY = getDishHeight(x, z, stadium);
      p.mesh.position.set(x, dishY + 4.75, z);
      p.mesh.scale.set(0.65, 0.15, 0.65);
      (p.mesh.material as THREE.MeshBasicMaterial).color.setHex(colorHex);
      p.vx = 0;
      p.vy = 0;
      p.vz = 0;
      p.life = 0;
      p.maxLife = maxLife;
      p.growRate = 0;
      p.baseOpacity = 0.85;
    };

    const spawnApexSlashArc = (x: number, y: number, z: number, nx: number, nz: number, colorHex: number, rollOffset = 0) => {
      const arc = allocSlot(apexSlashPool);
      arc.active = true;
      arc.mesh.visible = true;
      arc.mesh.position.set(x, y + 0.55, z);
      arc.mesh.rotation.set(rollOffset, Math.atan2(nx, nz) - Math.PI * 0.39, 0);
      arc.mesh.scale.setScalar(0.7);
      (arc.mesh.material as THREE.MeshBasicMaterial).color.setHex(colorHex);
      arc.vx = 0;
      arc.vy = 0;
      arc.vz = 0;
      arc.life = 0;
      arc.maxLife = 0.32;
      arc.growRate = 0;
      arc.baseOpacity = 0.95;
    };

    const spawnDualShockwave = (x: number, y: number, z: number, colorHex: number, growRate = 11) => {
      const outer = allocSlot(wavePool);
      outer.active = true;
      outer.mesh.visible = true;
      outer.mesh.position.set(x, y + 0.10, z);
      outer.mesh.scale.setScalar(0.8);
      (outer.mesh.material as THREE.MeshBasicMaterial).color.setHex(colorHex);
      outer.vx = 0;
      outer.vy = 0;
      outer.vz = 0;
      outer.life = 0;
      outer.maxLife = 0.42;
      outer.growRate = growRate;
      outer.baseOpacity = 0.82;

      const core = allocSlot(wavePool);
      core.active = true;
      core.mesh.visible = true;
      core.mesh.position.set(x, y + 0.13, z);
      core.mesh.scale.setScalar(0.5);
      (core.mesh.material as THREE.MeshBasicMaterial).color.setHex(0xffffff);
      core.vx = 0;
      core.vy = 0;
      core.vz = 0;
      core.life = 0;
      core.maxLife = 0.24;
      core.growRate = growRate * 1.15;
      core.baseOpacity = 0.92;
    };

    const spawnMeteorExplosion = (x: number, y: number, z: number, colorHexStr: string) => {
      const hex = parseInt(colorHexStr.replace("#", ""), 16) || 0xf97316;
      clashPulse = Math.min(1.0, clashPulse + 0.75);
      shakeIntensity = Math.max(shakeIntensity, reducedFlashRef.current ? 0.05 : 0.16);

      const sc = allocSlot(scorchPool);
      sc.active = true;
      sc.mesh.visible = true;
      sc.mesh.position.set(x, y, z);
      sc.mesh.rotation.set(0, Math.random() * Math.PI * 2, 0);
      sc.mesh.scale.setScalar(1.65);
      (sc.mesh.material as THREE.MeshBasicMaterial).color.setHex(hex);
      sc.vx = 0;
      sc.vy = 0;
      sc.vz = 0;
      sc.life = 0;
      sc.maxLife = 3.2;
      sc.growRate = 0.2;
      sc.baseOpacity = 0.45;

      const wv = allocSlot(wavePool);
      wv.active = true;
      wv.mesh.visible = true;
      wv.mesh.position.set(x, y + 0.08, z);
      wv.mesh.scale.setScalar(1.0);
      (wv.mesh.material as THREE.MeshBasicMaterial).color.setHex(hex);
      wv.vx = 0;
      wv.vy = 0;
      wv.vz = 0;
      wv.life = 0;
      wv.maxLife = 0.42;
      wv.growRate = 12;
      wv.baseOpacity = 0.72;

      for (let i = 0; i < 12; i++) {
        const sp = allocSlot(sparkPool);
        sp.active = true;
        sp.mesh.visible = true;
        const ang = (i / 12) * Math.PI * 2;
        const spd = 7.5 + (i % 3) * 2.2;
        sp.mesh.position.set(x, y + 0.16, z);
        sp.mesh.rotation.set(0, -ang, 0);
        sp.mesh.scale.setScalar(0.95);
        (sp.mesh.material as THREE.MeshBasicMaterial).color.setHex(i % 2 === 0 ? hex : 0xfacc15);
        sp.vx = Math.cos(ang) * spd;
        sp.vy = 3.2 + (i % 4) * 0.9;
        sp.vz = Math.sin(ang) * spd;
        sp.life = 0;
        sp.maxLife = 0.36;
        sp.growRate = 0;
        sp.baseOpacity = 0.78;
      }
    };

    // Unified Hybrid Controls: One input layer normalizing desktop keys, mouse, and floating touch joystick + action pad
    const inputLayer = new UnifiedInputState(
      (mode) => setInputMode(mode),
      (joy: JoystickVisualState) => {
        const ring = joyVisualRef.current;
        const knob = joyKnobRef.current;
        if (!ring || !knob) return;
        if (!joy.active) {
          ring.style.opacity = "0";
          return;
        }
        ring.style.opacity = "1";
        ring.style.transform = `translate3d(${joy.originX.toFixed(1)}px, ${joy.originY.toFixed(1)}px, 0) translate(-50%, -50%)`;
        knob.style.transform = `translate3d(${joy.knobX.toFixed(1)}px, ${joy.knobY.toFixed(1)}px, 0)`;
      }
    );
    inputLayerRef.current = inputLayer;
    const keys = inputLayer.keys;
    let lastArrowTapCode = "";
    let lastArrowTapMs = 0;
    let lastHorizTapCode = "";
    let lastHorizTapMs = 0;
    let lastVertTapCode = "";
    let lastVertTapMs = 0;
    let lastSpaceJumpMs = 0;
    let lastXPressMs = 0;
    let lastWasdTapCode = "";
    let lastWasdTapMs = 0;
    let zConsumedAsCombo = false;
    let lastLeftTouchTapMs = 0;

    const getTapAxes = (code: string, allowWasd: boolean): [number, number] | null => {
      if (code === "ArrowLeft" || (allowWasd && code === "KeyA")) return [-1, 0];
      if (code === "ArrowRight" || (allowWasd && code === "KeyD")) return [1, 0];
      if (code === "ArrowUp" || (allowWasd && code === "KeyW")) return [0, -1];
      if (code === "ArrowDown" || (allowWasd && code === "KeyS")) return [0, 1];
      return null;
    };

    const getHeldMoveAxes = (allowWasd: boolean): [number, number] => {
      const mx =
        (keys.has("ArrowRight") || (allowWasd && keys.has("KeyD")) ? 1 : 0) -
        (keys.has("ArrowLeft") || (allowWasd && keys.has("KeyA")) ? 1 : 0);
      const mz =
        (keys.has("ArrowDown") || (allowWasd && keys.has("KeyS")) ? 1 : 0) -
        (keys.has("ArrowUp") || (allowWasd && keys.has("KeyW")) ? 1 : 0);
      return [mx, mz];
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const ctrl = controlSettingsRef.current;
      const binds = ctrl.bindings;
      if (
        shouldBlockPageScroll(e, [
          binds.dash,
          binds.special,
          binds.ult,
          binds.flipSpin,
          binds.pause,
        ])
      ) {
        e.preventDefault();
      }
      if (showControlsModalRef.current) return;
      inputLayer.setMode("keyboard");
      keys.add(e.code);
      const allowWasd = p2ModeRef.current !== "local_p2";

      if (phaseRef.current === "prelaunch" && !e.repeat) {
        if (
          (!ctrl.classicControls && (e.code === binds.dash || e.code === "Enter")) ||
          (ctrl.classicControls && (e.code === "Space" || e.code === "Enter"))
        ) {
          const el = e.target as HTMLElement | null;
          const tag = el?.tagName;
          const isRangeInput = tag === "INPUT" && (el as HTMLInputElement).type === "range";
          const isTextEntry = (tag === "INPUT" && !isRangeInput) || tag === "TEXTAREA" || tag === "SELECT";
          if (!isTextEntry && (e.code === "Space" || e.code === binds.dash || tag !== "BUTTON")) {
            e.preventDefault();
            triggerConfirmRef.current();
          }
          return;
        }
        if ((!ctrl.classicControls && e.code === binds.flipSpin) || (ctrl.classicControls && e.code === "KeyK")) {
          e.preventDefault();
          triggerFlipSpinRef.current();
          return;
        }
      }

      if (phaseRef.current === "countdown" && !e.repeat && (e.code === binds.pause || e.code === "Escape")) {
        e.preventDefault();
        togglePauseRef.current();
        return;
      }

      if (phaseRef.current === "battling" && !e.repeat) {
        if ((!ctrl.classicControls && e.code === binds.pause) || e.code === "Escape") {
          e.preventDefault();
          if (awakenSeq && awakenSeq.active && hasViewedAwakeningRef.current) {
            skipAwakeningRef.current?.();
          } else {
            togglePauseRef.current();
          }
          return;
        }

        if (pausedRef.current) return;

        // Quick chase-camera Lock-On [L] and Shoulder Swap [O] ergonomics
        if (e.code === "KeyL") {
          setCameraLockOn((prev) => !prev);
          return;
        }
        if (e.code === "KeyO") {
          setCameraShoulder((prev) => (prev === 0 ? 1 : prev === 1 ? -1 : 0));
          return;
        }

        // Modern Easy Controls layout (1 unified action layer)
        if (!ctrl.classicControls) {
          if (e.code === binds.dash) {
            e.preventDefault();
            triggerConfirmRef.current();
            return;
          }
          if (e.code === binds.special) {
            e.preventDefault();
            triggerUnifiedSpecialRef.current();
            return;
          }
          if (e.code === binds.ult) {
            e.preventDefault();
            triggerManualSpecial("p1");
            return;
          }
          if (e.code === binds.flipSpin) {
            e.preventDefault();
            triggerFlipSpinRef.current();
            return;
          }
        }

        const nowMs = performance.now();
        const tapAxes = getTapAxes(e.code, allowWasd);
        if (tapAxes) {
          if (nowMs - lastXPressMs <= 130) {
            // Forgiving X-then-Arrow timing: holding/pressing Arrow right after X also triggers 360° Dodge!
            const [hx, hz] = getHeldMoveAxes(allowWasd);
            const [wx, wz] = toCameraWorldMove(hx || tapAxes[0], hz || tapAxes[1]);
            pendingActionsRef.current.p1DodgeDir = { x: wx, z: wz };
            lastXPressMs = 0;
          }
          if (lastArrowTapCode === e.code && nowMs - lastArrowTapMs <= 270) {
            const [wx, wz] = toCameraWorldMove(tapAxes[0], tapAxes[1]);
            pendingActionsRef.current.p1DodgeDir = { x: wx, z: wz };
            lastArrowTapCode = "";
            lastArrowTapMs = 0;
          } else {
            lastArrowTapCode = e.code;
            lastArrowTapMs = nowMs;
          }
          // Track opposite directional taps for sequential classic combos (←→+Z / ↓↑+Z)
          if (e.code === "ArrowLeft" || e.code === "ArrowRight" || (allowWasd && (e.code === "KeyA" || e.code === "KeyD"))) {
            if (lastHorizTapCode && lastHorizTapCode !== e.code && nowMs - lastHorizTapMs < 480) {
              lastHorizTapMs = nowMs;
            } else {
              lastHorizTapCode = e.code;
              lastHorizTapMs = nowMs;
            }
          }
          if (e.code === "ArrowUp" || e.code === "ArrowDown" || (allowWasd && (e.code === "KeyW" || e.code === "KeyS"))) {
            if (lastVertTapCode && lastVertTapCode !== e.code && nowMs - lastVertTapMs < 480) {
              lastVertTapMs = nowMs;
            } else {
              lastVertTapCode = e.code;
              lastVertTapMs = nowMs;
            }
          }
        }

        const sim = simRef.current;
        if (e.code === "KeyX") {
          lastXPressMs = nowMs;
          const [hx, hz] = getHeldMoveAxes(allowWasd);
          if (hx !== 0 || hz !== 0) {
            // X + held Arrow/WASD -> Reliable 360° Dodge in exact held direction!
            const [wx, wz] = toCameraWorldMove(hx, hz);
            pendingActionsRef.current.p1DodgeDir = { x: wx, z: wz };
            lastXPressMs = 0;
          } else if (sim && sim.p1.targetLockWindowTimer > 0) {
            pendingActionsRef.current.p1ComboMove = "target_lock_finisher";
          } else {
            triggerManualDodge();
          }
        } else if (e.code === "KeyZ" || (ctrl.classicControls && allowWasd && e.code === "KeyF")) {
          // Z -> Primary Strike Dash, Gold Target-Lock Finisher, Meteor Slam in air, or Zig-Zag/Signature via arrow rhythm
          zConsumedAsCombo = false;
          const upHeld = keys.has("ArrowUp") || (allowWasd && keys.has("KeyW"));
          if (sim && sim.p1.targetLockWindowTimer > 0) {
            pendingActionsRef.current.p1ComboMove = "target_lock_finisher";
            zConsumedAsCombo = true;
          } else if (
            sim &&
            (keys.has("Space") ||
              nowMs - lastSpaceJumpMs < 480 ||
              sim.p1.y > getDishHeight(sim.p1.x, sim.p1.z, sim.stadium) + 0.35)
          ) {
            pendingActionsRef.current.p1ComboMove = "meteor_strike";
            zConsumedAsCombo = true;
          } else if (lastHorizTapMs && nowMs - lastHorizTapMs < 360 && sim && sim.p1.comboArtCooldown <= 0 && !upHeld) {
            pendingActionsRef.current.p1ComboMove = "zigzag_blitz";
            zConsumedAsCombo = true;
          } else if (lastVertTapMs && nowMs - lastVertTapMs < 360 && sim && sim.p1.comboArtCooldown <= 0) {
            pendingActionsRef.current.p1ComboMove = "signature_art";
            zConsumedAsCombo = true;
          } else {
            pendingActionsRef.current.p1Action = "dash";
          }
        } else if (e.code === "KeyC" || e.code === "ShiftLeft" || e.code === "ShiftRight") {
          pendingActionsRef.current.p1Action = "guard";
          pendingActionsRef.current.p1BackHeld = keys.has("ArrowDown") || (allowWasd && keys.has("KeyS"));
        } else if (e.code === "Space" || e.code === "KeyJ") {
          lastSpaceJumpMs = nowMs;
          pendingActionsRef.current.p1Jump = true;
        } else if (e.code === "Digit1" || e.code === "KeyV") {
          pendingActionsRef.current.p1ComboMove = "zigzag_blitz";
        } else if (e.code === "Digit2" || e.code === "KeyB") {
          pendingActionsRef.current.p1ComboMove = "signature_art";
        } else if (e.code === "Digit3" || (allowWasd && e.code === "KeyT")) {
          pendingActionsRef.current.p1ComboMove =
            sim && sim.p1.targetLockWindowTimer > 0 ? "target_lock_finisher" : "aerial_intercept";
        } else if (e.code === "KeyQ") {
          if (sim && (sim.p1.counterLockWindowTimer > 0 || sim.p1.freeCounterTimer > 0)) {
            pendingActionsRef.current.p1ComboMove = "counter_lock_intercept";
          } else {
            pendingActionsRef.current.p1Action = "guard";
            pendingActionsRef.current.p1BackHeld = false;
          }
        } else if (e.code === "Digit4" || (allowWasd && e.code === "KeyR")) {
          triggerUnifiedSpecialRef.current();
        } else if (e.code === "KeyK") {
          triggerFlipSpinRef.current();
        } else if (e.code === "KeyE") {
          pendingActionsRef.current.p1Action = "special";
        }
      }

      if (p2ModeRef.current === "local_p2" && phaseRef.current === "battling" && !e.repeat) {
        const nowMs2 = performance.now();
        const wasdAxes: [number, number] | null =
          e.code === "KeyA" ? [-1, 0] : e.code === "KeyD" ? [1, 0] : e.code === "KeyW" ? [0, -1] : e.code === "KeyS" ? [0, 1] : null;
        if (wasdAxes) {
          if (lastWasdTapCode === e.code && nowMs2 - lastWasdTapMs <= 270) {
            const [wx2, wz2] = toCameraWorldMove(wasdAxes[0], wasdAxes[1]);
            pendingActionsRef.current.p2DodgeDir = { x: wx2, z: wz2 };
            lastWasdTapCode = "";
            lastWasdTapMs = 0;
          } else {
            lastWasdTapCode = e.code;
            lastWasdTapMs = nowMs2;
          }
        }
        if (e.code === "KeyY") {
          const p2hx = (keys.has("KeyD") ? 1 : 0) - (keys.has("KeyA") ? 1 : 0);
          const p2hz = (keys.has("KeyS") ? 1 : 0) - (keys.has("KeyW") ? 1 : 0);
          if (p2hx !== 0 || p2hz !== 0) {
            const [wx2, wz2] = toCameraWorldMove(p2hx, p2hz);
            pendingActionsRef.current.p2DodgeDir = { x: wx2, z: wz2 };
          } else {
            pendingActionsRef.current.p2Action = "dash";
          }
        }
        if (e.code === "KeyG") {
          const sim2 = simRef.current;
          if (sim2 && sim2.p2.targetLockWindowTimer > 0) {
            pendingActionsRef.current.p2ComboMove = "target_lock_finisher";
          } else {
            pendingActionsRef.current.p2Action = "dash";
          }
        }
        if (e.code === "KeyF") {
          pendingActionsRef.current.p2Action = "guard";
          pendingActionsRef.current.p2BackHeld = keys.has("KeyS");
        }
        if (e.code === "KeyT") pendingActionsRef.current.p2Jump = true;
        if (e.code === "KeyU") {
          const sim2 = simRef.current;
          if (sim2 && (sim2.p2.counterLockWindowTimer > 0 || sim2.p2.freeCounterTimer > 0)) {
            pendingActionsRef.current.p2ComboMove = "counter_lock_intercept";
          } else {
            pendingActionsRef.current.p2ComboMove =
              sim2 && sim2.p2.targetLockWindowTimer > 0 ? "target_lock_finisher" : "aerial_intercept";
          }
        }
        if (e.code === "KeyR") pendingActionsRef.current.p2Action = "special";
      }
    };
    const clearAllHeldInputs = () => {
      inputLayer.clearHeld();
      zConsumedAsCombo = false;
      pointerDragging = false;
      dragPointerId = null;
      pendingActionsRef.current.p1Action = null;
      pendingActionsRef.current.p1BackHeld = false;
      pendingActionsRef.current.p1DodgeDir = null;
      pendingActionsRef.current.p1Jump = false;
      pendingActionsRef.current.p1ComboMove = null;
      pendingActionsRef.current.p2Action = null;
      pendingActionsRef.current.p2BackHeld = false;
      pendingActionsRef.current.p2DodgeDir = null;
      pendingActionsRef.current.p2Jump = false;
      pendingActionsRef.current.p2ComboMove = null;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keys.delete(e.code);
      if (e.code === "KeyZ" || e.code === "KeyF") zConsumedAsCombo = false;
    };
    const onWindowBlur = () => clearAllHeldInputs();
    const onVisibilityChange = () => {
      if (document.hidden) clearAllHeldInputs();
    };
    const onGlobalPointerOrTouch = (e: PointerEvent | TouchEvent) => {
      if ("pointerType" in e) {
        if (e.pointerType === "touch") inputLayer.setMode("touch");
      } else {
        inputLayer.setMode("touch");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onWindowBlur);
    window.addEventListener("pagehide", onWindowBlur);
    window.addEventListener("pointercancel", onWindowBlur);
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pointerdown", onGlobalPointerOrTouch, { capture: true, passive: true });
    window.addEventListener("touchstart", onGlobalPointerOrTouch, { capture: true, passive: true });

    let pointerDragging = false;
    let dragPointerId: number | null = null;
    let dragStartX = 0;
    let dragStartY = 0;
    let lastPointerX = 0;
    let lastPointerY = 0;
    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === "touch") {
        inputLayer.setMode("touch");
        const rect = (container ?? renderer.domElement).getBoundingClientRect();
        const localX = e.clientX - rect.left;
        const localY = e.clientY - rect.top;
        const inStickHalf = controlSettingsRef.current.leftHanded
          ? localX >= rect.width * 0.48
          : localX <= rect.width * 0.52;
        // Floating half-screen joystick (mirrors right-half when Left-Handed is enabled)
        if (
          (phaseRef.current === "battling" || phaseRef.current === "countdown") &&
          !pausedRef.current &&
          inStickHalf &&
          inputLayer.joyPointerId === null
        ) {
          const nowTouchMs = performance.now();
          if (phaseRef.current === "battling" && nowTouchMs - lastLeftTouchTapMs <= 260) {
            lastLeftTouchTapMs = 0;
            triggerManualDodge();
          } else {
            lastLeftTouchTapMs = nowTouchMs;
          }
          try {
            renderer.domElement.setPointerCapture(e.pointerId);
          } catch {}
          inputLayer.startJoystick(e.pointerId, localX, localY);
          return;
        }
      }
      if (dragPointerId !== null) return;
      pointerDragging = true;
      dragPointerId = e.pointerId;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
    };
    const onPointerMove = (e: PointerEvent) => {
      if (inputLayer.joyPointerId === e.pointerId) {
        const rect = (container ?? renderer.domElement).getBoundingClientRect();
        inputLayer.moveJoystick(e.pointerId, e.clientX - rect.left, e.clientY - rect.top);
        return;
      }
      if (!pointerDragging || dragPointerId !== e.pointerId) return;
      orbitYawRef.current += (e.clientX - lastPointerX) * 0.008;
      orbitPitchRef.current = Math.max(
        0.22,
        Math.min(1.16, orbitPitchRef.current + (e.clientY - lastPointerY) * 0.006)
      );
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
    };
    const onPointerUp = (e: PointerEvent) => {
      if (inputLayer.endJoystick(e.pointerId)) return;
      if (dragPointerId === e.pointerId) {
        const dist = Math.hypot(e.clientX - dragStartX, e.clientY - dragStartY);
        if (dist < 7 && phaseRef.current === "battling" && !pausedRef.current) {
          const simNow = simRef.current;
          if (simNow && (simNow.p1.targetLockWindowTimer > 0 || simNow.p1.counterLockWindowTimer > 0 || clashCine?.active)) {
            triggerConfirmRef.current();
          }
        }
        pointerDragging = false;
        dragPointerId = null;
      }
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      cameraZoomRef.current = Math.max(
        0.72,
        Math.min(1.38, cameraZoomRef.current + Math.sign(e.deltaY) * 0.06)
      );
    };
    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    renderer.domElement.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);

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
    const resizeObs =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => onResize()) : null;
    resizeObs?.observe(container);

    let animId = 0;
    let lastTime = performance.now();
    let hudAccum = 0;
    let fpsFrames = 0;
    let fpsAccum = 0;
    let currentFps = 60;
    let maxFrameMs = 0;
    let stutterCount = 0;
    let warmupFrames = 6;
    const projVec = new THREE.Vector3();
    const camDirVec = new THREE.Vector3();
    const camPosTarget = new THREE.Vector3();
    const lookTarget = new THREE.Vector3();
    const camBasePos = new THREE.Vector3(0, 7.2, 10.8);
    const camLookCurrent = new THREE.Vector3(0, 0.35, 0);
    let camCurrentTilt = 0;
    let chaseDirX = 0;
    let chaseDirZ = -1;
    let dashCamBlend = 0;
    let p1PrevSpecialPhase = "idle";
    let p2PrevSpecialPhase = "idle";

    // Maps screen-space horizontal/vertical keys (-1..1) onto the active camera XZ plane (with Top-cam yaw fallback)
    const toCameraWorldMove = (rawX: number, rawY: number): [number, number] => {
      const mag = Math.hypot(rawX, rawY);
      if (mag < 0.001) return [0, 0];
      const scale = Math.min(1, mag);
      const nx = rawX / mag;
      const ny = rawY / mag;
      camera.getWorldDirection(camDirVec);
      const fwdLen = Math.hypot(camDirVec.x, camDirVec.z);
      const fwdX = fwdLen > 0.05 ? camDirVec.x / fwdLen : -Math.sin(orbitYawRef.current);
      const fwdZ = fwdLen > 0.05 ? camDirVec.z / fwdLen : -Math.cos(orbitYawRef.current);
      const rightX = -fwdZ;
      const rightZ = fwdX;
      return [(rightX * nx - fwdX * ny) * scale, (rightZ * nx - fwdZ * ny) * scale];
    };
    toWorldMoveRef.current = toCameraWorldMove;

    const animate = (now: number) => {
      animId = requestAnimationFrame(animate);
      const frameDeltaMs = now - lastTime;
      const rawDt = pausedRef.current ? 0 : Math.min(0.05, frameDeltaMs / 1000);
      lastTime = now;

      if (warmupFrames > 0) {
        warmupFrames -= 1;
      } else if (frameDeltaMs > 0 && frameDeltaMs < 500) {
        fpsFrames += 1;
        fpsAccum += frameDeltaMs;
        if (frameDeltaMs > maxFrameMs) maxFrameMs = frameDeltaMs;
        if (frameDeltaMs > 50) stutterCount += 1;
        if (fpsAccum >= 400) {
          currentFps = Math.round((fpsFrames * 1000) / fpsAccum);
          fpsFrames = 0;
          fpsAccum = 0;
        }
      }

      if (phaseRef.current === "prelaunch") {
        const pos = 0.5 + 0.48 * Math.sin(now * 0.0038);
        launchTimingPosRef.current = pos;
        if (launchTimingMarkerRef.current) {
          launchTimingMarkerRef.current.style.left = `${(pos * 100).toFixed(1)}%`;
        }
        if (launchTimingZoneRef.current) {
          const isPerfect = Math.abs(pos - 0.5) <= 0.08;
          const isGood = Math.abs(pos - 0.18) <= 0.09 || Math.abs(pos - 0.82) <= 0.09;
          launchTimingZoneRef.current.textContent = isPerfect
            ? `PERFECT · ${BALANCE_CONFIG.spin.startPerfect}`
            : isGood
            ? `GOOD · ${BALANCE_CONFIG.spin.startGood}`
            : `MISS · ${BALANCE_CONFIG.spin.startMiss}`;
          launchTimingZoneRef.current.style.color = isPerfect
            ? "#facc15"
            : isGood
            ? "#38bdf8"
            : "#94a3b8";
        }
      }

      const sim = simRef.current;
      if (!sim) {
        composer.render();
        return;
      }

      // Industrial spotlights cool at rest; critical strobes pulse ONLY in danger/low-stamina!
      const simCur = simRef.current;
      const isCritical =
        !!simCur &&
        phaseRef.current === "battling" &&
        !simCur.finished &&
        (simCur.p1.burstHp / simCur.p1.maxBurstHp < 0.35 ||
          simCur.p2.burstHp / simCur.p2.maxBurstHp < 0.35 ||
          simCur.p1.rpm < 850 ||
          simCur.p2.rpm < 850);
      clashPulse = Math.max(0, clashPulse - rawDt * 2.8);
      redStrobeLight.intensity = 0;
      const smoothGlow = reducedFlashRef.current ? Math.min(0.20, clashPulse * 0.18) : Math.min(0.55, clashPulse * 0.45);
      bloomPass.strength =
        qualityPresetRef.current === "low"
          ? 0
          : Math.min(
              BATTLE_CONFIG.flash.bloomStrengthMax,
              BATTLE_CONFIG.flash.bloomStrengthBase + smoothGlow * 0.10
            );
      ue5GradePass.uniforms["uClashPulse"].value = reducedFlashRef.current ? 0 : clashPulse * 0.35;
      ue5GradePass.uniforms["uChromaticPulse"].value =
        reducedFlashRef.current || qualityPresetRef.current === "low"
          ? 0
          : Math.min(0.24, clashPulse * 0.22);
      ambientMotes.rotation.y += rawDt * 0.06;

      // === 4.0-SECOND ULTRA-SLOW & SILKY 6-STAGE BEAST AWAKENING & CLASH CINEMATIC ===
      const smooth01 = (v: number) => {
        const c = Math.max(0, Math.min(1, v));
        return c * c * (3 - 2 * c);
      };
      let awakenTimeScaleOverride: number | null = null;
      // Replace glare on clashes with dimming arena to 40% + coloured rim lights on both tops!
      let arenaDarkenFactor =
        clashPulse > 0.05
          ? 1.0 - (1.0 - BATTLE_CONFIG.flash.clashDimFactor) * Math.min(1.0, clashPulse * 1.15)
          : 1.0;
      let topGlowBoost = 1.0;
      if (clashCineCooldown > 0) clashCineCooldown = Math.max(0, clashCineCooldown - rawDt);

      if (clashCine && clashCine.active) {
        clashCine.t += rawDt;
        const ccDur = BATTLE_CONFIG.clashCinematic.durationSec;
        if (clashCine.t >= ccDur) {
          clashCine.active = false;
          clashCine = null;
        } else {
          const fadeIn = smooth01(clashCine.t / 0.18);
          const fadeOut = 1 - smooth01((clashCine.t - (ccDur - 0.36)) / 0.36);
          const blackWeight = fadeIn * fadeOut;
          arenaDarkenFactor =
            1.0 - (1.0 - BATTLE_CONFIG.clashCinematic.blackoutLightScale) * blackWeight;
          awakenTimeScaleOverride = BATTLE_CONFIG.clashCinematic.timeScale;
        }
      }

      if (awakenSeq && awakenSeq.active) {
        awakenSeq.t += rawDt;
        const at = awakenSeq.t;
        const actorBlade = awakenSeq.owner === "p1" ? sim.p1 : sim.p2;
        const enemyBlade = awakenSeq.owner === "p1" ? sim.p2 : sim.p1;
        const beastRig = awakenSeq.owner === "p1" ? p1AwakenBeast : p2AwakenBeast;
        const theme = awakenSeq.theme;
        const dishY = getDishHeight(actorBlade.x, actorBlade.z, sim.stadium);
        const chargeEnd = BATTLE_CONFIG.awakening.chargeSec; // 0.4s
        const riseEnd = chargeEnd + BATTLE_CONFIG.awakening.riseSec; // 1.4s
        const roarEnd = riseEnd + BATTLE_CONFIG.awakening.roarSec; // 1.8s
        const strikeEnd = roarEnd + BATTLE_CONFIG.awakening.strikeSec; // 2.3s
        const totalEnd = strikeEnd + BATTLE_CONFIG.awakening.clearViewSec; // 2.8s
        const behindX = actorBlade.x + awakenSeq.behindDirX * BATTLE_CONFIG.awakening.behindOffsetDist;
        const behindZ = actorBlade.z + awakenSeq.behindDirZ * BATTLE_CONFIG.awakening.behindOffsetDist;
        const camFaceYaw = Math.atan2(camera.position.x - behindX, camera.position.z - behindZ);
        const faceYaw = Math.atan2(enemyBlade.x - behindX, enemyBlade.z - behindZ) * 0.35 + camFaceYaw * 0.65;

        summonCircle.group.position.set(actorBlade.x, dishY, actorBlade.z);

        if (at < chargeEnd) {
          // Stage 1: LIGHT ORB CHARGE + ENERGY PILLAR + ARENA BLACKOUT (0.0 - 0.4s)
          const p = smooth01(at / chargeEnd);
          awakenTimeScaleOverride = 0.08;
          arenaDarkenFactor = 1.0 - p * (1.0 - BATTLE_CONFIG.flash.clashDimFactor);
          topGlowBoost = 1.0 + p * 0.85;
          summonCircle.update(now * 0.001, 0.25 + p * 0.75, 0.25 + p * 0.75, 0.88);
          beastRig.group.visible = false;
          awakenStrikeOrb.visible = false;
          awakenLightOrb.visible = true;
          awakenLightOrb.position.set(actorBlade.x, actorBlade.y + 0.34, actorBlade.z);
          awakenLightOrb.scale.setScalar(0.35 + p * 1.15);
          awakenOrbMat.color.setHex(theme.emissiveHex);
          awakenOrbMat.opacity = 0.35 + p * 0.45;
          awakenPillar.visible = true;
          awakenPillar.position.set(actorBlade.x, dishY + 2.4, actorBlade.z);
          awakenPillarMat.uniforms["uColor"].value.setHex(theme.emissiveHex);
          awakenPillarMat.uniforms["uIntensity"].value = 0.3 + p * 0.7;
          awakenPillarMat.uniforms["uTime"].value = now * 0.001;

          awakenSeq.chargeParticleAccum += rawDt;
          if (awakenSeq.chargeParticleAccum >= 0.08) {
            awakenSeq.chargeParticleAccum = 0;
            sharedVfx.emitAwakeningStage(
              "charge",
              actorBlade.x,
              dishY,
              actorBlade.z,
              theme.emissiveHex,
              theme.secondaryHex,
              p
            );
          }
        } else if (at < riseEnd) {
          // Stage 2: RISE BEHIND TOP + ENERGY PILLAR + SIDE LIGHTNING (0.4 - 1.4s)
          const rawP = (at - chargeEnd) / BATTLE_CONFIG.awakening.riseSec;
          const easeOut = 1 - Math.pow(1 - rawP, 3);
          awakenTimeScaleOverride = 0.05;
          arenaDarkenFactor = BATTLE_CONFIG.flash.clashDimFactor;
          topGlowBoost = 1.85;
          summonCircle.update(now * 0.001, 1.0, 1.0, 0.92);
          awakenLightOrb.visible = rawP < 0.35;
          if (awakenLightOrb.visible) {
            awakenLightOrb.position.set(actorBlade.x, actorBlade.y + 0.36 + rawP * 2.2, actorBlade.z);
            awakenLightOrb.scale.setScalar(Math.max(0.2, 1.45 - rawP * 2.5));
          }
          awakenPillar.visible = true;
          awakenPillar.position.set(behindX, dishY + 2.4, behindZ);
          awakenPillarMat.uniforms["uColor"].value.setHex(theme.emissiveHex);
          awakenPillarMat.uniforms["uIntensity"].value = 1.0 - rawP * 0.45;
          awakenPillarMat.uniforms["uTime"].value = now * 0.001;
          awakenStrikeOrb.visible = false;

          awakenSeq.chargeParticleAccum += rawDt;
          if (awakenSeq.chargeParticleAccum >= 0.14) {
            awakenSeq.chargeParticleAccum = 0;
            // Crackling flanking side lightning arcs along beast emergence
            for (const side of [-1, 1]) {
              const sAng = faceYaw + side * (Math.PI * 0.5);
              spawnPoolParticle(
                boltPool,
                behindX + Math.cos(sAng) * 1.15,
                actorBlade.y + 0.8 + easeOut * 1.2,
                behindZ + Math.sin(sAng) * 1.15,
                side < 0 ? theme.emissiveHex : theme.secondaryHex,
                { rx: Math.random() * 0.7, ry: faceYaw, rz: side * 0.55, scale: 1.25, maxLife: 0.20, opacity: 0.9 }
              );
            }
          }

          beastRig.group.visible = true;
          beastRig.group.position.set(behindX, actorBlade.y + 0.55 + easeOut * 1.45, behindZ);
          beastRig.group.rotation.set(0, faceYaw, 0);
          beastRig.group.scale.setScalar(1.65 + easeOut * 0.65);
          beastRig.setAwakeningPose({
            elapsedSec: now * 0.001,
            rawDt,
            dissolve: Math.max(0, 1 - smooth01(rawP * 1.35)),
            opacity: smooth01(rawP * 2.2) * 0.96,
            roarAmount: easeOut * 0.22,
            diveAmount: 0,
            flare: easeOut * 0.22,
            animTimeSec: rawP * 0.85,
          });
        } else if (at < roarEnd) {
          // Stage 3: ROAR (1.4 - 1.8s) — Crisp full-body beast roar behind top with side lightning flare
          const p = (at - riseEnd) / BATTLE_CONFIG.awakening.roarSec;
          const bell = Math.sin(p * Math.PI);
          awakenTimeScaleOverride = 0.06;
          arenaDarkenFactor = BATTLE_CONFIG.flash.clashDimFactor;
          topGlowBoost = 2.0;
          summonCircle.update(now * 0.001, 1.0, 1.0, 0.85);
          awakenLightOrb.visible = false;
          awakenPillar.visible = false;
          awakenStrikeOrb.visible = false;
          beastRig.group.visible = true;
          beastRig.group.position.set(behindX, actorBlade.y + 2.00, behindZ);
          beastRig.group.rotation.set(-0.14 * bell, faceYaw, 0);
          beastRig.group.scale.setScalar(2.30 + bell * 0.16);
          beastRig.setAwakeningPose({
            elapsedSec: now * 0.001,
            rawDt,
            dissolve: 0,
            opacity: 0.98,
            roarAmount: 0.58 + 0.42 * bell,
            diveAmount: 0,
            flare: 0.45 * bell,
            animTimeSec: 0.85 + p * 1.05,
          });

          if (!awakenSeq.roarFired) {
            awakenSeq.roarFired = true;
            sharedVfx.emitAwakeningStage(
              "roar",
              actorBlade.x,
              actorBlade.y,
              actorBlade.z,
              theme.emissiveHex,
              theme.secondaryHex
            );
            clashPulse = Math.min(0.95, clashPulse + 0.65);
            shakeIntensity = Math.max(shakeIntensity, reducedFlashRef.current ? 0.04 : 0.14);
            rimCyan.color.setHex(theme.emissiveHex);
            rimCool.color.setHex(theme.secondaryHex);
            const wv = allocSlot(wavePool);
            wv.active = true;
            wv.mesh.visible = true;
            wv.mesh.position.set(actorBlade.x, actorBlade.y + 0.65, actorBlade.z);
            wv.mesh.scale.setScalar(1.2);
            (wv.mesh.material as THREE.MeshBasicMaterial).color.setHex(theme.emissiveHex);
            wv.vx = 0;
            wv.vy = 0;
            wv.vz = 0;
            wv.life = 0;
            wv.maxLife = 0.42;
            wv.growRate = 12;
            wv.baseOpacity = 0.55;
          }
        } else if (at < strikeEnd) {
          // Stage 4: DIVE FIRE-BALL STRIKE + CURVED SWOOSH (1.8 - 2.3s) — Smooth ease back to 1.0x
          const rawP = (at - roarEnd) / BATTLE_CONFIG.awakening.strikeSec;
          const p = smooth01(rawP);
          awakenTimeScaleOverride = 0.10 + p * 0.90;
          arenaDarkenFactor = BATTLE_CONFIG.flash.clashDimFactor + p * (1.0 - BATTLE_CONFIG.flash.clashDimFactor);
          topGlowBoost = 1.9 - p * 0.7;
          summonCircle.update(now * 0.001, 1.0, 0.75 * (1 - p), 0.6 * (1 - p));
          awakenLightOrb.visible = false;
          awakenPillar.visible = false;
          awakenStrikeOrb.visible = true;
          awakenStrikeOrb.position.set(actorBlade.x, actorBlade.y + 0.22, actorBlade.z);
          awakenStrikeOrb.scale.setScalar(1.25 + Math.sin(rawP * Math.PI) * 0.55);
          awakenStrikeOrbMat.color.setHex(theme.emissiveHex);
          awakenStrikeOrbMat.opacity = 0.62 * (1 - p * 0.4);
          beastRig.group.visible = p < 0.95;
          beastRig.group.position.set(
            behindX * (1 - p) + actorBlade.x * p,
            actorBlade.y + 2.00 * (1 - p) + 0.20 * p,
            behindZ * (1 - p) + actorBlade.z * p
          );
          beastRig.group.rotation.set(0.28 * p, faceYaw, 0);
          beastRig.group.scale.setScalar(Math.max(0.55, 2.30 * (1 - p * 0.72)));
          beastRig.setAwakeningPose({
            elapsedSec: now * 0.001,
            rawDt,
            dissolve: p * 0.78,
            opacity: 0.92 * (1 - p),
            roarAmount: 0.12 * (1 - p),
            diveAmount: p,
            flare: 0.40 * (1 - p * 0.5),
            animTimeSec: 1.9 + rawP * 0.6,
          });

          if (!awakenSeq.strikeFired && rawP >= 0.22) {
            awakenSeq.strikeFired = true;
            emitBladeSignatureVfx(actorBlade);
            soundEngine.playDash();
            triggerSpeedLines(360);
            fovKickTimer = 0.18;
          }
        } else if (at < totalEnd) {
          // Stage 5: CLEAR VIEW (2.3 - 2.8s) — Clean 0.5s unobstructed view as combat continues
          const p = smooth01((at - strikeEnd) / BATTLE_CONFIG.awakening.clearViewSec);
          awakenTimeScaleOverride = 1.0;
          arenaDarkenFactor = 0.94 + p * 0.06;
          topGlowBoost = 1.0;
          summonCircle.update(now * 0.001, 1.0, 0, 0);
          awakenLightOrb.visible = false;
          awakenPillar.visible = false;
          awakenStrikeOrb.visible = false;
          beastRig.group.visible = false;

          if (!awakenSeq.aftermathFired) {
            awakenSeq.aftermathFired = true;
            sharedVfx.emitAwakeningStage(
              "aftermath",
              actorBlade.x,
              actorBlade.y,
              actorBlade.z,
              theme.emissiveHex,
              theme.secondaryHex
            );
            if (performance.now() >= cutscenePriorityUntilRef.current) {
              setCutscene(null);
              cutscenePriorityUntilRef.current = 0;
            }
            setCanSkipAwakening(false);
            hasViewedAwakeningRef.current = true;
            rimCyan.color.setHex(0x38bdf8);
            rimCool.color.setHex(0x94a3b8);
          }
        } else {
          awakenSeq.active = false;
          awakenSeq = null;
          sim.cinematicTimer = 0;
          sim.cinematicFocus = null;
          summonCircle.update(now * 0.001, 0, 0, 0);
          awakenLightOrb.visible = false;
          awakenPillar.visible = false;
          awakenStrikeOrb.visible = false;
          p1AwakenBeast.group.visible = false;
          p2AwakenBeast.group.visible = false;
          rimCyan.color.setHex(0x38bdf8);
          rimCool.color.setHex(0x94a3b8);
          const nextQueued = awakenQueue[0];
          if (nextQueued && !sim.finished && performance.now() - lastAwakeningWallMs >= 5000) {
            awakenQueue.shift();
            beginAwakeningSequence(nextQueued, sim);
          }
        }
      } else if (awakenQueue.length > 0 && !sim.finished && performance.now() - lastAwakeningWallMs >= 5000) {
        const nextQueued = awakenQueue.shift();
        if (nextQueued) beginAwakeningSequence(nextQueued, sim);
      }

      const ultFrozen = Boolean(sim.ultCutscene && sim.ultCutscene.remaining > 0);
      if (ultFrozen && sim.ultCutscene) {
        arenaDarkenFactor = Math.min(arenaDarkenFactor, BATTLE_CONFIG.flash.clashDimFactor);
        topGlowBoost = Math.max(topGlowBoost, 1.75);
        const uOwner = sim.ultCutscene.owner === "p1" ? sim.p1 : sim.p2;
        const uTheme = getBladeVfxTheme(uOwner.build.layerId);
        rimCyan.color.setHex(uTheme.emissiveHex);
        rimCool.color.setHex(uTheme.secondaryHex);
        summonCircle.setThemeColors(uTheme.primaryHex, uTheme.emissiveHex, uTheme.secondaryHex);
        summonCircle.update(now * 0.001, 0.9, 1.0, 0.65);
      }

      if (contactFlashTimer > 0) {
        contactFlashTimer = Math.max(0, contactFlashTimer - rawDt);
        const flashU = contactFlashTimer / 0.15;
        const softFade = flashU * flashU;
        const distToCam = camera.position.distanceTo(contactFlashOuter.position);
        const visH = 2 * Math.max(1.5, distToCam) * Math.tan(THREE.MathUtils.degToRad(camera.fov) * 0.5);
        // Keep contact flash diameter under 20% of screen height
        const maxDiam = Math.min(3.6, visH * 0.16);
        const sOuter = maxDiam * (0.82 + 0.18 * flashU);
        const sCore = maxDiam * 0.42 * (0.76 + 0.24 * flashU);
        contactFlashOuter.scale.set(sOuter, sOuter, 1);
        contactFlashCore.scale.set(sCore, sCore, 1);
        contactFlashOuterMat.opacity = 0.92 * softFade;
        contactFlashCoreMat.opacity = 0.96 * softFade;
        if (contactFlashTimer <= 0) {
          contactFlashOuter.visible = false;
          contactFlashCore.visible = false;
        }
      }

      if (arenaDimTimer > 0) {
        arenaDimTimer = Math.max(0, arenaDimTimer - rawDt);
        const dimU = Math.min(1, arenaDimTimer / 0.20);
        arenaDarkenFactor = Math.min(arenaDarkenFactor, 1.0 - 0.34 * dimU);
      }

      if (edgeLightTimer > 0 && simRef.current) {
        edgeLightTimer = Math.max(0, edgeLightTimer - rawDt);
        const edgeU = Math.min(1, edgeLightTimer / 0.15);
        const simEdge = simRef.current;
        const cToP1X = simEdge.p1.x - camera.position.x;
        const cToP1Z = simEdge.p1.z - camera.position.z;
        const c1Len = Math.hypot(cToP1X, cToP1Z) || 1;
        p1EdgeFlashLight.color.setHex(contactFlashColorHex);
        p1EdgeFlashLight.position.set(
          simEdge.p1.x + (cToP1X / c1Len) * 1.4,
          simEdge.p1.y + 0.95,
          simEdge.p1.z + (cToP1Z / c1Len) * 1.4
        );
        p1EdgeFlashLight.intensity = 3.8 * edgeU;

        const cToP2X = simEdge.p2.x - camera.position.x;
        const cToP2Z = simEdge.p2.z - camera.position.z;
        const c2Len = Math.hypot(cToP2X, cToP2Z) || 1;
        p2EdgeFlashLight.color.setHex(contactFlashColorHex);
        p2EdgeFlashLight.position.set(
          simEdge.p2.x + (cToP2X / c2Len) * 1.4,
          simEdge.p2.y + 0.95,
          simEdge.p2.z + (cToP2Z / c2Len) * 1.4
        );
        p2EdgeFlashLight.intensity = 3.8 * edgeU;
        topGlowBoost = Math.max(topGlowBoost, 1.0 + 0.65 * edgeU);
      } else {
        p1EdgeFlashLight.intensity = 0;
        p2EdgeFlashLight.intensity = 0;
      }

      builtStadium.updateVisuals(now * 0.001, clashPulse, isCritical, arenaDarkenFactor);
      const baseEnv =
        qualityPresetRef.current === "high"
          ? 0.54
          : qualityPresetRef.current === "low"
          ? 0.36
          : 0.44;
      scene.environmentIntensity = baseEnv * (0.25 + 0.75 * arenaDarkenFactor);
      (scene.background as THREE.Color).setHex(0x02040a).multiplyScalar(arenaDarkenFactor);
      if (scene.fog) {
        (scene.fog as THREE.FogExp2).color.setHex(0x02050c).multiplyScalar(arenaDarkenFactor);
      }
      hemi.intensity = 0.42 * arenaDarkenFactor;
      keyLight.intensity = 2.35 * (clashCine?.active ? Math.max(0.55, arenaDarkenFactor) : arenaDarkenFactor);
      topFillLight.intensity = Math.min(1.65, 1.22 * topGlowBoost) * (clashCine?.active ? 1.25 : arenaDarkenFactor);
      const rimTarget =
        edgeLightTimer > 0
          ? BATTLE_CONFIG.flash.clashRimIntensity * 1.35
          : clashPulse > 0.05 || clashCine?.active
          ? BATTLE_CONFIG.flash.clashRimIntensity
          : 1.25;
      rimCyan.intensity = rimTarget;
      rimCool.intensity = rimTarget * 0.88;

      // Ultra-slow cinematic time-scale with smooth ease-out back to 1.0x normal speed after cutscenes & impacts
      if (cutsceneSlowMoTimer > 0) cutsceneSlowMoTimer = Math.max(0, cutsceneSlowMoTimer - rawDt);
      if (slowMoTimer > 0) slowMoTimer = Math.max(0, slowMoTimer - rawDt);
      if (finishSlowMoTimer > 0) finishSlowMoTimer = Math.max(0, finishSlowMoTimer - rawDt);
      if (finishBannerTimer > 0) finishBannerTimer = Math.max(0, finishBannerTimer - rawDt);

      const targetScale =
        awakenTimeScaleOverride !== null
          ? awakenTimeScaleOverride
          : finishSlowMoTimer > 0 && sim.result?.finishType === "BURST_FINISH"
          ? BATTLE_CONFIG.burstFinish.slowMoTimeScale
          : cutsceneSlowMoTimer > 0
          ? 0.06
          : finishSlowMoTimer > 0
          ? 0.14
          : slowMoTimer > 0
          ? 0.22
          : 1.0;

      const easeRate = awakenSeq?.active ? 6.0 : targetScale < currentTimeScale ? 14 : 4.2;
      currentTimeScale += (targetScale - currentTimeScale) * (1 - Math.exp(-easeRate * rawDt));
      const simFrameDt = ultFrozen ? rawDt : rawDt * currentTimeScale;

      if (phaseRef.current === "prelaunch" || phaseRef.current === "countdown") {
        // Gentle floating showcase preview of both tops spinning continuously at drop spots
        const previewTime = now * 0.002;
        const p1Dir = sim.p1.build.spinDirection === "cw" ? -1 : 1;
        const p2Dir = sim.p2.build.spinDirection === "cw" ? -1 : 1;
        sim.p1.spinAngle += p1Dir * rawDt * 18;
        sim.p2.spinAngle += p2Dir * rawDt * 18;
        p1Rig.root.position.set(sim.p1.x, sim.p1.y + Math.sin(previewTime) * 0.06, sim.p1.z);
        p2Rig.root.position.set(sim.p2.x, sim.p2.y + Math.cos(previewTime) * 0.06, sim.p2.z);
      } else if (phaseRef.current === "finished") {
        // Winner keeps spinning visibly during victory podium / modal
        const p1Dir = sim.p1.build.spinDirection === "cw" ? -1 : 1;
        const p2Dir = sim.p2.build.spinDirection === "cw" ? -1 : 1;
        if (!sim.p1.bursted && !sim.p1.ringOut && sim.p1.rpm > 20) {
          sim.p1.spinAngle += p1Dir * rawDt * Math.min(24, 6 + (sim.p1.rpm / 3800) * 18);
        }
        if (!sim.p2.bursted && !sim.p2.ringOut && sim.p2.rpm > 20) {
          sim.p2.spinAngle += p2Dir * rawDt * Math.min(24, 6 + (sim.p2.rpm / 3800) * 18);
        }
      } else if (phaseRef.current === "battling") {
        // Build P1 unified input: Camera-relative steering from Keyboard (Arrows/WASD) + Touch Floating Joystick
        const allowWasdAlias = p2ModeRef.current !== "local_p2";
        const steer = pausedRef.current ? { x: 0, y: 0 } : inputLayer.getSteerAxes(allowWasdAlias);
        const moveDown = keys.has("ArrowDown") || (allowWasdAlias && keys.has("KeyS")) || steer.y > 0.72;
        const [p1MoveX, p1MoveZ] = toCameraWorldMove(steer.x, steer.y);
        const p1ActionReq: "dash" | "guard" | "special" | null = pausedRef.current
          ? null
          : pendingActionsRef.current.p1Action === "special" || keys.has("KeyE")
          ? "special"
          : pendingActionsRef.current.p1Action === "guard" ||
            pendingActionsRef.current.p1Action === "feint" ||
            inputLayer.touchGuardHeld ||
            keys.has("KeyC") ||
            keys.has("ShiftLeft") ||
            keys.has("ShiftRight")
          ? "guard"
          : pendingActionsRef.current.p1Action === "dash" || (!zConsumedAsCombo && keys.has("KeyZ"))
          ? "dash"
          : null;
        const p1Input: ControlInput = {
          moveX: p1MoveX,
          moveZ: p1MoveZ,
          action: p1ActionReq,
          backHeld:
            pendingActionsRef.current.p1BackHeld ||
            pendingActionsRef.current.p1Action === "feint" ||
            moveDown,
          dodgeDir: pendingActionsRef.current.p1DodgeDir,
          jump: pendingActionsRef.current.p1Jump,
          comboMove: pendingActionsRef.current.p1ComboMove,
          strike: pendingActionsRef.current.p1Strike,
          sharpControl: true,
        };

        if (p1Input.action || p1Input.dodgeDir || p1Input.jump || p1Input.comboMove || p1Input.moveX !== 0 || p1Input.moveZ !== 0) {
          onLocalInputRef.current?.(p1Input);
        }

        // Build P2 input depending on mode
        let p2Input: ControlInput;
        if (p2ModeRef.current === "local_p2") {
          const [p2MoveX, p2MoveZ] = toCameraWorldMove(
            (keys.has("KeyD") ? 1 : 0) - (keys.has("KeyA") ? 1 : 0),
            (keys.has("KeyS") ? 1 : 0) - (keys.has("KeyW") ? 1 : 0)
          );
          const p2Act: "dash" | "guard" | "special" | null =
            pendingActionsRef.current.p2Action === "special" || keys.has("KeyR")
              ? "special"
              : pendingActionsRef.current.p2Action === "guard" ||
                pendingActionsRef.current.p2Action === "feint" ||
                keys.has("KeyF")
              ? "guard"
              : pendingActionsRef.current.p2Action === "dash" || keys.has("KeyG")
              ? "dash"
              : null;
          p2Input = {
            moveX: p2MoveX,
            moveZ: p2MoveZ,
            action: p2Act,
            backHeld:
              pendingActionsRef.current.p2BackHeld ||
              pendingActionsRef.current.p2Action === "feint" ||
              keys.has("KeyS"),
            dodgeDir: pendingActionsRef.current.p2DodgeDir,
            jump: pendingActionsRef.current.p2Jump,
            comboMove: pendingActionsRef.current.p2ComboMove,
            sharpControl: true,
          };
        } else if (p2ModeRef.current === "online_remote" && remoteInputRef) {
          p2Input = { ...remoteInputRef.current };
          remoteInputRef.current.action = null;
          remoteInputRef.current.dash = false;
          remoteInputRef.current.jump = false;
          remoteInputRef.current.comboMove = null;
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

        // Fixed 1/120s physics timestep, max 5 steps per frame (VFX never mutates game state)
        if (!sim.finished && !pausedRef.current) {
          advanceHitStop(sim, rawDt);
          physicsAccumulator = Math.min(CLASH_CFG.step * 5, physicsAccumulator + simFrameDt);
          let stepsRun = 0;
          while (physicsAccumulator >= CLASH_CFG.step && stepsRun < 5 && !sim.finished) {
            physicsAccumulator -= CLASH_CFG.step;
            const stepOut = stepSimulation(
              sim,
              CLASH_CFG.step,
              stepsRun === 0
                ? p1Input
                : { ...p1Input, action: null, backHeld: false, dodgeDir: null, jump: false, comboMove: null, strike: false },
              stepsRun === 0
                ? p2Input
                : { ...p2Input, action: null, backHeld: false, dodgeDir: null, jump: false, comboMove: null },
              {
                unlimitedPractice: unlimitedPracticeRef.current,
                pauseRpmDrain: BATTLE_CONFIG.awakening.pauseRpmDrainDuringCinematic && Boolean(awakenSeq && awakenSeq.active),
              }
            );
            if (stepsRun === 0) {
              pendingActionsRef.current.p1Action = null;
              pendingActionsRef.current.p1BackHeld = false;
              pendingActionsRef.current.p1DodgeDir = null;
              pendingActionsRef.current.p1Jump = false;
              pendingActionsRef.current.p1ComboMove = null;
              pendingActionsRef.current.p1Strike = false;
              pendingActionsRef.current.p2Action = null;
              pendingActionsRef.current.p2BackHeld = false;
              pendingActionsRef.current.p2DodgeDir = null;
              pendingActionsRef.current.p2Jump = false;
              pendingActionsRef.current.p2ComboMove = null;
            }
            stepsRun += 1;

            stepOut.clashes.forEach((c) => {
              spawnClashVfx(c.x, c.y, c.z, c.force, c.isBurst, c.isDashClash, c.impactDirX, c.impactDirZ);
              vfxContactVec.set(c.x, c.y, c.z);
              vfx.impact(vfxContactVec, Math.max(0.5, Math.min(1.5, c.force)), c.isHeavyHit || c.isBurst, {
                x: c.impactDirX,
                z: c.impactDirZ,
              });
              const diveStart = BATTLE_CONFIG.awakening.chargeSec + BATTLE_CONFIG.awakening.riseSec + BATTLE_CONFIG.awakening.roarSec;
              const diveEnd = diveStart + BATTLE_CONFIG.awakening.strikeSec;
              if (awakenSeq && awakenSeq.active && awakenSeq.t >= diveStart && awakenSeq.t < diveEnd && !awakenSeq.strikeImpactDone) {
                awakenSeq.strikeImpactDone = true;
                shakeIntensity = Math.max(shakeIntensity, reducedFlashRef.current ? 0.04 : 0.12);
                spawnElementalBurst(c.x, c.y, c.z, awakenSeq.owner === "p1" ? p1Build.layerId : p2Build.layerId);
              }
              // Heavy punchy camera shake + FOV kick + contact flash on critical hits!
              if (!c.isBurst) {
                const heavyImpact = c.isHeavyHit || c.isStrongClash || c.isDashClash;
                const lightShake = heavyImpact ? 0.15 : 0.065;
                shakeIntensity = Math.max(
                  shakeIntensity,
                  Math.min(reducedFlashRef.current ? 0.045 : 0.17, lightShake * Math.max(0.75, c.force))
                );
                if (heavyImpact) {
                  fovKickTimer = Math.max(fovKickTimer, 0.20);
                  triggerContactFlash(c.x, c.y, c.z, c.attackerColorHex || "#38bdf8");
                }
              }
              if (c.isHeavyHit && !c.isBurst) {
                heavyZoomTimer = BATTLE_CONFIG.heavyHit.quickZoomDurationSec;
                heavyZoomTarget = { x: c.x, y: c.y, z: c.z };
                sharedVfx.emitShockwave(
                  c.x,
                  c.y,
                  c.z,
                  0x38bdf8,
                  BATTLE_CONFIG.heavyHit.shockwaveMaxRadius,
                  0.38,
                  0.85
                );
                const hSparkCap = Math.min(BATTLE_CONFIG.flash.maxClashParticles, BATTLE_CONFIG.heavyHit.radialSparkCount);
                const impBaseAng = Math.atan2(c.impactDirZ, c.impactDirX);
                for (let sp = 0; sp < hSparkCap; sp++) {
                  const sSlot = allocSlot(sparkPool);
                  sSlot.active = true;
                  sSlot.mesh.visible = true;
                  const ang = (sp % 4 !== 3 ? impBaseAng : impBaseAng + Math.PI) + (Math.random() - 0.5) * 0.78;
                  const spd = 8.8 + (sp % 3) * 2.4;
                  sSlot.mesh.position.set(c.x + Math.cos(ang) * 0.28, c.y + 0.15, c.z + Math.sin(ang) * 0.28);
                  sSlot.mesh.rotation.set(0, -ang, 0);
                  sSlot.mesh.scale.setScalar(0.85);
                  (sSlot.mesh.material as THREE.MeshBasicMaterial).color.setHex(
                    sp % 3 === 2 ? 0xfbbf24 : 0xf97316
                  );
                  sSlot.vx = Math.cos(ang) * spd;
                  sSlot.vy = 2.6 + (sp % 4) * 0.8;
                  sSlot.vz = Math.sin(ang) * spd;
                  sSlot.life = 0;
                  sSlot.maxLife = 0.28;
                  sSlot.growRate = 0;
                  sSlot.baseOpacity = 0.72;
                }
              }
              if (c.isHeavyHit || c.isStrongClash || c.isDashClash || c.isBurst) {
                const atkHex = c.attackerColorHex
                  ? parseInt(c.attackerColorHex.replace("#", ""), 16) || 0x38bdf8
                  : c.isBurst
                  ? 0xfacc15
                  : 0x38bdf8;
                spawnEnergyCrack(c.x, c.z, atkHex, c.isBurst ? 1.55 : c.isStrongClash ? 1.25 : 1.05);
                spawnDualShockwave(c.x, c.y, c.z, atkHex, c.isBurst ? 15 : 10.5);
                spawnApexSlashArc(c.x, c.y, c.z, c.impactDirX, c.impactDirZ, atkHex, 0);
                spawnApexSlashArc(c.x, c.y, c.z, c.impactDirX, c.impactDirZ, 0xfde047, 0.35);
                if (c.isBurst) {
                  spawnSurgePillar(c.x, c.z, atkHex, 0.65);
                }
                critTagState.text = c.isCounterBurst
                  ? "COUNTER BURST!"
                  : c.isBurst
                  ? "CRITICAL BURST!"
                  : "CRITICAL!";
                critTagState.color = c.isCounterBurst
                  ? "#f43f5e"
                  : c.isBurst
                  ? "#facc15"
                  : c.isStrongClash
                  ? "#fb923c"
                  : "#fde047";
                critTagState.x = c.x;
                critTagState.y = Math.max(sim.p1.y, sim.p2.y) + 1.15;
                critTagState.z = c.z;
                critTagState.start = sim.elapsed;
                critTagState.until = sim.elapsed + BATTLE_CONFIG.moveTags.criticalDurationSec;
              }
              if (
                c.isStrongClash &&
                !c.isBurst &&
                clashCineCooldown <= 0 &&
                !(awakenSeq && awakenSeq.active) &&
                !sim.finished
              ) {
                clashCineCooldown = BATTLE_CONFIG.clashCinematic.cooldownSec;
                clashCine = {
                  active: true,
                  t: 0,
                  cx: c.x,
                  cy: c.y,
                  cz: c.z,
                  startYaw: orbitYawRef.current,
                };
                spawnClashVfx(c.x, c.y + 0.12, c.z, 1.35, false, true, c.impactDirX, c.impactDirZ);
              }
              if (c.isBurst) {
                soundEngine.playBurst();
                shakeIntensity = reducedFlashRef.current ? 0.05 : 0.20;
                slowMoTimer = 0;
                triggerContactFlash(c.x, c.y, c.z, c.attackerColorHex || "#facc15");
                const wId = sim.p2.bursted ? "p1" : "p2";
                const wLyr = getLayerById(wId === "p1" ? p1Build.layerId : p2Build.layerId);
                announceCutsceneRef.current({
                  owner: wId,
                  badgeLabel: "CRITICAL KNOCKOUT ANNOUNCEMENT",
                  ownerName: wId === "p1" ? p1NameRef.current : p2NameRef.current,
                  bladeName: wLyr.name,
                  elementLabel: wLyr.elementLabel ?? wLyr.subtitle,
                  specialName: "BURST FINISH!!",
                  abilityName: "CHASSIS SHATTER",
                  abilityDesc: `${wId === "p1" ? p1NameRef.current : p2NameRef.current} shatters opponent's Burst Lock!`,
                  image: wLyr.cutsceneImage,
                  accentColor: "#facc15",
                  durationMs: BATTLE_CONFIG.hud.bannerDurationMs,
                  priority: true,
                });
              } else {
                soundEngine.playClash(c.force);
                if (c.isHeavyHit) soundEngine.playAnnouncer("clash");
                if (c.isDashClash) {
                  fovKickTimer = 0.14;
                  triggerSpeedLines(220);
                }
              }
            });

            if (stepOut.jumpTriggered) {
              soundEngine.playJump();
              triggerMoveTag(stepOut.jumpTriggered, "AERIAL JUMP", "#38bdf8");
            }

            // Shared data-driven Move Timeline Events (Section 5: fire FX from events, never separate timers)
            if (stepOut.moveTimelineEvents.length > 0) {
              stepOut.moveTimelineEvents.forEach((ev) => {
                const mvActor = ev.owner === "p1" ? sim.p1 : sim.p2;
                const mvLayer = getLayerById(mvActor.build.layerId);
                const cHex = parseInt(ev.colorHex.replace("#", ""), 16) || 0xfb7185;
                if (ev.event === "windup") {
                  triggerMoveTag(ev.owner, ev.move.name.toUpperCase(), ev.colorHex);
                  if (ev.owner === "p2") {
                    triggerEnemyMoveWarnRef.current(ev.move.name.toUpperCase(), ev.colorHex);
                  }
                  soundEngine.playJump();
                  // SP banner slides in for 0.6s while play continues; ULT uses its dedicated 1.2s cut scene banner
                  if (ev.move.type !== "ult") {
                    announceCutsceneRef.current({
                      owner: ev.owner,
                      badgeLabel: `${ev.owner === "p1" ? "PLAYER 1" : "ENEMY"} · SP ART`,
                      ownerName: ev.owner === "p1" ? p1NameRef.current : p2NameRef.current,
                      bladeName: mvActor.build.name || mvLayer.name,
                      elementLabel: mvLayer.elementLabel ?? mvLayer.subtitle,
                      specialName: ev.move.name.toUpperCase(),
                      abilityName: `${ev.move.cost} SP`,
                      abilityDesc: ev.move.motion.kind.toUpperCase(),
                      image: ev.move.banner ?? "",
                      accentColor: ev.colorHex,
                      durationMs: 600,
                      exactDuration: true,
                    });
                  }
                } else if (ev.event === "active") {
                  sharedVfx.emitDash(ev.x, ev.y, ev.z, ev.dirX, ev.dirZ, cHex);
                  emitBladeSignatureVfx(mvActor);
                  spawnSurgePillar(ev.x, ev.z, cHex, ev.move.type === "ult" ? 0.62 : 0.48);
                  spawnApexSlashArc(ev.x, ev.y, ev.z, ev.dirX, ev.dirZ, cHex, 0);
                  spawnApexSlashArc(ev.x, ev.y, ev.z, ev.dirX, ev.dirZ, 0xfde047, 0.35);
                  spawnDualShockwave(ev.x, ev.y, ev.z, cHex, ev.move.type === "ult" ? 13 : 9);
                  soundEngine.playDash();
                  triggerSpeedLines(320);
                  if (ev.move.fx.trail === "twin_red_slash") {
                    const heading = Math.atan2(ev.dirZ, ev.dirX);
                    for (let sl = 0; sl < 2; sl++) {
                      const arc = allocSlot(slashPool);
                      arc.active = true;
                      arc.mesh.visible = true;
                      arc.mesh.position.set(ev.x, ev.y + 0.16 + sl * 0.08, ev.z);
                      arc.mesh.rotation.set(0.38 * (sl === 0 ? 1 : -1), -heading + (sl === 0 ? 0.34 : -0.34), sl === 0 ? 0.25 : -0.25);
                      arc.mesh.scale.set(1.25, 1.15, 1.0);
                      (arc.mesh.material as THREE.MeshBasicMaterial).color.setHex(sl === 0 ? cHex : 0xfca5a5);
                      arc.vx = ev.dirX * 3.5;
                      arc.vy = 0;
                      arc.vz = ev.dirZ * 3.5;
                      arc.life = 0;
                      arc.maxLife = 0.28;
                      arc.growRate = 1.6;
                      arc.baseOpacity = 0.88;
                    }
                  } else if (ev.move.fx.trail === "gold_rings") {
                    for (let gi = 0; gi < 2; gi++) {
                      const gw = allocSlot(wavePool);
                      gw.active = true;
                      gw.mesh.visible = true;
                      gw.mesh.position.set(ev.x, ev.y + 0.14 + gi * 0.10, ev.z);
                      gw.mesh.scale.setScalar(0.85 + gi * 0.35);
                      (gw.mesh.material as THREE.MeshBasicMaterial).color.setHex(gi === 0 ? cHex : 0xfef08a);
                      gw.vx = 0;
                      gw.vy = 0;
                      gw.vz = 0;
                      gw.life = 0;
                      gw.maxLife = ev.move.type === "ult" ? 0.48 : 0.36;
                      gw.growRate = ev.move.type === "ult" ? 13.5 - gi * 2.5 : 8.5 - gi * 2.0;
                      gw.baseOpacity = 0.78;
                    }
                    for (let sp = 0; sp < 10; sp++) {
                      const ang = (sp / 10) * Math.PI * 2;
                      const sSlot = allocSlot(sparkPool);
                      sSlot.active = true;
                      sSlot.mesh.visible = true;
                      sSlot.mesh.position.set(ev.x, ev.y + 0.18, ev.z);
                      sSlot.mesh.rotation.set(0, -ang, 0);
                      sSlot.mesh.scale.setScalar(0.85);
                      (sSlot.mesh.material as THREE.MeshBasicMaterial).color.setHex(sp % 2 === 0 ? cHex : 0xfef08a);
                      sSlot.vx = Math.cos(ang) * 6.5;
                      sSlot.vy = 1.8 + (sp % 3) * 0.6;
                      sSlot.vz = Math.sin(ang) * 6.5;
                      sSlot.life = 0;
                      sSlot.maxLife = 0.28;
                      sSlot.growRate = 0;
                      sSlot.baseOpacity = 0.85;
                    }
                  } else if (ev.move.fx.trail === "violet_arcs_mist") {
                    const heading = Math.atan2(ev.dirZ, ev.dirX);
                    for (let va = 0; va < 2; va++) {
                      const arc = allocSlot(slashPool);
                      arc.active = true;
                      arc.mesh.visible = true;
                      arc.mesh.position.set(ev.x, ev.y + 0.16 + va * 0.08, ev.z);
                      arc.mesh.rotation.set(0.32 * (va === 0 ? 1 : -1), -heading + (va === 0 ? 0.45 : -0.45), 0);
                      arc.mesh.scale.set(1.3, 1.1, 1.0);
                      (arc.mesh.material as THREE.MeshBasicMaterial).color.setHex(va === 0 ? cHex : 0xe9d5ff);
                      arc.vx = ev.dirX * 3.0;
                      arc.vy = 0;
                      arc.vz = ev.dirZ * 3.0;
                      arc.life = 0;
                      arc.maxLife = 0.30;
                      arc.growRate = 1.8;
                      arc.baseOpacity = 0.86;
                    }
                    for (let mi = 0; mi < 6; mi++) {
                      const ang = (mi / 6) * Math.PI * 2 + 0.2;
                      const mSlot = allocSlot(dustPool);
                      mSlot.active = true;
                      mSlot.mesh.visible = true;
                      mSlot.mesh.position.set(ev.x + Math.cos(ang) * 0.42, ev.y + 0.18, ev.z + Math.sin(ang) * 0.42);
                      mSlot.mesh.scale.setScalar(1.35);
                      (mSlot.mesh.material as THREE.MeshBasicMaterial).color.setHex(mi % 2 === 0 ? 0x7c3aed : 0xc084fc);
                      mSlot.vx = Math.cos(ang) * 2.2;
                      mSlot.vy = 0.65 + (mi % 2) * 0.3;
                      mSlot.vz = Math.sin(ang) * 2.2;
                      mSlot.life = 0;
                      mSlot.maxLife = 0.44;
                      mSlot.growRate = 2.0;
                      mSlot.baseOpacity = 0.46;
                    }
                  } else if (ev.move.fx.trail === "cyan_runes_shards") {
                    const rw = allocSlot(wavePool);
                    rw.active = true;
                    rw.mesh.visible = true;
                    rw.mesh.position.set(ev.x, ev.y + 0.14, ev.z);
                    rw.mesh.scale.setScalar(0.9);
                    (rw.mesh.material as THREE.MeshBasicMaterial).color.setHex(0x22d3ee);
                    rw.vx = 0;
                    rw.vy = 0;
                    rw.vz = 0;
                    rw.life = 0;
                    rw.maxLife = 0.36;
                    rw.growRate = 8.5;
                    rw.baseOpacity = 0.78;
                    for (let ci = 0; ci < 5; ci++) {
                      const ang = (ci / 5) * Math.PI * 2;
                      const rune = allocSlot(chipPool);
                      rune.active = true;
                      rune.mesh.visible = true;
                      rune.mesh.position.set(ev.x + Math.cos(ang) * 0.55, ev.y + 0.25, ev.z + Math.sin(ang) * 0.55);
                      rune.mesh.scale.setScalar(1.25);
                      (rune.mesh.material as THREE.MeshBasicMaterial).color.setHex(ci % 2 === 0 ? 0x22d3ee : 0x67e8f9);
                      rune.vx = Math.cos(ang) * 3.4;
                      rune.vy = 2.1;
                      rune.vz = Math.sin(ang) * 3.4;
                      rune.life = 0;
                      rune.maxLife = 0.38;
                      rune.growRate = 0.2;
                      rune.baseOpacity = 0.88;

                      const sh = allocSlot(debrisPool);
                      sh.active = true;
                      sh.mesh.visible = true;
                      sh.mesh.position.set(ev.x + Math.cos(ang + 0.3) * 0.35, ev.y + 0.16, ev.z + Math.sin(ang + 0.3) * 0.35);
                      sh.mesh.scale.setScalar(1.15);
                      (sh.mesh.material as THREE.MeshBasicMaterial).color.setHex(ci % 2 === 0 ? 0x92400e : 0xd97706);
                      sh.vx = Math.cos(ang + 0.3) * 4.8;
                      sh.vy = 2.8;
                      sh.vz = Math.sin(ang + 0.3) * 4.8;
                      sh.life = 0;
                      sh.maxLife = 0.36;
                      sh.growRate = 0;
                      sh.baseOpacity = 0.9;
                    }
                  } else if (ev.move.fx.trail === "cyan_lightning") {
                    for (let bi = 0; bi < 4; bi++) {
                      const ang = (bi / 4) * Math.PI * 2 + Math.atan2(ev.dirZ, ev.dirX) + (bi % 2 === 0 ? 0.35 : -0.35);
                      const bolt = allocSlot(boltPool);
                      bolt.active = true;
                      bolt.mesh.visible = true;
                      bolt.mesh.position.set(ev.x + Math.cos(ang) * 0.45, ev.y + 0.24 + (bi % 2) * 0.14, ev.z + Math.sin(ang) * 0.45);
                      bolt.mesh.rotation.set(0.22 * (bi % 2 === 0 ? 1 : -1), -ang, 0.4 * (bi % 2 === 0 ? -1 : 1));
                      bolt.mesh.scale.set(1.0, 1.0, 1.25);
                      (bolt.mesh.material as THREE.MeshBasicMaterial).color.setHex(bi % 2 === 0 ? 0x00e5ff : 0xe0f2fe);
                      bolt.vx = Math.cos(ang) * 3.8;
                      bolt.vy = 1.2;
                      bolt.vz = Math.sin(ang) * 3.8;
                      bolt.life = 0;
                      bolt.maxLife = 0.26;
                      bolt.growRate = 0.6;
                      bolt.baseOpacity = 0.92;
                    }
                    const lw = allocSlot(wavePool);
                    lw.active = true;
                    lw.mesh.visible = true;
                    lw.mesh.position.set(ev.x, ev.y + 0.14, ev.z);
                    lw.mesh.scale.setScalar(0.85);
                    (lw.mesh.material as THREE.MeshBasicMaterial).color.setHex(cHex);
                    lw.vx = 0;
                    lw.vy = 0;
                    lw.vz = 0;
                    lw.life = 0;
                    lw.maxLife = ev.move.type === "ult" ? 0.42 : 0.28;
                    lw.growRate = ev.move.type === "ult" ? 13.0 : 8.0;
                    lw.baseOpacity = 0.80;
                  }
                } else if (ev.event === "impact") {
                  shakeIntensity = Math.max(shakeIntensity, reducedFlashRef.current ? 0.05 : ev.move.type === "ult" ? 0.19 : 0.15);
                  fovKickTimer = Math.max(fovKickTimer, ev.move.type === "ult" ? 0.24 : 0.18);
                  if (ev.move.type === "ult") {
                    triggerContactFlash(ev.x, ev.y, ev.z, ev.move.colorHex);
                    spawnEnergyCrack(ev.x, ev.z, cHex, 1.45);
                  }
                  sharedVfx.emitShockwave(
                    ev.x,
                    ev.y,
                    ev.z,
                    cHex,
                    ev.move.type === "ult" ? 13.5 : 8.5,
                    ev.move.type === "ult" ? 0.42 : 0.30,
                    0.85
                  );
                  soundEngine.playClash(ev.move.type === "ult" ? 1.35 : 1.12);
                  if (ev.move.fx.impact === "twin_red_slash") {
                    const heading = Math.atan2(ev.dirZ, ev.dirX);
                    for (let sl = 0; sl < 2; sl++) {
                      const arc = allocSlot(slashPool);
                      arc.active = true;
                      arc.mesh.visible = true;
                      arc.mesh.position.set(ev.x, ev.y + 0.14 + sl * 0.09, ev.z);
                      arc.mesh.rotation.set(0.45 * (sl === 0 ? 1 : -1), -heading + (sl === 0 ? 0.42 : -0.42), 0);
                      arc.mesh.scale.set(1.45, 1.25, 1.0);
                      (arc.mesh.material as THREE.MeshBasicMaterial).color.setHex(sl === 0 ? cHex : 0xfecaca);
                      arc.vx = 0;
                      arc.vy = 0;
                      arc.vz = 0;
                      arc.life = 0;
                      arc.maxLife = 0.30;
                      arc.growRate = 2.0;
                      arc.baseOpacity = 0.92;
                    }
                  } else if (ev.move.fx.impact === "gold_rings") {
                    const gw = allocSlot(wavePool);
                    gw.active = true;
                    gw.mesh.visible = true;
                    gw.mesh.position.set(ev.x, ev.y + 0.16, ev.z);
                    gw.mesh.scale.setScalar(1.1);
                    (gw.mesh.material as THREE.MeshBasicMaterial).color.setHex(cHex);
                    gw.vx = 0;
                    gw.vy = 0;
                    gw.vz = 0;
                    gw.life = 0;
                    gw.maxLife = 0.42;
                    gw.growRate = 12.5;
                    gw.baseOpacity = 0.82;
                  } else if (ev.move.fx.impact === "violet_arcs_mist") {
                    const heading = Math.atan2(ev.dirZ, ev.dirX);
                    const arc = allocSlot(slashPool);
                    arc.active = true;
                    arc.mesh.visible = true;
                    arc.mesh.position.set(ev.x, ev.y + 0.16, ev.z);
                    arc.mesh.rotation.set(0.4, -heading, 0);
                    arc.mesh.scale.set(1.4, 1.2, 1.0);
                    (arc.mesh.material as THREE.MeshBasicMaterial).color.setHex(cHex);
                    arc.vx = 0;
                    arc.vy = 0;
                    arc.vz = 0;
                    arc.life = 0;
                    arc.maxLife = 0.30;
                    arc.growRate = 2.2;
                    arc.baseOpacity = 0.90;
                    for (let mi = 0; mi < 4; mi++) {
                      const ang = (mi / 4) * Math.PI * 2;
                      const mSlot = allocSlot(dustPool);
                      mSlot.active = true;
                      mSlot.mesh.visible = true;
                      mSlot.mesh.position.set(ev.x, ev.y + 0.18, ev.z);
                      mSlot.mesh.scale.setScalar(1.3);
                      (mSlot.mesh.material as THREE.MeshBasicMaterial).color.setHex(0xa855f7);
                      mSlot.vx = Math.cos(ang) * 2.8;
                      mSlot.vy = 0.8;
                      mSlot.vz = Math.sin(ang) * 2.8;
                      mSlot.life = 0;
                      mSlot.maxLife = 0.40;
                      mSlot.growRate = 1.9;
                      mSlot.baseOpacity = 0.45;
                    }
                  } else if (ev.move.fx.impact === "cyan_runes_shards") {
                    const rw = allocSlot(wavePool);
                    rw.active = true;
                    rw.mesh.visible = true;
                    rw.mesh.position.set(ev.x, ev.y + 0.16, ev.z);
                    rw.mesh.scale.setScalar(1.0);
                    (rw.mesh.material as THREE.MeshBasicMaterial).color.setHex(0x22d3ee);
                    rw.vx = 0;
                    rw.vy = 0;
                    rw.vz = 0;
                    rw.life = 0;
                    rw.maxLife = 0.38;
                    rw.growRate = 11.0;
                    rw.baseOpacity = 0.85;
                    for (let si = 0; si < 6; si++) {
                      const ang = (si / 6) * Math.PI * 2;
                      const sh = allocSlot(debrisPool);
                      sh.active = true;
                      sh.mesh.visible = true;
                      sh.mesh.position.set(ev.x, ev.y + 0.18, ev.z);
                      sh.mesh.scale.setScalar(1.25);
                      (sh.mesh.material as THREE.MeshBasicMaterial).color.setHex(si % 2 === 0 ? 0x22d3ee : 0xb45309);
                      sh.vx = Math.cos(ang) * 5.6;
                      sh.vy = 3.2;
                      sh.vz = Math.sin(ang) * 5.6;
                      sh.life = 0;
                      sh.maxLife = 0.38;
                      sh.growRate = 0;
                      sh.baseOpacity = 0.92;
                    }
                  } else if (ev.move.fx.impact === "cyan_lightning") {
                    for (let bi = 0; bi < 4; bi++) {
                      const ang = (bi / 4) * Math.PI * 2 + 0.4;
                      const bolt = allocSlot(boltPool);
                      bolt.active = true;
                      bolt.mesh.visible = true;
                      bolt.mesh.position.set(ev.x, ev.y + 0.22, ev.z);
                      bolt.mesh.rotation.set(0.35, -ang, 0.25);
                      bolt.mesh.scale.set(1.1, 1.1, 1.4);
                      (bolt.mesh.material as THREE.MeshBasicMaterial).color.setHex(bi % 2 === 0 ? 0x00e5ff : 0xffffff);
                      bolt.vx = Math.cos(ang) * 4.5;
                      bolt.vy = 1.8;
                      bolt.vz = Math.sin(ang) * 4.5;
                      bolt.life = 0;
                      bolt.maxLife = 0.28;
                      bolt.growRate = 0.5;
                      bolt.baseOpacity = 0.92;
                    }
                  }
                  for (let sp = 0; sp < 14; sp++) {
                    const sSlot = allocSlot(sparkPool);
                    sSlot.active = true;
                    sSlot.mesh.visible = true;
                    const ang = Math.atan2(ev.dirZ, ev.dirX) + (Math.random() - 0.5) * 1.4;
                    const spd = 7.5 + (sp % 3) * 2.4;
                    sSlot.mesh.position.set(ev.x, ev.y, ev.z);
                    sSlot.mesh.rotation.set(0, -ang, 0);
                    sSlot.mesh.scale.setScalar(0.95);
                    (sSlot.mesh.material as THREE.MeshBasicMaterial).color.setHex(sp % 2 === 0 ? cHex : 0xfbbf24);
                    sSlot.vx = Math.cos(ang) * spd;
                    sSlot.vy = 3.0 + (sp % 3) * 0.9;
                    sSlot.vz = Math.sin(ang) * spd;
                    sSlot.life = 0;
                    sSlot.maxLife = 0.30;
                    sSlot.growRate = 0;
                    sSlot.baseOpacity = 0.85;
                  }
                } else if (ev.event === "interrupt") {
                  if (ev.owner === "p1") p1LastMoveUntil = 0;
                  else p2LastMoveUntil = 0;
                }
              });
            }

            if (stepOut.ultCutsceneEvent) {
              const uEv = stepOut.ultCutsceneEvent;
              if (uEv.stage === "start") {
                const uActor = uEv.owner === "p1" ? sim.p1 : sim.p2;
                triggerContactFlash(uActor.x, uActor.y + 0.25, uActor.z, uEv.move.colorHex);
                beginAwakeningSequence(uEv.owner, sim, uEv.move);
              } else if (uEv.stage === "end" && !(awakenSeq && awakenSeq.active)) {
                rimCyan.color.setHex(0x38bdf8);
                rimCool.color.setHex(0x94a3b8);
                summonCircle.update(now * 0.001, 0, 0, 0);
              }
            }

            if (stepOut.blockHits.length > 0) {
              stepOut.blockHits.forEach((bh) => {
                const vis = builtStadium.mapBlocks[bh.index];
                if (vis) {
                  if (bh.broken) {
                    vis.group.visible = false;
                    showSlowMoBadge("💥 BREAKTHROUGH!", 850);
                  } else {
                    vis.hpFillMesh.scale.x = Math.max(0.05, bh.remainingHp / 3);
                    vis.bodyMat.color.setHex(bh.remainingHp === 1 ? 0xef4444 : 0xf97316);
                    vis.bodyMat.emissive.setHex(bh.remainingHp === 1 ? 0xdc2626 : 0xea580c);
                    vis.hpFillMat.color.setHex(bh.remainingHp === 1 ? 0xf87171 : 0xfb923c);
                  }
                }
                soundEngine.playClash(bh.broken ? 0.95 : 0.55);
                const sparkCount = bh.broken ? 14 : 6;
                for (let sp = 0; sp < sparkCount; sp++) {
                  const sSlot = allocSlot(sparkPool);
                  sSlot.active = true;
                  sSlot.mesh.visible = true;
                  const ang = (sp / sparkCount) * Math.PI * 2 + Math.random() * 0.4;
                  const spd = bh.broken ? 5.2 + (sp % 3) * 1.9 : 3.2 + (sp % 2) * 1.4;
                  sSlot.mesh.position.set(bh.x, bh.y + 0.1, bh.z);
                  sSlot.mesh.rotation.set(0, -ang, 0);
                  sSlot.mesh.scale.setScalar(bh.broken ? 1.15 : 0.72);
                  (sSlot.mesh.material as THREE.MeshBasicMaterial).color.setHex(
                    sp % 2 === 0 ? 0xf59e0b : 0xfacc15
                  );
                  sSlot.vx = Math.cos(ang) * spd;
                  sSlot.vy = 2.8 + (sp % 3) * 1.1;
                  sSlot.vz = Math.sin(ang) * spd;
                  sSlot.life = 0;
                  sSlot.maxLife = bh.broken ? 0.42 : 0.24;
                  sSlot.growRate = 0;
                  sSlot.baseOpacity = 0.85;
                }
              });
            }

            if (stepOut.railEvents.length > 0) {
              stepOut.railEvents.forEach((re) => {
                soundEngine.playRailGrind();
                if (re.kind === "perfect_exit") {
                  if (re.owner === "p1") {
                    showSlowMoBadge("⚡ PERFECT EXIT!", 650);
                  }
                  const wv = allocSlot(wavePool);
                  wv.active = true;
                  wv.mesh.visible = true;
                  wv.mesh.position.set(re.x, re.y + 0.1, re.z);
                  wv.mesh.scale.setScalar(0.8);
                  (wv.mesh.material as THREE.MeshBasicMaterial).color.setHex(0xfde047);
                  wv.vx = 0;
                  wv.vy = 0.2;
                  wv.vz = 0;
                  wv.life = 0;
                  wv.maxLife = 0.34;
                  wv.growRate = 9.5;
                  wv.baseOpacity = 0.8;
                } else {
                  const wv = allocSlot(wavePool);
                  wv.active = true;
                  wv.mesh.visible = true;
                  wv.mesh.position.set(re.x, re.y + 0.08, re.z);
                  wv.mesh.scale.setScalar(0.55);
                  (wv.mesh.material as THREE.MeshBasicMaterial).color.setHex(0x14b8a6);
                  wv.vx = 0;
                  wv.vy = 0;
                  wv.vz = 0;
                  wv.life = 0;
                  wv.maxLife = 0.24;
                  wv.growRate = 6.5;
                  wv.baseOpacity = 0.55;
                }
              });
            }

            if (stepOut.dashTriggered) {
              const dActor = stepOut.dashTriggered === "p1" ? sim.p1 : sim.p2;
              const dLayer = getLayerById(dActor.build.layerId);
              const dTheme = getBladeVfxTheme(dActor.build.layerId);
              const dColor = dActor.actionVariant !== "forward" ? "#38bdf8" : dActor.build.customColours?.emissive ?? dLayer.emissiveColor;
              const dLen = Math.hypot(dActor.vx, dActor.vz) || 1;
              sharedVfx.emitDash(dActor.x, dActor.y, dActor.z, dActor.vx / dLen, dActor.vz / dLen, dTheme.emissiveHex);
              sharedVfx.emitShockwave(dActor.x, dActor.y, dActor.z, dTheme.emissiveHex, 6.8, 0.26, 0.68);
              spawnApexSlashArc(dActor.x, dActor.y, dActor.z, dActor.vx / dLen, dActor.vz / dLen, dTheme.emissiveHex, 0.12);
              emitBladeSignatureVfx(dActor);
              triggerMoveTag(
                stepOut.dashTriggered,
                dActor.actionVariant !== "forward" ? "RAIL DASH" : "BLITZ DASH",
                dColor
              );
              soundEngine.playDash();
              fovKickTimer = Math.max(fovKickTimer, 0.18);
              triggerSpeedLines(stepOut.jumpTriggered ? 460 : 380);
            }

            if (stepOut.targetLockEvent?.kind === "perfect_hit") {
              showSlowMoBadge("GOLD SWEET-SPOT LOCK!", 650);
              soundEngine.playDash();
            } else if (stepOut.targetLockEvent?.kind === "counter_hit") {
              showSlowMoBadge("CROSS-COUNTER INTERCEPT!", 650);
              soundEngine.playDash();
            }

            stepOut.meteorImpacts.forEach((mi) => {
              const mHex = parseInt(mi.colorHex.replace("#", ""), 16) || 0xf97316;
              sharedVfx.emitMeteorImpact(mi.x, mi.y, mi.z, mHex);
              spawnSurgePillar(mi.x, mi.z, mHex, 0.62);
              spawnDualShockwave(mi.x, mi.y, mi.z, mHex, 14);
              spawnEnergyCrack(mi.x, mi.z, mHex, 1.45);
              soundEngine.playClash(1.25);
              spawnMeteorExplosion(mi.x, mi.y, mi.z, mi.colorHex);
            });

            stepOut.dodgeEvents.forEach((de) => {
              const deActor = de.owner === "p1" ? sim.p1 : sim.p2;
              const deCfg = getBladeCombatConfig(deActor.build.layerId);
              const dodgeLabel = `${deCfg.presentation.dodgeTrail} Dodge`;
              triggerMoveTag(de.owner, dodgeLabel, de.colorHex);
              emitBladeDodgeTrail(deActor, de.x, de.y, de.z, de.colorHex);
              soundEngine.playDash();
              triggerSpeedLines(240);
            });

            stepOut.perfectDodgeEvents.forEach((pe) => {
              slowMoTimer = Math.max(slowMoTimer, pe.slowMoSec);
              showSlowMoBadge("PERFECT DODGE · FREE COUNTER [Q / Z]!", 700);
              const peActor = pe.owner === "p1" ? sim.p1 : sim.p2;
              const peLayer = getLayerById(peActor.build.layerId);
              announceCutsceneRef.current({
                owner: pe.owner,
                badgeLabel: `${pe.owner === "p1" ? "PLAYER 1" : "ENEMY"} · PERFECT DODGE`,
                ownerName: pe.owner === "p1" ? p1NameRef.current : p2NameRef.current,
                bladeName: peActor.build.name || peLayer.name,
                elementLabel: peLayer.elementLabel ?? peLayer.subtitle,
                specialName: "EVASIVE COUNTER READY",
                abilityName: "FREE COUNTER",
                abilityDesc: "0.4s Slow-Mo + Free Counter [Q / Z]",
                image: peLayer.cutsceneImage,
                accentColor: peActor.build.customColours?.emissive ?? peLayer.emissiveColor,
                durationMs: 1200,
                priority: true,
              });
              const wave = allocSlot(wavePool);
              wave.active = true;
              wave.mesh.visible = true;
              wave.mesh.position.set(pe.x, pe.y + 0.14, pe.z);
              wave.mesh.scale.setScalar(1.1);
              (wave.mesh.material as THREE.MeshBasicMaterial).color.setHex(0xfacc15);
              wave.vx = 0;
              wave.vy = 0.6;
              wave.vz = 0;
              wave.life = 0;
              wave.maxLife = 0.36;
              wave.growRate = 10;
              wave.baseOpacity = 0.68;
              soundEngine.playJump();
            });

            if (stepOut.clashDuelEvent) {
              if (stepOut.clashDuelEvent.outcome === "win") {
                showSlowMoBadge("⚔ CLASH LOCK WIN! PUSHED BACK!", 750);
                soundEngine.playClash(1.25);
              } else {
                showSlowMoBadge("✖ CLASH LOCK LOST! KNOCKED BACK!", 600);
              }
            }

            stepOut.turnEvents.forEach((te) => {
              const line = allocSlot(turnLinePool);
              line.active = true;
              line.mesh.visible = true;
              line.mesh.position.set(te.x, te.y + 0.1, te.z);
              line.mesh.rotation.set(0, Math.atan2(te.vx, te.vz), 0);
              line.mesh.scale.setScalar(1.0);
              (line.mesh.material as THREE.MeshBasicMaterial).color.set(te.colorHex);
              line.vx = te.vx * 0.22;
              line.vy = 0;
              line.vz = te.vz * 0.22;
              line.life = 0;
              line.maxLife = 0.22;
              line.growRate = 0;
              line.baseOpacity = 0.85;
            });

            if (stepOut.triangleCounters.length > 0) {
              const tc = stepOut.triangleCounters[0];
              const label =
                tc.outcome === "GUARD_BLOCKED_DASH"
                  ? "GUARD BLOCKED DASH · STUN!"
                  : tc.outcome === "FEINT_BROKE_GUARD"
                  ? "FEINT BROKE GUARD · STUN!"
                  : "DASH CAUGHT FEINT · STUN!";
              showSlowMoBadge(label, 700);
              spawnElementalBurst(tc.x, tc.y, tc.z, tc.winner === "p1" ? sim.p1.build.layerId : sim.p2.build.layerId);
            }

            if (stepOut.comboTriggered) {
              const ct = stepOut.comboTriggered;
              const actor = ct.owner === "p1" ? sim.p1 : sim.p2;
              const bladeTint = actor.build.customColours?.emissive ?? ct.colorHex;
              triggerMoveTag(ct.owner, ct.moveName, bladeTint);
              const actorLayer = getLayerById(actor.build.layerId);
              const actorOwnerName = ct.owner === "p1" ? p1NameRef.current : p2NameRef.current;
              const bladeTitle = actor.build.name || actorLayer.name;
              const hexNum = parseInt(bladeTint.replace("#", ""), 16) || 0x38bdf8;
              sharedVfx.emitSpecialMove(actor.x, actor.y, actor.z, ct.kind, hexNum);
              if (ct.kind === "special" || ct.kind === "signature_art" || ct.kind === "zigzag_blitz") {
                emitBladeSignatureVfx(actor);
              }
              if (ct.kind === "dash" || ct.kind === "zigzag_blitz" || ct.kind === "meteor_strike" || ct.kind === "signature_art" || ct.kind === "aerial_intercept" || ct.kind === "target_lock_finisher" || ct.kind === "counter_lock_intercept") {
                triggerSpeedLines(440);
                fovKickTimer = 0.20;
              } else if (ct.kind === "guard" || ct.kind === "feint") {
                soundEngine.playJump();
              }
              if (ct.kind !== "guard") {
                const badgeCategory =
                  ct.kind === "special"
                    ? "SPIRIT ULTIMATE"
                    : ct.kind === "feint"
                    ? "FEINT"
                    : ct.kind === "dash"
                    ? "DASH"
                    : "SIGNATURE ART";
                announceCutsceneRef.current({
                  owner: ct.owner,
                  badgeLabel: `${ct.owner === "p1" ? "PLAYER 1" : "ENEMY"} · ${badgeCategory}`,
                  ownerName: actorOwnerName,
                  bladeName: bladeTitle,
                  elementLabel: actorLayer.elementLabel ?? actorLayer.subtitle,
                  specialName: ct.moveName.toUpperCase(),
                  abilityName: ct.kind === "special" ? "100 SPIRIT" : "ART",
                  abilityDesc: ct.shortEffect,
                  image: actorLayer.cutsceneImage,
                  accentColor: bladeTint,
                  durationMs: BATTLE_CONFIG.hud.bannerDurationMs,
                  priority: ct.kind === "special" || ct.kind === "target_lock_finisher" || ct.kind === "counter_lock_intercept",
                });
              }
            }

            if (stepOut.specialsTriggered && stepOut.specialsTriggered.length > 0) {
              stepOut.specialsTriggered.forEach((who) => beginAwakeningSequence(who, sim));
            } else if (stepOut.specialTriggered) {
              beginAwakeningSequence(stepOut.specialTriggered, sim);
            }
          }
        }

        // Dramatic 0.6s slow-mo orbit + real 3-part burst scatter & red slanted banner with finish name + score
        if (sim.finished && sim.result && !pendingResultTriggered) {
          pendingResultTriggered = true;
          sim.p1.rpm = sim.result.p1RpmRemaining;
          sim.p2.rpm = sim.result.p2RpmRemaining;
          const isSpinFinish = sim.result.finishType === "SPIN_FINISH";
          const isBurstFinish = sim.result.finishType === "BURST_FINISH";
          if (isBurstFinish) {
            if (sim.p1.bursted) vfx.burst(p1Rig.spinner);
            if (sim.p2.bursted) vfx.burst(p2Rig.spinner);
          }
          finishSlowMoTimer = isBurstFinish
            ? BATTLE_CONFIG.burstFinish.slowMoSec
            : isSpinFinish
            ? 0.55
            : 0.60;
          finishBannerTimer = isBurstFinish
            ? BATTLE_CONFIG.burstFinish.bannerHoldSec
            : isSpinFinish
            ? BATTLE_CONFIG.spinFinish.resultsDelayMs / 1000
            : 1.15;
          const winOwner = sim.result.winner === "p2" ? "p2" : "p1";
          const winLayer = getLayerById(winOwner === "p1" ? p1Build.layerId : p2Build.layerId);
          const winName = winOwner === "p1" ? p1NameRef.current : p2NameRef.current;
          const pts = sim.result.pointsAwarded ?? (isBurstFinish ? 2 : 1);
          const scorePoints = `${pts} - 0 ${pts === 1 ? "PT" : "PTS"}`;
          const scoreSummary = `${scorePoints} · ${sim.result.p1RpmRemaining} - ${sim.result.p2RpmRemaining} RPM · ${sim.result.clashCount} CLASHES · ${sim.result.maxImpactForce} N`;
          if (isSpinFinish) {
            setFinishBanner({
              finishTitle: "SPIN FINISH!",
              subtitle: "OUT OF STAMINA · 0 RPM",
              winnerName: sim.result.winner === "draw" ? "DRAW" : winName,
              scoreLine: scoreSummary,
              variant: "spin",
            });
          } else {
            const finishTitle = isBurstFinish
              ? "BURST FINISH!"
              : sim.result.finishType === "RING_OUT"
              ? "RING OUT KNOCKOUT!"
              : "DOUBLE KNOCKOUT!";
            setFinishBanner({
              finishTitle,
              subtitle: isBurstFinish ? "CHASSIS BURST SHATTER" : "STADIUM PERIMETER EXIT",
              winnerName: sim.result.winner === "draw" ? "DRAW" : winName,
              scoreLine: scoreSummary,
              variant: isBurstFinish ? "burst" : "ringout",
            });
            announceCutsceneRef.current({
              owner: winOwner,
              badgeLabel: `MATCH FINISHER · ${sim.result.durationSec}s · ${sim.result.clashCount} CLASHES`,
              ownerName: winName,
              bladeName: winName.toUpperCase().includes("VULCAN") ? "Vulcan Torq" : winLayer.name,
              elementLabel: winLayer.elementLabel ?? winLayer.subtitle,
              specialName: finishTitle,
              abilityName: `${sim.result.winner === "draw" ? "TIE MATCH" : `${winName} WINS`}`,
              abilityDesc: scoreSummary,
              image: winLayer.cutsceneImage,
              accentColor: isBurstFinish ? "#ef4444" : "#f43f5e",
              durationMs: BATTLE_CONFIG.hud.bannerDurationMs,
              priority: true,
            });
          }
          if (sim.result.finishType === "RING_OUT") {
            soundEngine.playBurst();
            shakeIntensity = reducedFlashRef.current ? 0.06 : 0.22;
          }
        }

        if (sim.finished && sim.result && sim.result.finishType === "SPIN_FINISH" && phaseRef.current === "battling") {
          // Bring both tops smoothly to rest visually while keeping frozen RPM values intact
          const coastDt = rawDt * 0.45;
          sim.p1.x += sim.p1.vx * coastDt;
          sim.p1.z += sim.p1.vz * coastDt;
          sim.p2.x += sim.p2.vx * coastDt;
          sim.p2.z += sim.p2.vz * coastDt;
          const damp = Math.exp(-5.5 * rawDt);
          sim.p1.vx *= damp;
          sim.p1.vz *= damp;
          sim.p2.vx *= damp;
          sim.p2.vz *= damp;
          const sp1 = sim.p1.build.spinDirection === "cw" ? -1 : 1;
          const sp2 = sim.p2.build.spinDirection === "cw" ? -1 : 1;
          sim.p1.spinAngle += sp1 * (sim.p1.rpm / 3200) * 18 * rawDt;
          sim.p2.spinAngle += sp2 * (sim.p2.rpm / 3200) * 18 * rawDt;
        }

        // Live tip-friction orange sparks from the grounded steel tip while circling & dashing
        if (!sim.finished && phaseRef.current === "battling" && sim.hitStopTimer <= 0.001) {
          tipSparkAccum += rawDt;
          if (tipSparkAccum >= BATTLE_CONFIG.trails.tipSparkEmitIntervalSec) {
            tipSparkAccum = 0;
            const emitTipSpark = (st: ArenaSimulation["p1"]) => {
              const spd = Math.hypot(st.vx, st.vz);
              const gY = getDishHeight(st.x, st.z, sim.stadium);
              if (st.bursted || st.ringOut || st.rpm < 220 || st.y > gY + 0.20 || spd < 1.8) return;
              const emitCount = spd > 7.5 || st.activeAction === "dash" ? 2 : 1;
              for (let k = 0; k < emitCount; k++) {
                const sSlot = allocSlot(sparkPool);
                sSlot.active = true;
                sSlot.mesh.visible = true;
                const moveAng = Math.atan2(st.vz, st.vx) + Math.PI + (Math.random() - 0.5) * 0.72;
                const eject = 2.8 + Math.min(4.6, spd * 0.38) + Math.random() * 1.1;
                sSlot.mesh.position.set(st.x, gY + 0.045, st.z);
                sSlot.mesh.rotation.set(0, -moveAng, 0);
                sSlot.mesh.scale.setScalar(0.68 + Math.min(0.55, spd * 0.045));
                const sparkHex =
                  Math.random() > 0.22
                    ? Math.random() > 0.45
                      ? 0xf97316
                      : 0xfb923c
                    : 0xfef08a;
                (sSlot.mesh.material as THREE.MeshBasicMaterial).color.setHex(sparkHex);
                sSlot.vx = Math.cos(moveAng) * eject;
                sSlot.vy = 1.5 + Math.random() * 2.1;
                sSlot.vz = Math.sin(moveAng) * eject;
                sSlot.life = 0;
                sSlot.maxLife = 0.23;
                sSlot.growRate = 0;
                sSlot.baseOpacity = 0.90;
              }
            };
            emitTipSpark(sim.p1);
            emitTipSpark(sim.p2);
          }
        }

        if (sim.finished && sim.result && pendingResultTriggered && finishBannerTimer <= 0.05 && phaseRef.current === "battling") {
          phaseRef.current = "finished";
          setFinishBanner(null);
          showSlowMoBadge(null);
          setPhase("finished");
          setResult(sim.result);
          soundEngine.playVictory(sim.result.winner === "p1");
          onMatchFinishRef.current?.(sim.result);
        }
      }

      // Sync 3D blade rigs, speed-responsive motion blur, elemental auras & tapered 3D ribbon + tip spark trails
      const syncRig = (
        rig: Blade3DRig,
        state: ArenaSimulation["p1"],
        trailMesh: THREE.Mesh,
        tipTrailMesh: THREE.Mesh,
        isP1: boolean
      ) => {
        rig.root.position.set(state.x, state.y, state.z);
        rig.root.rotation.set(state.tiltX, 0, state.tiltZ);
        if (!state.bursted) {
          rig.spinner.rotation.y = state.spinAngle;
        }

        const isSpecialState =
          (state.activeAction === "special" || state.activeAction === "signature_art") &&
          !state.bursted &&
          !state.ringOut;
        const specialPhase = isSpecialState ? state.state : "idle";
        const prevPhase = isP1 ? p1PrevSpecialPhase : p2PrevSpecialPhase;
        const bladeTintHex =
          parseInt(
            (state.build.customColours?.emissive ?? getLayerById(state.build.layerId).emissiveColor).replace("#", ""),
            16
          ) || 0x38bdf8;
        const secHex = (isP1 ? p1BaseTrailColor : p2BaseTrailColor).getHex();

        if (isSpecialState && state.state === "windup") {
          rig.root.position.y -= 0.045;
          rig.spinner.scale.setScalar(0.95 + 0.05 * Math.sin(now * 0.045));
          if (prevPhase !== "windup" || Math.floor(now * 0.025) !== Math.floor((now - rawDt * 1000) * 0.025)) {
            sharedVfx.emitAwakeningStage("charge", state.x, state.y, state.z, bladeTintHex, secHex, 0.55);
          }
        } else {
          rig.spinner.scale.setScalar(1.0);
        }
        if (isSpecialState && specialPhase === "active" && prevPhase === "windup") {
          sharedVfx.emitShockwave(state.x, state.y + 0.14, state.z, bladeTintHex, 6.2, 0.32, 0.45);
        } else if (isSpecialState && specialPhase === "recover" && prevPhase === "active") {
          for (let v = 0; v < 6; v++) {
            const ang = (v / 6) * Math.PI * 2;
            sharedVfx.emitParticle({
              x: state.x + Math.cos(ang) * 0.42,
              y: state.y + 0.16,
              z: state.z + Math.sin(ang) * 0.42,
              vx: Math.cos(ang) * 2.8,
              vy: 1.4 + (v % 2) * 0.9,
              vz: Math.sin(ang) * 2.8,
              life: 0.34,
              size: 0.88,
              grow: 0.8,
              alpha: 0.42,
              colorHex: v % 2 === 0 ? 0x94a3b8 : bladeTintHex,
              mode: v % 2 === 0 ? 2 : 1,
            });
          }
        }
        if (isP1) p1PrevSpecialPhase = specialPhase;
        else p2PrevSpecialPhase = specialPhase;

        const rpmNorm = Math.min(1, state.rpm / Math.max(1000, state.maxRpm));
        const linearSpeed = Math.hypot(state.vx, state.vz);
        const speedNorm = Math.min(1, linearSpeed / 12.5);
        const surgeBoost =
          state.state === "active" && state.activeAction === "dash"
            ? 1.0
            : state.specialBuffTimer > 0
            ? 0.75
            : Math.max(0, speedNorm - 0.28) * 0.9;

        const dishGroundY = getDishHeight(state.x, state.z, sim.stadium);
        const isGrounded = state.y <= dishGroundY + 0.18 && !state.ringOut;
        // Airborne tumble during Clash Cinematic -> smoothly levels out upon landing
        if (clashCine && clashCine.active && !isGrounded && !state.bursted) {
          const tumbleDelta =
            BATTLE_CONFIG.clashCinematic.tumbleSpinRate *
            rawDt *
            (isP1 ? 1 : -1);
          rig.spinner.rotation.x += tumbleDelta;
          rig.spinner.rotation.z += tumbleDelta * 0.72;
        } else {
          rig.spinner.rotation.x *= Math.exp(-14 * rawDt);
          rig.spinner.rotation.z *= Math.exp(-14 * rawDt);
        }
        rig.syncEnergy(
          now * 0.001,
          rawDt,
          ultFrozen ? 0 : simFrameDt,
          rpmNorm,
          speedNorm,
          surgeBoost,
          state.build.spinDirection === "cw" ? -1 : 1,
          state.spirit >= 100 || state.specialBuffTimer > 0,
          state.bursted,
          isGrounded
        );
        moteMat.uniforms["uTime"].value = now * 0.001;
        const isDashing = state.state === "active" && state.activeAction === "dash";
        const isRailDash = isDashing && state.actionVariant !== "forward";
        if (state.attachedRailIdx !== null && !state.bursted && !state.ringOut) {
          soundEngine.playRailGrind();
        }
        const trailMat = trailMesh.material as THREE.ShaderMaterial;
        const tipTrailMat = tipTrailMesh.material as THREE.ShaderMaterial;
        trailMat.uniforms["uColor"].value.copy(isRailDash ? railBlueTrailColor : isP1 ? p1BaseTrailColor : p2BaseTrailColor);
        trailMat.uniforms["uOpacity"].value =
          state.bursted || state.ringOut
            ? 0
            : isRailDash
            ? 0.36
            : Math.min(
                0.30,
                0.08 +
                  speedNorm * 0.12 +
                  (isDashing ? 0.14 : 0) +
                  (state.specialBuffTimer > 0 ? 0.08 : 0)
              );
        tipTrailMat.uniforms["uOpacity"].value =
          state.bursted || state.ringOut
            ? 0
            : Math.min(0.95, 0.22 + speedNorm * 0.62 + (isDashing ? 0.20 : 0));

        // Blade-Matched Elemental Awakening Aura (Pulses softly at 100 Spirit, blazes full power while Awakened)
        const whoId = isP1 ? "p1" : "p2";
        const isCutsceneAwakening = Boolean(awakenSeq && awakenSeq.active && awakenSeq.owner === whoId);
        const auraLevel =
          state.bursted || state.ringOut
            ? 0
            : isSpecialState && state.state === "windup"
            ? 0.72
            : isSpecialState && state.state === "recover"
            ? 0.42
            : state.specialBuffTimer > 0 || isCutsceneAwakening
            ? 1.0
            : state.spirit >= 100
            ? 0.36
            : 0;
        rig.updateAwakenedAura(now * 0.001, rawDt, auraLevel);

        // Forward Sonic Dash Energy Cone & Mach Shock Rings during Dash
        rig.dashEnergyGroup.visible = isDashing && !state.bursted && !state.ringOut;
        if (rig.dashEnergyGroup.visible) {
          rig.dashShaderMat.uniforms["uTime"].value = now * 0.001;
          if (linearSpeed > 0.4) {
            rig.dashEnergyGroup.rotation.y = Math.atan2(state.vx, state.vz);
          }
          const surge = 0.96 + Math.sin(now * 0.04) * 0.12 + speedNorm * 0.22;
          rig.dashEnergyGroup.scale.set(surge, surge, surge * 1.15);
        }

        // Energy Shield Sphere during Guard or active Shield Shell
        const shieldMesh = isP1 ? p1ShieldSphere : p2ShieldSphere;
        const shieldActive =
          !state.bursted &&
          !state.ringOut &&
          (state.shieldBuffTimer > 0 ||
            (state.state === "active" && state.activeAction === "guard") ||
            (state.dataMove.phase === "active" &&
              (state.dataMove.activeMove?.motion.kind === "guard_stance" ||
                state.dataMove.activeMove?.motion.kind === "brace_stance")));
        shieldMesh.visible = shieldActive;
        if (shieldActive) {
          const shieldColorHex =
            state.dataMove.phase === "active" && state.dataMove.activeMove
              ? state.dataMove.activeMove.colorHex
              : "#38bdf8";
          (shieldMesh.material as THREE.MeshBasicMaterial).color.set(shieldColorHex);
          shieldMesh.position.set(state.x, state.y + 0.22, state.z);
          shieldMesh.rotation.y += rawDt * 2.2;
          const pulse = 1.0 + Math.sin(now * 0.015) * 0.05;
          shieldMesh.scale.setScalar(pulse);
        }

        // Ground Contact Shadow fades when airborne
        const groundHeight = Math.max(0, state.y - 0.1);
        (rig.contactShadow.material as THREE.MeshBasicMaterial).opacity = Math.max(
          0.18,
          0.78 - groundHeight * 0.15
        );

        if (rig.ownerHalo) {
          rig.ownerHalo.visible = !state.bursted && !state.ringOut;
          rig.ownerHalo.position.y = Math.max(-0.06, Math.min(0.06, dishGroundY - state.y + 0.015));
          rig.ownerHalo.rotation.set(
            -state.tiltX * 0.85,
            rig.ownerHalo.rotation.y + rawDt * (isP1 ? 1.6 : -1.6),
            -state.tiltZ * 0.85
          );
          rig.ownerHalo.scale.setScalar(
            isSpecialState && state.state === "windup"
              ? 0.82 + 0.16 * Math.sin(now * 0.03)
              : isSpecialState && state.state === "recover"
              ? 0.90
              : 1.0
          );
        }

        // Burst explosion 3-part separation (Layer, Weight Disc, Driver Tip fly apart during 0.6s slow-mo)
        if (state.bursted) {
          const btStep = rawDt * (finishSlowMoTimer > 0 ? 0.65 : 1.1);
          const bt = isP1 ? (p1BurstT = Math.min(1.6, p1BurstT + btStep)) : (p2BurstT = Math.min(1.6, p2BurstT + btStep));
          const dirSign = isP1 ? -1 : 1;
          rig.layerGroup.position.set(
            dirSign * 2.5 * bt,
            Math.max(0.06, 3.8 * bt - 2.6 * bt * bt),
            1.4 * bt
          );
          rig.layerGroup.rotation.set(bt * 5.2, bt * 3.2, dirSign * bt * 6.8);

          rig.discGroup.position.set(
            -dirSign * 2.3 * bt,
            Math.max(0.02, 2.2 * bt - 2.5 * bt * bt),
            -1.6 * bt
          );
          rig.discGroup.rotation.set(-bt * 3.8, 0, -dirSign * bt * 4.5);

          rig.tipGroup.position.set(
            dirSign * 0.9 * bt,
            Math.max(0.0, 2.6 * bt - 2.9 * bt * bt),
            -2.4 * bt
          );
          rig.tipGroup.rotation.set(bt * 6.4, 0, bt * 4.0);
        } else {
          if (isP1) p1BurstT = 0;
          else p2BurstT = 0;
          rig.layerGroup.position.set(0, 0, 0);
          rig.layerGroup.rotation.set(0, 0, 0);
          rig.discGroup.position.set(0, 0, 0);
          rig.discGroup.rotation.set(0, 0, 0);
          rig.tipGroup.position.set(0, 0, 0);
          rig.tipGroup.rotation.set(0, 0, 0);
        }

        // Update 3D Tapered Energy Ribbon + Razor-Thin White Tip Speed Streak (length strictly tied to speed)
        const activeSegments = Math.max(
          3,
          Math.min(
            TRAIL_SEGMENTS,
            Math.round(3 + (TRAIL_SEGMENTS - 3) * Math.min(1, speedNorm * 0.92 + (isDashing ? 0.30 : 0)))
          )
        );
        const arr = (trailMesh.geometry.attributes.position as THREE.BufferAttribute).array as Float32Array;
        const tipArr = (tipTrailMesh.geometry.attributes.position as THREE.BufferAttribute).array as Float32Array;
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
          const segFade = i < activeSegments ? 1 - i / activeSegments : 0;
          const halfWidth =
            segFade *
            (isDashing ? 0.22 + speedNorm * 0.10 : 0.05 + speedNorm * 0.06);
          const idx6 = i * 6;
          arr[idx6] = pt.x + px * halfWidth;
          arr[idx6 + 1] = pt.y + 0.08;
          arr[idx6 + 2] = pt.z + pz * halfWidth;
          arr[idx6 + 3] = pt.x - px * halfWidth;
          arr[idx6 + 4] = pt.y + 0.08;
          arr[idx6 + 5] = pt.z - pz * halfWidth;

          const tipW = segFade * (0.018 + speedNorm * 0.026);
          const groundTipY = getDishHeight(pt.x, pt.z, sim.stadium) + 0.032;
          const onBowl = pt.y <= groundTipY + 0.24 && segFade > 0;
          tipArr[idx6] = pt.x + px * (onBowl ? tipW : 0);
          tipArr[idx6 + 1] = groundTipY;
          tipArr[idx6 + 2] = pt.z + pz * (onBowl ? tipW : 0);
          tipArr[idx6 + 3] = pt.x - px * (onBowl ? tipW : 0);
          tipArr[idx6 + 4] = groundTipY;
          tipArr[idx6 + 5] = pt.z - pz * (onBowl ? tipW : 0);
        }
        trailMesh.geometry.attributes.position.needsUpdate = true;
        tipTrailMesh.geometry.attributes.position.needsUpdate = true;
      };

      syncRig(p1Rig, sim.p1, p1TrailMesh, p1TipTrailMesh, true);
      syncRig(p2Rig, sim.p2, p2TrailMesh, p2TipTrailMesh, false);

      // Update Aerial Target-Lock Reticle around opponent
      const lockOwner =
        sim.p1.targetLockWindowTimer > 0 ||
        sim.p1.aerialTargetTimer > 0 ||
        sim.p1.counterLockActiveTimer > 0
          ? sim.p1
          : sim.p2.targetLockWindowTimer > 0 ||
            sim.p2.aerialTargetTimer > 0 ||
            sim.p2.counterLockActiveTimer > 0
          ? sim.p2
          : null;
      if (lockOwner) {
        const lockedTarget = lockOwner.id === "p1" ? sim.p2 : sim.p1;
        const winT = lockOwner.targetLockWindowTimer;
        const inSweetSpot = winT >= 0.28 && winT <= 0.68;
        const isDiving = lockOwner.aerialTargetTimer > 0 || lockOwner.counterLockActiveTimer > 0;
        targetLockGroup.visible = true;
        targetLockGroup.position.set(lockedTarget.x, lockedTarget.y + 0.14, lockedTarget.z);
        lockReticleMat.uniforms["uTime"].value = now * 0.001;
        lockReticleMat.uniforms["uProgress"].value = winT > 0 ? winT / 0.90 : 0.0;
        lockReticleMat.uniforms["uSweetSpot"].value = inSweetSpot || lockOwner.targetLockPerfect ? 1.0 : 0.0;
        lockReticleMat.uniforms["uLocked"].value = isDiving ? 1.0 : 0.0;
        lockBeamMat.uniforms["uColor"].value.setHex(
          inSweetSpot || lockOwner.targetLockPerfect ? 0xfacc15 : 0x38bdf8
        );
        lockBeamMat.uniforms["uIntensity"].value = isDiving ? 0.55 : inSweetSpot ? 0.45 : 0.22;
      } else {
        targetLockGroup.visible = false;
      }

      // 0.8s Counter Window Shrinking Ring Cue around Player 1
      if ((sim.p1.counterLockWindowTimer > 0 || sim.p1.freeCounterTimer > 0) && !sim.finished) {
        const ratio =
          sim.p1.counterLockWindowTimer > 0
            ? Math.max(0, Math.min(1, sim.p1.counterLockWindowTimer / BATTLE_CONFIG.gameplay.counterWindowSec))
            : Math.max(0, Math.min(1, sim.p1.freeCounterTimer / 0.9));
        counterRingMesh.visible = true;
        counterRingMesh.position.set(sim.p1.x, getDishHeight(sim.p1.x, sim.p1.z, sim.stadium) + 0.12, sim.p1.z);
        counterRingMesh.scale.setScalar(0.70 + ratio * 1.25);
        counterRingMat.color.setHex(ratio < 0.45 || sim.p1.freeCounterTimer > 0 ? 0xfacc15 : 0x38bdf8);
        counterRingMat.opacity = 0.72 + (1 - ratio) * 0.22;
      } else {
        counterRingMesh.visible = false;
      }

      // Pooled Dash Spin Rings + Faint Ghost Blade Copies while either top executes an active Dash
      dashRingAccum += rawDt;
      dashGhostAccum += rawDt;
      const emitDashRingNow = dashRingAccum >= 0.07;
      const emitDashGhostNow = dashGhostAccum >= BATTLE_CONFIG.trails.ghostEmitIntervalSec;
      if (emitDashRingNow) dashRingAccum = 0;
      if (emitDashGhostNow) dashGhostAccum = 0;
      if (emitDashRingNow || emitDashGhostNow) {
        [
          { st: sim.p1, tintHex: p1BaseTrailColor.getHex() },
          { st: sim.p2, tintHex: p2BaseTrailColor.getHex() },
        ].forEach(({ st: b, tintHex }) => {
          if (b.state === "active" && b.activeAction === "dash" && !b.bursted && !b.ringOut) {
            if (emitDashRingNow) {
              const dr = allocSlot(dashRingPool);
              dr.active = true;
              dr.mesh.visible = true;
              dr.mesh.position.set(b.x, b.y + 0.18, b.z);
              dr.mesh.rotation.set(0.35, Math.atan2(b.vx, b.vz), 0);
              dr.mesh.scale.setScalar(0.9);
              (dr.mesh.material as THREE.MeshBasicMaterial).color.setHex(0x38bdf8);
              dr.vx = 0;
              dr.vy = 0;
              dr.vz = 0;
              dr.life = 0;
              dr.maxLife = 0.24;
              dr.growRate = 5.5;
              dr.baseOpacity = 0.48;
            }
            if (emitDashGhostNow) {
              const gh = allocSlot(dashGhostPool);
              gh.active = true;
              gh.mesh.visible = true;
              gh.mesh.position.set(b.x, b.y + 0.02, b.z);
              gh.mesh.rotation.set(b.tiltX, b.spinAngle, b.tiltZ);
              gh.mesh.scale.setScalar(1.0);
              const gMat = gh.mesh.material as THREE.ShaderMaterial;
              gMat.uniforms["uColor"].value.setHex(
                b.actionVariant !== "forward" ? 0x7dd3fc : tintHex
              );
              gMat.uniforms["uOpacity"].value = BATTLE_CONFIG.trails.ghostMaxOpacity;
              gh.vx = 0;
              gh.vy = 0;
              gh.vz = 0;
              gh.life = 0;
              gh.maxLife = BATTLE_CONFIG.trails.ghostLifeSec;
              gh.growRate = 0.22;
              gh.baseOpacity = BATTLE_CONFIG.trails.ghostMaxOpacity;
            }
          }
        });
      }

      // Velocity-responsive Screen-Space Motion Blur (AfterimagePass spikes during clashes & dashes)
      const peakVel = Math.max(
        Math.hypot(sim.p1.vx, sim.p1.vz),
        Math.hypot(sim.p2.vx, sim.p2.vz)
      );
      const targetBlur =
        qualityPresetRef.current === "low"
          ? 0.0
          : cutsceneSlowMoTimer > 0 || slowMoTimer > 0 || heavyZoomTimer > 0
          ? qualityPresetRef.current === "high"
            ? 0.36
            : 0.22
          : sim.p1.activeAction === "dash" || sim.p2.activeAction === "dash"
          ? qualityPresetRef.current === "high"
            ? 0.26
            : 0.14
          : 0.0;
      const dampUniform = afterimagePass.uniforms["damp"];
      dampUniform.value += (targetBlur - dampUniform.value) * Math.min(1, rawDt * 10);
      afterimagePass.enabled = qualityPresetRef.current !== "low" && dampUniform.value > 0.018;

      // Step unified GPU particles, shader shockwaves & floor decals (pauses battle-vfx during hit-stop)
      const vfxDt = sim.hitStopTimer > 0 ? 0 : rawDt * currentTimeScale;
      vfx.update(vfxDt, getDishHeight((sim.p1.x + sim.p2.x) * 0.5, (sim.p1.z + sim.p2.z) * 0.5, sim.stadium));
      const pDt = rawDt * Math.max(0.16, currentTimeScale);
      sharedVfx.update(pDt, sim.stadium);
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
      for (let i = 0; i < crackPool.length; i++) {
        const ck = crackPool[i];
        if (!ck.active) continue;
        ck.life += rawDt;
        if (ck.life >= ck.maxLife) {
          ck.active = false;
          ck.mesh.visible = false;
          continue;
        }
        const t = ck.life / ck.maxLife;
        ck.mesh.scale.setScalar(ck.mesh.scale.x + ck.growRate * rawDt);
        (ck.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, ck.baseOpacity * (1 - t));
      }
      // Apex Spin vertical energy surge pillars
      for (let i = 0; i < surgePillarPool.length; i++) {
        const p = surgePillarPool[i];
        if (!p.active) continue;
        p.life += rawDt;
        if (p.life >= p.maxLife) {
          p.active = false;
          p.mesh.visible = false;
          continue;
        }
        const t = p.life / p.maxLife;
        const wScale = 0.65 + t * 1.15;
        const hScale = Math.min(1, 0.25 + t * 2.2);
        p.mesh.scale.set(wScale, hScale, wScale);
        p.mesh.rotation.y += rawDt * 10;
        (p.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.82;
      }
      // Apex Spin crescent claw slash waves
      for (let i = 0; i < apexSlashPool.length; i++) {
        const arc = apexSlashPool[i];
        if (!arc.active) continue;
        arc.life += rawDt;
        if (arc.life >= arc.maxLife) {
          arc.active = false;
          arc.mesh.visible = false;
          continue;
        }
        const t = arc.life / arc.maxLife;
        arc.mesh.scale.setScalar(0.7 + t * 1.55);
        (arc.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.95;
      }
      // Apex Spin bullet dive comet cones enveloping airborne diving tops
      const diveActors = [
        { top: sim.p1, tintHex: p1BaseTrailColor.getHex() },
        { top: sim.p2, tintHex: p2BaseTrailColor.getHex() },
      ];
      for (let i = 0; i < diveCones.length; i++) {
        const cone = diveCones[i];
        const { top, tintHex } = diveActors[i];
        const isDiving = (top.meteorDiveActive || top.aerialTargetTimer > 0) && !top.bursted && !top.ringOut;
        if (isDiving) {
          cone.mesh.visible = true;
          cone.mesh.position.set(top.x, top.y + 0.85, top.z);
          cone.mesh.rotation.y += rawDt * 16;
          cone.mat.color.setHex(tintHex);
          cone.mat.opacity = 0.85;
        } else {
          cone.mesh.visible = false;
        }
      }
      // Sync cannon-es 3D rigid-body shatter fragments & burst parts
      const physDebris = sim.physicsWorld.debris;
      for (let i = 0; i < physDebrisMeshes.length; i++) {
        const mesh = physDebrisMeshes[i];
        const d = physDebris[i];
        if (!d) {
          mesh.visible = false;
        } else {
          mesh.visible = true;
          mesh.position.set(d.body.position.x, d.body.position.y, d.body.position.z);
          mesh.quaternion.set(
            d.body.quaternion.x,
            d.body.quaternion.y,
            d.body.quaternion.z,
            d.body.quaternion.w
          );
          const sc = d.kind === "layer" ? 1.35 : d.kind === "disc" ? 1.05 : 0.72;
          mesh.scale.setScalar(sc);
          (mesh.material as THREE.MeshStandardMaterial).color.setHex(d.colorHex);
        }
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
        if (scorchSet.has(p) || debrisSet.has(p)) continue;
        p.life += pDt;
        if (p.life >= p.maxLife) {
          p.active = false;
          p.mesh.visible = false;
          continue;
        }
        if (turnLineSet.has(p) || ghostSet.has(p)) {
          p.mesh.position.x += p.vx * pDt;
          p.mesh.position.z += p.vz * pDt;
        } else {
          p.vy -= 14 * pDt;
          p.mesh.position.x += p.vx * pDt;
          p.mesh.position.y += p.vy * pDt;
          p.mesh.position.z += p.vz * pDt;
        }
        if (sparkSet.has(p)) {
          const floorY = getDishHeight(p.mesh.position.x, p.mesh.position.z, sim.stadium) + 0.04;
          if (p.mesh.position.y < floorY) {
            p.mesh.position.y = floorY;
            p.vy = Math.abs(p.vy) * 0.50;
            p.vx *= 0.80;
            p.vz *= 0.80;
          }
          p.mesh.lookAt(
            p.mesh.position.x + p.vx,
            p.mesh.position.y + p.vy,
            p.mesh.position.z + p.vz
          );
          const spd = Math.hypot(p.vx, p.vy, p.vz);
          const fade = Math.max(0.15, 1 - p.life / p.maxLife);
          p.mesh.scale.set(0.85 * fade, 0.85 * fade, Math.max(0.35, Math.min(1.65, spd * 0.12)) * fade);
        } else if (p.growRate > 0) {
          const s = 1 + p.life * p.growRate;
          p.mesh.scale.set(s, s, s);
        }
        const fadeOpacity = Math.max(0, p.baseOpacity * (1 - p.life / p.maxLife));
        if (p.mesh.material instanceof THREE.ShaderMaterial) {
          p.mesh.material.uniforms["uOpacity"].value = fadeOpacity;
        } else {
          (p.mesh.material as THREE.MeshBasicMaterial).opacity = fadeOpacity;
        }
      }

        // Dynamic Cinematic Camera Rig (Lower, Closer Hero Broadcast Framing + Dynamic Fight Tracking + Wheel Zoom)
      const midX = (sim.p1.x + sim.p2.x) * 0.5;
      const midY = (sim.p1.y + sim.p2.y) * 0.5;
      const midZ = (sim.p1.z + sim.p2.z) * 0.5;
      const zoomMult = cameraZoomRef.current;
      lookTarget.set(midX * 0.58, Math.max(0.28, midY * 0.58 + 0.34), midZ * 0.58);
      let desiredTilt = 0;
      let targetFov = 48;

      // Frame BOTH tops safely (>= 2 top-widths away) across all modes including finishes and cinematics
      const sepBlades = Math.hypot(sim.p1.x - sim.p2.x, sim.p1.z - sim.p2.z);
      const minSafe = Math.max(BATTLE_CONFIG.camera.minDistanceFromTops, BLADE_COLLISION_RADIUS * 4.2);

      const setTwoTopFinishCamera = () => {
        const pairYaw = sepBlades > 0.15 ? Math.atan2(sim.p2.x - sim.p1.x, sim.p2.z - sim.p1.z) + Math.PI * 0.5 : orbitYawRef.current;
        const sideDist = Math.max(minSafe + 1.0, sepBlades * 1.15 + 2.6);
        camPosTarget.set(
          midX + Math.sin(pairYaw) * sideDist,
          Math.max(midY + 2.35, 2.55),
          midZ + Math.cos(pairYaw) * sideDist
        );
        lookTarget.set(midX, Math.max(0.32, midY + 0.30), midZ);
      };

      if ((finishSlowMoTimer > 0 || finishBannerTimer > 0) && sim.result) {
        if (sim.result.finishType === "BURST_FINISH") {
          // Orbit closely around the exploding LOSER during 0.6s slow-mo as Layer, Disc, and Tip fly apart
          const loser = sim.p1.bursted ? sim.p1 : sim.p2.bursted ? sim.p2 : sim.result.winner === "p1" ? sim.p2 : sim.p1;
          const elapsedBurst = Math.max(0, BATTLE_CONFIG.burstFinish.bannerHoldSec - finishBannerTimer);
          const orbitAng = orbitYawRef.current + elapsedBurst * BATTLE_CONFIG.burstFinish.orbitSpeedRad;
          const orbitDist = Math.max(minSafe + 0.55, BATTLE_CONFIG.burstFinish.orbitDistMin);
          const loserGroundY = getDishHeight(loser.x, loser.z, stadium);
          camPosTarget.set(
            loser.x + Math.sin(orbitAng) * orbitDist,
            Math.max(loser.y + 1.55, loserGroundY + 1.65),
            loser.z + Math.cos(orbitAng) * orbitDist
          );
          lookTarget.set(loser.x, Math.max(loserGroundY + 0.36, loser.y + 0.38), loser.z);
          desiredTilt = -0.055;
          targetFov = 48;
        } else {
          setTwoTopFinishCamera();
          desiredTilt = -0.04;
          targetFov = 49;
        }
      } else if (sim.cinematicTimer > 0 && sim.cinematicFocus && !(awakenSeq && awakenSeq.active)) {
        setTwoTopFinishCamera();
        desiredTilt = -0.04;
        targetFov = 49;
      } else if (cameraModeRef.current === "top") {
        const topHeight = stadium.dishRadius * 2.18 * zoomMult;
        camPosTarget.set(Math.sin(orbitYawRef.current) * 1.25, topHeight, Math.cos(orbitYawRef.current) * 1.25);
        lookTarget.set(0, 0.25, 0);
        targetFov = 48;
      } else if (cameraModeRef.current === "orbit") {
        const rOrbit = Math.max(minSafe + 1.4, (stadium.dishRadius * 1.48 + sepBlades * 0.28) * zoomMult);
        const yaw = orbitYawRef.current;
        const pitch = orbitPitchRef.current;
        camPosTarget.set(
          midX * 0.55 + Math.sin(yaw) * Math.cos(pitch) * rOrbit,
          Math.sin(pitch) * rOrbit + 0.55,
          midZ * 0.55 + Math.cos(yaw) * Math.cos(pitch) * rOrbit
        );
        lookTarget.set(midX * 0.75, 0.35, midZ * 0.75);
      } else {
        // Step 2: Eased Low Chase Cam behind player's top (action = dynamic low chase; worm/Low-Cam = extra-low hero chase)
        const isLowMode = cameraModeRef.current === "worm";
        const isPre = phaseRef.current === "prelaunch" || phaseRef.current === "countdown";
        const isDashing =
          sim.p1.state === "active" &&
          sim.p1.activeAction === "dash" &&
          !(awakenSeq && awakenSeq.active) &&
          !(clashCine?.active);

        dashCamBlend += ((isDashing ? 1 : 0) - dashCamBlend) * (1 - Math.exp(-(isDashing ? 9.5 : 5.5) * Math.min(0.033, rawDt)));
        const easedDash = dashCamBlend * dashCamBlend * (3 - 2 * dashCamBlend);

        if (isPre) {
          const preYaw = orbitYawRef.current;
          const preR = stadium.dishRadius * (isLowMode ? 1.18 : 1.26) * zoomMult;
          const preH = stadium.bowlDepth + stadium.rimHeight + (isLowMode ? 1.35 : 2.55);
          camPosTarget.set(Math.sin(preYaw) * preR, preH, Math.cos(preYaw) * preR);
          lookTarget.set(0, 0.35, 0);
          targetFov = isLowMode ? 52 : 47;
        } else {
          // Smoothly track vector behind player's top toward rival + player's momentum, allowing manual yaw offset
          const dxFoe = sim.p2.x - sim.p1.x;
          const dzFoe = sim.p2.z - sim.p1.z;
          const distFoe = Math.hypot(dxFoe, dzFoe) || 1;
          const foeDirX = dxFoe / distFoe;
          const foeDirZ = dzFoe / distFoe;
          const p1Spd = Math.hypot(sim.p1.vx, sim.p1.vz);
          const velDirX = p1Spd > 0.6 ? sim.p1.vx / p1Spd : foeDirX;
          const velDirZ = p1Spd > 0.6 ? sim.p1.vz / p1Spd : foeDirZ;
          // Prioritize keeping rival in forward cone while Lock-On is active; otherwise follow player's velocity direction
          const velWeight = cameraLockOnRef.current ? 0.22 + easedDash * 0.26 : 0.92;
          let goalDirX = foeDirX * (1 - velWeight) + velDirX * velWeight;
          let goalDirZ = foeDirZ * (1 - velWeight) + velDirZ * velWeight;
          const gLen = Math.hypot(goalDirX, goalDirZ) || 1;
          goalDirX /= gLen;
          goalDirZ /= gLen;

          // Subtle user yaw offset relative to default 0.18 rad
          const userYawDelta = orbitYawRef.current - 0.18;
          if (Math.abs(userYawDelta) > 0.01) {
            const cy = Math.cos(userYawDelta);
            const sy = Math.sin(userYawDelta);
            const rxD = goalDirX * cy - goalDirZ * sy;
            const rzD = goalDirX * sy + goalDirZ * cy;
            goalDirX = rxD;
            goalDirZ = rzD;
          }

          const dirEase = 1 - Math.exp(-(3.4 + easedDash * 3.8) * Math.min(0.033, rawDt));
          chaseDirX += (goalDirX - chaseDirX) * dirEase;
          chaseDirZ += (goalDirZ - chaseDirZ) * dirEase;
          const cLen = Math.hypot(chaseDirX, chaseDirZ) || 1;
          chaseDirX /= cLen;
          chaseDirZ /= cLen;

          // Main Chase Camera: low, behind, and above player's top (with optional Over-the-Shoulder offset [O])
          const topWidthW = BLADE_COLLISION_RADIUS * 2;
          const shoulderOffsetM = cameraShoulderRef.current * (0.95 * topWidthW);
          const camRightX = -chaseDirZ;
          const camRightZ = chaseDirX;
          const baseChaseDist = (isLowMode ? 4.2 : 4.7) * topWidthW * zoomMult;
          const p1DishY = getDishHeight(sim.p1.x, sim.p1.z, stadium);
          const chaseUpHeight = (isLowMode ? 1.60 : 1.85) * topWidthW;

          camPosTarget.set(
            sim.p1.x - chaseDirX * baseChaseDist + camRightX * shoulderOffsetM,
            Math.max(sim.p1.y + chaseUpHeight, p1DishY + chaseUpHeight),
            sim.p1.z - chaseDirZ * baseChaseDist + camRightZ * shoulderOffsetM
          );
          // When trailing near the outer perimeter, glide along the interior rail wall so the stadium rim never clips in front of the player's blade
          const innerChaseR = stadium.dishRadius - 0.42;
          const rawChaseR = Math.hypot(camPosTarget.x, camPosTarget.z);
          if (rawChaseR > innerChaseR) {
            const camAng = Math.atan2(camPosTarget.z, camPosTarget.x);
            const p1Ang = Math.atan2(sim.p1.z, sim.p1.x);
            const angDiff = Math.atan2(Math.sin(camAng - p1Ang), Math.cos(camAng - p1Ang));
            const swingSign = Math.abs(angDiff) > 0.05 ? Math.sign(angDiff) : 1;
            const clampX = (camPosTarget.x / rawChaseR) * innerChaseR;
            const clampZ = (camPosTarget.z / rawChaseR) * innerChaseR;
            const distNow = Math.hypot(clampX - sim.p1.x, clampZ - sim.p1.z);
            if (distNow < minSafe + 0.55) {
              const targetArc = Math.min(1.15, (minSafe + 0.75 - distNow) / Math.max(2.0, innerChaseR));
              const swungAng = camAng + swingSign * targetArc;
              camPosTarget.x = Math.cos(swungAng) * innerChaseR;
              camPosTarget.z = Math.sin(swungAng) * innerChaseR;
            } else {
              camPosTarget.x = clampX;
              camPosTarget.z = clampZ;
            }
          }
          lookTarget.set(
            (cameraLockOnRef.current ? sim.p1.x * 0.45 + sim.p2.x * 0.55 : sim.p1.x + chaseDirX * 3.5) + camRightX * shoulderOffsetM * 0.35,
            Math.max(0.42, sim.p1.y * 0.45 + midY * 0.55 + 0.35),
            (cameraLockOnRef.current ? sim.p1.z * 0.45 + sim.p2.z * 0.55 : sim.p1.z + chaseDirZ * 3.5) + camRightZ * shoulderOffsetM * 0.35
          );
          desiredTilt = easedDash * 0.028 * Math.sign(chaseDirX * velDirZ - chaseDirZ * velDirX);
          targetFov = (isLowMode ? 62 : 60) + easedDash * 4.0 + (peakVel > 12.0 || clashPulse > 0.25 ? 2.0 : 0);
        }
      }

      // Safe Awakening camera (keeps BOTH tops + behind-rising beast cleanly framed, >= 2 top-widths away)
      if (awakenSeq && awakenSeq.active) {
        const camBlendIn = smooth01(awakenSeq.t / 0.35);
        const totalAwk =
          BATTLE_CONFIG.awakening.chargeSec +
          BATTLE_CONFIG.awakening.riseSec +
          BATTLE_CONFIG.awakening.roarSec +
          BATTLE_CONFIG.awakening.strikeSec +
          BATTLE_CONFIG.awakening.clearViewSec;
        const camBlendOut = 1 - smooth01((awakenSeq.t - (totalAwk - 0.55)) / 0.55);
        const camBlend = camBlendIn * camBlendOut;
        if (camBlend > 0.001) {
          const ab = awakenSeq.owner === "p1" ? sim.p1 : sim.p2;
          const eb = awakenSeq.owner === "p1" ? sim.p2 : sim.p1;
          const camR = Math.max(minSafe + 1.4, sepBlades * 0.85 + 3.2);
          const orbitAngle = awakenSeq.orbitStartYaw + awakenSeq.t * 0.32;
          const riseProgress = smooth01((awakenSeq.t - BATTLE_CONFIG.awakening.chargeSec) / BATTLE_CONFIG.awakening.riseSec);
          const camH = stadium.bowlDepth + 2.55 + riseProgress * 0.95;
          let awkX = ab.x - awakenSeq.behindDirX * camR + Math.sin(orbitAngle) * 1.1;
          let awkZ = ab.z - awakenSeq.behindDirZ * camR + Math.cos(orbitAngle) * 1.1;
          const maxAwkR = stadium.dishRadius * 0.96;
          const awkDist = Math.hypot(awkX, awkZ);
          if (awkDist > maxAwkR) {
            const scale = maxAwkR / awkDist;
            awkX *= scale;
            awkZ *= scale;
          }
          const awkLookX = ab.x * 0.65 + eb.x * 0.35 + awakenSeq.behindDirX * 0.35;
          const awkLookZ = ab.z * 0.65 + eb.z * 0.35 + awakenSeq.behindDirZ * 0.35;
          const awkLookY = ab.y + 0.55 + riseProgress * 0.65;

          camPosTarget.x += (awkX - camPosTarget.x) * camBlend;
          camPosTarget.y += (camH - camPosTarget.y) * camBlend;
          camPosTarget.z += (awkZ - camPosTarget.z) * camBlend;
          lookTarget.x += (awkLookX - lookTarget.x) * camBlend;
          lookTarget.y += (awkLookY - lookTarget.y) * camBlend;
          lookTarget.z += (awkLookZ - lookTarget.z) * camBlend;
          desiredTilt += (-0.03 - desiredTilt) * camBlend;
          targetFov += (51.0 - targetFov) * camBlend;
        }
      }

      // Clash Side Close-Up Camera (0.3x speed, dim arena 40%, BOTH tops fully in frame, return in 1s)
      if (clashCine && clashCine.active) {
        const dxPair = sim.p2.x - sim.p1.x;
        const dzPair = sim.p2.z - sim.p1.z;
        const sep = Math.hypot(dxPair, dzPair);
        let perpX = sep > 0.08 ? -dzPair / sep : Math.sin(clashCine.startYaw);
        let perpZ = sep > 0.08 ? dxPair / sep : Math.cos(clashCine.startYaw);
        // Keep side close-up on the nearest side relative to current camera to avoid jarring flips
        const curSideDot = perpX * (camBasePos.x - midX) + perpZ * (camBasePos.z - midZ);
        if (curSideDot < 0) {
          perpX = -perpX;
          perpZ = -perpZ;
        }
        const sideDist = Math.max(BATTLE_CONFIG.camera.minDistanceFromTops + 0.45, sep * 1.18 + 2.35);
        let ccX = midX + perpX * sideDist;
        let ccZ = midZ + perpZ * sideDist;
        const maxCcR = stadium.dishRadius * 0.94;
        const ccDist = Math.hypot(ccX, ccZ);
        if (ccDist > maxCcR) {
          const s = maxCcR / ccDist;
          ccX *= s;
          ccZ *= s;
        }
        const ccDur = BATTLE_CONFIG.clashCinematic.durationSec;
        const ccBlend =
          smooth01(clashCine.t / 0.14) *
          (1 - smooth01((clashCine.t - (ccDur - 0.30)) / 0.30));
        camPosTarget.x += (ccX - camPosTarget.x) * ccBlend;
        camPosTarget.y += (Math.max(midY + 1.35, clashCine.cy + 1.35) - camPosTarget.y) * ccBlend;
        camPosTarget.z += (ccZ - camPosTarget.z) * ccBlend;
        lookTarget.x += (midX - lookTarget.x) * ccBlend;
        lookTarget.y += (midY + 0.38 - lookTarget.y) * ccBlend;
        lookTarget.z += (midZ - lookTarget.z) * ccBlend;
        targetFov += (46.0 - targetFov) * ccBlend;
        desiredTilt += (-0.045 - desiredTilt) * ccBlend;
      }

      if (heavyZoomTimer > 0) {
        heavyZoomTimer = Math.max(0, heavyZoomTimer - rawDt);
        const zRatio = heavyZoomTimer / BATTLE_CONFIG.heavyHit.quickZoomDurationSec;
        targetFov -= Math.min(5.0, BATTLE_CONFIG.heavyHit.quickZoomDelta * 0.65) * zRatio;
      } else {
        heavyZoomTarget = null;
      }

      // Enforce safe camera distance (>= 2 top-widths) AND rim wall clearance so camera never clips into blades or arena rim
      const enforceSafeCamDist = (vec: THREE.Vector3) => {
        if (cameraModeRef.current === "top") return;
        for (let pass = 0; pass < 2; pass++) {
          for (const b of [sim.p1, sim.p2]) {
            if (b.ringOut) continue;
            const dxCam = vec.x - b.x;
            const dyCam = vec.y - b.y;
            const dzCam = vec.z - b.z;
            const d3 = Math.hypot(dxCam, dyCam, dzCam);
            if (d3 < minSafe) {
              const hLen = Math.hypot(dxCam, dzCam);
              const push = minSafe / Math.max(0.05, d3);
              if (hLen > 0.05) {
                vec.x = b.x + dxCam * push;
                vec.z = b.z + dzCam * push;
              } else {
                vec.z = b.z + minSafe;
              }
              vec.y = Math.max(vec.y, b.y + 1.35);
            }
          }
        }
        // Clear the stadium wall/rail cleanly AND guarantee neither blade's line-of-sight is occluded by the outer rim
        const camRadial = Math.hypot(vec.x, vec.z);
        const wallBlockR = stadium.dishRadius - 0.24;
        if (camRadial >= wallBlockR - 0.35) {
          const wallTopY = getDishHeight(stadium.dishRadius, 0, stadium) + stadium.rimHeight * 1.06;
          let minRimCamY = wallTopY + 0.72 + Math.max(0, camRadial - stadium.dishRadius) * 0.24;
          for (const b of [sim.p1, sim.p2]) {
            if (b.ringOut) continue;
            const bR = Math.hypot(b.x, b.z);
            if (bR < wallBlockR && camRadial > wallBlockR) {
              const toCamX = vec.x - b.x;
              const toCamZ = vec.z - b.z;
              const toCamLen = Math.hypot(toCamX, toCamZ) || 1;
              const edgeReach = Math.min(BLADE_COLLISION_RADIUS * 0.9, Math.max(0, wallBlockR - 0.06 - bR));
              const samplePts: Array<[number, number, number]> = [
                [b.x, b.y - 0.12, b.z],
                ...(edgeReach > 0.08
                  ? [[b.x + (toCamX / toCamLen) * edgeReach, b.y - 0.08, b.z + (toCamZ / toCamLen) * edgeReach] as [number, number, number]]
                  : []),
              ];
              for (const [px, py, pz] of samplePts) {
                const dxW = vec.x - px;
                const dzW = vec.z - pz;
                const aW = dxW * dxW + dzW * dzW;
                if (aW > 0.001) {
                  const bW = 2 * (px * dxW + pz * dzW);
                  const cW = px * px + pz * pz - wallBlockR * wallBlockR;
                  const disc = bW * bW - 4 * aW * cW;
                  if (disc > 0) {
                    const tCross = (-bW + Math.sqrt(disc)) / (2 * aW);
                    if (tCross > 0.04 && tCross < 1.0) {
                      const rayOverRimY = py + (wallTopY + 0.34 - py) / Math.max(0.24, tCross);
                      minRimCamY = Math.max(minRimCamY, rayOverRimY);
                    }
                  }
                }
              }
            }
          }
          vec.y = Math.max(vec.y, minRimCamY);
        }
      };
      enforceSafeCamDist(camPosTarget);

      // Keep nearby duels framed while leaving far/off-screen rivals to the Rival Marker
      if (!sim.p1.ringOut && !sim.p2.ringOut && cameraModeRef.current !== "top" && sepBlades < 14.5) {
        const aspect = Math.max(0.8, camera.aspect || 1.6);
        const halfFovV = THREE.MathUtils.degToRad(Math.max(camera.fov, targetFov)) * 0.5;
        const tanV = Math.tan(halfFovV);
        const tanH = tanV * aspect;
        const vFwdX = lookTarget.x - camPosTarget.x;
        const vFwdY = lookTarget.y - camPosTarget.y;
        const vFwdZ = lookTarget.z - camPosTarget.z;
        const fLen = Math.hypot(vFwdX, vFwdY, vFwdZ) || 1;
        const fnx = vFwdX / fLen;
        const fny = vFwdY / fLen;
        const fnz = vFwdZ / fLen;
        let rx = -fnz;
        let rz = fnx;
        const rLen = Math.hypot(rx, rz) || 1;
        rx /= rLen;
        rz /= rLen;
        const ux = -rz * fny;
        const uy = rz * fnx - rx * fnz;
        const uz = rx * fny;

        let maxPullRatio = 1.0;
        for (const top of [sim.p1, sim.p2]) {
          const dx = top.x - camPosTarget.x;
          const dy = top.y + 0.25 - camPosTarget.y;
          const dz = top.z - camPosTarget.z;
          const depth = dx * fnx + dy * fny + dz * fnz;
          const hOff = Math.abs(dx * rx + dz * rz) + BLADE_COLLISION_RADIUS * 1.45;
          const vOff = Math.abs(dx * ux + dy * uy + dz * uz) + 0.52;
          if (depth <= 1.65) {
            maxPullRatio = Math.max(maxPullRatio, 1.4);
          } else {
            const needH = hOff / Math.max(0.15, tanH * 0.80 * depth);
            const needV = vOff / Math.max(0.15, tanV * 0.78 * depth);
            maxPullRatio = Math.max(maxPullRatio, needH, needV);
          }
        }
        if (maxPullRatio > 1.01) {
          const clampedPull = Math.min(1.55, maxPullRatio);
          camPosTarget.x = lookTarget.x - vFwdX * clampedPull;
          camPosTarget.y = Math.max(camPosTarget.y, lookTarget.y - vFwdY * clampedPull);
          camPosTarget.z = lookTarget.z - vFwdZ * clampedPull;
          targetFov = Math.min(64, targetFov + (clampedPull - 1.0) * 8);
          enforceSafeCamDist(camPosTarget);
        }
      }

      if (fovKickTimer > 0) {
        fovKickTimer = Math.max(0, fovKickTimer - rawDt);
        targetFov += 3.0 * (fovKickTimer / 0.16);
      }

      const camDt = Math.min(0.033, rawDt);
      const posRate = clashCine?.active
        ? BATTLE_CONFIG.clashCinematic.cameraReturnBlendRate
        : heavyZoomTimer > 0
        ? 16.0
        : awakenSeq?.active
        ? 11.5
        : 8.5;
      const lookRate = awakenSeq?.active || clashCine?.active ? 14.5 : 11.5;
      camBasePos.lerp(camPosTarget, 1 - Math.exp(-posRate * camDt));
      enforceSafeCamDist(camBasePos);
      camLookCurrent.lerp(lookTarget, 1 - Math.exp(-lookRate * camDt));

      if (Math.abs(targetFov - camera.fov) > 0.08) {
        const fovRate = heavyZoomTimer > 0 ? 18.0 : 8.5;
        camera.fov += (targetFov - camera.fov) * (1 - Math.exp(-fovRate * camDt));
        camera.updateProjectionMatrix();
      }

      let shakeX = 0;
      let shakeY = 0;
      if (shakeIntensity > 0.003) {
        shakeX = Math.sin(now * 0.044) * shakeIntensity * 0.36;
        shakeY = Math.cos(now * 0.058) * shakeIntensity * 0.28;
        shakeIntensity *= Math.exp(-11.0 * camDt);
      } else {
        shakeIntensity = 0;
      }

      camera.position.set(camBasePos.x + shakeX, camBasePos.y + shakeY, camBasePos.z);
      camCurrentTilt += (desiredTilt - camCurrentTilt) * (1 - Math.exp(-10.5 * camDt));
      camera.lookAt(camLookCurrent);
      if (Math.abs(camCurrentTilt) > 0.0002) {
        camera.rotateZ(camCurrentTilt);
      }
      camera.updateMatrixWorld();

      // GPU-composited floating overhead YOU / ENEMY badges (clamps off-screen / far rival cleanly!)
      const { w: vpW, h: vpH } = containerSizeRef.current;
      const projectTag = (el: HTMLDivElement | null, state: ArenaSimulation["p1"], yOffset = 0.98) => {
        if (!el) return;
        if (state.ringOut || state.bursted) {
          el.style.opacity = "0";
          return;
        }
        projVec.set(state.x, state.y + yOffset, state.z);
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
      projectTag(p1TagRef.current, sim.p1, 1.85);
      if (p2TagRef.current) {
        if (sim.p2.ringOut || sim.p2.bursted) {
          p2TagRef.current.style.opacity = "0";
        } else {
          projVec.set(sim.p2.x, sim.p2.y + 0.98, sim.p2.z);
          projVec.project(camera);
          const behind = projVec.z > 1;
          const rawNdcX = behind ? -projVec.x : projVec.x;
          const rawNdcY = behind ? -Math.abs(projVec.y || 0.7) : projVec.y;
          const rawX = (rawNdcX * 0.5 + 0.5) * vpW;
          const rawY = (-rawNdcY * 0.5 + 0.5) * vpH;
          const padX = 68;
          const padTop = 76;
          const padBot = 54;
          const offScreen =
            behind || rawX < padX || rawX > vpW - padX || rawY < padTop || rawY > vpH - padBot;
          const clampedX = Math.max(padX, Math.min(vpW - padX, rawX));
          const clampedY = Math.max(padTop, Math.min(vpH - padBot, rawY));
          p2TagRef.current.style.opacity = "1";
          p2TagRef.current.style.transform = `translate3d(${clampedX.toFixed(1)}px, ${clampedY.toFixed(1)}px, 0) translate(-50%, ${offScreen ? "-50%" : "-100%"})`;
          const distM = Math.round(Math.hypot(sim.p2.x - sim.p1.x, sim.p2.z - sim.p1.z));
          const prefix = p2ModeRef.current === "local_p2" ? "P2" : "ENEMY";
          const arrowDir = offScreen
            ? rawX < padX
              ? "◀ "
              : rawX > vpW - padX
              ? " ▶"
              : rawY < padTop
              ? "▲ "
              : "▼ "
            : "";
          const labelTxt = offScreen
            ? rawX > vpW - padX
              ? `${prefix} · ${distM}m${arrowDir}`
              : `${arrowDir}${prefix} · ${distM}m`
            : distM >= 12
            ? `${prefix} · ${p2NameRef.current} (${distM}m)`
            : `${prefix} · ${p2NameRef.current}`;
          if (p2TagLabelRef.current && p2TagLabelRef.current.textContent !== labelTxt) {
            p2TagLabelRef.current.textContent = labelTxt;
          }
          if (p2TagArrowRef.current) {
            p2TagArrowRef.current.style.display = offScreen ? "none" : "block";
          }
        }
      }
      const syncMoveTag = (
        el: HTMLSpanElement | null,
        label: string,
        colorHex: string,
        start: number,
        until: number
      ) => {
        if (!el) return;
        if (!label || sim.elapsed >= until) {
          el.style.display = "none";
          return;
        }
        const remain = until - sim.elapsed;
        const fadeOut = remain < 0.18 ? Math.max(0, remain / 0.18) : 1;
        const age = Math.max(0, sim.elapsed - start);
        const popScale = age < 0.10 ? 0.92 + (1 - age / 0.10) * 0.16 : 1.0;
        el.style.display = "inline-block";
        el.style.opacity = fadeOut.toFixed(2);
        el.style.borderColor = colorHex;
        el.style.color = colorHex;
        el.style.boxShadow = `0 0 10px ${colorHex}55`;
        el.style.transform = `scale(${popScale.toFixed(2)})`;
        if (el.textContent !== label) el.textContent = label;
      };
      syncMoveTag(p1MoveTagRef.current, p1LastMoveLabel, p1LastMoveColor, p1LastMoveStart, p1LastMoveUntil);
      syncMoveTag(p2MoveTagRef.current, p2LastMoveLabel, p2LastMoveColor, p2LastMoveStart, p2LastMoveUntil);

      if (critTagRef.current) {
        if (!critTagState.text || sim.elapsed >= critTagState.until) {
          critTagRef.current.style.opacity = "0";
        } else {
          const age = Math.max(0, sim.elapsed - critTagState.start);
          const dur = Math.max(0.1, critTagState.until - critTagState.start);
          const tNorm = Math.min(1, age / dur);
          projVec.set(critTagState.x, critTagState.y + tNorm * 0.42, critTagState.z);
          projVec.project(camera);
          if (projVec.z > 1) {
            critTagRef.current.style.opacity = "0";
          } else {
            const xPx = (projVec.x * 0.5 + 0.5) * vpW;
            const yPx = (-projVec.y * 0.5 + 0.5) * vpH;
            const fade = critTagState.until - sim.elapsed < 0.2 ? Math.max(0, (critTagState.until - sim.elapsed) / 0.2) : 1;
            const popScale = age < 0.12 ? 1.24 - (age / 0.12) * 0.24 : 1.0;
            critTagRef.current.style.opacity = fade.toFixed(2);
            critTagRef.current.style.borderColor = critTagState.color;
            critTagRef.current.style.color = critTagState.color;
            critTagRef.current.style.boxShadow = `0 0 14px ${critTagState.color}88`;
            critTagRef.current.style.transform = `translate3d(${xPx.toFixed(1)}px, ${yPx.toFixed(1)}px, 0) translate(-50%, -100%) skewX(-12deg) scale(${popScale.toFixed(2)})`;
            if (critTagRef.current.textContent !== critTagState.text) {
              critTagRef.current.textContent = critTagState.text;
            }
          }
        }
      }

      // Update HUD directly via DOM refs at 20Hz (ZERO React re-renders during live battle!)
      hudAccum += rawDt;
      if (hudAccum >= 0.05) {
        hudAccum = 0;
        const p1Rpm = sim.finished && sim.result ? sim.result.p1RpmRemaining : Math.round(sim.p1.rpm);
        const p2Rpm = sim.finished && sim.result ? sim.result.p2RpmRemaining : Math.round(sim.p2.rpm);
        const p1Burst = Math.round((sim.p1.burstHp / sim.p1.maxBurstHp) * 100);
        const p2Burst = Math.round((sim.p2.burstHp / sim.p2.maxBurstHp) * 100);
        const p1Eng = Math.round(sim.p1.spirit);
        const p2Eng = Math.round(sim.p2.spirit);

        if (p1RpmTextRef.current) p1RpmTextRef.current.textContent = `${p1Rpm} RPM`;
        if (p1RpmBarRef.current) p1RpmBarRef.current.style.width = `${Math.min(100, (p1Rpm / 4100) * 100).toFixed(1)}%`;
        if (p1BurstTextRef.current) p1BurstTextRef.current.textContent = `${p1Burst}%`;
        if (p1BurstBarRef.current) {
          p1BurstBarRef.current.style.width = `${p1Burst}%`;
          p1BurstBarRef.current.style.backgroundColor = p1Burst < 35 ? "#f43f5e" : "#34d399";
        }
        if (p1EnergyTextRef.current) {
          const spInt = Math.round(sim.p1.spMeter);
          p1EnergyTextRef.current.textContent =
            sim.p1.specialBuffTimer > 0
              ? `AWAKEN ${sim.p1.specialBuffTimer.toFixed(1)}s`
              : p1Eng >= 100
              ? `SP ${spInt} · ULT READY [E]`
              : `SP ${spInt} · ULT ${p1Eng}`;
        }
        if (p1EnergyBarRef.current) {
          p1EnergyBarRef.current.style.width =
            sim.p1.specialBuffTimer > 0
              ? `${Math.min(100, (sim.p1.specialBuffTimer / 5.5) * 100).toFixed(0)}%`
              : `${p1Eng}%`;
        }
        const strikeWindow =
          sim.clashDuel.active ||
          sim.p1.targetLockWindowTimer > 0 ||
          sim.p1.counterLockWindowTimer > 0 ||
          sim.p1.freeCounterTimer > 0 ||
          Boolean(clashCine && clashCine.active);
        const canDash =
          (sim.p1.state === "idle" || sim.p1.state === "recover") &&
          sim.p1.dashCooldownTimer <= 0 &&
          (sim.p1.spin > BALANCE_CONFIG.spin.minActionSpin || sim.p1.freeCounterTimer > 0);
        const dashPct = strikeWindow
          ? 100
          : sim.p1.dashCooldownTimer > 0
          ? Math.max(0, Math.min(100, (1 - sim.p1.dashCooldownTimer / BALANCE_CONFIG.moves.dashCooldownSec) * 100))
          : 100;
        const RING_CIRC = 150.8;

        const dm = sim.p1.dataMove;
        const dataSpSpec = getDataMove(sim.p1.build.layerId, "sp");
        const spSpecActive = dm.activeMove !== null || dm.phase !== "ready";
        const canState = sim.p1.state === "idle" || sim.p1.state === "recover";
        const spCost = dataSpSpec ? dataSpSpec.cost : 40;
        const spCdRemain = dataSpSpec ? dm.cooldowns.sp : Math.max(0, sim.p1.comboArtCooldown);
        const spCdMax = dataSpSpec ? dataSpSpec.cooldown : 3.0;
        const spReady = dataSpSpec
          ? (dm.phase === "ready" || dm.phase === "cooldown") &&
            dm.cooldowns.sp <= 0 &&
            sim.p1.spMeter >= spCost
          : (canState && sim.p1.comboArtCooldown <= 0) || strikeWindow;
        const spFillPct =
          spCdRemain > 0
            ? Math.max(0, Math.min(100, (1 - spCdRemain / Math.max(0.1, spCdMax)) * 100))
            : Math.min(100, (sim.p1.spMeter / spCost) * 100);
        const ultReady = sim.p1.state === "idle" && p1Eng >= 100 && !sim.ultCutscene;

        if (p1DashBtnRef.current) {
          p1DashBtnRef.current.disabled = !(canDash || strikeWindow);
          p1DashBtnRef.current.dataset.ready = strikeWindow ? "true" : canDash ? "true" : "false";
        }
        if (modernDashBtnRef.current) {
          modernDashBtnRef.current.dataset.ready = strikeWindow ? "strike" : canDash ? "true" : "false";
        }
        if (modernDashLabelRef.current) {
          modernDashLabelRef.current.textContent = strikeWindow ? "STRIKE" : "DASH";
        }
        if (modernSpBtnRef.current) {
          modernSpBtnRef.current.dataset.ready = strikeWindow ? "sweet" : spReady ? "true" : "false";
        }
        if (modernSpFillRef.current) {
          modernSpFillRef.current.style.width = `${spFillPct.toFixed(0)}%`;
        }
        if (modernUltBtnRef.current) {
          modernUltBtnRef.current.disabled = !ultReady;
          modernUltBtnRef.current.dataset.ready = ultReady ? "true" : "false";
        }
        if (modernUltFillRef.current) {
          modernUltFillRef.current.style.width = `${p1Eng}%`;
        }

        if (touchDashBtnRef.current) {
          if (controlSettingsRef.current.classicControls) {
            touchDashBtnRef.current.disabled = !canDash;
          } else {
            // Keep enabled in Modern mode so 0.15s early Dash presses buffer cleanly
            touchDashBtnRef.current.disabled = false;
          }
          touchDashBtnRef.current.dataset.ready = strikeWindow ? "strike" : canDash ? "true" : "false";
        }
        if (touchDashLabelRef.current) {
          touchDashLabelRef.current.textContent = strikeWindow ? "STRIKE" : "DASH";
        }
        if (touchDashFillRef.current) {
          touchDashFillRef.current.style.height = `${dashPct.toFixed(0)}%`;
        }
        if (touchDashRingRef.current) {
          touchDashRingRef.current.style.strokeDashoffset = `${(RING_CIRC * (1 - dashPct / 100)).toFixed(1)}`;
        }
        if (touchSpBtnRef.current) {
          if (controlSettingsRef.current.classicControls) {
            touchSpBtnRef.current.disabled = !spReady && !spSpecActive;
          } else {
            touchSpBtnRef.current.disabled = false;
          }
          touchSpBtnRef.current.dataset.ready =
            sim.p1.targetLockWindowTimer > 0 || sim.p1.counterLockWindowTimer > 0
              ? "sweet"
              : spReady
              ? "true"
              : "false";
        }
        if (touchSpFillRef.current) {
          touchSpFillRef.current.style.height = `${spFillPct.toFixed(0)}%`;
        }
        if (touchSpRingRef.current) {
          touchSpRingRef.current.style.strokeDashoffset = `${(RING_CIRC * (1 - spFillPct / 100)).toFixed(1)}`;
        }
        if (touchUltBtnRef.current) {
          touchUltBtnRef.current.disabled = !ultReady;
          touchUltBtnRef.current.dataset.ready = ultReady ? "true" : "false";
        }
        if (touchUltFillRef.current) {
          touchUltFillRef.current.style.height = `${p1Eng}%`;
        }
        if (touchUltRingRef.current) {
          touchUltRingRef.current.style.strokeDashoffset = `${(RING_CIRC * (1 - p1Eng / 100)).toFixed(1)}`;
        }
        if (p1LockBtnRef.current) {
          const isLockOpen = sim.p1.targetLockWindowTimer > 0;
          const isSweet = sim.p1.targetLockWindowTimer >= 0.28 && sim.p1.targetLockWindowTimer <= 0.68;
          const canLock = sim.p1.comboArtCooldown <= 0 || isLockOpen;
          p1LockBtnRef.current.disabled = !canLock;
          p1LockBtnRef.current.dataset.ready = isSweet ? "sweet" : isLockOpen ? "open" : canLock ? "true" : "false";
        }
        if (p1CounterBtnRef.current) {
          const counterReady = (sim.p1.counterLockWindowTimer > 0 || sim.p1.freeCounterTimer > 0) && sim.p1.comboArtCooldown <= 0;
          p1CounterBtnRef.current.disabled = !counterReady;
          p1CounterBtnRef.current.dataset.ready = counterReady ? "true" : "false";
        }
        if (p1SpecialBtnRef.current) {
          const ready = sim.p1.state === "idle" && p1Eng >= 100;
          p1SpecialBtnRef.current.disabled = !ready;
          p1SpecialBtnRef.current.dataset.ready = ready ? "true" : "false";
        }
        if (p1PipsRef.current) {
          const kids = p1PipsRef.current.children;
          for (let i = 0; i < kids.length; i++) {
            const pipEl = kids[i] as HTMLElement;
            const active = i < sim.p1.armourPips;
            pipEl.style.backgroundColor = active
              ? sim.p1.armourPips <= 1
                ? "#f43f5e"
                : "#34d399"
              : "rgba(51, 65, 85, 0.55)";
            pipEl.style.boxShadow = active ? "0 0 6px rgba(52,211,153,0.45)" : "none";
          }
        }
        if (p2PipsRef.current) {
          const kids = p2PipsRef.current.children;
          for (let i = 0; i < kids.length; i++) {
            const pipEl = kids[i] as HTMLElement;
            const active = i < sim.p2.armourPips;
            pipEl.style.backgroundColor = active
              ? sim.p2.armourPips <= 1
                ? "#f43f5e"
                : "#fb7185"
              : "rgba(51, 65, 85, 0.55)";
            pipEl.style.boxShadow = active ? "0 0 6px rgba(251,113,133,0.45)" : "none";
          }
        }
        if (clashLockBoxRef.current) {
          clashLockBoxRef.current.style.opacity = sim.clashDuel.active ? "1" : "0";
          if (sim.clashDuel.active) {
            if (clashLockMarkerRef.current) {
              clashLockMarkerRef.current.style.left = `${(sim.clashDuel.markerPos * 100).toFixed(1)}%`;
            }
            if (clashLockZoneRef.current) {
              clashLockZoneRef.current.style.left = `${(sim.clashDuel.sweetSpotStart * 100).toFixed(1)}%`;
              clashLockZoneRef.current.style.width = `${((sim.clashDuel.sweetSpotEnd - sim.clashDuel.sweetSpotStart) * 100).toFixed(1)}%`;
            }
            if (clashLockMetaRef.current) {
              const r = sim.clashDuel.lastRating;
              const tag =
                r === "none"
                  ? "HIT GREEN ZONE"
                  : r === "miss"
                  ? `MISS (${sim.clashDuel.lastTiming.toUpperCase()})`
                  : sim.clashDuel.lastTiming
                  ? `${r.toUpperCase()} (${sim.clashDuel.lastTiming.toUpperCase()})`
                  : r.toUpperCase();
              clashLockMetaRef.current.textContent = `YOU ${sim.clashDuel.p1Presses}/${sim.clashDuel.targetPresses} · AI ${sim.clashDuel.aiPresses}/${sim.clashDuel.targetPresses} · ${tag}`;
              clashLockMetaRef.current.style.color =
                r === "perfect" ? "#fde047" : r === "great" ? "#34d399" : r === "miss" ? "#fb7185" : "#cbd5e1";
            }
          }
        }
        if (p1BuffBadgeRef.current) {
          if (sim.p1.state === "stunned") {
            p1BuffBadgeRef.current.style.display = "inline-flex";
            p1BuffBadgeRef.current.style.borderColor = "#f43f5e";
            p1BuffBadgeRef.current.style.color = "#fecdd3";
            p1BuffBadgeRef.current.textContent = `⚠ STUNNED (${sim.p1.stateTimer.toFixed(2)}s)`;
          } else if (sim.clashDuel.active) {
            p1BuffBadgeRef.current.style.display = "inline-flex";
            p1BuffBadgeRef.current.style.borderColor = "#facc15";
            p1BuffBadgeRef.current.style.color = "#fef08a";
            p1BuffBadgeRef.current.textContent = `⚔ CLASH LOCK! [SPACE] / STRIKE AT CENTER (${sim.clashDuel.timer.toFixed(1)}s)`;
          } else if (sim.p1.invincibleTimer > 0) {
            p1BuffBadgeRef.current.style.display = "inline-flex";
            p1BuffBadgeRef.current.style.borderColor = "#22d3ee";
            p1BuffBadgeRef.current.style.color = "#cffafe";
            p1BuffBadgeRef.current.textContent = `💨 DODGE I-FRAMES (${sim.p1.invincibleTimer.toFixed(2)}s)`;
          } else if (sim.p1.freeCounterTimer > 0) {
            p1BuffBadgeRef.current.style.display = "inline-flex";
            p1BuffBadgeRef.current.style.borderColor = "#facc15";
            p1BuffBadgeRef.current.style.color = "#fef08a";
            p1BuffBadgeRef.current.textContent = `⚡ FREE COUNTER [Q / Z] (${sim.p1.freeCounterTimer.toFixed(2)}s)`;
          } else if (sim.p1.targetLockWindowTimer > 0) {
            const isSweet = sim.p1.targetLockWindowTimer >= 0.28 && sim.p1.targetLockWindowTimer <= 0.68;
            p1BuffBadgeRef.current.style.display = "inline-flex";
            p1BuffBadgeRef.current.style.borderColor = isSweet ? "#facc15" : "#38bdf8";
            p1BuffBadgeRef.current.style.color = isSweet ? "#fef08a" : "#e0f2fe";
            p1BuffBadgeRef.current.textContent = isSweet
              ? `🎯 SWEET-SPOT [Z/3] (${sim.p1.targetLockWindowTimer.toFixed(2)}s)`
              : `🎯 TARGET LOCKING... (${sim.p1.targetLockWindowTimer.toFixed(2)}s)`;
          } else if (sim.p1.counterLockWindowTimer > 0) {
            p1BuffBadgeRef.current.style.display = "inline-flex";
            p1BuffBadgeRef.current.style.borderColor = "#38bdf8";
            p1BuffBadgeRef.current.style.color = "#e0f2fe";
            p1BuffBadgeRef.current.textContent = `⚡ COUNTER READY [Q] (${sim.p1.counterLockWindowTimer.toFixed(2)}s)`;
          } else if (sim.p1.patternType && sim.p1.patternTimer > 0) {
            p1BuffBadgeRef.current.style.display = "inline-flex";
            p1BuffBadgeRef.current.style.borderColor = "#a855f7";
            p1BuffBadgeRef.current.style.color = "#f3e8ff";
            p1BuffBadgeRef.current.textContent = `🌀 ${sim.p1.patternType.toUpperCase()} (${sim.p1.patternTimer.toFixed(1)}s)`;
          } else if (sim.p1.surgeBuffTimer > 0) {
            p1BuffBadgeRef.current.style.display = "inline-flex";
            p1BuffBadgeRef.current.style.borderColor = "#f59e0b";
            p1BuffBadgeRef.current.style.color = "#fef3c7";
            p1BuffBadgeRef.current.textContent = `⚡ SURGE BOOST (${sim.p1.surgeBuffTimer.toFixed(1)}s)`;
          } else if (sim.p1.shieldBuffTimer > 0) {
            p1BuffBadgeRef.current.style.display = "inline-flex";
            p1BuffBadgeRef.current.style.borderColor = "#34d399";
            p1BuffBadgeRef.current.style.color = "#d1fae5";
            p1BuffBadgeRef.current.textContent = `🛡 GUARD SHELL (${sim.p1.shieldBuffTimer.toFixed(1)}s)`;
          } else if (sim.p1.state !== "idle" && sim.p1.activeAction) {
            const act = sim.p1.activeAction.toUpperCase();
            const phase = sim.p1.state.toUpperCase();
            const isGuard = sim.p1.activeAction === "guard";
            const bufTag = sim.p1.bufferedAction ? ` · BUF:${sim.p1.bufferedAction.toUpperCase()}` : "";
            p1BuffBadgeRef.current.style.display = "inline-flex";
            p1BuffBadgeRef.current.style.borderColor = isGuard ? "#34d399" : "#38bdf8";
            p1BuffBadgeRef.current.style.color = isGuard ? "#d1fae5" : "#e0f2fe";
            p1BuffBadgeRef.current.textContent = `${act} · ${phase} (${sim.p1.stateTimer.toFixed(2)}s)${bufTag}`;
          } else {
            p1BuffBadgeRef.current.style.display = "none";
          }
        }

        if (p2RpmTextRef.current) p2RpmTextRef.current.textContent = `${p2Rpm} RPM`;
        if (p2RpmBarRef.current) p2RpmBarRef.current.style.width = `${Math.min(100, (p2Rpm / 4100) * 100).toFixed(1)}%`;
        if (p2BurstTextRef.current) p2BurstTextRef.current.textContent = `${p2Burst}%`;
        if (p2BurstBarRef.current) {
          p2BurstBarRef.current.style.width = `${p2Burst}%`;
          p2BurstBarRef.current.style.backgroundColor = p2Burst < 35 ? "#f43f5e" : "#34d399";
        }
        if (p2EnergyTextRef.current) {
          const p2Sp = Math.round(sim.p2.spMeter);
          p2EnergyTextRef.current.textContent =
            sim.p2.specialBuffTimer > 0
              ? `AWAKEN ${sim.p2.specialBuffTimer.toFixed(1)}s`
              : p2Eng >= 100
              ? `SP ${p2Sp} · ULT READY`
              : `SP ${p2Sp} · ULT ${p2Eng}`;
        }
        if (p2EnergyBarRef.current) {
          p2EnergyBarRef.current.style.width =
            sim.p2.specialBuffTimer > 0
              ? `${Math.min(100, (sim.p2.specialBuffTimer / 5.5) * 100).toFixed(0)}%`
              : `${p2Eng}%`;
        }
        if (p2SpecialBtnRef.current) {
          const ready2 = sim.p2.state === "idle" && p2Eng >= 100;
          p2SpecialBtnRef.current.disabled = !ready2;
          p2SpecialBtnRef.current.dataset.ready = ready2 ? "true" : "false";
        }

        if (clockTimeRef.current) clockTimeRef.current.textContent = `${sim.elapsed.toFixed(1)}s`;
        if (clockMetaRef.current) {
          clockMetaRef.current.textContent = `BATTLE TIME · ${sim.clashCount} ${
            sim.clashCount === 1 ? "CLASH" : "CLASHES"
          }`;
        }
        if (perfBadgeRef.current) {
          perfBadgeRef.current.textContent = `${currentFps} FPS · PEAK ${Math.round(maxFrameMs)}ms · ${stutterCount} STUTTER`;
          perfBadgeRef.current.style.color = stutterCount > 0 ? "#fbbf24" : "#34d399";
        }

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

      if (qualityPresetRef.current === "low") {
        renderer.render(scene, camera);
      } else {
        composer.render();
      }
    };

    animId = requestAnimationFrame(animate);

    return () => {
      disposed = true;
      cancelAnimationFrame(animId);
      if (flashResetTimer) window.clearTimeout(flashResetTimer);
      if (speedLinesResetTimer) window.clearTimeout(speedLinesResetTimer);
      if (slowMoBadgeResetTimer) window.clearTimeout(slowMoBadgeResetTimer);
      if (bannerResetTimer) window.clearTimeout(bannerResetTimer);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onWindowBlur);
      window.removeEventListener("pagehide", onWindowBlur);
      window.removeEventListener("pointercancel", onWindowBlur);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pointerdown", onGlobalPointerOrTouch, { capture: true });
      window.removeEventListener("touchstart", onGlobalPointerOrTouch, { capture: true });
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      renderer.domElement.removeEventListener("wheel", onWheel);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
      window.removeEventListener("resize", onResize);
      resizeObs?.disconnect();
      p1Rig.dispose();
      p2Rig.dispose();
      summonCircle.dispose();
      p1AwakenBeast.dispose();
      p2AwakenBeast.dispose();
      vfx.reset();
      sharedVfx.dispose();
      builtStadium.dispose();
      p1TrailMesh.geometry.dispose();
      (p1TrailMesh.material as THREE.Material).dispose();
      p2TrailMesh.geometry.dispose();
      (p2TrailMesh.material as THREE.Material).dispose();
      p1TipTrailMesh.geometry.dispose();
      (p1TipTrailMesh.material as THREE.Material).dispose();
      p2TipTrailMesh.geometry.dispose();
      (p2TipTrailMesh.material as THREE.Material).dispose();
      allPools.forEach((s) => (s.mesh.material as THREE.Material).dispose());
      moteGeo.dispose();
      moteMat.dispose();
      sparkGeo.dispose();
      dustGeo.dispose();
      inkGeo.dispose();
      debrisGeo.dispose();
      scorchGeo.dispose();
      crackGeo.dispose();
      apexPillarGeo.dispose();
      apexSlashGeo.dispose();
      diveConeGeo.dispose();
      diveCones.forEach((c) => c.mat.dispose());
      ringGeo.dispose();
      slashGeo.dispose();
      domeGeo.dispose();
      boltGeo.dispose();
      turnLineGeo.dispose();
      contactFlashTex.dispose();
      contactFlashOuterMat.dispose();
      contactFlashCoreMat.dispose();
      ghostTopGeo.dispose();
      lockReticlePlane.geometry.dispose();
      lockReticleMat.dispose();
      lockBeam.geometry.dispose();
      lockBeamMat.dispose();
      counterRingGeo.dispose();
      counterRingMat.dispose();
      shieldSphereGeo.dispose();
      (p1ShieldSphere.material as THREE.Material).dispose();
      (p2ShieldSphere.material as THREE.Material).dispose();
      awakenOrbGeo.dispose();
      awakenOrbMat.dispose();
      awakenPillarGeo.dispose();
      awakenPillarMat.dispose();
      awakenStrikeOrbMat.dispose();
      physDebrisGeo.dispose();
      physDebrisMeshes.forEach((m) => (m.material as THREE.Material).dispose());
      afterimagePass.dispose();
      ue5GradePass.dispose();
      soundEngine.setPaused(false);
      renderer.dispose();
    };
  }, [stadiumKey, p1BuildKey, p2BuildKey]);

  const p1Layer = getLayerById(p1Build.layerId);
  const p2Layer = getLayerById(p2Build.layerId);
  const p1Moves = getBladeMoveSet(p1Build.layerId);
  const p1Cfg = getBladeCombatConfig(p1Build.layerId);

  return (
    <div
      className={
        fullScreen || expandedView
          ? "sb-safe-arena fixed inset-0 z-50 w-screen h-screen overflow-hidden bg-[color:var(--sb-navy-deep)] select-none"
          : "sb-safe-arena relative w-full h-[min(600px,calc(100dvh-16px))] lg:h-[min(74vh,760px)] rounded-2xl overflow-hidden border border-cyan-500/25 bg-[color:var(--sb-navy-deep)] shadow-[0_0_40px_rgba(0,0,0,0.7)] select-none"
      }
    >
      {/* Mobile Portrait Landscape Suggestion Banner */}
      <div className="sb-portrait-rotate-banner pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 z-50 px-3 py-1 rounded-full bg-slate-950/90 border border-amber-400/50 text-[10px] font-mono-tech font-bold uppercase tracking-wider text-amber-200 whitespace-nowrap">
        Rotate phone to landscape for best battle view
      </div>

      {/* Floating Left Touch Joystick Visual (active on touch screens while steering) */}
      <div
        ref={joyVisualRef}
        style={{ opacity: 0, width: "100px", height: "100px" }}
        className="pointer-events-none absolute left-0 top-0 z-30 rounded-full border-2 border-cyan-400/65 bg-cyan-950/35 backdrop-blur-sm flex items-center justify-center transition-opacity duration-75"
      >
        <div
          ref={joyKnobRef}
          className="w-11 h-11 rounded-full bg-gradient-to-br from-cyan-300 to-sky-500 border-2 border-white/80 shadow-[0_0_16px_rgba(34,211,238,0.85)]"
        />
      </div>

      {/* Three.js Canvas Mount */}
      <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing touch-none" />

      {/* Screen-Projected Floating Overhead Ownership Pointers + Move-Name Tags */}
      <div
        ref={p1TagRef}
        className="pointer-events-none absolute left-0 top-0 will-change-transform flex flex-col items-center"
        style={{ transform: "translate3d(320px, 260px, 0) translate(-50%, -100%)" }}
      >
        <div className="px-2 py-0.5 -skew-x-6 bg-cyan-400 text-slate-950 font-display font-black text-[10px] tracking-wider uppercase shadow-[0_0_10px_rgba(34,211,238,0.65)] border border-white/60 whitespace-nowrap">
          <span className="inline-block skew-x-6">YOU · {p1Name}</span>
        </div>
        <span
          ref={p1MoveTagRef}
          style={{ display: "none" }}
          className="mt-0.5 px-2 py-0.5 rounded bg-slate-950/92 border font-mono-tech font-extrabold text-[10px] uppercase tracking-wider whitespace-nowrap transition-none"
        />
        <div className="w-0 h-0 border-l-[5px] border-r-[5px] border-t-[6px] border-l-transparent border-r-transparent border-t-cyan-400" />
      </div>

      <div
        ref={p2TagRef}
        className="pointer-events-none absolute left-0 top-0 z-20 will-change-transform flex flex-col items-center"
        style={{ transform: "translate3d(620px, 260px, 0) translate(-50%, -100%)" }}
      >
        <div className="px-2 py-0.5 -skew-x-6 bg-rose-600 text-white font-display font-black text-[10px] tracking-wider uppercase shadow-[0_0_12px_rgba(244,63,94,0.8)] border border-white/50 whitespace-nowrap">
          <span ref={p2TagLabelRef} className="inline-block skew-x-6">{p2Mode === "local_p2" ? "P2" : "ENEMY"} · {p2Name}</span>
        </div>
        <span
          ref={p2MoveTagRef}
          style={{ display: "none" }}
          className="mt-0.5 px-2 py-0.5 rounded bg-slate-950/92 border font-mono-tech font-extrabold text-[10px] uppercase tracking-wider whitespace-nowrap transition-none"
        />
        <div ref={p2TagArrowRef} className="w-0 h-0 border-l-[5px] border-r-[5px] border-t-[6px] border-l-transparent border-r-transparent border-t-rose-500" />
      </div>

      {/* Strong-Hit CRITICAL Floating Callout */}
      <div
        ref={critTagRef}
        style={{ opacity: 0 }}
        className="pointer-events-none absolute left-0 top-0 z-20 will-change-transform -skew-x-12 px-2.5 py-0.5 bg-slate-950/95 border-2 font-display font-black italic text-xs uppercase tracking-widest whitespace-nowrap"
      />

      {/* Red Diagonal Finish Banner (Burst Finish / Ring Out / Spin Finish + Score) */}
      {finishBanner && (
        <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center overflow-hidden">
          <style>{`
            @keyframes sbSpinSlideIn {
              0% { transform: translateX(-110%) skewX(-12deg); opacity: 0; }
              65% { transform: translateX(3%) skewX(-12deg); opacity: 1; }
              100% { transform: translateX(0%) skewX(-12deg); opacity: 1; }
            }
          `}</style>
          <div
            style={{ animation: "sbSpinSlideIn 440ms cubic-bezier(0.16, 1, 0.3, 1) forwards" }}
            className={`w-[92%] max-w-2xl px-10 py-5 border-y-2 backdrop-blur-md text-center ${
              finishBanner.variant === "spin"
                ? "bg-slate-950/92 border-emerald-400 shadow-[0_0_55px_rgba(52,211,153,0.45)]"
                : "bg-gradient-to-r from-red-950/96 via-red-700/92 to-red-950/96 border-red-400 shadow-[0_0_55px_rgba(239,68,68,0.62)]"
            }`}
          >
            <div className="text-[11px] font-mono-tech font-bold uppercase tracking-[0.35em] text-amber-300">
              {finishBanner.subtitle}
            </div>
            <div className="sb-heading text-4xl md:text-5xl font-black italic uppercase tracking-wider text-white drop-shadow-[0_3px_18px_rgba(239,68,68,0.88)]">
              {finishBanner.finishTitle}
            </div>
            <div className="mt-1 text-xs font-display font-bold uppercase tracking-widest text-amber-100">
              {finishBanner.winnerName} WINS · {finishBanner.scoreLine}
            </div>
          </div>
        </div>
      )}

      {/* Screen-Space Impact / Awakening Vignette Flash (Ref-driven, zero React re-render) */}
      <div
        ref={flashOverlayRef}
        className="pointer-events-none absolute inset-0 transition-opacity duration-200"
        style={{ opacity: 0 }}
      />

      {/* Compact Slanted Side Speed Banner (0.2s in / 0.8s hold / 0.2s out, Player Left / Enemy Right, never covers tops) */}
      {cutscene && (
        <div
          key={cutscene.uid}
          className={`pointer-events-none absolute top-[104px] z-30 flex ${
            cutscene.owner === "p1" ? "left-4 justify-start" : "right-4 justify-end"
          }`}
        >
          <div
            className={`${
              cutscene.owner === "p1" ? "animate-cutscene-bar" : "animate-cutscene-bar-right"
            } relative flex items-center gap-2.5 max-w-[330px] h-[54px] px-3 rounded-lg overflow-hidden border bg-slate-950/94 backdrop-blur-md`}
            style={{
              borderColor: cutscene.accentColor,
              boxShadow: `0 0 22px ${cutscene.accentColor}44, inset 0 0 16px ${cutscene.accentColor}22`,
              animationDuration: `${cutscene.durationMs}ms`,
            }}
          >
            <div
              className="w-1 h-8 rounded-full shrink-0"
              style={{ backgroundColor: cutscene.accentColor }}
            />
            {cutscene.image ? (
              <div className="w-[78px] h-[44px] rounded border border-white/25 bg-slate-900/90 overflow-hidden shrink-0">
                <img
                  src={resolveAssetUrl(cutscene.image)}
                  alt={cutscene.bladeName}
                  onError={(e) => {
                    const fallback = resolveAssetUrl(cutscene.fallbackImage);
                    if (fallback && e.currentTarget.src !== fallback) {
                      e.currentTarget.src = fallback;
                    }
                  }}
                  className="animate-cutscene-art w-full h-full object-cover"
                />
              </div>
            ) : null}
            <div className="min-w-0 flex flex-col">
              <div className="flex items-center gap-1.5">
                <span
                  className="px-1.5 py-0.2 rounded text-[8px] font-display font-black uppercase tracking-wider text-slate-950 shrink-0"
                  style={{ backgroundColor: cutscene.accentColor }}
                >
                  {cutscene.tacticalTag}
                </span>
                <span className="text-[9px] font-bold text-white uppercase truncate">
                  {cutscene.bladeName}
                </span>
                <span className="text-[8px] font-semibold text-slate-400 truncate">
                  · {cutscene.ownerName}
                </span>
              </div>
              <span className="font-display text-xs font-black italic uppercase tracking-wide text-white truncate">
                {cutscene.specialName}
              </span>
            </div>
            {canSkipAwakening && (
              <button
                onClick={() => skipAwakeningRef.current?.()}
                className="pointer-events-auto ml-1 px-2 py-0.5 rounded bg-slate-900 hover:bg-amber-400 hover:text-slate-950 border border-amber-300/60 text-amber-300 font-display font-bold text-[9px] uppercase cursor-pointer shrink-0"
              >
                SKIP
              </button>
            )}
          </div>
        </div>
      )}

      {/* Top-Right Enemy Move Windup Warning Pill */}
      {enemyMoveWarn && (
        <div
          className="pointer-events-none absolute top-[164px] right-3 z-30 px-3 py-1 rounded-md bg-rose-950/92 border border-rose-400/80 shadow-[0_0_20px_rgba(244,63,94,0.45)] flex items-center gap-1.5"
          style={{ borderColor: enemyMoveWarn.colorHex }}
        >
          <span className="w-2 h-2 rounded-full bg-rose-400 animate-ping" />
          <span className="text-[10px] font-display font-black uppercase tracking-widest text-rose-100">
            ⚠ RIVAL: {enemyMoveWarn.label}
          </span>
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
                style={{ backgroundColor: p1Build.customColours?.primary ?? p1Layer.primaryColor }}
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
              <div ref={p1PipsRef} className="grid grid-cols-4 gap-0.5 mt-1" aria-label="P1 Armour Pips">
                {[0, 1, 2, 3].map((idx) => (
                  <span key={idx} className="h-1 rounded-xs bg-emerald-400 transition-colors" />
                ))}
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
          <div
            ref={p1BuffBadgeRef}
            style={{ display: "none" }}
            className="mt-1.5 px-2 py-0.5 rounded bg-amber-400/20 border border-amber-400/60 text-amber-200 font-display font-black text-[9px] tracking-wider uppercase"
          />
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
            <div ref={perfBadgeRef} className="text-[8px] font-mono-tech font-bold tracking-wider text-emerald-400">
              60 FPS · PEAK 16ms · 0 STUTTER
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
            <button
              type="button"
              onClick={(e) => {
                (e.currentTarget as HTMLButtonElement).blur();
                setCameraLockOn((prev) => !prev);
              }}
              title="Toggle Rival Camera Lock-On [L]"
              className={`ml-0.5 px-1.5 py-0.5 rounded text-[9px] font-display font-bold uppercase transition cursor-pointer ${
                cameraLockOn
                  ? "bg-sky-500/25 text-sky-200 border border-sky-400/60"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              {cameraLockOn ? "Lock [L]" : "Free [L]"}
            </button>
            <button
              type="button"
              onClick={(e) => {
                (e.currentTarget as HTMLButtonElement).blur();
                setCameraShoulder((prev) => (prev === 0 ? 1 : prev === 1 ? -1 : 0));
              }}
              title="Swap Camera Shoulder Side Center/Right/Left [O]"
              className={`ml-0.5 px-1.5 py-0.5 rounded text-[9px] font-display font-bold uppercase transition cursor-pointer ${
                cameraShoulder !== 0
                  ? "bg-fuchsia-500/25 text-fuchsia-200 border border-fuchsia-400/60"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              {cameraShoulder === 1 ? "Side:R [O]" : cameraShoulder === -1 ? "Side:L [O]" : "Side:C [O]"}
            </button>
            <div className="flex items-center gap-0.5 ml-0.5 pl-1 border-l border-slate-800">
              {(["low", "medium", "high"] as QualityPreset[]).map((q) => (
                <button
                  key={q}
                  onClick={() => setQualityPreset(q)}
                  title={`Graphics Preset: ${q.toUpperCase()} (60 FPS on MED)`}
                  className={`px-1.5 py-0.5 rounded text-[9px] font-display font-bold uppercase transition cursor-pointer ${
                    qualityPreset === q
                      ? q === "low"
                        ? "bg-amber-400 text-slate-950"
                        : q === "high"
                        ? "bg-fuchsia-400 text-slate-950"
                        : "bg-emerald-400 text-slate-950"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  {q === "medium" ? "Med" : q}
                </button>
              ))}
            </div>
            <button
              onClick={() => setReducedFlash((r) => !r)}
              title="Reduce flashing, screen shake and strobe intensity"
              className={`ml-0.5 px-2 py-0.5 rounded text-[9px] font-display font-bold uppercase transition cursor-pointer ${
                reducedFlash
                  ? "bg-emerald-400 text-slate-950"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              {reducedFlash ? "No Flash" : "Flash FX"}
            </button>
            <button
              type="button"
              onClick={(e) => {
                (e.currentTarget as HTMLButtonElement).blur();
                setShowControlsModal(true);
              }}
              title="Control Settings: Button Size, Left-Handed, Key Rebinding & Classic Toggle"
              className="ml-0.5 px-2 py-0.5 rounded text-[9px] font-display font-bold uppercase text-cyan-300 hover:bg-cyan-400/20 flex items-center gap-1 transition cursor-pointer"
            >
              <Settings className="w-3 h-3" /> Controls
            </button>
            {!fullScreen && (
              <button
                type="button"
                onClick={(e) => {
                  (e.currentTarget as HTMLButtonElement).blur();
                  setExpandedView((prev) => !prev);
                }}
                title={expandedView ? "Exit Fullscreen Arena" : "Expand Arena to Fullscreen"}
                className="ml-0.5 px-2 py-0.5 rounded text-[9px] font-display font-bold uppercase text-cyan-200 hover:bg-cyan-400/25 flex items-center gap-1 transition cursor-pointer"
              >
                {expandedView ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
                {expandedView ? "Exit" : "Full"}
              </button>
            )}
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
                style={{ backgroundColor: p2Build.customColours?.primary ?? p2Layer.primaryColor }}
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
              <div ref={p2PipsRef} className="grid grid-cols-4 gap-0.5 mt-1" aria-label="P2 Armour Pips">
                {[0, 1, 2, 3].map((idx) => (
                  <span key={idx} className="h-1 rounded-xs bg-rose-400 transition-colors" />
                ))}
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

      {/* Timing-based Clash Lock Bar (visible only during sim.clashDuel.active) */}
      <div
        ref={clashLockBoxRef}
        className="pointer-events-none absolute top-[108px] left-1/2 -translate-x-1/2 z-40 transition-opacity duration-100"
        style={{ opacity: 0 }}
      >
        <div className="w-60 px-3 py-1.5 rounded-lg bg-slate-950/95 border border-amber-400/75 shadow-[0_0_24px_rgba(250,204,21,0.45)]">
          <div className="text-[9px] font-display font-black tracking-widest text-amber-300 uppercase text-center mb-1">
            CLASH DUEL · PRESS [SPACE] / STRIKE
          </div>
          <div className="relative h-2.5 rounded-full bg-slate-800 border border-slate-600 overflow-hidden">
            <div
              ref={clashLockZoneRef}
              className="absolute inset-y-0 bg-emerald-400/65 border-x border-emerald-200/80"
              style={{ left: "34%", width: "32%" }}
            />
            <div
              ref={clashLockMarkerRef}
              className="absolute top-0 bottom-0 w-1.5 -translate-x-1/2 rounded-full bg-amber-300 shadow-[0_0_8px_#fde047]"
              style={{ left: "50%" }}
            />
          </div>
          <div
            ref={clashLockMetaRef}
            className="text-[8px] font-mono-tech font-bold tracking-wider uppercase text-center mt-1 text-slate-300"
          >
            YOU 0/3 · AI 0/3 · HIT GREEN ZONE
          </div>
        </div>
      </div>

      {/* Special / Burst Dramatic Banner (Ref-driven, zero React re-renders) */}
      <div
        ref={bannerBoxRef}
        className="pointer-events-none absolute top-28 left-1/2 -translate-x-1/2 transition-opacity duration-150"
        style={{ opacity: 0 }}
      >
        <div className="px-8 py-2 rounded-xl bg-gradient-to-r from-cyan-600/90 via-blue-600/90 to-amber-500/90 border border-white/50 shadow-[0_0_35px_rgba(56,189,248,0.75)]">
          <span
            ref={bannerTextRef}
            className="font-display text-2xl font-black tracking-widest italic text-white uppercase"
          />
        </div>
      </div>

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

          {/* Center Slanted Anime Launch Timing Gauge + Trigger Button */}
          <div className="flex flex-col items-center gap-1.5">
            <div className="w-[240px] px-2.5 py-1.5 rounded-lg bg-slate-950/92 border border-cyan-500/45 shadow-lg">
              <div className="flex items-center justify-between text-[9px] font-mono-tech uppercase tracking-wider mb-1">
                <span className="text-slate-400">LAUNCH TIMING</span>
                <span ref={launchTimingZoneRef} className="font-bold text-amber-300">
                  PERFECT · 100
                </span>
              </div>
              <div className="relative h-2.5 rounded-full bg-slate-800/95 overflow-hidden border border-slate-700">
                <div
                  className="absolute inset-y-0 bg-sky-400/45 border-x border-sky-300/70"
                  style={{ left: "9%", width: "18%" }}
                  title="Good Target (90)"
                />
                <div
                  className="absolute inset-y-0 bg-amber-400/70 border-x border-amber-200"
                  style={{ left: "42%", width: "16%" }}
                  title="Perfect Target (100)"
                />
                <div
                  className="absolute inset-y-0 bg-sky-400/45 border-x border-sky-300/70"
                  style={{ left: "73%", width: "18%" }}
                  title="Good Target (90)"
                />
                <div
                  ref={launchTimingMarkerRef}
                  className="absolute top-0 bottom-0 w-1.5 -translate-x-1/2 rounded-full bg-white shadow-[0_0_8px_#fff]"
                  style={{ left: "50%" }}
                />
              </div>
            </div>
            {!(inputMode === "touch" && !controlSettings.classicControls) && (
              <button
                onClick={() => startLaunchSequence()}
                className="animate-pulse-glow -skew-x-10 px-8 py-3 rounded-lg bg-gradient-to-r from-cyan-400 via-sky-300 to-blue-500 hover:from-cyan-300 hover:to-blue-400 text-slate-950 font-display font-black text-lg tracking-widest uppercase transition transform hover:scale-[1.03] active:scale-[0.98] shadow-2xl border border-white/60 cursor-pointer"
              >
                <span className="inline-block skew-x-10">3 · 2 · 1 · LET IT RIP!</span>
              </button>
            )}
            <span className="text-[10px] font-mono-tech text-slate-300 bg-slate-950/90 px-3 py-0.5 rounded-full border border-slate-800 text-center">
              {controlSettings.classicControls
                ? `${p2Mode === "local_p2" ? "ARROWS Move" : "ARROWS / WASD Move"} · X+Move 360° Dodge (10 SP) · Z Dash (25 SP) · C Guard (+Back Feint) · SPACE Jump (+Z Meteor) · 1/2/3/Q Arts · E+Move Pattern${p2Mode === "local_p2" ? " | P2: WASD Move · Y+WASD Dodge · G Dash · F Guard/Feint · T Jump · U Counter/Lock · R Ult" : ""}`
                : inputMode === "touch"
                ? `Steer: ${controlSettings.leftHanded ? "Right" : "Left"} Half · Tap LAUNCH (becomes DASH / STRIKE) · SPIN flips CW/CCW`
                : `${p2Mode === "local_p2" ? "ARROWS" : "ARROWS / WASD"} Steer · ${formatKeyCodeLabel(controlSettings.bindings.dash)} Launch/Dash/Strike · ${formatKeyCodeLabel(controlSettings.bindings.special)} SP · ${formatKeyCodeLabel(controlSettings.bindings.ult)} ULT · X Dodge · C Guard (+↓ Feint) · J Jump · ${formatKeyCodeLabel(controlSettings.bindings.flipSpin)} Flip Spin · ${formatKeyCodeLabel(controlSettings.bindings.pause)} Pause`}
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

      {/* MODERN TOUCH PRE-LAUNCH ANCHOR: LAUNCH (in exact DASH spot) + SPIN FLIP (shown only during launch) */}
      {phase === "prelaunch" && inputMode === "touch" && !controlSettings.classicControls && (() => {
        const sc = controlSettings.buttonSize;
        const dashPx = Math.round(72 * sc);
        const arcPx = Math.max(56, Math.round(58 * sc));
        const gapPx = Math.round(14 * sc);
        const mir = controlSettings.leftHanded;
        const padStyle: React.CSSProperties = mir
          ? { left: "max(16px, env(safe-area-inset-left))", bottom: "max(16px, env(safe-area-inset-bottom))" }
          : { right: "max(16px, env(safe-area-inset-right))", bottom: "max(16px, env(safe-area-inset-bottom))" };
        return (
          <div className="pointer-events-none absolute z-30" style={{ ...padStyle, width: dashPx + arcPx + gapPx, height: dashPx + arcPx + gapPx }}>
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                inputLayerRef.current?.setMode("touch");
                triggerFlipSpin();
              }}
              style={{
                ...(mir ? { left: dashPx + gapPx } : { right: dashPx + gapPx }),
                bottom: Math.round(8 * sc),
                width: arcPx,
                height: arcPx,
              }}
              className="pointer-events-auto absolute rounded-full bg-slate-900/94 active:bg-violet-500/40 border-2 border-violet-400/75 text-violet-100 font-display font-black text-[11px] uppercase shadow-xl flex flex-col items-center justify-center touch-none"
            >
              <span>SPIN</span>
              <span className="text-[9px] text-violet-300 font-mono-tech">{p1SpinDir.toUpperCase()}</span>
            </button>
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                inputLayerRef.current?.setMode("touch");
                startLaunchSequence();
              }}
              style={{
                ...(mir ? { left: 0 } : { right: 0 }),
                bottom: 0,
                width: dashPx,
                height: dashPx,
              }}
              className="pointer-events-auto absolute animate-pulse-glow rounded-full bg-gradient-to-br from-cyan-400 to-blue-500 active:scale-95 border-2 border-white/80 text-slate-950 font-display font-black text-xs tracking-wider uppercase shadow-2xl flex items-center justify-center touch-none"
            >
              LAUNCH
            </button>
          </div>
        );
      })()}

      {/* LIVE BATTLE ACTION BUTTONS (Switches live between Desktop Key Hints, Modern Touch Arc, and Classic) */}
      {phase === "battling" && (
        <div className="pointer-events-none">
          {inputMode === "touch" && !controlSettings.classicControls ? (() => {
            const sc = controlSettings.buttonSize;
            const dashPx = Math.round(72 * sc);
            const arcPx = Math.max(56, Math.round(58 * sc));
            const gapPx = Math.round(14 * sc);
            const mir = controlSettings.leftHanded;
            const joySideStyle: React.CSSProperties = mir
              ? { right: "max(16px, env(safe-area-inset-right))", bottom: "max(16px, env(safe-area-inset-bottom))" }
              : { left: "max(16px, env(safe-area-inset-left))", bottom: "max(16px, env(safe-area-inset-bottom))" };
            const arcSideStyle: React.CSSProperties = mir
              ? { left: "max(16px, env(safe-area-inset-left))", bottom: "max(16px, env(safe-area-inset-bottom))" }
              : { right: "max(16px, env(safe-area-inset-right))", bottom: "max(16px, env(safe-area-inset-bottom))" };
            return (
              <>
                <div
                  style={joySideStyle}
                  className="pointer-events-none absolute z-20 px-3 py-1.5 rounded-full bg-slate-950/70 border border-cyan-400/30 text-[10px] font-mono-tech font-bold uppercase tracking-wider text-cyan-300/80"
                >
                  {mir ? "Touch Right · Steer" : "Touch Left · Steer"}
                </div>

                {/* Ergonomic Thumb Arc: Bottom-Corner DASH (~72px) + SP Left + ULT Above + Integrated GUARD / JUMP / DODGE */}
                <div
                  onPointerDown={(e) => e.stopPropagation()}
                  style={{ ...arcSideStyle, width: dashPx + arcPx * 2 + gapPx * 2, height: dashPx + arcPx + gapPx }}
                  className="pointer-events-auto absolute z-30"
                >
                  {/* Integrated Old Tactical Trio (48px targets: DODGE, GUARD[+Back=Feint], JUMP) cleanly outside primary thumb arc */}
                  {(() => {
                    const auxPx = Math.max(48, Math.round(48 * sc));
                    const auxGap = Math.max(10, Math.round(12 * sc));
                    return (
                      <>
                        <button
                          type="button"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            inputLayerRef.current?.setMode("touch");
                            const jv = inputLayerRef.current?.joyVector;
                            if (jv && Math.hypot(jv.x, jv.y) > 0.25 && toWorldMoveRef.current) {
                              const [wx, wz] = toWorldMoveRef.current(jv.x, jv.y);
                              const wLen = Math.hypot(wx, wz) || 1;
                              pendingActionsRef.current.p1DodgeDir = { x: wx / wLen, z: wz / wLen };
                            } else {
                              triggerManualDodge();
                            }
                          }}
                          style={{
                            ...(mir ? { left: dashPx + arcPx + gapPx + auxGap } : { right: dashPx + arcPx + gapPx + auxGap }),
                            bottom: auxPx + auxGap + Math.round(4 * sc),
                            width: auxPx,
                            height: auxPx,
                          }}
                          className="absolute rounded-full bg-slate-950/90 active:bg-cyan-500/40 border border-cyan-400/65 text-cyan-200 font-display font-black text-[10px] uppercase shadow-lg flex items-center justify-center touch-none"
                        >
                          DODGE
                        </button>
                        <button
                          type="button"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            inputLayerRef.current?.setMode("touch");
                            if (inputLayerRef.current) inputLayerRef.current.touchGuardHeld = true;
                            const isBack = (inputLayerRef.current?.joyVector.y ?? 0) > 0.35;
                            triggerManualGuard("p1", isBack);
                          }}
                          onPointerUp={() => {
                            if (inputLayerRef.current) inputLayerRef.current.touchGuardHeld = false;
                          }}
                          onPointerCancel={() => {
                            if (inputLayerRef.current) inputLayerRef.current.touchGuardHeld = false;
                          }}
                          style={{
                            ...(mir ? { left: dashPx + gapPx + Math.round(6 * sc) } : { right: dashPx + gapPx + Math.round(6 * sc) }),
                            bottom: arcPx + gapPx + Math.round(8 * sc),
                            width: auxPx,
                            height: auxPx,
                          }}
                          className="absolute rounded-full bg-slate-950/90 active:bg-emerald-500/40 border border-emerald-400/65 text-emerald-200 font-display font-black text-[10px] uppercase shadow-lg flex items-center justify-center touch-none"
                        >
                          GUARD
                        </button>
                        <button
                          type="button"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            inputLayerRef.current?.setMode("touch");
                            triggerManualJump("p1");
                          }}
                          style={{
                            ...(mir ? { left: dashPx + arcPx + gapPx + auxGap } : { right: dashPx + arcPx + gapPx + auxGap }),
                            bottom: Math.round(4 * sc),
                            width: auxPx,
                            height: auxPx,
                          }}
                          className="absolute rounded-full bg-slate-950/90 active:bg-sky-500/40 border border-sky-400/65 text-sky-200 font-display font-black text-[10px] uppercase shadow-lg flex items-center justify-center touch-none"
                        >
                          JUMP
                        </button>
                      </>
                    );
                  })()}
                  {/* SP Button (left of DASH, mirrored right if left-handed) */}
                  <button
                    ref={touchSpBtnRef}
                    type="button"
                    data-ready="true"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      inputLayerRef.current?.setMode("touch");
                      triggerUnifiedSpecial();
                    }}
                    style={{
                      ...(mir ? { left: dashPx + gapPx } : { right: dashPx + gapPx }),
                      bottom: Math.round(6 * sc),
                      width: arcPx,
                      height: arcPx,
                    }}
                    className="group absolute rounded-full overflow-hidden bg-slate-950/92 border-2 border-slate-700 text-slate-300 font-display font-black text-xs uppercase shadow-xl flex items-center justify-center touch-none data-[ready=true]:border-indigo-400 data-[ready=true]:text-white data-[ready=true]:shadow-[0_0_16px_rgba(129,140,248,0.55)] data-[ready=sweet]:border-amber-300 data-[ready=sweet]:text-amber-200"
                  >
                    <div
                      ref={touchSpFillRef}
                      className="pointer-events-none absolute bottom-0 left-0 right-0 bg-indigo-500/35 transition-[height] duration-75"
                      style={{ height: "100%" }}
                    />
                    <svg viewBox="0 0 56 56" className="pointer-events-none absolute inset-0 w-full h-full -rotate-90">
                      <circle cx="28" cy="28" r="24" fill="none" stroke="rgba(148,163,184,0.22)" strokeWidth="3" />
                      <circle
                        ref={touchSpRingRef}
                        cx="28"
                        cy="28"
                        r="24"
                        fill="none"
                        stroke="#818cf8"
                        strokeWidth="3.5"
                        strokeLinecap="round"
                        strokeDasharray="150.8"
                        strokeDashoffset="0"
                      />
                    </svg>
                    <span className="relative z-10">SP</span>
                  </button>

                  {/* ULT Button (above DASH, glows gold when 100 SP ready) */}
                  <button
                    ref={touchUltBtnRef}
                    type="button"
                    disabled
                    data-ready="false"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      inputLayerRef.current?.setMode("touch");
                      triggerManualSpecial("p1");
                    }}
                    style={{
                      ...(mir ? { left: Math.round(6 * sc) } : { right: Math.round(6 * sc) }),
                      bottom: dashPx + gapPx,
                      width: arcPx,
                      height: arcPx,
                    }}
                    className="group absolute rounded-full overflow-hidden bg-slate-950/92 border-2 border-slate-700 text-slate-400 font-display font-black text-xs uppercase shadow-xl flex items-center justify-center touch-none data-[ready=true]:animate-pulse data-[ready=true]:bg-gradient-to-br data-[ready=true]:from-amber-400 data-[ready=true]:to-orange-500 data-[ready=true]:text-slate-950 data-[ready=true]:border-amber-200 data-[ready=true]:shadow-[0_0_26px_rgba(251,191,36,0.85)]"
                  >
                    <div
                      ref={touchUltFillRef}
                      className="pointer-events-none absolute bottom-0 left-0 right-0 bg-amber-400/30 transition-[height] duration-75"
                      style={{ height: "45%" }}
                    />
                    <svg viewBox="0 0 56 56" className="pointer-events-none absolute inset-0 w-full h-full -rotate-90">
                      <circle cx="28" cy="28" r="24" fill="none" stroke="rgba(148,163,184,0.22)" strokeWidth="3" />
                      <circle
                        ref={touchUltRingRef}
                        cx="28"
                        cy="28"
                        r="24"
                        fill="none"
                        stroke="#fbbf24"
                        strokeWidth="3.5"
                        strokeLinecap="round"
                        strokeDasharray="150.8"
                        strokeDashoffset="83"
                      />
                    </svg>
                    <span className="relative z-10">ULT</span>
                  </button>

                  {/* Primary DASH / STRIKE Button (~72px) */}
                  <button
                    ref={touchDashBtnRef}
                    type="button"
                    data-ready="true"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      inputLayerRef.current?.setMode("touch");
                      triggerConfirm();
                    }}
                    style={{
                      ...(mir ? { left: 0 } : { right: 0 }),
                      bottom: 0,
                      width: dashPx,
                      height: dashPx,
                    }}
                    className="group absolute rounded-full overflow-hidden bg-slate-950/94 border-2 border-slate-600 text-slate-300 font-display font-black text-xs tracking-wider uppercase shadow-2xl flex items-center justify-center touch-none data-[ready=true]:border-cyan-400 data-[ready=true]:text-cyan-100 data-[ready=true]:shadow-[0_0_20px_rgba(34,211,238,0.45)] data-[ready=strike]:animate-pulse data-[ready=strike]:bg-amber-400 data-[ready=strike]:border-white data-[ready=strike]:text-slate-950 data-[ready=strike]:shadow-[0_0_26px_rgba(250,204,21,0.85)]"
                  >
                    <div
                      ref={touchDashFillRef}
                      className="pointer-events-none absolute bottom-0 left-0 right-0 bg-cyan-500/35 transition-[height] duration-75"
                      style={{ height: "100%" }}
                    />
                    <svg viewBox="0 0 56 56" className="pointer-events-none absolute inset-0 w-full h-full -rotate-90">
                      <circle cx="28" cy="28" r="24" fill="none" stroke="rgba(148,163,184,0.22)" strokeWidth="2.5" />
                      <circle
                        ref={touchDashRingRef}
                        cx="28"
                        cy="28"
                        r="24"
                        fill="none"
                        stroke="#22d3ee"
                        strokeWidth="3"
                        strokeLinecap="round"
                        strokeDasharray="150.8"
                        strokeDashoffset="0"
                      />
                    </svg>
                    <span ref={touchDashLabelRef} className="relative z-10">DASH</span>
                  </button>
                </div>
              </>
            );
          })() : inputMode === "touch" ? (
            <div className="pointer-events-none absolute bottom-4 left-4 right-4 flex items-end justify-between gap-3">
              {/* Classic Touch Layout */}
              <div className="px-3 py-2 rounded-full bg-slate-950/75 border border-cyan-400/35 text-[10px] font-mono-tech font-bold uppercase tracking-wider text-cyan-300/85">
                Drag Left Zone · Steer
              </div>

              <div
                onPointerDown={(e) => e.stopPropagation()}
                className="pointer-events-auto grid grid-cols-3 gap-2 items-center justify-items-center"
              >
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    inputLayerRef.current?.setMode("touch");
                    if (inputLayerRef.current) inputLayerRef.current.touchGuardHeld = true;
                    triggerManualGuard("p1", false);
                  }}
                  onPointerUp={() => {
                    if (inputLayerRef.current) inputLayerRef.current.touchGuardHeld = false;
                  }}
                  onPointerCancel={() => {
                    if (inputLayerRef.current) inputLayerRef.current.touchGuardHeld = false;
                  }}
                  className="min-w-[50px] min-h-[50px] px-3 rounded-2xl bg-slate-900/90 active:bg-emerald-500/40 border border-emerald-400/60 text-emerald-200 font-display font-bold text-[11px] uppercase shadow-lg touch-none"
                >
                  Guard
                </button>
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    inputLayerRef.current?.setMode("touch");
                    triggerManualJump("p1");
                  }}
                  className="min-w-[50px] min-h-[50px] px-3 rounded-2xl bg-slate-900/90 active:bg-sky-500/40 border border-sky-400/60 text-sky-200 font-display font-bold text-[11px] uppercase shadow-lg touch-none"
                >
                  Jump
                </button>
                <button
                  type="button"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    inputLayerRef.current?.setMode("touch");
                    triggerFlipSpin();
                  }}
                  className="min-w-[50px] min-h-[50px] px-3 rounded-2xl bg-slate-900/90 active:bg-violet-500/40 border border-violet-400/60 text-violet-200 font-display font-bold text-[11px] uppercase shadow-lg touch-none"
                >
                  Spin ({p1SpinDir.toUpperCase()})
                </button>

                <button
                  ref={touchDashBtnRef}
                  type="button"
                  data-ready="true"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    inputLayerRef.current?.setMode("touch");
                    triggerConfirm();
                  }}
                  className="min-w-[56px] min-h-[56px] px-3 rounded-2xl bg-slate-900/92 border border-slate-700 text-slate-400 font-display font-black text-xs uppercase shadow-xl touch-none data-[ready=true]:border-cyan-400 data-[ready=true]:text-cyan-200 data-[ready=true]:bg-cyan-950/75 data-[ready=true]:active:bg-cyan-500/50"
                >
                  Dash
                </button>
                <button
                  ref={touchSpBtnRef}
                  type="button"
                  data-ready="true"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    inputLayerRef.current?.setMode("touch");
                    triggerUnifiedSpecial();
                  }}
                  className="min-w-[54px] min-h-[54px] px-3 rounded-2xl bg-slate-900/92 border border-slate-700 text-slate-400 font-display font-black text-xs uppercase shadow-xl touch-none data-[ready=true]:border-indigo-400 data-[ready=true]:text-indigo-200 data-[ready=true]:bg-indigo-950/75 data-[ready=sweet]:border-amber-300 data-[ready=sweet]:bg-amber-400 data-[ready=sweet]:text-slate-950"
                >
                  SP
                </button>
                <button
                  ref={touchUltBtnRef}
                  type="button"
                  disabled
                  data-ready="false"
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    inputLayerRef.current?.setMode("touch");
                    triggerManualSpecial("p1");
                  }}
                  className="min-w-[56px] min-h-[56px] px-3 rounded-2xl bg-slate-900/92 border border-slate-700 text-slate-500 font-display font-black text-xs uppercase shadow-xl touch-none data-[ready=true]:bg-gradient-to-br data-[ready=true]:from-amber-400 data-[ready=true]:to-orange-500 data-[ready=true]:text-slate-950 data-[ready=true]:border-amber-200"
                >
                  ULT
                </button>
              </div>
            </div>
          ) : !controlSettings.classicControls ? (
            <div className="pointer-events-none absolute bottom-4 left-4 right-4 flex items-end justify-between gap-2">
              {/* Unified Desktop Strip: Primary Modern Actions + Integrated Old Controls (Dodge, Guard, Feint, Jump, Spin, Arts) */}
              <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
                <button
                  ref={modernDashBtnRef}
                  type="button"
                  data-ready="true"
                  onClick={(e) => {
                    (e.currentTarget as HTMLButtonElement).blur();
                    triggerConfirm();
                  }}
                  className="px-3.5 py-2.5 rounded-xl bg-slate-950/92 border border-slate-700 text-slate-300 font-display font-black text-xs tracking-wider uppercase flex items-center gap-1.5 transition cursor-pointer data-[ready=true]:border-cyan-400/75 data-[ready=true]:text-cyan-100 data-[ready=true]:hover:bg-cyan-500/20 data-[ready=strike]:bg-amber-400 data-[ready=strike]:border-white data-[ready=strike]:text-slate-950"
                >
                  <Zap className="w-3.5 h-3.5 text-cyan-400" />
                  <span ref={modernDashLabelRef}>DASH</span>
                  <span className="px-1.5 py-0.5 rounded bg-slate-800/90 text-[10px] font-mono-tech text-cyan-300">
                    {formatKeyCodeLabel(controlSettings.bindings.dash)}
                  </span>
                </button>
                <button
                  ref={modernSpBtnRef}
                  type="button"
                  data-ready="true"
                  onClick={(e) => {
                    (e.currentTarget as HTMLButtonElement).blur();
                    triggerUnifiedSpecial();
                  }}
                  className="relative overflow-hidden px-3.5 py-2.5 rounded-xl bg-slate-950/92 border border-slate-700 text-slate-300 font-display font-black text-xs tracking-wider uppercase flex items-center gap-1.5 transition cursor-pointer data-[ready=true]:border-indigo-400/80 data-[ready=true]:text-indigo-100 data-[ready=true]:hover:bg-indigo-500/20 data-[ready=sweet]:border-amber-300 data-[ready=sweet]:text-amber-200"
                >
                  <div
                    ref={modernSpFillRef}
                    className="pointer-events-none absolute inset-y-0 left-0 bg-indigo-500/25 transition-[width] duration-75"
                    style={{ width: "100%" }}
                  />
                  <Sparkles className="relative z-10 w-3.5 h-3.5 text-indigo-300" />
                  <span className="relative z-10">SP</span>
                  <span className="relative z-10 px-1.5 py-0.5 rounded bg-slate-800/90 text-[10px] font-mono-tech text-indigo-300">
                    {formatKeyCodeLabel(controlSettings.bindings.special)}
                  </span>
                </button>
                <button
                  ref={modernUltBtnRef}
                  type="button"
                  disabled
                  data-ready="false"
                  onClick={(e) => {
                    (e.currentTarget as HTMLButtonElement).blur();
                    triggerManualSpecial("p1");
                  }}
                  className="relative overflow-hidden px-3.5 py-2.5 rounded-xl bg-slate-950/92 border border-slate-700 text-slate-400 font-display font-black text-xs tracking-wider uppercase flex items-center gap-1.5 transition cursor-not-allowed data-[ready=true]:animate-pulse data-[ready=true]:bg-gradient-to-r data-[ready=true]:from-amber-400 data-[ready=true]:to-orange-500 data-[ready=true]:text-slate-950 data-[ready=true]:border-amber-200 data-[ready=true]:shadow-[0_0_24px_rgba(251,191,36,0.75)] data-[ready=true]:cursor-pointer"
                >
                  <div
                    ref={modernUltFillRef}
                    className="pointer-events-none absolute inset-y-0 left-0 bg-amber-400/20 transition-[width] duration-75"
                    style={{ width: "45%" }}
                  />
                  <Flame className="relative z-10 w-3.5 h-3.5" />
                  <span className="relative z-10">ULT</span>
                  <span className="relative z-10 px-1.5 py-0.5 rounded bg-slate-900/75 text-[10px] font-mono-tech text-amber-300">
                    {formatKeyCodeLabel(controlSettings.bindings.ult)}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    (e.currentTarget as HTMLButtonElement).blur();
                    triggerManualDodge();
                  }}
                  title="360° Evade Dodge (X or double-tap Arrow)"
                  className="px-2.5 py-2 rounded-xl bg-slate-950/90 hover:bg-cyan-500/20 border border-cyan-400/45 text-cyan-200 font-display font-bold text-[11px] uppercase cursor-pointer"
                >
                  DODGE [X]
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    (e.currentTarget as HTMLButtonElement).blur();
                    triggerManualGuard("p1", false);
                  }}
                  title="Guard Stance — Blocks Dash (C or Shift)"
                  className="px-2.5 py-2 rounded-xl bg-slate-950/90 hover:bg-emerald-500/20 border border-emerald-400/45 text-emerald-200 font-display font-bold text-[11px] uppercase cursor-pointer"
                >
                  GUARD [C]
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    (e.currentTarget as HTMLButtonElement).blur();
                    triggerManualGuard("p1", true);
                  }}
                  title="Feint Back-Step — Breaks Guard (C + Down/S)"
                  className="px-2.5 py-2 rounded-xl bg-slate-950/90 hover:bg-violet-500/20 border border-violet-400/45 text-violet-200 font-display font-bold text-[11px] uppercase cursor-pointer"
                >
                  FEINT [C+↓]
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    (e.currentTarget as HTMLButtonElement).blur();
                    triggerManualJump("p1");
                  }}
                  title="Aerial Jump (+ Dash/Z mid-air for Meteor Strike)"
                  className="px-2.5 py-2 rounded-xl bg-slate-950/90 hover:bg-sky-500/20 border border-sky-400/45 text-sky-200 font-display font-bold text-[11px] uppercase cursor-pointer"
                >
                  JUMP [J]
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    (e.currentTarget as HTMLButtonElement).blur();
                    triggerFlipSpin();
                  }}
                  title="Flip Spin Direction CW/CCW"
                  className="px-2.5 py-2 rounded-xl bg-slate-950/90 hover:bg-violet-500/20 border border-violet-400/40 text-violet-200 font-display font-bold text-[11px] uppercase cursor-pointer"
                >
                  SPIN:{p1SpinDir.toUpperCase()} [{formatKeyCodeLabel(controlSettings.bindings.flipSpin)}]
                </button>
              </div>

              <div className="pointer-events-auto flex flex-col items-end gap-1.5">
                {showMoveSet && (
                  <div className="bg-slate-950/94 border border-cyan-500/45 rounded-xl p-2.5 shadow-xl backdrop-blur-sm max-w-[340px]">
                    <div className="flex items-center justify-between gap-3 mb-1 px-0.5">
                      <div className="min-w-0">
                        <div className="text-[9px] font-display font-black uppercase tracking-widest text-cyan-300 truncate">
                          {p1Layer.name} · MOVE SET &amp; ARTS [1–4]
                        </div>
                        <div className="text-[9px] font-mono-tech text-amber-300/90 truncate">
                          {p1Layer.elementLabel} · Passive: {p1Cfg.passive.name}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowMoveSet(false)}
                        className="text-[9px] text-slate-400 hover:text-white uppercase font-bold cursor-pointer shrink-0"
                      >
                        Hide
                      </button>
                    </div>
                    <div className="space-y-1">
                      {p1Moves.map((mv) => (
                        <button
                          key={mv.kind}
                          type="button"
                          onClick={() => triggerManualMoveCard("p1", mv.kind)}
                          title={mv.shortEffect}
                          className="w-full text-left px-2 py-1 rounded-lg bg-slate-900/90 hover:bg-cyan-500/20 border border-slate-800 hover:border-cyan-400/50 transition flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="text-[10px] font-display font-bold text-white truncate">
                              {mv.name}
                            </div>
                            <div className="text-[9px] text-slate-400 truncate">{mv.shortEffect}</div>
                          </div>
                          <span className="shrink-0 px-1.5 py-0.5 rounded bg-cyan-500/15 border border-cyan-400/40 text-cyan-300 font-mono-tech font-bold text-[9px]">
                            {mv.comboKeys.split("  (")[0]}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex items-center gap-2">
                  {!showMoveSet && (
                    <button
                      type="button"
                      onClick={(e) => {
                        (e.currentTarget as HTMLButtonElement).blur();
                        setShowMoveSet(true);
                      }}
                      className="px-2.5 py-2 rounded-xl bg-slate-950/90 hover:bg-cyan-500/20 border border-cyan-400/40 text-cyan-300 font-display font-bold text-[11px] uppercase cursor-pointer"
                    >
                      Moves
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      (e.currentTarget as HTMLButtonElement).blur();
                      togglePauseMatch();
                    }}
                    className="px-3 py-2 rounded-xl bg-slate-950/90 hover:bg-amber-500/20 border border-amber-400/45 text-amber-200 font-display font-bold text-xs uppercase flex items-center gap-1 cursor-pointer"
                  >
                    <Pause className="w-3.5 h-3.5" /> Pause [{formatKeyCodeLabel(controlSettings.bindings.pause)}]
                  </button>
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
            </div>
          ) : (
          <div className="pointer-events-none absolute bottom-4 left-4 right-4 flex items-end justify-between">
          <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
            <button
              onClick={triggerManualDodge}
              className="px-3 py-2 rounded-xl bg-slate-900/90 hover:bg-cyan-500/25 border border-cyan-400/50 text-cyan-200 font-display font-bold text-xs tracking-wider uppercase transition cursor-pointer"
            >
              DODGE [X+Dir]
            </button>
            <button
              ref={p1DashBtnRef}
              onClick={() => triggerManualDash("p1")}
              data-ready="true"
              className="px-3 py-2 rounded-xl bg-slate-900/90 border border-slate-700 text-slate-500 font-display font-bold text-xs tracking-wider uppercase flex items-center gap-1 transition cursor-not-allowed data-[ready=true]:hover:bg-cyan-500/25 data-[ready=true]:border-cyan-400/60 data-[ready=true]:text-cyan-200 data-[ready=true]:cursor-pointer"
            >
              <Zap className="w-3.5 h-3.5 text-cyan-400" /> DASH [Z]
            </button>
            <button
              onClick={() => triggerManualGuard("p1", false)}
              className="px-2.5 py-2 rounded-xl bg-slate-900/90 hover:bg-emerald-500/25 border border-emerald-400/50 text-emerald-200 font-display font-bold text-xs tracking-wider uppercase transition cursor-pointer"
            >
              GUARD [C]
            </button>
            <button
              onClick={() => triggerManualGuard("p1", true)}
              className="px-2.5 py-2 rounded-xl bg-slate-900/90 hover:bg-violet-500/25 border border-violet-400/50 text-violet-200 font-display font-bold text-xs tracking-wider uppercase transition cursor-pointer"
            >
              FEINT [C+↓]
            </button>
            <button
              onClick={() => triggerManualJump("p1")}
              className="px-2.5 py-2 rounded-xl bg-slate-900/90 hover:bg-sky-500/25 border border-sky-400/50 text-sky-200 font-display font-bold text-xs tracking-wider uppercase transition cursor-pointer"
            >
              JUMP [SPC]
            </button>
            <button
              ref={p1LockBtnRef}
              onClick={() => triggerManualCombo("p1", "aerial_intercept")}
              data-ready="true"
              className="px-2.5 py-2 rounded-xl bg-slate-900/90 border border-slate-700 text-slate-500 font-display font-bold text-xs tracking-wider uppercase transition cursor-not-allowed data-[ready=true]:hover:bg-cyan-500/25 data-[ready=true]:border-cyan-400/50 data-[ready=true]:text-cyan-200 data-[ready=true]:cursor-pointer data-[ready=open]:bg-cyan-500/30 data-[ready=open]:border-cyan-300 data-[ready=open]:text-white data-[ready=open]:cursor-pointer data-[ready=sweet]:bg-amber-400 data-[ready=sweet]:border-amber-200 data-[ready=sweet]:text-slate-950 data-[ready=sweet]:cursor-pointer"
            >
              LOCK [3]
            </button>
            <button
              ref={p1CounterBtnRef}
              onClick={() => triggerManualCombo("p1", "counter_lock_intercept")}
              disabled
              data-ready="false"
              className="px-2.5 py-2 rounded-xl bg-slate-900/90 border border-slate-700 text-slate-500 font-display font-bold text-xs tracking-wider uppercase transition cursor-not-allowed data-[ready=true]:bg-amber-400 data-[ready=true]:border-amber-200 data-[ready=true]:text-slate-950 data-[ready=true]:shadow-[0_0_20px_rgba(250,204,21,0.65)] data-[ready=true]:cursor-pointer"
            >
              COUNTER [Q]
            </button>
            <button
              ref={p1SpecialBtnRef}
              onClick={() => triggerManualSpecial("p1")}
              disabled
              data-ready="false"
              className="px-3.5 py-2 rounded-xl font-display font-bold text-xs tracking-wider uppercase flex items-center gap-1.5 transition bg-slate-900/90 border border-slate-700 text-slate-500 cursor-not-allowed data-[ready=true]:bg-gradient-to-r data-[ready=true]:from-amber-400 data-[ready=true]:to-orange-500 data-[ready=true]:text-slate-950 data-[ready=true]:border-amber-300 data-[ready=true]:shadow-[0_0_25px_rgba(251,191,36,0.7)] data-[ready=true]:cursor-pointer"
            >
              <Flame className="w-3.5 h-3.5" /> {p1Layer.specialName} [E]
            </button>
            <button
              onClick={triggerFlipSpin}
              title="Flip Spin Direction CW/CCW [K]"
              className="px-2.5 py-2 rounded-xl bg-slate-900/90 hover:bg-violet-500/25 border border-violet-400/45 text-violet-200 font-display font-bold text-xs tracking-wider uppercase transition cursor-pointer"
            >
              SPIN:{p1SpinDir.toUpperCase()} [K]
            </button>
          </div>

          <div className="pointer-events-auto flex flex-col items-end gap-1.5">
            {showMoveSet && (
              <div className="bg-slate-950/92 border border-cyan-500/40 rounded-xl p-2.5 shadow-xl backdrop-blur-sm max-w-[350px]">
                <div className="flex items-center justify-between gap-3 mb-1 px-0.5">
                  <div className="min-w-0">
                    <div className="text-[9px] font-display font-black uppercase tracking-widest text-cyan-300 truncate">
                      {p1Layer.name} · MOVE SET &amp; 360° DODGE [X+ARROW]
                    </div>
                    <div className="text-[9px] font-mono-tech text-amber-300/90 truncate">
                      {p1Layer.elementLabel} · Passive: {p1Cfg.passive.name}
                    </div>
                  </div>
                  <button
                    onClick={() => setShowMoveSet(false)}
                    className="text-[9px] text-slate-400 hover:text-white uppercase font-bold cursor-pointer shrink-0"
                  >
                    Hide
                  </button>
                </div>
                <div className="mb-1.5 px-2 py-1 rounded bg-amber-500/10 border border-amber-400/25 text-[9px] text-amber-200/90 leading-snug">
                  {p1Cfg.passive.description}
                </div>
                <div className="space-y-1">
                  {p1Moves.map((mv) => (
                    <button
                      key={mv.kind}
                      onClick={() => triggerManualMoveCard("p1", mv.kind)}
                      title={mv.shortEffect}
                      className="w-full text-left px-2 py-1 rounded-lg bg-slate-900/90 hover:bg-cyan-500/20 border border-slate-800 hover:border-cyan-400/50 transition flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-[10px] font-display font-bold text-white truncate">
                          {mv.name}
                        </div>
                        <div className="text-[9px] text-slate-400 truncate">{mv.shortEffect}</div>
                      </div>
                      <span className="shrink-0 px-1.5 py-0.5 rounded bg-cyan-500/15 border border-cyan-400/40 text-cyan-300 font-mono-tech font-bold text-[9px]">
                        {mv.comboKeys.split("  (")[0]}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center gap-2">
              {!showMoveSet && (
                <button
                  onClick={() => setShowMoveSet(true)}
                  className="px-3 py-2 rounded-xl bg-slate-950/90 hover:bg-cyan-500/20 border border-cyan-400/40 text-cyan-300 font-display font-bold text-[10px] uppercase cursor-pointer"
                >
                  Move Set
                </button>
              )}
              {p2Mode === "local_p2" && (
                <>
                  <button
                    onClick={() => triggerManualGuard("p2", false)}
                    className="px-3 py-2 rounded-xl bg-slate-900/90 hover:bg-rose-500/25 border border-rose-400/50 text-rose-200 font-display font-bold text-xs uppercase cursor-pointer"
                  >
                    P2 Guard [F]
                  </button>
                  <button
                    onClick={() => triggerManualDash("p2")}
                    className="px-3 py-2 rounded-xl bg-slate-900/90 hover:bg-rose-500/25 border border-rose-400/50 text-rose-200 font-display font-bold text-xs uppercase cursor-pointer"
                  >
                    P2 Dash [G]
                  </button>
                  <button
                    onClick={() => triggerManualJump("p2")}
                    className="px-3 py-2 rounded-xl bg-slate-900/90 hover:bg-rose-500/25 border border-rose-400/50 text-rose-200 font-display font-bold text-xs uppercase cursor-pointer"
                  >
                    P2 Jump [T]
                  </button>
                  <button
                    ref={p2SpecialBtnRef}
                    onClick={() => triggerManualSpecial("p2")}
                    disabled
                    data-ready="false"
                    className="px-3.5 py-2 rounded-xl font-display font-bold text-xs uppercase bg-slate-900/90 border border-slate-700 text-slate-500 data-[ready=true]:bg-rose-500 data-[ready=true]:text-white data-[ready=true]:cursor-pointer"
                  >
                    P2 Ult [R]
                  </button>
                </>
              )}
              <button
                onClick={togglePauseMatch}
                className="px-3 py-2 rounded-xl bg-slate-950/90 hover:bg-amber-500/20 border border-amber-400/45 text-amber-200 font-display font-bold text-xs uppercase flex items-center gap-1 cursor-pointer"
              >
                <Pause className="w-3.5 h-3.5" /> Pause [Esc]
              </button>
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
          </div>
          )}
        </div>
      )}

      {/* Top-Center Pause Toggle for Touch Mode (always >=44px, clear of HUD wings & battlepad) */}
      {(phase === "battling" || phase === "countdown") && inputMode === "touch" && (
        <button
          type="button"
          onPointerDown={(e) => {
            e.stopPropagation();
            togglePauseMatch();
          }}
          className="min-w-[48px] min-h-[40px] px-3 absolute top-[92px] left-1/2 -translate-x-1/2 z-30 rounded-full bg-slate-950/90 border border-amber-400/50 text-amber-200 font-display font-bold text-[10px] uppercase flex items-center justify-center gap-1.5 shadow-lg touch-none"
        >
          <Pause className="w-3.5 h-3.5" /> Pause
        </button>
      )}

      {/* PAUSED OVERLAY (Esc / Pause button) */}
      {paused && (phase === "battling" || phase === "countdown") && (
        <div className="absolute inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm hud-chamfer bg-slate-900/95 border border-cyan-400/50 p-6 text-center shadow-[0_0_50px_rgba(34,211,238,0.28)] space-y-4">
            <div className="sb-heading text-2xl font-black italic uppercase tracking-widest text-white">
              Match Paused
            </div>
            <div className="text-xs font-mono-tech text-slate-400">
              {controlSettings.classicControls
                ? inputMode === "touch"
                  ? "Classic: Left Steer · Right 3x2 Pad"
                  : "Classic: Arrows/WASD · Z Dash · Q Counter · K Spin · E Ult · Esc Resume"
                : inputMode === "touch"
                ? `Steer: ${controlSettings.leftHanded ? "Right" : "Left"} Half · DASH / SP / ULT Arc`
                : `Arrows/WASD · ${formatKeyCodeLabel(controlSettings.bindings.dash)} Dash · ${formatKeyCodeLabel(controlSettings.bindings.special)} SP · ${formatKeyCodeLabel(controlSettings.bindings.ult)} ULT · ${formatKeyCodeLabel(controlSettings.bindings.pause)} Resume`}
            </div>
            <div className="flex flex-col gap-2.5 pt-1">
              <button
                type="button"
                onClick={togglePauseMatch}
                className="min-h-[48px] w-full px-4 py-2.5 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-display font-black text-sm uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
              >
                <Play className="w-4 h-4" /> Resume {inputMode === "keyboard" ? `[${formatKeyCodeLabel(controlSettings.bindings.pause)}]` : ""}
              </button>
              <button
                type="button"
                onClick={() => setShowControlsModal(true)}
                className="min-h-[44px] w-full px-4 py-2 rounded-xl bg-slate-800/90 hover:bg-slate-700 border border-cyan-500/40 text-cyan-200 font-display font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5" /> Control Settings
              </button>
              {onExitArena && (
                <button
                  type="button"
                  onClick={() => {
                    pausedRef.current = false;
                    setPaused(false);
                    soundEngine.setPaused(false);
                    onExitArena();
                  }}
                  className="min-h-[48px] w-full px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 font-display font-bold text-xs uppercase tracking-wider cursor-pointer"
                >
                  Exit Match
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* CONTROL SETTINGS MODAL (Button Size, Left-Handed Mirror, Key Rebinding, Classic Controls Switch) */}
      {showControlsModal && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute inset-0 z-[60] bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md hud-chamfer bg-slate-900 border border-cyan-400/50 p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Settings className="w-4 h-4 text-cyan-300" />
                <h3 className="sb-heading text-lg font-black italic uppercase tracking-wider text-white">
                  Control Settings
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setListeningBindKey(null);
                  setShowControlsModal(false);
                }}
                className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 cursor-pointer"
              >
                Done
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <div className="flex justify-between text-slate-200 mb-1">
                  <span>Touch Button Size</span>
                  <span className="font-mono-tech text-cyan-300 font-bold">
                    {Math.round(controlSettings.buttonSize * 100)}% (DASH {Math.round(72 * controlSettings.buttonSize)}px)
                  </span>
                </div>
                <input
                  type="range"
                  min={0.85}
                  max={1.30}
                  step={0.05}
                  value={controlSettings.buttonSize}
                  onChange={(e) =>
                    updateControlSettings((prev) => ({
                      ...prev,
                      buttonSize: Number(e.target.value),
                    }))
                  }
                  className="w-full accent-cyan-400"
                />
              </div>

              <label className="flex items-center justify-between bg-slate-950/80 border border-slate-800 rounded-xl px-3 py-2.5 cursor-pointer">
                <div>
                  <div className="font-bold text-white">Left-handed mirror</div>
                  <div className="text-[10px] text-slate-400">Move actions left and joystick to right half</div>
                </div>
                <input
                  type="checkbox"
                  checked={controlSettings.leftHanded}
                  onChange={(e) =>
                    updateControlSettings((prev) => ({ ...prev, leftHanded: e.target.checked }))
                  }
                  className="accent-cyan-400 w-4 h-4"
                />
              </label>

              <label className="flex items-center justify-between bg-slate-950/80 border border-slate-800 rounded-xl px-3 py-2.5 cursor-pointer">
                <div>
                  <div className="font-bold text-white">Classic controls</div>
                  <div className="text-[10px] text-slate-400">Restore original Z/X/C/K layout &amp; 3x2 pad</div>
                </div>
                <input
                  type="checkbox"
                  checked={controlSettings.classicControls}
                  onChange={(e) =>
                    updateControlSettings((prev) => ({ ...prev, classicControls: e.target.checked }))
                  }
                  className="accent-amber-400 w-4 h-4"
                />
              </label>

              {!controlSettings.classicControls && (
                <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3 space-y-2">
                  <div className="text-[10px] font-display font-bold uppercase tracking-wider text-cyan-300">
                    Keyboard Rebinding (Steer fixed: Arrows / WASD)
                  </div>
                  {(
                    [
                      ["dash", "Dash / Launch / Strike"],
                      ["special", "SP (Special Art)"],
                      ["ult", "ULT (100 Spirit)"],
                      ["flipSpin", "Flip Spin (CW/CCW)"],
                      ["pause", "Pause"],
                    ] as Array<[keyof ControlBindings, string]>
                  ).map(([keyName, label]) => (
                    <div key={keyName} className="flex items-center justify-between gap-2">
                      <span className="text-slate-300">{label}</span>
                      <button
                        type="button"
                        onClick={() => setListeningBindKey(keyName)}
                        className={`min-w-[88px] px-2.5 py-1 rounded border font-mono-tech text-[11px] font-bold uppercase cursor-pointer ${
                          listeningBindKey === keyName
                            ? "bg-amber-400 border-white text-slate-950 animate-pulse"
                            : "bg-slate-900 border-slate-700 text-cyan-300 hover:border-cyan-400"
                        }`}
                      >
                        {listeningBindKey === keyName
                          ? "Press key..."
                          : formatKeyCodeLabel(controlSettings.bindings[keyName])}
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex justify-between items-center pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setListeningBindKey(null);
                    updateControlSettings(() => ({
                      ...DEFAULT_CONTROL_SETTINGS,
                      bindings: { ...DEFAULT_CONTROL_SETTINGS.bindings },
                    }));
                  }}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-[11px] cursor-pointer"
                >
                  Reset Defaults
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setListeningBindKey(null);
                    setShowControlsModal(false);
                  }}
                  className="px-4 py-1.5 rounded-lg bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-display font-black text-xs uppercase cursor-pointer"
                >
                  Save &amp; Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MATCH RESULT OVERLAY (AAA Anime Broadcast Modal) */}
      {phase === "finished" && result && !hideBuiltInResults && (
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
