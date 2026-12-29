import * as THREE from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { StadiumConfig } from "@/types/game";
import { getDishHeight, getStadiumPillars, isAngleInPocket } from "@/engine/BattlePhysics";
import {
  getBrushedMetalTexture,
  getCarbonHexRoughnessTexture,
  getPerimeterAoTexture,
  getSteelNormalMap,
  getVolumetricBeamTexture,
  getWetFloorRoughnessTexture,
} from "@/engine/ArenaEnvironment";

export interface BuiltStadium {
  group: THREE.Group;
  animatedLeds: THREE.MeshStandardMaterial[];
  warningStrobes: THREE.MeshStandardMaterial[];
  beaconRings: THREE.Mesh[];
  volumetricBeams: THREE.Mesh[];
  reflector: Reflector;
  reflectorGlassMat: THREE.MeshPhysicalMaterial;
  setLowQuality: (lq: boolean) => void;
  setQualityPreset: (preset: "low" | "medium" | "high") => void;
  updateVisuals: (timeSec: number, clashPulse: number, isCritical?: boolean, dimFactor?: number) => void;
  dispose: () => void;
}

function createBrushedSteelBowlTexture(
  baseHex: string,
  accentHex: string,
  secondaryHex: string
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 2048;
  canvas.height = 2048;
  const ctx = canvas.getContext("2d")!;

  // Dark industrial gunmetal steel base
  ctx.fillStyle = "#101622";
  ctx.fillRect(0, 0, 2048, 2048);

  // Subtle stadium hue tint blended softly into gunmetal
  ctx.globalAlpha = 0.22;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 2048, 2048);
  ctx.globalAlpha = 1.0;

  // Radial brushed steel vignette (brighter brushed core, deep dark outer apron)
  const grad = ctx.createRadialGradient(1024, 1024, 40, 1024, 1024, 1024);
  grad.addColorStop(0, "rgba(148, 163, 184, 0.16)");
  grad.addColorStop(0.45, "rgba(51, 65, 85, 0.12)");
  grad.addColorStop(0.82, "rgba(15, 23, 42, 0.45)");
  grad.addColorStop(1, "rgba(2, 6, 23, 0.90)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 2048, 2048);

  // Soft concentric lathe sheen (wide spacing prevents oblique moire interference)
  for (let r = 64; r < 980; r += 18) {
    ctx.strokeStyle = r % 36 === 0 ? "rgba(226, 232, 240, 0.030)" : "rgba(0, 0, 0, 0.045)";
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.arc(1024, 1024, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Fine scratched battle wear & orbital gouge scars across steel dish
  for (let s = 0; s < 140; s++) {
    const a0 = Math.random() * Math.PI * 2;
    const rad = 140 + Math.random() * 760;
    const arcLen = 0.08 + Math.random() * 0.35;
    ctx.strokeStyle = s % 3 === 0 ? "rgba(226, 232, 240, 0.065)" : "rgba(0, 0, 0, 0.14)";
    ctx.lineWidth = 1.2 + Math.random() * 1.8;
    ctx.beginPath();
    ctx.arc(1024, 1024, rad, a0, a0 + arcLen);
    ctx.stroke();
  }

  // Subtle dark industrial oil/grease smudges near rim bolts
  for (let o = 0; o < 14; o++) {
    const oa = (o / 14) * Math.PI * 2 + 0.3;
    const orad = 380 + (o % 3) * 190;
    const ox = 1024 + Math.cos(oa) * orad;
    const oy = 1024 + Math.sin(oa) * orad;
    const og = ctx.createRadialGradient(ox, oy, 8, ox, oy, 95);
    og.addColorStop(0, "rgba(2, 6, 23, 0.35)");
    og.addColorStop(1, "rgba(2, 6, 23, 0)");
    ctx.fillStyle = og;
    ctx.fillRect(ox - 100, oy - 100, 200, 200);
  }

  // Crisp subtle hex steel plate seams
  const size = 68;
  const h = Math.sqrt(3) * size;
  ctx.strokeStyle = "rgba(148, 163, 184, 0.11)";
  ctx.lineWidth = 2.0;
  for (let row = -1; row < 24; row++) {
    for (let col = -1; col < 24; col++) {
      const cx = col * size * 1.5;
      const cy = row * h + (col % 2 === 0 ? 0 : h / 2);
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i;
        const px = cx + size * 0.9 * Math.cos(a);
        const py = cy + size * 0.9 * Math.sin(a);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();
    }
  }

  // Muted tactical center & Xtreme boundary rings (subdued so tops stand out clearly!)
  ctx.globalAlpha = 0.28;
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(1024, 1024, 296, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = secondaryHex;
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(1024, 1024, 712, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1.0;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  return tex;
}

export function buildStadiumMesh(stadium: StadiumConfig): BuiltStadium {
  const group = new THREE.Group();
  const animatedLeds: THREE.MeshStandardMaterial[] = [];
  const warningStrobes: THREE.MeshStandardMaterial[] = [];
  const beaconRings: THREE.Mesh[] = [];
  const volumetricBeams: THREE.Mesh[] = [];

  const neonPrimary = new THREE.Color(stadium.neonAccentColor);
  const neonSecondary = new THREE.Color(stadium.secondaryNeonColor);
  const hexRoughTex = getCarbonHexRoughnessTexture();
  const brushedTex = getBrushedMetalTexture();
  const wetRoughTex = getWetFloorRoughnessTexture();
  const steelNormalTex = getSteelNormalMap();

  // === 1. BRUSHED SCRATCHED STEEL BOWL WITH REAL CENTER REFLECTION ===
  const dishGeo = new THREE.RingGeometry(0.01, stadium.dishRadius, 96, 32);
  dishGeo.rotateX(-Math.PI / 2);
  const pos = dishGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, getDishHeight(x, z, stadium));
  }
  dishGeo.computeVertexNormals();

  const floorTex = createBrushedSteelBowlTexture(
    stadium.floorHexColor,
    stadium.neonAccentColor,
    stadium.secondaryNeonColor
  );

  const dishMat = new THREE.MeshPhysicalMaterial({
    map: floorTex,
    roughnessMap: wetRoughTex,
    bumpMap: brushedTex,
    bumpScale: 0.008,
    roughness: 0.42,
    metalness: 0.78,
    anisotropy: 0.28,
    clearcoat: 0.24,
    clearcoatRoughness: 0.32,
    envMapIntensity: 0.92,
  });
  const dishMesh = new THREE.Mesh(dishGeo, dishMat);
  dishMesh.receiveShadow = true;
  group.add(dishMesh);

  // Perimeter Crevice Ambient Occlusion ring grounding the steel bowl to the outer wall
  const aoGeo = new THREE.CircleGeometry(stadium.dishRadius * 0.99, 64);
  aoGeo.rotateX(-Math.PI / 2);
  const aoMat = new THREE.MeshBasicMaterial({
    map: getPerimeterAoTexture(),
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  const aoMesh = new THREE.Mesh(aoGeo, aoMat);
  aoMesh.position.y = getDishHeight(stadium.dishRadius * 0.95, 0, stadium) * 0.35 + 0.012;
  group.add(aoMesh);

  // Real planar mirror reflector flush in center steel fighting zone (toggled off in Low Quality)
  const centerReflectRadius = stadium.dishRadius * 0.34;
  const reflectorGeo = new THREE.CircleGeometry(centerReflectRadius, 48);
  const reflector = new Reflector(reflectorGeo, {
    clipBias: 0.003,
    textureWidth: 256,
    textureHeight: 256,
    color: 0x334155,
  });
  reflector.rotation.x = -Math.PI / 2;
  reflector.position.y = getDishHeight(0.2, 0, stadium) + 0.008;
  reflector.matrixAutoUpdate = false;
  reflector.updateMatrix();
  group.add(reflector);

  const reflectorGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b1220,
    transparent: true,
    opacity: 0.68,
    roughness: 0.36,
    roughnessMap: wetRoughTex,
    bumpMap: brushedTex,
    bumpScale: 0.014,
    metalness: 0.68,
    clearcoat: 0.28,
    clearcoatRoughness: 0.26,
    envMapIntensity: 0.98,
  });
  const reflectorCover = new THREE.Mesh(reflectorGeo, reflectorGlassMat);
  reflectorCover.rotation.x = -Math.PI / 2;
  reflectorCover.position.y = reflector.position.y + 0.004;
  reflectorCover.receiveShadow = true;
  group.add(reflectorCover);

  // Low-glow subtle center seal & muted perimeter rings (never distract from the tops!)
  const centerSealMat = new THREE.MeshStandardMaterial({
    color: neonPrimary,
    emissive: neonPrimary,
    emissiveIntensity: 0.12,
    side: THREE.DoubleSide,
  });
  animatedLeds.push(centerSealMat);
  const centerSeal = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.74, 36), centerSealMat);
  centerSeal.rotation.x = -Math.PI / 2;
  centerSeal.position.y = getDishHeight(0.65, 0, stadium) + 0.016;
  group.add(centerSeal);

  const addMutedRing = (radius: number, color: THREE.Color, intensity: number) => {
    const ringGeo = new THREE.TorusGeometry(radius, 0.022, 8, 96);
    ringGeo.rotateX(Math.PI / 2);
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      emissive: color,
      emissiveIntensity: intensity,
      metalness: 0.85,
      roughness: 0.25,
    });
    animatedLeds.push(ringMat);
    const mesh = new THREE.Mesh(ringGeo, ringMat);
    mesh.position.y = getDishHeight(radius, 0, stadium) + 0.022;
    group.add(mesh);
    return mesh;
  };

  addMutedRing(stadium.dishRadius * 0.3, neonPrimary, 0.14);
  addMutedRing(stadium.dishRadius * 0.75, neonSecondary, 0.15);

  // Machined Steel Xtreme Rail Teeth
  const railTeethCount = 60;
  const railRadius = stadium.dishRadius * 0.775;
  const railY = getDishHeight(railRadius, 0, stadium) + 0.03;
  const toothGeo = new THREE.BoxGeometry(0.08, 0.045, 0.14);
  const toothMat = new THREE.MeshPhysicalMaterial({
    color: 0x64748b,
    metalness: 0.94,
    roughness: 0.24,
    emissive: neonSecondary,
    emissiveIntensity: 0.08,
  });
  const railInstanced = new THREE.InstancedMesh(toothGeo, toothMat, railTeethCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < railTeethCount; i++) {
    const a = (i / railTeethCount) * Math.PI * 2;
    dummy.position.set(Math.cos(a) * railRadius, railY, Math.sin(a) * railRadius);
    dummy.rotation.set(0, -a, 0);
    dummy.updateMatrix();
    railInstanced.setMatrixAt(i, dummy.matrix);
  }
  railInstanced.receiveShadow = true;
  group.add(railInstanced);

  // === 3. RIVETED HEAVY STEEL PERIMETER WALL, BOLTS, HYDRAULIC CLAMPS & HAZARD STRIPES ===
  const segmentCount = 48;
  const wallBaseY = getDishHeight(stadium.dishRadius, 0, stadium);
  const wallMat = new THREE.MeshPhysicalMaterial({
    color: 0x1e293b,
    metalness: 0.90,
    roughness: 0.28,
    normalMap: steelNormalTex,
    normalScale: new THREE.Vector2(0.28, 0.28),
    bumpMap: brushedTex,
    bumpScale: 0.016,
    clearcoat: 0.45,
    envMapIntensity: 1.75,
  });
  const wallTopCapMat = new THREE.MeshPhysicalMaterial({
    color: 0x475569,
    metalness: 0.94,
    roughness: 0.22,
    bumpMap: brushedTex,
    bumpScale: 0.012,
    envMapIntensity: 1.9,
  });
  const hazardYellowMat = new THREE.MeshStandardMaterial({
    color: 0xca8a04,
    metalness: 0.45,
    roughness: 0.42,
  });
  const ledPanelMat = new THREE.MeshStandardMaterial({
    color: neonPrimary,
    emissive: neonPrimary,
    emissiveIntensity: 0.22,
  });
  animatedLeds.push(ledPanelMat);

  const pocketWarningMat = new THREE.MeshStandardMaterial({
    color: 0xe11d48,
    emissive: 0xe11d48,
    emissiveIntensity: 0.24,
  });
  animatedLeds.push(pocketWarningMat);

  // Instanced Hex Bolts/Rivets along the Bolted Rim
  const rivetGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.06, 6);
  const rivetInstanced = new THREE.InstancedMesh(rivetGeo, wallTopCapMat, segmentCount);
  const segLen = (Math.PI * 2 * stadium.dishRadius) / segmentCount + 0.06;

  for (let i = 0; i < segmentCount; i++) {
    const a = (i / segmentCount) * Math.PI * 2;
    const x = Math.cos(a) * stadium.dishRadius;
    const z = Math.sin(a) * stadium.dishRadius;
    const pocket = isAngleInPocket(x, z, stadium);

    dummy.position.set(
      x,
      pocket ? wallBaseY - 20 : wallBaseY + stadium.rimHeight * 1.02,
      z
    );
    dummy.rotation.set(0, -a, 0);
    dummy.updateMatrix();
    rivetInstanced.setMatrixAt(i, dummy.matrix);

    if (pocket) {
      const marker = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.10, segLen), pocketWarningMat);
      marker.position.set(x, wallBaseY + 0.03, z);
      marker.rotation.y = -a;
      group.add(marker);

      const chute = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.06, segLen * 1.08), wallMat);
      chute.position.set(
        Math.cos(a) * (stadium.dishRadius + 0.55),
        wallBaseY - 0.12,
        Math.sin(a) * (stadium.dishRadius + 0.55)
      );
      chute.rotation.y = -a;
      group.add(chute);
      continue;
    }

    const wallSeg = new THREE.Mesh(new THREE.BoxGeometry(0.36, stadium.rimHeight, segLen), wallMat);
    wallSeg.position.set(x, wallBaseY + stadium.rimHeight * 0.45, z);
    wallSeg.rotation.y = -a;
    wallSeg.receiveShadow = true;
    group.add(wallSeg);

    const wallCap = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.085, segLen + 0.02),
      i % 6 === 0 ? hazardYellowMat : wallTopCapMat
    );
    wallCap.position.set(x, wallBaseY + stadium.rimHeight * 0.96, z);
    wallCap.rotation.y = -a;
    group.add(wallCap);

    if (i % 3 === 0) {
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.10, segLen - 0.18), ledPanelMat);
      led.position.set(
        Math.cos(a) * (stadium.dishRadius - 0.17),
        wallBaseY + stadium.rimHeight * 0.58,
        Math.sin(a) * (stadium.dishRadius - 0.17)
      );
      led.rotation.y = -a;
      group.add(led);
    }
  }
  group.add(rivetInstanced);

  // 8 Heavy Industrial Hydraulic Clamp Brackets around outer bolted rim
  const clampPistonMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    metalness: 0.78,
    roughness: 0.28,
  });
  for (let c = 0; c < 8; c++) {
    const a = (c / 8) * Math.PI * 2 + Math.PI / 8;
    const clampGroup = new THREE.Group();
    clampGroup.position.set(
      Math.cos(a) * (stadium.dishRadius + 0.36),
      wallBaseY + stadium.rimHeight * 0.45,
      Math.sin(a) * (stadium.dishRadius + 0.36)
    );
    clampGroup.rotation.y = -a;

    const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.85, 0.48), wallMat);
    clampGroup.add(bracket);
    const piston = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.75, 10), clampPistonMat);
    piston.rotation.z = 0.28;
    piston.position.set(-0.18, 0.15, 0);
    clampGroup.add(piston);
    group.add(clampGroup);
  }

  // === 3B. ARENA-TYPE DISTINCT 3D ARCHITECTURE ===
  if (stadium.arenaShape === "fortress_pillars") {
    const pillars = getStadiumPillars(stadium);
    pillars.forEach((pil) => {
      const py = getDishHeight(pil.x, pil.z, stadium);
      const pillarMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(pil.radius * 0.85, pil.radius, pil.height, 8),
        wallMat
      );
      pillarMesh.position.set(pil.x, py + pil.height * 0.5, pil.z);
      pillarMesh.receiveShadow = true;
      group.add(pillarMesh);

      const capRing = new THREE.Mesh(
        new THREE.TorusGeometry(pil.radius * 0.86, 0.04, 8, 16),
        ledPanelMat
      );
      capRing.rotation.x = Math.PI / 2;
      capRing.position.set(pil.x, py + pil.height * 0.88, pil.z);
      group.add(capRing);
    });
  } else if (stadium.arenaShape === "raised_dais") {
    const daisR = stadium.dishRadius * 0.25;
    const daisRing = new THREE.Mesh(new THREE.TorusGeometry(daisR, 0.04, 8, 48), ledPanelMat);
    daisRing.rotation.x = Math.PI / 2;
    daisRing.position.y = getDishHeight(daisR * 0.9, 0, stadium) + 0.02;
    group.add(daisRing);
  } else if (stadium.arenaShape === "steel_cage") {
    for (let c = 0; c < 16; c++) {
      const a = (c / 16) * Math.PI * 2;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.85, 0.11), wallTopCapMat);
      post.position.set(
        Math.cos(a) * stadium.dishRadius,
        wallBaseY + 1.05,
        Math.sin(a) * stadium.dishRadius
      );
      group.add(post);
    }
    const upperCageRing = new THREE.Mesh(
      new THREE.TorusGeometry(stadium.dishRadius, 0.042, 8, 64),
      ledPanelMat
    );
    upperCageRing.rotation.x = Math.PI / 2;
    upperCageRing.position.y = wallBaseY + 1.95;
    group.add(upperCageRing);
  } else if (stadium.arenaShape === "cyclone_ridge") {
    addMutedRing(stadium.dishRadius * 0.52, neonSecondary, 0.16);
  }

  // === 4. CURVED STEEL GIRDERS, THIN GEODESIC CAGE DOME & OVERHEAD SPOTLIGHTS ===
  // 4 thin arched industrial steel girders spanning high above the arena (keeps sightlines crystal clear)
  const archR = stadium.dishRadius + 0.85;
  const archPeakY = wallBaseY + stadium.dishRadius * 0.92;
  for (let g = 0; g < 2; g++) {
    const rotY = (g * Math.PI) / 2 + Math.PI / 4;
    const pts: THREE.Vector3[] = [];
    for (let k = 0; k <= 16; k++) {
      const t = (k / 16) * Math.PI;
      pts.push(
        new THREE.Vector3(
          Math.cos(t) * archR,
          wallBaseY - 0.1 + Math.sin(t) * (archPeakY - wallBaseY + 0.4),
          0
        )
      );
    }
    const archCurve = new THREE.CatmullRomCurve3(pts);
    const girder = new THREE.Mesh(new THREE.TubeGeometry(archCurve, 28, 0.065, 6, false), wallMat);
    girder.rotation.y = rotY;
    group.add(girder);
  }

  // Ultra-thin Geodesic Steel Cage Mesh Overhead (top dome only, thin low opacity so camera never blocked)
  const domeCageGeo = new THREE.SphereGeometry(
    stadium.dishRadius + 0.95,
    18,
    8,
    0,
    Math.PI * 2,
    0,
    Math.PI * 0.34
  );
  const domeCageMat = new THREE.MeshBasicMaterial({
    color: 0x475569,
    wireframe: true,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
  });
  const domeCage = new THREE.Mesh(domeCageGeo, domeCageMat);
  domeCage.position.y = wallBaseY + 0.3;
  group.add(domeCage);

  // Extended Industrial Deck & Rim Shroud
  const shroudMat = new THREE.MeshPhysicalMaterial({
    color: 0x090f1a,
    metalness: 0.88,
    roughness: 0.30,
    side: THREE.DoubleSide,
  });
  const shroud = new THREE.Mesh(
    new THREE.CylinderGeometry(stadium.dishRadius + 0.65, stadium.dishRadius + 1.45, 1.35, 48, 1, true),
    shroudMat
  );
  shroud.position.y = wallBaseY - 0.55;
  group.add(shroud);

  const deckGeo = new THREE.RingGeometry(stadium.dishRadius + 1.1, stadium.dishRadius + 28, 64);
  deckGeo.rotateX(-Math.PI / 2);
  const deckMat = new THREE.MeshPhysicalMaterial({
    color: 0x060a14,
    metalness: 0.72,
    roughness: 0.32,
    roughnessMap: hexRoughTex,
    envMapIntensity: 1.0,
  });
  const deck = new THREE.Mesh(deckGeo, deckMat);
  deck.position.y = wallBaseY - 1.15;
  deck.receiveShadow = true;
  group.add(deck);

  // Subtle Upper Catwalk Halo Ring
  const haloRing = new THREE.Mesh(
    new THREE.TorusGeometry(stadium.dishRadius * 0.56, 0.045, 8, 48),
    wallTopCapMat
  );
  haloRing.rotation.x = Math.PI / 2;
  haloRing.position.y = archPeakY + 0.18;
  group.add(haloRing);
  beaconRings.push(haloRing);

  // 4 Overhead Spotlights (vertical soft downward light shafts — NO wide green/teal cross beams!) & Red Alert Beacons
  const beamTex = getVolumetricBeamTexture();
  for (let p = 0; p < 4; p++) {
    const a = (p / 4) * Math.PI * 2 + Math.PI / 4;
    const spotR = stadium.dishRadius * 0.54;
    const spotGroup = new THREE.Group();
    spotGroup.position.set(Math.cos(a) * spotR, archPeakY + 0.12, Math.sin(a) * spotR);

    const lampHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.28, 12), wallTopCapMat);
    spotGroup.add(lampHousing);

    // Soft downward industrial spotlight shaft (high overhead, very subtle 0.028 alpha)
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xe2e8f0,
      alphaMap: beamTex,
      transparent: true,
      opacity: 0.028,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const beamCone = new THREE.Mesh(
      new THREE.ConeGeometry(stadium.dishRadius * 0.26, archPeakY + 0.4, 18, 1, true),
      beamMat
    );
    beamCone.position.y = -(archPeakY * 0.5);
    spotGroup.add(beamCone);
    volumetricBeams.push(beamCone);

    // Red Warning Strobe Beacon mounted on outer rim clamp piers (lit ONLY during critical moments!)
    const strobeMat = new THREE.MeshStandardMaterial({
      color: 0x3f0e16,
      emissive: 0xef4444,
      emissiveIntensity: 0.0,
    });
    warningStrobes.push(strobeMat);
    const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.18, 12), strobeMat);
    beacon.position.set(
      Math.cos(a) * (stadium.dishRadius + 0.45),
      wallBaseY + stadium.rimHeight + 0.18,
      Math.sin(a) * (stadium.dishRadius + 0.45)
    );
    // Keep unused steelNormalTex reference clean in module
    void steelNormalTex;
    group.add(beacon);
    group.add(spotGroup);
  }

  // Atmospheric floating stadium dust & heat-ember motes (110 particles in 1 GPU draw call)
  const dustCount = 110;
  const dustPos = new Float32Array(dustCount * 3);
  for (let d = 0; d < dustCount; d++) {
    const a = (d / dustCount) * Math.PI * 2 * 3.7;
    const rad = stadium.dishRadius * (0.25 + (d % 17) / 18 * 0.78);
    dustPos[d * 3] = Math.cos(a) * rad;
    dustPos[d * 3 + 1] = 0.6 + ((d * 19) % 100) / 100 * 6.8;
    dustPos[d * 3 + 2] = Math.sin(a) * rad;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute("position", new THREE.BufferAttribute(dustPos, 3));
  const arenaDustMat = new THREE.PointsMaterial({
    color: neonSecondary,
    size: 0.09,
    transparent: true,
    opacity: 0.28,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const arenaDust = new THREE.Points(dustGeo, arenaDustMat);
  group.add(arenaDust);

  let isLowQuality = false;
  let allowReflector = false;
  let activeEnvBase = 1.85;
  const setQualityPreset = (preset: "low" | "medium" | "high") => {
    const lq = preset === "low";
    isLowQuality = lq;
    // Planar Reflector re-renders entire scene; restrict to High preset so Medium stays fast 60 FPS
    allowReflector = preset === "high";
    reflector.visible = allowReflector;
    reflectorCover.visible = !lq;
    aoMesh.visible = !lq;
    activeEnvBase = preset === "high" ? 1.25 : preset === "medium" ? 0.98 : 0.72;
    dishMat.envMapIntensity = activeEnvBase;
    volumetricBeams.forEach((b) => {
      b.visible = !lq;
    });
  };
  const setLowQuality = (lq: boolean) => setQualityPreset(lq ? "low" : "medium");

  const updateVisuals = (
    timeSec: number,
    clashPulse: number,
    isCritical = false,
    dimFactor = 1.0
  ) => {
    const dim = Math.max(0.04, Math.min(1.0, dimFactor));
    const isClashing = clashPulse > 0.05;
    const blinkPhase = isClashing ? (Math.sin(timeSec * 56) > 0 ? 1.0 : 0.2) : 0.0;
    animatedLeds.forEach((mat, idx) => {
      const restBase = idx < 3 ? 0.13 : 0.20;
      mat.emissiveIntensity =
        (isClashing ? restBase + clashPulse * 1.15 * blinkPhase : restBase) * dim;
    });

    dishMat.color.setHex(0xffffff).multiplyScalar(dim);
    dishMat.envMapIntensity = activeEnvBase * dim;
    wallMat.color.setHex(0x1e293b).multiplyScalar(dim);
    wallTopCapMat.color.setHex(0x475569).multiplyScalar(dim);
    hazardYellowMat.color.setHex(0xca8a04).multiplyScalar(dim);
    toothMat.emissiveIntensity = 0.08 * dim;
    reflector.visible = allowReflector && dim > 0.45;
    reflectorCover.visible = !isLowQuality && dim > 0.30;
    reflectorGlassMat.opacity = 0.66 * dim;

    // Red warning strobes activate ONLY during critical moments (low Burst HP / Sudden Death) or peak impacts
    const strobeActive = !isLowQuality && (isCritical || clashPulse > 0.72);
    const redPulse = Math.sin(timeSec * 16) > 0 ? 2.4 : 0.15;
    warningStrobes.forEach((st) => {
      st.emissiveIntensity = (strobeActive ? redPulse : 0.0) * dim;
    });

    volumetricBeams.forEach((beam, idx) => {
      const bm = beam.material as THREE.MeshBasicMaterial;
      bm.opacity = (0.024 + Math.sin(timeSec * 1.1 + idx) * 0.005 + (isCritical ? 0.015 : 0)) * dim;
    });
    arenaDust.rotation.y = timeSec * 0.045;
    arenaDustMat.opacity = isLowQuality ? 0 : (0.22 + clashPulse * 0.16) * dim;
  };

  const dispose = () => {
    reflector.dispose();
    group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.geometry?.dispose();
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        mats.forEach((mat) => mat?.dispose());
      }
    });
  };

  return {
    group,
    animatedLeds,
    warningStrobes,
    beaconRings,
    volumetricBeams,
    reflector,
    reflectorGlassMat,
    setLowQuality,
    setQualityPreset,
    updateVisuals,
    dispose,
  };
}
