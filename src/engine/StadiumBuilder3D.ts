import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { StadiumConfig } from "@/types/game";
import { getDishHeight, getStadiumPillars, isAngleInPocket } from "@/engine/BattlePhysics";
import { loadArenaMap } from "@/engine/mapLoader";
import { resolveAssetUrl } from "@/config/assets";

const stadiumGltfLoader = new GLTFLoader();
const stadiumGlbCache = new Map<string, Promise<THREE.Group | null>>();

function loadStadiumAssetGlb(url: string): Promise<THREE.Group | null> {
  const resolved = resolveAssetUrl(url);
  if (!stadiumGlbCache.has(resolved)) {
    stadiumGlbCache.set(
      resolved,
      stadiumGltfLoader
        .loadAsync(resolved)
        .then((gltf) => {
          gltf.scene.traverse((obj) => {
            if ((obj as THREE.Mesh).isMesh) {
              const m = obj as THREE.Mesh;
              m.castShadow = false;
              m.receiveShadow = true;
              const mats = Array.isArray(m.material) ? m.material : [m.material];
              mats.forEach((mat) => {
                if (mat && "envMapIntensity" in mat) {
                  (mat as THREE.MeshStandardMaterial).envMapIntensity = 0.28;
                }
              });
            }
          });
          return gltf.scene;
        })
        .catch(() => null)
    );
  }
  return stadiumGlbCache.get(resolved)!;
}
import {
  getBrushedMetalTexture,
  getCarbonHexRoughnessTexture,
  getPerimeterAoTexture,
  getSteelNormalMap,
  getVolumetricBeamTexture,
  getWetFloorRoughnessTexture,
  getWireCubeTexture,
} from "@/engine/ArenaEnvironment";

export interface BuiltMapBlock {
  group: THREE.Group;
  bodyMat: THREE.MeshStandardMaterial;
  hpFillMesh: THREE.Mesh;
  hpFillMat: THREE.MeshBasicMaterial;
}

export interface BuiltStadium {
  group: THREE.Group;
  animatedLeds: THREE.MeshStandardMaterial[];
  warningStrobes: THREE.MeshStandardMaterial[];
  beaconRings: THREE.Mesh[];
  volumetricBeams: THREE.Mesh[];
  mapBlocks: BuiltMapBlock[];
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
  secondaryHex: string,
  dishRadius = 27.3
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext("2d")!;

  // Matte dark charcoal hex stadium floor (keeps spinning tops cleanly the brightest objects!)
  ctx.fillStyle = "#0b0f17";
  ctx.fillRect(0, 0, 1024, 1024);

  // Subtle stadium floor hue wash at very low alpha so floor stays dark
  ctx.globalAlpha = 0.14;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 1024, 1024);
  ctx.globalAlpha = 1.0;

  // Radial dark charcoal vignette
  const grad = ctx.createRadialGradient(512, 512, 30, 512, 512, 512);
  grad.addColorStop(0, "rgba(45, 55, 72, 0.22)");
  grad.addColorStop(0.55, "rgba(20, 27, 40, 0.16)");
  grad.addColorStop(0.86, "rgba(8, 12, 20, 0.52)");
  grad.addColorStop(1, "rgba(4, 6, 12, 0.92)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 1024);

  // Crisp matte-dark hex tile pattern scaled inversely with R so tiles never stretch on R=35*topRadius bowls
  const size = Math.max(14, Math.round(38 * (10 / Math.max(10, dishRadius))));
  const h = Math.sqrt(3) * size;
  const maxCols = Math.ceil(1024 / (size * 1.5)) + 2;
  const maxRows = Math.ceil(1024 / h) + 2;
  ctx.strokeStyle = "rgba(15, 23, 42, 0.85)";
  ctx.lineWidth = Math.max(1.2, 2.2 * (size / 38));
  for (let row = -1; row < maxRows; row++) {
    for (let col = -1; col < maxCols; col++) {
      const cx = col * size * 1.5;
      const cy = row * h + (col % 2 === 0 ? 0 : h / 2);
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i;
        const px = cx + size * 0.92 * Math.cos(a);
        const py = cy + size * 0.92 * Math.sin(a);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = (row + col) % 2 === 0 ? "rgba(26, 33, 46, 0.34)" : "rgba(17, 23, 34, 0.24)";
      ctx.fill();
      ctx.stroke();
    }
  }

  // Subtle concentric dark wear tracks
  for (let r = 90; r < 460; r += 28) {
    ctx.strokeStyle = r % 56 === 0 ? "rgba(148, 163, 184, 0.04)" : "rgba(0, 0, 0, 0.14)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(512, 512, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Subtle lime-teal Xtreme track rings painted onto dark bowl surface
  ctx.globalAlpha = 0.24;
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(512, 512, 152, 0, Math.PI * 2);
  ctx.stroke();

  ctx.globalAlpha = 0.42;
  ctx.strokeStyle = "#84cc16";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(512, 512, 366, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 0.18;
  ctx.strokeStyle = secondaryHex;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(512, 512, 380, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1.0;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createGridWallTexture(dishRadius = 27.3): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;

  // Matte deep navy-charcoal backdrop wall
  ctx.fillStyle = "#080e1a";
  ctx.fillRect(0, 0, 512, 256);

  // Subtle panel grid lines across upper arena wall
  ctx.strokeStyle = "rgba(51, 65, 85, 0.42)";
  ctx.lineWidth = 1.5;
  for (let x = 0; x <= 512; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 42);
    ctx.lineTo(x, 256);
    ctx.stroke();
  }
  for (let y = 48; y <= 256; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }

  // Anime-style slim lime/charcoal checkered stadium trim band near bottom edge
  const bandY = 216;
  ctx.fillStyle = "#0f172a";
  ctx.fillRect(0, bandY, 512, 22);
  for (let i = 0; i < 16; i++) {
    ctx.fillStyle = i % 2 === 0 ? "rgba(132, 204, 22, 0.52)" : "rgba(15, 23, 42, 0.9)";
    ctx.fillRect(i * 32, bandY + 4, 28, 12);
  }
  // Thin crimson bottom lip right above teal rail
  ctx.fillStyle = "rgba(185, 28, 28, 0.72)";
  ctx.fillRect(0, 244, 512, 12);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(Math.max(8, Math.round((dishRadius / 9) * 8)), 1);
  return tex;
}

export function buildStadiumMesh(stadium: StadiumConfig): BuiltStadium {
  const group = new THREE.Group();
  const animatedLeds: THREE.MeshStandardMaterial[] = [];
  const warningStrobes: THREE.MeshStandardMaterial[] = [];
  const beaconRings: THREE.Mesh[] = [];
  const volumetricBeams: THREE.Mesh[] = [];
  const mapBlocks: BuiltMapBlock[] = [];

  const neonPrimary = new THREE.Color(stadium.neonAccentColor);
  const neonSecondary = new THREE.Color(stadium.secondaryNeonColor);
  const floorTileScale = Math.max(1, Math.round(stadium.dishRadius / 9));
  const hexRoughTex = getCarbonHexRoughnessTexture().clone();
  hexRoughTex.wrapS = THREE.RepeatWrapping;
  hexRoughTex.wrapT = THREE.RepeatWrapping;
  hexRoughTex.repeat.set(floorTileScale * 2, floorTileScale * 2);
  hexRoughTex.needsUpdate = true;

  const brushedTex = getBrushedMetalTexture().clone();
  brushedTex.wrapS = THREE.RepeatWrapping;
  brushedTex.wrapT = THREE.RepeatWrapping;
  brushedTex.repeat.set(floorTileScale, floorTileScale);
  brushedTex.needsUpdate = true;

  const wetRoughTex = getWetFloorRoughnessTexture().clone();
  wetRoughTex.wrapS = THREE.RepeatWrapping;
  wetRoughTex.wrapT = THREE.RepeatWrapping;
  wetRoughTex.repeat.set(floorTileScale, floorTileScale);
  wetRoughTex.needsUpdate = true;

  const steelNormalTex = getSteelNormalMap();

  // === 1. BRUSHED SCRATCHED STEEL BOWL WITH REAL CENTER REFLECTION ===
  const dishGeo = new THREE.RingGeometry(0.01, stadium.dishRadius, 96, 36);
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
    stadium.secondaryNeonColor,
    stadium.dishRadius
  );

  const dishMat = new THREE.MeshStandardMaterial({
    map: floorTex,
    roughnessMap: wetRoughTex,
    bumpMap: brushedTex,
    bumpScale: 0.004,
    roughness: 0.72,
    metalness: 0.30,
    envMapIntensity: 0.28,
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
    color: 0x090e1a,
    transparent: true,
    opacity: 0.78,
    roughness: 0.64,
    roughnessMap: wetRoughTex,
    bumpMap: brushedTex,
    bumpScale: 0.008,
    metalness: 0.32,
    envMapIntensity: 0.32,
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

  // Glowing Teal Xtreme Rail Teeth & Continuous Inner Teal Light Strip
  const railTeethCount = Math.max(60, Math.round(stadium.dishRadius * 3.5));
  const railRadius = stadium.dishRadius * 0.775;
  const railY = getDishHeight(railRadius, 0, stadium) + 0.03;
  const toothGeo = new THREE.BoxGeometry(0.08, 0.045, 0.14);
  const toothMat = new THREE.MeshStandardMaterial({
    color: 0x0f766e,
    metalness: 0.55,
    roughness: 0.28,
    emissive: 0x14b8a6,
    emissiveIntensity: 0.68,
    envMapIntensity: 0.35,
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

  // Continuous Glowing Teal Perimeter Rail Wall Band (inside rim wall, matching anime track wall)
  const wallBaseY = getDishHeight(stadium.dishRadius, 0, stadium);
  const tealRailBandMat = new THREE.MeshStandardMaterial({
    color: 0x0891b2,
    emissive: 0x06b6d4,
    emissiveIntensity: 0.62,
    roughness: 0.26,
    metalness: 0.35,
    side: THREE.BackSide,
    envMapIntensity: 0.25,
  });
  animatedLeds.push(tealRailBandMat);
  const tealRailBand = new THREE.Mesh(
    new THREE.CylinderGeometry(stadium.dishRadius - 0.19, stadium.dishRadius - 0.21, 0.28, 64, 1, true),
    tealRailBandMat
  );
  tealRailBand.position.y = wallBaseY + 0.22;
  group.add(tealRailBand);

  // === 3. DARK GRID PERIMETER WALL, BOLTS, HYDRAULIC CLAMPS & CHECKERED TRIM ===
  const segmentCount = Math.max(48, Math.round(stadium.dishRadius * 2.8));
  const gridWallTex = createGridWallTexture(stadium.dishRadius);
  const gridBackdropMat = new THREE.MeshStandardMaterial({
    map: gridWallTex,
    roughness: 0.86,
    metalness: 0.15,
    side: THREE.BackSide,
    envMapIntensity: 0.20,
  });
  const wallBackdropH = Math.max(4.2, stadium.dishRadius * 0.22);
  const gridBackdrop = new THREE.Mesh(
    new THREE.CylinderGeometry(stadium.dishRadius + 0.55, stadium.dishRadius + 0.22, wallBackdropH, segmentCount, 1, true),
    gridBackdropMat
  );
  gridBackdrop.position.y = wallBaseY + stadium.rimHeight * 0.85 + wallBackdropH * 0.48;
  group.add(gridBackdrop);

  const wallMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    metalness: 0.45,
    roughness: 0.62,
    normalMap: steelNormalTex,
    normalScale: new THREE.Vector2(0.18, 0.18),
    bumpMap: brushedTex,
    bumpScale: 0.008,
    envMapIntensity: 0.26,
  });
  const wallTopCapMat = new THREE.MeshStandardMaterial({
    color: 0x263142,
    metalness: 0.50,
    roughness: 0.52,
    bumpMap: brushedTex,
    bumpScale: 0.006,
    envMapIntensity: 0.30,
  });
  const hazardYellowMat = new THREE.MeshStandardMaterial({
    color: 0x65a30d,
    metalness: 0.30,
    roughness: 0.55,
    envMapIntensity: 0.25,
  });
  const ledPanelMat = new THREE.MeshStandardMaterial({
    color: 0x06b6d4,
    emissive: 0x14b8a6,
    emissiveIntensity: 0.52,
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

  // Flat Glowing Magenta Outer Edge Rail along non-pocket barriers (Apex Spin contrast trim, 2 instanced draw calls)
  const magentaCoreMat = new THREE.MeshStandardMaterial({
    color: 0xe879f9,
    emissive: 0xd946ef,
    emissiveIntensity: 0.72,
    roughness: 0.25,
    metalness: 0.25,
  });
  animatedLeds.push(magentaCoreMat);
  const magentaHaloMat = new THREE.MeshBasicMaterial({
    color: 0xf0abfc,
    transparent: true,
    opacity: 0.24,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const showMagentaRim = stadium.arenaShape !== "steel_cage";
  const magentaCoreInst = showMagentaRim
    ? new THREE.InstancedMesh(new THREE.BoxGeometry(0.09, 0.04, segLen * 0.98), magentaCoreMat, segmentCount)
    : null;
  const magentaHaloInst = showMagentaRim
    ? new THREE.InstancedMesh(new THREE.BoxGeometry(0.18, 0.075, segLen * 0.98), magentaHaloMat, segmentCount)
    : null;
  const magDummy = new THREE.Object3D();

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

    if (magentaCoreInst && magentaHaloInst) {
      magDummy.position.set(
        Math.cos(a) * (stadium.dishRadius - 0.22),
        pocket ? wallBaseY - 20 : wallBaseY + 0.085,
        Math.sin(a) * (stadium.dishRadius - 0.22)
      );
      magDummy.rotation.set(0, -a, 0);
      magDummy.updateMatrix();
      magentaCoreInst.setMatrixAt(i, magDummy.matrix);
      magentaHaloInst.setMatrixAt(i, magDummy.matrix);
    }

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
  if (magentaCoreInst) group.add(magentaCoreInst);
  if (magentaHaloInst) group.add(magentaHaloInst);

  // 8 Heavy Industrial Hydraulic Clamp Brackets around outer bolted rim (Blender GLB upgrade + instant primitive fallback)
  const clampPistonMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    metalness: 0.78,
    roughness: 0.28,
  });
  const clampGroups: THREE.Group[] = [];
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
    clampGroups.push(clampGroup);
    group.add(clampGroup);
  }

  if (stadium.mapId) {
    const loadedMap = loadArenaMap(stadium.mapId, stadium.dishRadius);
    loadedMap.spawns.forEach((sp, idx) => {
      const sy = getDishHeight(sp.x, sp.z, stadium) + 0.025;
      const padMat = new THREE.MeshBasicMaterial({
        color: idx === 0 ? 0x38bdf8 : 0xf43f5e,
        transparent: true,
        opacity: 0.72,
      });
      const padRing = new THREE.Mesh(
        new THREE.RingGeometry(loadedMap.topRadius * 1.15, loadedMap.topRadius * 1.55, 28),
        padMat
      );
      padRing.rotation.x = -Math.PI / 2;
      padRing.position.set(sp.x, sy, sp.z);
      group.add(padRing);
    });

    // Mapped solid bumper pillars (restitution 0.7)
    loadedMap.pillars.forEach((pil) => {
      const py = getDishHeight(pil.x, pil.z, stadium);
      const pHeight = 0.95;
      const pillarMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(pil.radius * 0.88, pil.radius, pHeight, 14),
        wallMat
      );
      pillarMesh.position.set(pil.x, py + pHeight * 0.5, pil.z);
      pillarMesh.receiveShadow = true;
      group.add(pillarMesh);

      const capRing = new THREE.Mesh(
        new THREE.TorusGeometry(pil.radius * 0.90, 0.04, 8, 20),
        ledPanelMat
      );
      capRing.rotation.x = Math.PI / 2;
      capRing.position.set(pil.x, py + pHeight * 0.88, pil.z);
      group.add(capRing);
    });

    // Mapped destructible 3-HP Energy Cube crate blocks (wireframe lattice + warm amber/crimson HP feedback)
    const blockH = 0.76;
    const wireCubeTex = getWireCubeTexture();
    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      metalness: 0.55,
      roughness: 0.45,
    });
    const hpBgMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
    loadedMap.blocks.forEach((blk) => {
      const by = getDishHeight(blk.x, blk.z, stadium);
      const blkGroup = new THREE.Group();
      blkGroup.position.set(blk.x, by, blk.z);

      const bodyMat = new THREE.MeshStandardMaterial({
        color: 0xf59e0b,
        map: wireCubeTex,
        transparent: true,
        opacity: 0.90,
        emissive: 0xd97706,
        emissiveIntensity: 0.34,
        metalness: 0.25,
        roughness: 0.26,
      });
      const bodyMesh = new THREE.Mesh(
        new THREE.BoxGeometry(blk.sideLength * 0.94, blockH, blk.sideLength * 0.94),
        bodyMat
      );
      bodyMesh.position.y = blockH * 0.5;
      bodyMesh.castShadow = true;
      bodyMesh.receiveShadow = true;
      blkGroup.add(bodyMesh);

      const frameMesh = new THREE.Mesh(
        new THREE.BoxGeometry(blk.sideLength * 1.02, blockH * 0.20, blk.sideLength * 1.02),
        frameMat
      );
      frameMesh.position.y = blockH * 0.78;
      blkGroup.add(frameMesh);

      const hpBg = new THREE.Mesh(
        new THREE.PlaneGeometry(blk.sideLength * 0.78, 0.14),
        hpBgMat
      );
      hpBg.rotation.x = -Math.PI / 2;
      hpBg.position.y = blockH + 0.045;
      blkGroup.add(hpBg);

      const hpFillMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
      const hpFillMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(blk.sideLength * 0.72, 0.09),
        hpFillMat
      );
      hpFillMesh.rotation.x = -Math.PI / 2;
      hpFillMesh.position.y = blockH + 0.055;
      blkGroup.add(hpFillMesh);

      group.add(blkGroup);
      mapBlocks.push({ group: blkGroup, bodyMat, hpFillMesh, hpFillMat });
    });

    // Mapped X-Rails: curved glowing cyan speed rails along exact [fromRad, toRad] arcs
    const railTubeMat = new THREE.MeshStandardMaterial({
      color: 0x06b6d4,
      emissive: 0x22d3ee,
      emissiveIntensity: 0.92,
      metalness: 0.35,
      roughness: 0.25,
    });
    animatedLeds.push(railTubeMat);
    const capStudGeo = new THREE.CylinderGeometry(0.11, 0.13, 0.10, 12);
    loadedMap.rails.forEach((rail) => {
      const span = Math.max(0.05, rail.toRad - rail.fromRad);
      const steps = Math.max(10, Math.round((span * 180) / (Math.PI * 5)));
      const pts: THREE.Vector3[] = [];
      for (let s = 0; s <= steps; s++) {
        const ang = rail.fromRad + (s / steps) * span;
        const rx = rail.radius * Math.cos(ang);
        const rz = -(rail.radius * Math.sin(ang));
        const ry = getDishHeight(rx, rz, stadium) + 0.042;
        pts.push(new THREE.Vector3(rx, ry, rz));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      const tubeGeo = new THREE.TubeGeometry(curve, steps, 0.068, 8, false);
      const railMesh = new THREE.Mesh(tubeGeo, railTubeMat);
      railMesh.receiveShadow = true;
      group.add(railMesh);

      for (const endPt of [pts[0], pts[pts.length - 1]]) {
        const stud = new THREE.Mesh(capStudGeo, railTubeMat);
        stud.position.set(endPt.x, endPt.y + 0.015, endPt.z);
        group.add(stud);
      }
    });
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

  // Extended Dark Matte Deck & Rim Shroud (low env reflection so tops stay brighter than arena)
  const shroudMat = new THREE.MeshStandardMaterial({
    color: 0x060a12,
    metalness: 0.35,
    roughness: 0.72,
    side: THREE.DoubleSide,
    envMapIntensity: 0.20,
  });
  const shroud = new THREE.Mesh(
    new THREE.CylinderGeometry(stadium.dishRadius + 0.65, stadium.dishRadius + 1.45, 1.35, 48, 1, true),
    shroudMat
  );
  shroud.position.y = wallBaseY - 0.55;
  group.add(shroud);

  const deckGeo = new THREE.RingGeometry(stadium.dishRadius + 1.1, stadium.dishRadius + 46, 72);
  deckGeo.rotateX(-Math.PI / 2);
  const deckMat = new THREE.MeshStandardMaterial({
    color: 0x050810,
    metalness: 0.25,
    roughness: 0.78,
    roughnessMap: hexRoughTex,
    envMapIntensity: 0.22,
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
  const spotHousingGroups: Array<{ group: THREE.Group; fallbackMeshes: THREE.Object3D[]; angle: number }> = [];
  for (let p = 0; p < 4; p++) {
    const a = (p / 4) * Math.PI * 2 + Math.PI / 4;
    const spotR = stadium.dishRadius * 0.54;
    const spotGroup = new THREE.Group();
    spotGroup.position.set(Math.cos(a) * spotR, archPeakY + 0.12, Math.sin(a) * spotR);

    const lampHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.28, 0.28, 12), wallTopCapMat);
    spotGroup.add(lampHousing);
    const floodFaceMat = new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      emissive: 0xf8fafc,
      emissiveIntensity: 1.35,
      roughness: 0.2,
    });
    const floodLens = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.23, 0.04, 12), floodFaceMat);
    floodLens.position.y = -0.15;
    spotGroup.add(floodLens);
    spotHousingGroups.push({ group: spotGroup, fallbackMeshes: [lampHousing, floodLens], angle: a });

    // Soft downward industrial spotlight shaft focusing overhead floodlights onto the tops
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      alphaMap: beamTex,
      transparent: true,
      opacity: 0.036,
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
    activeEnvBase = preset === "high" ? 0.38 : preset === "medium" ? 0.28 : 0.20;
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
      const restBase = idx === 0 ? 0.62 : idx < 3 ? 0.18 : 0.44;
      mat.emissiveIntensity =
        (isClashing ? restBase + clashPulse * 0.85 * blinkPhase : restBase) * dim;
    });

    dishMat.color.setHex(0xffffff).multiplyScalar(dim);
    dishMat.envMapIntensity = activeEnvBase * dim;
    gridBackdropMat.color.setHex(0xffffff).multiplyScalar(dim);
    wallMat.color.setHex(0x111827).multiplyScalar(dim);
    wallTopCapMat.color.setHex(0x263142).multiplyScalar(dim);
    hazardYellowMat.color.setHex(0x65a30d).multiplyScalar(dim);
    toothMat.emissiveIntensity = 0.68 * dim;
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

  let isDisposed = false;

  void loadStadiumAssetGlb("/assets/models/arena-clamp-pylon.glb").then((template) => {
    if (!template || isDisposed) return;
    clampGroups.forEach((cg) => {
      cg.children.forEach((ch) => {
        ch.visible = false;
      });
      const inst = template.clone(true);
      inst.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.userData.sharedAssetGeo = true;
          m.material = Array.isArray(m.material)
            ? m.material.map((mat) => mat.clone())
            : m.material.clone();
        }
      });
      inst.scale.setScalar(1.06);
      cg.add(inst);
    });
  });

  void loadStadiumAssetGlb("/assets/models/arena-floodlight-pod.glb").then((template) => {
    if (!template || isDisposed) return;
    spotHousingGroups.forEach(({ group: sg, fallbackMeshes, angle }) => {
      fallbackMeshes.forEach((fb) => {
        fb.visible = false;
      });
      const inst = template.clone(true);
      inst.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.userData.sharedAssetGeo = true;
          m.material = Array.isArray(m.material)
            ? m.material.map((mat) => mat.clone())
            : m.material.clone();
        }
      });
      inst.rotation.y = -angle;
      inst.scale.setScalar(1.12);
      sg.add(inst);
    });
  });

  const dispose = () => {
    isDisposed = true;
    reflector.dispose();
    group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        if (!m.userData.sharedAssetGeo) {
          m.geometry?.dispose();
        }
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
    mapBlocks,
    reflector,
    reflectorGlassMat,
    setLowQuality,
    setQualityPreset,
    updateVisuals,
    dispose,
  };
}
