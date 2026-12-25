import * as THREE from "three";

const envCache = new WeakMap<THREE.WebGLRenderer, THREE.Texture>();
let cachedBrushedBump: THREE.CanvasTexture | null = null;
let cachedRadialNormal: THREE.CanvasTexture | null = null;
let cachedCarbonRoughness: THREE.CanvasTexture | null = null;
let cachedVolumetricBeam: THREE.CanvasTexture | null = null;

export function getVolumetricBeamTexture(): THREE.CanvasTexture {
  if (cachedVolumetricBeam) return cachedVolumetricBeam;
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext("2d")!;
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0.0, "rgba(255,255,255,0.95)");
  g.addColorStop(0.35, "rgba(255,255,255,0.45)");
  g.addColorStop(0.75, "rgba(255,255,255,0.10)");
  g.addColorStop(1.0, "rgba(255,255,255,0.0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 256);
  cachedVolumetricBeam = new THREE.CanvasTexture(c);
  return cachedVolumetricBeam;
}

/**
 * Generates a high-contrast HDR cyber-arena IBL cubemap using PMREMGenerator
 * so metallic Beyblade edges and stadium rims catch crisp overhead lightbar reflections.
 */
export function getCyberEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const existing = envCache.get(renderer);
  if (existing) return existing;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x050914);

  // Overhead industrial softbox lightbars (crisp HDR specular ribbons for ray-traced reflection feel)
  const lightbarGeo = new THREE.PlaneGeometry(20, 2.2);
  const brightWhiteMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.9, 3.1, 3.6),
    side: THREE.DoubleSide,
  });
  for (let i = -1; i <= 1; i++) {
    const bar = new THREE.Mesh(lightbarGeo, brightWhiteMat);
    bar.position.set(i * 7.2, 11.5, 0);
    bar.rotation.x = Math.PI / 2;
    envScene.add(bar);
  }

  // Orthogonal cross-bars for 360-degree chrome & gold chamfer glints
  const crossGeo = new THREE.PlaneGeometry(2.0, 22);
  const warmBarMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.2, 1.9, 1.5),
    side: THREE.DoubleSide,
  });
  for (const xPos of [-9.5, 9.5]) {
    const bar = new THREE.Mesh(crossGeo, warmBarMat);
    bar.position.set(xPos, 9.8, 0);
    bar.rotation.x = Math.PI / 2;
    envScene.add(bar);
  }

  // Moody cyan & magenta horizon Lumen GI bounce strips
  const sideGeo = new THREE.PlaneGeometry(26, 3.6);
  const cyanStrip = new THREE.Mesh(
    sideGeo,
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 1.35, 1.9), side: THREE.DoubleSide })
  );
  cyanStrip.position.set(-14, 4.5, -4);
  cyanStrip.rotation.y = Math.PI / 2;
  envScene.add(cyanStrip);

  const amberStrip = new THREE.Mesh(
    sideGeo,
    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 0.55, 1.05), side: THREE.DoubleSide })
  );
  amberStrip.position.set(14, 4.5, 4);
  amberStrip.rotation.y = -Math.PI / 2;
  envScene.add(amberStrip);

  // Cool indigo GI floor bounce
  const floorBounce = new THREE.Mesh(
    new THREE.PlaneGeometry(34, 34),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.22, 0.30, 0.48), side: THREE.DoubleSide })
  );
  floorBounce.position.set(0, -6, 0);
  floorBounce.rotation.x = -Math.PI / 2;
  envScene.add(floorBounce);

  const renderTarget = pmrem.fromScene(envScene, 0.028);
  envCache.set(renderer, renderTarget.texture);

  // Dispose temporary env geometries/materials (texture lives in renderTarget)
  lightbarGeo.dispose();
  brightWhiteMat.dispose();
  crossGeo.dispose();
  warmBarMat.dispose();
  sideGeo.dispose();
  cyanStrip.material.dispose();
  amberStrip.material.dispose();
  floorBounce.geometry.dispose();
  floorBounce.material.dispose();
  pmrem.dispose();

  return renderTarget.texture;
}

/**
 * Procedural concentric brushed-metal texture used as bump/roughness map for CNC-machined discs.
 */
export function getBrushedMetalTexture(): THREE.CanvasTexture {
  if (cachedBrushedBump) return cachedBrushedBump;
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, 512, 512);

  for (let r = 12; r < 256; r += 2) {
    const shade = 105 + Math.floor(Math.sin(r * 0.47) * 32 + Math.random() * 28);
    ctx.strokeStyle = `rgb(${shade},${shade},${shade})`;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(256, 256, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  cachedBrushedBump = tex;
  return tex;
}

/**
 * Procedural radial micro-grain roughness map for clearcoated energy layers.
 */
export function getRadialRoughnessTexture(): THREE.CanvasTexture {
  if (cachedRadialNormal) return cachedRadialNormal;
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#404040";
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 180; i++) {
    const a = (i / 180) * Math.PI * 2;
    const v = 50 + Math.floor(Math.random() * 55);
    ctx.strokeStyle = `rgb(${v},${v},${v})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(256, 256);
    ctx.lineTo(256 + Math.cos(a) * 256, 256 + Math.sin(a) * 256);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  cachedRadialNormal = tex;
  return tex;
}

/**
 * Procedural carbon-hex surface roughness map for realistic stadium dish light response.
 */
export function getCarbonHexRoughnessTexture(): THREE.CanvasTexture {
  if (cachedCarbonRoughness) return cachedCarbonRoughness;
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#767676";
  ctx.fillRect(0, 0, 512, 512);

  // Crisp hex bevel depth seams + carbon weave stipple
  const size = 28;
  const h = Math.sqrt(3) * size;
  ctx.strokeStyle = "#262626";
  ctx.lineWidth = 3.5;

  for (let row = -1; row < 14; row++) {
    for (let col = -1; col < 14; col++) {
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

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 5);
  cachedCarbonRoughness = tex;
  return tex;
}
