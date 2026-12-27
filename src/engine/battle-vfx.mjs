import * as THREE from 'three';

// Visual only: never changes physics, damage or RPM.
export function createBattleVFX(scene) {
  const UP = new THREE.Vector3(0, 1, 0);
  const glow = color => new THREE.MeshBasicMaterial({ color, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false });
  const spikeGeo = new THREE.ConeGeometry(0.09, 2, 4).translate(0, 1, 0);
  const ringGeo = new THREE.TorusGeometry(1, 0.035, 6, 64).rotateX(Math.PI / 2);
  const make = (n, geo, color) => Array.from({ length: n }, (_, i) => {
    const mesh = new THREE.Mesh(geo, glow(color(i)));
    mesh.visible = false; scene.add(mesh);
    return { mesh, t: 0, size: 1, delay: 0, dir: new THREE.Vector3() };
  });
  const spikes = make(28, spikeGeo, i => [0xff2bd6, 0xff2a5c, 0xffd6ff][i % 3]);
  const rings = make(8, ringGeo, () => 0xffffff);
  let debris = [];

  function ring(pos, color, size, delay = 0) {
    const r = rings.find(r => !r.mesh.visible) || rings[0];
    Object.assign(r, { t: 0, size, delay });
    r.mesh.position.copy(pos); r.mesh.material.color.set(color);
    r.mesh.scale.setScalar(0.01); r.mesh.material.opacity = 0; r.mesh.visible = true;
  }
  function impact(pos, strength = 1) {
    for (const s of spikes) {
      s.dir.set(Math.random() - 0.5, Math.random() * 0.5, Math.random() - 0.5).normalize();
      s.mesh.position.copy(pos).addScaledVector(s.dir, 0.3);
      s.mesh.quaternion.setFromUnitVectors(UP, s.dir);
      s.t = 0; s.size = (0.4 + Math.random()) * strength; s.mesh.visible = true;
    }
    ring(pos, 0xff5aa8, 3 * strength);
  }
  // Copies the top's meshes and hides the original, so reset() restores it.
  function burst(top) {
    const centre = top.getWorldPosition(new THREE.Vector3());
    for (let i = 0; i < 3; i++) ring(centre, 0xffd27a, 2.5 + i * 1.5, i * 0.12);
    top.updateWorldMatrix(true, true);
    top.traverseVisible(o => {
      if (!o.isMesh || o.isSkinnedMesh) return;
      const m = new THREE.Mesh(o.geometry, o.material);
      o.matrixWorld.decompose(m.position, m.quaternion, m.scale);
      const v = new THREE.Vector3((Math.random() - 0.5) * 7, 3 + Math.random() * 4, (Math.random() - 0.5) * 7);
      debris.push({ m, v, top });
    });
    for (const d of debris) scene.add(d.m);
    top.visible = false;
  }
  function update(dt, floorY = 0) {
    for (const s of spikes) if (s.mesh.visible) {
      const k = Math.min((s.t += dt) / 0.35, 1);
      s.mesh.scale.set(1 - k, s.size * (0.4 + k), 1 - k);
      s.mesh.position.addScaledVector(s.dir, dt * 6);
      s.mesh.material.opacity = 1 - k; s.mesh.visible = k < 1;
    }
    for (const r of rings) if (r.mesh.visible) {
      const k = Math.min(Math.max(0, (r.t += dt) - r.delay) / 0.5, 1);
      r.mesh.scale.setScalar(0.01 + r.size * Math.sqrt(k));
      r.mesh.material.opacity = k > 0 ? 1 - k : 0; r.mesh.visible = k < 1;
    }
    for (const { m, v } of debris) {
      v.y -= 12 * dt; m.position.addScaledVector(v, dt);
      m.rotation.x += v.z * dt; m.rotation.z += v.x * dt;
      if (m.position.y < floorY + 0.1) { m.position.y = floorY + 0.1; v.y *= -0.35; v.x *= 0.9; v.z *= 0.9; }
    }
  }
  function reset() {
    for (const d of debris) { scene.remove(d.m); d.top.visible = true; }
    debris = [];
    for (const p of [...spikes, ...rings]) p.mesh.visible = false;
  }
  return { impact, ring, burst, update, reset };
}
