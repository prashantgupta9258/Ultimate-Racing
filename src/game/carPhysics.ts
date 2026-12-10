import * as THREE from 'three';
import type { CarDimensions, CarInputState, CarPhysicsState } from './types';
import type { RaceTrack } from './track';

export interface LapProgressionEvents {
  lapCompleted: boolean;
  raceFinished: boolean;
  newLapNumber: number;
  completedLapTimeMs: number | null;
  hitBoostPad: boolean;
}

/**
 * Responsive arcade-style car physics & lap tracking engine.
 * Completely independent of Three.js scene meshes.
 */
export class ArcadeCarPhysics {
  public readonly state: CarPhysicsState;
  public readonly totalLaps = 3;
  public infiniteLaps = false;

  public currentLap = 1;
  public completedLaps = 0;
  public raceTimeMs = 0;
  public currentLapTimeMs = 0;
  public bestLapTimeMs: number | null = null;
  public lapTimesMs: number[] = [];
  public maxSpeedRecorded = 0;

  private readonly track: RaceTrack;
  private readonly dims: CarDimensions;
  private lastSampleIndex = 0;
  private prevTrackT = 0.992;
  private highestCheckpoint = 0; // 0..3 sectors cleared in current lap
  private hasStartedLap = false;
  private boostPadTimer = 0;
  private wasOnBoostPad = false;

  // 100X Apex Hell Hyper-Speed Pro-Arcade Tuning + Speed Booster (m/s, radians, etc.)
  private readonly maxForwardSpeed = 98.6; // ~355 KM/H base hypercar pace to duel 350 KM/H AI rivals
  private readonly maxBoostForwardSpeed = 125.0; // ~450 KM/H Speed Booster top speed
  private readonly maxReverseSpeed = 21.5; // ~77 KM/H
  private readonly accelRate = 38.5; // explosive hypercar launch & exit acceleration
  private readonly boostAccelBonus = 24.5; // nitrous surge acceleration thrust
  private readonly brakeRate = 60.0; // razor threshold braking (slashed on oil/gravel)
  private readonly reverseAccelRate = 19.0;
  private readonly coastDrag = 5.6;
  private readonly aeroDragFactor = 0.0021;
  private readonly handbrakeDecel = 27.0;

  // Scratch vectors to avoid any per-frame allocations
  private readonly _fwd = new THREE.Vector3();
  private readonly _right = new THREE.Vector3();
  private readonly _vel = new THREE.Vector3();

  constructor(track: RaceTrack, dims: CarDimensions) {
    this.track = track;
    this.dims = dims;

    const start = track.getStartTransform();
    this.state = {
      position: start.position.clone(),
      yaw: start.yaw,
      forwardSpeed: 0,
      lateralSpeed: 0,
      speedKmh: 0,
      steerAngle: 0,
      wheelSpinAngle: 0,
      bodyRoll: 0,
      bodyPitch: 0,
      isBraking: false,
      isReversing: false,
      isHandbraking: false,
      driftIntensity: 0,
      wallHitIntensity: 0,
      trackT: 0.992,
      lateralOffset: 0,
      wrongWay: false,
      onSlipSurface: false,
      onRoughSurface: false,
      sharpTurnCue: null,
      boostCharge: 100,
      isBoosting: false,
      onBoostPad: false,
    };

    this.resetToStartGrid();
  }

  /**
   * Resets car to the starting line (or assigned grid slot) for a brand new race.
   */
  public resetToStartGrid(customStart?: { position: THREE.Vector3; yaw: number }): void {
    const start = customStart ?? this.track.getStartTransform();
    this.state.position.copy(start.position);
    this.state.yaw = start.yaw;
    this.state.forwardSpeed = 0;
    this.state.lateralSpeed = 0;
    this.state.speedKmh = 0;
    this.state.steerAngle = 0;
    this.state.bodyRoll = 0;
    this.state.bodyPitch = 0;
    this.state.isBraking = false;
    this.state.isReversing = false;
    this.state.isHandbraking = false;
    this.state.driftIntensity = 0;
    this.state.wallHitIntensity = 0;
    this.state.wrongWay = false;
    this.state.onSlipSurface = false;
    this.state.onRoughSurface = false;
    this.state.sharpTurnCue = null;
    this.state.boostCharge = 100;
    this.state.isBoosting = false;
    this.state.onBoostPad = false;
    this.boostPadTimer = 0;
    this.wasOnBoostPad = false;

    const proj = this.track.projectPoint(start.position.x, start.position.z);
    this.lastSampleIndex = proj.sampleIndex;
    this.state.trackT = proj.t;
    this.state.lateralOffset = proj.lateralOffset;
    this.prevTrackT = proj.t;

    this.currentLap = 1;
    this.completedLaps = 0;
    this.raceTimeMs = 0;
    this.currentLapTimeMs = 0;
    this.bestLapTimeMs = null;
    this.lapTimesMs = [];
    this.maxSpeedRecorded = 0;
    this.highestCheckpoint = 0;
    this.hasStartedLap = false;
  }

  /**
   * Resets the car smoothly onto the nearest point of the track centerline facing forward (R key).
   */
  public resetOnTrack(): void {
    const proj = this.track.projectPoint(
      this.state.position.x,
      this.state.position.z,
      this.lastSampleIndex,
    );
    this.state.position.set(proj.point.x, 0, proj.point.z);
    this.state.yaw = Math.atan2(proj.tangent.x, proj.tangent.z);
    this.state.forwardSpeed = 0;
    this.state.lateralSpeed = 0;
    this.state.speedKmh = 0;
    this.state.steerAngle = 0;
    this.state.bodyRoll = 0;
    this.state.bodyPitch = 0;
    this.state.driftIntensity = 0;
    this.state.wallHitIntensity = 0;
    this.state.lateralOffset = 0;
    this.state.wrongWay = false;
    this.lastSampleIndex = proj.sampleIndex;
    this.state.trackT = proj.t;
  }

  /**
   * Smoothly brings the player car to a complete halt after crossing the 3-lap finish line.
   */
  public stepFinishCoastToStop(dt: number): void {
    const clampedDt = Math.min(dt, 0.05);
    this.state.wallHitIntensity = 0;
    this.state.isHandbraking = false;
    this.state.isReversing = false;
    this.state.isBoosting = false;
    this.boostPadTimer = 0;

    if (Math.abs(this.state.forwardSpeed) <= 0.35 && Math.abs(this.state.lateralSpeed) <= 0.35) {
      this.state.forwardSpeed = 0;
      this.state.lateralSpeed = 0;
      this.state.speedKmh = 0;
      this.state.isBraking = false;
      this.state.driftIntensity = 0;
      this.state.steerAngle = THREE.MathUtils.lerp(this.state.steerAngle, 0, 1 - Math.exp(-8 * clampedDt));
      this.state.bodyRoll = THREE.MathUtils.lerp(this.state.bodyRoll, 0, 1 - Math.exp(-8 * clampedDt));
      this.state.bodyPitch = THREE.MathUtils.lerp(this.state.bodyPitch, 0, 1 - Math.exp(-8 * clampedDt));
      return;
    }

    const sign = Math.sign(this.state.forwardSpeed);
    const nextSpeed = this.state.forwardSpeed - sign * 34.0 * clampedDt;
    this.state.forwardSpeed = Math.sign(nextSpeed) === sign ? nextSpeed : 0;
    this.state.lateralSpeed *= Math.exp(-10.0 * clampedDt);
    this.state.isBraking = Math.abs(this.state.forwardSpeed) > 1.0;

    const sinY = Math.sin(this.state.yaw);
    const cosY = Math.cos(this.state.yaw);
    this._fwd.set(sinY, 0, cosY);
    this._right.set(-cosY, 0, sinY);
    this._vel
      .copy(this._fwd)
      .multiplyScalar(this.state.forwardSpeed)
      .addScaledVector(this._right, this.state.lateralSpeed);

    this.state.position.addScaledVector(this._vel, clampedDt);
    this.state.position.y = 0;
    this.clampInsideTrack();

    this.state.wheelSpinAngle += (this.state.forwardSpeed / this.dims.wheelRadius) * clampedDt;
    this.state.speedKmh = Math.abs(this.state.forwardSpeed) * 3.6;
    this.state.steerAngle = THREE.MathUtils.lerp(this.state.steerAngle, 0, 1 - Math.exp(-8 * clampedDt));
    this.state.bodyPitch = THREE.MathUtils.lerp(this.state.bodyPitch, 0.032, 1 - Math.exp(-8 * clampedDt));
    this.state.bodyRoll = THREE.MathUtils.lerp(this.state.bodyRoll, 0, 1 - Math.exp(-8 * clampedDt));
    this.state.driftIntensity = 0;
  }

  public step(input: CarInputState, dt: number, isRacing: boolean): LapProgressionEvents {
    const events: LapProgressionEvents = {
      lapCompleted: false,
      raceFinished: false,
      newLapNumber: this.currentLap,
      completedLapTimeMs: null,
      hitBoostPad: false,
    };

    if (!isRacing) {
      // Decay visual states smoothly when not actively racing
      this.state.wallHitIntensity = 0;
      this.state.isBoosting = false;
      return events;
    }

    const clampedDt = Math.min(dt, 0.05);
    this.raceTimeMs += clampedDt * 1000;
    this.currentLapTimeMs += clampedDt * 1000;

    // 1. Longitudinal acceleration / braking / reverse + Speed Booster (NOS + Boost Pads)
    const prevForward = this.state.forwardSpeed;
    let targetPitch = 0;
    this.state.isBraking = false;
    this.state.isReversing = false;
    this.state.isHandbraking = input.handbrake;

    const throttleStrength = Math.max(
      input.accelerate ? 1 : 0,
      THREE.MathUtils.clamp(input.throttleAxis ?? 0, 0, 1),
    );
    const brakeStrength = Math.max(
      input.brake ? 1 : 0,
      THREE.MathUtils.clamp(input.brakeAxis ?? 0, 0, 1),
    );

    // Update Speed Booster charge & active flag
    if (this.boostPadTimer > 0) {
      this.boostPadTimer = Math.max(0, this.boostPadTimer - clampedDt);
    }
    let charge = this.state.boostCharge ?? 100;
    const padBoostActive = this.boostPadTimer > 0 && brakeStrength <= 0.15;
    const manualBoostActive =
      input.boost && charge > 1.2 && brakeStrength <= 0.1 && this.state.forwardSpeed > -1.0;
    const isBoosting = padBoostActive || manualBoostActive;
    this.state.isBoosting = isBoosting;

    if (manualBoostActive && !padBoostActive) {
      charge = Math.max(0, charge - 28.0 * clampedDt);
    } else if (!manualBoostActive) {
      // Passive driving recharge + generous drift recharge bonus
      const driveRecharge = this.state.forwardSpeed > 6 ? 7.5 : 2.5;
      const driftBonus = this.state.driftIntensity > 0.25 ? 14.0 * this.state.driftIntensity : 0;
      charge = Math.min(100, charge + (driveRecharge + driftBonus) * clampedDt);
    }
    this.state.boostCharge = charge;

    const onSlip = Boolean(this.state.onSlipSurface);
    const onRough = Boolean(this.state.onRoughSurface);
    const brakeGripScale = onSlip ? 0.32 : onRough ? 0.62 : 1.0;
    const effectiveMaxSpeed = isBoosting ? this.maxBoostForwardSpeed : this.maxForwardSpeed;

    if ((throttleStrength > 0.04 || isBoosting) && brakeStrength <= 0.1) {
      if (this.state.forwardSpeed < -0.5) {
        this.state.forwardSpeed = Math.min(
          0,
          this.state.forwardSpeed +
            this.brakeRate * brakeGripScale * Math.max(throttleStrength, 1) * clampedDt,
        );
        this.state.isBraking = true;
        targetPitch = 0.025;
      } else {
        const activeThrottle = isBoosting ? 1.0 : throttleStrength;
        const speedRatio = Math.max(0, this.state.forwardSpeed / effectiveMaxSpeed);
        const torqueCurve = 1.0 - 0.52 * speedRatio * speedRatio;
        const accelScale = onSlip ? 0.52 : onRough ? 0.52 : 1.0;
        const boostThrust = isBoosting ? this.boostAccelBonus * (1.0 - 0.35 * speedRatio) : 0;
        this.state.forwardSpeed +=
          (this.accelRate * accelScale * activeThrottle * torqueCurve + boostThrust) * clampedDt;
        targetPitch = (isBoosting ? -0.044 : -0.028 * activeThrottle) * (1 - speedRatio * 0.45);
      }
    } else if (brakeStrength > 0.04) {
      if (this.state.forwardSpeed > 0.6) {
        this.state.forwardSpeed = Math.max(
          0,
          this.state.forwardSpeed - this.brakeRate * brakeGripScale * brakeStrength * clampedDt,
        );
        this.state.isBraking = true;
        targetPitch = 0.045 * brakeStrength;
      } else {
        this.state.forwardSpeed -= this.reverseAccelRate * brakeStrength * clampedDt;
        this.state.isReversing = true;
        targetPitch = 0.015;
      }
    } else {
      // Natural engine braking & rolling resistance
      if (Math.abs(this.state.forwardSpeed) < 0.15) {
        this.state.forwardSpeed = 0;
      } else {
        const sign = Math.sign(this.state.forwardSpeed);
        const decel = this.coastDrag + this.aeroDragFactor * this.state.forwardSpeed * this.state.forwardSpeed;
        const next = this.state.forwardSpeed - sign * decel * clampedDt;
        this.state.forwardSpeed = Math.sign(next) === sign ? next : 0;
      }
    }

    // Handbrake slows forward speed while kicking out tail for tight hairpins
    if (input.handbrake && Math.abs(this.state.forwardSpeed) > 0.5) {
      const sign = Math.sign(this.state.forwardSpeed);
      this.state.forwardSpeed -= sign * this.handbrakeDecel * clampedDt;
      if (Math.sign(this.state.forwardSpeed) !== sign) this.state.forwardSpeed = 0;
      targetPitch = 0.034;
    }

    // Smoothly bleed excess speed back to base maxForwardSpeed when Speed Booster ends
    if (!isBoosting && this.state.forwardSpeed > this.maxForwardSpeed) {
      this.state.forwardSpeed = Math.max(
        this.maxForwardSpeed,
        this.state.forwardSpeed - 18.5 * clampedDt,
      );
    }

    // Clamp top forward (up to 450 KM/H boosted) & reverse speeds
    this.state.forwardSpeed = THREE.MathUtils.clamp(
      this.state.forwardSpeed,
      -this.maxReverseSpeed,
      this.maxBoostForwardSpeed,
    );

    // 2. Smooth speed-sensitive steering (supports digital keys + analog wheel/joystick/tilt/gamepad)
    const digitalSteer = (input.left ? 1 : 0) - (input.right ? 1 : 0);
    const analogSteer = THREE.MathUtils.clamp(input.steerAxis ?? 0, -1, 1);
    const steerInput = digitalSteer !== 0 ? digitalSteer : analogSteer;
    const speedAbs = Math.abs(this.state.forwardSpeed);
    const speedNorm = THREE.MathUtils.clamp(speedAbs / this.maxForwardSpeed, 0, 1);

    // Maximum visual front-wheel steering angle (tight at low speed, steady at high speed)
    const maxWheelSteer = THREE.MathUtils.lerp(0.47, 0.22, speedNorm * 0.85);
    const targetSteerAngle = steerInput * maxWheelSteer;
    const steerLerp = 1 - Math.exp(-(Math.abs(steerInput) > 0.01 ? 11.5 : 14.0) * clampedDt);
    this.state.steerAngle = THREE.MathUtils.lerp(this.state.steerAngle, targetSteerAngle, steerLerp);

    // Yaw rate scales cleanly with velocity so car never spins in place at 0 km/h
    const speedTurnFactor = THREE.MathUtils.smoothstep(speedAbs, 0.3, 12.0);
    const highSpeedStability = THREE.MathUtils.lerp(1.0, 0.55, speedNorm);
    const reverseSign = this.state.forwardSpeed >= -0.05 ? 1 : -1;
    const handbrakeTurnBoost = input.handbrake && speedAbs > 6 ? 1.56 : 1.0;
    const roughTurnPenalty = onRough ? 0.78 : 1.0;

    const yawRate =
      (this.state.steerAngle / 0.44) *
      2.42 *
      speedTurnFactor *
      highSpeedStability *
      handbrakeTurnBoost *
      roughTurnPenalty *
      reverseSign;

    this.state.yaw += yawRate * clampedDt;

    // 3. Brutal 100X Apex Hell lateral grip, weight-transfer oversteer & oil-slick spinout dynamics
    if (speedAbs > 4.0) {
      const highSpeedSlip = speedNorm > 0.48 ? (speedNorm - 0.48) * 1.06 : 0;
      const slipFactor = onSlip
        ? 1.18
        : input.handbrake
          ? 0.78
          : onRough
            ? 0.44
            : 0.24 + highSpeedSlip;
      this.state.lateralSpeed += -yawRate * this.state.forwardSpeed * slipFactor * clampedDt;
      if (onSlip && Math.abs(steerInput) > 0.08) {
        // Oil slick violently snaps the rear out if steering abruptly at 300+ km/h
        this.state.lateralSpeed += Math.sign(steerInput) * speedAbs * 0.46 * clampedDt;
      }
    }
    const lateralGrip = onSlip ? 0.78 : input.handbrake ? 1.72 : onRough ? 4.1 : 6.2;
    this.state.lateralSpeed *= Math.exp(-lateralGrip * clampedDt);
    this.state.lateralSpeed = THREE.MathUtils.clamp(this.state.lateralSpeed, -38, 38);

    // Compute drift intensity (0..1) for audio screech & tire smoke
    const rawDrift =
      Math.abs(this.state.lateralSpeed) > 2.4 ||
      (input.handbrake && speedAbs > 8) ||
      (onSlip && speedAbs > 11) ||
      (onRough && speedAbs > 18)
        ? THREE.MathUtils.clamp(
            (Math.abs(this.state.lateralSpeed) - 1.4) / 8.0 +
              (input.handbrake ? 0.5 : 0) +
              (onSlip ? 0.48 : 0) +
              (onRough ? 0.25 : 0),
            0,
            1,
          )
        : 0;
    this.state.driftIntensity = THREE.MathUtils.lerp(
      this.state.driftIntensity,
      rawDrift,
      1 - Math.exp(-10 * clampedDt),
    );

    // 4. Integrate world position from forward + lateral velocity
    const sinY = Math.sin(this.state.yaw);
    const cosY = Math.cos(this.state.yaw);
    this._fwd.set(sinY, 0, cosY);
    this._right.set(-cosY, 0, sinY);

    this._vel
      .copy(this._fwd)
      .multiplyScalar(this.state.forwardSpeed)
      .addScaledVector(this._right, this.state.lateralSpeed);

    this.state.position.addScaledVector(this._vel, clampedDt);
    this.state.position.y = 0;

    // 5. Track boundary, oil slick, gravel trap & on-track chicane tire-barrier collisions
    const proj = this.track.projectPoint(
      this.state.position.x,
      this.state.position.z,
      this.lastSampleIndex,
    );
    this.lastSampleIndex = proj.sampleIndex;
    this.state.trackT = proj.t;
    this.state.lateralOffset = proj.lateralOffset;

    // Detect glossy oil-slick & speed-sapping gravel-trap hazard zones
    this.state.onSlipSurface = this.track.isOnSlipZone(
      this.state.position.x,
      this.state.position.z,
      proj.t,
    );
    this.state.onRoughSurface = this.track.isOnRoughZone(
      this.state.position.x,
      this.state.position.z,
      proj.t,
    );

    // Detect glowing cyan on-track Speed Booster Pads (instant refill + free 1.35s surge!)
    const onPad = this.track.isOnBoostPad(this.state.position.x, this.state.position.z, proj.t);
    this.state.onBoostPad = onPad;
    if (onPad && !this.wasOnBoostPad) {
      this.boostPadTimer = Math.max(this.boostPadTimer, 1.35);
      this.state.boostCharge = Math.min(100, (this.state.boostCharge ?? 0) + 35);
      this.state.forwardSpeed = Math.min(
        this.maxBoostForwardSpeed,
        Math.max(this.state.forwardSpeed + 14.0, 58.0),
      );
      this.state.isBoosting = true;
      events.hitBoostPad = true;
    }
    this.wasOnBoostPad = onPad;

    // Speed-sapping gravel trap heavy drag + suspension jolt
    if (this.state.onRoughSurface && speedAbs > 10) {
      this.state.forwardSpeed *= Math.exp(-3.35 * clampedDt);
      this.state.lateralSpeed += Math.sin(this.raceTimeMs * 0.05) * 5.2 * clampedDt;
    }

    // Punishing runoff shoulder & kerb scrub (clean asphalt apex lines are rewarded!)
    const onCurbOrShoulder = Math.abs(proj.lateralOffset) > this.track.roadHalfWidth + 0.2;
    if (onCurbOrShoulder && speedAbs > 12) {
      this.state.forwardSpeed *= Math.exp(-3.0 * clampedDt);
      this.state.lateralSpeed += -Math.sign(proj.lateralOffset) * 5.2 * clampedDt;
    }

    const maxAllowedOffset = this.track.barrierOffset - this.dims.halfWidth - 0.32;
    this.state.wallHitIntensity = Math.max(0, this.state.wallHitIntensity - clampedDt * 4.5);

    if (Math.abs(proj.lateralOffset) > maxAllowedOffset) {
      const wallSide = Math.sign(proj.lateralOffset);
      const clampedOffset = wallSide * maxAllowedOffset;
      this.state.position.x = proj.point.x + proj.right.x * clampedOffset;
      this.state.position.z = proj.point.z + proj.right.z * clampedOffset;
      this.state.lateralOffset = clampedOffset;

      const outwardSpeed = this._vel.x * (proj.right.x * wallSide) + this._vel.z * (proj.right.z * wallSide);

      if (outwardSpeed > 0.3) {
        const impactNorm = THREE.MathUtils.clamp(outwardSpeed / 13.0, 0.28, 1.0);
        this.state.wallHitIntensity = Math.max(this.state.wallHitIntensity, impactNorm);

        // Brutal 100X barrier impact speed loss — wall-riding is severely punished
        this.state.forwardSpeed *= 1.0 - 0.68 * impactNorm;
        this.state.lateralSpeed = -wallSide * Math.min(outwardSpeed * 0.56, 10.0);

        const trackYaw = Math.atan2(proj.tangent.x, proj.tangent.z);
        const angleDiff = Math.atan2(
          Math.sin(trackYaw - this.state.yaw),
          Math.cos(trackYaw - this.state.yaw),
        );
        if (Math.abs(angleDiff) < Math.PI * 0.55) {
          this.state.yaw += angleDiff * Math.min(1, 6.5 * clampedDt);
        }
      }
    }

    // On-track Chicane Tire-Barrier Obstacle Collisions
    const obstacles = this.track.obstacles;
    const carRadius = 1.48;
    for (let i = 0; i < obstacles.length; i++) {
      const ob = obstacles[i];
      let dtObs = Math.abs(ob.t - proj.t);
      if (dtObs > 0.5) dtObs = 1 - dtObs;
      if (dtObs > 0.008) continue;

      const dx = this.state.position.x - ob.x;
      const dz = this.state.position.z - ob.z;
      const minD = ob.radius + carRadius;
      const dSq = dx * dx + dz * dz;
      if (dSq < minD * minD) {
        const dist = Math.sqrt(Math.max(dSq, 0.0001));
        const nx = dx / dist;
        const nz = dz / dist;
        const push = minD - dist + 0.06;
        this.state.position.x += nx * push;
        this.state.position.z += nz * push;

        // Severe 100X tire-barrier impact bleed + sharp lateral deflection
        const approach = -(this._vel.x * nx + this._vel.z * nz);
        if (approach > 0.2) {
          const impactNorm = THREE.MathUtils.clamp(approach / 15.0, 0.48, 1.0);
          this.state.wallHitIntensity = Math.max(this.state.wallHitIntensity, impactNorm);
          this.state.forwardSpeed *= 1.0 - 0.78 * impactNorm;
          const rightDot = this._right.x * nx + this._right.z * nz;
          this.state.lateralSpeed += rightDot * Math.min(approach * 0.65, 12.0);
        }
      }
    }

    // 6. Wrong-way detection & Upcoming Extreme Hairpin Pace-Note Cue
    const headingDot = this._fwd.x * proj.tangent.x + this._fwd.z * proj.tangent.z;
    this.state.wrongWay = headingDot < -0.35 && this.state.forwardSpeed > 2.5;

    let sharpTurnCue: 'LEFT' | 'RIGHT' | null = null;
    if (this.state.speedKmh > 105 && !this.state.wrongWay) {
      const samples = this.track.samples;
      const n = samples.length;
      let peakC = 0;
      for (let off = 10; off <= 36; off += 3) {
        const c = samples[(this.lastSampleIndex + off) % n].curvature;
        if (Math.abs(c) > Math.abs(peakC)) peakC = c;
      }
      if (Math.abs(peakC) > 0.2) {
        sharpTurnCue = peakC < 0 ? 'RIGHT' : 'LEFT';
      }
    }
    this.state.sharpTurnCue = sharpTurnCue;

    // 7. Visual wheel spin, chassis suspension pitch & roll (with gravel-trap vibration)
    this.state.wheelSpinAngle += (this.state.forwardSpeed / this.dims.wheelRadius) * clampedDt;

    const roughJolt =
      this.state.onRoughSurface && speedAbs > 10
        ? Math.sin(this.raceTimeMs * 0.06) * 0.022
        : 0;
    const targetRoll = THREE.MathUtils.clamp(
      (yawRate * speedAbs) / 56.0 + roughJolt,
      -0.075,
      0.075,
    );
    const accelDelta = (this.state.forwardSpeed - prevForward) / Math.max(clampedDt, 0.001);
    const combinedPitch = THREE.MathUtils.clamp(
      targetPitch - accelDelta * 0.0005 + Math.abs(roughJolt) * 0.6,
      -0.045,
      0.052,
    );

    const suspLerp = 1 - Math.exp(-10.0 * clampedDt);
    this.state.bodyRoll = THREE.MathUtils.lerp(this.state.bodyRoll, targetRoll, suspLerp);
    this.state.bodyPitch = THREE.MathUtils.lerp(this.state.bodyPitch, combinedPitch, suspLerp);

    // Speed readout in KM/H
    this.state.speedKmh = Math.abs(this.state.forwardSpeed) * 3.6;
    if (this.state.speedKmh > this.maxSpeedRecorded) {
      this.maxSpeedRecorded = this.state.speedKmh;
    }

    // 8. Sector checkpoints & Lap completion tracking
    this.updateLapProgress(proj.t, events);

    return events;
  }

  private updateLapProgress(currentT: number, events: LapProgressionEvents): void {
    // Crossing start line for the first time right after launch (from 0.992 -> 0.01)
    if (!this.hasStartedLap && this.prevTrackT > 0.85 && currentT < 0.15) {
      this.hasStartedLap = true;
      this.highestCheckpoint = 0;
    }

    // Sequential 4-sector validation prevents reverse-crossing exploits
    if (this.hasStartedLap) {
      if (currentT >= 0.22 && currentT < 0.45 && this.highestCheckpoint === 0) {
        this.highestCheckpoint = 1;
      } else if (currentT >= 0.48 && currentT < 0.72 && this.highestCheckpoint === 1) {
        this.highestCheckpoint = 2;
      } else if (currentT >= 0.74 && currentT < 0.96 && this.highestCheckpoint === 2) {
        this.highestCheckpoint = 3;
      }

      // Valid forward crossing across start/finish line (t wraps from >0.85 to <0.15)
      if (this.prevTrackT > 0.85 && currentT < 0.15 && this.highestCheckpoint >= 3) {
        const lapMs = this.currentLapTimeMs;
        this.lapTimesMs.push(lapMs);
        this.completedLaps += 1;
        if (this.bestLapTimeMs === null || lapMs < this.bestLapTimeMs) {
          this.bestLapTimeMs = lapMs;
        }
        events.lapCompleted = true;
        events.completedLapTimeMs = lapMs;

        this.highestCheckpoint = 0;
        this.currentLapTimeMs = 0;

        if (!this.infiniteLaps && this.currentLap >= this.totalLaps) {
          events.raceFinished = true;
        } else {
          this.currentLap += 1;
          events.newLapNumber = this.currentLap;
        }
      }
    }

    this.prevTrackT = currentT;
  }

  /**
   * Computes realistic 6-speed automatic arcade gear & normalized RPM for HUD & audio.
   */
  public getDrivetrainTelemetry(): { gear: string; rpmNormalized: number } {
    if (this.state.forwardSpeed < -0.6) {
      const revRpm = THREE.MathUtils.clamp(Math.abs(this.state.forwardSpeed) / this.maxReverseSpeed, 0.22, 0.92);
      return { gear: 'R', rpmNormalized: revRpm };
    }
    const kmh = this.state.speedKmh;
    if (kmh < 1.2) {
      return { gear: 'N', rpmNormalized: 0.14 };
    }

    const gearBounds = [0, 66, 126, 188, 250, 315, 455];
    let gearIdx = 1;
    for (let i = 1; i < gearBounds.length; i++) {
      if (kmh <= gearBounds[i] || i === gearBounds.length - 1) {
        gearIdx = i;
        break;
      }
    }

    const low = gearBounds[gearIdx - 1];
    const high = gearBounds[gearIdx];
    const ratio = THREE.MathUtils.clamp((kmh - low) / Math.max(high - low, 1), 0, 1);
    const rpm = THREE.MathUtils.lerp(gearIdx === 1 ? 0.2 : 0.42, 0.96, ratio);
    return { gear: String(gearIdx), rpmNormalized: rpm };
  }

  /**
   * Returns continuous monotonic race progress across laps (negative on starting grid behind line)
   * so standings never flicker or jump across the start/finish boundary.
   */
  public getTotalProgress(): number {
    const t = this.state.trackT;
    if (!this.hasStartedLap) {
      return t > 0.5 ? t - 1.0 : t;
    }
    const completedLaps = this.currentLap - 1;
    // If the car reversed back behind the start line before clearing sector 1
    if (this.highestCheckpoint === 0 && t > 0.85) {
      return completedLaps + (t - 1.0);
    }
    return completedLaps + t;
  }

  public getAverageLapTimeMs(): number | null {
    if (this.lapTimesMs.length === 0) return null;
    let sum = 0;
    for (let i = 0; i < this.lapTimesMs.length; i++) {
      sum += this.lapTimesMs[i];
    }
    return sum / this.lapTimesMs.length;
  }

  /**
   * Ensures the player car stays cleanly inside track safety barriers after car-to-car contact.
   */
  public clampInsideTrack(): void {
    const proj = this.track.projectPoint(
      this.state.position.x,
      this.state.position.z,
      this.lastSampleIndex,
    );
    this.lastSampleIndex = proj.sampleIndex;
    this.state.trackT = proj.t;
    const maxAllowedOffset = this.track.barrierOffset - this.dims.halfWidth - 0.32;
    if (Math.abs(proj.lateralOffset) > maxAllowedOffset) {
      const clampedOffset = Math.sign(proj.lateralOffset) * maxAllowedOffset;
      this.state.position.x = proj.point.x + proj.right.x * clampedOffset;
      this.state.position.z = proj.point.z + proj.right.z * clampedOffset;
      this.state.lateralOffset = clampedOffset;
    } else {
      this.state.lateralOffset = proj.lateralOffset;
    }
    this.state.position.y = 0;
  }
}
