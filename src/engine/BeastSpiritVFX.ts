import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import { SpecialMoveType } from "@/types/game";
import { getLayerById } from "@/data/partsCatalog";
import { getBrushedMetalTexture, getSteelNormalMap } from "@/engine/ArenaEnvironment";
import { resolveAssetUrl } from "@/config/assets";

const beastGltfCache = new Map<string, Promise<GLTF | null>>();
function loadBeastGltf(url: string): Promise<GLTF | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  const resolved = resolveAssetUrl(url);
  let p = beastGltfCache.get(resolved);
  if (!p) {
    const loader = new GLTFLoader();
    p = loader.loadAsync(resolved).catch(() => null);
    beastGltfCache.set(resolved, p);
  }
  return p;
}

const BEAST_GLB_BY_LAYER: Record<string, string> = {
  inferno_drake: "/assets/models/inferno-drake-beast.glb",
  aegis_leviathan: "/assets/models/aegis-leviathan-beast.glb",
  vortex_garuda: "/assets/models/vortex-garuda-beast.glb",
  chronos_valkyrie: "/assets/models/chronos-prism-beast.glb",
  raijin_fang: "/assets/models/raijin-fang-beast.glb",
  eclipse_scythe: "/assets/models/eclipse-scythe-beast.glb",
  vulcan_torq: "/assets/models/vulcan-torq-beast.glb",
};

const BEAST_GLB_BY_SPECIAL: Record<string, string> = {
  inferno_overdrive: "/assets/models/inferno-drake-beast.glb",
  aegis_fortress: "/assets/models/aegis-leviathan-beast.glb",
  vortex_cyclone: "/assets/models/vortex-garuda-beast.glb",
  chronos_equilibrium: "/assets/models/chronos-prism-beast.glb",
  thunder_uppercut: "/assets/models/raijin-fang-beast.glb",
  void_drain: "/assets/models/eclipse-scythe-beast.glb",
  molten_eruption: "/assets/models/vulcan-torq-beast.glb",
  vulcan_beast: "/assets/models/vulcan-torq-beast.glb",
};

/** Preloads beast GLB models upfront (scoped to active match IDs when provided) so shaders compile before combat starts. */
export function preloadAllBeastModels(layerIds?: string[]): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  const urls =
    layerIds && layerIds.length > 0
      ? Array.from(
          new Set(
            layerIds
              .map((id) => {
                const l = getLayerById(id);
                return l.specialType === "molten_eruption"
                  ? BEAST_GLB_BY_SPECIAL.vulcan_beast
                  : BEAST_GLB_BY_LAYER[id] ?? BEAST_GLB_BY_SPECIAL[l.specialType];
              })
              .filter(Boolean)
          )
        )
      : Array.from(new Set(Object.values(BEAST_GLB_BY_SPECIAL)));
  return Promise.all(urls.map((u) => loadBeastGltf(u))).then(() => undefined);
}

export interface BladeVfxTheme {
  primaryHex: number;
  secondaryHex: number;
  emissiveHex: number;
  sparkHex: number;
  runeCss: string;
  crackPrimaryCss: string;
  crackSecondaryCss: string;
  specialType: SpecialMoveType | "vulcan_beast";
}

export interface BeastSpiritRig {
  group: THREE.Group;
  bodyGroup: THREE.Group;
  fxRings: THREE.Mesh[];
  materials: THREE.Material[];
  updateAnimation: (elapsedSec: number, rawDt: number, intensity: number) => void;
  setAwakeningPose: (opts: {
    elapsedSec: number;
    rawDt: number;
    dissolve: number; // 1 = fully dissolved, 0 = materialized
    opacity: number;  // 0..1 semi-transparent overall alpha
    roarAmount: number; // 0..1 jaw open & wing flare
    diveAmount: number; // 0..1 wings fold & pitch down
    flare: number; // 0..1 bright emissive spike
    animTimeSec?: number; // Optional 0..2.5s scrub for rigged GLB AwakeningSequence
  }) => void;
  dispose: () => void;
}

export interface SummoningCircleRig {
  group: THREE.Group;
  setThemeColors: (primaryHex: number, emissiveHex: number, secondaryHex: number) => void;
  update: (elapsedSec: number, chargeProgress: number, crackGlow: number, alpha: number) => void;
  dispose: () => void;
}

export function getBladeVfxTheme(layerId: string, variantHint?: string): BladeVfxTheme {
  if (variantHint && variantHint.toUpperCase().includes("VULCAN")) {
    return {
      primaryHex: 0xdc2626,
      secondaryHex: 0xfacc15,
      emissiveHex: 0xf97316,
      sparkHex: 0xfde047,
      runeCss: "#f59e0b",
      crackPrimaryCss: "#ef4444",
      crackSecondaryCss: "#facc15",
      specialType: "vulcan_beast",
    };
  }

  const layer = getLayerById(layerId);
  const primaryHex = new THREE.Color(layer.primaryColor).getHex();
  const secondaryHex = new THREE.Color(layer.secondaryColor).getHex();
  const emissiveHex = new THREE.Color(layer.emissiveColor).getHex();

  switch (layer.specialType) {
    case "inferno_overdrive":
      return {
        primaryHex: 0xdc2626,
        secondaryHex: 0xf8fafc,
        emissiveHex: 0xff5a1f,
        sparkHex: 0xfacc15,
        runeCss: "#ef4444",
        crackPrimaryCss: "#dc2626",
        crackSecondaryCss: "#fde047",
        specialType: layer.specialType,
      };
    case "aegis_fortress":
      return {
        primaryHex: 0x1d4ed8,
        secondaryHex: 0xe0f2fe,
        emissiveHex: 0x00d8ff,
        sparkHex: 0x7dd3fc,
        runeCss: "#00d8ff",
        crackPrimaryCss: "#0284c7",
        crackSecondaryCss: "#7dd3fc",
        specialType: layer.specialType,
      };
    case "vortex_cyclone":
      return {
        primaryHex: 0x0ea5e9,
        secondaryHex: 0xe0f2fe,
        emissiveHex: 0x38bdf8,
        sparkHex: 0x7dd3fc,
        runeCss: "#38bdf8",
        crackPrimaryCss: "#0284c7",
        crackSecondaryCss: "#bae6fd",
        specialType: layer.specialType,
      };
    case "chronos_equilibrium":
      return {
        primaryHex: 0xd4af37,
        secondaryHex: 0x2563eb,
        emissiveHex: 0xfacc15,
        sparkHex: 0xfef08a,
        runeCss: "#eab308",
        crackPrimaryCss: "#ca8a04",
        crackSecondaryCss: "#60a5fa",
        specialType: layer.specialType,
      };
    case "thunder_uppercut":
      return {
        primaryHex: 0xb45309,
        secondaryHex: 0x22d3ee,
        emissiveHex: 0x22d3ee,
        sparkHex: 0x67e8f9,
        runeCss: "#22d3ee",
        crackPrimaryCss: "#b45309",
        crackSecondaryCss: "#22d3ee",
        specialType: layer.specialType,
      };
    case "void_drain":
      return {
        primaryHex: 0xcbd5e1,
        secondaryHex: 0xa855f7,
        emissiveHex: 0xc084fc,
        sparkHex: 0xe9d5ff,
        runeCss: "#c084fc",
        crackPrimaryCss: "#7e22ce",
        crackSecondaryCss: "#e2e8f0",
        specialType: layer.specialType,
      };
    case "molten_eruption":
      return {
        primaryHex: 0xdc2626,
        secondaryHex: 0xfacc15,
        emissiveHex: 0xf97316,
        sparkHex: 0xfde047,
        runeCss: "#f59e0b",
        crackPrimaryCss: "#ef4444",
        crackSecondaryCss: "#facc15",
        specialType: layer.specialType,
      };
    default:
      return {
        primaryHex,
        secondaryHex,
        emissiveHex,
        sparkHex: emissiveHex,
        runeCss: layer.emissiveColor,
        crackPrimaryCss: layer.primaryColor,
        crackSecondaryCss: layer.emissiveColor,
        specialType: layer.specialType,
      };
  }
}

/**
 * Custom GLSL ShaderMaterial providing holographic-to-solid noise dissolve,
 * burning dissolve edge front, crisp Fresnel rim lighting, and translucent depth safety
 * so spinning tops underneath remain clearly visible.
 */
function createBeastDissolveMaterial(
  baseHex: number,
  edgeHex: number,
  baseOpacity: number,
  fresnelPower: number
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uDissolve: { value: 0 }, // 1.0 = invisible/dissolved, 0.0 = materialized
      uOpacity: { value: baseOpacity },
      uBaseOpacity: { value: baseOpacity },
      uFresnelPower: { value: fresnelPower },
      uRoarFlare: { value: 0 },
      uColor: { value: new THREE.Color(baseHex) },
      uEdgeColor: { value: new THREE.Color(edgeHex) },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec3 vNormalW;
      varying vec3 vViewDirW;
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDirW = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uDissolve;
      uniform float uOpacity;
      uniform float uFresnelPower;
      uniform float uRoarFlare;
      uniform vec3 uColor;
      uniform vec3 uEdgeColor;

      varying vec3 vNormalW;
      varying vec3 vViewDirW;
      varying vec3 vLocalPos;

      float hash3(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }

      float noise3(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(hash3(i + vec3(0,0,0)), hash3(i + vec3(1,0,0)), f.x),
              mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x),
              mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y),
          f.z
        );
      }

      void main() {
        vec3 N = normalize(vNormalW);
        vec3 V = normalize(vViewDirW);
        float fresnel = pow(1.0 - clamp(abs(dot(N, V)), 0.0, 1.0), uFresnelPower);

        // Rising holographic dissolve pattern bottom-to-top + animated energy veins
        float n = noise3(vLocalPos * 4.5 + vec3(0.0, -uTime * 1.4, 0.0));
        float verticalFactor = clamp((vLocalPos.y + 0.75) * 0.55, 0.0, 1.0);
        float field = mix(n, verticalFactor, 0.35);

        float cutoff = uDissolve * 1.15 - 0.08;
        if (field < cutoff) discard;

        float edgeBand = 1.0 - smoothstep(cutoff, cutoff + 0.16, field);
        float scanline = 0.85 + 0.15 * sin(vLocalPos.y * 28.0 - uTime * 12.0);

        vec3 col = mix(uColor * 0.75, uEdgeColor * 1.65, clamp(fresnel * 1.15 + edgeBand * 1.2, 0.0, 1.0));
        col += uEdgeColor * uRoarFlare * 0.9;
        col *= scanline;

        float alpha = uOpacity * (0.28 + fresnel * 0.88 + edgeBand * 0.75 + uRoarFlare * 0.35);
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.82));
      }
    `,
  });
}

let cachedSummonTexture: THREE.CanvasTexture | null = null;
function getSummonRuneTexture(): THREE.CanvasTexture {
  if (cachedSummonTexture) return cachedSummonTexture;
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const cx = size / 2;
  const cy = size / 2;

  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = "#ffffff";

  // Concentric arcane rings & radial ticks
  [236, 212, 168, 114, 58].forEach((r, idx) => {
    ctx.lineWidth = idx === 0 || idx === 2 ? 4 : 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  });

  // 8-point sacred star + triangle inlays
  for (let pass = 0; pass < 2; pass++) {
    ctx.beginPath();
    const rot = pass * (Math.PI / 4);
    for (let i = 0; i <= 4; i++) {
      const a = rot + (i / 4) * Math.PI * 2;
      const px = cx + Math.cos(a) * 212;
      const py = cy + Math.sin(a) * 212;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  // Outer arcane rune blocks around ring perimeter
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    ctx.save();
    ctx.translate(cx + Math.cos(a) * 190, cy + Math.sin(a) * 190);
    ctx.rotate(a + Math.PI / 2);
    ctx.lineWidth = 2.5;
    ctx.strokeRect(-7, -9, 14, 18);
    ctx.beginPath();
    ctx.moveTo(-4, -3);
    ctx.lineTo(4, 3);
    ctx.stroke();
    ctx.restore();
  }

  // Radial jagged floor fissure cracks inside texture mask
  ctx.lineWidth = 3.2;
  for (let i = 0; i < 12; i++) {
    let a = (i / 12) * Math.PI * 2 + 0.15;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 58, cy + Math.sin(a) * 58);
    for (let seg = 1; seg <= 4; seg++) {
      a += (seg % 2 === 0 ? 1 : -1) * 0.08;
      const rad = 58 + seg * 44;
      ctx.lineTo(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
    }
    ctx.stroke();
  }

  cachedSummonTexture = new THREE.CanvasTexture(canvas);
  cachedSummonTexture.anisotropy = 4;
  return cachedSummonTexture;
}

export function createSummoningCircleRig(): SummoningCircleRig {
  const group = new THREE.Group();
  group.visible = false;

  const tex = getSummonRuneTexture();

  const runeMat = new THREE.MeshBasicMaterial({
    map: tex,
    color: 0xff6b00,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const runePlane = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 5.6), runeMat);
  runePlane.rotation.x = -Math.PI / 2;
  runePlane.position.y = 0.04;
  group.add(runePlane);

  const outerRingMat = new THREE.MeshBasicMaterial({
    color: 0xfacc15,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const outerRing = new THREE.Mesh(new THREE.TorusGeometry(2.65, 0.045, 8, 48), outerRingMat);
  outerRing.rotation.x = Math.PI / 2;
  outerRing.position.y = 0.06;
  group.add(outerRing);

  // Jagged glowing ground fissure cracks radiating outward from the blade
  const crackMat = new THREE.MeshBasicMaterial({
    color: 0xff3b14,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const crackGroup = new THREE.Group();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const pts = [
      new THREE.Vector3(0.45, 0.045, 0),
      new THREE.Vector3(1.15, 0.045, (i % 2 === 0 ? 1 : -1) * 0.22),
      new THREE.Vector3(1.95, 0.045, (i % 2 === 0 ? -1 : 1) * 0.18),
      new THREE.Vector3(2.85 + (i % 3) * 0.35, 0.045, 0),
    ];
    const crackMesh = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 10, 0.032, 4, false),
      crackMat
    );
    crackMesh.rotation.y = a;
    crackGroup.add(crackMesh);
  }
  group.add(crackGroup);

  // Rising Volumetric Awakening Light Pillar centered over the Summoning Circle
  const pillarMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uAlpha: { value: 0 },
      uColor: { value: new THREE.Color(0xff6b00) },
      uAccent: { value: new THREE.Color(0xfacc15) },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vViewDirW;
      void main() {
        vUv = uv;
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDirW = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uAlpha;
      uniform vec3 uColor;
      uniform vec3 uAccent;
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vViewDirW;
      void main() {
        float edge = pow(1.0 - abs(dot(normalize(vNormalW), normalize(vViewDirW))), 1.4);
        float vertical = smoothstep(0.0, 0.18, vUv.y) * smoothstep(1.0, 0.15, vUv.y);
        float streams = 0.55 + 0.45 * sin(vUv.x * 38.0 - uTime * 9.0) * sin(vUv.y * 10.0 - uTime * 7.0);
        vec3 col = mix(uColor, uAccent, edge * 0.65 + streams * 0.25);
        float alpha = uAlpha * vertical * (0.14 + edge * 0.38 + streams * 0.14);
        gl_FragColor = vec4(col * 1.15, clamp(alpha, 0.0, 0.34));
      }
    `,
  });
  const pillarMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(1.55, 2.05, 1.45, 32, 1, true),
    pillarMat
  );
  pillarMesh.position.y = 0.72;
  // Low-profile peripheral Energy Field shroud framing the ground summoning seal cleanly below the beast's face
  pillarMesh.visible = true;
  group.add(pillarMesh);

  const setThemeColors = (primaryHex: number, emissiveHex: number, secondaryHex: number) => {
    runeMat.color.setHex(emissiveHex);
    outerRingMat.color.setHex(secondaryHex);
    crackMat.color.setHex(primaryHex);
    pillarMat.uniforms["uColor"].value.setHex(emissiveHex);
    pillarMat.uniforms["uAccent"].value.setHex(secondaryHex);
  };

  const update = (elapsedSec: number, chargeProgress: number, crackGlow: number, alpha: number) => {
    group.visible = alpha > 0.01;
    if (!group.visible) return;
    const s = 0.35 + Math.min(1, chargeProgress) * 0.85;
    runePlane.scale.setScalar(s);
    runePlane.rotation.z = elapsedSec * 1.45;
    outerRing.scale.setScalar(s);
    outerRing.rotation.z = -elapsedSec * 2.1;
    crackGroup.scale.setScalar(0.3 + Math.min(1, crackGlow) * 0.92);

    pillarMat.uniforms["uTime"].value = elapsedSec;
    pillarMat.uniforms["uAlpha"].value = Math.min(0.95, alpha * (0.35 + chargeProgress * 0.65));
    pillarMesh.scale.set(0.6 + chargeProgress * 0.55, 0.5 + chargeProgress * 0.6, 0.6 + chargeProgress * 0.55);

    runeMat.opacity = Math.min(0.92, alpha * 0.88);
    outerRingMat.opacity = Math.min(0.95, alpha * 0.92);
    crackMat.opacity = Math.min(0.95, crackGlow * alpha * 0.95);
  };

  const dispose = () => {
    group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        (obj as THREE.Mesh).geometry?.dispose();
      }
    });
    runeMat.dispose();
    outerRingMat.dispose();
    crackMat.dispose();
    pillarMat.dispose();
  };

  return { group, setThemeColors, update, dispose };
}

let sharedBeastEyeTex: THREE.CanvasTexture | null = null;
function getBeastEyeGlowTexture(): THREE.CanvasTexture {
  if (sharedBeastEyeTex) return sharedBeastEyeTex;
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const cx = size / 2;
    const cy = size / 2;
    const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, size * 0.46);
    grad.addColorStop(0.0, "rgba(255,255,255,1.0)");
    grad.addColorStop(0.22, "rgba(255,255,255,0.88)");
    grad.addColorStop(0.48, "rgba(255,255,255,0.28)");
    grad.addColorStop(1.0, "rgba(255,255,255,0.0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  sharedBeastEyeTex = new THREE.CanvasTexture(canvas);
  sharedBeastEyeTex.colorSpace = THREE.SRGBColorSpace;
  return sharedBeastEyeTex;
}

export function enhanceBeastGlbScene(
  root: THREE.Object3D,
  opts: { emissiveHex: number; eyeHex?: number; isVulcan?: boolean; initialOpacity?: number }
): { materials: THREE.MeshStandardMaterial[]; eyeSprites: THREE.Sprite[] } {
  const steelNorm = getSteelNormalMap();
  const brushedMetal = getBrushedMetalTexture();
  const materials: THREE.MeshStandardMaterial[] = [];
  const eyeSprites: THREE.Sprite[] = [];
  const initialOpacity = opts.initialOpacity ?? 1.0;

  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      obj.userData.sharedAssetGeo = true;
      const m = (obj as THREE.Mesh).material;
      const mats = Array.isArray(m) ? m : [m];
      mats.forEach((orig, idx) => {
        if (orig instanceof THREE.MeshStandardMaterial) {
          const clonedMat = orig.clone();
          clonedMat.transparent = initialOpacity < 0.99;
          clonedMat.opacity = initialOpacity;
          clonedMat.depthWrite = true;
          if (clonedMat.map) clonedMat.map.anisotropy = 8;

          if (clonedMat.name === "BeastBackArmor") {
            clonedMat.metalness = 0.78;
            clonedMat.roughness = 0.28;
            clonedMat.normalMap = steelNorm;
            clonedMat.normalScale = new THREE.Vector2(0.24, 0.24);
            clonedMat.bumpMap = brushedMetal;
            clonedMat.bumpScale = 0.008;
            clonedMat.envMapIntensity = 1.15;
            if (opts.isVulcan) {
              clonedMat.color.setHex(0x5c2308);
              clonedMat.emissive.setHex(0xea580c);
              clonedMat.emissiveIntensity = 0.16;
            } else {
              if (clonedMat.map) clonedMat.emissiveMap = clonedMat.map;
              clonedMat.emissive.setHex(0xffffff);
              clonedMat.emissiveIntensity = 0.10;
            }
          } else {
            // Matte-satin fur/skin/scales with texture-mapped shadow fill — prevents oily wet-plastic specular highlights
            clonedMat.metalness = 0.08;
            clonedMat.roughness = Math.max(0.56, clonedMat.roughness);
            clonedMat.envMapIntensity = 0.42;
            if (clonedMat.map) {
              clonedMat.emissiveMap = clonedMat.map;
            }
            if (opts.isVulcan) {
              clonedMat.color.lerp(new THREE.Color(0xffb703), 0.28);
              clonedMat.emissive.setHex(0xffdfb8);
            } else {
              clonedMat.emissive.setHex(0xffffff);
            }
            clonedMat.emissiveIntensity = 0.24;
          }

          if (Array.isArray(m)) {
            m[idx] = clonedMat;
          } else {
            (obj as THREE.Mesh).material = clonedMat;
          }
          materials.push(clonedMat);
        }
      });
    } else if (obj.name === "LeftEye" || obj.name === "RightEye") {
      const eyeMat = new THREE.SpriteMaterial({
        map: getBeastEyeGlowTexture(),
        color: new THREE.Color(opts.eyeHex ?? opts.emissiveHex),
        blending: THREE.AdditiveBlending,
        transparent: true,
        opacity: 0.92 * initialOpacity,
        depthTest: true,
        depthWrite: false,
      });
      const eyeSprite = new THREE.Sprite(eyeMat);
      eyeSprite.position.set(0, 0.006, 0.052);
      eyeSprite.scale.set(0.115, 0.082, 1);
      eyeSprite.userData.beastEyeSprite = true;
      obj.add(eyeSprite);
      eyeSprites.push(eyeSprite);
    }
  });

  return { materials, eyeSprites };
}

export function createBeastSpiritRig(layerId: string, variantHint?: string): BeastSpiritRig {
  const theme = getBladeVfxTheme(layerId, variantHint);
  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  const headGroup = new THREE.Group();
  const jawGroup = new THREE.Group();
  const leftWing = new THREE.Group();
  const rightWing = new THREE.Group();
  const tailGroup = new THREE.Group();
  bodyGroup.add(headGroup, leftWing, rightWing, tailGroup);
  headGroup.add(jawGroup);

  // Rigged GLB Beast Slot for Aegis Leviathan (replaces procedural fallback once loaded)
  const glbHost = new THREE.Group();
  glbHost.visible = false;
  group.add(glbHost);
  let glbLoaded = false;
  let glbMixer: THREE.AnimationMixer | null = null;
  let glbAction: THREE.AnimationAction | null = null;
  const glbMaterials: THREE.MeshStandardMaterial[] = [];
  const glbEyeSprites: THREE.Sprite[] = [];

  const isMoltenVulcan =
    theme.specialType === "vulcan_beast" || theme.specialType === "molten_eruption";
  const beastGlbUrl = isMoltenVulcan
    ? BEAST_GLB_BY_SPECIAL.vulcan_beast
    : BEAST_GLB_BY_LAYER[layerId] ?? BEAST_GLB_BY_SPECIAL[theme.specialType];
  if (beastGlbUrl) {
    void loadBeastGltf(beastGlbUrl).then((gltf) => {
      if (!gltf || !gltf.scene) return;
      const cloned = SkeletonUtils.clone(gltf.scene);
      cloned.scale.setScalar(1.16);
      cloned.position.set(0, -0.05, 0);
      const enhanced = enhanceBeastGlbScene(cloned, {
        emissiveHex: theme.emissiveHex,
        eyeHex: theme.emissiveHex,
        isVulcan: isMoltenVulcan,
      });
      glbMaterials.push(...enhanced.materials);
      glbEyeSprites.push(...enhanced.eyeSprites);
      glbHost.add(cloned);
      if (gltf.animations && gltf.animations.length > 0) {
        glbMixer = new THREE.AnimationMixer(cloned);
        glbAction = glbMixer.clipAction(gltf.animations[0]);
        glbAction.play();
      }
      glbLoaded = true;
      glbHost.visible = true;
      bodyGroup.visible = false;
    });
  }

  const fxRings: THREE.Mesh[] = [];
  const shaderMats: THREE.ShaderMaterial[] = [];

  const bodyShaderMat = createBeastDissolveMaterial(theme.primaryHex, theme.emissiveHex, 0.44, 2.3);
  const armorShaderMat = createBeastDissolveMaterial(theme.emissiveHex, theme.secondaryHex, 0.56, 1.9);
  const accentShaderMat = createBeastDissolveMaterial(theme.secondaryHex, 0xffffff, 0.52, 2.6);
  shaderMats.push(bodyShaderMat, armorShaderMat, accentShaderMat);

  const eyeMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const haloEyeMat = new THREE.MeshBasicMaterial({
    color: theme.secondaryHex,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const materials: THREE.Material[] = [bodyShaderMat, armorShaderMat, accentShaderMat, eyeMat, haloEyeMat];

  const addEyes = (xOff: number, yOff: number, zOff: number, tiltZ: number) => {
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.036, 0.08), eyeMat);
      eye.position.set(s * xOff, yOff, zOff);
      eye.rotation.z = s * tiltZ;
      headGroup.add(eye);

      const eyeGlow = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 8), haloEyeMat);
      eyeGlow.scale.set(1.6, 0.75, 0.9);
      eyeGlow.position.set(s * xOff, yOff, zOff + 0.01);
      headGroup.add(eyeGlow);
    }
  };

  if (isMoltenVulcan) {
    // === VULCAN TORQ: ARMOURED MOLTEN BEAST (Gold-Red Forged Plates, Lava Core, Heavy Metal Shards) ===
    const torso = new THREE.Mesh(new THREE.DodecahedronGeometry(0.42, 1), bodyShaderMat);
    torso.scale.set(1.15, 0.95, 1.25);
    bodyGroup.add(torso);

    // Sculpted Heavy Armor Shoulder & Back Plates
    for (const s of [-1, 1]) {
      const shoulder = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.56, 5), armorShaderMat);
      shoulder.position.set(s * 0.52, 0.16, -0.02);
      shoulder.rotation.set(0.25, 0, s * -0.95);
      bodyGroup.add(shoulder);

      const tusk = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.42, 4), accentShaderMat);
      tusk.position.set(s * 0.18, -0.06, 0.34);
      tusk.rotation.set(0.85, 0, s * -0.2);
      jawGroup.add(tusk);
    }

    const helm = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.33, 0.46, 6), armorShaderMat);
    helm.rotation.x = Math.PI * 0.42;
    helm.position.set(0, 0.14, 0.22);
    headGroup.add(helm);

    const lowerJaw = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.36), bodyShaderMat);
    lowerJaw.position.set(0, -0.10, 0.24);
    jawGroup.add(lowerJaw);

    addEyes(0.13, 0.18, 0.42, -0.26);

    // Orbiting Heavy Forged Metal Shards & Molten Halo
    for (let m = 0; m < 6; m++) {
      const a = (m / 6) * Math.PI * 2;
      const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), accentShaderMat);
      shard.scale.set(0.7, 1.8, 0.45);
      shard.position.set(Math.cos(a) * 0.88, -0.1 + (m % 2) * 0.22, Math.sin(a) * 0.88);
      shard.rotation.z = a;
      group.add(shard);
      fxRings.push(shard);
    }
    const forgeRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.82, 0.032, 6, 6),
      armorShaderMat
    );
    forgeRing.rotation.x = Math.PI / 2;
    forgeRing.position.y = -0.24;
    group.add(forgeRing);
    fxRings.push(forgeRing);
  } else if (theme.specialType === "inferno_overdrive") {
    // === INFERNO DRAKE: WINGED FIRE DRAGON (Orange-Red Flame Wings, Articulated Jaw, Tail & Heat Haze) ===
    const chest = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 1), bodyShaderMat);
    chest.scale.set(1.0, 0.95, 1.35);
    bodyGroup.add(chest);

    const upperSnout = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.62, 6), armorShaderMat);
    upperSnout.rotation.x = Math.PI * 0.46;
    upperSnout.position.set(0, 0.12, 0.34);
    headGroup.add(upperSnout);

    const lowerJaw = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.48, 5), bodyShaderMat);
    lowerJaw.rotation.x = Math.PI * 0.54;
    lowerJaw.position.set(0, -0.02, 0.30);
    jawGroup.add(lowerJaw);

    for (const s of [-1, 1]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.78, 4), accentShaderMat);
      horn.position.set(s * 0.20, 0.36, -0.02);
      horn.rotation.set(-0.62, 0, s * -0.44);
      headGroup.add(horn);

      const wingPivot = s < 0 ? leftWing : rightWing;
      const sparCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(s * 0.12, 0.08, -0.06),
        new THREE.Vector3(s * 0.58, 0.44, -0.18),
        new THREE.Vector3(s * 1.15, 0.26, -0.34),
      ]);
      wingPivot.add(new THREE.Mesh(new THREE.TubeGeometry(sparCurve, 12, 0.055, 5, false), armorShaderMat));

      for (let f = 0; f < 3; f++) {
        const membrane = new THREE.Mesh(
          new THREE.ConeGeometry(0.24 - f * 0.04, 0.92 - f * 0.16, 4),
          f === 0 ? bodyShaderMat : accentShaderMat
        );
        membrane.position.set(s * (0.48 + f * 0.22), 0.10 - f * 0.08, -0.22);
        membrane.rotation.set(0.32, 0, s * -(1.25 + f * 0.12));
        wingPivot.add(membrane);
      }
    }
    addEyes(0.11, 0.16, 0.42, -0.32);

    // Segmented Dragon Tail
    const tailCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.05, -0.25),
      new THREE.Vector3(0.16, -0.22, -0.68),
      new THREE.Vector3(-0.12, -0.10, -1.08),
    ]);
    tailGroup.add(new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 12, 0.08, 6, false), bodyShaderMat));

    // Fire Vortex & Heat-Haze Hoops
    for (let f = 0; f < 3; f++) {
      const flameRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.62 + f * 0.22, 0.025, 6, 32, Math.PI * 1.48),
        f % 2 === 0 ? armorShaderMat : accentShaderMat
      );
      flameRing.rotation.x = Math.PI / 2 + 0.15;
      flameRing.position.y = -0.35 + f * 0.34;
      group.add(flameRing);
      fxRings.push(flameRing);
    }
  } else if (theme.specialType === "aegis_fortress") {
    // === ABYSSAL ARMORED SEA LEVIATHAN ===
    const helm = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.34, 0.48, 6), armorShaderMat);
    helm.rotation.x = Math.PI * 0.38;
    headGroup.add(helm);
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.26, 0), bodyShaderMat);
    bodyGroup.add(core);
    const jawPlate = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.10, 0.32), armorShaderMat);
    jawPlate.position.set(0, -0.12, 0.22);
    jawGroup.add(jawPlate);

    const dorsal = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.72, 4), accentShaderMat);
    dorsal.position.set(0, 0.42, -0.10);
    dorsal.rotation.x = -0.28;
    headGroup.add(dorsal);

    for (const s of [-1, 1]) {
      const wingPivot = s < 0 ? leftWing : rightWing;
      const shieldFin = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.30, 0.05, 6), armorShaderMat);
      shieldFin.position.set(s * 0.52, -0.02, -0.14);
      shieldFin.rotation.set(Math.PI * 0.4, s * 0.35, 0);
      wingPivot.add(shieldFin);
    }
    addEyes(0.12, 0.08, 0.28, -0.22);

    const hexDome = new THREE.Mesh(new THREE.IcosahedronGeometry(0.84, 1), bodyShaderMat);
    bodyGroup.add(hexDome);
    fxRings.push(hexDome);
    const hexRing = new THREE.Mesh(new THREE.TorusGeometry(0.76, 0.022, 6, 6), bodyShaderMat);
    hexRing.rotation.x = Math.PI / 2;
    hexRing.position.y = -0.62;
    group.add(hexRing);
    fxRings.push(hexRing);
    const waveRing = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.028, 8, 6), accentShaderMat);
    waveRing.rotation.x = Math.PI / 2;
    waveRing.position.y = -0.52;
    group.add(waveRing);
    fxRings.push(waveRing);
  } else if (theme.specialType === "vortex_cyclone") {
    // === GALE WIND GARUDA (Raptor Beak & Wide Feathered Cyclone Wings) ===
    const crest = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.60, 5), bodyShaderMat);
    crest.rotation.x = Math.PI * 0.46;
    crest.position.set(0, 0.06, 0.16);
    headGroup.add(crest);
    const lowerBeak = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.38, 4), armorShaderMat);
    lowerBeak.rotation.x = Math.PI * 0.55;
    lowerBeak.position.set(0, -0.04, 0.22);
    jawGroup.add(lowerBeak);

    for (const s of [-1, 1]) {
      const wingPivot = s < 0 ? leftWing : rightWing;
      for (let p = 0; p < 3; p++) {
        const feather = new THREE.Mesh(
          new THREE.ConeGeometry(0.12, 0.94 - p * 0.14, 4),
          p === 0 ? accentShaderMat : armorShaderMat
        );
        feather.position.set(s * (0.48 + p * 0.15), 0.16 - p * 0.12, -0.18 - p * 0.06);
        feather.rotation.set(-0.2, 0, s * -(1.18 + p * 0.16));
        wingPivot.add(feather);
      }
    }
    addEyes(0.10, 0.10, 0.26, -0.36);

    for (let t = 0; t < 4; t++) {
      const funnelRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.42 + t * 0.20, 0.022, 6, 36, Math.PI * 1.35),
        t % 2 === 0 ? armorShaderMat : accentShaderMat
      );
      funnelRing.rotation.x = Math.PI / 2 + 0.12;
      funnelRing.position.y = -0.42 + t * 0.28;
      group.add(funnelRing);
      fxRings.push(funnelRing);
    }
  } else if (theme.specialType === "chronos_equilibrium") {
    // === ROYAL STORM SOVEREIGN ===
    const skull = new THREE.Mesh(new THREE.OctahedronGeometry(0.34, 1), armorShaderMat);
    skull.scale.set(0.95, 1.15, 1.25);
    headGroup.add(skull);
    bodyGroup.add(new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), bodyShaderMat));

    const crownSpike = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.48, 4), accentShaderMat);
    crownSpike.position.set(0, 0.46, 0.05);
    headGroup.add(crownSpike);
    const chinGuard = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.10, 0.22), bodyShaderMat);
    chinGuard.position.set(0, -0.14, 0.16);
    jawGroup.add(chinGuard);

    for (const s of [-1, 1]) {
      const hornCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(s * 0.14, 0.18, 0.06),
        new THREE.Vector3(s * 0.38, 0.44, -0.04),
        new THREE.Vector3(s * 0.54, 0.72, -0.22),
        new THREE.Vector3(s * 0.40, 0.94, -0.32),
      ]);
      headGroup.add(new THREE.Mesh(new THREE.TubeGeometry(hornCurve, 12, 0.054, 6, false), accentShaderMat));

      const wingPivot = s < 0 ? leftWing : rightWing;
      const wing = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.92, 4), armorShaderMat);
      wing.position.set(s * 0.50, 0.0, -0.22);
      wing.rotation.set(-0.32, s * 0.42, s * -1.05);
      wingPivot.add(wing);
    }
    addEyes(0.11, 0.08, 0.30, -0.28);

    const chronoRing = new THREE.Mesh(new THREE.TorusGeometry(0.84, 0.025, 6, 4), accentShaderMat);
    chronoRing.rotation.x = Math.PI / 2;
    group.add(chronoRing);
    fxRings.push(chronoRing);
    const orbitRing = new THREE.Mesh(new THREE.TorusGeometry(1.02, 0.022, 6, 36), armorShaderMat);
    orbitRing.rotation.x = Math.PI / 3;
    group.add(orbitRing);
    fxRings.push(orbitRing);
  } else if (theme.specialType === "thunder_uppercut") {
    // === THUNDER EMPEROR RAIJIN ===
    const wolfHead = new THREE.Mesh(new THREE.ConeGeometry(0.30, 0.62, 5), armorShaderMat);
    wolfHead.rotation.x = Math.PI * 0.48;
    wolfHead.position.set(0, 0.04, 0.14);
    headGroup.add(wolfHead);
    const lowerJaw = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.46, 4), bodyShaderMat);
    lowerJaw.rotation.x = Math.PI * 0.55;
    lowerJaw.position.set(0, -0.08, 0.18);
    jawGroup.add(lowerJaw);

    for (const s of [-1, 1]) {
      const boltCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(s * 0.14, 0.16, 0),
        new THREE.Vector3(s * 0.36, 0.40, -0.05),
        new THREE.Vector3(s * 0.24, 0.64, -0.10),
        new THREE.Vector3(s * 0.46, 0.92, -0.16),
      ]);
      headGroup.add(new THREE.Mesh(new THREE.TubeGeometry(boltCurve, 10, 0.048, 4, false), bodyShaderMat));
    }
    for (let d = 0; d < 5; d++) {
      const da = ((d - 2) / 2.2) * Math.PI * 0.45;
      const drum = new THREE.Mesh(
        new THREE.CylinderGeometry(0.12, 0.12, 0.08, 16),
        d % 2 === 0 ? bodyShaderMat : accentShaderMat
      );
      drum.rotation.x = Math.PI / 2;
      drum.position.set(Math.sin(da) * 0.72, 0.28 + Math.cos(da) * 0.52, -0.26);
      bodyGroup.add(drum);
    }
    addEyes(0.11, 0.08, 0.28, -0.34);

    const voltRing = new THREE.Mesh(new THREE.TorusGeometry(0.86, 0.026, 6, 8), armorShaderMat);
    voltRing.rotation.x = Math.PI / 2;
    group.add(voltRing);
    fxRings.push(voltRing);
  } else {
    // === SILVER HOWLING WOLF / ECLIPSE FENRIR FALLBACK (Sculpted Snout, Fangs & Pointed Wolf Ears — never a sphere/pillar) ===
    const chest = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 1), armorShaderMat);
    chest.scale.set(1.05, 0.92, 1.32);
    bodyGroup.add(chest);
    const wolfSnout = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.68, 5), armorShaderMat);
    wolfSnout.rotation.x = Math.PI * 0.46;
    wolfSnout.position.set(0, 0.08, 0.34);
    headGroup.add(wolfSnout);
    const lowerJaw = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.48, 4), bodyShaderMat);
    lowerJaw.rotation.x = Math.PI * 0.56;
    lowerJaw.position.set(0, -0.06, 0.28);
    jawGroup.add(lowerJaw);

    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.52, 4), accentShaderMat);
      ear.position.set(s * 0.20, 0.38, -0.02);
      ear.rotation.set(-0.28, 0, s * -0.24);
      headGroup.add(ear);

      const maneSpike = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.62, 4), bodyShaderMat);
      maneSpike.position.set(s * 0.36, 0.14, -0.18);
      maneSpike.rotation.set(-0.45, 0, s * -0.78);
      bodyGroup.add(maneSpike);
    }
    addEyes(0.11, 0.11, 0.36, -0.34);

    for (let c = 0; c < 2; c++) {
      const slashArc = new THREE.Mesh(
        new THREE.TorusGeometry(0.84 + c * 0.16, 0.020, 6, 28, Math.PI * 0.65),
        c === 0 ? bodyShaderMat : accentShaderMat
      );
      slashArc.rotation.x = Math.PI / 2;
      slashArc.rotation.z = c * Math.PI;
      group.add(slashArc);
      fxRings.push(slashArc);
    }
  }

  const setAwakeningPose: BeastSpiritRig["setAwakeningPose"] = ({
    elapsedSec,
    rawDt,
    dissolve,
    opacity,
    roarAmount,
    diveAmount,
    flare,
    animTimeSec,
  }) => {
    const d = Math.max(0, Math.min(1, dissolve));
    const op = Math.max(0, Math.min(1, opacity));

    if (glbLoaded && glbHost.visible) {
      bodyGroup.visible = false;
      // Hide procedural ring/dome clutter so the sculpted GLB beast model reads cleanly
      fxRings.forEach((ring) => {
        ring.visible = false;
      });
      const tClip =
        animTimeSec !== undefined
          ? Math.max(0, Math.min(2.49, animTimeSec))
          : diveAmount > 0.05
          ? 1.9 + diveAmount * 0.6
          : roarAmount > 0.45
          ? 0.85 + Math.min(1, roarAmount) * 0.75
          : 0.45 + Math.min(1, roarAmount * 2) * 0.4;
      if (glbMixer && glbAction) {
        glbAction.enabled = true;
        glbMixer.setTime(tClip);
      }
      const glbAlpha = Math.max(0.12, Math.min(1.0, (1 - d * 0.62) * Math.min(1.0, op * 1.15)));
      glbEyeSprites.forEach((eyeSprite) => {
        (eyeSprite.material as THREE.SpriteMaterial).opacity = glbAlpha * (0.78 + Math.min(0.22, flare * 0.25));
      });
      glbMaterials.forEach((m) => {
        m.transparent = glbAlpha < 0.96;
        m.opacity = glbAlpha;
        if (m.name.includes("Eyes")) {
          m.emissiveIntensity = 1.45 + flare * 0.85;
        } else if (m.name.includes("_Neon")) {
          // Keep concept texture colors crisp and detailed without whiteout/purple-column blowout
          m.emissiveIntensity = 0.28 + flare * 0.35;
        } else if (
          m.name === "CyanLightningMane" ||
          m.name === "EmberJawSeam" ||
          m.name === "SkyCyanMana" ||
          m.name === "VioletCrystal" ||
          m.name === "CyanCrystal"
        ) {
          m.emissiveIntensity = 0.45 + flare * 0.45;
        } else {
          if (m.emissive.getHex() === 0x000000 && flare > 0.05) {
            m.emissive.setHex(theme.emissiveHex);
          }
          m.emissiveIntensity = m.map ? flare * 0.14 : 0.04 + flare * 0.12;
        }
      });
    } else {
      bodyGroup.visible = true;
      fxRings.forEach((ring) => {
        ring.visible = true;
      });
    }

    shaderMats.forEach((mat) => {
      mat.uniforms["uTime"].value = elapsedSec;
      mat.uniforms["uDissolve"].value = d;
      mat.uniforms["uOpacity"].value = (mat.uniforms["uBaseOpacity"].value as number) * op;
      mat.uniforms["uRoarFlare"].value = flare;
    });

    const eyeGlow = Math.min(1, (1 - d * 0.6) * op * (0.85 + flare * 0.45));
    eyeMat.opacity = eyeGlow;
    haloEyeMat.opacity = eyeGlow * 0.75;

    // Articulated Animation: wing flap, jaw roar, dive fold & tail whip
    const flap = Math.sin(elapsedSec * 7.5) * 0.16 + roarAmount * 0.38 - diveAmount * 0.68;
    leftWing.rotation.z = flap;
    rightWing.rotation.z = -flap;
    leftWing.rotation.y = roarAmount * 0.22 - diveAmount * 0.45;
    rightWing.rotation.y = -(roarAmount * 0.22 - diveAmount * 0.45);

    jawGroup.rotation.x = roarAmount * 0.56;
    headGroup.rotation.x = -roarAmount * 0.28 + diveAmount * 0.52;
    tailGroup.rotation.y = Math.sin(elapsedSec * 8.5) * 0.25;
    bodyGroup.position.y = Math.sin(elapsedSec * 4.8) * 0.05;
    bodyGroup.rotation.x = diveAmount * 0.65;

    fxRings.forEach((ring, idx) => {
      if (isMoltenVulcan && idx < 6) {
        ring.rotation.y += rawDt * 4.8;
        ring.rotation.x += rawDt * 3.2;
      } else if (theme.specialType === "aegis_fortress" && idx === 0) {
        const pulse = 0.94 + Math.sin(elapsedSec * 6.5) * 0.08 + flare * 0.15;
        ring.scale.setScalar(pulse);
        ring.rotation.y += rawDt * 2.2;
      } else {
        ring.rotation.z += rawDt * (5.5 + idx * 1.5);
      }
    });
  };

  const updateAnimation = (elapsedSec: number, rawDt: number, intensity: number) => {
    setAwakeningPose({
      elapsedSec,
      rawDt,
      dissolve: 0,
      opacity: intensity,
      roarAmount: 0.15 + Math.sin(elapsedSec * 3.5) * 0.1,
      diveAmount: 0,
      flare: 0,
    });
  };

  const dispose = () => {
    group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh && !obj.userData.sharedAssetGeo) {
        (obj as THREE.Mesh).geometry?.dispose();
      }
    });
    materials.forEach((m) => m.dispose());
    glbMaterials.forEach((m) => m.dispose());
  };

  return { group, bodyGroup, fxRings, materials, updateAnimation, setAwakeningPose, dispose };
}
