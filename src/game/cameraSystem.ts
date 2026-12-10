import * as THREE from 'three';
import {
  CAMERA_MODES,
  type CameraMode,
  type CarPhysicsState,
  type GamePhase,
  type GarageViewAngle,
} from './types';

interface CameraPreset {
  distanceBack: number;
  height: number;
  lookAhead: number;
  lookHeight: number;
  posDamp: number;
  lookDamp: number;
  baseFov: number;
  maxFovBoost: number;
  rigidAttach: boolean;
}

const CAMERA_PRESETS: Record<CameraMode, CameraPreset> = {
  chase: {
    distanceBack: 7.4,
    height: 3.15,
    lookAhead: 7.5,
    lookHeight: 1.1,
    posDamp: 8.5,
    lookDamp: 12.0,
    baseFov: 60,
    maxFovBoost: 12,
    rigidAttach: false,
  },
  far_chase: {
    distanceBack: 10.6,
    height: 4.5,
    lookAhead: 9.0,
    lookHeight: 1.25,
    posDamp: 7.2,
    lookDamp: 10.5,
    baseFov: 62,
    maxFovBoost: 11,
    rigidAttach: false,
  },
  hood: {
    distanceBack: -0.45,
    height: 1.44,
    lookAhead: 18.0,
    lookHeight: 0.95,
    posDamp: 30,
    lookDamp: 30,
    baseFov: 66,
    maxFovBoost: 10,
    rigidAttach: true,
  },
  bumper: {
    distanceBack: -2.28,
    height: 0.72,
    lookAhead: 24.0,
    lookHeight: 0.62,
    posDamp: 35,
    lookDamp: 35,
    baseFov: 70,
    maxFovBoost: 11,
    rigidAttach: true,
  },
};

const GARAGE_ANGLE_TARGETS: Record<GarageViewAngle, { angle: number; height: number; radius: number }> = {
  three_quarter: { angle: 0.64, height: 1.85, radius: 6.4 },
  front: { angle: 0.0, height: 1.45, radius: 5.9 },
  side: { angle: Math.PI * 0.5, height: 1.55, radius: 6.3 },
  rear: { angle: Math.PI, height: 1.65, radius: 6.0 },
};

/**
 * Multi-mode racing camera controller with smooth exponential chase damping,
 * speed-reactive FOV, live menu showcase orbit, and interactive 3D Garage showroom views.
 */
export class RacingCameraSystem {
  public readonly camera: THREE.PerspectiveCamera;

  private modeIndex = 0;
  private menuOrbitAngle = 0.68;
  private currentLookTarget = new THREE.Vector3();
  private smoothedYaw = Math.PI;
  private initialized = false;
  private boostBlend = 0;
  private slowBlend = 0;
  private boostShakePhase = 0;

  // 3D Garage showroom camera state
  private garageCurrentAngle = 0.64;
  private garageTargetAngle = 0.64;
  private garageTargetRadius = 6.4;
  private garageCurrentRadius = 6.4;
  private garageTargetHeight = 1.85;
  private garageCurrentHeight = 1.85;
  private garageAutoRotate = true;

  // Scratch vectors (zero per-frame GC)
  private readonly _desiredPos = new THREE.Vector3();
  private readonly _desiredLook = new THREE.Vector3();
  private readonly _fwd = new THREE.Vector3();
  private readonly _right = new THREE.Vector3();
  private readonly _camRight = new THREE.Vector3();

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(60, aspect, 0.25, 6500);
  }

  public get mode(): CameraMode {
    return CAMERA_MODES[this.modeIndex].id;
  }

  public get modeLabel(): string {
    return CAMERA_MODES[this.modeIndex].label;
  }

  public cycleMode(): CameraMode {
    this.modeIndex = (this.modeIndex + 1) % CAMERA_MODES.length;
    return this.mode;
  }

  public setMode(mode: CameraMode): void {
    const idx = CAMERA_MODES.findIndex((m) => m.id === mode);
    if (idx !== -1) this.modeIndex = idx;
  }

  public enterGarage(): void {
    this.garageAutoRotate = true;
    const preset = GARAGE_ANGLE_TARGETS.three_quarter;
    this.garageTargetAngle = preset.angle;
    this.garageTargetHeight = preset.height;
    this.garageTargetRadius = preset.radius;
  }

  public setGarageView(view: GarageViewAngle): void {
    const preset = GARAGE_ANGLE_TARGETS[view];
    // Pause auto-rotate when inspecting a specific angle (Front / Side / Rear) so it holds steady
    this.garageAutoRotate = view === 'three_quarter';
    // Choose shortest angular path from current angle
    const diff = Math.atan2(
      Math.sin(preset.angle - this.garageCurrentAngle),
      Math.cos(preset.angle - this.garageCurrentAngle),
    );
    this.garageTargetAngle = this.garageCurrentAngle + diff;
    this.garageTargetHeight = preset.height;
    this.garageTargetRadius = preset.radius;
  }

  public setGarageAutoRotate(enabled: boolean): void {
    this.garageAutoRotate = enabled;
  }

  public adjustGarageZoom(delta: number): void {
    this.garageTargetRadius = THREE.MathUtils.clamp(this.garageTargetRadius + delta, 4.6, 9.2);
  }

  public dragGarageOrbit(deltaRadians: number): void {
    this.garageAutoRotate = false;
    this.garageTargetAngle += deltaRadians;
  }

  public snapToCar(car: CarPhysicsState): void {
    this.smoothedYaw = car.yaw;
    const preset = CAMERA_PRESETS[this.mode];
    const sinY = Math.sin(car.yaw);
    const cosY = Math.cos(car.yaw);
    this._fwd.set(sinY, 0, cosY);

    this.camera.position
      .copy(car.position)
      .addScaledVector(this._fwd, -preset.distanceBack);
    this.camera.position.y = car.position.y + preset.height;

    this.currentLookTarget
      .copy(car.position)
      .addScaledVector(this._fwd, preset.lookAhead);
    this.currentLookTarget.y = car.position.y + preset.lookHeight;

    this.camera.lookAt(this.currentLookTarget);
    this.initialized = true;
  }

  public update(car: CarPhysicsState, phase: GamePhase, dt: number): void {
    const clampedDt = Math.min(dt, 0.05);

    if (phase === 'garage') {
      this.updateGarageShowroom(car, clampedDt);
      return;
    }

    if (phase === 'menu' || phase === 'modes') {
      this.updateMenuShowcase(car, clampedDt);
      return;
    }

    if (!this.initialized) {
      this.snapToCar(car);
      return;
    }

    const preset = CAMERA_PRESETS[this.mode];
    const speedNorm = THREE.MathUtils.clamp(car.speedKmh / 320, 0, 1);

    // Smooth Fast Speed Booster punch (+FOV, pullback) vs Slow Speed Booster drag (-FOV, forward dip)
    const targetBoost = car.isBoosting ? 1 : 0;
    const targetSlow = car.isSlowed ? 1 : 0;
    this.boostBlend = THREE.MathUtils.lerp(
      this.boostBlend,
      targetBoost,
      1 - Math.exp(-(targetBoost > 0 ? 7.5 : 4.2) * clampedDt),
    );
    this.slowBlend = THREE.MathUtils.lerp(
      this.slowBlend,
      targetSlow,
      1 - Math.exp(-(targetSlow > 0 ? 8.0 : 4.5) * clampedDt),
    );
    if (this.boostBlend > 0.02) {
      this.boostShakePhase += clampedDt * 58;
    }

    const yawDiff = Math.atan2(
      Math.sin(car.yaw - this.smoothedYaw),
      Math.cos(car.yaw - this.smoothedYaw),
    );
    const yawDamp = preset.rigidAttach ? 1 : 1 - Math.exp(-7.8 * clampedDt);
    this.smoothedYaw += yawDiff * yawDamp;

    const activeYaw = preset.rigidAttach ? car.yaw : this.smoothedYaw;
    const sinY = Math.sin(activeYaw);
    const cosY = Math.cos(activeYaw);
    this._fwd.set(sinY, 0, cosY);
    this._right.set(-cosY, 0, sinY);

    const cornerLookShift = preset.rigidAttach ? 0 : -car.steerAngle * 1.45;
    const speedPullback = preset.rigidAttach
      ? 0
      : speedNorm * 0.9 + this.boostBlend * 0.92 - this.slowBlend * 0.55;

    this._desiredPos
      .copy(car.position)
      .addScaledVector(this._fwd, -(preset.distanceBack + speedPullback))
      .addScaledVector(this._right, cornerLookShift * 0.35);
    this._desiredPos.y = car.position.y + preset.height - this.boostBlend * 0.14;

    if (this.boostBlend > 0.04) {
      const shakeMag = this.boostBlend * (preset.rigidAttach ? 0.014 : 0.032);
      this._desiredPos.x += Math.sin(this.boostShakePhase) * shakeMag;
      this._desiredPos.y += Math.cos(this.boostShakePhase * 1.37) * shakeMag * 0.65;
    }

    this._desiredLook
      .copy(car.position)
      .addScaledVector(this._fwd, preset.lookAhead)
      .addScaledVector(this._right, cornerLookShift);
    this._desiredLook.y = car.position.y + preset.lookHeight;

    if (preset.rigidAttach) {
      this.camera.position.copy(this._desiredPos);
      this.currentLookTarget.copy(this._desiredLook);
    } else {
      const posAlpha = 1 - Math.exp(-preset.posDamp * clampedDt);
      const lookAlpha = 1 - Math.exp(-preset.lookDamp * clampedDt);
      this.camera.position.lerp(this._desiredPos, posAlpha);
      this.currentLookTarget.lerp(this._desiredLook, lookAlpha);
    }

    const targetFov =
      preset.baseFov + speedNorm * preset.maxFovBoost + this.boostBlend * 10.5 - this.slowBlend * 5.5;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.lerp(
        this.camera.fov,
        targetFov,
        1 - Math.exp(-6.5 * clampedDt),
      );
      this.camera.updateProjectionMatrix();
    }

    this.camera.lookAt(this.currentLookTarget);
  }

  /**
   * Smooth interactive showroom camera for the 3D Car Garage.
   * Frames the player car prominently in the open right 68% of the screen.
   */
  private updateGarageShowroom(car: CarPhysicsState, dt: number): void {
    if (this.garageAutoRotate) {
      this.garageTargetAngle += dt * 0.28;
    }

    const damp = 1 - Math.exp(-6.5 * dt);
    this.garageCurrentAngle = THREE.MathUtils.lerp(
      this.garageCurrentAngle,
      this.garageTargetAngle,
      damp,
    );
    this.garageCurrentRadius = THREE.MathUtils.lerp(
      this.garageCurrentRadius,
      this.garageTargetRadius,
      damp,
    );
    this.garageCurrentHeight = THREE.MathUtils.lerp(
      this.garageCurrentHeight,
      this.garageTargetHeight,
      damp,
    );

    const worldAngle = car.yaw + this.garageCurrentAngle;
    const sinA = Math.sin(worldAngle);
    const cosA = Math.cos(worldAngle);

    this._desiredPos.set(
      car.position.x + sinA * this.garageCurrentRadius,
      car.position.y + this.garageCurrentHeight,
      car.position.z + cosA * this.garageCurrentRadius,
    );

    // Offset look target slightly to camera's left so the car shifts cleanly right of the left Garage panel
    this._camRight.set(cosA, 0, -sinA);
    this._desiredLook.set(
      car.position.x - this._camRight.x * 1.15,
      car.position.y + 0.88,
      car.position.z - this._camRight.z * 1.15,
    );

    const posAlpha = 1 - Math.exp(-7.0 * dt);
    this.camera.position.lerp(this._desiredPos, posAlpha);
    this.currentLookTarget.lerp(this._desiredLook, posAlpha);

    if (Math.abs(this.camera.fov - 44) > 0.05) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, 44, 1 - Math.exp(-5 * dt));
      this.camera.updateProjectionMatrix();
    }

    this.camera.lookAt(this.currentLookTarget);
    this.smoothedYaw = car.yaw;
  }

  private updateMenuShowcase(car: CarPhysicsState, dt: number): void {
    this.menuOrbitAngle += dt * 0.16;
    const radius = 8.4;
    const height = 2.65 + Math.sin(this.menuOrbitAngle * 0.7) * 0.35;

    this._desiredPos.set(
      car.position.x + Math.sin(this.menuOrbitAngle) * radius,
      car.position.y + height,
      car.position.z + Math.cos(this.menuOrbitAngle) * radius,
    );
    this._desiredLook.set(car.position.x - 1.1, car.position.y + 0.95, car.position.z - 0.6);

    if (!this.initialized) {
      this.camera.position.copy(this._desiredPos);
      this.currentLookTarget.copy(this._desiredLook);
      this.initialized = true;
    } else {
      const alpha = 1 - Math.exp(-4.5 * dt);
      this.camera.position.lerp(this._desiredPos, alpha);
      this.currentLookTarget.lerp(this._desiredLook, alpha);
    }

    if (Math.abs(this.camera.fov - 50) > 0.05) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, 50, 1 - Math.exp(-4 * dt));
      this.camera.updateProjectionMatrix();
    }

    this.camera.lookAt(this.currentLookTarget);
    this.smoothedYaw = car.yaw;
  }

  public resize(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }
}
