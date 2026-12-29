import * as THREE from "three";
import { ComboMoveKind, StadiumConfig } from "@/types/game";
import { getDishHeight } from "@/engine/BattlePhysics";

export type ParticleMode = 0 | 1 | 2 | 3; // 0=SPARK, 1=FIRE, 2=SMOKE, 3=LIGHTNING

interface GpuParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  baseSize: number;
  growRate: number;
  baseAlpha: number;
  r: number;
  g: number;
  b: number;
  mode: ParticleMode;
}

interface ShockwaveSlot {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  active: boolean;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  riseSpeed: number;
}

export interface SharedVfxSystem {
  group: THREE.Group;
  emitParticle: (opts: {
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    life: number;
    size: number;
    grow?: number;
    alpha?: number;
    colorHex: number;
    mode: ParticleMode;
  }) => void;
  emitShockwave: (
    x: number,
    y: number,
    z: number,
    colorHex: number,
    maxScale: number,
    durationSec: number,
    riseSpeed?: number
  ) => void;
  emitCollision: (
    x: number,
    y: number,
    z: number,
    force: number,
    colorHex: number,
    isDashClash: boolean,
    isBurst: boolean,
    dirX?: number,
    dirZ?: number
  ) => void;
  emitDash: (x: number, y: number, z: number, dirX: number, dirZ: number, colorHex: number) => void;
  emitSpecialMove: (x: number, y: number, z: number, kind: ComboMoveKind, colorHex: number) => void;
  emitMeteorImpact: (x: number, y: number, z: number, colorHex: number) => void;
  emitAwakeningStage: (
    stage: "charge" | "roar" | "aftermath",
    x: number,
    y: number,
    z: number,
    colorHex: number,
    accentHex: number,
    progress?: number
  ) => void;
  update: (dt: number, stadium: StadiumConfig) => void;
  reset: () => void;
  dispose: () => void;
}

const MAX_GPU_PARTICLES = 560;
const MAX_SHOCKWAVES = 12;

function createShockwaveMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uProgress: { value: 0 },
      uColor: { value: new THREE.Color(0x38bdf8) },
      uHeatColor: { value: new THREE.Color(0xffffff) },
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
      uniform float uProgress;
      uniform vec3 uColor;
      uniform vec3 uHeatColor;
      varying vec2 vUv;

      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float dist = length(p);
        if (dist > 1.0) discard;

        // Thin crisp anime shock crest (strict additive cap so center never washes white)
        float ringCrest = smoothstep(0.68, 0.85, dist) * (1.0 - smoothstep(0.87, 1.0, dist));
        float crispEcho = smoothstep(0.46, 0.52, dist) * (1.0 - smoothstep(0.53, 0.58, dist));
        float shimmer = 0.84 + 0.16 * sin(atan(p.y, p.x) * 16.0 + uProgress * 22.0);

        vec3 col = mix(uColor, uHeatColor, clamp(ringCrest * 0.28, 0.0, 0.35)) * shimmer;
        float fade = (1.0 - uProgress) * (1.0 - uProgress * 0.35);
        float alpha = (ringCrest * 0.65 + crispEcho * 0.35) * fade;
        gl_FragColor = vec4(col * 0.92, clamp(alpha, 0.0, 0.48));
      }
    `,
  });
}

export function createSharedVfxSystem(): SharedVfxSystem {
  const group = new THREE.Group();
  const tmpColor = new THREE.Color();

  // === 1. UNIFIED GPU PARTICLE BUFFER (Sparks, Fire, Smoke, Lightning in 1 GPU Draw Call) ===
  const positions = new Float32Array(MAX_GPU_PARTICLES * 3);
  const colors = new Float32Array(MAX_GPU_PARTICLES * 3);
  const sizes = new Float32Array(MAX_GPU_PARTICLES);
  const alphas = new Float32Array(MAX_GPU_PARTICLES);
  const modes = new Float32Array(MAX_GPU_PARTICLES);

  const slots: GpuParticleSlot[] = Array.from({ length: MAX_GPU_PARTICLES }, () => ({
    active: false,
    x: 0,
    y: -50,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    life: 0,
    maxLife: 0.5,
    baseSize: 1,
    growRate: 0,
    baseAlpha: 1,
    r: 1,
    g: 1,
    b: 1,
    mode: 0,
  }));

  const pGeo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  const colAttr = new THREE.BufferAttribute(colors, 3);
  const sizeAttr = new THREE.BufferAttribute(sizes, 1);
  const alphaAttr = new THREE.BufferAttribute(alphas, 1);
  const modeAttr = new THREE.BufferAttribute(modes, 1);

  pGeo.setAttribute("position", posAttr);
  pGeo.setAttribute("aColor", colAttr);
  pGeo.setAttribute("aSize", sizeAttr);
  pGeo.setAttribute("aAlpha", alphaAttr);
  pGeo.setAttribute("aMode", modeAttr);

  const pMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute vec3 aColor;
      attribute float aSize;
      attribute float aAlpha;
      attribute float aMode;
      varying vec3 vColor;
      varying float vAlpha;
      varying float vMode;
      void main() {
        vColor = aColor;
        vAlpha = aAlpha;
        vMode = aMode;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = clamp(aSize * (165.0 / max(1.0, -mvPos.z)), 2.0, 16.0);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      varying float vAlpha;
      varying float vMode;
      void main() {
        if (vAlpha <= 0.005) discard;
        vec2 uv = gl_PointCoord * 2.0 - 1.0;
        float d = length(uv);
        if (d > 1.0) discard;

        float mask = 1.0;
        vec3 col = vColor;
        if (vMode < 0.5) {
          float core = exp(-d * d * 8.5);
          float crossFlare = exp(-min(abs(uv.x), abs(uv.y)) * 9.0) * (1.0 - d);
          mask = core + crossFlare * 0.42;
          col = mix(vColor, vec3(1.0), core * 0.35);
        } else if (vMode < 1.5) {
          mask = pow(1.0 - d, 1.9);
          col = mix(vColor, vec3(1.0, 0.88, 0.62), mask * 0.28);
        } else if (vMode < 2.5) {
          mask = smoothstep(1.0, 0.15, d) * 0.26;
          col = vColor * 0.55;
        } else {
          float arcRing = smoothstep(0.65, 0.32, abs(d - 0.32));
          float core = exp(-d * d * 6.0);
          mask = max(core, arcRing * 0.65);
          col = mix(vColor, vec3(0.85, 0.94, 1.0), core * 0.42);
        }
        gl_FragColor = vec4(col, clamp(mask * vAlpha * 0.68, 0.0, 0.65));
      }
    `,
  });

  const points = new THREE.Points(pGeo, pMat);
  points.frustumCulled = false;
  group.add(points);

  // === 1B. VELOCITY-STREAKED TAPERED DIAMOND SPARK NEEDLES (1 Instanced Draw Call) ===
  const MAX_STREAKS = 88;
  const streakSlots = Array.from({ length: MAX_STREAKS }, () => ({
    active: false,
    x: 0, y: -50, z: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.3, len: 0.4, baseHex: 0xffffff,
  }));
  const streakGeo = new THREE.ConeGeometry(0.022, 1.0, 4);
  streakGeo.rotateX(Math.PI / 2);
  const streakMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.94,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const streakMesh = new THREE.InstancedMesh(streakGeo, streakMat, MAX_STREAKS);
  streakMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  streakMesh.frustumCulled = false;
  const streakDummy = new THREE.Object3D();
  const streakLook = new THREE.Vector3();
  const streakCol = new THREE.Color();
  for (let i = 0; i < MAX_STREAKS; i++) {
    streakDummy.position.set(0, -50, 0);
    streakDummy.scale.setScalar(0.001);
    streakDummy.updateMatrix();
    streakMesh.setMatrixAt(i, streakDummy.matrix);
    streakMesh.setColorAt(i, streakCol.setHex(0xffffff));
  }
  group.add(streakMesh);
  let nextStreakIdx = 0;
  const emitStreak = (x: number, y: number, z: number, vx: number, vy: number, vz: number, hex: number, life = 0.28, len = 0.55) => {
    const idx = nextStreakIdx;
    nextStreakIdx = (nextStreakIdx + 1) % MAX_STREAKS;
    const st = streakSlots[idx];
    st.active = true;
    st.x = x; st.y = y; st.z = z;
    st.vx = vx; st.vy = vy; st.vz = vz;
    st.life = 0; st.maxLife = life; st.len = len;
    st.baseHex = hex;
    streakMesh.setColorAt(idx, streakCol.setHex(0xffffff).lerp(tmpColor.setHex(hex), 0.35));
    if (streakMesh.instanceColor) streakMesh.instanceColor.needsUpdate = true;
  };

  // === 1C. CRISP ANIME 4-POINT CROSS-STAR CLASH FLASH ===
  const MAX_FLARES = 6;
  const flareGeo = new THREE.PlaneGeometry(1.0, 1.0);
  const flareSlots = Array.from({ length: MAX_FLARES }, () => {
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uProgress: { value: 0 },
        uColor: { value: new THREE.Color(0x38bdf8) },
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
        uniform float uProgress;
        uniform vec3 uColor;
        varying vec2 vUv;
        void main() {
          vec2 p = vUv * 2.0 - 1.0;
          float d = length(p);
          if (d > 1.0) discard;
          float horiz = exp(-abs(p.y) * 14.0) * smoothstep(1.0, 0.0, abs(p.x));
          float vert = exp(-abs(p.x) * 14.0) * smoothstep(1.0, 0.0, abs(p.y));
          float core = exp(-d * d * 12.0);
          float alpha = (max(horiz, vert) * 0.65 + core * 0.55) * (1.0 - uProgress);
          vec3 col = mix(uColor, vec3(1.0), core * 0.55);
          gl_FragColor = vec4(col, clamp(alpha * 0.62, 0.0, 0.62));
        }
      `,
    });
    const mesh = new THREE.Mesh(flareGeo, mat);
    mesh.visible = false;
    mesh.rotation.x = -Math.PI / 4;
    group.add(mesh);
    return { mesh, mat, active: false, life: 0, maxLife: 0.15, maxScale: 1.85 };
  });
  let nextFlareIdx = 0;
  const emitClashFlare = (x: number, y: number, z: number, colorHex: number, maxScale: number, flareAngle = 0) => {
    const fl = flareSlots[nextFlareIdx];
    nextFlareIdx = (nextFlareIdx + 1) % MAX_FLARES;
    fl.active = true;
    fl.life = 0;
    fl.maxLife = 0.15;
    fl.maxScale = Math.min(2.2, maxScale);
    fl.mat.uniforms["uProgress"].value = 0;
    fl.mat.uniforms["uColor"].value.setHex(colorHex);
    fl.mesh.position.set(x, y, z);
    fl.mesh.rotation.z = flareAngle + (Math.random() - 0.5) * 0.25;
    fl.mesh.scale.setScalar(0.32);
    fl.mesh.visible = true;
  };

  let nextParticleIdx = 0;

  const emitParticle: SharedVfxSystem["emitParticle"] = ({
    x,
    y,
    z,
    vx,
    vy,
    vz,
    life,
    size,
    grow = 0,
    alpha = 0.95,
    colorHex,
    mode,
  }) => {
    const idx = nextParticleIdx;
    nextParticleIdx = (nextParticleIdx + 1) % MAX_GPU_PARTICLES;
    const s = slots[idx];
    tmpColor.setHex(colorHex);
    s.active = true;
    s.x = x;
    s.y = y;
    s.z = z;
    s.vx = vx;
    s.vy = vy;
    s.vz = vz;
    s.life = 0;
    s.maxLife = life;
    s.baseSize = size;
    s.growRate = grow;
    s.baseAlpha = alpha;
    s.r = tmpColor.r;
    s.g = tmpColor.g;
    s.b = tmpColor.b;
    s.mode = mode;
  };

  // === 2. SHADER SHOCKWAVES & HEAT DISTORTION RINGS ===
  const waveGeo = new THREE.PlaneGeometry(1.0, 1.0);
  waveGeo.rotateX(-Math.PI / 2);
  const waves: ShockwaveSlot[] = Array.from({ length: MAX_SHOCKWAVES }, () => {
    const mat = createShockwaveMaterial();
    const mesh = new THREE.Mesh(waveGeo, mat);
    mesh.visible = false;
    group.add(mesh);
    return {
      mesh,
      mat,
      active: false,
      life: 0,
      maxLife: 0.4,
      startScale: 1,
      endScale: 6,
      riseSpeed: 0,
    };
  });
  let nextWaveIdx = 0;

  const emitShockwave: SharedVfxSystem["emitShockwave"] = (
    x,
    y,
    z,
    colorHex,
    maxScale,
    durationSec,
    riseSpeed = 0
  ) => {
    const slot = waves[nextWaveIdx];
    nextWaveIdx = (nextWaveIdx + 1) % MAX_SHOCKWAVES;
    slot.active = true;
    slot.life = 0;
    slot.maxLife = durationSec;
    slot.startScale = 0.85;
    slot.endScale = maxScale;
    slot.riseSpeed = riseSpeed;
    slot.mat.uniforms["uColor"].value.setHex(colorHex);
    slot.mat.uniforms["uProgress"].value = 0;
    slot.mesh.position.set(x, y, z);
    slot.mesh.scale.setScalar(slot.startScale);
    slot.mesh.visible = true;
  };

  const emitCollision: SharedVfxSystem["emitCollision"] = (
    x,
    y,
    z,
    force,
    colorHex,
    isDashClash,
    isBurst,
    dirX = 1,
    dirZ = 0
  ) => {
    const baseAngle = Math.atan2(dirZ, dirX);
    emitShockwave(
      x,
      y + 0.08,
      z,
      isBurst ? 0xfacc15 : colorHex,
      isBurst ? 5.6 : 3.4,
      isBurst ? 0.38 : 0.22
    );
    emitClashFlare(
      x,
      y + 0.22,
      z,
      isBurst ? 0xfacc15 : isDashClash ? 0x38bdf8 : colorHex,
      isBurst ? 2.15 : isDashClash ? 1.85 : 1.45,
      baseAngle
    );

    const sparkCount = isBurst ? 12 : Math.min(10, Math.round(5 + force * 4));
    const streakCount = isBurst ? 10 : isDashClash ? 7 : Math.min(6, Math.round(3 + force * 3));
    for (let k = 0; k < streakCount; k++) {
      const forwardJet = k % 4 !== 3;
      const a = (forwardJet ? baseAngle : baseAngle + Math.PI) + (Math.random() - 0.5) * 0.72;
      const spd = (isBurst ? 14 : isDashClash ? 12 : 9.5) * (0.68 + Math.random() * 0.56);
      emitStreak(
        x + Math.cos(a) * 0.16, y + 0.14, z + Math.sin(a) * 0.16,
        Math.cos(a) * spd, 2.0 + Math.random() * 4.4, Math.sin(a) * spd,
        k % 2 === 0 ? colorHex : 0xfacc15,
        isBurst ? 0.32 : 0.22,
        isBurst ? 0.56 : 0.42
      );
    }
    for (let i = 0; i < sparkCount; i++) {
      const forwardJet = i % 4 !== 3;
      const a = (forwardJet ? baseAngle : baseAngle + Math.PI) + (Math.random() - 0.5) * 0.78;
      const spd = (isBurst ? 11.5 : 8.2) * (0.6 + Math.random() * 0.65);
      emitParticle({
        x: x + Math.cos(a) * 0.22,
        y: y + 0.12,
        z: z + Math.sin(a) * 0.22,
        vx: Math.cos(a) * spd,
        vy: 2.4 + Math.random() * 4.2,
        vz: Math.sin(a) * spd,
        life: isBurst ? 0.44 : 0.26,
        size: isBurst ? 1.0 : 0.76,
        alpha: 0.72,
        colorHex: i % 2 === 0 ? colorHex : 0xf97316,
        mode: 0,
      });
    }
  };

  const emitDash: SharedVfxSystem["emitDash"] = (x, y, z, dirX, dirZ, colorHex) => {
    for (let i = 0; i < 6; i++) {
      const spread = (Math.random() - 0.5) * 1.8;
      emitParticle({
        x: x - dirX * 0.35 + spread * 0.15,
        y: y + 0.1,
        z: z - dirZ * 0.35 + spread * 0.15,
        vx: -dirX * (4 + Math.random() * 4) + spread,
        vy: 1.2 + Math.random() * 2.2,
        vz: -dirZ * (4 + Math.random() * 4) + spread,
        life: 0.28,
        size: 1.15,
        colorHex: i % 2 === 0 ? colorHex : 0xffffff,
        mode: i % 3 === 0 ? 3 : 0,
      });
    }
  };

  const emitSpecialMove: SharedVfxSystem["emitSpecialMove"] = (x, y, z, kind, colorHex) => {
    const isAerialLock =
      kind === "aerial_intercept" ||
      kind === "target_lock_finisher" ||
      kind === "counter_lock_intercept";
    const ringRadius = kind === "target_lock_finisher" ? 9.4 : isAerialLock ? 8.4 : kind === "meteor_strike" ? 7.2 : 5.4;
    emitShockwave(x, y + 0.14, z, colorHex, ringRadius, 0.42, isAerialLock ? 0.9 : 0.6);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      emitParticle({
        x,
        y: y + 0.18,
        z,
        vx: Math.cos(a) * (isAerialLock ? 6.4 : 8.2),
        vy: (isAerialLock ? 5.6 : 2.2) + Math.random() * 3.8,
        vz: Math.sin(a) * (isAerialLock ? 6.4 : 8.2),
        life: 0.45,
        size: 1.35,
        grow: 1.4,
        colorHex: i % 2 === 0 ? colorHex : 0xffffff,
        mode: kind === "zigzag_blitz" || isAerialLock ? 3 : 1,
      });
    }
  };

  const emitMeteorImpact: SharedVfxSystem["emitMeteorImpact"] = (x, y, z, colorHex) => {
    emitShockwave(x, y + 0.1, z, colorHex, 5.5, 0.36, 0.15);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + Math.random() * 0.25;
      const spd = 6.5 + Math.random() * 7.5;
      emitParticle({
        x: x + Math.cos(a) * 0.35,
        y: y + 0.15,
        z: z + Math.sin(a) * 0.35,
        vx: Math.cos(a) * spd,
        vy: 3.4 + Math.random() * 4.5,
        vz: Math.sin(a) * spd,
        life: 0.42,
        size: 0.95,
        grow: 0.3,
        alpha: 0.72,
        colorHex: i % 2 === 0 ? colorHex : 0xf97316,
        mode: i % 2 === 0 ? 1 : 0,
      });
    }
  };

  const emitAwakeningStage: SharedVfxSystem["emitAwakeningStage"] = (
    stage,
    x,
    y,
    z,
    colorHex,
    accentHex,
    progress = 0
  ) => {
    if (stage === "charge") {
      for (let k = 0; k < 3; k++) {
        const ang = progress * 10 + (k * Math.PI * 2) / 3;
        const rad = Math.max(0.5, 2.4 - progress * 1.4);
        emitParticle({
          x: x + Math.cos(ang) * rad,
          y: y + 0.18 + progress * 0.4,
          z: z + Math.sin(ang) * rad,
          vx: -Math.cos(ang) * 3.5 - Math.sin(ang) * 4.5,
          vy: 3.8 + Math.random() * 2.2,
          vz: -Math.sin(ang) * 3.5 + Math.cos(ang) * 4.5,
          life: 0.48,
          size: 1.25,
          colorHex: k % 2 === 0 ? colorHex : accentHex,
          mode: k === 2 ? 3 : 1,
        });
      }
    } else if (stage === "roar") {
      emitShockwave(x, y + 1.4, z, colorHex, 12.0, 0.55, 0.4);
      emitShockwave(x, y + 0.6, z, accentHex, 9.5, 0.48, 0.2);
    } else {
      for (let f = 0; f < 14; f++) {
        const a = Math.random() * Math.PI * 2;
        emitParticle({
          x,
          y: y + 0.2,
          z,
          vx: Math.cos(a) * (3 + Math.random() * 4.5),
          vy: 2.5 + Math.random() * 4.0,
          vz: Math.sin(a) * (3 + Math.random() * 4.5),
          life: 0.72,
          size: 1.45,
          grow: 1.8,
          colorHex: f % 2 === 0 ? colorHex : 0x64748b,
          mode: f % 3 === 0 ? 2 : 1,
        });
      }
    }
  };

  const update: SharedVfxSystem["update"] = (dt, stadium) => {
    for (let i = 0; i < MAX_GPU_PARTICLES; i++) {
      const s = slots[i];
      if (!s.active) {
        alphas[i] = 0;
        continue;
      }
      s.life += dt;
      if (s.life >= s.maxLife) {
        s.active = false;
        alphas[i] = 0;
        positions[i * 3 + 1] = -50;
        continue;
      }

      if (s.mode === 0) {
        s.vy -= 14.5 * dt;
      } else if (s.mode === 1) {
        s.vy += 3.8 * dt;
        s.vx *= 1 - Math.min(0.5, 1.4 * dt);
        s.vz *= 1 - Math.min(0.5, 1.4 * dt);
      } else if (s.mode === 2) {
        s.vy += 1.6 * dt;
        s.vx *= 1 - Math.min(0.5, 2.2 * dt);
        s.vz *= 1 - Math.min(0.5, 2.2 * dt);
      } else {
        s.vy -= 6.0 * dt;
      }

      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;

      if (s.mode === 0) {
        const floorY = getDishHeight(s.x, s.z, stadium) + 0.04;
        if (s.y < floorY) {
          s.y = floorY;
          s.vy = Math.abs(s.vy) * 0.48;
          s.vx *= 0.8;
          s.vz *= 0.8;
        }
      }

      const lifeFrac = s.life / s.maxLife;
      positions[i * 3] = s.x;
      positions[i * 3 + 1] = s.y;
      positions[i * 3 + 2] = s.z;
      colors[i * 3] = s.r;
      colors[i * 3 + 1] = s.g;
      colors[i * 3 + 2] = s.b;
      sizes[i] = s.baseSize + s.life * s.growRate;
      alphas[i] = Math.max(0, s.baseAlpha * (1 - lifeFrac));
      modes[i] = s.mode;
    }

    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    sizeAttr.needsUpdate = true;
    alphaAttr.needsUpdate = true;
    modeAttr.needsUpdate = true;

    for (let i = 0; i < MAX_STREAKS; i++) {
      const st = streakSlots[i];
      if (!st.active) {
        streakDummy.position.set(0, -50, 0);
        streakDummy.scale.setScalar(0.001);
        streakDummy.updateMatrix();
        streakMesh.setMatrixAt(i, streakDummy.matrix);
        continue;
      }
      st.life += dt;
      if (st.life >= st.maxLife) {
        st.active = false;
        streakDummy.position.set(0, -50, 0);
        streakDummy.scale.setScalar(0.001);
        streakDummy.updateMatrix();
        streakMesh.setMatrixAt(i, streakDummy.matrix);
        continue;
      }
      st.vy -= 16.0 * dt;
      st.x += st.vx * dt;
      st.y += st.vy * dt;
      st.z += st.vz * dt;
      const floorY = getDishHeight(st.x, st.z, stadium) + 0.04;
      if (st.y < floorY) {
        st.y = floorY;
        st.vy = Math.abs(st.vy) * 0.52;
        st.vx *= 0.82;
        st.vz *= 0.82;
      }
      const rem = 1 - st.life / st.maxLife;
      const spd = Math.hypot(st.vx, st.vy, st.vz);
      const dynLen = Math.max(0.14, Math.min(st.len * 1.35, (0.14 + spd * 0.042) * rem));
      streakDummy.position.set(st.x, st.y, st.z);
      streakLook.set(st.x + st.vx, st.y + st.vy, st.z + st.vz);
      streakDummy.lookAt(streakLook);
      streakDummy.scale.set(0.85 * rem, 0.85 * rem, dynLen);
      streakDummy.updateMatrix();
      streakMesh.setMatrixAt(i, streakDummy.matrix);
      streakCol.setHex(0xffffff).lerp(tmpColor.setHex(st.baseHex), 0.35 + 0.65 * (1 - rem));
      streakMesh.setColorAt(i, streakCol);
    }
    streakMesh.instanceMatrix.needsUpdate = true;
    if (streakMesh.instanceColor) streakMesh.instanceColor.needsUpdate = true;

    for (let f = 0; f < MAX_FLARES; f++) {
      const fl = flareSlots[f];
      if (!fl.active) continue;
      fl.life += dt;
      const p = fl.life / fl.maxLife;
      if (p >= 1) {
        fl.active = false;
        fl.mesh.visible = false;
        continue;
      }
      const snap = p < 0.25 ? p / 0.25 : 1 - (p - 0.25) / 0.75;
      fl.mesh.scale.setScalar(0.35 + fl.maxScale * snap);
      fl.mat.uniforms["uProgress"].value = p;
    }

    for (let w = 0; w < MAX_SHOCKWAVES; w++) {
      const wv = waves[w];
      if (!wv.active) continue;
      wv.life += dt;
      const p = wv.life / wv.maxLife;
      if (p >= 1) {
        wv.active = false;
        wv.mesh.visible = false;
        continue;
      }
      const easeOut = 1 - (1 - p) * (1 - p);
      wv.mesh.scale.setScalar(wv.startScale + (wv.endScale - wv.startScale) * easeOut);
      wv.mesh.position.y += wv.riseSpeed * dt;
      wv.mat.uniforms["uProgress"].value = p;
    }
  };

  const reset = () => {
    streakSlots.forEach((st, i) => {
      st.active = false;
      streakDummy.position.set(0, -50, 0);
      streakDummy.scale.setScalar(0.001);
      streakDummy.updateMatrix();
      streakMesh.setMatrixAt(i, streakDummy.matrix);
    });
    streakMesh.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < MAX_GPU_PARTICLES; i++) {
      slots[i].active = false;
      alphas[i] = 0;
      positions[i * 3 + 1] = -50;
    }
    alphaAttr.needsUpdate = true;
    posAttr.needsUpdate = true;
    waves.forEach((w) => {
      w.active = false;
      w.mesh.visible = false;
    });
    flareSlots.forEach((fl) => {
      fl.active = false;
      fl.mesh.visible = false;
    });
  };

  const dispose = () => {
    pGeo.dispose();
    pMat.dispose();
    streakGeo.dispose();
    streakMat.dispose();
    waveGeo.dispose();
    waves.forEach((w) => w.mat.dispose());
    flareGeo.dispose();
    flareSlots.forEach((fl) => fl.mat.dispose());
  };

  return {
    group,
    emitParticle,
    emitShockwave,
    emitCollision,
    emitDash,
    emitSpecialMove,
    emitMeteorImpact,
    emitAwakeningStage,
    update,
    reset,
    dispose,
  };
}
