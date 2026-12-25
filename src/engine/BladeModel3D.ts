import * as THREE from "three";
import { BladeBuild } from "@/types/game";
import { getDiscById, getLayerById, getTipById } from "@/data/partsCatalog";
import { getBrushedMetalTexture, getRadialRoughnessTexture } from "@/engine/ArenaEnvironment";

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
  dashEnergyGroup: THREE.Group;
  contactShadow: THREE.Mesh;
  ownerHalo: THREE.Group | null;
  outlineMeshes: THREE.Mesh[];
  dispose: () => void;
}

const textureLoader = new THREE.TextureLoader();
const cachedTextures = new Map<string, THREE.Texture>();
let cachedShadowTex: THREE.CanvasTexture | null = null;

function getEmblemTexture(path?: string): THREE.Texture | null {
  if (!path) return null;
  if (cachedTextures.has(path)) return cachedTextures.get(path)!;
  const tex = textureLoader.load(path);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  cachedTextures.set(path, tex);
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

export function createBlade3DRig(
  build: BladeBuild,
  ownerRole?: "player" | "enemy"
): Blade3DRig {
  const layer = getLayerById(build.layerId);
  const disc = getDiscById(build.discId);
  const tip = getTipById(build.tipId);

  const brushedTex = getBrushedMetalTexture();
  const radialRoughTex = getRadialRoughnessTexture();

  const root = new THREE.Group();
  const spinner = new THREE.Group();
  root.add(spinner);

  const layerGroup = new THREE.Group();
  const discGroup = new THREE.Group();
  const tipGroup = new THREE.Group();
  spinner.add(tipGroup, discGroup, layerGroup);

  const primaryCol = new THREE.Color(layer.primaryColor);
  const secondaryCol = new THREE.Color(layer.secondaryColor);
  const emissiveCol = new THREE.Color(layer.emissiveColor);

  const layerMat = new THREE.MeshPhysicalMaterial({
    color: primaryCol,
    metalness: 0.78,
    roughness: 0.24,
    roughnessMap: radialRoughTex,
    clearcoat: 0.9,
    clearcoatRoughness: 0.1,
    envMapIntensity: 1.55,
    emissive: emissiveCol,
    emissiveIntensity: 0.10,
  });

  // Glossy Iridescent Polycarbonate Sub-Frame (zero full-scene transmission render pass overhead)
  const polycarbonateMat = new THREE.MeshPhysicalMaterial({
    color: secondaryCol,
    metalness: 0.52,
    roughness: 0.14,
    transparent: true,
    opacity: 0.94,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    iridescence: 0.42,
    envMapIntensity: 1.7,
    emissive: emissiveCol,
    emissiveIntensity: 0.14,
  });

  const chromeMat = new THREE.MeshPhysicalMaterial({
    color: 0xdbeafe,
    metalness: 0.96,
    roughness: 0.14,
    bumpMap: brushedTex,
    bumpScale: 0.008,
    clearcoat: 0.8,
    envMapIntensity: 1.8,
  });

  const goldTrimMat = new THREE.MeshPhysicalMaterial({
    color: 0xd9ad42,
    metalness: 0.92,
    roughness: 0.20,
    bumpMap: brushedTex,
    bumpScale: 0.012,
    roughnessMap: radialRoughTex,
    clearcoat: 0.90,
    clearcoatRoughness: 0.10,
    envMapIntensity: 1.95,
  });

  const deepPurpleAlloyMat = new THREE.MeshPhysicalMaterial({
    color: 0x4c1d95,
    metalness: 0.72,
    roughness: 0.24,
    bumpMap: brushedTex,
    bumpScale: 0.01,
    clearcoat: 0.85,
    clearcoatRoughness: 0.12,
    envMapIntensity: 1.65,
    emissive: 0x3b0764,
    emissiveIntensity: 0.22,
  });

  const gunmetalMat = new THREE.MeshPhysicalMaterial({
    color: 0x1e293b,
    metalness: 0.90,
    roughness: 0.28,
    envMapIntensity: 1.5,
  });

  const subChassisMat = new THREE.MeshPhysicalMaterial({
    color: secondaryCol,
    metalness: 0.68,
    roughness: 0.22,
    bumpMap: brushedTex,
    bumpScale: 0.01,
    clearcoat: 0.88,
    clearcoatRoughness: 0.10,
    envMapIntensity: 1.65,
    emissive: secondaryCol,
    emissiveIntensity: 0.18,
  });

  const neonTrimMat = new THREE.MeshStandardMaterial({
    color: emissiveCol,
    emissive: emissiveCol,
    emissiveIntensity: 0.68,
    metalness: 0.25,
    roughness: 0.18,
  });

  const darkOutlineMat = new THREE.MeshBasicMaterial({
    color: 0x040712,
    side: THREE.BackSide,
  });

  const discMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(disc.color),
    metalness: 0.94,
    roughness: 0.18,
    bumpMap: brushedTex,
    bumpScale: 0.015,
    clearcoat: 0.5,
    envMapIntensity: 2.0,
  });

  const discAccentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(disc.accentColor),
    emissive: new THREE.Color(disc.accentColor),
    emissiveIntensity: 0.52,
    metalness: 0.65,
    roughness: 0.22,
  });

  const tipMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(tip.color),
    metalness: tip.tipStyle === "metal_ball" ? 0.94 : 0.22,
    roughness: tip.tipStyle === "rubber_flat" ? 0.72 : 0.2,
    clearcoat: tip.tipStyle === "rubber_flat" ? 0.05 : 0.85,
    envMapIntensity: 1.4,
    emissive: new THREE.Color(tip.color),
    emissiveIntensity: 0.16,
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

  // === 1. PERFORMANCE TIP ASSEMBLY (48-seg sculpted Lathe ratchet + vertical-fluted anime bit) ===
  const ratchetProfile = [
    new THREE.Vector2(0.18, 0.165),
    new THREE.Vector2(0.25, 0.19),
    new THREE.Vector2(0.31, 0.235),
    new THREE.Vector2(0.28, 0.25),
    new THREE.Vector2(0.18, 0.25),
  ];
  const tipCollar = new THREE.Mesh(
    new THREE.LatheGeometry(ratchetProfile, 36),
    layer.shapeStyle === "prism_star" ? deepPurpleAlloyMat : subChassisMat
  );
  registerShadowMesh(tipCollar);
  tipGroup.add(tipCollar);

  // 14 crisp vertical gear flutes around bit shaft
  const fluteMat =
    layer.shapeStyle === "serrated_drake" ||
    layer.shapeStyle === "prism_star" ||
    layer.shapeStyle === "fang_valkyrie"
      ? goldTrimMat
      : tipMat;
  for (let f = 0; f < 14; f++) {
    const fa = (f / 14) * Math.PI * 2;
    const flute = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.115, 0.040), fluteMat);
    flute.position.set(Math.cos(fa) * 0.195, 0.155, Math.sin(fa) * 0.195);
    flute.rotation.y = -fa;
    tipGroup.add(flute);
  }

  if (tip.tipStyle === "rubber_flat" || tip.tipStyle === "xtreme_star") {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.20, 0.17, 16), tipMat);
    shaft.position.y = 0.095;
    addWithOutline(tipGroup, shaft);
    const gripRing = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.025, 8, 20), chromeMat);
    gripRing.rotation.x = Math.PI / 2;
    gripRing.position.y = 0.04;
    tipGroup.add(gripRing);

    if (tip.tipStyle === "xtreme_star") {
      for (let i = 0; i < 8; i++) {
        const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.11, 0.10), tipMat);
        const a = (i / 8) * Math.PI * 2;
        tooth.position.set(Math.cos(a) * 0.20, 0.08, Math.sin(a) * 0.20);
        tooth.rotation.y = -a;
        tipGroup.add(tooth);
      }
    }
  } else if (tip.tipStyle === "wide_defense") {
    const dishGuard = new THREE.Mesh(new THREE.ConeGeometry(0.38, 0.20, 20), tipMat);
    dishGuard.rotation.x = Math.PI;
    dishGuard.position.y = 0.10;
    addWithOutline(tipGroup, dishGuard);
    const guardRim = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.028, 8, 24), chromeMat);
    guardRim.rotation.x = Math.PI / 2;
    guardRim.position.y = 0.18;
    tipGroup.add(guardRim);
  } else if (tip.tipStyle === "bearing_sharp") {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.23, 20), tipMat);
    cone.rotation.x = Math.PI;
    cone.position.y = 0.115;
    addWithOutline(tipGroup, cone);
    const bearingRing = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.024, 8, 16), chromeMat);
    bearingRing.rotation.x = Math.PI / 2;
    bearingRing.position.y = 0.15;
    tipGroup.add(bearingRing);
  } else if (tip.tipStyle === "metal_ball") {
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.12, 0.14, 18), tipMat);
    collar.position.y = 0.135;
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.105, 18, 18), chromeMat);
    ball.position.y = 0.07;
    addWithOutline(tipGroup, collar);
    registerShadowMesh(ball);
    tipGroup.add(ball);
  } else {
    const semiFlat = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.09, 0.19, 18), tipMat);
    semiFlat.position.y = 0.105;
    addWithOutline(tipGroup, semiFlat);
  }

  // === 2. CNC FORGE DISC CHASSIS ===
  const discSides = disc.discStyle === "quad_hammers" ? 8 : disc.discStyle === "eccentric_star" ? 10 : 24;
  const discRadius = disc.discStyle === "perimeter_ring" ? 0.58 : 0.54;
  const baseDisc = new THREE.Mesh(
    new THREE.CylinderGeometry(discRadius, discRadius - 0.1, 0.11, discSides),
    discMat
  );
  baseDisc.position.y = 0.26;
  addWithOutline(discGroup, baseDisc);

  const innerSpinTrack = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.024, 8, 28), discAccentMat);
  innerSpinTrack.rotation.x = Math.PI / 2;
  innerSpinTrack.position.y = 0.295;
  discGroup.add(innerSpinTrack);

  const lugCount =
    disc.discStyle === "quad_hammers"
      ? 4
      : disc.discStyle === "eccentric_star"
      ? 5
      : disc.discStyle === "perimeter_ring"
      ? 8
      : 6;
  for (let i = 0; i < lugCount; i++) {
    const a = (i / lugCount) * Math.PI * 2;
    const lugW = disc.discStyle === "quad_hammers" ? 0.34 : 0.15;
    const lugD = disc.discStyle === "quad_hammers" ? 0.28 : 0.22;
    const lug = new THREE.Mesh(
      new THREE.BoxGeometry(lugW, disc.discStyle === "quad_hammers" ? 0.14 : 0.10, lugD),
      i % 2 === 0 ? discMat : chromeMat
    );
    const radius = disc.discStyle === "perimeter_ring" ? 0.58 : 0.51;
    lug.position.set(Math.cos(a) * radius, 0.26, Math.sin(a) * radius);
    lug.rotation.y = -a + (disc.discStyle === "aerodynamic_fins" ? 0.45 : 0);
    registerShadowMesh(lug);
    discGroup.add(lug);

    const vent = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, 0.12), discAccentMat);
    vent.position.set(Math.cos(a) * (radius + 0.07), 0.27, Math.sin(a) * (radius + 0.07));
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

  // Subtle translucent convex acrylic lens over EVERY emblem chip for authentic Takara/anime jewel depth
  const clearLens = new THREE.Mesh(
    new THREE.SphereGeometry(0.30, 32, 12, 0, Math.PI * 2, 0, 0.36),
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.18,
      roughness: 0.05,
      metalness: 0.05,
      clearcoat: 1.0,
      envMapIntensity: 2.2,
      depthWrite: false,
    })
  );
  clearLens.position.y = 0.278;
  layerGroup.add(clearLens);

  // === 4. HIGH-SPEED ROTATIONAL MOTION BLUR & WIND HELIXES ===
  const windRibbons: THREE.Mesh[] = [];
  const ribbonMat = new THREE.MeshBasicMaterial({
    color: 0xe0f2fe,
    transparent: true,
    opacity: 0.24,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  for (let i = 0; i < 3; i++) {
    const ribbonGeo = new THREE.TorusGeometry(0.92 + i * 0.12, 0.018, 6, 36, Math.PI * 0.85);
    const ribbon = new THREE.Mesh(ribbonGeo, ribbonMat);
    ribbon.rotation.x = Math.PI / 2 + (i % 2 === 0 ? 0.14 : -0.14);
    ribbon.rotation.z = (i * Math.PI * 2) / 3;
    ribbon.position.y = 0.34 + i * 0.08;
    spinner.add(ribbon);
    windRibbons.push(ribbon);
  }

  const smearGeo = new THREE.RingGeometry(0.60, 0.98, 48);
  const smearMat = new THREE.MeshBasicMaterial({
    color: emissiveCol,
    transparent: true,
    opacity: 0.22,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const smearRing = new THREE.Mesh(smearGeo, smearMat);
  smearRing.rotation.x = -Math.PI / 2;
  smearRing.position.y = 0.43;
  spinner.add(smearRing);

  const turbineBlades: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const arcGeo = new THREE.RingGeometry(0.80, 1.06, 24, 1, (i * Math.PI * 2) / 3, Math.PI * 0.40);
    const arcMat = new THREE.MeshBasicMaterial({
      color: i === 0 ? 0xffffff : emissiveCol,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const arc = new THREE.Mesh(arcGeo, arcMat);
    arc.rotation.x = -Math.PI / 2;
    arc.position.y = 0.44;
    spinner.add(arc);
    turbineBlades.push(arc);
  }

  // === 4B. GLOWING ELECTRICAL LIGHTNING ARCS, PLASMA RINGS & ORBITING SPARK EMBERS (All 6 Blades) ===
  const electricArcs: THREE.Mesh[] = [];
  const arcPrimary = style === "prism_star" ? 0xc084fc : emissiveCol;
  const ringAccent =
    style === "serrated_drake" || style === "prism_star" || style === "fang_valkyrie"
      ? 0xfacc15
      : secondaryCol;

  for (let a = 0; a < 4; a++) {
    const baseAngle = (a / 4) * Math.PI * 2;
    const pts: THREE.Vector3[] = [];
    for (let k = 0; k <= 6; k++) {
      const ang = baseAngle + k * 0.16;
      const rad = 0.94 + (k % 2 === 0 ? 0.16 : 0.02);
      const h = 0.36 + (k % 3) * 0.10 + (a % 2) * 0.06;
      pts.push(new THREE.Vector3(Math.cos(ang) * rad, h, Math.sin(ang) * rad));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const boltGeo = new THREE.TubeGeometry(curve, 18, 0.015, 5, false);
    const boltMat = new THREE.MeshBasicMaterial({
      color: a % 2 === 0 ? arcPrimary : 0xf8fafc,
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const bolt = new THREE.Mesh(boltGeo, boltMat);
    spinner.add(bolt);
    electricArcs.push(bolt);
  }

  const orbitalPlasmaRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.06, 0.016, 8, 48, Math.PI * 1.1),
    new THREE.MeshBasicMaterial({
      color: ringAccent,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  orbitalPlasmaRing.rotation.x = Math.PI / 2 + 0.08;
  orbitalPlasmaRing.position.y = 0.42;
  spinner.add(orbitalPlasmaRing);
  electricArcs.push(orbitalPlasmaRing);

  const sCount = 32;
  const sPos = new Float32Array(sCount * 3);
  for (let s = 0; s < sCount; s++) {
    const ang = (s / sCount) * Math.PI * 2 + Math.random() * 0.25;
    const rad = 0.88 + Math.random() * 0.34;
    sPos[s * 3] = Math.cos(ang) * rad;
    sPos[s * 3 + 1] = 0.22 + Math.random() * 0.48;
    sPos[s * 3 + 2] = Math.sin(ang) * rad;
  }
  const sGeo = new THREE.BufferGeometry();
  sGeo.setAttribute("position", new THREE.BufferAttribute(sPos, 3));
  const sparkEmbers = new THREE.Points(
    sGeo,
    new THREE.PointsMaterial({
      color: emissiveCol,
      size: 0.055,
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  spinner.add(sparkEmbers);

  // === 5. ELEMENTAL SPIRIT AWAKENING AURA SHELL ===
  const auraShell = new THREE.Group();
  auraShell.visible = false;
  const auraRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.06, 0.045, 10, 40),
    new THREE.MeshBasicMaterial({
      color: emissiveCol,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  auraRing.rotation.x = Math.PI / 2;
  auraRing.position.y = 0.4;
  auraShell.add(auraRing);

  const auraDome = new THREE.Mesh(
    new THREE.SphereGeometry(0.96, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.65),
    new THREE.MeshBasicMaterial({
      color: emissiveCol,
      transparent: true,
      opacity: 0.20,
      wireframe: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  auraDome.position.y = 0.05;
  auraShell.add(auraDome);
  root.add(auraShell);

  // === 5B. FORWARD SONIC DASH ENERGY CONE & MACH RINGS (Visible during X-Dash) ===
  const dashEnergyGroup = new THREE.Group();
  dashEnergyGroup.visible = false;
  const dashConeMat = new THREE.MeshBasicMaterial({
    color: ownerRole === "enemy" ? 0xfb7185 : 0x38bdf8,
    transparent: true,
    opacity: 0.34,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const dashCone = new THREE.Mesh(
    new THREE.ConeGeometry(0.96, 1.85, 16, 1, true),
    dashConeMat
  );
  // Orient apex forward along +Z so setting rotation.y = atan2(vx, vz) aims nose-first!
  dashCone.rotation.x = Math.PI / 2;
  dashCone.position.set(0, 0.36, 0.28);
  dashEnergyGroup.add(dashCone);

  for (let m = 0; m < 2; m++) {
    const machRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.86 - m * 0.16, 0.025, 8, 28),
      new THREE.MeshBasicMaterial({
        color: m === 0 ? 0xffffff : emissiveCol,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    machRing.position.set(0, 0.36, 0.15 + m * 0.36);
    dashEnergyGroup.add(machRing);
  }
  root.add(dashEnergyGroup);

  // === 6. SOFT AMBIENT OCCLUSION GROUND SHADOW DISC ===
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

  // === 7. CRISP SUBTLE GROUND OWNERSHIP HALO (YOU = Cyan vs ENEMY = Crimson) ===
  let ownerHalo: THREE.Group | null = null;
  if (ownerRole) {
    ownerHalo = new THREE.Group();
    const haloColor = ownerRole === "player" ? 0x06b6d4 : 0xe11d48;
    const haloMat = new THREE.MeshBasicMaterial({
      color: haloColor,
      transparent: true,
      opacity: ownerRole === "player" ? 0.48 : 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const outerRing = new THREE.Mesh(new THREE.RingGeometry(0.92, 0.97, 48), haloMat);
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.position.y = 0.035;
    ownerHalo.add(outerRing);

    const innerRing = new THREE.Mesh(new THREE.RingGeometry(0.74, 0.765, 36), haloMat);
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = 0.04;
    ownerHalo.add(innerRing);

    if (ownerRole === "player") {
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        const pip = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.18, 3), haloMat);
        pip.rotation.x = Math.PI / 2;
        pip.rotation.z = -a - Math.PI / 2;
        pip.position.set(Math.cos(a) * 1.11, 0.045, Math.sin(a) * 1.11);
        ownerHalo.add(pip);
      }
    }

    root.add(ownerHalo);
  }

  const dispose = () => {
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh || (obj as THREE.Points).isPoints) {
        const m = obj as THREE.Mesh | THREE.Points;
        m.geometry?.dispose();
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
    dashEnergyGroup,
    contactShadow,
    ownerHalo,
    outlineMeshes,
    dispose,
  };
}
