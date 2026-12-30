import * as THREE from "three";

const envCache = new WeakMap<THREE.WebGLRenderer, THREE.Texture>();
let cachedBrushedBump: THREE.CanvasTexture | null = null;
let cachedRadialNormal: THREE.CanvasTexture | null = null;
let cachedCarbonRoughness: THREE.CanvasTexture | null = null;
let cachedVolumetricBeam: THREE.CanvasTexture | null = null;
let cachedKnurledBump: THREE.CanvasTexture | null = null;
let cachedWetFloorRoughness: THREE.CanvasTexture | null = null;
const runeTexCache = new Map<string, THREE.CanvasTexture>();
const crackTexCache = new Map<string, THREE.CanvasTexture>();

export function getGroundRuneTexture(accentCss = "#38bdf8"): THREE.CanvasTexture {
  const existing = runeTexCache.get(accentCss);
  if (existing) return existing;
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d")!;
  ctx.clearRect(0, 0, 512, 512);

  ctx.strokeStyle = accentCss;
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.arc(256, 256, 232, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(256, 256, 198, 0, Math.PI * 2);
  ctx.stroke();

  // Outer arcane rune notches
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(256 + Math.cos(a) * 204, 256 + Math.sin(a) * 204);
    ctx.lineTo(256 + Math.cos(a) * 228, 256 + Math.sin(a) * 228);
    ctx.stroke();
  }

  // Geometric twin-triangle star seal
  ctx.strokeStyle = "#ffffff";
  ctx.globalAlpha = 0.72;
  ctx.lineWidth = 3;
  for (let pass = 0; pass < 2; pass++) {
    const off = pass * (Math.PI / 3);
    ctx.beginPath();
    for (let i = 0; i <= 3; i++) {
      const a = off + (i / 3) * Math.PI * 2;
      const px = 256 + Math.cos(a) * 185;
      const py = 256 + Math.sin(a) * 185;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1.0;

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  runeTexCache.set(accentCss, tex);
  return tex;
}

export function getGroundCrackTexture(
  primaryCss = "#fb923c",
  secondaryCss = "#38bdf8"
): THREE.CanvasTexture {
  const key = `${primaryCss}_${secondaryCss}`;
  const existing = crackTexCache.get(key);
  if (existing) return existing;
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d")!;
  ctx.clearRect(0, 0, 512, 512);

  // Soft charred scorch core colored to match the blade's nature
  const grad = ctx.createRadialGradient(256, 256, 6, 256, 256, 230);
  grad.addColorStop(0, primaryCss);
  grad.addColorStop(0.32, secondaryCss);
  grad.addColorStop(0.68, "rgba(15, 23, 42, 0.45)");
  grad.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Jagged glowing impact fractures radiating outward
  ctx.strokeStyle = secondaryCss;
  ctx.lineWidth = 3.5;
  for (let r = 0; r < 10; r++) {
    let a = (r / 10) * Math.PI * 2 + 0.2;
    let px = 256;
    let py = 256;
    ctx.beginPath();
    ctx.moveTo(px, py);
    for (let seg = 1; seg <= 4; seg++) {
      a += (seg % 2 === 0 ? 1 : -1) * 0.24;
      const len = seg * 46;
      px = 256 + Math.cos(a) * len;
      py = 256 + Math.sin(a) * len;
      ctx.lineTo(px, py);
    }
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  crackTexCache.set(key, tex);
  return tex;
}

export function getKnurledSteelTexture(): THREE.CanvasTexture {
  if (cachedKnurledBump) return cachedKnurledBump;
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#3f3f46";
  ctx.fillRect(0, 0, 256, 256);

  // Fine diamond cross-hatch machining knurl for steel tips & driver collars
  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 1.8;
  const step = 12;
  for (let i = -256; i < 512; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 256, 256);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(i, 256);
    ctx.lineTo(i + 256, 0);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 2);
  cachedKnurledBump = tex;
  return tex;
}

export function getWetFloorRoughnessTexture(): THREE.CanvasTexture {
  if (cachedWetFloorRoughness) return cachedWetFloorRoughness;
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#4a4a4a";
  ctx.fillRect(0, 0, 512, 512);

  // Smooth damp puddle streaks mixed with micro-textured stadium grit
  for (let i = 0; i < 38; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const r = 36 + Math.random() * 95;
    const g = ctx.createRadialGradient(x, y, 4, x, y, r);
    const v = i % 2 === 0 ? 18 : 110;
    g.addColorStop(0, `rgba(${v},${v},${v},0.65)`);
    g.addColorStop(1, `rgba(${v},${v},${v},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 512);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  cachedWetFloorRoughness = tex;
  return tex;
}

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

  // High-contrast Unreal Lumen-style HDRI light dome
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x040812);

  // Overhead warm-white main softbox banks (calibrated satin sheen without white glare blowout)
  const lightbarGeo = new THREE.PlaneGeometry(22, 2.6);
  const warmKeyMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.05, 1.92, 1.76),
    side: THREE.DoubleSide,
  });
  for (let i = -1; i <= 1; i++) {
    const bar = new THREE.Mesh(lightbarGeo, warmKeyMat);
    bar.position.set(i * 7.4, 12.0, 0);
    bar.rotation.x = Math.PI / 2;
    envScene.add(bar);
  }

  // Orthogonal cool-sky skylight strips for crisp metallic bevel definition
  const crossGeo = new THREE.PlaneGeometry(2.4, 24);
  const coolSkyMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0.92, 1.32, 1.95),
    side: THREE.DoubleSide,
  });
  for (const xPos of [-9.8, 9.8]) {
    const bar = new THREE.Mesh(crossGeo, coolSkyMat);
    bar.position.set(xPos, 10.2, 0);
    bar.rotation.x = Math.PI / 2;
    envScene.add(bar);
  }

  // Horizon dual-temperature Lumen GI bounce strips (muted electric cyan + warm forge copper)
  const sideGeo = new THREE.PlaneGeometry(28, 4.2);
  const cyanStrip = new THREE.Mesh(
    sideGeo,
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.20, 1.02, 1.48), side: THREE.DoubleSide })
  );
  cyanStrip.position.set(-14.5, 4.6, -4);
  cyanStrip.rotation.y = Math.PI / 2;
  envScene.add(cyanStrip);

  const amberStrip = new THREE.Mesh(
    sideGeo,
    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.42, 0.68, 0.25), side: THREE.DoubleSide })
  );
  amberStrip.position.set(14.5, 4.6, 4);
  amberStrip.rotation.y = -Math.PI / 2;
  envScene.add(amberStrip);

  // Subtle floor bounce irradiance
  const floorBounce = new THREE.Mesh(
    new THREE.PlaneGeometry(36, 36),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.16, 0.24, 0.38), side: THREE.DoubleSide })
  );
  floorBounce.position.set(0, -6, 0);
  floorBounce.rotation.x = -Math.PI / 2;
  envScene.add(floorBounce);

  const renderTarget = pmrem.fromScene(envScene, 0.025);
  envCache.set(renderer, renderTarget.texture);

  // Dispose temporary env geometries/materials (texture lives in renderTarget)
  lightbarGeo.dispose();
  warmKeyMat.dispose();
  crossGeo.dispose();
  coolSkyMat.dispose();
  sideGeo.dispose();
  cyanStrip.material.dispose();
  amberStrip.material.dispose();
  floorBounce.geometry.dispose();
  floorBounce.material.dispose();
  pmrem.dispose();

  return renderTarget.texture;
}

/**
 * Calibrated spherical-harmonic LightProbe providing soft Lumen-style sky/bounce GI
 * without screen-space raymarch frame drops.
 */
export function createArenaLightProbe(): THREE.LightProbe {
  const probe = new THREE.LightProbe();
  const sh = probe.sh;
  // L00 base ambient irradiance + L1 vertical/horizontal warm-cool gradient
  sh.coefficients[0].set(0.32, 0.38, 0.48); // Overall sky+floor bounce
  sh.coefficients[1].set(0.18, 0.20, 0.24); // Top overhead key bias (+Y)
  sh.coefficients[2].set(-0.08, 0.06, 0.14); // +Z cool horizon
  sh.coefficients[3].set(0.10, -0.02, -0.08); // +X warm forge vs -X cool cyan
  probe.intensity = 0.85;
  return probe;
}

let cachedWallAoTexture: THREE.CanvasTexture | null = null;
export function getPerimeterAoTexture(): THREE.CanvasTexture {
  if (cachedWallAoTexture) return cachedWallAoTexture;
  const size = 512;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d")!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.32, size / 2, size / 2, size * 0.50);
  grad.addColorStop(0.0, "rgba(0,0,0,0.0)");
  grad.addColorStop(0.75, "rgba(2,4,10,0.22)");
  grad.addColorStop(0.95, "rgba(2,4,10,0.72)");
  grad.addColorStop(1.0, "rgba(2,4,10,0.92)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  cachedWallAoTexture = new THREE.CanvasTexture(c);
  return cachedWallAoTexture;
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

let cachedSteelNormal: THREE.DataTexture | null = null;
/**
 * Procedural tangent-space normal map combining concentric CNC lathe grooves
 * with random battle micro-scratches for Unreal-style metallic anisotropic highlights.
 */
export function getSteelNormalMap(): THREE.DataTexture {
  if (cachedSteelNormal) return cachedSteelNormal;
  const size = 256;
  const height = new Float32Array(size * size);
  const cx = size * 0.5;
  const cy = size * 0.5;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const r = Math.hypot(dx, dy);
      const lathe = Math.sin(r * 1.45) * 0.35 + Math.sin(r * 3.1) * 0.16;
      const micro = (Math.sin(x * 0.65 + y * 0.37) + Math.cos(x * 0.29 - y * 0.71)) * 0.14;
      height[y * size + x] = lathe + micro;
    }
  }

  // Add subtle cross-diagonal battle scratch seams
  for (let s = 0; s < 22; s++) {
    let sx = Math.floor(((s * 73) % 256));
    let sy = Math.floor(((s * 137) % 256));
    const ang = ((s * 53) % 314) / 100;
    const vx = Math.cos(ang);
    const vy = Math.sin(ang);
    for (let step = 0; step < 36; step++) {
      const px = (Math.floor(sx + vx * step) + size) % size;
      const py = (Math.floor(sy + vy * step) + size) % size;
      height[py * size + px] -= 0.42;
    }
  }

  const data = new Uint8Array(size * size * 4);
  const strength = 1.65;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const xL = height[y * size + ((x - 1 + size) % size)];
      const xR = height[y * size + ((x + 1) % size)];
      const yU = height[((y - 1 + size) % size) * size + x];
      const yD = height[((y + 1) % size) * size + x];

      const nx = (xL - xR) * strength;
      const ny = (yU - yD) * strength;
      const nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);

      const idx = (y * size + x) * 4;
      data[idx] = Math.round((nx * invLen * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((ny * invLen * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.needsUpdate = true;
  cachedSteelNormal = tex;
  return tex;
}

let cachedLayerGrain: THREE.CanvasTexture | null = null;
/**
 * Satin brushed-titanium micro-grain roughness map for Energy Layer armor rings.
 */
export function getEnergyLayerGrainTexture(): THREE.CanvasTexture {
  if (cachedLayerGrain) return cachedLayerGrain;
  const size = 512;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#52525b";
  ctx.fillRect(0, 0, size, size);

  // Fine horizontal satin hairline brushing + subtle forged alloy grain
  for (let y = 0; y < size; y += 2) {
    const shade = 70 + Math.floor(Math.sin(y * 0.63) * 18 + ((y * 37) % 24));
    ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
    ctx.fillRect(0, y, size, 1);
  }
  ctx.strokeStyle = "rgba(215, 224, 236, 0.22)";
  ctx.lineWidth = 1;
  for (let i = 0; i < 42; i++) {
    const y = (i * 59) % size;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, (y + 18) % size);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  cachedLayerGrain = tex;
  return tex;
}

const attackDiscTexCache = new Map<string, THREE.CanvasTexture>();
/**
 * High-detail CNC-machined Forge / Attack Disc surface texture:
 * concentric lathe grooves, engraved weight notches, vent slots & anodized channel.
 */
export function getAttackDiscTexture(baseCss: string, accentCss: string): THREE.CanvasTexture {
  const key = `${baseCss}_${accentCss}`;
  const existing = attackDiscTexCache.get(key);
  if (existing) return existing;

  const size = 512;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d")!;
  const cx = size / 2;
  const cy = size / 2;

  const baseGrad = ctx.createRadialGradient(cx, cy, 32, cx, cy, size * 0.5);
  baseGrad.addColorStop(0.0, "#1e293b");
  baseGrad.addColorStop(0.32, baseCss);
  baseGrad.addColorStop(0.74, baseCss);
  baseGrad.addColorStop(1.0, "#334155");
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, size, size);

  // Concentric CNC lathe turning grooves
  for (let r = 68; r < 248; r += 4) {
    const alpha = r % 16 === 0 ? 0.34 : 0.14;
    ctx.strokeStyle = r % 8 === 0 ? `rgba(255,255,255,${alpha})` : `rgba(8,12,24,${alpha + 0.1})`;
    ctx.lineWidth = r % 16 === 0 ? 1.8 : 1.0;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Anodized inner power ring & perimeter calibration notches
  ctx.strokeStyle = accentCss;
  ctx.lineWidth = 5;
  ctx.globalAlpha = 0.72;
  ctx.beginPath();
  ctx.arc(cx, cy, 134, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 1.0;

  // Radial structural spokes, recessed vent pockets, and engraved ticks
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(a);

    // Weight-pocket recess
    ctx.fillStyle = "rgba(7, 11, 20, 0.56)";
    ctx.fillRect(156, -12, 46, 24);
    ctx.strokeStyle = "rgba(226, 232, 240, 0.35)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(156, -12, 46, 24);

    // Outer calibration tick & bolt head
    ctx.fillStyle = i % 3 === 0 ? accentCss : "#cbd5e1";
    ctx.beginPath();
    ctx.arc(218, 0, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  attackDiscTexCache.set(key, tex);
  return tex;
}

const rubberGripTexCache = new Map<string, THREE.CanvasTexture>();
/**
 * Micro-siped high-friction rubber & machined polymer driver grip texture.
 */
export function getRubberGripTexture(colorCss: string): THREE.CanvasTexture {
  const existing = rubberGripTexCache.get(colorCss);
  if (existing) return existing;

  const size = 256;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = colorCss;
  ctx.fillRect(0, 0, size, size);

  // Fine horizontal & diagonal micro-sipes for tactile elastomer grip
  ctx.fillStyle = "rgba(5, 8, 16, 0.34)";
  for (let y = 4; y < size; y += 10) {
    ctx.fillRect(0, y, size, 3);
  }
  ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
  ctx.lineWidth = 1.4;
  for (let x = -size; x < size * 2; x += 18) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 48, size);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  rubberGripTexCache.set(colorCss, tex);
  return tex;
}

let cachedWireCubeTex: THREE.CanvasTexture | null = null;
/**
 * Translucent glowing cyan/blue wireframe lattice texture for destructible Energy Cube blocks.
 */
export function getWireCubeTexture(): THREE.CanvasTexture {
  if (cachedWireCubeTex) return cachedWireCubeTex;

  const size = 256;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d")!;

  ctx.fillStyle = "rgba(12, 30, 58, 0.36)";
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = "rgba(56, 189, 248, 0.44)";
  ctx.lineWidth = 2;
  const step = 32;
  for (let i = 0; i <= size; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }

  ctx.strokeStyle = "#7dd3fc";
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, size - 10, size - 10);

  ctx.fillStyle = "rgba(125, 211, 252, 0.65)";
  const corners = [12, size - 12];
  for (const cx of corners) {
    for (const cy of corners) {
      ctx.beginPath();
      ctx.arc(cx, cy, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  cachedWireCubeTex = tex;
  return tex;
}

let cachedEnergyCrackTex: THREE.CanvasTexture | null = null;
/**
 * Branching fractal energy crack scar texture for heavy clash, ULT, and Burst impacts.
 */
export function getEnergyCrackTexture(): THREE.CanvasTexture {
  if (cachedEnergyCrackTex) return cachedEnergyCrackTex;

  const size = 512;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d")!;
  ctx.clearRect(0, 0, size, size);

  const cx = size / 2;
  const cy = size / 2;

  const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, 110);
  core.addColorStop(0, "rgba(255, 255, 255, 0.96)");
  core.addColorStop(0.28, "rgba(255, 255, 255, 0.55)");
  core.addColorStop(0.7, "rgba(255, 255, 255, 0.14)");
  core.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = core;
  ctx.fillRect(0, 0, size, size);

  // Deterministic pseudo-random branching cracks so scars look crisp every session
  let seed = 4219;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  ctx.lineCap = "round";
  const branches = 9;
  for (let b = 0; b < branches; b++) {
    let ang = (b / branches) * Math.PI * 2 + nextRand() * 0.45;
    let x = cx;
    let y = cy;
    ctx.beginPath();
    ctx.moveTo(x, y);
    const segs = 7;
    for (let s = 0; s < segs; s++) {
      const len = 26 + nextRand() * 24;
      ang += (nextRand() - 0.5) * 0.72;
      x += Math.cos(ang) * len;
      y += Math.sin(ang) * len;
      ctx.lineTo(x, y);
      if (s === 2 || s === 4) {
        const bAng = ang + (nextRand() > 0.5 ? 0.68 : -0.68);
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + Math.cos(bAng) * 44, y + Math.sin(bAng) * 44);
        ctx.strokeStyle = "rgba(255,255,255,0.62)";
        ctx.lineWidth = 2.6;
        ctx.stroke();
        ctx.restore();
      }
    }
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 5;
    ctx.shadowBlur = 12;
    ctx.shadowColor = "#ffffff";
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  cachedEnergyCrackTex = tex;
  return tex;
}

let cachedEnergyRibbonTex: THREE.CanvasTexture | null = null;
/**
 * Smooth white-core tapered filament ribbon texture for blade trails & rail grinds.
 */
export function getEnergyRibbonTexture(): THREE.CanvasTexture {
  if (cachedEnergyRibbonTex) return cachedEnergyRibbonTex;

  const w = 128;
  const h = 256;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;

  const grad = ctx.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0.0, "rgba(255,255,255,0.0)");
  grad.addColorStop(0.18, "rgba(255,255,255,0.42)");
  grad.addColorStop(0.45, "rgba(255,255,255,0.96)");
  grad.addColorStop(0.55, "rgba(255,255,255,0.96)");
  grad.addColorStop(0.82, "rgba(255,255,255,0.42)");
  grad.addColorStop(1.0, "rgba(255,255,255,0.0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  ctx.globalCompositeOperation = "destination-in";
  const fadeY = ctx.createLinearGradient(0, 0, 0, h);
  fadeY.addColorStop(0.0, "rgba(255,255,255,0)");
  fadeY.addColorStop(0.15, "rgba(255,255,255,1)");
  fadeY.addColorStop(0.82, "rgba(255,255,255,0.72)");
  fadeY.addColorStop(1.0, "rgba(255,255,255,0)");
  ctx.fillStyle = fadeY;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  cachedEnergyRibbonTex = tex;
  return tex;
}

let cachedXrayReticleTex: THREE.CanvasTexture | null = null;
/**
 * 36-tick calibrated holographic tactical reticle ring for spinning top ground telemetry.
 */
export function getXrayReticleTexture(): THREE.CanvasTexture {
  if (cachedXrayReticleTex) return cachedXrayReticleTex;

  const size = 512;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d")!;
  const cx = size / 2;
  const cy = size / 2;

  ctx.strokeStyle = "rgba(255, 255, 255, 0.92)";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, 224, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 2;
  for (let i = 0; i < 36; i++) {
    const ang = (i / 36) * Math.PI * 2;
    const inner = i % 3 === 0 ? 196 : 208;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * inner, cy + Math.sin(ang) * inner);
    ctx.lineTo(cx + Math.cos(ang) * 222, cy + Math.sin(ang) * 222);
    ctx.stroke();
  }

  ctx.strokeStyle = "rgba(255, 255, 255, 0.50)";
  ctx.lineWidth = 6;
  ctx.setLineDash([42, 24]);
  ctx.beginPath();
  ctx.arc(cx, cy, 174, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  cachedXrayReticleTex = tex;
  return tex;
}

let cachedKnurlBumpTex: THREE.CanvasTexture | null = null;
/**
 * Micro-diamond cross-hatch bump map for forged weight disc rims and chassis grips.
 */
export function getKnurlBumpTexture(): THREE.CanvasTexture {
  if (cachedKnurlBumpTex) return cachedKnurlBumpTex;

  const size = 256;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#808080";
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = "#cccccc";
  ctx.lineWidth = 2;
  const step = 16;
  for (let x = -size; x < size * 2; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + size, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x, size);
    ctx.lineTo(x + size, 0);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 2);
  cachedKnurlBumpTex = tex;
  return tex;
}
