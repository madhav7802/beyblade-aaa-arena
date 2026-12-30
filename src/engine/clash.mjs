export const CFG = { restitution: 0.88, minHitSpeed: 1.2, hitCooldown: 0.35,
  maxSpeed: 32, maxTilt: 0.42, tiltKick: 0.36, spring: 105, damping: 12, step: 1/120 };

// a, b: { x, z, vx, vz, r, m, tilt, tiltV, tiltDir }
export function resolveClash(a, b, now, state, cfg = CFG) {
  const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
  const overlap = a.r + b.r - d;
  if (overlap <= 0) return 0;
  const nx = d > 1e-6 ? dx / d : 1, nz = d > 1e-6 ? dz / d : 0;
  const ia = 1 / a.m, ib = 1 / b.m, sum = ia + ib;
  // 1. always separate, so tops never sit inside each other
  a.x -= nx * overlap * ia / sum; a.z -= nz * overlap * ia / sum;
  b.x += nx * overlap * ib / sum; b.z += nz * overlap * ib / sum;
  // 2. bounce only if moving towards each other
  const vn = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
  if (vn >= 0) return 0;
  const j = -(1 + cfg.restitution) * vn / sum;
  a.vx -= j * ia * nx; a.vz -= j * ia * nz;
  b.vx += j * ib * nx; b.vz += j * ib * nz;
  for (const t of [a, b]) {
    const s = Math.hypot(t.vx, t.vz);
    if (s > cfg.maxSpeed) { t.vx *= cfg.maxSpeed / s; t.vz *= cfg.maxSpeed / s; }
  }
  // 3. count a "clash" (damage, sparks, stumble) only for real hits
  const speed = -vn;
  if (speed < cfg.minHitSpeed || now - (state.last ?? -Infinity) < cfg.hitCooldown) return 0;
  state.last = now;
  const kick = cfg.tiltKick * Math.min(speed / 8, 1) * cfg.spring ** 0.5;
  a.tiltDir = Math.atan2(-nz, -nx); b.tiltDir = Math.atan2(nz, nx);
  a.tiltV += kick; b.tiltV += kick;
  return speed; // use for damage and VFX strength
}

// stumble, then recover; never tips onto its edge
export function updateTilt(t, dt, cfg = CFG) {
  t.tiltV += (-cfg.spring * t.tilt - cfg.damping * t.tiltV) * dt;
  t.tilt += t.tiltV * dt;
  if (Math.abs(t.tilt) > cfg.maxTilt) { t.tilt = Math.sign(t.tilt) * cfg.maxTilt; t.tiltV = 0; }
}
