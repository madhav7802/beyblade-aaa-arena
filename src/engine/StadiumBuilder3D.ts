import * as THREE from "three";
import { StadiumConfig } from "@/types/game";
import { getDishHeight, getStadiumPillars, isAngleInPocket } from "@/engine/BattlePhysics";
import {
  getBrushedMetalTexture,
  getCarbonHexRoughnessTexture,
  getVolumetricBeamTexture,
} from "@/engine/ArenaEnvironment";

export interface BuiltStadium {
  group: THREE.Group;
  animatedLeds: THREE.MeshStandardMaterial[];
  beaconRings: THREE.Mesh[];
  volumetricBeams: THREE.Mesh[];
  updateVisuals: (timeSec: number, clashPulse: number) => void;
  dispose: () => void;
}

function createHighResFloorTexture(
  baseHex: string,
  neonHex: string,
  lineHex: string
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 2048;
  canvas.height = 2048;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 2048, 2048);

  // Photorealistic radial anodized sheen + obsidian corner vignette
  const grad = ctx.createRadialGradient(1024, 1024, 40, 1024, 1024, 1024);
  grad.addColorStop(0, "rgba(255,255,255,0.08)");
  grad.addColorStop(0.45, "rgba(15,23,42,0.16)");
  grad.addColorStop(0.8, "rgba(0,0,0,0.48)");
  grad.addColorStop(1, "rgba(0,0,0,0.86)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 2048, 2048);

  // Fine concentric spin-wear brush striations from real top combat
  for (let r = 80; r < 960; r += 9) {
    ctx.strokeStyle = r % 27 === 0 ? "rgba(255,255,255,0.025)" : "rgba(0,0,0,0.06)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(1024, 1024, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Crisp 2K hexagonal carbon-armor matrix
  const size = 68;
  const h = Math.sqrt(3) * size;
  ctx.strokeStyle = "rgba(148, 163, 184, 0.16)";
  ctx.lineWidth = 2.6;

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

  // Calibration crosshairs & center tournament seal
  ctx.strokeStyle = "rgba(255,255,255,0.11)";
  ctx.lineWidth = 3.5;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(1024 + Math.cos(a) * 180, 1024 + Math.sin(a) * 180);
    ctx.lineTo(1024 + Math.cos(a) * 880, 1024 + Math.sin(a) * 880);
    ctx.stroke();
  }

  ctx.strokeStyle = neonHex;
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.arc(1024, 1024, 296, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = lineHex;
  ctx.lineWidth = 13;
  ctx.beginPath();
  ctx.arc(1024, 1024, 712, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  return tex;
}

export function buildStadiumMesh(stadium: StadiumConfig): BuiltStadium {
  const group = new THREE.Group();
  const animatedLeds: THREE.MeshStandardMaterial[] = [];
  const beaconRings: THREE.Mesh[] = [];
  const volumetricBeams: THREE.Mesh[] = [];

  const neonPrimary = new THREE.Color(stadium.neonAccentColor);
  const neonSecondary = new THREE.Color(stadium.secondaryNeonColor);
  const hexRoughTex = getCarbonHexRoughnessTexture();
  const brushedTex = getBrushedMetalTexture();

  // === 1. REFLECTIVE CLEARCOATED CONCAVE STADIUM BOWL ===
  const dishGeo = new THREE.RingGeometry(0.01, stadium.dishRadius, 96, 32);
  dishGeo.rotateX(-Math.PI / 2);
  const pos = dishGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, getDishHeight(x, z, stadium));
  }
  dishGeo.computeVertexNormals();

  const floorTex = createHighResFloorTexture(
    stadium.floorHexColor,
    stadium.neonAccentColor,
    stadium.secondaryNeonColor
  );

  const dishMat = new THREE.MeshPhysicalMaterial({
    map: floorTex,
    roughnessMap: hexRoughTex,
    bumpMap: hexRoughTex,
    bumpScale: 0.018,
    roughness: 0.30,
    metalness: 0.48,
    clearcoat: 0.78,
    clearcoatRoughness: 0.14,
    envMapIntensity: 1.75,
  });
  const dishMesh = new THREE.Mesh(dishGeo, dishMat);
  dishMesh.receiveShadow = true;
  group.add(dishMesh);

  // Recessed Center Seal (grim subdued neon at rest, blinks bright on clash)
  const centerSealMat = new THREE.MeshStandardMaterial({
    color: neonPrimary,
    emissive: neonPrimary,
    emissiveIntensity: 0.42,
    side: THREE.DoubleSide,
  });
  animatedLeds.push(centerSealMat);
  const centerSeal = new THREE.Mesh(
    new THREE.RingGeometry(0.55, 0.78, 36),
    centerSealMat
  );
  centerSeal.rotation.x = -Math.PI / 2;
  centerSeal.position.y = getDishHeight(0.65, 0, stadium) + 0.015;
  group.add(centerSeal);

  // === 2. CRISP BOUNDARY LINES & XTREME RAIL TEETH (Subdued grim look until clash!) ===
  const addNeonRing = (radius: number, color: THREE.Color, intensity: number) => {
    const ringGeo = new THREE.TorusGeometry(radius, 0.028, 10, 96);
    ringGeo.rotateX(Math.PI / 2);
    const ringMat = new THREE.MeshStandardMaterial({
      color,
      emissive: color,
      emissiveIntensity: intensity,
    });
    animatedLeds.push(ringMat);
    const mesh = new THREE.Mesh(ringGeo, ringMat);
    mesh.position.y = getDishHeight(radius, 0, stadium) + 0.025;
    group.add(mesh);
    return mesh;
  };

  addNeonRing(stadium.dishRadius * 0.3, neonPrimary, 0.38);
  addNeonRing(stadium.dishRadius * 0.75, neonSecondary, 0.45);

  // Xtreme Rail gear-teeth ring
  const railTeethCount = 60;
  const railRadius = stadium.dishRadius * 0.775;
  const railY = getDishHeight(railRadius, 0, stadium) + 0.03;
  const toothGeo = new THREE.BoxGeometry(0.08, 0.045, 0.14);
  const toothMat = new THREE.MeshPhysicalMaterial({
    color: 0x94a3b8,
    metalness: 0.92,
    roughness: 0.22,
    emissive: neonSecondary,
    emissiveIntensity: 0.18,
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

  // === 3. ARMORED PERIMETER WALL SEGMENTS, POCKETS & ANIMATED LED PANELS ===
  const segmentCount = 48;
  const wallBaseY = getDishHeight(stadium.dishRadius, 0, stadium);
  const wallMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    metalness: 0.85,
    roughness: 0.24,
    bumpMap: brushedTex,
    bumpScale: 0.012,
    clearcoat: 0.6,
    envMapIntensity: 1.6,
  });
  const wallTopCapMat = new THREE.MeshPhysicalMaterial({
    color: 0x334155,
    metalness: 0.92,
    roughness: 0.16,
    envMapIntensity: 1.9,
  });
  const ledPanelMat = new THREE.MeshStandardMaterial({
    color: neonPrimary,
    emissive: neonPrimary,
    emissiveIntensity: 0.42,
  });
  animatedLeds.push(ledPanelMat);

  const pocketWarningMat = new THREE.MeshStandardMaterial({
    color: 0xe11d48,
    emissive: 0xe11d48,
    emissiveIntensity: 0.52,
  });
  animatedLeds.push(pocketWarningMat);

  const segLen = (Math.PI * 2 * stadium.dishRadius) / segmentCount + 0.06;

  for (let i = 0; i < segmentCount; i++) {
    const a = (i / segmentCount) * Math.PI * 2;
    const x = Math.cos(a) * stadium.dishRadius;
    const z = Math.sin(a) * stadium.dishRadius;
    const pocket = isAngleInPocket(x, z, stadium);

    if (pocket) {
      // Glowing crimson Ring-Out chute sill + recessed chute floor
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

    const wallSeg = new THREE.Mesh(new THREE.BoxGeometry(0.34, stadium.rimHeight, segLen), wallMat);
    wallSeg.position.set(x, wallBaseY + stadium.rimHeight * 0.45, z);
    wallSeg.rotation.y = -a;
    wallSeg.receiveShadow = true;
    group.add(wallSeg);

    const wallCap = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, segLen + 0.02), wallTopCapMat);
    wallCap.position.set(x, wallBaseY + stadium.rimHeight * 0.96, z);
    wallCap.rotation.y = -a;
    group.add(wallCap);

    if (i % 2 === 0) {
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.13, segLen - 0.14), ledPanelMat);
      led.position.set(
        Math.cos(a) * (stadium.dishRadius - 0.16),
        wallBaseY + stadium.rimHeight * 0.58,
        Math.sin(a) * (stadium.dishRadius - 0.16)
      );
      led.rotation.y = -a;
      group.add(led);
    }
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
        new THREE.TorusGeometry(pil.radius * 0.86, 0.045, 8, 16),
        ledPanelMat
      );
      capRing.rotation.x = Math.PI / 2;
      capRing.position.set(pil.x, py + pil.height * 0.88, pil.z);
      group.add(capRing);
    });
  } else if (stadium.arenaShape === "raised_dais") {
    const daisR = stadium.dishRadius * 0.25;
    const daisRing = new THREE.Mesh(
      new THREE.TorusGeometry(daisR, 0.06, 8, 48),
      ledPanelMat
    );
    daisRing.rotation.x = Math.PI / 2;
    daisRing.position.y = getDishHeight(daisR * 0.9, 0, stadium) + 0.02;
    group.add(daisRing);
  } else if (stadium.arenaShape === "steel_cage") {
    // 16 vertical plasma containment cage pillars around perimeter
    for (let c = 0; c < 16; c++) {
      const a = (c / 16) * Math.PI * 2;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.85, 0.14), wallTopCapMat);
      post.position.set(
        Math.cos(a) * stadium.dishRadius,
        wallBaseY + 1.05,
        Math.sin(a) * stadium.dishRadius
      );
      group.add(post);
    }
    const upperCageRing = new THREE.Mesh(
      new THREE.TorusGeometry(stadium.dishRadius, 0.055, 8, 64),
      ledPanelMat
    );
    upperCageRing.rotation.x = Math.PI / 2;
    upperCageRing.position.y = wallBaseY + 1.95;
    group.add(upperCageRing);
  } else if (stadium.arenaShape === "cyclone_ridge") {
    addNeonRing(stadium.dishRadius * 0.52, neonSecondary, 0.45);
  }

  // === 4. FUTURISTIC STADIUM DECK, TIERED COLLAR & 4 LIGHT PYLONS ===
  const shroudMat = new THREE.MeshPhysicalMaterial({
    color: 0x070d1b,
    metalness: 0.88,
    roughness: 0.28,
    clearcoat: 0.5,
    side: THREE.DoubleSide,
  });
  const shroud = new THREE.Mesh(
    new THREE.CylinderGeometry(stadium.dishRadius + 0.65, stadium.dishRadius + 1.45, 1.35, 48, 1, true),
    shroudMat
  );
  shroud.position.y = wallBaseY - 0.55;
  group.add(shroud);

  // Extended reflective Cyber Arena Surround Deck fading into Fog
  const deckGeo = new THREE.RingGeometry(stadium.dishRadius + 1.1, stadium.dishRadius + 28, 64);
  deckGeo.rotateX(-Math.PI / 2);
  const deckMat = new THREE.MeshPhysicalMaterial({
    color: 0x050914,
    metalness: 0.72,
    roughness: 0.28,
    roughnessMap: hexRoughTex,
    envMapIntensity: 1.15,
  });
  const deck = new THREE.Mesh(deckGeo, deckMat);
  deck.position.y = wallBaseY - 1.15;
  deck.receiveShadow = true;
  group.add(deck);

  // Animated Arena Beacon Halo floating above outer rim
  const haloRing = new THREE.Mesh(
    new THREE.TorusGeometry(stadium.dishRadius + 1.85, 0.045, 8, 72),
    ledPanelMat
  );
  haloRing.rotation.x = Math.PI / 2;
  haloRing.position.y = wallBaseY + 1.4;
  group.add(haloRing);
  beaconRings.push(haloRing);

  // 4 Architectural Stadium Light Pylons
  for (let p = 0; p < 4; p++) {
    const a = (p / 4) * Math.PI * 2 + Math.PI / 4;
    const pylonR = stadium.dishRadius + 1.95;
    const pylonGroup = new THREE.Group();
    pylonGroup.position.set(Math.cos(a) * pylonR, wallBaseY - 0.35, Math.sin(a) * pylonR);
    pylonGroup.rotation.y = -a;

    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.45, 3.4, 0.75), wallMat);
    pillar.position.y = 1.6;
    pillar.rotation.z = 0.16;
    pylonGroup.add(pillar);

    const lightFace = new THREE.Mesh(new THREE.BoxGeometry(0.10, 2.2, 0.36), ledPanelMat);
    lightFace.position.set(-0.22, 1.7, 0);
    lightFace.rotation.z = 0.16;
    pylonGroup.add(lightFace);

    // Soft-feathered Volumetric spotlight god-ray cone projecting into stadium air (zero hard edges)
    const beamMat = new THREE.MeshBasicMaterial({
      color: p % 2 === 0 ? neonPrimary : neonSecondary,
      alphaMap: getVolumetricBeamTexture(),
      transparent: true,
      opacity: 0.085,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const beamCone = new THREE.Mesh(
      new THREE.ConeGeometry(stadium.dishRadius * 0.38, stadium.dishRadius * 1.15, 24, 1, true),
      beamMat
    );
    beamCone.position.set(-stadium.dishRadius * 0.42, 0.45, 0);
    beamCone.rotation.z = -Math.PI * 0.34;
    pylonGroup.add(beamCone);
    volumetricBeams.push(beamCone);

    group.add(pylonGroup);
  }

  const updateVisuals = (timeSec: number, clashPulse: number) => {
    // Grim & steady at rest (zero distracting breathing); sharp crisp strobe blink ONLY on collisions!
    const isClashing = clashPulse > 0.03;
    const blinkPhase = isClashing ? (Math.sin(timeSec * 56) > 0 ? 1.0 : 0.25) : 0.0;
    animatedLeds.forEach((mat, idx) => {
      const restBase = idx === 4 ? 0.52 : 0.40;
      mat.emissiveIntensity = isClashing
        ? restBase + clashPulse * 1.95 * blinkPhase
        : restBase;
    });
    volumetricBeams.forEach((beam, idx) => {
      const bm = beam.material as THREE.MeshBasicMaterial;
      bm.opacity = 0.075 + Math.sin(timeSec * 1.4 + idx) * 0.014 + clashPulse * 0.085 * blinkPhase;
    });
    beaconRings.forEach((ring) => {
      ring.position.y = wallBaseY + 1.38;
    });
  };

  const dispose = () => {
    group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.geometry?.dispose();
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        mats.forEach((mat) => mat?.dispose());
      }
    });
  };

  return { group, animatedLeds, beaconRings, volumetricBeams, updateVisuals, dispose };
}
