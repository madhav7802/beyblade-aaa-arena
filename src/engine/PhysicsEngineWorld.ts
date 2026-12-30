import * as CANNON from "cannon-es";
import type { LoadedArenaBlock, LoadedArenaPillar } from "@/engine/mapLoader";

export interface DebrisBodyVisual {
  body: CANNON.Body;
  kind: "crate_shard" | "layer" | "disc" | "tip";
  colorHex: number;
  life: number;
  maxLife: number;
}

/**
 * Integrated cannon-es 3D Rigid-Body Game Physics Engine.
 * Steps at a fixed 1/120 s alongside ArenaSimulation to power:
 *  - Rigid-body 3D momentum, angular impulse, & gyroscopic precession / lean torque
 *  - Physical 3D Box/Cylinder arena obstacles (pillars & breakable crates)
 *  - Physical bouncing 3D shatter fragments (crate splinters & Burst Finish top parts)
 */
export class PhysicsEngineWorld {
  public readonly world: CANNON.World;
  public readonly floorMat: CANNON.Material;
  public readonly bladeMat: CANNON.Material;
  public readonly pillarMat: CANNON.Material;
  public readonly crateMat: CANNON.Material;
  public readonly debrisMat: CANNON.Material;

  public readonly p1Body: CANNON.Body;
  public readonly p2Body: CANNON.Body;
  public readonly floorBody: CANNON.Body;
  public readonly pillarBodies: CANNON.Body[] = [];
  public readonly blockBodies: Array<CANNON.Body | null> = [];
  public readonly debris: DebrisBodyVisual[] = [];

  private readonly dishRadius: number;
  private readonly maxDebris = 20;

  constructor(
    dishRadius: number,
    p1Mass: number,
    p2Mass: number,
    topRadius: number,
    pillars: LoadedArenaPillar[],
    blocks: LoadedArenaBlock[]
  ) {
    this.dishRadius = dishRadius;
    this.world = new CANNON.World({
      gravity: new CANNON.Vec3(0, -22, 0),
    });
    this.world.broadphase = new CANNON.SAPBroadphase(this.world);
    this.world.allowSleep = false;

    this.floorMat = new CANNON.Material("floor");
    this.bladeMat = new CANNON.Material("blade");
    this.pillarMat = new CANNON.Material("pillar");
    this.crateMat = new CANNON.Material("crate");
    this.debrisMat = new CANNON.Material("debris");

    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.bladeMat, this.bladeMat, {
        friction: 0.14,
        restitution: 0.88,
      })
    );
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.bladeMat, this.floorMat, {
        friction: 0.04,
        restitution: 0.22,
      })
    );
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.bladeMat, this.pillarMat, {
        friction: 0.1,
        restitution: 0.7,
      })
    );
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.bladeMat, this.crateMat, {
        friction: 0.18,
        restitution: 0.65,
      })
    );
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.debrisMat, this.floorMat, {
        friction: 0.35,
        restitution: 0.56,
      })
    );

    // Stadium ground plane (dish slope forces are projected cleanly per blade, floor catches debris & falling tops)
    this.floorBody = new CANNON.Body({
      mass: 0,
      material: this.floorMat,
      shape: new CANNON.Plane(),
    });
    this.floorBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    this.world.addBody(this.floorBody);

    // Blade rigid bodies (group 2 collides with debris group 4 so spinning tops scatter physical shards)
    const createBladeBody = (mass: number) => {
      const body = new CANNON.Body({
        mass: Math.max(10, mass),
        material: this.bladeMat,
        shape: new CANNON.Sphere(topRadius),
        linearDamping: 0.04,
        angularDamping: 0.12,
        collisionFilterGroup: 2,
        collisionFilterMask: 4,
      });
      this.world.addBody(body);
      return body;
    };

    this.p1Body = createBladeBody(p1Mass);
    this.p2Body = createBladeBody(p2Mass);

    // Static arena pillar rigid bodies
    for (const pil of pillars) {
      const pb = new CANNON.Body({
        mass: 0,
        material: this.pillarMat,
        shape: new CANNON.Cylinder(pil.radius, pil.radius, 1.05, 12),
        position: new CANNON.Vec3(pil.x, 0.5, pil.z),
      });
      this.world.addBody(pb);
      this.pillarBodies.push(pb);
    }

    // Static destructible crate box rigid bodies
    for (const blk of blocks) {
      const hs = blk.halfSize;
      const bb = new CANNON.Body({
        mass: 0,
        material: this.crateMat,
        shape: new CANNON.Box(new CANNON.Vec3(hs, 0.45, hs)),
        position: new CANNON.Vec3(blk.x, 0.45, blk.z),
      });
      this.world.addBody(bb);
      this.blockBodies.push(bb);
    }
  }

  public destroyBlock(index: number, x: number, y: number, z: number, colorHex = 0xf59e0b): void {
    const body = this.blockBodies[index];
    if (body) {
      this.world.removeBody(body);
      this.blockBodies[index] = null;
    }
    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2 + 0.35;
      this.spawnDebris(
        "crate_shard",
        x + Math.cos(ang) * 0.25,
        y + 0.35,
        z + Math.sin(ang) * 0.25,
        Math.cos(ang) * (5.2 + i * 0.8),
        4.2 + (i % 2) * 1.4,
        Math.sin(ang) * (5.2 + i * 0.8),
        colorHex,
        1.1
      );
    }
  }

  public spawnBurstParts(x: number, y: number, z: number, primaryHex: number, rimHex: number): void {
    const kinds: Array<{ kind: DebrisBodyVisual["kind"]; col: number; a: number; spd: number; vy: number }> = [
      { kind: "layer", col: primaryHex, a: 0.4, spd: 8.5, vy: 6.2 },
      { kind: "disc", col: 0xcbd5e1, a: 2.5, spd: 6.8, vy: 5.0 },
      { kind: "tip", col: rimHex, a: 4.6, spd: 9.2, vy: 7.4 },
    ];
    for (const p of kinds) {
      this.spawnDebris(
        p.kind,
        x + Math.cos(p.a) * 0.22,
        y + 0.25,
        z + Math.sin(p.a) * 0.22,
        Math.cos(p.a) * p.spd,
        p.vy,
        Math.sin(p.a) * p.spd,
        p.col,
        1.8
      );
    }
  }

  private spawnDebris(
    kind: DebrisBodyVisual["kind"],
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    colorHex: number,
    maxLife: number
  ): void {
    while (this.debris.length >= this.maxDebris) {
      const oldest = this.debris.shift();
      if (oldest) this.world.removeBody(oldest.body);
    }
    const size = kind === "layer" ? 0.36 : kind === "disc" ? 0.28 : 0.2;
    const body = new CANNON.Body({
      mass: 0.8,
      material: this.debrisMat,
      shape: new CANNON.Box(new CANNON.Vec3(size, size * 0.45, size)),
      position: new CANNON.Vec3(x, Math.max(0.25, y), z),
      velocity: new CANNON.Vec3(vx, vy, vz),
      angularVelocity: new CANNON.Vec3(8 + vx, 14, 8 - vz),
      linearDamping: 0.08,
      angularDamping: 0.06,
      collisionFilterGroup: 4,
      collisionFilterMask: 1 | 2 | 4, // bounces against floor, pillars, crates, and other debris
    });
    this.world.addBody(body);
    this.debris.push({ body, kind, colorHex, life: 0, maxLife });
  }

  public syncAndStep(
    dt: number,
    p1: { x: number; y: number; z: number; vx: number; vy: number; vz: number; rpm: number; spinDir: "cw" | "ccw"; tilt: number },
    p2: { x: number; y: number; z: number; vx: number; vy: number; vz: number; rpm: number; spinDir: "cw" | "ccw"; tilt: number }
  ): void {
    this.p1Body.position.set(p1.x, p1.y + 0.2, p1.z);
    this.p1Body.velocity.set(p1.vx, p1.vy, p1.vz);
    this.p1Body.angularVelocity.set(
      p1.tilt * 1.5,
      (p1.spinDir === "cw" ? -1 : 1) * (p1.rpm / 60) * 0.25,
      -p1.tilt * 1.5
    );

    this.p2Body.position.set(p2.x, p2.y + 0.2, p2.z);
    this.p2Body.velocity.set(p2.vx, p2.vy, p2.vz);
    this.p2Body.angularVelocity.set(
      p2.tilt * 1.5,
      (p2.spinDir === "cw" ? -1 : 1) * (p2.rpm / 60) * 0.25,
      -p2.tilt * 1.5
    );

    this.world.step(dt);

    // Keep debris contained smoothly inside rim and clean up expired shards
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.life += dt;
      const dr = Math.hypot(d.body.position.x, d.body.position.z);
      if (dr > this.dishRadius - 0.3) {
        const nx = d.body.position.x / dr;
        const nz = d.body.position.z / dr;
        d.body.position.x = nx * (this.dishRadius - 0.32);
        d.body.position.z = nz * (this.dishRadius - 0.32);
        const vn = d.body.velocity.x * nx + d.body.velocity.z * nz;
        if (vn > 0) {
          d.body.velocity.x -= 1.6 * vn * nx;
          d.body.velocity.z -= 1.6 * vn * nz;
        }
      }
      if (d.life >= d.maxLife) {
        this.world.removeBody(d.body);
        this.debris.splice(i, 1);
      }
    }
  }
}
