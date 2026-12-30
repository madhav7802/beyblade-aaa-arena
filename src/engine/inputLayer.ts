/**
 * Unified Battle Input Layer
 * Normalizes Desktop Keyboard, Mouse, and Multi-Touch Joystick + Buttons into semantic actions:
 * steer, dash, special, ult, confirm, flipSpin, pause (+ lossless existing guard/feint/jump/dodge/arts).
 */

import type { ControlBindings, ControlSettings } from "@/types/game";

export type InputMode = "keyboard" | "touch";

export type UnifiedAction =
  | "dash"
  | "special"
  | "ult"
  | "confirm"
  | "flipSpin"
  | "pause";

export const DEFAULT_CONTROL_SETTINGS: ControlSettings = {
  classicControls: false,
  buttonSize: 1.0,
  leftHanded: false,
  bindings: {
    dash: "Space",
    special: "KeyQ",
    ult: "KeyE",
    flipSpin: "KeyF",
    pause: "Escape",
  },
};

export function normalizeControlSettings(raw?: Partial<ControlSettings> | null): ControlSettings {
  const bindings: ControlBindings = {
    dash: raw?.bindings?.dash || DEFAULT_CONTROL_SETTINGS.bindings.dash,
    special: raw?.bindings?.special || DEFAULT_CONTROL_SETTINGS.bindings.special,
    ult: raw?.bindings?.ult || DEFAULT_CONTROL_SETTINGS.bindings.ult,
    flipSpin: raw?.bindings?.flipSpin || DEFAULT_CONTROL_SETTINGS.bindings.flipSpin,
    pause: raw?.bindings?.pause || DEFAULT_CONTROL_SETTINGS.bindings.pause,
  };
  const sz = typeof raw?.buttonSize === "number" ? Math.max(0.85, Math.min(1.3, raw.buttonSize)) : 1.0;
  return {
    classicControls: Boolean(raw?.classicControls),
    buttonSize: sz,
    leftHanded: Boolean(raw?.leftHanded),
    bindings,
  };
}

export function formatKeyCodeLabel(code: string): string {
  if (code === "Space") return "SPACE";
  if (code === "Escape") return "ESC";
  if (code === "Enter") return "ENTER";
  if (code === "ShiftLeft" || code === "ShiftRight") return "SHIFT";
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  return code.toUpperCase();
}

export interface SteerVector {
  x: number;
  y: number;
}

export interface JoystickVisualState {
  active: boolean;
  originX: number;
  originY: number;
  knobX: number;
  knobY: number;
  vector: SteerVector;
}

const SCROLL_BLOCK_KEYS = new Set([
  "Space",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "PageUp",
  "PageDown",
]);

export function shouldBlockPageScroll(e: KeyboardEvent, extraCodes?: string[]): boolean {
  const blocked = SCROLL_BLOCK_KEYS.has(e.code) || (extraCodes ? extraCodes.includes(e.code) : false);
  if (!blocked) return false;
  const tag = (e.target as HTMLElement | null)?.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
    // Allow Left/Right inside sliders; block Space/Up/Down page scroll everywhere in arena
    if (tag === "INPUT" && (e.target as HTMLInputElement).type === "range") {
      return e.code === "Space" || e.code === "ArrowUp" || e.code === "ArrowDown";
    }
    return false;
  }
  return true;
}

export function detectInitialInputMode(): InputMode {
  if (typeof window === "undefined") return "keyboard";
  const coarse = window.matchMedia?.("(pointer: coarse)")?.matches ?? false;
  return coarse && (navigator.maxTouchPoints ?? 0) > 0 ? "touch" : "keyboard";
}

export class UnifiedInputState {
  public readonly keys = new Set<string>();
  public mode: InputMode = detectInitialInputMode();
  public joyPointerId: number | null = null;
  public joyOriginX = 0;
  public joyOriginY = 0;
  public joyKnobX = 0;
  public joyKnobY = 0;
  public joyVector: SteerVector = { x: 0, y: 0 };
  public touchGuardHeld = false;
  private onModeChangeCb?: (mode: InputMode) => void;
  private onJoyVisualCb?: (state: JoystickVisualState) => void;

  public readonly maxJoyRadius = 46;
  public readonly deadzone = 0.10;

  constructor(
    onModeChange?: (mode: InputMode) => void,
    onJoyVisual?: (state: JoystickVisualState) => void
  ) {
    this.onModeChangeCb = onModeChange;
    this.onJoyVisualCb = onJoyVisual;
  }

  public setMode(next: InputMode): void {
    if (this.mode !== next) {
      this.mode = next;
      this.onModeChangeCb?.(next);
    }
  }

  public startJoystick(pointerId: number, clientX: number, clientY: number): void {
    this.setMode("touch");
    this.joyPointerId = pointerId;
    this.joyOriginX = clientX;
    this.joyOriginY = clientY;
    this.joyKnobX = 0;
    this.joyKnobY = 0;
    this.joyVector = { x: 0, y: 0 };
    this.emitJoyVisual();
  }

  public moveJoystick(pointerId: number, clientX: number, clientY: number): boolean {
    if (this.joyPointerId !== pointerId) return false;
    const dx = clientX - this.joyOriginX;
    const dy = clientY - this.joyOriginY;
    const dist = Math.hypot(dx, dy);
    const clampedDist = Math.min(this.maxJoyRadius, dist);
    const nx = dist > 0.001 ? dx / dist : 0;
    const ny = dist > 0.001 ? dy / dist : 0;
    this.joyKnobX = nx * clampedDist;
    this.joyKnobY = ny * clampedDist;

    const normMag = clampedDist / this.maxJoyRadius;
    if (normMag <= this.deadzone) {
      this.joyVector = { x: 0, y: 0 };
    } else {
      const scaled = (normMag - this.deadzone) / (1 - this.deadzone);
      this.joyVector = { x: nx * scaled, y: ny * scaled };
    }
    this.emitJoyVisual();
    return true;
  }

  public endJoystick(pointerId: number): boolean {
    if (this.joyPointerId !== pointerId) return false;
    this.joyPointerId = null;
    this.joyKnobX = 0;
    this.joyKnobY = 0;
    this.joyVector = { x: 0, y: 0 };
    this.emitJoyVisual();
    return true;
  }

  public clearHeld(): void {
    this.keys.clear();
    this.joyPointerId = null;
    this.joyKnobX = 0;
    this.joyKnobY = 0;
    this.joyVector = { x: 0, y: 0 };
    this.touchGuardHeld = false;
    this.emitJoyVisual();
  }

  public getSteerAxes(allowWasd: boolean): SteerVector {
    const kx =
      (this.keys.has("ArrowRight") || (allowWasd && this.keys.has("KeyD")) ? 1 : 0) -
      (this.keys.has("ArrowLeft") || (allowWasd && this.keys.has("KeyA")) ? 1 : 0);
    const ky =
      (this.keys.has("ArrowDown") || (allowWasd && this.keys.has("KeyS")) ? 1 : 0) -
      (this.keys.has("ArrowUp") || (allowWasd && this.keys.has("KeyW")) ? 1 : 0);

    const kLen = Math.hypot(kx, ky);
    const nkx = kLen > 1 ? kx / kLen : kx;
    const nky = kLen > 1 ? ky / kLen : ky;

    const combX = nkx + this.joyVector.x;
    const combY = nky + this.joyVector.y;
    const combLen = Math.hypot(combX, combY);
    if (combLen > 1) {
      return { x: combX / combLen, y: combY / combLen };
    }
    return { x: combX, y: combY };
  }

  private emitJoyVisual(): void {
    this.onJoyVisualCb?.({
      active: this.joyPointerId !== null,
      originX: this.joyOriginX,
      originY: this.joyOriginY,
      knobX: this.joyKnobX,
      knobY: this.joyKnobY,
      vector: this.joyVector,
    });
  }
}
