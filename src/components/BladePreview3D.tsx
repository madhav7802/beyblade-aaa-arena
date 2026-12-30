import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { BladeBuild } from "@/types/game";
import { computeBuildPhysics, getLayerById } from "@/data/partsCatalog";
import { TOP_VFX_CONFIG } from "@/config/vfxConfig";
import { resolveAssetUrl } from "@/config/assets";
import { createBlade3DRig } from "@/engine/BladeModel3D";
import { createBeastSpiritRig, getBladeVfxTheme } from "@/engine/BeastSpiritVFX";
import {
  getCarbonHexRoughnessTexture,
  getCyberEnvironment,
  getGroundCrackTexture,
  getGroundRuneTexture,
  getWetFloorRoughnessTexture,
} from "@/engine/ArenaEnvironment";

export type ViewerMode = "inspect" | "battle";

interface BladePreview3DProps {
  build: BladeBuild;
  heightClass?: string;
  glbUrl?: string | null;
}

interface VfxParticle {
  mesh: THREE.Mesh;
  active: boolean;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  baseOpacity: number;
  growRate: number;
  gravityScale: number;
  spiralInward: boolean;
}

interface GhostSlot {
  mesh: THREE.Mesh;
  active: boolean;
  life: number;
  maxLife: number;
}

export const BladePreview3D: React.FC<BladePreview3DProps> = ({
  build,
  heightClass = "h-64",
  glbUrl = null,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dimOverlayRef = useRef<HTMLDivElement | null>(null);
  const flashOverlayRef = useRef<HTMLDivElement | null>(null);

  const [mode, setMode] = useState<ViewerMode>("inspect");
  const [lowQuality, setLowQuality] = useState<boolean>(false);
  const [reduceMotion, setReduceMotion] = useState<boolean>(false);
  const [uploadedGlbUrl, setUploadedGlbUrl] = useState<string | null>(null);

  const modeRef = useRef<ViewerMode>("inspect");
  const lowQualityRef = useRef<boolean>(false);
  const reduceMotionRef = useRef<boolean>(false);
  const triggerDashRef = useRef<() => void>(() => {});
  const triggerSpecialRef = useRef<() => void>(() => {});

  const rpmTextRef = useRef<HTMLSpanElement | null>(null);
  const staminaBarRef = useRef<HTMLDivElement | null>(null);
  const staminaTextRef = useRef<HTMLSpanElement | null>(null);

  modeRef.current = mode;
  lowQualityRef.current = lowQuality;
  reduceMotionRef.current = reduceMotion;

  const activeGlbUrl = glbUrl ?? uploadedGlbUrl;

  useEffect(() => {
    return () => {
      if (uploadedGlbUrl) URL.revokeObjectURL(uploadedGlbUrl);
    };
  }, [uploadedGlbUrl]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const w = el.clientWidth || 320;
    const h = el.clientHeight || 256;
    const layer = getLayerById(build.layerId);
    const stats = computeBuildPhysics(build);
    const theme = getBladeVfxTheme(build.layerId);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x040813);
    scene.fog = new THREE.FogExp2(0x040813, 0.082);

    const camera = new THREE.PerspectiveCamera(TOP_VFX_CONFIG.camera.inspectFov, w / h, 0.1, 45);
    camera.position.set(1.55, 1.38, 2.25);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
    });
    renderer.setSize(w, h);
    renderer.setPixelRatio(lowQualityRef.current ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.86;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    el.innerHTML = "";
    el.appendChild(renderer.domElement);

    // Subtle Highlight-Only Bloom + Chromatic Aberration & Radial Shockwave Distortion Pass
    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(w, h),
      TOP_VFX_CONFIG.intensities.bloomStrength,
      TOP_VFX_CONFIG.intensities.bloomRadius,
      TOP_VFX_CONFIG.intensities.bloomThreshold
    );
    composer.addPass(bloomPass);

    const impactPostPass = new ShaderPass({
      uniforms: {
        tDiffuse: { value: null },
        uChromatic: { value: 0 },
        uRadialDistort: { value: 0 },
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
        uniform float uChromatic;
        uniform float uRadialDistort;
        varying vec2 vUv;
        void main() {
          vec2 dir = vUv - vec2(0.5);
          float dist = length(dir);
          vec2 uvDistorted = vUv + normalize(dir + 0.0001) * sin(dist * 18.0) * uRadialDistort * smoothstep(0.65, 0.05, dist);
          float ca = uChromatic * dist;
          float r = texture2D(tDiffuse, uvDistorted + dir * ca).r;
          float g = texture2D(tDiffuse, uvDistorted).g;
          float b = texture2D(tDiffuse, uvDistorted - dir * ca).b;
          gl_FragColor = vec4(r, g, b, 1.0);
        }
      `,
    });
    composer.addPass(impactPostPass);
    composer.addPass(new OutputPass());

    // HDRI Environment + Soft Ground Fill (low-glare satin calibration)
    scene.environment = getCyberEnvironment(renderer);
    scene.environmentIntensity = 0.56;
    const hemi = new THREE.HemisphereLight(0x88b4d8, 0x050914, 0.40);
    scene.add(hemi);

    // One Warm Key Light casting soft dynamic shadows
    const warmKey = new THREE.DirectionalLight(0xffe1be, 1.65);
    warmKey.position.set(3.4, 5.2, 3.8);
    warmKey.castShadow = true;
    warmKey.shadow.mapSize.set(1024, 1024);
    warmKey.shadow.camera.near = 0.5;
    warmKey.shadow.camera.far = 16;
    warmKey.shadow.camera.left = -2.4;
    warmKey.shadow.camera.right = 2.4;
    warmKey.shadow.camera.top = 2.4;
    warmKey.shadow.camera.bottom = -2.4;
    warmKey.shadow.bias = -0.0005;
    scene.add(warmKey);

    // One Cool Rim Light sculpting gunmetal & chrome bevels
    const coolRim = new THREE.DirectionalLight(0x52c7ff, 1.35);
    coolRim.position.set(-3.2, 2.4, -3.4);
    scene.add(coolRim);

    // Dark Wet Arena Floor with Blurred Planar Reflection
    const floorGeo = new THREE.CircleGeometry(7.2, 64);
    const reflector = new Reflector(floorGeo, {
      clipBias: 0.003,
      textureWidth: Math.min(512, Math.max(256, Math.floor(w * 0.75))),
      textureHeight: Math.min(512, Math.max(256, Math.floor(h * 0.75))),
      color: 0x3b4859,
    });
    reflector.rotation.x = -Math.PI / 2;
    reflector.position.y = -0.025;
    scene.add(reflector);

    const wetFloorMat = new THREE.MeshPhysicalMaterial({
      color: 0x050914,
      transparent: true,
      opacity: 0.78,
      roughness: 0.36,
      roughnessMap: getWetFloorRoughnessTexture(),
      bumpMap: getCarbonHexRoughnessTexture(),
      bumpScale: 0.012,
      metalness: 0.30,
      clearcoat: 0.28,
      clearcoatRoughness: 0.28,
      envMapIntensity: 0.72,
    });
    const wetFloorMesh = new THREE.Mesh(floorGeo, wetFloorMat);
    wetFloorMesh.rotation.x = -Math.PI / 2;
    wetFloorMesh.position.y = -0.012;
    wetFloorMesh.receiveShadow = true;
    scene.add(wetFloorMesh);

    const arenaRingMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.35,
      metalness: 0.8,
      emissive: 0x0c4a6e,
      emissiveIntensity: 0.4,
    });
    const arenaRing = new THREE.Mesh(new THREE.RingGeometry(1.55, 1.60, 64), arenaRingMat);
    arenaRing.rotation.x = -Math.PI / 2;
    arenaRing.position.y = -0.008;
    scene.add(arenaRing);

    const outerStadiumRim = new THREE.Mesh(
      new THREE.TorusGeometry(3.6, 0.12, 14, 64),
      new THREE.MeshPhysicalMaterial({
        color: 0x0f172a,
        metalness: 0.88,
        roughness: 0.24,
        envMapIntensity: 1.4,
      })
    );
    outerStadiumRim.rotation.x = Math.PI / 2;
    outerStadiumRim.position.y = 0.06;
    scene.add(outerStadiumRim);

    // Controls: Free Orbit & Zoom (keeps Drag-to-Inspect)
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.065;
    controls.enablePan = false;
    controls.minDistance = 1.45;
    controls.maxDistance = 5.4;
    controls.maxPolarAngle = Math.PI * 0.485;
    controls.target.set(0, 0.28, 0);
    controls.update();

    // Model Container: Optional GLB or Refined Procedural Top (no obscuring floating rings)
    const modelGroup = new THREE.Group();
    scene.add(modelGroup);

    const rig = createBlade3DRig(build);
    rig.windRibbons.forEach((r) => (r.visible = false));
    rig.smearRing.visible = false;
    rig.turbineBlades.forEach((tb) => (tb.visible = false));
    rig.electricArcs.forEach((ea) => (ea.visible = false));
    if (rig.sparkEmbers) rig.sparkEmbers.visible = false;
    modelGroup.add(rig.root);

    let customGlbRoot: THREE.Object3D | null = null;
    if (activeGlbUrl) {
      const loader = new GLTFLoader();
      loader.load(
        resolveAssetUrl(activeGlbUrl),
        (gltf) => {
          rig.root.visible = false;
          const obj = gltf.scene;
          const box = new THREE.Box3().setFromObject(obj);
          const size = box.getSize(new THREE.Vector3());
          const maxDim = Math.max(size.x, size.y, size.z) || 1;
          const scale = 1.85 / maxDim;
          obj.scale.setScalar(scale);
          const scaledBox = new THREE.Box3().setFromObject(obj);
          const center = scaledBox.getCenter(new THREE.Vector3());
          obj.position.set(-center.x, -scaledBox.min.y, -center.z);
          obj.traverse((child) => {
            if ((child as THREE.Mesh).isMesh) {
              child.castShadow = true;
              child.receiveShadow = true;
            }
          });
          customGlbRoot = obj;
          modelGroup.add(obj);
        },
        undefined,
        () => {
          rig.root.visible = true;
        }
      );
    }

    // === SPECIAL MOVE SETPIECES: BLADE-COLORED RUNES, PILLAR, LIGHTNING & BESPOKE BEAST SPIRIT ===
    const groundRuneMat = new THREE.MeshBasicMaterial({
      map: getGroundRuneTexture(theme.runeCss),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const groundRuneMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 2.8), groundRuneMat);
    groundRuneMesh.rotation.x = -Math.PI / 2;
    groundRuneMesh.position.y = -0.002;
    groundRuneMesh.visible = false;
    scene.add(groundRuneMesh);

    const lightPillarMat = new THREE.MeshBasicMaterial({
      color: theme.emissiveHex,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const lightPillar = new THREE.Mesh(
      new THREE.CylinderGeometry(1.15, 1.35, 3.8, 24, 1, true),
      lightPillarMat
    );
    lightPillar.position.y = 1.9;
    lightPillar.visible = false;
    scene.add(lightPillar);

    const specialAuraGroup = new THREE.Group();
    specialAuraGroup.visible = false;
    const auraArcs: THREE.Mesh[] = [];
    for (let a = 0; a < 4; a++) {
      const baseAng = (a / 4) * Math.PI * 2;
      const pts: THREE.Vector3[] = [];
      for (let k = 0; k <= 6; k++) {
        const ang = baseAng + k * 0.22;
        const rad = 1.04 + (k % 2 === 0 ? 0.18 : 0.04);
        pts.push(new THREE.Vector3(Math.cos(ang) * rad, 0.22 + (k % 3) * 0.12, Math.sin(ang) * rad));
      }
      const arc = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.016, 5, false),
        new THREE.MeshBasicMaterial({
          color: a % 2 === 0 ? theme.emissiveHex : theme.secondaryHex,
          transparent: true,
          opacity: 0.88,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      specialAuraGroup.add(arc);
      auraArcs.push(arc);
    }
    scene.add(specialAuraGroup);

    const beastRig = createBeastSpiritRig(build.layerId);
    const beastSpiritGroup = beastRig.group;
    beastSpiritGroup.visible = false;
    scene.add(beastSpiritGroup);

    // === ZERO-ALLOCATION PRE-WARMED PARTICLE, AFTERIMAGE & DECAL POOLS ===
    const TRAIL_PTS = 26;
    const trailHistory = Array.from({ length: TRAIL_PTS }, () => ({ x: 0, y: 0.04, z: 0 }));
    const trailGeo = new THREE.BufferGeometry();
    const trailPositions = new Float32Array(TRAIL_PTS * 2 * 3);
    const trailIndices: number[] = [];
    for (let i = 0; i < TRAIL_PTS - 1; i++) {
      const a = i * 2;
      trailIndices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    trailGeo.setIndex(trailIndices);
    trailGeo.setAttribute("position", new THREE.BufferAttribute(trailPositions, 3));
    const trailMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(layer.emissiveColor),
      transparent: true,
      opacity: 0.56,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const groundTrailMesh = new THREE.Mesh(trailGeo, trailMat);
    groundTrailMesh.frustumCulled = false;
    groundTrailMesh.visible = false;
    scene.add(groundTrailMesh);

    const sparkGeo = new THREE.BoxGeometry(0.032, 0.022, 0.28);
    const sprayGeo = new THREE.DodecahedronGeometry(0.042, 0);
    const chargeGeo = new THREE.OctahedronGeometry(0.045, 0);
    const debrisGeo = new THREE.TetrahedronGeometry(0.065, 0);
    const smokeGeo = new THREE.DodecahedronGeometry(0.14, 0);
    const scorchGeo = new THREE.PlaneGeometry(1.75, 1.75);
    scorchGeo.rotateX(-Math.PI / 2);
    const shockwaveGeo = new THREE.RingGeometry(0.18, 0.42, 48);
    shockwaveGeo.rotateX(-Math.PI / 2);
    const ghostGeo = new THREE.TorusGeometry(0.84, 0.06, 8, 28);
    ghostGeo.rotateX(Math.PI / 2);

    const vfxGroup = new THREE.Group();
    scene.add(vfxGroup);

    const sparkPool: VfxParticle[] = [];
    const sprayPool: VfxParticle[] = [];
    const chargePool: VfxParticle[] = [];
    const debrisPool: VfxParticle[] = [];
    const smokePool: VfxParticle[] = [];
    const scorchPool: VfxParticle[] = [];
    const shockwavePool: VfxParticle[] = [];
    const ghostPool: GhostSlot[] = [];

    const makeParticle = (
      geo: THREE.BufferGeometry,
      additive: boolean,
      hex: number,
      growRate = 0,
      gravityScale = 1,
      spiralInward = false,
      mapTex?: THREE.Texture
    ): VfxParticle => {
      const mesh = new THREE.Mesh(
        geo,
        new THREE.MeshBasicMaterial({
          color: hex,
          map: mapTex ?? null,
          transparent: true,
          opacity: 0.9,
          side: mapTex || geo === shockwaveGeo ? THREE.DoubleSide : THREE.FrontSide,
          blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
          depthWrite: false,
        })
      );
      mesh.visible = false;
      vfxGroup.add(mesh);
      return {
        mesh,
        active: false,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 0.35,
        baseOpacity: 0.9,
        growRate,
        gravityScale,
        spiralInward,
      };
    };

    for (let i = 0; i < TOP_VFX_CONFIG.poolSizes.sparks; i++) {
      sparkPool.push(
        makeParticle(
          sparkGeo,
          true,
          i % 2 === 0 ? theme.sparkHex : theme.emissiveHex
        )
      );
    }
    for (let i = 0; i < TOP_VFX_CONFIG.poolSizes.waterSpray; i++) {
      sprayPool.push(makeParticle(sprayGeo, false, TOP_VFX_CONFIG.colors.waterSpray));
    }
    for (let i = 0; i < TOP_VFX_CONFIG.poolSizes.inwardCharge; i++) {
      chargePool.push(makeParticle(chargeGeo, true, theme.emissiveHex, 0, 0, true));
    }
    for (let i = 0; i < TOP_VFX_CONFIG.poolSizes.debrisShards; i++) {
      debrisPool.push(makeParticle(debrisGeo, false, 0x94a3b8, 0, 1.4));
    }
    for (let i = 0; i < TOP_VFX_CONFIG.poolSizes.smokePuffs; i++) {
      smokePool.push(makeParticle(smokeGeo, false, TOP_VFX_CONFIG.colors.smokeTint, 2.2, -0.15));
    }
    const crackTex = getGroundCrackTexture(theme.crackPrimaryCss, theme.crackSecondaryCss);
    for (let i = 0; i < TOP_VFX_CONFIG.poolSizes.scorchDecals; i++) {
      scorchPool.push(makeParticle(scorchGeo, true, 0xffffff, 0.12, 0, false, crackTex));
    }
    for (let i = 0; i < 4; i++) {
      shockwavePool.push(makeParticle(shockwaveGeo, true, theme.emissiveHex, 16, 0));
    }
    for (let i = 0; i < TOP_VFX_CONFIG.poolSizes.ghostAfterimages; i++) {
      const gMesh = new THREE.Mesh(
        ghostGeo,
        new THREE.MeshBasicMaterial({
          color: theme.emissiveHex,
          transparent: true,
          opacity: 0.45,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      gMesh.visible = false;
      vfxGroup.add(gMesh);
      ghostPool.push({ mesh: gMesh, active: false, life: 0, maxLife: 0.22 });
    }

    const alloc = (pool: VfxParticle[]): VfxParticle =>
      pool.find((p) => !p.active) ?? pool[0];

    const spawnBurst = (cx: number, cz: number, intensity = 1, isSpecialImpact = false) => {
      const sparkCount = Math.round((isSpecialImpact ? 26 : 10) * intensity);
      for (let i = 0; i < sparkCount; i++) {
        const slot = alloc(sparkPool);
        slot.active = true;
        slot.mesh.visible = true;
        const a = Math.random() * Math.PI * 2;
        const spd = (isSpecialImpact ? 6.4 : 4.2) * (0.6 + Math.random() * 0.9);
        slot.mesh.position.set(cx + Math.cos(a) * 0.35, 0.20, cz + Math.sin(a) * 0.35);
        slot.mesh.rotation.set(0, -a, 0);
        slot.mesh.scale.setScalar(1);
        (slot.mesh.material as THREE.MeshBasicMaterial).color.setHex(
          i % 2 === 0 ? theme.emissiveHex : theme.secondaryHex
        );
        slot.vx = Math.cos(a) * spd;
        slot.vy = 2.0 + Math.random() * 3.8;
        slot.vz = Math.sin(a) * spd;
        slot.life = 0;
        slot.maxLife = isSpecialImpact ? 0.55 : 0.32;
        slot.baseOpacity = 0.95;
      }

      const sprayCount = isSpecialImpact ? 12 : 7;
      for (let i = 0; i < sprayCount; i++) {
        const slot = alloc(sprayPool);
        slot.active = true;
        slot.mesh.visible = true;
        const a = Math.random() * Math.PI * 2;
        const spd = (2.2 + Math.random() * 3.0) * intensity;
        slot.mesh.position.set(cx, 0.04, cz);
        slot.mesh.scale.setScalar(0.8 + Math.random() * 0.6);
        slot.vx = Math.cos(a) * spd;
        slot.vy = 0.9 + Math.random() * 1.6;
        slot.vz = Math.sin(a) * spd;
        slot.life = 0;
        slot.maxLife = 0.38;
        slot.baseOpacity = 0.50;
      }

      if (isSpecialImpact) {
        const wave = alloc(shockwavePool);
        wave.active = true;
        wave.mesh.visible = true;
        wave.mesh.position.set(cx, 0.04, cz);
        wave.mesh.scale.setScalar(1);
        wave.vx = 0;
        wave.vy = 0;
        wave.vz = 0;
        wave.life = 0;
        wave.maxLife = 0.45;
        wave.baseOpacity = 0.95;

        const sc = alloc(scorchPool);
        sc.active = true;
        sc.mesh.visible = true;
        sc.mesh.position.set(cx, -0.001, cz);
        sc.mesh.rotation.set(0, Math.random() * Math.PI * 2, 0);
        sc.mesh.scale.setScalar(1.0);
        sc.vx = 0;
        sc.vy = 0;
        sc.vz = 0;
        sc.life = 0;
        sc.maxLife = TOP_VFX_CONFIG.intensities.scorchFadeSec;
        sc.baseOpacity = 0.85;

        for (let d = 0; d < 12; d++) {
          const db = alloc(debrisPool);
          db.active = true;
          db.mesh.visible = true;
          const a = Math.random() * Math.PI * 2;
          const spd = 2.6 + Math.random() * 4.0;
          db.mesh.position.set(cx, 0.14, cz);
          db.mesh.rotation.set(Math.random() * 3, Math.random() * 3, 0);
          db.mesh.scale.setScalar(0.85 + Math.random() * 0.55);
          db.vx = Math.cos(a) * spd;
          db.vy = 2.6 + Math.random() * 3.4;
          db.vz = Math.sin(a) * spd;
          db.life = 0;
          db.maxLife = 0.72;
          db.baseOpacity = 0.92;
        }

        for (let sm = 0; sm < 10; sm++) {
          const sp = alloc(smokePool);
          sp.active = true;
          sp.mesh.visible = true;
          const a = Math.random() * Math.PI * 2;
          const spd = 0.8 + Math.random() * 1.4;
          sp.mesh.position.set(cx + Math.cos(a) * 0.3, 0.08, cz + Math.sin(a) * 0.3);
          sp.mesh.scale.setScalar(1.0);
          sp.vx = Math.cos(a) * spd;
          sp.vy = 0.45 + Math.random() * 0.55;
          sp.vz = Math.sin(a) * spd;
          sp.life = 0;
          sp.maxLife = 1.1;
          sp.baseOpacity = 0.34;
        }
      }
    };

    let battleTime = 0;
    let battleStamina = 1.0;
    let shakeTimer = 0;
    let shakePeak = 0.1;
    let dashTimer = 0;
    let dashAngle = 0;
    let ghostCooldown = 0;
    let specialTimer = 0;
    let specialHitStopLeft = 0;
    let specialImpactFired = false;
    let flashTimer = 0;
    let chromaticTimer = 0;
    let radialDistortTimer = 0;
    let prevMode: ViewerMode = modeRef.current;
    let hudTimer = 0;
    let sprayCooldown = 0;
    let chargeCooldown = 0;
    let prevLowQuality = lowQualityRef.current;

    triggerDashRef.current = () => {
      if (modeRef.current !== "battle") {
        setMode("battle");
        modeRef.current = "battle";
      }
      if (specialTimer > 0) return;
      dashTimer = TOP_VFX_CONFIG.timings.dashTotalSec;
      dashAngle = Math.atan2(modelGroup.position.z, modelGroup.position.x) + Math.PI * 0.65;
      battleStamina = Math.max(0.16, battleStamina - 0.05);
    };

    triggerSpecialRef.current = () => {
      if (modeRef.current !== "battle") {
        setMode("battle");
        modeRef.current = "battle";
      }
      dashTimer = 0;
      specialTimer = TOP_VFX_CONFIG.timings.specialTotalSec;
      specialHitStopLeft = 0;
      specialImpactFired = false;
      battleStamina = Math.max(0.22, battleStamina - 0.08);
    };

    const onResize = () => {
      if (!el) return;
      const nw = el.clientWidth || 320;
      const nh = el.clientHeight || 256;
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
      composer.setSize(nw, nh);
      bloomPass.resolution.set(nw, nh);
    };
    window.addEventListener("resize", onResize);

    let animId = 0;
    let last = performance.now();
    const spinSign = build.spinDirection === "cw" ? -1 : 1;
    const chaseOffset = new THREE.Vector3();
    const camForward = new THREE.Vector3();

    const loop = (now: number) => {
      animId = requestAnimationFrame(loop);
      const rawDt = Math.min(0.05, (now - last) / 1000);
      last = now;

      // 80ms Hit-Stop freeze during Special impact
      let simDt = rawDt;
      if (specialHitStopLeft > 0) {
        specialHitStopLeft = Math.max(0, specialHitStopLeft - rawDt);
        simDt = 0;
      }

      if (lowQualityRef.current !== prevLowQuality) {
        prevLowQuality = lowQualityRef.current;
        const lq = prevLowQuality;
        reflector.visible = !lq;
        wetFloorMat.transparent = !lq;
        wetFloorMat.opacity = lq ? 1.0 : 0.72;
        wetFloorMat.needsUpdate = true;
        bloomPass.enabled = !lq;
        renderer.setPixelRatio(lq ? 1 : Math.min(window.devicePixelRatio, 2));
      }

      const reduceFx = reduceMotionRef.current;
      const activeMode = modeRef.current;
      if (activeMode !== prevMode) {
        prevMode = activeMode;
        if (activeMode === "battle") {
          battleTime = 0;
          battleStamina = 1.0;
          dashTimer = 0;
          specialTimer = 0;
          specialHitStopLeft = 0;
          camera.fov = TOP_VFX_CONFIG.camera.battleBaseFov;
          camera.updateProjectionMatrix();
          trailHistory.forEach((pt) => {
            pt.x = 0;
            pt.y = 0.04;
            pt.z = 0;
          });
          groundTrailMesh.visible = true;
          spawnBurst(0, 0, 1.0, false);
        } else {
          dashTimer = 0;
          specialTimer = 0;
          specialHitStopLeft = 0;
          groundTrailMesh.visible = false;
          groundRuneMesh.visible = false;
          lightPillar.visible = false;
          specialAuraGroup.visible = false;
          beastSpiritGroup.visible = false;
          if (dimOverlayRef.current) dimOverlayRef.current.style.opacity = "0";
          if (flashOverlayRef.current) flashOverlayRef.current.style.opacity = "0";
          modelGroup.position.set(0, 0, 0);
          modelGroup.rotation.set(0, 0, 0);
          camera.fov = TOP_VFX_CONFIG.camera.inspectFov;
          camera.updateProjectionMatrix();
          controls.target.set(0, 0.28, 0);
          camera.position.set(1.55, 1.38, 2.25);
          controls.update();
        }
      }

      let liveRpm = 360;
      let desiredFov: number =
        activeMode === "inspect"
          ? TOP_VFX_CONFIG.camera.inspectFov
          : TOP_VFX_CONFIG.camera.battleBaseFov;

      if (activeMode === "inspect") {
        const spinDelta = spinSign * rawDt * 1.6;
        if (customGlbRoot) customGlbRoot.rotation.y += spinDelta;
        else rig.spinner.rotation.y += spinDelta;
      } else {
        battleTime += simDt;
        battleStamina = Math.max(0.16, battleStamina - simDt * 0.018);
        liveRpm = Math.round(stats.maxRpm * battleStamina);

        const spinSpeedRad = (18 + 34 * battleStamina) * (dashTimer > 0 || specialTimer > 0 ? 1.35 : 1.0);
        const spinDelta = spinSign * simDt * spinSpeedRad;
        if (customGlbRoot) customGlbRoot.rotation.y += spinDelta;
        else rig.spinner.rotation.y += spinDelta;

        let bx = Math.cos(battleTime * 2.8 * spinSign) * (0.64 + Math.sin(battleTime * 1.35) * 0.20);
        let bz = Math.sin(battleTime * 2.8 * spinSign) * (0.64 + Math.sin(battleTime * 1.35) * 0.20);
        let specDim = 0;

        // === DASH SEQUENCE (0.4 s) ===
        if (dashTimer > 0) {
          dashTimer = Math.max(0, dashTimer - rawDt);
          const elapsed = TOP_VFX_CONFIG.timings.dashTotalSec - dashTimer;
          const { dashWindUpSec, dashStrikeSec } = TOP_VFX_CONFIG.timings;

          if (elapsed < dashWindUpSec) {
            // Brief coil wind-up
            desiredFov = 56;
            const c = alloc(chargePool);
            c.active = true;
            c.mesh.visible = true;
            const ca = Math.random() * Math.PI * 2;
            c.mesh.position.set(bx + Math.cos(ca) * 1.25, 0.25, bz + Math.sin(ca) * 1.25);
            c.life = 0;
            c.maxLife = 0.22;
            c.baseOpacity = 0.85;
          } else if (elapsed < dashWindUpSec + dashStrikeSec) {
            // Fast explosive strike + FOV kick 60 -> 75 + Afterimages + Floor Sparks + Water Spray Wake
            const tStrike = (elapsed - dashWindUpSec) / dashStrikeSec;
            bx += Math.cos(dashAngle) * Math.sin(tStrike * Math.PI) * 1.35;
            bz += Math.sin(dashAngle) * Math.sin(tStrike * Math.PI) * 1.35;
            desiredFov = TOP_VFX_CONFIG.camera.dashKickFov;
            if (!reduceFx) chromaticTimer = Math.max(chromaticTimer, 0.14);

            ghostCooldown -= rawDt;
            if (ghostCooldown <= 0) {
              ghostCooldown = 0.045;
              const g = ghostPool.find((s) => !s.active) ?? ghostPool[0];
              g.active = true;
              g.mesh.visible = true;
              g.mesh.position.set(bx, 0.34, bz);
              g.life = 0;
              g.maxLife = 0.20;
            }
            const sp = alloc(sparkPool);
            sp.active = true;
            sp.mesh.visible = true;
            const sa = dashAngle + Math.PI + (Math.random() - 0.5) * 0.7;
            sp.mesh.position.set(bx, 0.08, bz);
            sp.mesh.rotation.set(0, -sa, 0);
            sp.vx = Math.cos(sa) * 5.2;
            sp.vy = 1.4 + Math.random() * 1.8;
            sp.vz = Math.sin(sa) * 5.2;
            sp.life = 0;
            sp.maxLife = 0.26;
            sp.baseOpacity = 0.92;
          } else {
            // Dash aftermath spark scatter
            if (dashTimer + rawDt >= TOP_VFX_CONFIG.timings.dashAftermathSec && dashTimer < TOP_VFX_CONFIG.timings.dashAftermathSec) {
              spawnBurst(bx, bz, 1.0, false);
              if (!reduceFx) {
                shakeTimer = 0.12;
                shakePeak = TOP_VFX_CONFIG.camera.dashShakeIntensity;
              }
            }
          }
        }

        // === SPECIAL SEQUENCE (2.5 s) ===
        if (specialTimer > 0) {
          specialTimer = Math.max(0, specialTimer - (specialHitStopLeft > 0 ? 0 : rawDt));
          const elapsed = TOP_VFX_CONFIG.timings.specialTotalSec - specialTimer;
          const { specialWindUpSec, specialChargeSec } = TOP_VFX_CONFIG.timings;

          if (elapsed < specialWindUpSec) {
            // Stage 1: Wind-up (0 - 1.05s) — Screen dims, camera orbits & pushes in, ground runes glow, inward spiral particles, cyan lightning aura & Horned Beast Spirit rises
            const p = elapsed / specialWindUpSec;
            bx *= 1 - p * 0.85;
            bz *= 1 - p * 0.85;
            specDim = TOP_VFX_CONFIG.intensities.specialDimOpacity * Math.min(1, p * 1.4);
            desiredFov = THREE.MathUtils.lerp(
              TOP_VFX_CONFIG.camera.battleBaseFov,
              TOP_VFX_CONFIG.camera.specialPushFov,
              p
            );

            groundRuneMesh.visible = true;
            groundRuneMesh.position.set(bx, -0.002, bz);
            groundRuneMesh.rotation.z += rawDt * 1.8;
            groundRuneMat.opacity = Math.min(0.82, p * 1.1);

            lightPillar.visible = true;
            lightPillar.position.set(bx, 1.9, bz);
            lightPillarMat.opacity = 0.08 + p * 0.10;

            specialAuraGroup.visible = true;
            specialAuraGroup.position.set(bx, 0, bz);
            auraArcs.forEach((arc, idx) => {
              arc.rotation.y += rawDt * 7.5 * (idx % 2 === 0 ? 1 : -1);
              (arc.material as THREE.MeshBasicMaterial).opacity =
                (0.45 + p * 0.45) * Math.abs(Math.sin(now * 0.025 + idx));
            });

            // Bespoke Blade Beast Spirit rises behind/above top + unique Special VFX ring/vortex animation!
            camera.getWorldDirection(camForward);
            camForward.y = 0;
            camForward.normalize();
            beastSpiritGroup.visible = true;
            beastSpiritGroup.scale.setScalar(0.76);
            beastSpiritGroup.position.set(
              bx + camForward.x * 0.48,
              0.62 + p * 0.54,
              bz + camForward.z * 0.48
            );
            beastSpiritGroup.lookAt(camera.position.x, beastSpiritGroup.position.y, camera.position.z);
            beastRig.updateAnimation(elapsed, rawDt, Math.min(1, p * 1.25));

            // Inward-spiralling charge particles
            chargeCooldown -= rawDt;
            if (chargeCooldown <= 0) {
              chargeCooldown = 0.032;
              const cp = alloc(chargePool);
              cp.active = true;
              cp.mesh.visible = true;
              const ca = Math.random() * Math.PI * 2;
              const cr = 1.55 + Math.random() * 0.45;
              cp.mesh.position.set(bx + Math.cos(ca) * cr, 0.2 + Math.random() * 0.6, bz + Math.sin(ca) * cr);
              cp.life = 0;
              cp.maxLife = 0.36;
              cp.baseOpacity = 0.92;
            }
          } else if (elapsed < specialWindUpSec + specialChargeSec) {
            // Stage 2: Charge & Surge (1.05 - 1.40s)
            const tCh = (elapsed - specialWindUpSec) / specialChargeSec;
            specDim = TOP_VFX_CONFIG.intensities.specialDimOpacity;
            desiredFov = THREE.MathUtils.lerp(52, 68, tCh);
            bx = Math.sin(tCh * Math.PI) * 1.25;
            bz = Math.cos(tCh * Math.PI) * 0.55;
            specialAuraGroup.position.set(bx, 0, bz);
            groundRuneMesh.position.set(bx, -0.002, bz);
            lightPillar.position.set(bx, 1.9, bz);
            camera.getWorldDirection(camForward);
            camForward.y = 0;
            camForward.normalize();
            beastSpiritGroup.position.set(
              bx + camForward.x * 0.35,
              1.16 - tCh * 0.32,
              bz + camForward.z * 0.35
            );
            beastRig.updateAnimation(elapsed, rawDt, 1.0);
          } else {
            // Stage 3: Impact (80ms Hit-Stop!) & Stage 4: Aftermath (1.40 - 2.50s)
            const tAfter = Math.min(1, (elapsed - (specialWindUpSec + specialChargeSec)) / TOP_VFX_CONFIG.timings.specialAftermathSec);
            if (!specialImpactFired) {
              specialImpactFired = true;
              specialHitStopLeft = TOP_VFX_CONFIG.timings.specialHitStopSec; // 80ms crisp hit-stop
              spawnBurst(bx, bz, 1.35, true);
              if (!reduceFx) {
                flashTimer = 0.14;
                chromaticTimer = 0.28;
                radialDistortTimer = 0.38;
                shakeTimer = 0.28;
                shakePeak = TOP_VFX_CONFIG.camera.specialShakeIntensity;
              }
            }
            specDim = TOP_VFX_CONFIG.intensities.specialDimOpacity * Math.max(0, 1 - tAfter * 1.5);
            groundRuneMat.opacity = Math.max(0, 0.75 * (1 - tAfter * 1.8));
            lightPillarMat.opacity = Math.max(0, 0.18 * (1 - tAfter * 2.1));
            beastSpiritGroup.position.y += rawDt * 0.45;
            beastRig.updateAnimation(elapsed, rawDt, Math.max(0, 1 - tAfter * 1.55));
            specialAuraGroup.visible = tAfter < 0.35;
            if (tAfter > 0.7) {
              groundRuneMesh.visible = false;
              lightPillar.visible = false;
              beastSpiritGroup.visible = false;
            }
          }
        } else {
          groundRuneMesh.visible = false;
          lightPillar.visible = false;
          specialAuraGroup.visible = false;
          beastSpiritGroup.visible = false;
        }

        if (dimOverlayRef.current) {
          dimOverlayRef.current.style.opacity = specDim.toFixed(3);
        }

        modelGroup.position.set(bx, 0.015, bz);
        const wobbleAmt = 0.042 + (1 - battleStamina) * 0.085;
        modelGroup.rotation.set(
          Math.sin(battleTime * 15) * wobbleAmt,
          0,
          Math.cos(battleTime * 15) * wobbleAmt
        );

        // Continuous wet floor tip water spray wake during Battle
        sprayCooldown -= simDt;
        if (sprayCooldown <= 0 && simDt > 0) {
          sprayCooldown = dashTimer > 0 ? 0.025 : 0.06;
          const sp = alloc(sprayPool);
          sp.active = true;
          sp.mesh.visible = true;
          const sa = battleTime * 2.8 * spinSign + Math.PI + (Math.random() - 0.5) * 0.9;
          sp.mesh.position.set(bx, 0.03, bz);
          sp.mesh.scale.setScalar(0.65 + Math.random() * 0.45);
          sp.vx = Math.cos(sa) * (1.8 + Math.random() * 1.4);
          sp.vy = 0.55 + Math.random() * 0.9;
          sp.vz = Math.sin(sa) * (1.8 + Math.random() * 1.4);
          sp.life = 0;
          sp.maxLife = 0.32;
          sp.baseOpacity = 0.44;
        }

        // Ribbon motion trail behind tip
        if (Math.hypot(bx - trailHistory[0].x, bz - trailHistory[0].z) > 0.04) {
          trailHistory.unshift({ x: bx, y: 0.04, z: bz });
          if (trailHistory.length > TRAIL_PTS) trailHistory.pop();
        }
        const posArr = (trailGeo.attributes.position as THREE.BufferAttribute).array as Float32Array;
        for (let i = 0; i < TRAIL_PTS; i++) {
          const pt = trailHistory[i] ?? trailHistory[trailHistory.length - 1];
          const nxPt = trailHistory[Math.min(trailHistory.length - 1, i + 1)] ?? pt;
          let tx = nxPt.x - pt.x;
          let tz = nxPt.z - pt.z;
          const tLen = Math.hypot(tx, tz) || 1;
          tx /= tLen;
          tz /= tLen;
          const hw = (1 - i / TRAIL_PTS) * (dashTimer > 0 || specialTimer > 0 ? 0.24 : 0.17);
          const idx6 = i * 6;
          posArr[idx6] = pt.x + -tz * hw;
          posArr[idx6 + 1] = pt.y;
          posArr[idx6 + 2] = pt.z + tx * hw;
          posArr[idx6 + 3] = pt.x - -tz * hw;
          posArr[idx6 + 4] = pt.y;
          posArr[idx6 + 5] = pt.z - tx * hw;
        }
        trailGeo.attributes.position.needsUpdate = true;

        // Cinematic Chase / Special Orbit Camera + Smooth FOV Kick
        const isSpecialWindup =
          specialTimer > 0 &&
          TOP_VFX_CONFIG.timings.specialTotalSec - specialTimer < TOP_VFX_CONFIG.timings.specialWindUpSec;
        controls.target.lerp(
          new THREE.Vector3(bx, isSpecialWindup ? 0.56 : 0.28, bz),
          1 - Math.exp(-8 * rawDt)
        );
        if (isSpecialWindup) {
          const spAngle = (TOP_VFX_CONFIG.timings.specialTotalSec - specialTimer) * 1.45;
          chaseOffset.set(bx + Math.cos(spAngle) * 2.75, 1.24, bz + Math.sin(spAngle) * 2.75);
        } else {
          const chaseAngle = battleTime * 2.8 * spinSign - spinSign * 0.68;
          chaseOffset.set(bx + Math.cos(chaseAngle) * 2.15, 0.78, bz + Math.sin(chaseAngle) * 2.15);
        }
        camera.position.lerp(chaseOffset, 1 - Math.exp(-4.2 * rawDt));

        if (!reduceFx && shakeTimer > 0) {
          shakeTimer = Math.max(0, shakeTimer - rawDt);
          const s = (shakeTimer / 0.28) * shakePeak;
          camera.position.x += (Math.random() - 0.5) * s;
          camera.position.y += (Math.random() - 0.5) * s;
        }
      }

      // Smooth FOV transitions (including 60 -> 75 Dash kick!)
      if (Math.abs(camera.fov - desiredFov) > 0.05) {
        camera.fov += (desiredFov - camera.fov) * (1 - Math.exp(-12 * rawDt));
        camera.updateProjectionMatrix();
      }

      // Screen Flash & Radial / Chromatic post shader uniforms (gated cleanly by reduceFlashingAndShake!)
      if (flashTimer > 0) flashTimer = Math.max(0, flashTimer - rawDt);
      if (flashOverlayRef.current) {
        flashOverlayRef.current.style.opacity =
          !reduceFx && flashTimer > 0
            ? ((flashTimer / 0.14) * TOP_VFX_CONFIG.intensities.flashOpacity).toFixed(3)
            : "0";
      }

      if (chromaticTimer > 0) chromaticTimer = Math.max(0, chromaticTimer - rawDt);
      if (radialDistortTimer > 0) radialDistortTimer = Math.max(0, radialDistortTimer - rawDt);
      impactPostPass.uniforms["uChromatic"].value =
        !reduceFx && chromaticTimer > 0
          ? (chromaticTimer / 0.28) * TOP_VFX_CONFIG.intensities.chromaticOffset
          : 0;
      impactPostPass.uniforms["uRadialDistort"].value =
        !reduceFx && radialDistortTimer > 0
          ? (radialDistortTimer / 0.38) * TOP_VFX_CONFIG.intensities.radialDistortionStrength
          : 0;

      // Update pooled particles & ghost afterimages
      for (const g of ghostPool) {
        if (!g.active) continue;
        g.life += rawDt;
        if (g.life >= g.maxLife) {
          g.active = false;
          g.mesh.visible = false;
          continue;
        }
        (g.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(
          0,
          0.42 * (1 - g.life / g.maxLife)
        );
      }

      for (const pool of [sparkPool, sprayPool, chargePool, debrisPool, smokePool, scorchPool, shockwavePool]) {
        for (let i = 0; i < pool.length; i++) {
          const p = pool[i];
          if (!p.active) continue;
          const pDt = p.spiralInward ? rawDt : simDt || rawDt * 0.2;
          p.life += pDt;
          if (p.life >= p.maxLife) {
            p.active = false;
            p.mesh.visible = false;
            continue;
          }
          if (p.spiralInward) {
            const dx = modelGroup.position.x - p.mesh.position.x;
            const dz = modelGroup.position.z - p.mesh.position.z;
            p.mesh.position.x += (dx * 5.2 - dz * 3.5) * pDt;
            p.mesh.position.z += (dz * 5.2 + dx * 3.5) * pDt;
            p.mesh.position.y += (0.4 - p.mesh.position.y) * 3.5 * pDt;
          } else {
            p.vy -= 9.5 * p.gravityScale * pDt;
            p.mesh.position.x += p.vx * pDt;
            p.mesh.position.y += p.vy * pDt;
            p.mesh.position.z += p.vz * pDt;
            if (p.gravityScale > 0 && p.mesh.position.y < 0.02) {
              p.mesh.position.y = 0.02;
              p.vy = Math.abs(p.vy) * 0.35;
            }
          }
          if (p.growRate > 0) {
            const sc = 1 + p.life * p.growRate;
            p.mesh.scale.setScalar(sc);
          }
          (p.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(
            0,
            p.baseOpacity * (1 - p.life / p.maxLife)
          );
        }
      }

      // Throttled corner HUD updates (~15Hz)
      hudTimer += rawDt;
      if (hudTimer >= 0.065) {
        hudTimer = 0;
        const pct = activeMode === "inspect" ? 100 : Math.round(battleStamina * 100);
        if (rpmTextRef.current) rpmTextRef.current.textContent = `${liveRpm}`;
        if (staminaTextRef.current) staminaTextRef.current.textContent = `${pct}%`;
        if (staminaBarRef.current) {
          staminaBarRef.current.style.width = `${pct}%`;
          staminaBarRef.current.style.backgroundColor =
            pct < 35 ? "#f43f5e" : activeMode === "battle" ? "#22d3ee" : "#34d399";
        }
      }

      controls.update();
      if (lowQualityRef.current) {
        renderer.render(scene, camera);
      } else {
        composer.render();
      }
    };
    animId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener("resize", onResize);
      controls.dispose();
      floorGeo.dispose();
      wetFloorMat.dispose();
      arenaRingMat.dispose();
      arenaRing.geometry.dispose();
      outerStadiumRim.geometry.dispose();
      (outerStadiumRim.material as THREE.Material).dispose();
      groundRuneMesh.geometry.dispose();
      groundRuneMat.dispose();
      lightPillar.geometry.dispose();
      lightPillarMat.dispose();
      auraArcs.forEach((a) => {
        a.geometry.dispose();
        (a.material as THREE.Material).dispose();
      });
      beastRig.dispose();
      trailGeo.dispose();
      trailMat.dispose();
      sparkGeo.dispose();
      sprayGeo.dispose();
      chargeGeo.dispose();
      debrisGeo.dispose();
      smokeGeo.dispose();
      scorchGeo.dispose();
      shockwaveGeo.dispose();
      ghostGeo.dispose();
      [...sparkPool, ...sprayPool, ...chargePool, ...debrisPool, ...smokePool, ...scorchPool, ...shockwavePool].forEach(
        (p) => (p.mesh.material as THREE.Material).dispose()
      );
      ghostPool.forEach((g) => (g.mesh.material as THREE.Material).dispose());
      reflector.dispose();
      rig.dispose();
      impactPostPass.dispose();
      composer.dispose();
      renderer.dispose();
    };
  }, [build, activeGlbUrl]);

  const handleGlbFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    setUploadedGlbUrl(url);
  };

  return (
    <div
      className={`relative w-full ${heightClass} rounded-xl bg-[#040813] border border-cyan-500/30 overflow-hidden shadow-inner`}
    >
      <div
        ref={containerRef}
        onDoubleClick={() => triggerDashRef.current()}
        className="w-full h-full cursor-grab active:cursor-grabbing"
      />

      {/* Special Wind-Up Screen Dim Overlay (keeps center model crisp!) */}
      <div
        ref={dimOverlayRef}
        className="pointer-events-none absolute inset-0 bg-slate-950 transition-opacity duration-100"
        style={{
          opacity: 0,
          maskImage: "radial-gradient(circle, transparent 22%, black 75%)",
          WebkitMaskImage: "radial-gradient(circle, transparent 22%, black 75%)",
        }}
      />

      {/* Brief White Impact Flash Overlay (disabled by Reduce Flashing & Shake) */}
      <div
        ref={flashOverlayRef}
        className="pointer-events-none absolute inset-0 bg-white"
        style={{ opacity: 0 }}
      />

      {/* Compact Corner HUD Panel: RPM, Stamina Bar, Mode Toggle, Dash & Special */}
      <div className="pointer-events-auto absolute top-2 left-2 rounded-lg bg-slate-950/88 border border-slate-700/80 px-2.5 py-2 backdrop-blur-sm shadow-lg min-w-[162px]">
        <div className="flex items-center justify-between gap-1.5 mb-1.5">
          <div className="flex rounded bg-slate-900 p-0.5 border border-slate-800 text-[9px] font-display font-bold uppercase">
            <button
              type="button"
              onClick={() => setMode("inspect")}
              className={`px-1.5 py-0.5 rounded cursor-pointer transition ${
                mode === "inspect" ? "bg-cyan-400 text-slate-950" : "text-slate-400 hover:text-white"
              }`}
            >
              Inspect
            </button>
            <button
              type="button"
              onClick={() => setMode("battle")}
              className={`px-1.5 py-0.5 rounded cursor-pointer transition ${
                mode === "battle" ? "bg-amber-400 text-slate-950" : "text-slate-400 hover:text-white"
              }`}
            >
              Battle
            </button>
          </div>
        </div>

        <div className="flex items-baseline justify-between text-[10px] mb-1">
          <span className="text-slate-400 uppercase font-semibold tracking-wider">RPM</span>
          <span ref={rpmTextRef} className="font-mono-tech font-bold text-cyan-300 text-xs">
            360
          </span>
        </div>

        <div className="mb-2">
          <div className="flex justify-between text-[9px] text-slate-400 mb-0.5">
            <span>STAMINA</span>
            <span ref={staminaTextRef} className="font-mono-tech text-emerald-300 font-bold">
              100%
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
            <div
              ref={staminaBarRef}
              className="h-full transition-[width] duration-75"
              style={{ width: "100%", backgroundColor: "#34d399" }}
            />
          </div>
        </div>

        {/* Dash (0.4s) & Special (2.5s) Triggers */}
        <div className="grid grid-cols-2 gap-1">
          <button
            type="button"
            onClick={() => triggerDashRef.current()}
            className="px-1.5 py-1 rounded bg-sky-500/20 hover:bg-sky-400/35 border border-sky-400/50 text-sky-200 text-[9px] font-display font-bold uppercase cursor-pointer transition"
          >
            Dash
          </button>
          <button
            type="button"
            onClick={() => triggerSpecialRef.current()}
            className="px-1.5 py-1 rounded bg-cyan-400/25 hover:bg-cyan-400/40 border border-cyan-300/60 text-cyan-100 text-[9px] font-display font-black uppercase cursor-pointer transition"
          >
            Special
          </button>
        </div>
      </div>

      {/* Top-Right Accessibility, Low-Quality & Optional GLB Controls */}
      <div className="pointer-events-auto absolute top-2 right-2 flex flex-wrap items-center justify-end gap-1.5 max-w-[230px]">
        <button
          type="button"
          onClick={() => setReduceMotion((v) => !v)}
          title="Disable white flashes, chromatic aberration, radial distortion, and camera shake"
          className={`px-2 py-1 rounded-md border text-[9px] font-display font-bold uppercase tracking-wider cursor-pointer transition ${
            reduceMotion
              ? "bg-emerald-400/20 border-emerald-400 text-emerald-200"
              : "bg-slate-950/85 border-slate-700 text-slate-300 hover:border-cyan-400/60"
          }`}
        >
          {reduceMotion ? "Reduce Flash: ON" : "Reduce Flash: OFF"}
        </button>

        <button
          type="button"
          onClick={() => setLowQuality((v) => !v)}
          title="Disable floor reflections and bloom for 60 FPS on lower-power GPUs"
          className={`px-2 py-1 rounded-md border text-[9px] font-display font-bold uppercase tracking-wider cursor-pointer transition ${
            lowQuality
              ? "bg-amber-400/20 border-amber-400 text-amber-200"
              : "bg-slate-950/85 border-slate-700 text-slate-300 hover:border-cyan-400/60"
          }`}
        >
          {lowQuality ? "Low Quality: ON" : "Low Quality: OFF"}
        </button>

        <input
          ref={fileInputRef}
          type="file"
          accept=".glb,.gltf"
          onChange={handleGlbFile}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          title="Load custom .GLB 3D spinning top model"
          className="px-2 py-1 rounded-md bg-slate-950/85 border border-slate-700 hover:border-cyan-400 text-cyan-300 text-[9px] font-display font-bold uppercase tracking-wider cursor-pointer transition"
        >
          GLB
        </button>
      </div>

      <div className="pointer-events-none absolute bottom-2 right-3 text-[10px] text-slate-300/75 uppercase tracking-wider font-semibold">
        {mode === "inspect" ? "Drag to orbit · Scroll to zoom" : "Battle Cam · Dash / Special Ready"}
      </div>
    </div>
  );
};
