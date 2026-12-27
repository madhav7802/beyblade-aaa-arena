export const CFG: {
  readonly restitution: number;
  readonly minHitSpeed: number;
  readonly hitCooldown: number;
  readonly maxSpeed: number;
  readonly maxTilt: number;
  readonly tiltKick: number;
  readonly spring: number;
  readonly damping: number;
  readonly step: number;
};

export interface ClashBody {
  x: number;
  z: number;
  vx: number;
  vz: number;
  r: number;
  m: number;
  tilt: number;
  tiltV: number;
  tiltDir: number;
}

export interface ClashState {
  last?: number;
}

export function resolveClash(
  a: ClashBody,
  b: ClashBody,
  now: number,
  state: ClashState,
  cfg?: typeof CFG
): number;

export function updateTilt(t: ClashBody, dt: number, cfg?: typeof CFG): void;
