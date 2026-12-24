import type { CarInputState, ControllerMode, VirtualInputState } from './types';

export interface InputCallbacks {
  onCycleCamera: () => void;
  onResetCar: () => void;
  onTogglePause: () => void;
  onConfirmMenu: () => void;
}

/**
 * Unified input manager merging keyboard (WASD/Arrows/Space),
 * mobile/tablet touch controllers (Classic, Classic Inverted, Auto Accelerate,
 * Tilt, Steering Wheel, Joystick), and HTML5 External Gamepad API.
 */
export class RacingInputController {
  public readonly state: CarInputState = {
    accelerate: false,
    brake: false,
    left: false,
    right: false,
    handbrake: false,
    boost: false,
    steerAxis: 0,
    throttleAxis: 0,
    brakeAxis: 0,
  };

  public connectedGamepadName: string | null = null;

  private readonly callbacks: InputCallbacks;
  private readonly pressedCodes = new Set<string>();
  private controllerMode: ControllerMode = 'auto_accelerate';

  private readonly virtualState: VirtualInputState = {
    accelerate: false,
    brake: false,
    left: false,
    right: false,
    handbrake: false,
    boost: false,
    steerAxis: 0,
  };

  // Edge detection for gamepad action buttons
  private prevGpCamera = false;
  private prevGpReset = false;
  private prevGpPause = false;
  private prevGpConfirm = false;

  constructor(callbacks: InputCallbacks) {
    this.callbacks = callbacks;
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
  }

  public setControllerMode(mode: ControllerMode): void {
    this.controllerMode = mode;
    this.clearVirtualInput();
  }

  public setVirtualInput(partial: Partial<VirtualInputState>): void {
    if (partial.accelerate !== undefined) this.virtualState.accelerate = partial.accelerate;
    if (partial.brake !== undefined) this.virtualState.brake = partial.brake;
    if (partial.left !== undefined) this.virtualState.left = partial.left;
    if (partial.right !== undefined) this.virtualState.right = partial.right;
    if (partial.handbrake !== undefined) this.virtualState.handbrake = partial.handbrake;
    if (partial.boost !== undefined) this.virtualState.boost = partial.boost;
    if (partial.steerAxis !== undefined) {
      this.virtualState.steerAxis = Math.max(-1, Math.min(1, partial.steerAxis));
    }
  }

  public clearVirtualInput(): void {
    this.virtualState.accelerate = false;
    this.virtualState.brake = false;
    this.virtualState.left = false;
    this.virtualState.right = false;
    this.virtualState.handbrake = false;
    this.virtualState.boost = false;
    this.virtualState.steerAxis = 0;
  }

  /**
   * Polls connected HTML5 Gamepads and merges keyboard + touch/tilt + gamepad + auto-accelerate
   * into `this.state` once per frame with zero allocations.
   */
  public pollFrame(isDrivingActive: boolean): void {
    const kbAccel = this.pressedCodes.has('KeyW') || this.pressedCodes.has('ArrowUp');
    const kbBrake = this.pressedCodes.has('KeyS') || this.pressedCodes.has('ArrowDown');
    const kbLeft = this.pressedCodes.has('KeyA') || this.pressedCodes.has('ArrowLeft');
    const kbRight = this.pressedCodes.has('KeyD') || this.pressedCodes.has('ArrowRight');
    const kbHandbrake = this.pressedCodes.has('Space');
    const kbBoost =
      this.pressedCodes.has('ShiftLeft') ||
      this.pressedCodes.has('ShiftRight') ||
      this.pressedCodes.has('KeyN') ||
      this.pressedCodes.has('KeyE');

    let gpSteer = 0;
    let gpThrottle = 0;
    let gpBrake = 0;
    let gpHandbrake = false;
    let gpBoost = false;
    let activeGamepadName: string | null = null;

    if (typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function') {
      const pads = navigator.getGamepads();
      let pad: Gamepad | null = null;
      if (pads) {
        for (let i = 0; i < pads.length; i++) {
          const candidate = pads[i];
          if (candidate && candidate.connected) {
            pad = candidate;
            break;
          }
        }
      }

      if (pad) {
        activeGamepadName = pad.id || 'External Gamepad';

        // Left stick X (-1 left, +1 right) -> negate for our steerAxis (+1 left, -1 right)
        const rawX = pad.axes[0] ?? 0;
        const deadzone = 0.12;
        if (Math.abs(rawX) > deadzone) {
          const scaled = (Math.abs(rawX) - deadzone) / (1 - deadzone);
          gpSteer = -Math.sign(rawX) * Math.min(1, scaled);
        }

        // D-pad left/right fallback
        const dpadLeft = Boolean(pad.buttons[14]?.pressed);
        const dpadRight = Boolean(pad.buttons[15]?.pressed);
        if (dpadLeft) gpSteer = 1;
        else if (dpadRight) gpSteer = -1;

        // R2 trigger (index 7) or A/Cross (index 0) for throttle
        const r2 = pad.buttons[7]?.value ?? 0;
        const btnA = Boolean(pad.buttons[0]?.pressed);
        gpThrottle = Math.max(r2 > 0.05 ? r2 : 0, btnA ? 1 : 0);

        // L2 trigger (index 6) or X/Square (index 2) for brake/reverse
        const l2 = pad.buttons[6]?.value ?? 0;
        const btnX = Boolean(pad.buttons[2]?.pressed);
        gpBrake = Math.max(l2 > 0.05 ? l2 : 0, btnX ? 1 : 0);

        // B/Circle (index 1) or RB (index 5) for handbrake
        gpHandbrake = Boolean(pad.buttons[1]?.pressed || pad.buttons[5]?.pressed);

        // LB/L1 (index 4) or L3 (index 10) for Speed Booster
        gpBoost = Boolean(pad.buttons[4]?.pressed || pad.buttons[10]?.pressed);

        // Edge-triggered actions: Y/Triangle (3) camera, Select (8) reset, Start (9) pause
        const btnCam = Boolean(pad.buttons[3]?.pressed);
        const btnReset = Boolean(pad.buttons[8]?.pressed);
        const btnPause = Boolean(pad.buttons[9]?.pressed);

        if (btnCam && !this.prevGpCamera) this.callbacks.onCycleCamera();
        if (btnReset && !this.prevGpReset) this.callbacks.onResetCar();
        if (btnPause && !this.prevGpPause) this.callbacks.onTogglePause();
        if (btnA && !this.prevGpConfirm && !isDrivingActive) {
          this.callbacks.onConfirmMenu();
        }

        this.prevGpCamera = btnCam;
        this.prevGpReset = btnReset;
        this.prevGpPause = btnPause;
        this.prevGpConfirm = btnA;
      } else {
        this.prevGpCamera = false;
        this.prevGpReset = false;
        this.prevGpPause = false;
        this.prevGpConfirm = false;
      }
    }

    this.connectedGamepadName = activeGamepadName;

    const autoAccelEnabled =
      isDrivingActive &&
      (this.controllerMode === 'auto_accelerate' ||
        this.controllerMode === 'auto_accelerate_tilt' ||
        this.controllerMode === 'motion');

    const anyBrake = kbBrake || this.virtualState.brake || gpBrake > 0.08;
    const anyHandbrake = kbHandbrake || this.virtualState.handbrake || gpHandbrake;
    const anyBoost = kbBoost || this.virtualState.boost || gpBoost;

    this.state.brake = anyBrake;
    this.state.handbrake = anyHandbrake;
    this.state.boost = anyBoost;
    this.state.accelerate =
      kbAccel ||
      this.virtualState.accelerate ||
      gpThrottle > 0.08 ||
      (autoAccelEnabled && !anyBrake && !anyHandbrake);

    this.state.throttleAxis = Math.max(
      kbAccel || this.virtualState.accelerate || (autoAccelEnabled && !anyBrake && !anyHandbrake)
        ? 1
        : 0,
      gpThrottle,
    );
    this.state.brakeAxis = Math.max(kbBrake || this.virtualState.brake ? 1 : 0, gpBrake);

    this.state.left = kbLeft || this.virtualState.left;
    this.state.right = kbRight || this.virtualState.right;

    // Combine analog steer axis (virtual wheel/joystick/tilt + external gamepad)
    const analogCombined =
      Math.abs(gpSteer) > Math.abs(this.virtualState.steerAxis)
        ? gpSteer
        : this.virtualState.steerAxis;
    this.state.steerAxis = Math.max(-1, Math.min(1, analogCombined));
  }

  private handleKeyDown = (event: KeyboardEvent): void => {
    const code = event.code;

    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space'
    ) {
      event.preventDefault();
    }

    const wasAlreadyDown = this.pressedCodes.has(code);
    this.pressedCodes.add(code);

    // Edge-triggered actions only fire on initial key press
    if (!wasAlreadyDown) {
      if (code === 'KeyC') {
        this.callbacks.onCycleCamera();
      } else if (code === 'KeyR') {
        this.callbacks.onResetCar();
      } else if (code === 'Escape' || code === 'KeyP') {
        this.callbacks.onTogglePause();
      } else if (code === 'Enter') {
        this.callbacks.onConfirmMenu();
      }
    }
  };

  private handleKeyUp = (event: KeyboardEvent): void => {
    this.pressedCodes.delete(event.code);
  };

  private handleBlur = (): void => {
    this.pressedCodes.clear();
    this.clearVirtualInput();
  };

  public dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
  }
}
