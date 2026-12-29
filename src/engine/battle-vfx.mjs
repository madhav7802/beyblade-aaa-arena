import * as THREE from 'three';

// Visual only: never changes physics, damage or RPM. All effects strictly pre-pooled.
export function createBattleVFX(scene) {
  const UP = new THREE.Vector3(0, 1, 0);
  const tmpCenter = new THREE.Vector3();
  const glow = color => new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const spikeGeo = new THREE.ConeGeometry(0.085, 1.9, 4).translate(0, 0.95, 0);
  const ringGeo = new THREE.TorusGeometry(1, 0.04, 6, 48).rotateX(Math.PI / 2);
  const shardGeo = new THREE.BoxGeometry(0.18, 0.06, 0.14);

  const make = (n, geo, color) => Array.from({ length: n }, (_, i) => {
    const mesh = new THREE.Mesh(geo, glow(color(i)));
    mesh.visible = false;
    scene.add(mesh);
    return { mesh, t: 0, maxT: 0.35, size: 1, delay: 0, dir: new THREE.Vector3() };
  });

  const spikes = make(28, spikeGeo, i => [0xff2bd6, 0xfbbf24, 0x38bdf8][i % 3]);
  const rings = make(10, ringGeo, () => 0xfacc15);

  // Pre-pooled metallic parts scatter for Burst Finish (ZERO runtime mesh/vector allocation!)
  const partPool = Array.from({ length: 24 }, (_, i) => {
    const mat = new THREE.MeshStandardMaterial({
      color: i % 3 === 0 ? 0xfacc15 : i % 3 === 1 ? 0x94a3b8 : 0xf97316,
      metalness: 0.85,
      roughness: 0.25,
      emissive: i % 3 === 0 ? 0xf59e0b : 0x000000,
      emissiveIntensity: 0.35,
      transparent: true,
      opacity: 1,
    });
    const m = new THREE.Mesh(shardGeo, mat);
    m.visible = false;
    scene.add(m);
    return { m, v: new THREE.Vector3(), rotV: new THREE.Vector3(), active: false, t: 0 };
  });

  let hiddenTops = [];

  function ring(pos, color, size, delay = 0) {
    const r = rings.find(item => !item.mesh.visible) || rings[0];
    r.t = 0;
    r.maxT = 0.52;
    r.size = size;
    r.delay = delay;
    r.mesh.position.copy(pos);
    r.mesh.material.color.set(color);
    r.mesh.scale.setScalar(0.01);
    r.mesh.material.opacity = 0;
    r.mesh.visible = true;
  }

  function impact(pos, strength = 1, isHeavy = true, impactDir = null) {
    const count = isHeavy ? spikes.length : 8;
    const scaleBias = isHeavy ? strength : strength * 0.45;
    const hasDir = impactDir && (Math.abs(impactDir.x) > 0.01 || Math.abs(impactDir.z) > 0.01);
    const baseAng = hasDir ? Math.atan2(impactDir.z, impactDir.x) : 0;
    for (let i = 0; i < count; i++) {
      const s = spikes[i];
      if (hasDir) {
        const ang = (i % 4 !== 3 ? baseAng : baseAng + Math.PI) + (Math.random() - 0.5) * 0.75;
        s.dir.set(Math.cos(ang), 0.16 + Math.random() * 0.42, Math.sin(ang)).normalize();
      } else {
        s.dir.set(Math.random() - 0.5, Math.random() * 0.55 + 0.08, Math.random() - 0.5).normalize();
      }
      s.mesh.position.copy(pos).addScaledVector(s.dir, 0.26);
      s.mesh.quaternion.setFromUnitVectors(UP, s.dir);
      s.t = 0;
      s.maxT = isHeavy ? 0.36 : 0.22;
      s.size = (0.4 + Math.random() * 0.85) * scaleBias;
      s.mesh.visible = true;
    }
    if (isHeavy) {
      ring(pos, 0xfbbf24, 2.8 * strength);
    }
  }

  // Gold burst rings + pooled spinning-top scatter shards (keeps top visible so real Layer/Disc/Tip parts fly apart!)
  function burst(top) {
    top.getWorldPosition(tmpCenter);
    for (let i = 0; i < 4; i++) {
      ring(tmpCenter, i % 2 === 0 ? 0xfacc15 : 0xfbbf24, 2.6 + i * 1.4, i * 0.09);
    }
    top.visible = true;

    let spawned = 0;
    for (let i = 0; i < partPool.length && spawned < 18; i++) {
      const slot = partPool[i];
      if (slot.active) continue;
      slot.active = true;
      slot.t = 0;
      const ang = (spawned / 18) * Math.PI * 2 + (Math.random() - 0.5) * 0.3;
      const spd = 4.2 + Math.random() * 5.2;
      slot.m.position.set(
        tmpCenter.x + Math.cos(ang) * 0.25,
        tmpCenter.y + 0.16,
        tmpCenter.z + Math.sin(ang) * 0.25
      );
      slot.m.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
      slot.m.scale.setScalar(0.85 + Math.random() * 0.75);
      slot.m.material.opacity = 1;
      slot.m.visible = true;
      slot.v.set(Math.cos(ang) * spd, 4.2 + Math.random() * 4.8, Math.sin(ang) * spd);
      slot.rotV.set((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14);
      spawned++;
    }
  }

  function update(dt, floorY = 0) {
    for (const s of spikes) {
      if (!s.mesh.visible) continue;
      const k = Math.min((s.t += dt) / s.maxT, 1);
      s.mesh.scale.set(1 - k * 0.85, s.size * (0.4 + k), 1 - k * 0.85);
      s.mesh.position.addScaledVector(s.dir, dt * 6);
      s.mesh.material.opacity = 1 - k;
      s.mesh.visible = k < 1;
    }
    for (const r of rings) {
      if (!r.mesh.visible) continue;
      const k = Math.min(Math.max(0, (r.t += dt) - r.delay) / r.maxT, 1);
      r.mesh.scale.setScalar(0.01 + r.size * Math.sqrt(k));
      r.mesh.material.opacity = k > 0 ? 1 - k : 0;
      r.mesh.visible = k < 1;
    }
    for (const d of partPool) {
      if (!d.active) continue;
      d.t += dt;
      d.v.y -= 15 * dt;
      d.m.position.addScaledVector(d.v, dt);
      d.m.rotation.x += d.rotV.x * dt;
      d.m.rotation.y += d.rotV.y * dt;
      d.m.rotation.z += d.rotV.z * dt;
      if (d.m.position.y < floorY + 0.08) {
        d.m.position.y = floorY + 0.08;
        d.v.y = Math.abs(d.v.y) * 0.42;
        d.v.x *= 0.82;
        d.v.z *= 0.82;
      }
      if (d.t > 1.35) {
        d.m.material.opacity = Math.max(0, 1 - (d.t - 1.35) / 0.55);
      }
      if (d.t >= 1.9) {
        d.active = false;
        d.m.visible = false;
      }
    }
  }

  function reset() {
    for (const top of hiddenTops) top.visible = true;
    hiddenTops = [];
    for (const s of spikes) s.mesh.visible = false;
    for (const r of rings) r.mesh.visible = false;
    for (const d of partPool) {
      d.active = false;
      d.m.visible = false;
    }
  }

  return { impact, ring, burst, update, reset };
}
