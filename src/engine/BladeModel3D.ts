import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { mergeVertices, toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { BladeBuild } from "@/types/game";
import { getDiscById, getLayerById, getTipById } from "@/data/partsCatalog";
import { resolveAssetUrl } from "@/config/assets";
import {
  getAttackDiscTexture,
  getBrushedMetalTexture,
  getEnergyLayerGrainTexture,
  getGroundRuneTexture,
  getKnurlBumpTexture,
  getKnurledSteelTexture,
  getRadialRoughnessTexture,
  getRubberGripTexture,
  getSteelNormalMap,
  getXrayReticleTexture,
} from "@/engine/ArenaEnvironment";
import { BeastSpiritRig, createBeastSpiritRig, getBladeVfxTheme } from "@/engine/BeastSpiritVFX";
import { BATTLE_CONFIG } from "@/engine/battleConfig";

export interface Blade3DRig {
  root: THREE.Group;
  spinner: THREE.Group;
  layerGroup: THREE.Group;
  discGroup: THREE.Group;
  tipGroup: THREE.Group;
  windRibbons: THREE.Mesh[];
  smearRing: THREE.Mesh;
  turbineBlades: THREE.Mesh[];
  electricArcs: THREE.Mesh[];
  sparkEmbers: THREE.Points | null;
  auraShell: THREE.Group;
  auraShaderMat: THREE.ShaderMaterial;
  updateAwakenedAura: (elapsedSec: number, rawDt: number, level: number) => void;
  syncEnergy: (
    elapsedSec: number,
    rawDt: number,
    simDt: number,
    rpmNorm: number,
    speedNorm: number,
    surgeBoost: number,
    spinSign: number,
    awakened: boolean,
    bursted: boolean,
    isGrounded?: boolean
  ) => void;
  spiritHologram: BeastSpiritRig;
  dashEnergyGroup: THREE.Group;
  dashShaderMat: THREE.ShaderMaterial;
  contactShadow: THREE.Mesh;
  ownerHalo: THREE.Group | null;
  playerArrow: THREE.Group | null;
  outlineMeshes: THREE.Mesh[];
  dispose: () => void;
}

const textureLoader = new THREE.TextureLoader();
const cachedTextures = new Map<string, THREE.Texture>();
let cachedShadowTex: THREE.CanvasTexture | null = null;
const bladeGltfCache = new Map<string, Promise<GLTF | null>>();

const LAYER_GLB_URLS: Record<string, string> = {
  inferno_drake: "/assets/models/blade-inferno-drake.glb",
  aegis_leviathan: "/assets/models/blade-aegis-leviathan.glb",
  vortex_garuda: "/assets/models/blade-vortex-garuda.glb",
  chronos_valkyrie: "/assets/models/blade-chronos-prism.glb",
  raijin_fang: "/assets/models/blade-raijin-fang.glb",
  eclipse_scythe: "/assets/models/blade-eclipse-scythe.glb",
  vulcan_torq: "/assets/models/blade-vulcan-torq.glb",
};

const FULL_BODY_GLB_IDS = new Set<string>([
  "inferno_drake",
  "aegis_leviathan",
  "vortex_garuda",
  "chronos_valkyrie",
  "raijin_fang",
  "eclipse_scythe",
  "vulcan_torq",
]);

function loadLayerBladeGltf(layerId: string): Promise<GLTF | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  const rawUrl = LAYER_GLB_URLS[layerId];
  if (!rawUrl) return Promise.resolve(null);
  const url = resolveAssetUrl(rawUrl);
  let p = bladeGltfCache.get(url);
  if (!p) {
    const loader = new GLTFLoader();
    p = loader.loadAsync(url).catch(() => null);
    bladeGltfCache.set(url, p);
  }
  return p;
}

/** Preloads specific blade GLB models upfront (or all if omitted) so Arena & Previews render without mid-match stutter. */
export function preloadAllBladeModels(layerIds?: string[]): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  const ids = layerIds && layerIds.length > 0 ? layerIds : Object.keys(LAYER_GLB_URLS);
  return Promise.all(ids.map((id) => loadLayerBladeGltf(id))).then(() => undefined);
}

function getEmblemTexture(path?: string): THREE.Texture | null {
  if (!path) return null;
  const resolved = resolveAssetUrl(path);
  if (cachedTextures.has(resolved)) return cachedTextures.get(resolved)!;
  const tex = textureLoader.load(resolved);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  cachedTextures.set(resolved, tex);
  return tex;
}

function getContactShadowTexture(): THREE.CanvasTexture {
  if (cachedShadowTex) return cachedShadowTex;
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  g.addColorStop(0, "rgba(0, 0, 0, 0.72)");
  g.addColorStop(0.55, "rgba(0, 0, 0, 0.32)");
  g.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  cachedShadowTex = new THREE.CanvasTexture(c);
  return cachedShadowTex;
}

function createSculptedArmorPlate(
  style: string,
  isCrest = false
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  if (style === "serrated_drake") {
    if (!isCrest) {
      // Crimson Dragon Fang: fierce sweeping 4-blade perimeter arc with hooked uppercut claw
      shape.moveTo(0.54, -0.28);
      shape.quadraticCurveTo(0.84, -0.44, 1.03, -0.15);
      shape.lineTo(0.88, -0.02);
      shape.lineTo(1.01, 0.14);
      shape.quadraticCurveTo(0.84, 0.36, 0.56, 0.32);
      shape.quadraticCurveTo(0.66, 0.02, 0.54, -0.28);
    } else {
      // Raised gold beveled wing-rib crest plate
      shape.moveTo(0.59, -0.18);
      shape.quadraticCurveTo(0.80, -0.28, 0.92, -0.06);
      shape.lineTo(0.84, 0.16);
      shape.quadraticCurveTo(0.70, 0.24, 0.58, 0.16);
      shape.closePath();
    }
  } else if (style === "hex_bastion") {
    if (!isCrest) {
      // Heavy overlapping brushed-silver fortress shield slab
      shape.moveTo(0.52, -0.40);
      shape.quadraticCurveTo(0.88, -0.48, 0.96, -0.20);
      shape.lineTo(0.96, 0.20);
      shape.quadraticCurveTo(0.88, 0.48, 0.52, 0.40);
      shape.quadraticCurveTo(0.63, 0.0, 0.52, -0.40);
    } else {
      // Raised cobalt bunker armor bolster
      shape.moveTo(0.58, -0.24);
      shape.lineTo(0.88, -0.28);
      shape.lineTo(0.92, 0.0);
      shape.lineTo(0.88, 0.28);
      shape.lineTo(0.58, 0.24);
    }
  } else if (style === "aero_turbine") {
    if (!isCrest) {
      // Swept chrome aero-talon blade connecting turbine hub -> outer gyro shroud
      shape.moveTo(0.46, -0.10);
      shape.quadraticCurveTo(0.70, -0.22, 0.90, 0.04);
      shape.quadraticCurveTo(0.68, 0.18, 0.46, 0.09);
    } else {
      // Overlapping curved chrome/lime cyclone upper talon crest
      shape.moveTo(0.56, -0.26);
      shape.quadraticCurveTo(0.86, -0.38, 0.96, -0.06);
      shape.lineTo(0.86, 0.14);
      shape.quadraticCurveTo(0.72, 0.28, 0.55, 0.20);
    }
  } else if (style === "fang_valkyrie") {
    if (!isCrest) {
      // Hyper-aggressive long swept thunder saber
      shape.moveTo(0.48, -0.22);
      shape.quadraticCurveTo(0.82, -0.42, 1.05, -0.09);
      shape.lineTo(0.88, 0.08);
      shape.quadraticCurveTo(0.70, 0.26, 0.48, 0.20);
    } else {
      // Raised chrome uppercut lightning edge & dorsal blade fin
      shape.moveTo(0.56, -0.14);
      shape.lineTo(0.94, -0.20);
      shape.lineTo(0.84, 0.08);
      shape.lineTo(0.56, 0.12);
    }
  } else if (style === "void_scythe") {
    if (!isCrest) {
      // Massive sweeping crescent moon-scythe wing
      shape.moveTo(0.42, -0.36);
      shape.quadraticCurveTo(0.94, -0.62, 1.01, 0.16);
      shape.quadraticCurveTo(0.76, 0.58, 0.42, 0.36);
      shape.quadraticCurveTo(0.64, 0.02, 0.42, -0.36);
    } else {
      // Raised crimson crescent blade spine
      shape.moveTo(0.54, -0.24);
      shape.quadraticCurveTo(0.88, -0.42, 0.94, 0.08);
      shape.quadraticCurveTo(0.78, 0.36, 0.54, 0.24);
    }
  } else {
    // Chronos Prism (4-blade thick gold armor arc)
    if (!isCrest) {
      shape.moveTo(0.56, -0.34);
      shape.quadraticCurveTo(0.84, -0.48, 0.98, -0.14);
      shape.lineTo(0.90, -0.02);
      shape.lineTo(0.99, 0.14);
      shape.quadraticCurveTo(0.88, 0.42, 0.64, 0.46);
      shape.lineTo(0.53, 0.34);
      shape.quadraticCurveTo(0.66, 0.04, 0.56, -0.34);
    } else {
      shape.moveTo(0.62, -0.22);
      shape.quadraticCurveTo(0.83, -0.32, 0.93, -0.08);
      shape.lineTo(0.88, 0.16);
      shape.quadraticCurveTo(0.76, 0.28, 0.62, 0.22);
      shape.quadraticCurveTo(0.71, 0.02, 0.62, -0.22);
    }
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: isCrest ? 0.062 : style === "hex_bastion" ? 0.15 : 0.135,
    bevelEnabled: true,
    bevelSegments: isCrest ? 4 : 5,
    steps: 1,
    bevelSize: isCrest ? 0.020 : 0.032,
    bevelThickness: isCrest ? 0.018 : 0.028,
  });
  geo.rotateX(Math.PI / 2);
  return geo;
}

function createChromeClawTip(): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.moveTo(0.0, -0.075);
  s.lineTo(0.20, -0.11);
  s.lineTo(0.24, 0.04);
  s.lineTo(0.04, 0.09);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.095,
    bevelEnabled: true,
    bevelSegments: 3,
    steps: 1,
    bevelSize: 0.018,
    bevelThickness: 0.018,
  });
  geo.rotateX(Math.PI / 2);
  return geo;
}

function createSculptedLockProng(): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.moveTo(-0.085, -0.13);
  s.lineTo(0.085, -0.13);
  s.lineTo(0.062, 0.12);
  s.lineTo(0.0, 0.155);
  s.lineTo(-0.062, 0.12);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.065,
    bevelEnabled: true,
    bevelSegments: 3,
    steps: 1,
    bevelSize: 0.015,
    bevelThickness: 0.016,
  });
  geo.rotateX(Math.PI / 2);
  geo.rotateY(Math.PI / 2);
  return geo;
}

const creasedGlbGeoCache = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();

/**
 * Non-shrinking 2-pass Taubin surface smoothing grouped by quantized spatial coordinates
 * (keeps UV seams watertight while eliminating high-frequency Hunyuan3D clay ripples).
 */
function smoothTaubinGeometry(
  source: THREE.BufferGeometry,
  passes = 2,
  lambda = 0.42,
  mu = -0.44
): THREE.BufferGeometry {
  const geo = source.clone();
  const pos = geo.attributes.position as THREE.BufferAttribute;
  if (!pos || pos.count < 4000) return geo;

  const vCount = pos.count;
  const idx = geo.index;
  const keys = new Map<string, number>();
  const posGroup = new Int32Array(vCount);
  let gCnt = 0;

  for (let i = 0; i < vCount; i++) {
    const k = `${Math.round(pos.getX(i) * 1e4)}_${Math.round(pos.getY(i) * 1e4)}_${Math.round(
      pos.getZ(i) * 1e4
    )}`;
    let g = keys.get(k);
    if (g === undefined) {
      g = gCnt++;
      keys.set(k, g);
    }
    posGroup[i] = g;
  }

  const adj: Set<number>[] = Array.from({ length: gCnt }, () => new Set<number>());
  const nTris = idx ? idx.count / 3 : Math.floor(vCount / 3);
  for (let t = 0; t < nTris; t++) {
    const a = posGroup[idx ? idx.getX(t * 3) : t * 3];
    const b = posGroup[idx ? idx.getX(t * 3 + 1) : t * 3 + 1];
    const c = posGroup[idx ? idx.getX(t * 3 + 2) : t * 3 + 2];
    adj[a].add(b);
    adj[a].add(c);
    adj[b].add(a);
    adj[b].add(c);
    adj[c].add(a);
    adj[c].add(b);
  }

  const gx = new Float32Array(gCnt);
  const gy = new Float32Array(gCnt);
  const gz = new Float32Array(gCnt);
  const nx = new Float32Array(gCnt);
  const ny = new Float32Array(gCnt);
  const nz = new Float32Array(gCnt);
  for (let i = 0; i < vCount; i++) {
    const g = posGroup[i];
    gx[g] = pos.getX(i);
    gy[g] = pos.getY(i);
    gz[g] = pos.getZ(i);
  }

  const step = (factor: number) => {
    for (let g = 0; g < gCnt; g++) {
      const nb = adj[g];
      if (nb.size === 0) {
        nx[g] = gx[g];
        ny[g] = gy[g];
        nz[g] = gz[g];
        continue;
      }
      let sx = 0;
      let sy = 0;
      let sz = 0;
      nb.forEach((j) => {
        sx += gx[j];
        sy += gy[j];
        sz += gz[j];
      });
      const inv = 1 / nb.size;
      nx[g] = gx[g] + factor * (sx * inv - gx[g]);
      ny[g] = gy[g] + factor * (sy * inv - gy[g]);
      nz[g] = gz[g] + factor * (sz * inv - gz[g]);
    }
    gx.set(nx);
    gy.set(ny);
    gz.set(nz);
  };

  for (let p = 0; p < passes; p++) {
    step(lambda);
    step(mu);
  }

  for (let i = 0; i < vCount; i++) {
    const g = posGroup[i];
    pos.setXYZ(i, gx[g], gy[g], gz[g]);
  }
  pos.needsUpdate = true;
  return geo;
}

function getCreasedGlbGeo(geo: THREE.BufferGeometry, creaseAngle = Math.PI / 5.2): THREE.BufferGeometry {
  if (geo.attributes.normal) return geo;
  const cached = creasedGlbGeoCache.get(geo);
  if (cached) return cached;
  const posCount = geo.attributes.position?.count ?? 0;
  const preSmoothed = posCount >= 4000 ? smoothTaubinGeometry(geo, 2, 0.42, -0.44) : geo;
  const creased = toCreasedNormals(preSmoothed, creaseAngle);
  if (preSmoothed !== geo) preSmoothed.dispose();
  // Re-index smoothed faces so GPU vertex transforms stay ~35k instead of ~200k unindexed vertices
  const smoothed = mergeVertices(creased, 1e-4);
  creased.dispose();
  smoothed.computeBoundingBox();
  smoothed.computeBoundingSphere();
  smoothed.userData.sharedAssetGeo = true;
  creasedGlbGeoCache.set(geo, smoothed);
  return smoothed;
}

function createSculptedLugGeo(style: string): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  if (style === "quad_hammers") {
    s.moveTo(-0.18, -0.15);
    s.lineTo(0.18, -0.12);
    s.lineTo(0.22, 0.14);
    s.lineTo(-0.14, 0.16);
  } else if (style === "aerodynamic_fins") {
    s.moveTo(-0.08, -0.12);
    s.quadraticCurveTo(0.12, -0.15, 0.22, 0.04);
    s.quadraticCurveTo(0.08, 0.16, -0.09, 0.11);
  } else if (style === "eccentric_star") {
    s.moveTo(-0.11, -0.14);
    s.lineTo(0.15, -0.08);
    s.lineTo(0.20, 0.05);
    s.lineTo(0.04, 0.14);
    s.lineTo(-0.12, 0.09);
  } else {
    s.moveTo(-0.10, -0.12);
    s.lineTo(0.11, -0.10);
    s.lineTo(0.14, 0.0);
    s.lineTo(0.11, 0.10);
    s.lineTo(-0.10, 0.12);
  }
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: style === "quad_hammers" ? 0.115 : 0.092,
    bevelEnabled: true,
    bevelSegments: 3,
    steps: 1,
    bevelSize: 0.016,
    bevelThickness: 0.016,
  });
  geo.rotateX(Math.PI / 2);
  return geo;
}

export function createBlade3DRig(
  build: BladeBuild,
  ownerRole?: "player" | "enemy",
  colorOverrides?: { primary?: string; secondary?: string; emissive?: string }
): Blade3DRig {
  const layer = getLayerById(build.layerId);
  const disc = getDiscById(build.discId);
  const tip = getTipById(build.tipId);

  const primaryCol = new THREE.Color(colorOverrides?.primary ?? layer.primaryColor);
  const secondaryCol = new THREE.Color(colorOverrides?.secondary ?? layer.secondaryColor);
  const emissiveCol = new THREE.Color(colorOverrides?.emissive ?? layer.emissiveColor);
  const hasCustomPrimary =
    Boolean(colorOverrides?.primary) &&
    colorOverrides?.primary?.toLowerCase() !== layer.primaryColor.toLowerCase();
  const hasCustomSecondary =
    Boolean(colorOverrides?.secondary) &&
    colorOverrides?.secondary?.toLowerCase() !== layer.secondaryColor.toLowerCase();

  const brushedTex = getBrushedMetalTexture();
  const radialRoughTex = getRadialRoughnessTexture();
  const knurlTex = getKnurledSteelTexture();
  const steelNormalTex = getSteelNormalMap();
  const layerGrainTex = getEnergyLayerGrainTexture();
  const discFaceTex = getAttackDiscTexture(disc.color, disc.accentColor);
  const rubberGripTex = getRubberGripTexture(tip.color);

  const root = new THREE.Group();
  const spinner = new THREE.Group();
  root.add(spinner);

  const layerGroup = new THREE.Group();
  const procLayerGroup = new THREE.Group();
  const glbLayerGroup = new THREE.Group();
  glbLayerGroup.visible = false;
  const discGroup = new THREE.Group();
  const tipGroup = new THREE.Group();
  spinner.add(tipGroup, discGroup, layerGroup);

  const glbUrl = LAYER_GLB_URLS[build.layerId];
  if (glbUrl) {
    void loadLayerBladeGltf(build.layerId).then((gltf) => {
      if (!gltf || !gltf.scene) return;
      const cloned = gltf.scene.clone(true);
      const upgradeGlbMat = (srcMat: THREE.Material): THREE.Material => {
        if (!srcMat) return srcMat;
        const std = srcMat as THREE.MeshStandardMaterial;
        const matName = std.name || "";

        if (matName === "ClearDome") {
          return new THREE.MeshPhysicalMaterial({
            color: 0xffffff,
            transparent: true,
            opacity: 0.10,
            roughness: 0.08,
            metalness: 0.02,
            ior: 1.44,
            reflectivity: 0.34,
            clearcoat: 0.22,
            clearcoatRoughness: 0.10,
            envMapIntensity: 0.34,
            depthWrite: false,
          });
        }

        if (matName === "HunyuanChipEmblem") {
          // Bind this blade's assigned Spirit Chip Emblem sharply beneath the clear lens dome
          const assignedChipTex = getEmblemTexture(layer.chipTexture ?? layer.emblemTexture) ?? std.map ?? null;
          if (assignedChipTex) assignedChipTex.anisotropy = 8;
          return new THREE.MeshStandardMaterial({
            map: assignedChipTex,
            emissiveMap: assignedChipTex,
            emissive: new THREE.Color(0xffffff),
            emissiveIntensity: 0.24,
            color: new THREE.Color(0xffffff),
            metalness: 0.08,
            roughness: 0.30,
            envMapIntensity: 1.25,
          });
        }

        if (matName.startsWith("CoreLayer_")) {
          const isAccentSub =
            matName.includes("vents") || matName.includes("fins") || matName.includes("crystals");
          const coreCol = std.color ? std.color.clone() : secondaryCol.clone();
          if (hasCustomSecondary) coreCol.lerp(secondaryCol, 0.72);
          return new THREE.MeshStandardMaterial({
            color: coreCol,
            emissive: isAccentSub ? coreCol.clone() : emissiveCol.clone(),
            emissiveIntensity: isAccentSub ? 0.34 : 0.12,
            metalness: 0.14,
            roughness: Math.max(std.roughness ?? 0.24, 0.20),
            roughnessMap: layerGrainTex,
            transparent: Boolean(std.transparent),
            opacity: std.opacity ?? 1.0,
            side: std.transparent ? THREE.DoubleSide : THREE.FrontSide,
            envMapIntensity: 1.25,
          });
        }

        if (matName.startsWith("CNCTip_")) {
          const tipCol = std.color ? std.color.clone() : new THREE.Color(0x94a3b8);
          return new THREE.MeshStandardMaterial({
            color: tipCol,
            metalness: Math.max(std.metalness ?? 0.84, 0.84),
            roughness: Math.max(std.roughness ?? 0.28, 0.26),
            normalMap: steelNormalTex,
            normalScale: new THREE.Vector2(0.24, 0.24),
            bumpMap: knurlTex,
            bumpScale: 0.014,
            envMapIntensity: 0.86,
          });
        }

        if (matName.startsWith("CNCDisc")) {
          const discCol = std.color ? std.color.clone() : new THREE.Color(0x475569);
          return new THREE.MeshStandardMaterial({
            color: discCol,
            map: discFaceTex,
            metalness: Math.max(std.metalness ?? 0.80, 0.80),
            roughness: Math.max(std.roughness ?? 0.28, 0.26),
            normalMap: steelNormalTex,
            normalScale: new THREE.Vector2(0.22, 0.22),
            roughnessMap: radialRoughTex,
            envMapIntensity: 0.86,
          });
        }

        if (
          matName.startsWith("BrushedArmorTop_") ||
          matName.startsWith("ArmorRimMetal_") ||
          matName.startsWith("TopProjected_") ||
          matName === "GoldKatanaHilt" ||
          matName === "CenterLockBezel"
        ) {
          const armorCol = std.color ? std.color.clone() : primaryCol.clone();
          if (hasCustomPrimary) armorCol.lerp(primaryCol, 0.56);
          // Lift ultra-dark gunmetal floor slightly so armor bevels catch crisp rim speculars without crushing black
          if (!std.map) {
            const lum = armorCol.r * 0.299 + armorCol.g * 0.587 + armorCol.b * 0.114;
            if (lum < 0.09) armorCol.offsetHSL(0, 0, 0.14);
          }
          if (std.map) std.map.anisotropy = 8;
          const isProjected = matName.startsWith("TopProjected_");
          const isGoldAccent = matName === "GoldKatanaHilt" || matName === "CenterLockBezel";
          return new THREE.MeshStandardMaterial({
            color: armorCol,
            map: std.map ?? null,
            roughnessMap: std.roughnessMap ?? layerGrainTex,
            metalnessMap: std.metalnessMap ?? null,
            metalness: isProjected ? 0.58 : isGoldAccent ? 0.84 : Math.min(0.80, Math.max(0.68, std.metalness ?? 0.76)),
            roughness: isProjected ? 0.24 : 0.22,
            normalMap: isProjected ? null : steelNormalTex,
            normalScale: new THREE.Vector2(0.12, 0.12),
            envMapIntensity: 1.55,
            emissiveMap: std.map ?? null,
            emissive: std.map ? new THREE.Color(0xffffff) : armorCol.clone(),
            emissiveIntensity: std.map ? 0.10 : 0.12,
          });
        }

        const clonedMat = std.clone();
        if (clonedMat.map) {
          clonedMat.map.anisotropy = 8;
        }
        clonedMat.roughness = Math.max(std.roughness ?? 0.34, 0.22);
        clonedMat.envMapIntensity = 1.45;
        return clonedMat;
      };
      cloned.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          const primaryMatName = Array.isArray(m.material) ? m.material[0]?.name : m.material?.name;
          // Swap low-poly baked GLB disc/tip placeholders for customizable high-detail sculpted discGroup + tipGroup
          if (
            FULL_BODY_GLB_IDS.has(build.layerId) &&
            primaryMatName &&
            (primaryMatName.startsWith("CNCDisc") || primaryMatName.startsWith("CNCTip"))
          ) {
            m.visible = false;
            return;
          }
          if (m.geometry) {
            const isDome = primaryMatName?.startsWith("ClearDome");
            m.geometry = getCreasedGlbGeo(m.geometry, isDome ? Math.PI / 2.2 : Math.PI / 5.2);
          }
          m.userData.sharedAssetGeo = true;
          // Avoid 130k shadow-map triangle draws/frame; discGroup + tipGroup + contactShadow provide soft ground shadows
          m.castShadow = false;
          m.receiveShadow = true;
          if (Array.isArray(m.material)) {
            m.material = m.material.map((mat) => upgradeGlbMat(mat));
          } else if (m.material) {
            m.material = upgradeGlbMat(m.material);
          }
        }
      });
      glbLayerGroup.add(cloned);
      glbLayerGroup.visible = true;
      procLayerGroup.visible = false;
    });
  }

  // fallback primary/secondary/emissive already resolved above from colorOverrides or layer defaults
  const layerMat = new THREE.MeshStandardMaterial({
    color: primaryCol,
    metalness: 0.78,
    roughness: 0.28,
    normalMap: steelNormalTex,
    normalScale: new THREE.Vector2(0.28, 0.28),
    roughnessMap: layerGrainTex,
    bumpMap: layerGrainTex,
    bumpScale: 0.008,
    envMapIntensity: 0.92,
    emissive: emissiveCol,
    emissiveIntensity: 0.06,
  });

  // Satin Iridescent Polycarbonate Sub-Frame (controlled specular without white glare)
  const polycarbonateMat = new THREE.MeshStandardMaterial({
    color: secondaryCol,
    metalness: 0.36,
    roughness: 0.22,
    roughnessMap: layerGrainTex,
    transparent: true,
    opacity: 0.95,
    envMapIntensity: 0.88,
    emissive: emissiveCol,
    emissiveIntensity: 0.08,
  });

  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0x8ea0b8,
    metalness: 0.88,
    roughness: 0.24,
    normalMap: steelNormalTex,
    normalScale: new THREE.Vector2(0.30, 0.30),
    bumpMap: brushedTex,
    bumpScale: 0.01,
    roughnessMap: radialRoughTex,
    envMapIntensity: 0.95,
  });

  const goldTrimMat = new THREE.MeshStandardMaterial({
    color: 0xd9ab3e,
    metalness: 0.86,
    roughness: 0.24,
    normalMap: steelNormalTex,
    normalScale: new THREE.Vector2(0.28, 0.28),
    bumpMap: brushedTex,
    bumpScale: 0.01,
    roughnessMap: radialRoughTex,
    envMapIntensity: 0.96,
  });

  const deepPurpleAlloyMat = new THREE.MeshStandardMaterial({
    color: 0x4c1d95,
    metalness: 0.45,
    roughness: 0.22,
    roughnessMap: layerGrainTex,
    envMapIntensity: 0.90,
    emissive: 0x2e1065,
    emissiveIntensity: 0.08,
  });

  const gunmetalMat = new THREE.MeshStandardMaterial({
    color: 0x273244,
    metalness: 0.88,
    roughness: 0.28,
    normalMap: steelNormalTex,
    normalScale: new THREE.Vector2(0.30, 0.30),
    bumpMap: brushedTex,
    bumpScale: 0.012,
    envMapIntensity: 0.92,
  });

  const subChassisMat = new THREE.MeshStandardMaterial({
    color: secondaryCol,
    metalness: 0.20,
    roughness: 0.24,
    roughnessMap: layerGrainTex,
    envMapIntensity: 0.82,
    emissive: secondaryCol,
    emissiveIntensity: 0.05,
  });

  const neonTrimMat = new THREE.MeshStandardMaterial({
    color: emissiveCol,
    emissive: emissiveCol,
    emissiveIntensity: 0.34,
    metalness: 0.22,
    roughness: 0.24,
  });

  const darkOutlineMat = new THREE.MeshBasicMaterial({
    color: 0x040712,
    side: THREE.BackSide,
  });

  // === PART 2 MATERIAL: Smooth CNC Machined Attack / Forge Disc (zero side-wall speckle) ===
  const discMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: discFaceTex,
    metalness: 0.84,
    roughness: 0.26,
    roughnessMap: radialRoughTex,
    bumpMap: getKnurlBumpTexture(),
    bumpScale: 0.008,
    envMapIntensity: 0.88,
  });

  const discAccentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(disc.accentColor),
    emissive: new THREE.Color(disc.accentColor),
    emissiveIntensity: 0.20,
    metalness: 0.58,
    roughness: 0.26,
    envMapIntensity: 0.80,
  });

  // === PART 3 MATERIAL: Textured Rubber / Knurled Steel Performance Tip ===
  const isRubberTip = tip.tipStyle === "rubber_flat" || tip.tipStyle === "xtreme_star";
  const tipMat = new THREE.MeshStandardMaterial({
    color: isRubberTip ? 0xffffff : new THREE.Color(tip.color),
    map: isRubberTip ? rubberGripTex : undefined,
    metalness: tip.tipStyle === "metal_ball" ? 0.90 : isRubberTip ? 0.04 : 0.48,
    roughness: isRubberTip ? 0.72 : 0.24,
    bumpMap: isRubberTip ? rubberGripTex : undefined,
    bumpScale: isRubberTip ? 0.010 : 0,
    envMapIntensity: isRubberTip ? 0.45 : 0.88,
    emissive: new THREE.Color(tip.color),
    emissiveIntensity: 0.04,
  });

  const knurledSteelMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    metalness: 0.88,
    roughness: 0.26,
    bumpMap: knurlTex,
    bumpScale: 0.010,
    envMapIntensity: 0.90,
  });

  const outlineMeshes: THREE.Mesh[] = [];
  const registerShadowMesh = (mesh: THREE.Mesh) => {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
  };
  const addWithOutline = (parent: THREE.Group, mesh: THREE.Mesh, scaleOut = 1.032) => {
    registerShadowMesh(mesh);
    parent.add(mesh);
    const outline = new THREE.Mesh(mesh.geometry, darkOutlineMat);
    outline.position.copy(mesh.position);
    outline.rotation.copy(mesh.rotation);
    outline.scale.copy(mesh.scale).multiplyScalar(scaleOut);
    parent.add(outline);
    outlineMeshes.push(outline);
  };

  // === 1. PERFORMANCE TIP ASSEMBLY (Stepped Lock Collar + Knurled Steel Barrel + Fluted Gear Ribs + Textured Driver) ===
  const ratchetProfile = [
    new THREE.Vector2(0.18, 0.175),
    new THREE.Vector2(0.255, 0.195),
    new THREE.Vector2(0.32, 0.245),
    new THREE.Vector2(0.33, 0.285),
    new THREE.Vector2(0.22, 0.295),
    new THREE.Vector2(0.17, 0.275),
  ];
  const tipCollar = new THREE.Mesh(
    new THREE.LatheGeometry(ratchetProfile, 36),
    layer.shapeStyle === "prism_star" ? deepPurpleAlloyMat : subChassisMat
  );
  registerShadowMesh(tipCollar);
  tipGroup.add(tipCollar);

  // Knurled machined steel upper driver barrel + chamfered retention lip
  const knurledBarrel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.195, 0.17, 0.11, 32),
    knurledSteelMat
  );
  knurledBarrel.position.y = 0.145;
  registerShadowMesh(knurledBarrel);
  tipGroup.add(knurledBarrel);

  // 14 crisp vertical gear splines around bit shaft
  const fluteMat =
    layer.shapeStyle === "serrated_drake" ||
    layer.shapeStyle === "prism_star" ||
    layer.shapeStyle === "fang_valkyrie"
      ? goldTrimMat
      : knurledSteelMat;
  for (let f = 0; f < 14; f++) {
    const fa = (f / 14) * Math.PI * 2;
    const flute = new THREE.Mesh(new THREE.BoxGeometry(0.030, 0.125, 0.042), fluteMat);
    flute.position.set(Math.cos(fa) * 0.20, 0.165, Math.sin(fa) * 0.20);
    flute.rotation.y = -fa;
    tipGroup.add(flute);
  }

  if (tip.tipStyle === "rubber_flat" || tip.tipStyle === "xtreme_star") {
    const driverShroud = new THREE.Mesh(
      new THREE.CylinderGeometry(0.195, 0.172, 0.068, 24),
      knurledSteelMat
    );
    driverShroud.position.y = 0.148;
    registerShadowMesh(driverShroud);
    tipGroup.add(driverShroud);

    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.215, 0.145, 24), tipMat);
    shaft.position.y = 0.075;
    registerShadowMesh(shaft);
    tipGroup.add(shaft);
    const gripRing = new THREE.Mesh(new THREE.TorusGeometry(0.198, 0.022, 10, 28), knurledSteelMat);
    gripRing.rotation.x = Math.PI / 2;
    gripRing.position.y = 0.042;
    tipGroup.add(gripRing);

    if (tip.tipStyle === "xtreme_star") {
      for (let i = 0; i < 8; i++) {
        const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.050, 0.095, 0.095), tipMat);
        const a = (i / 8) * Math.PI * 2;
        tooth.position.set(Math.cos(a) * 0.205, 0.070, Math.sin(a) * 0.205);
        tooth.rotation.y = -a;
        tipGroup.add(tooth);
      }
    }
  } else if (tip.tipStyle === "wide_defense") {
    const dishGuard = new THREE.Mesh(new THREE.ConeGeometry(0.39, 0.20, 28), tipMat);
    dishGuard.rotation.x = Math.PI;
    dishGuard.position.y = 0.10;
    registerShadowMesh(dishGuard);
    tipGroup.add(dishGuard);
    const defenseNub = new THREE.Mesh(new THREE.SphereGeometry(0.065, 16, 12), chromeMat);
    defenseNub.position.y = 0.022;
    tipGroup.add(defenseNub);
    const guardRim = new THREE.Mesh(new THREE.TorusGeometry(0.37, 0.028, 10, 32), chromeMat);
    guardRim.rotation.x = Math.PI / 2;
    guardRim.position.y = 0.185;
    tipGroup.add(guardRim);
    for (let r = 0; r < 6; r++) {
      const ra = (r / 6) * Math.PI * 2;
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.024, 0.036), knurledSteelMat);
      rib.position.set(Math.cos(ra) * 0.24, 0.155, Math.sin(ra) * 0.24);
      rib.rotation.y = -ra;
      tipGroup.add(rib);
    }
  } else if (tip.tipStyle === "bearing_sharp") {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.185, 0.22, 24), tipMat);
    cone.rotation.x = Math.PI;
    cone.position.y = 0.11;
    registerShadowMesh(cone);
    tipGroup.add(cone);
    const bearingRace = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.022, 10, 24), chromeMat);
    bearingRace.rotation.x = Math.PI / 2;
    bearingRace.position.y = 0.155;
    tipGroup.add(bearingRace);
    for (let b = 0; b < 8; b++) {
      const ba = (b / 8) * Math.PI * 2;
      const bb = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 8), chromeMat);
      bb.position.set(Math.cos(ba) * 0.16, 0.155, Math.sin(ba) * 0.16);
      tipGroup.add(bb);
    }
  } else if (tip.tipStyle === "metal_ball") {
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.205, 0.125, 0.135, 24), tipMat);
    collar.position.y = 0.135;
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.105, 20, 20), chromeMat);
    ball.position.y = 0.072;
    registerShadowMesh(collar);
    tipGroup.add(collar);
    registerShadowMesh(ball);
    tipGroup.add(ball);
  } else {
    const semiFlat = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.095, 0.19, 24), tipMat);
    semiFlat.position.y = 0.105;
    registerShadowMesh(semiFlat);
    tipGroup.add(semiFlat);
    const lowerStep = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.02, 8, 24), knurledSteelMat);
    lowerStep.rotation.x = Math.PI / 2;
    lowerStep.position.y = 0.085;
    tipGroup.add(lowerStep);
  }

  // === 2. SCULPTED CNC ATTACK / FORGE DISC CHASSIS (Distinct per discStyle, crisp silhouettes) ===
  const discChassisRadius =
    disc.discStyle === "perimeter_ring" ? 0.67 : disc.discStyle === "quad_hammers" ? 0.64 : 0.61;
  const discLatheProfile = [
    new THREE.Vector2(0.28, 0.255),
    new THREE.Vector2(discChassisRadius - 0.10, 0.255),
    new THREE.Vector2(discChassisRadius, 0.295),
    new THREE.Vector2(discChassisRadius, 0.355),
    new THREE.Vector2(discChassisRadius - 0.05, 0.395),
    new THREE.Vector2(0.32, 0.395),
  ];
  const baseDisc = new THREE.Mesh(new THREE.LatheGeometry(discLatheProfile, 40), discMat);
  registerShadowMesh(baseDisc);
  discGroup.add(baseDisc);

  const topDiscPlate = new THREE.Mesh(
    new THREE.CylinderGeometry(discChassisRadius - 0.03, discChassisRadius - 0.03, 0.022, 36),
    discMat
  );
  topDiscPlate.position.y = 0.388;
  registerShadowMesh(topDiscPlate);
  discGroup.add(topDiscPlate);

  const innerSpinTrack = new THREE.Mesh(
    new THREE.TorusGeometry(discChassisRadius * 0.68, 0.022, 10, 36),
    discAccentMat
  );
  innerSpinTrack.rotation.x = Math.PI / 2;
  innerSpinTrack.position.y = 0.325;
  discGroup.add(innerSpinTrack);

  // Per-disc structural architecture
  if (disc.discStyle === "perimeter_ring") {
    const outerGuard = new THREE.Mesh(
      new THREE.TorusGeometry(discChassisRadius + 0.035, 0.036, 12, 44),
      knurledSteelMat
    );
    outerGuard.rotation.x = Math.PI / 2;
    outerGuard.position.y = 0.325;
    registerShadowMesh(outerGuard);
    discGroup.add(outerGuard);
  } else if (disc.discStyle === "quad_hammers") {
    for (let c = 0; c < 2; c++) {
      const brace = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.035, 0.14), knurledSteelMat);
      brace.position.y = 0.305;
      brace.rotation.y = c * (Math.PI / 2) + Math.PI / 4;
      discGroup.add(brace);
    }
  } else if (disc.discStyle === "aerodynamic_fins") {
    const intakeCollar = new THREE.Mesh(
      new THREE.TorusGeometry(discChassisRadius - 0.02, 0.020, 8, 36),
      discAccentMat
    );
    intakeCollar.rotation.x = Math.PI / 2;
    intakeCollar.position.y = 0.362;
    discGroup.add(intakeCollar);
  } else if (disc.discStyle === "eccentric_star") {
    const starCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.50, 0.045, 5), discAccentMat);
    starCollar.position.y = 0.345;
    discGroup.add(starCollar);
  } else {
    const billetStep = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.52, 0.042, 24), knurledSteelMat);
    billetStep.position.y = 0.348;
    discGroup.add(billetStep);
  }

  const lugCount =
    disc.discStyle === "quad_hammers"
      ? 4
      : disc.discStyle === "eccentric_star"
      ? 5
      : disc.discStyle === "perimeter_ring"
      ? 8
      : 6;
  const lugGeo = createSculptedLugGeo(disc.discStyle);
  for (let i = 0; i < lugCount; i++) {
    const a = (i / lugCount) * Math.PI * 2;
    const lugRadius =
      disc.discStyle === "perimeter_ring" ? 0.61 : disc.discStyle === "quad_hammers" ? 0.56 : 0.55;
    const lug = new THREE.Mesh(lugGeo, i % 2 === 0 ? discMat : chromeMat);
    lug.position.set(Math.cos(a) * lugRadius, 0.372, Math.sin(a) * lugRadius);
    lug.rotation.y = -a + (disc.discStyle === "aerodynamic_fins" ? 0.36 : 0);
    registerShadowMesh(lug);
    discGroup.add(lug);

    const rivet = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.028, 6), goldTrimMat);
    rivet.position.set(Math.cos(a) * (lugRadius + 0.02), 0.382, Math.sin(a) * (lugRadius + 0.02));
    discGroup.add(rivet);

    const vent = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.034, 0.105), discAccentMat);
    vent.position.set(Math.cos(a) * (lugRadius + 0.08), 0.318, Math.sin(a) * (lugRadius + 0.08));
    vent.rotation.y = -a;
    discGroup.add(vent);
  }

  // === 3. HIGH-POLY AAA MULTI-LAYERED ARCHITECTURE (All 6 Blades) ===
  const style = layer.shapeStyle;
  const mainWingGeo = createSculptedArmorPlate(style, false);
  const crestPlateGeo = createSculptedArmorPlate(style, true);
  const lockProngGeo = createSculptedLockProng();

  const buildContouredUnderChassis = (hullMat: THREE.Material, ribCount: number) => {
    const hullProfile = [
      new THREE.Vector2(0.38, 0.29),
      new THREE.Vector2(0.68, 0.30),
      new THREE.Vector2(0.84, 0.34),
      new THREE.Vector2(0.87, 0.39),
      new THREE.Vector2(0.76, 0.435),
      new THREE.Vector2(0.46, 0.44),
      new THREE.Vector2(0.38, 0.41),
    ];
    const hull = new THREE.Mesh(new THREE.LatheGeometry(hullProfile, 48), hullMat);
    registerShadowMesh(hull);
    layerGroup.add(hull);

    for (let r = 0; r < ribCount; r++) {
      const ra = (r / ribCount) * Math.PI * 2;
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.075, 0.105), hullMat);
      rib.position.set(Math.cos(ra) * 0.84, 0.36, Math.sin(ra) * 0.84);
      rib.rotation.y = -ra + (style === "aero_turbine" ? 0.35 : 0);
      registerShadowMesh(rib);
      layerGroup.add(rib);
    }

    const moatGlow = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.024, 12, 48), neonTrimMat);
    moatGlow.rotation.x = Math.PI / 2;
    moatGlow.position.y = 0.455;
    layerGroup.add(moatGlow);
  };

  const buildSubstantialEmblemFrame = (
    gearMat: THREE.Material,
    prongMat: THREE.Material,
    prongCount: number,
    prongOffsetAngle: number
  ) => {
    const gearBase = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.48, 0.085, 48), gearMat);
    gearBase.position.y = 0.475;
    registerShadowMesh(gearBase);
    layerGroup.add(gearBase);

    for (let g = 0; g < 20; g++) {
      const ga = (g / 20) * Math.PI * 2;
      const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.075, 0.035), gearMat);
      tooth.position.set(Math.cos(ga) * 0.445, 0.485, Math.sin(ga) * 0.445);
      tooth.rotation.y = -ga;
      layerGroup.add(tooth);
    }

    const chromeFrameProfile = [
      new THREE.Vector2(0.295, 0.548),
      new THREE.Vector2(0.335, 0.556),
      new THREE.Vector2(0.395, 0.535),
      new THREE.Vector2(0.432, 0.505),
      new THREE.Vector2(0.295, 0.505),
    ];
    const chromeBezel = new THREE.Mesh(
      new THREE.LatheGeometry(chromeFrameProfile, 48),
      chromeMat
    );
    registerShadowMesh(chromeBezel);
    layerGroup.add(chromeBezel);

    for (let p = 0; p < prongCount; p++) {
      const pa = (p / prongCount) * Math.PI * 2 + prongOffsetAngle;
      const prongUnit = new THREE.Group();
      prongUnit.rotation.y = pa;

      const sculptedProng = new THREE.Mesh(lockProngGeo, prongMat);
      sculptedProng.position.set(0.455, 0.555, 0);
      addWithOutline(prongUnit, sculptedProng, 1.016);

      const lockSlot = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.024, 0.034), gunmetalMat);
      lockSlot.position.set(0.445, 0.585, 0);
      prongUnit.add(lockSlot);

      layerGroup.add(prongUnit);
    }
  };

  if (style === "serrated_drake") {
    // ATTACK (Inferno Drake): 4 crimson swept dragon wings + overlapping gold crest plates + sculpted chrome claws
    buildContouredUnderChassis(subChassisMat, 12);
    const chromeFangGeo = createChromeClawTip();

    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const bladeUnit = new THREE.Group();
      bladeUnit.rotation.y = a;

      const mainBlade = new THREE.Mesh(mainWingGeo, layerMat);
      mainBlade.position.y = 0.505;
      addWithOutline(bladeUnit, mainBlade, 1.016);

      const goldCrest = new THREE.Mesh(crestPlateGeo, goldTrimMat);
      goldCrest.position.y = 0.552;
      registerShadowMesh(goldCrest);
      bladeUnit.add(goldCrest);

      const chromeFang = new THREE.Mesh(chromeFangGeo, chromeMat);
      chromeFang.position.set(0.84, 0.50, -0.10);
      chromeFang.rotation.y = 0.28;
      registerShadowMesh(chromeFang);
      bladeUnit.add(chromeFang);

      const seamGroove = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.035, 0.11), gunmetalMat);
      seamGroove.position.set(0.68, 0.515, -0.14);
      seamGroove.rotation.y = 0.26;
      bladeUnit.add(seamGroove);

      const chromeJoint = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.045, 0.17), chromeMat);
      chromeJoint.position.set(0.73, 0.558, 0.10);
      chromeJoint.rotation.y = -0.32;
      bladeUnit.add(chromeJoint);

      const boltPin = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.025, 6), goldTrimMat);
      boltPin.position.set(0.79, 0.578, -0.02);
      bladeUnit.add(boltPin);

      const plasmaSlit = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.022, 0.045), neonTrimMat);
      plasmaSlit.position.set(0.61, 0.485, 0.19);
      plasmaSlit.rotation.y = -0.42;
      bladeUnit.add(plasmaSlit);

      layerGroup.add(bladeUnit);
    }

    buildSubstantialEmblemFrame(goldTrimMat, goldTrimMat, 4, Math.PI / 4);
  } else if (style === "hex_bastion") {
    // DEFENSE (Aegis Leviathan): Contoured cobalt alloy core + 3 massive swept silver bunker shields + cobalt bolsters
    buildContouredUnderChassis(subChassisMat, 12);

    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const bladeUnit = new THREE.Group();
      bladeUnit.rotation.y = a;

      const silverArmor = new THREE.Mesh(mainWingGeo, chromeMat);
      silverArmor.position.y = 0.51;
      addWithOutline(bladeUnit, silverArmor, 1.016);

      const cobaltCrest = new THREE.Mesh(crestPlateGeo, subChassisMat);
      cobaltCrest.position.y = 0.555;
      registerShadowMesh(cobaltCrest);
      bladeUnit.add(cobaltCrest);

      const damperGroove = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.036, 0.14), gunmetalMat);
      damperGroove.position.set(0.70, 0.525, -0.16);
      bladeUnit.add(damperGroove);

      const hexFastener = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 6), chromeMat);
      hexFastener.position.set(0.76, 0.575, 0.12);
      bladeUnit.add(hexFastener);

      const voltSlit = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.03, 0.34), neonTrimMat);
      voltSlit.position.set(0.90, 0.495, 0);
      bladeUnit.add(voltSlit);

      layerGroup.add(bladeUnit);
    }

    buildSubstantialEmblemFrame(subChassisMat, chromeMat, 3, 0.52);
  } else if (style === "aero_turbine") {
    // STAMINA (Vortex Garuda): Emerald alloy hull + sculpted Lathe chrome outer aero-shroud + 8 turbine stator vanes + 3 chrome talon crests
    buildContouredUnderChassis(subChassisMat, 16);

    const shroudProfile = [
      new THREE.Vector2(0.73, 0.42),
      new THREE.Vector2(0.89, 0.415),
      new THREE.Vector2(0.955, 0.46),
      new THREE.Vector2(0.91, 0.505),
      new THREE.Vector2(0.76, 0.495),
      new THREE.Vector2(0.73, 0.42),
    ];
    const chromeShroud = new THREE.Mesh(
      new THREE.LatheGeometry(shroudProfile, 48),
      chromeMat
    );
    registerShadowMesh(chromeShroud);
    layerGroup.add(chromeShroud);

    // 8 internal swept jet-turbine stator blades
    for (let v = 0; v < 8; v++) {
      const va = (v / 8) * Math.PI * 2;
      const stator = new THREE.Mesh(mainWingGeo, v % 2 === 0 ? chromeMat : subChassisMat);
      stator.rotation.y = va + 0.34;
      stator.position.y = 0.485;
      registerShadowMesh(stator);
      layerGroup.add(stator);
    }

    // 3 overlapping raised swept chrome cyclone talon crests
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const talonUnit = new THREE.Group();
      talonUnit.rotation.y = a;

      const talonCrest = new THREE.Mesh(crestPlateGeo, chromeMat);
      talonCrest.position.y = 0.54;
      addWithOutline(talonUnit, talonCrest, 1.015);

      const intakeSlot = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.032, 0.09), gunmetalMat);
      intakeSlot.position.set(0.68, 0.545, -0.10);
      intakeSlot.rotation.y = 0.25;
      talonUnit.add(intakeSlot);

      const limeVein = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.024, 0.042), neonTrimMat);
      limeVein.position.set(0.76, 0.562, 0.08);
      limeVein.rotation.y = -0.3;
      talonUnit.add(limeVein);

      layerGroup.add(talonUnit);
    }

    buildSubstantialEmblemFrame(subChassisMat, chromeMat, 3, 0.52);
  } else if (style === "prism_star") {
    // BALANCE (Chronos Prism): Contoured royal purple metallic alloy + 4 thick layered curved antique-gold armor blades
    buildContouredUnderChassis(deepPurpleAlloyMat, 12);

    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const bladeUnit = new THREE.Group();
      bladeUnit.rotation.y = a;

      const mainBlade = new THREE.Mesh(mainWingGeo, goldTrimMat);
      mainBlade.position.y = 0.505;
      addWithOutline(bladeUnit, mainBlade, 1.015);

      const upperCrest = new THREE.Mesh(crestPlateGeo, goldTrimMat);
      upperCrest.position.y = 0.552;
      registerShadowMesh(upperCrest);
      bladeUnit.add(upperCrest);

      const seamGroove = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.036, 0.12), gunmetalMat);
      seamGroove.position.set(0.68, 0.515, -0.14);
      seamGroove.rotation.y = 0.28;
      bladeUnit.add(seamGroove);

      const chromeBracket = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.045, 0.19), chromeMat);
      chromeBracket.position.set(0.75, 0.558, 0.12);
      chromeBracket.rotation.y = -0.32;
      registerShadowMesh(chromeBracket);
      bladeUnit.add(chromeBracket);

      const boltPin = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.025, 6), chromeMat);
      boltPin.position.set(0.82, 0.578, -0.02);
      bladeUnit.add(boltPin);

      const plasmaSlit = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.022, 0.045), neonTrimMat);
      plasmaSlit.position.set(0.60, 0.485, 0.20);
      plasmaSlit.rotation.y = -0.45;
      bladeUnit.add(plasmaSlit);

      layerGroup.add(bladeUnit);
    }

    buildSubstantialEmblemFrame(goldTrimMat, goldTrimMat, 4, Math.PI / 4);
  } else if (style === "fang_valkyrie") {
    // ULTRA ATTACK (Raijin Fang EX): Cobalt alloy hull + 3 swept gold thunder sabers + overlapping chrome uppercut blades & dorsal fins
    buildContouredUnderChassis(subChassisMat, 12);

    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const bladeUnit = new THREE.Group();
      bladeUnit.rotation.y = a;

      const mainBlade = new THREE.Mesh(mainWingGeo, goldTrimMat);
      mainBlade.position.y = 0.505;
      addWithOutline(bladeUnit, mainBlade, 1.016);

      const saberCrest = new THREE.Mesh(crestPlateGeo, chromeMat);
      saberCrest.position.y = 0.55;
      registerShadowMesh(saberCrest);
      bladeUnit.add(saberCrest);

      const dorsalHorn = new THREE.Mesh(new THREE.ConeGeometry(0.105, 0.34, 4), chromeMat);
      dorsalHorn.rotation.z = -Math.PI * 0.34;
      dorsalHorn.position.set(0.76, 0.59, -0.08);
      registerShadowMesh(dorsalHorn);
      bladeUnit.add(dorsalHorn);

      const coilSeam = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.036, 0.10), gunmetalMat);
      coilSeam.position.set(0.64, 0.515, 0.08);
      bladeUnit.add(coilSeam);

      const voltConduit = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.024, 0.042), neonTrimMat);
      voltConduit.position.set(0.70, 0.562, -0.04);
      bladeUnit.add(voltConduit);

      layerGroup.add(bladeUnit);
    }

    buildSubstantialEmblemFrame(goldTrimMat, goldTrimMat, 3, 0.52);
  } else {
    // REAVER (Eclipse Scythe): Dark violet alloy hull + dual giant sweeping crescent scythes + chrome razor edge + raised rose spines
    buildContouredUnderChassis(deepPurpleAlloyMat, 12);

    for (let i = 0; i < 2; i++) {
      const a = i * Math.PI;
      const bladeUnit = new THREE.Group();
      bladeUnit.rotation.y = a;

      const mainScythe = new THREE.Mesh(mainWingGeo, polycarbonateMat);
      mainScythe.position.y = 0.50;
      addWithOutline(bladeUnit, mainScythe, 1.016);

      const crimsonSpine = new THREE.Mesh(crestPlateGeo, layerMat);
      crimsonSpine.position.y = 0.548;
      registerShadowMesh(crimsonSpine);
      bladeUnit.add(crimsonSpine);

      const chromeCrescent = new THREE.Mesh(
        new THREE.TorusGeometry(0.89, 0.036, 10, 32, Math.PI * 0.68),
        chromeMat
      );
      chromeCrescent.rotation.x = Math.PI / 2;
      chromeCrescent.rotation.z = -Math.PI * 0.34;
      chromeCrescent.position.y = 0.475;
      bladeUnit.add(chromeCrescent);

      const chromeLock = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.045, 0.20), chromeMat);
      chromeLock.position.set(0.68, 0.558, 0.04);
      bladeUnit.add(chromeLock);

      const siphonSlit = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.025, 0.045), neonTrimMat);
      siphonSlit.position.set(0.76, 0.562, -0.08);
      siphonSlit.rotation.y = 0.3;
      bladeUnit.add(siphonSlit);

      layerGroup.add(bladeUnit);
    }

    buildSubstantialEmblemFrame(deepPurpleAlloyMat, chromeMat, 4, Math.PI / 4);
  }

  const emblemTex = getEmblemTexture(layer.chipTexture ?? layer.emblemTexture);
  const badgeMat = emblemTex
    ? new THREE.MeshPhysicalMaterial({
        map: emblemTex,
        emissive: emissiveCol,
        emissiveIntensity: 0.18,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        roughness: 0.14,
        metalness: 0.16,
      })
    : neonTrimMat;

  // Clean flat top CircleGeometry cap so every circular cutscene Beast Chip renders distortion-free
  const badge = new THREE.Mesh(new THREE.CircleGeometry(0.295, 36), badgeMat);
  badge.rotation.x = -Math.PI / 2;
  badge.position.y = 0.556;
  layerGroup.add(badge);

  // Subtle translucent convex crystal dome over EVERY emblem chip
  const clearLens = new THREE.Mesh(
    new THREE.SphereGeometry(0.302, 36, 16, 0, Math.PI * 2, 0, 0.42),
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.15,
      roughness: 0.09,
      metalness: 0.02,
      ior: 1.52,
      reflectivity: 0.82,
      clearcoat: 0.85,
      clearcoatRoughness: 0.08,
      envMapIntensity: 1.35,
      depthWrite: false,
    })
  );
  clearLens.position.y = 0.284;
  layerGroup.add(clearLens);

  while (layerGroup.children.length > 0) {
    procLayerGroup.add(layerGroup.children[0]);
  }
  layerGroup.add(procLayerGroup, glbLayerGroup);

  // === 4. BLADE-MATCHED ROTATIONAL MOTION BLUR & AERODYNAMIC WIND SHEAR (GLSL) ===
  const vfxTheme = {
    ...getBladeVfxTheme(build.layerId),
    ...(colorOverrides?.primary ? { primaryHex: primaryCol.getHex() } : {}),
    ...(colorOverrides?.secondary ? { secondaryHex: secondaryCol.getHex() } : {}),
    ...(colorOverrides?.emissive
      ? { emissiveHex: emissiveCol.getHex(), runeCss: colorOverrides.emissive }
      : {}),
  };
  const windRibbons: THREE.Mesh[] = [];
  const ribbonColor = emissiveCol.clone().lerp(secondaryCol, 0.32);
  const ribbonShaderMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0.2 },
      uColor: { value: ribbonColor },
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
      uniform float uIntensity;
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        float tipTaper = sin(clamp(vUv.x, 0.0, 1.0) * 3.14159265);
        tipTaper = pow(tipTaper, 1.6);
        float coreFade = sin(clamp(vUv.y, 0.0, 1.0) * 3.14159265);
        float streak = 0.72 + 0.28 * sin(vUv.x * 18.0 - uTime * 16.0);
        float alpha = tipTaper * coreFade * streak * uIntensity * 0.42;
        gl_FragColor = vec4(uColor, clamp(alpha, 0.0, 0.45));
      }
    `,
  });
  for (let i = 0; i < 2; i++) {
    const ribbonGeo = new THREE.TorusGeometry(0.96 + i * 0.11, 0.014, 8, 56, Math.PI * 0.92);
    const ribbon = new THREE.Mesh(ribbonGeo, ribbonShaderMat);
    ribbon.rotation.x = Math.PI / 2 + (i % 2 === 0 ? 0.09 : -0.09);
    ribbon.rotation.z = i * Math.PI;
    ribbon.position.y = 0.36 + i * 0.06;
    spinner.add(ribbon);
    windRibbons.push(ribbon);
  }

  // Smooth Gaussian radial-feathered angular smear halo (replaces harsh solid RingGeometry)
  const smearMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0.25 },
      uColor: { value: new THREE.Color(emissiveCol) },
      uSecondary: { value: new THREE.Color(secondaryCol) },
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
      uniform float uIntensity;
      uniform vec3 uColor;
      uniform vec3 uSecondary;
      varying vec2 vUv;
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        float ang = atan(p.y, p.x);
        float radialMask = exp(-pow((r - 0.78) / 0.15, 2.0)) * smoothstep(1.0, 0.88, r) * smoothstep(0.42, 0.62, r);
        float blades = pow(0.5 + 0.5 * sin(ang * 3.0 + uTime * 22.0), 1.9);
        float wisps = pow(0.5 + 0.5 * sin(ang * 6.0 - uTime * 14.0 + r * 8.0), 2.2);
        vec3 col = mix(uColor, uSecondary, wisps * 0.45);
        float alpha = radialMask * (0.28 + 0.52 * blades + 0.25 * wisps) * uIntensity * 0.42;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.45));
      }
    `,
  });
  const smearRing = new THREE.Mesh(new THREE.PlaneGeometry(2.38, 2.38), smearMat);
  smearRing.rotation.x = -Math.PI / 2;
  smearRing.position.y = 0.41;
  spinner.add(smearRing);

  // Two counter-sweeping feathered wind-shear crescents matched to blade elemental colors
  const turbineBlades: THREE.Mesh[] = [];
  for (let i = 0; i < 2; i++) {
    const shearMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uIntensity: { value: 0.2 },
        uColor: { value: new THREE.Color(i === 0 ? vfxTheme.secondaryHex : vfxTheme.emissiveHex) },
        uPhase: { value: i * 3.14159 },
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
        uniform float uIntensity;
        uniform vec3 uColor;
        uniform float uPhase;
        varying vec2 vUv;
        void main() {
          vec2 p = (vUv - 0.5) * 2.0;
          float r = length(p);
          float ang = atan(p.y, p.x);
          float radBand = exp(-pow((r - 0.88) / 0.08, 2.0)) * smoothstep(1.0, 0.92, r);
          float sweep = pow(0.5 + 0.5 * cos(ang * 2.0 + uTime * 19.0 + uPhase), 4.0);
          float alpha = radBand * sweep * uIntensity * 0.48;
          gl_FragColor = vec4(uColor, clamp(alpha, 0.0, 0.48));
        }
      `,
    });
    const arc = new THREE.Mesh(new THREE.PlaneGeometry(2.44, 2.44), shearMat);
    arc.rotation.x = -Math.PI / 2;
    arc.position.y = 0.43 - i * 0.04;
    spinner.add(arc);
    turbineBlades.push(arc);
  }

  // === 4B. SMOOTH ORBITAL PLASMA FILAMENTS & CIRCULAR BOKEH SPARK EMBERS ===
  const electricArcs: THREE.Mesh[] = [];
  const arcPrimary = style === "prism_star" ? 0xc084fc : emissiveCol;
  const ringAccent =
    style === "serrated_drake" || style === "prism_star" || style === "fang_valkyrie"
      ? 0xfacc15
      : secondaryCol;

  const arcShaderMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0.5 },
      uColor: { value: new THREE.Color(arcPrimary) },
      uHotColor: { value: new THREE.Color(0xf8fafc) },
    },
    transparent: true,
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
      uniform float uIntensity;
      uniform vec3 uColor;
      uniform vec3 uHotColor;
      varying vec2 vUv;
      void main() {
        float ends = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);
        float core = pow(sin(clamp(vUv.y, 0.0, 1.0) * 3.14159265), 1.4);
        float packet = pow(0.5 + 0.5 * sin(vUv.x * 18.8495 - uTime * 15.0), 3.0);
        vec3 col = mix(uColor, uHotColor, packet * 0.55);
        float alpha = ends * core * (0.38 + 0.62 * packet) * uIntensity * 0.92;
        gl_FragColor = vec4(col * 1.25, clamp(alpha, 0.0, 0.95));
      }
    `,
  });

  // 3 High-segment smooth multi-harmonic plasma filaments wrapping perimeter (zero jagged kinks)
  for (let a = 0; a < 3; a++) {
    const baseAngle = (a / 3) * Math.PI * 2;
    const pts: THREE.Vector3[] = [];
    for (let k = 0; k <= 20; k++) {
      const t = k / 20;
      const ang = baseAngle + t * Math.PI * 0.92;
      const rad = 1.04 + 0.09 * Math.sin(t * Math.PI * 3.0 + a);
      const h = 0.30 + 0.14 * Math.sin(t * Math.PI * 2.0 + a * 1.6);
      pts.push(new THREE.Vector3(Math.cos(ang) * rad, h, Math.sin(ang) * rad));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const boltGeo = new THREE.TubeGeometry(curve, 44, 0.016, 8, false);
    const bolt = new THREE.Mesh(boltGeo, arcShaderMat);
    spinner.add(bolt);
    electricArcs.push(bolt);
  }

  const orbitalPlasmaMat = arcShaderMat.clone();
  orbitalPlasmaMat.uniforms.uColor.value = new THREE.Color(ringAccent);
  const orbitalPlasmaRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.06, 0.012, 8, 64, Math.PI * 1.15),
    orbitalPlasmaMat
  );
  orbitalPlasmaRing.rotation.x = Math.PI / 2 + 0.07;
  orbitalPlasmaRing.position.y = 0.40;
  spinner.add(orbitalPlasmaRing);
  electricArcs.push(orbitalPlasmaRing);

  // Circular Bokeh Glow Sparks (custom ShaderMaterial removes GPU square points)
  const sCount = 28;
  const sPos = new Float32Array(sCount * 3);
  const sPhase = new Float32Array(sCount);
  for (let s = 0; s < sCount; s++) {
    const ang = (s / sCount) * Math.PI * 2 + Math.random() * 0.25;
    const rad = 0.86 + Math.random() * 0.36;
    sPos[s * 3] = Math.cos(ang) * rad;
    sPos[s * 3 + 1] = 0.20 + Math.random() * 0.46;
    sPos[s * 3 + 2] = Math.sin(ang) * rad;
    sPhase[s] = Math.random() * Math.PI * 2;
  }
  const sGeo = new THREE.BufferGeometry();
  sGeo.setAttribute("position", new THREE.BufferAttribute(sPos, 3));
  sGeo.setAttribute("aPhase", new THREE.BufferAttribute(sPhase, 1));
  const sparkShaderMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0.4 },
      uColor: { value: new THREE.Color(emissiveCol) },
      uSize: { value: 22.0 },
    },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    vertexShader: `
      attribute float aPhase;
      uniform float uTime;
      uniform float uSize;
      varying float vTwinkle;
      void main() {
        vTwinkle = 0.45 + 0.55 * sin(uTime * 8.0 + aPhase * 3.0);
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = clamp(uSize / max(1.0, -mvPosition.z), 2.5, 11.0);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      uniform float uIntensity;
      uniform vec3 uColor;
      varying float vTwinkle;
      void main() {
        vec2 c = gl_PointCoord - vec2(0.5);
        float d2 = dot(c, c);
        if (d2 > 0.25) discard;
        float glow = exp(-d2 * 18.0);
        gl_FragColor = vec4(mix(uColor, vec3(1.0), glow * 0.45), glow * vTwinkle * uIntensity * 0.72);
      }
    `,
  });
  const sparkEmbers = new THREE.Points(sGeo, sparkShaderMat);
  spinner.add(sparkEmbers);

  // === 5. BLADE-MATCHED ELEMENTAL SPIRIT AWAKENING AURA ===
  const auraShell = new THREE.Group();
  auraShell.visible = false;

  // Sleek low-profile Fresnel energy trim & orbital accent ring (keeps sculpted top 100% readable)
  const auraShaderMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 1.0 },
      uPrimary: { value: new THREE.Color(vfxTheme.primaryHex) },
      uEmissive: { value: new THREE.Color(vfxTheme.emissiveHex) },
      uSecondary: { value: new THREE.Color(vfxTheme.secondaryHex) },
    },
    transparent: true,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vViewDirW;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDirW = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uIntensity;
      uniform vec3 uPrimary;
      uniform vec3 uEmissive;
      uniform vec3 uSecondary;
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vViewDirW;
      void main() {
        float ang = vUv.x * 6.2831853;
        float spiralFlow = pow(0.5 + 0.5 * sin(ang * 5.0 - vUv.y * 8.0 + uTime * 12.0), 2.1);
        float pulseBands = 0.65 + 0.35 * sin(ang * 3.0 + uTime * 7.0);
        float verticalFade = smoothstep(0.0, 0.22, vUv.y) * smoothstep(1.0, 0.28, vUv.y);
        float fresnel = pow(1.0 - clamp(abs(dot(normalize(vNormalW), normalize(vViewDirW))), 0.0, 1.0), 2.0);
        float bodyMask = clamp((spiralFlow * pulseBands * 0.65 + fresnel * 0.52) * verticalFade, 0.0, 1.0);
        vec3 col = mix(uPrimary, uEmissive, clamp(spiralFlow + 0.28, 0.0, 1.0));
        col = mix(col, uSecondary, fresnel * 0.48);
        float alpha = bodyMask * (0.10 + 0.18 * uIntensity);
        gl_FragColor = vec4(col * 0.95, clamp(alpha, 0.0, 0.28));
      }
    `,
  });

  // Low perimeter shroud — stays below blade top edge so chip/armor silhouette stays razor sharp
  const auraCrown = new THREE.Mesh(
    new THREE.CylinderGeometry(1.16, 0.96, 0.42, 48, 1, true),
    auraShaderMat
  );
  auraCrown.position.y = 0.22;
  auraShell.add(auraCrown);

  // Fine perimeter awakening orbit rings
  const auraRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.14, 0.014, 10, 56),
    new THREE.MeshBasicMaterial({
      color: vfxTheme.emissiveHex,
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  auraRing.rotation.x = Math.PI / 2;
  auraRing.position.y = 0.18;
  auraShell.add(auraRing);

  const secondaryAuraRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.04, 0.011, 8, 48, Math.PI * 1.35),
    new THREE.MeshBasicMaterial({
      color: vfxTheme.secondaryHex,
      transparent: true,
      opacity: 0.24,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  secondaryAuraRing.rotation.x = Math.PI / 2 + 0.10;
  secondaryAuraRing.position.y = 0.34;
  auraShell.add(secondaryAuraRing);

  const groundPowerDisc = new THREE.Mesh(
    new THREE.PlaneGeometry(2.65, 2.65),
    new THREE.MeshBasicMaterial({
      map: getGroundRuneTexture(vfxTheme.runeCss),
      color: vfxTheme.emissiveHex,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  groundPowerDisc.rotation.x = -Math.PI / 2;
  groundPowerDisc.position.y = 0.03;
  auraShell.add(groundPowerDisc);

  // Removed chunky ConeGeometry flameFins (they created jagged polygon spikes around tops); kept sleek circular bokeh embers
  const auraEmberCount = 24;
  const auraEmberPos = new Float32Array(auraEmberCount * 3);
  const auraEmberPhase = new Float32Array(auraEmberCount);
  for (let i = 0; i < auraEmberCount; i++) {
    const a = (i / auraEmberCount) * Math.PI * 2;
    const r = 0.96 + Math.random() * 0.28;
    auraEmberPhase[i] = Math.random() * Math.PI * 2;
    auraEmberPos[i * 3] = Math.cos(a) * r;
    auraEmberPos[i * 3 + 1] = 0.08 + Math.random() * 0.55;
    auraEmberPos[i * 3 + 2] = Math.sin(a) * r;
  }
  const auraEmberGeo = new THREE.BufferGeometry();
  auraEmberGeo.setAttribute("position", new THREE.BufferAttribute(auraEmberPos, 3));
  auraEmberGeo.setAttribute("aPhase", new THREE.BufferAttribute(auraEmberPhase, 1));
  const auraEmberMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0 },
      uColor: { value: new THREE.Color(vfxTheme.secondaryHex) },
    },
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    vertexShader: `
      attribute float aPhase;
      uniform float uTime;
      varying float vTwinkle;
      void main() {
        vTwinkle = 0.45 + 0.55 * sin(uTime * 7.5 + aPhase * 3.0);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = clamp(16.0 / max(1.0, -mv.z), 2.0, 7.5);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uIntensity;
      uniform vec3 uColor;
      varying float vTwinkle;
      void main() {
        vec2 c = gl_PointCoord - vec2(0.5);
        float d2 = dot(c, c);
        if (d2 > 0.25) discard;
        float glow = exp(-d2 * 20.0);
        gl_FragColor = vec4(uColor, glow * vTwinkle * uIntensity * 0.58);
      }
    `,
  });
  const auraEmbers = new THREE.Points(auraEmberGeo, auraEmberMat);
  auraShell.add(auraEmbers);

  const spiritHologram = createBeastSpiritRig(build.layerId);
  spiritHologram.group.visible = false;
  spiritHologram.group.position.set(0, 1.15, 0);
  spiritHologram.group.scale.setScalar(0.68);
  spiritHologram.updateAnimation(0, 0, 0.65);
  auraShell.add(spiritHologram.group);
  root.add(auraShell);

  const updateAwakenedAura = (elapsedSec: number, rawDt: number, level: number) => {
    const active = level > 0.02;
    auraShell.visible = active;
    if (!active) return;

    const clamped = Math.max(0.05, Math.min(1.0, level));
    auraShaderMat.uniforms["uTime"].value = elapsedSec;
    auraShaderMat.uniforms["uIntensity"].value = clamped;

    auraShell.rotation.y += rawDt * (3.2 + clamped * 3.2);
    const pulse = 0.98 + clamped * 0.04 + Math.sin(elapsedSec * 11.0) * 0.025 * clamped;
    auraShell.scale.set(pulse, 0.90 + clamped * 0.12, pulse);

    auraCrown.visible = clamped > 0.35;
    (auraRing.material as THREE.MeshBasicMaterial).opacity = 0.16 + clamped * 0.24;
    secondaryAuraRing.rotation.z -= rawDt * 4.8;
    (secondaryAuraRing.material as THREE.MeshBasicMaterial).opacity = clamped * 0.32;
    (groundPowerDisc.material as THREE.MeshBasicMaterial).opacity = 0.08 + clamped * 0.14;
    groundPowerDisc.scale.setScalar(0.96 + Math.sin(elapsedSec * 7.5) * 0.05);

    auraEmberMat.uniforms["uTime"].value = elapsedSec;
    auraEmberMat.uniforms["uIntensity"].value = clamped;
    const posAttr = auraEmberGeo.attributes.position as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    for (let i = 0; i < auraEmberCount; i++) {
      let y = arr[i * 3 + 1] + rawDt * (0.95 + (i % 4) * 0.25) * (0.5 + clamped);
      if (y > 0.72) y = 0.06 + (y - 0.72);
      arr[i * 3 + 1] = y;
    }
    posAttr.needsUpdate = true;
  };

  // === 5B. FORWARD SONIC DASH SLIPSTREAM (Subtle translucent speed wake — never wraps/hides blade in white sphere) ===
  const dashEnergyGroup = new THREE.Group();
  dashEnergyGroup.visible = false;
  const dashShaderMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(vfxTheme.emissiveHex) },
      uCoreColor: { value: new THREE.Color(vfxTheme.secondaryHex) },
    },
    transparent: true,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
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
      uniform vec3 uColor;
      uniform vec3 uCoreColor;
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vViewDirW;
      void main() {
        float fresnel = pow(1.0 - clamp(abs(dot(normalize(vNormalW), normalize(vViewDirW))), 0.0, 1.0), 2.4);
        float flow = sin(vUv.y * 16.0 - uTime * 20.0) * 0.5 + 0.5;
        float tipMask = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.75, vUv.y);
        vec3 col = mix(uColor, uCoreColor, fresnel * 0.45 + flow * 0.25);
        float alpha = (0.08 + fresnel * 0.26 + flow * 0.08) * tipMask;
        gl_FragColor = vec4(col * 0.88, clamp(alpha, 0.0, 0.28));
      }
    `,
  });
  const dashCone = new THREE.Mesh(
    new THREE.ConeGeometry(0.76, 1.38, 24, 1, true),
    dashShaderMat
  );
  // Orient apex forward along +Z so setting rotation.y = atan2(vx, vz) aims nose-first!
  dashCone.rotation.x = Math.PI / 2;
  dashCone.position.set(0, 0.24, 0.14);
  dashEnergyGroup.add(dashCone);

  for (let m = 0; m < 2; m++) {
    const machRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.78 - m * 0.14, 0.013, 8, 32),
      new THREE.MeshBasicMaterial({
        color: m === 0 ? vfxTheme.secondaryHex : emissiveCol,
        transparent: true,
        opacity: 0.28,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    machRing.position.set(0, 0.26, 0.10 + m * 0.30);
    dashEnergyGroup.add(machRing);
  }
  root.add(dashEnergyGroup);

  // === 6. SOFT AMBIENT OCCLUSION GROUND SHADOW & GLOWING FRICTION TIP CONTACT ===
  const contactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.6, 1.6),
    new THREE.MeshBasicMaterial({
      map: getContactShadowTexture(),
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    })
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.015;
  root.add(contactShadow);

  const tipGlowMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: BATTLE_CONFIG.trails.tipGlowBaseOpacity },
      uColor: { value: new THREE.Color(emissiveCol) },
      uHotColor: { value: new THREE.Color(0xffffff) },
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
      uniform float uIntensity;
      uniform vec3 uColor;
      uniform vec3 uHotColor;
      varying vec2 vUv;
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        float ang = atan(p.y, p.x);
        float core = exp(-r * r * 9.5);
        float frictionRing = exp(-pow((r - 0.56) / 0.16, 2.0)) * (0.65 + 0.35 * sin(ang * 3.0 + uTime * 18.0));
        vec3 col = mix(uColor, uHotColor, core * 0.78);
        float alpha = (core * 0.90 + frictionRing * 0.72) * smoothstep(1.0, 0.78, r) * uIntensity;
        gl_FragColor = vec4(col * 1.2, clamp(alpha, 0.0, 0.95));
      }
    `,
  });
  const tipGlowDisc = new THREE.Mesh(new THREE.PlaneGeometry(1.48, 1.48), tipGlowMat);
  tipGlowDisc.rotation.x = -Math.PI / 2;
  tipGlowDisc.position.y = 0.052;
  root.add(tipGlowDisc);

  // === 7. SLEEK FEATHERED GROUND OWNERSHIP HALO SHADER (YOU = Cyan vs ENEMY = Crimson) ===
  let ownerHalo: THREE.Group | null = null;
  let ownerHaloMat: THREE.ShaderMaterial | null = null;
  if (ownerRole) {
    ownerHalo = new THREE.Group();
    const haloColor = ownerRole === "player" ? 0x22d3ee : 0xf43f5e;
    ownerHaloMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color(haloColor) },
        uIsPlayer: { value: ownerRole === "player" ? 1.0 : 0.0 },
      },
      transparent: true,
      side: THREE.DoubleSide,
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
        uniform vec3 uColor;
        uniform float uIsPlayer;
        varying vec2 vUv;
        void main() {
          vec2 p = (vUv - 0.5) * 2.0;
          float r = length(p);
          float ang = atan(p.y, p.x);
          float ringMain = exp(-pow((r - 0.68) / 0.13, 2.0)) * 0.44;
          float softCore = exp(-pow((r - 0.42) / 0.24, 2.0)) * 0.13;
          float shimmer = 0.88 + 0.12 * sin(ang * 2.0 + uTime * 2.4);
          float alpha = (ringMain * shimmer + softCore) * smoothstep(1.0, 0.88, r);
          gl_FragColor = vec4(uColor, clamp(alpha, 0.0, 0.42));
        }
      `,
    });
    const haloPlane = new THREE.Mesh(new THREE.PlaneGeometry(2.38, 2.38), ownerHaloMat);
    haloPlane.rotation.x = -Math.PI / 2;
    haloPlane.position.y = 0.022;
    ownerHalo.add(haloPlane);

    const reticleMat = new THREE.MeshBasicMaterial({
      color: haloColor,
      map: getXrayReticleTexture(),
      transparent: true,
      opacity: 0.26,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const reticlePlane = new THREE.Mesh(new THREE.PlaneGeometry(2.58, 2.58), reticleMat);
    reticlePlane.rotation.x = -Math.PI / 2;
    reticlePlane.position.y = 0.026;
    ownerHalo.add(reticlePlane);

    root.add(ownerHalo);
  }

  // === 8. FLOATING RED TARGETING ARROW ABOVE PLAYER'S TOP ===
  let playerArrow: THREE.Group | null = null;
  if (ownerRole === "player") {
    playerArrow = new THREE.Group();
    const { arrowColorHex, arrowFloatHeight } = BATTLE_CONFIG.playerMarker;
    const arrowMat = new THREE.MeshStandardMaterial({
      color: arrowColorHex,
      emissive: new THREE.Color(arrowColorHex),
      emissiveIntensity: 1.35,
      roughness: 0.2,
      metalness: 0.1,
    });
    const headMesh = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.40, 4), arrowMat);
    headMesh.rotation.x = Math.PI;
    headMesh.position.y = -0.06;
    const stemMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.24, 6), arrowMat);
    stemMesh.position.y = 0.22;
    playerArrow.add(headMesh, stemMesh);
    playerArrow.position.y = arrowFloatHeight;
    root.add(playerArrow);
  }

  const syncEnergy = (
    elapsedSec: number,
    rawDt: number,
    simDt: number,
    rpmNorm: number,
    speedNorm: number,
    surgeBoost: number,
    spinSign: number,
    awakened: boolean,
    bursted: boolean,
    isGrounded = true
  ) => {
    const { trails } = BATTLE_CONFIG;
    // Keep smearRing & turbineBlades subtle and Surge-driven so spinning metal armor stays readable cleanly
    const activeIntensity = Math.min(0.28, surgeBoost * 0.34);
    smearRing.visible = activeIntensity > 0.03;
    smearMat.uniforms["uTime"].value = elapsedSec;
    smearMat.uniforms["uIntensity"].value = activeIntensity;
    smearRing.rotation.z += rawDt * (6.5 + rpmNorm * 9.0) * spinSign;

    turbineBlades.forEach((tb, idx) => {
      const m = tb.material as THREE.ShaderMaterial;
      const turbInt = Math.min(0.32, surgeBoost * 0.42);
      tb.visible = turbInt > 0.03;
      m.uniforms["uTime"].value = elapsedSec * (idx === 0 ? 1.0 : -0.85);
      m.uniforms["uIntensity"].value = turbInt;
      tb.scale.setScalar(1.0 + speedNorm * 0.10 + idx * 0.02);
    });

    ribbonShaderMat.uniforms["uTime"].value = elapsedSec;
    ribbonShaderMat.uniforms["uIntensity"].value = Math.min(0.36, 0.02 * rpmNorm + surgeBoost * 0.38);
    windRibbons.forEach((r, idx) => {
      r.rotation.z += simDt * (7.5 + idx * 3.8) * rpmNorm * spinSign;
    });

    // Spark arcs glow dynamically whenever blade spins & circles/chases across stadium dish
    const movingOnFloor = speedNorm > trails.sparkArcSpeedThreshold || surgeBoost > 0.08;
    const showArcs = !bursted && rpmNorm > trails.sparkArcMinRpmNorm && (movingOnFloor || awakened);
    arcShaderMat.uniforms["uTime"].value = elapsedSec;
    arcShaderMat.uniforms["uIntensity"].value = showArcs
      ? Math.min(1.0, 0.22 + speedNorm * 0.45 + surgeBoost * 0.55)
      : 0;
    orbitalPlasmaMat.uniforms["uTime"].value = -elapsedSec * 1.15;
    orbitalPlasmaMat.uniforms["uIntensity"].value = showArcs
      ? Math.min(1.0, 0.18 + speedNorm * 0.42 + surgeBoost * 0.48)
      : 0;
    electricArcs.forEach((arc, idx) => {
      arc.visible = showArcs;
      if (!showArcs) return;
      arc.rotation.y += rawDt * (idx === electricArcs.length - 1 ? 4.4 : 6.2 * (idx % 2 === 0 ? 1 : -1));
    });

    const showSparks = !bursted && rpmNorm > trails.sparkArcMinRpmNorm && (movingOnFloor || awakened);
    sparkEmbers.visible = showSparks;
    if (showSparks) {
      sparkShaderMat.uniforms["uTime"].value = elapsedSec;
      sparkShaderMat.uniforms["uIntensity"].value = Math.min(1.0, 0.20 + speedNorm * 0.42 + surgeBoost * 0.55);
      sparkEmbers.rotation.y -= rawDt * (3.8 + rpmNorm * 3.6);
    }

    tipGlowDisc.visible = !bursted && rpmNorm > 0.04;
    if (tipGlowDisc.visible) {
      const groundScale = isGrounded ? 1.0 : 0.35;
      tipGlowMat.uniforms["uTime"].value = elapsedSec;
      tipGlowMat.uniforms["uIntensity"].value =
        Math.min(
          trails.tipGlowMaxAlpha,
          (trails.tipGlowBaseOpacity + speedNorm * 0.35 + surgeBoost * 0.42) * rpmNorm
        ) * groundScale;
    }

    if (ownerHaloMat) {
      ownerHaloMat.uniforms["uTime"].value = elapsedSec;
    }

    if (playerArrow) {
      const { arrowFloatHeight, arrowBobAmplitude, arrowBobSpeed } = BATTLE_CONFIG.playerMarker;
      playerArrow.visible = !bursted;
      playerArrow.position.y = arrowFloatHeight + Math.sin(elapsedSec * arrowBobSpeed) * arrowBobAmplitude;
      playerArrow.rotation.y += rawDt * 2.2;
    }
  };

  const dispose = () => {
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh || (obj as THREE.Points).isPoints) {
        const m = obj as THREE.Mesh | THREE.Points;
        if (!obj.userData.sharedAssetGeo) {
          m.geometry?.dispose();
        }
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        mats.forEach((mat) => mat?.dispose());
      }
    });
  };

  return {
    root,
    spinner,
    layerGroup,
    discGroup,
    tipGroup,
    windRibbons,
    smearRing,
    turbineBlades,
    electricArcs,
    sparkEmbers,
    auraShell,
    auraShaderMat,
    updateAwakenedAura,
    syncEnergy,
    spiritHologram,
    dashEnergyGroup,
    dashShaderMat,
    contactShadow,
    ownerHalo,
    playerArrow,
    outlineMeshes,
    dispose,
  };
}

const bladePortraitCache = new Map<string, string>();

/** Renders & caches an isolated 3D hero portrait from a blade's own model on the shared WebGLRenderer. */
export async function renderBladePortrait(
  build: BladeBuild,
  renderer: THREE.WebGLRenderer
): Promise<string | null> {
  if (typeof window === "undefined") return null;
  const c = build.customColours;
  const key = `${build.layerId}|${build.discId}|${build.tipId}|${c?.primary ?? ""}|${c?.secondary ?? ""}|${c?.emissive ?? ""}`;
  const cached = bladePortraitCache.get(key);
  if (cached) return cached;

  await preloadAllBladeModels([build.layerId]);

  const size = 160;
  const rt = new THREE.WebGLRenderTarget(size, size, {
    format: THREE.RGBAFormat,
    type: THREE.UnsignedByteType,
  });
  const pScene = new THREE.Scene();
  const pCam = new THREE.PerspectiveCamera(32, 1, 0.1, 20);
  pCam.position.set(1.45, 1.32, 1.72);
  pCam.lookAt(0, 0.14, 0);

  const amb = new THREE.AmbientLight(0xffffff, 1.45);
  const keyL = new THREE.DirectionalLight(0xffffff, 2.2);
  keyL.position.set(2.5, 4.0, 2.5);
  const layer = getLayerById(build.layerId);
  const rimHex = parseInt((c?.emissive ?? layer.emissiveColor).replace("#", ""), 16) || 0x38bdf8;
  const rimL = new THREE.PointLight(rimHex, 3.0, 8);
  rimL.position.set(-1.8, 1.2, -1.6);
  pScene.add(amb, keyL, rimL);

  const rig = createBlade3DRig(build, undefined, build.customColours);
  rig.contactShadow.visible = false;
  rig.root.scale.setScalar(1.12);
  rig.root.rotation.set(0.18, 0.65, -0.14);
  pScene.add(rig.root);

  // Flush async GLB attachment microtasks so the actual 3D GLB model renders cleanly
  await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 16));

  const prevTarget = renderer.getRenderTarget();
  const prevClearAlpha = renderer.getClearAlpha();
  renderer.setRenderTarget(rt);
  renderer.setClearAlpha(0);
  renderer.clear();
  renderer.render(pScene, pCam);

  const buf = new Uint8Array(size * size * 4);
  renderer.readRenderTargetPixels(rt, 0, 0, size, size, buf);
  renderer.setRenderTarget(prevTarget);
  renderer.setClearAlpha(prevClearAlpha);

  rig.dispose();
  rt.dispose();

  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const imgData = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    const srcRow = (size - 1 - y) * size * 4;
    const dstRow = y * size * 4;
    imgData.data.set(buf.subarray(srcRow, srcRow + size * 4), dstRow);
  }
  ctx.putImageData(imgData, 0, 0);
  const url = canvas.toDataURL("image/png");
  bladePortraitCache.set(key, url);
  return url;
}
