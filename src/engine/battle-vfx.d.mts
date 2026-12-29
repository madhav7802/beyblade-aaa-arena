import type * as THREE from "three";

export interface BattleVFXHandle {
  impact: (pos: THREE.Vector3, strength?: number, isHeavy?: boolean, impactDir?: { x: number; z: number } | null) => void;
  ring: (pos: THREE.Vector3, color: THREE.ColorRepresentation, size: number, delay?: number) => void;
  burst: (top: THREE.Object3D) => void;
  update: (dt: number, floorY?: number) => void;
  reset: () => void;
}

export function createBattleVFX(scene: THREE.Scene): BattleVFXHandle;
