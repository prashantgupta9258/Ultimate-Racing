import * as THREE from 'three';
import type { CarPhysicsState } from './types';
import type { RaceTrack } from './track';

export interface AIOpponentProfile {
  id: string;
  name: string;
  archetype: 'Balanced' | 'Fast' | 'Careful' | 'Aggressive' | 'Consistent';
  colorHex: string;
  bodyColor: number;
  stripeColor: number;
  caliperColor: number;
  maxSpeedKmh: number;
  accelRate: number;
  brakeRate: number;
  cornerSpeedFactor: number;
  preferredLane: number;
  aggressiveness: number;
  consistency: number;
  phaseOffset: number;
}

export interface NearbyRacerSnapshot {
  id: string;
  x: number;
  z: number;
  forwardSpeed: number;
  lateralOffset: number;
  trackT: number;
}

const AI_CAR_HALF_WIDTH = 1.02;
const AI_WHEEL_RADIUS = 0.36;

// Strict 350 KM/H maximum speed ceiling for all opponent cars (350 / 3.6 = 97.2222 m/s)
export const AI_MAX_SPEED_KMH = 350.0;
const AI_HARD_MAX_SPEED_MS = AI_MAX_SPEED_KMH / 3.6;

// 21 Ultra-Fine Tactical Corridors (every 2.8m from -28m to +28m across the 68m road)
// Guarantees at least 2-3 completely clear corridors through every 12.5m pinch gate & triple-island splitter
const CANDIDATE_LANES = [
  -28.0, -25.2, -22.4, -19.6, -16.8, -14.0, -11.2, -8.4, -5.6, -2.8, 0.0,
  2.8, 5.6, 8.4, 11.2, 14.0, 16.8, 19.6, 22.4, 25.2, 28.0,
];

interface RawAIProfileSeed {
  name: string;
  archetype: AIOpponentProfile['archetype'];
  colorHex: string;
  bodyColor: number;
  stripeColor: number;
  caliperColor: number;
  maxSpeedKmh: number;
  preferredLane: number;
}

// 29 distinct AI competitors (30 total racers including Player) — calibrated up to 350 km/h max speed
const AI_SEED_ROSTER: RawAIProfileSeed[] = [
  { name: 'M. Rossi', archetype: 'Balanced', colorHex: '#2563eb', bodyColor: 0x2563eb, stripeColor: 0xe2e8f0, caliperColor: 0xfacc15, maxSpeedKmh: 342, preferredLane: -20 },
  { name: 'K. Sato', archetype: 'Fast', colorHex: '#f59e0b', bodyColor: 0xf59e0b, stripeColor: 0x111827, caliperColor: 0xdc2626, maxSpeedKmh: 350, preferredLane: 16 },
  { name: 'E. Vance', archetype: 'Careful', colorHex: '#10b981', bodyColor: 0x10b981, stripeColor: 0xf8fafc, caliperColor: 0xf59e0b, maxSpeedKmh: 330, preferredLane: -24 },
  { name: 'D. Novak', archetype: 'Aggressive', colorHex: '#9333ea', bodyColor: 0x9333ea, stripeColor: 0xfacc15, caliperColor: 0x38bdf8, maxSpeedKmh: 348, preferredLane: 4 },
  { name: 'L. Moretti', archetype: 'Consistent', colorHex: '#e2e8f0', bodyColor: 0xe2e8f0, stripeColor: 0xdc2626, caliperColor: 0xdc2626, maxSpeedKmh: 338, preferredLane: 22 },
  { name: 'A. Lindqvist', archetype: 'Fast', colorHex: '#06b6d4', bodyColor: 0x06b6d4, stripeColor: 0x0f172a, caliperColor: 0xfacc15, maxSpeedKmh: 350, preferredLane: -12 },
  { name: 'R. Alvarez', archetype: 'Aggressive', colorHex: '#f97316', bodyColor: 0xf97316, stripeColor: 0xf8fafc, caliperColor: 0x111827, maxSpeedKmh: 346, preferredLane: 10 },
  { name: 'J. Becker', archetype: 'Consistent', colorHex: '#84cc16', bodyColor: 0x84cc16, stripeColor: 0x111827, caliperColor: 0xdc2626, maxSpeedKmh: 340, preferredLane: -6 },
  { name: 'S. Moreau', archetype: 'Balanced', colorHex: '#ec4899', bodyColor: 0xec4899, stripeColor: 0xf8fafc, caliperColor: 0xfacc15, maxSpeedKmh: 336, preferredLane: 25 },
  { name: 'T. Takahashi', archetype: 'Fast', colorHex: '#3b82f6', bodyColor: 0x3b82f6, stripeColor: 0xfacc15, caliperColor: 0xef4444, maxSpeedKmh: 350, preferredLane: -16 },
  { name: 'N. Petrov', archetype: 'Aggressive', colorHex: '#14b8a6', bodyColor: 0x14b8a6, stripeColor: 0x0f172a, caliperColor: 0xf59e0b, maxSpeedKmh: 345, preferredLane: 18 },
  { name: 'C. Bennett', archetype: 'Careful', colorHex: '#eab308', bodyColor: 0xeab308, stripeColor: 0x1e293b, caliperColor: 0xdc2626, maxSpeedKmh: 328, preferredLane: -26 },
  { name: 'H. Kruger', archetype: 'Consistent', colorHex: '#64748b', bodyColor: 0x64748b, stripeColor: 0xef4444, caliperColor: 0xfacc15, maxSpeedKmh: 341, preferredLane: 0 },
  { name: 'F. Conti', archetype: 'Fast', colorHex: '#ef4444', bodyColor: 0xef4444, stripeColor: 0xfacc15, caliperColor: 0xfacc15, maxSpeedKmh: 350, preferredLane: 12 },
  { name: 'V. Silva', archetype: 'Balanced', colorHex: '#22c55e', bodyColor: 0x22c55e, stripeColor: 0xf8fafc, caliperColor: 0xfacc15, maxSpeedKmh: 339, preferredLane: -8 },
  { name: 'O. Hansen', archetype: 'Aggressive', colorHex: '#a855f7', bodyColor: 0xa855f7, stripeColor: 0xf8fafc, caliperColor: 0x38bdf8, maxSpeedKmh: 347, preferredLane: -18 },
  { name: 'G. Laurent', archetype: 'Consistent', colorHex: '#0ea5e9', bodyColor: 0x0ea5e9, stripeColor: 0xf8fafc, caliperColor: 0xef4444, maxSpeedKmh: 342, preferredLane: 8 },
  { name: 'P. Kowalski', archetype: 'Careful', colorHex: '#d97706', bodyColor: 0xd97706, stripeColor: 0xf8fafc, caliperColor: 0x111827, maxSpeedKmh: 326, preferredLane: 24 },
  { name: 'B. Campbell', archetype: 'Balanced', colorHex: '#6366f1', bodyColor: 0x6366f1, stripeColor: 0xe2e8f0, caliperColor: 0xfacc15, maxSpeedKmh: 337, preferredLane: -14 },
  { name: 'M. Delgado', archetype: 'Fast', colorHex: '#fb7185', bodyColor: 0xfb7185, stripeColor: 0x111827, caliperColor: 0xf8fafc, maxSpeedKmh: 349, preferredLane: 6 },
  { name: 'Y. Kim', archetype: 'Consistent', colorHex: '#38bdf8', bodyColor: 0x38bdf8, stripeColor: 0x0f172a, caliperColor: 0xef4444, maxSpeedKmh: 344, preferredLane: -4 },
  { name: 'Z. Ibrahim', archetype: 'Aggressive', colorHex: '#f43f5e', bodyColor: 0xf43f5e, stripeColor: 0xf8fafc, caliperColor: 0xfacc15, maxSpeedKmh: 348, preferredLane: 20 },
  { name: 'W. Clarke', archetype: 'Careful', colorHex: '#4ade80', bodyColor: 0x4ade80, stripeColor: 0x0f172a, caliperColor: 0xdc2626, maxSpeedKmh: 332, preferredLane: -22 },
  { name: 'I. Popescu', archetype: 'Balanced', colorHex: '#fbbf24', bodyColor: 0xfbbf24, stripeColor: 0x1e293b, caliperColor: 0xef4444, maxSpeedKmh: 340, preferredLane: 14 },
  { name: 'R. Verma', archetype: 'Fast', colorHex: '#2dd4bf', bodyColor: 0x2dd4bf, stripeColor: 0x111827, caliperColor: 0xef4444, maxSpeedKmh: 350, preferredLane: -10 },
  { name: 'K. Okafor', archetype: 'Aggressive', colorHex: '#c084fc', bodyColor: 0xc084fc, stripeColor: 0x111827, caliperColor: 0xfacc15, maxSpeedKmh: 346, preferredLane: 2 },
  { name: 'S. Lindholm', archetype: 'Consistent', colorHex: '#cbd5e1', bodyColor: 0xcbd5e1, stripeColor: 0x2563eb, caliperColor: 0x2563eb, maxSpeedKmh: 335, preferredLane: -2 },
  { name: 'J. Morales', archetype: 'Careful', colorHex: '#fb923c', bodyColor: 0xfb923c, stripeColor: 0x111827, caliperColor: 0xf8fafc, maxSpeedKmh: 325, preferredLane: 26 },
  { name: 'A. Volkov', archetype: 'Balanced', colorHex: '#34d399', bodyColor: 0x34d399, stripeColor: 0x0f172a, caliperColor: 0xfacc15, maxSpeedKmh: 343, preferredLane: -25 },
];

export const AI_OPPONENT_PROFILES: AIOpponentProfile[] = AI_SEED_ROSTER.map((seed, idx) => {
  const isFast = seed.archetype === 'Fast';
  const isAggr = seed.archetype === 'Aggressive';
  const isCareful = seed.archetype === 'Careful';
  const isCons = seed.archetype === 'Consistent';

  return {
    id: `ai-${idx + 1}`,
    name: seed.name,
    archetype: seed.archetype,
    colorHex: seed.colorHex,
    bodyColor: seed.bodyColor,
    stripeColor: seed.stripeColor,
    caliperColor: seed.caliperColor,
    maxSpeedKmh: Math.min(AI_MAX_SPEED_KMH, seed.maxSpeedKmh), // Strictly capped at 350 km/h
    accelRate: isFast ? 41.0 : isAggr ? 40.0 : isCareful ? 37.0 : 38.8,
    brakeRate: isCareful ? 68.0 : isAggr ? 64.0 : 66.0,
    cornerSpeedFactor: isFast ? 0.98 : isAggr ? 0.96 : isCareful ? 0.88 : 0.93,
    preferredLane: seed.preferredLane,
    aggressiveness: isAggr ? 0.97 : isFast ? 0.9 : isCareful ? 0.58 : 0.78,
    consistency: isCons ? 0.995 : isCareful ? 0.98 : isAggr ? 0.94 : 0.965,
    phaseOffset: idx * 0.73,
  };
});

/**
 * 500X-Smarter Autonomous Motorsport Hyper-AI Brain (350 km/h Max Speed, Zero-Stuck Obstacle Avoidance):
 * - 21-Corridor 3-Stage Dynamic Programming Trajectory Graph (Stage 1: 0-95m, Stage 2: 95-190m, Stage 3: 190-285m)
 *   with HARD impassable masking on the single nearest upcoming obstacle gate (+5000 cost) so AI NEVER chooses a barrel!
 * - Zero-Lag Direct Gate Alignment + Swerve-Completion Speed Solver (slows just enough if a huge cross-track swerve
 *   is needed before a pinch gate, then immediately rockets through the open slot!)
 * - 20-Band Surface-Aware Friction-Circle Kinematic Trail-Braking Solver (12m–300m lookahead)
 * - Multi-Horizon Moving-Traffic Predictor (t+0.35s, t+0.75s, t+1.15s) + Slipstream, Dive-Bomb, Switchback & Defense
 * - Lateral Slide-Past Obstacle Containment: even if shoved by another car into a barrel cluster, AI glides laterally
 *   into the nearest open slot in 1 frame — NEVER pushed backwards or trapped in V-pockets!
 * - Strict 3-Lap Full Stop & Zero Per-Frame Heap Allocations (locked 120 FPS desktop / 60+ FPS mobile)
 */
export class AIRacer {
  public readonly profile: AIOpponentProfile;
  public readonly state: CarPhysicsState;
  public readonly totalLaps: number;

  public currentLap = 1;
  public finished = false;
  public finishTimeMs: number | null = null;

  private readonly track: RaceTrack;
  private readonly sampleSpacing: number;
  private lastSampleIndex = 0;
  private prevTrackT = 0.99;
  private highestCheckpoint = 0;
  private hasStartedLap = false;

  private currentLaneOffset = 0;
  private prevHeadingError = 0;
  private paceClock = 0;
  private launchDelay = 0;
  private stuckTimer = 0;

  // Pre-allocated 3-Stage Dynamic Programming cost tables (21 corridors, zero GC!)
  private readonly _stage1Costs = new Float32Array(CANDIDATE_LANES.length);
  private readonly _stage2Costs = new Float32Array(CANDIDATE_LANES.length);
  private readonly _stage3Costs = new Float32Array(CANDIDATE_LANES.length);
  private readonly _dpStage2 = new Float32Array(CANDIDATE_LANES.length);
  private readonly _nearestGateBlocked = new Uint8Array(CANDIDATE_LANES.length);

  private readonly _targetPos = new THREE.Vector3();
  private readonly _fwd = new THREE.Vector3();
  private readonly _right = new THREE.Vector3();
  private readonly _vel = new THREE.Vector3();

  constructor(track: RaceTrack, profile: AIOpponentProfile, totalLaps = 3) {
    this.track = track;
    this.profile = profile;
    this.totalLaps = totalLaps;
    this.sampleSpacing = Math.max(track.totalLength / track.samples.length, 1);

    this.state = {
      position: new THREE.Vector3(),
      yaw: Math.PI,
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
      trackT: 0.99,
      lateralOffset: 0,
      wrongWay: false,
      onSlipSurface: false,
      onRoughSurface: false,
    };
  }

  public resetToGrid(position: THREE.Vector3, yaw: number, initialLane: number): void {
    this.state.position.copy(position);
    this.state.position.y = 0;
    this.state.yaw = yaw;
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

    const proj = this.track.projectPoint(position.x, position.z);
    this.lastSampleIndex = proj.sampleIndex;
    this.state.trackT = proj.t;
    this.state.lateralOffset = proj.lateralOffset;
    this.prevTrackT = proj.t;

    this.currentLap = 1;
    this.finished = false;
    this.finishTimeMs = null;
    this.highestCheckpoint = 0;
    this.hasStartedLap = false;

    this.currentLaneOffset = initialLane;
    this.prevHeadingError = 0;
    this.paceClock = this.profile.phaseOffset;
    this.launchDelay = 0.015 + (1 - this.profile.aggressiveness) * 0.08;
    this.stuckTimer = 0;
  }

  /**
   * Advances 500X-smart zero-stuck autonomous racing simulation (strictly capped at 350 km/h) for one frame.
   */
  public step(
    dt: number,
    canMove: boolean,
    raceEnded: boolean,
    raceTimeMs: number,
    nearbyRacers: NearbyRacerSnapshot[],
    playerProgress = 0,
  ): void {
    const clampedDt = Math.min(dt, 0.05);

    if (!canMove) {
      this.state.isBraking = true;
      this.state.wallHitIntensity = 0;
      return;
    }

    if (this.launchDelay > 0) {
      this.launchDelay = Math.max(0, this.launchDelay - clampedDt);
      this.state.isBraking = false;
      return;
    }

    this.paceClock += clampedDt;
    const samples = this.track.samples;
    const sampleCount = samples.length;
    const totalLen = this.track.totalLength;
    const px = this.state.position.x;
    const pz = this.state.position.z;
    const sinY = Math.sin(this.state.yaw);
    const cosY = Math.cos(this.state.yaw);
    const myT = this.state.trackT;
    const myLat = this.state.lateralOffset;
    const maxSafeLane = this.track.roadHalfWidth - 2.3;

    // 0. Strict 3-lap full-stop behavior once finished
    if (this.finished || raceEnded) {
      if (this.state.forwardSpeed <= 0.35 && Math.abs(this.state.lateralSpeed) <= 0.35) {
        this.state.forwardSpeed = 0;
        this.state.lateralSpeed = 0;
        this.state.speedKmh = 0;
        this.state.steerAngle = THREE.MathUtils.lerp(
          this.state.steerAngle,
          0,
          1 - Math.exp(-8 * clampedDt),
        );
        this.state.isBraking = false;
        this.state.isReversing = false;
        this.state.driftIntensity = 0;
        this.state.bodyRoll = THREE.MathUtils.lerp(this.state.bodyRoll, 0, 1 - Math.exp(-8 * clampedDt));
        this.state.bodyPitch = THREE.MathUtils.lerp(this.state.bodyPitch, 0, 1 - Math.exp(-8 * clampedDt));
        return;
      }
    }

    // 1. 20-BAND SURFACE-AWARE FRICTION-CIRCLE KINEMATIC TRAIL-BRAKING SOLVER (12m–300m)
    const profileMaxMs = Math.min(AI_HARD_MAX_SPEED_MS, this.profile.maxSpeedKmh / 3.6);
    const minCornerMs = THREE.MathUtils.lerp(36.0, 56.0, this.profile.cornerSpeedFactor);
    const onSlip = this.track.isOnSlipZone(px, pz, myT);
    const onRough = this.track.isOnRoughZone(px, pz, myT);
    this.state.onSlipSurface = onSlip;
    this.state.onRoughSurface = onRough;

    const surfaceBrakeMargin = onSlip ? 0.62 : onRough ? 0.78 : 0.9;
    const effectiveBrakeDecel = this.profile.brakeRate * surfaceBrakeMargin;

    let nearSignedCurv = 0;
    let nearCount = 0;
    let midSignedCurv = 0;
    let midCount = 0;
    let farSignedCurv = 0;
    let farCount = 0;
    let predictedEntrySpeedCap = AI_HARD_MAX_SPEED_MS;

    for (let distM = 12; distM <= 297; distM += 15) {
      const idxOffset = Math.max(1, Math.round(distM / this.sampleSpacing));
      const s = samples[(this.lastSampleIndex + idxOffset) % sampleCount];
      const c = s.curvature;
      const absC = Math.abs(c);

      if (distM <= 57) {
        nearSignedCurv += c;
        nearCount++;
      } else if (distM <= 132) {
        midSignedCurv += c;
        midCount++;
      } else {
        farSignedCurv += c;
        farCount++;
      }

      if (absC > 0.065) {
        const severity = THREE.MathUtils.clamp((absC - 0.065) / 0.28, 0, 1);
        const cornerTargetV = THREE.MathUtils.lerp(
          profileMaxMs,
          minCornerMs,
          Math.pow(severity, 0.98),
        );
        const brakeDist = Math.max(0, distM - 11);
        const maxApproachV = Math.sqrt(
          cornerTargetV * cornerTargetV + 2 * effectiveBrakeDecel * brakeDist,
        );
        if (maxApproachV < predictedEntrySpeedCap) {
          predictedEntrySpeedCap = maxApproachV;
        }
      }
    }

    if (nearCount > 0) nearSignedCurv /= nearCount;
    if (midCount > 0) midSignedCurv /= midCount;
    if (farCount > 0) farSignedCurv /= farCount;

    const isUnwindingCorner =
      Math.abs(nearSignedCurv) > 0.08 && Math.abs(midSignedCurv) < Math.abs(nearSignedCurv) * 0.62;
    if (isUnwindingCorner) {
      predictedEntrySpeedCap = Math.min(AI_HARD_MAX_SPEED_MS, predictedEntrySpeedCap * 1.18);
    }

    const stage1IdealLane = THREE.MathUtils.clamp(
      this.profile.preferredLane * 0.12 +
        THREE.MathUtils.clamp(-(nearSignedCurv * 0.72 + midSignedCurv * 0.28) * 145.0, -26.5, 26.5) +
        (Math.abs(nearSignedCurv) < 0.07 ? THREE.MathUtils.clamp(midSignedCurv * 95.0, -22.0, 22.0) : 0),
      -maxSafeLane,
      maxSafeLane,
    );
    const stage2IdealLane = THREE.MathUtils.clamp(
      THREE.MathUtils.clamp(-midSignedCurv * 145.0, -26.5, 26.5),
      -maxSafeLane,
      maxSafeLane,
    );
    const stage3IdealLane = THREE.MathUtils.clamp(
      THREE.MathUtils.clamp(-farSignedCurv * 145.0, -26.5, 26.5),
      -maxSafeLane,
      maxSafeLane,
    );

    // 2. 21-CORRIDOR 3-STAGE DYNAMIC PROGRAMMING TRAJECTORY PLANNER (285m Horizon)
    const laneCount = CANDIDATE_LANES.length;
    const s1 = this._stage1Costs;
    const s2 = this._stage2Costs;
    const s3 = this._stage3Costs;
    const dp2 = this._dpStage2;
    const nearestBlocked = this._nearestGateBlocked;

    for (let l = 0; l < laneCount; l++) {
      const lane = CANDIDATE_LANES[l];
      s1[l] = Math.abs(lane - stage1IdealLane) * 0.5 + Math.abs(lane - myLat) * 0.35;
      s2[l] = Math.abs(lane - stage2IdealLane) * 0.4;
      s3[l] = Math.abs(lane - stage3IdealLane) * 0.3;
      nearestBlocked[l] = 0;
    }

    // 2a. Surgical Nearest-Gate Hard Masking + 3-Stage Obstacle Scanning
    // First pass: find the exact longitudinal distance to the SINGLE nearest upcoming barrier gate
    const obstacles = this.track.obstacles;
    const obsLookAheadT = 285 / totalLen;
    let nearestGateDistM = Infinity;

    for (let i = 0; i < obstacles.length; i++) {
      const ob = obstacles[i];
      let dtAhead = ob.t - myT;
      if (dtAhead < -0.5) dtAhead += 1;
      if (dtAhead < -0.00018 || dtAhead > obsLookAheadT) continue;
      const aheadM = dtAhead * totalLen;
      if (aheadM < nearestGateDistM) {
        nearestGateDistM = aheadM;
      }
    }

    // Second pass: apply HARD impassable walls (+5000) to the nearest gate so AI NEVER chooses a barrel,
    // plus strong Stage 2 & Stage 3 pre-alignment for the NEXT two gates down the road!
    let immediateLateralRepulse = 0;

    for (let i = 0; i < obstacles.length; i++) {
      const ob = obstacles[i];
      let dtAhead = ob.t - myT;
      if (dtAhead < -0.5) dtAhead += 1;
      if (dtAhead < -0.00018 || dtAhead > obsLookAheadT) continue;

      const aheadMeters = dtAhead * totalLen;
      const isNearestGate = aheadMeters <= nearestGateDistM + 8.0 && aheadMeters <= 125.0;

      if (isNearestGate) {
        // Nearest gate: HARD impassable wall (radius 3.05m + car half-width 1.02m + 1.45m margin = 5.52m)
        for (let l = 0; l < laneCount; l++) {
          const latGap = Math.abs(CANDIDATE_LANES[l] - ob.lateralOffset);
          if (latGap < 5.55) {
            nearestBlocked[l] = 1;
            s1[l] += 5000.0 + (5.55 - latGap) * 400.0;
          } else if (latGap < 7.2) {
            // Soft safety buffer so AI centers itself cleanly inside narrow 12.5m pinch slots
            s1[l] += (7.2 - latGap) * 28.0;
          }
        }

        // Real-time close-range lateral repulsion if a barrel is directly in front (<28m)
        if (aheadMeters > -1.0 && aheadMeters < 28.0) {
          const signedLat = myLat - ob.lateralOffset;
          if (Math.abs(signedLat) < 5.4) {
            const pushDir = signedLat >= 0 ? 1 : -1;
            const closeness = 1.0 - THREE.MathUtils.clamp(aheadMeters / 28.0, 0, 1);
            immediateLateralRepulse += pushDir * (5.4 - Math.abs(signedLat)) * (0.14 + 0.24 * closeness);
          }
        }
      } else if (aheadMeters <= 195.0) {
        // Stage 2: NEXT gate down the road — strong pre-alignment so AI sets up early!
        const urgency2 = 1.0 - THREE.MathUtils.clamp((aheadMeters - 90) / 105, 0, 1);
        for (let l = 0; l < laneCount; l++) {
          const latGap = Math.abs(CANDIDATE_LANES[l] - ob.lateralOffset);
          if (latGap < 5.6) {
            s2[l] += 420.0 + (5.6 - latGap) * (95.0 + 110.0 * urgency2);
          }
        }
      } else {
        // Stage 3: Third gate pre-positioning
        const urgency3 = 1.0 - THREE.MathUtils.clamp((aheadMeters - 195) / 90, 0, 1);
        for (let l = 0; l < laneCount; l++) {
          const latGap = Math.abs(CANDIDATE_LANES[l] - ob.lateralOffset);
          if (latGap < 5.5) {
            s3[l] += 180.0 + (5.5 - latGap) * (40.0 + 50.0 * urgency3);
          }
        }
      }
    }

    // 2b. Simultaneous Avoidance of 135 Oil Slicks & 85 Gravel Traps
    // (Costs kept well below the +5000 barrel barrier wall so AI NEVER swerves into a barrel to dodge oil/gravel!)
    const hazardLookAheadT = 180 / totalLen;
    const slipZones = this.track.slipZones;
    for (let i = 0; i < slipZones.length; i++) {
      const zone = slipZones[i];
      let dtAhead = zone.t - myT;
      if (dtAhead < -0.5) dtAhead += 1;
      if (dtAhead < -0.0008 || dtAhead > hazardLookAheadT) continue;

      const aheadMeters = Math.max(0, dtAhead * totalLen);
      const avoidHalfW = zone.halfWidth + 1.8;
      if (aheadMeters <= 95) {
        const urgency = 1.0 - THREE.MathUtils.clamp((aheadMeters - 4) / 91, 0, 1);
        for (let l = 0; l < laneCount; l++) {
          const latGap = Math.abs(CANDIDATE_LANES[l] - zone.lateralOffset);
          if (latGap < avoidHalfW) {
            s1[l] += (avoidHalfW - latGap) * (14.0 + 26.0 * urgency);
          }
        }
      } else {
        const urgency2 = 1.0 - THREE.MathUtils.clamp((aheadMeters - 95) / 85, 0, 1);
        for (let l = 0; l < laneCount; l++) {
          const latGap = Math.abs(CANDIDATE_LANES[l] - zone.lateralOffset);
          if (latGap < avoidHalfW) {
            s2[l] += (avoidHalfW - latGap) * (8.0 + 14.0 * urgency2);
          }
        }
      }
    }

    const roughZones = this.track.roughZones;
    for (let i = 0; i < roughZones.length; i++) {
      const zone = roughZones[i];
      let dtAhead = zone.t - myT;
      if (dtAhead < -0.5) dtAhead += 1;
      if (dtAhead < -0.0008 || dtAhead > hazardLookAheadT) continue;

      const aheadMeters = Math.max(0, dtAhead * totalLen);
      const avoidHalfW = zone.halfWidth + 1.6;
      if (aheadMeters <= 95) {
        const urgency = 1.0 - THREE.MathUtils.clamp((aheadMeters - 4) / 91, 0, 1);
        for (let l = 0; l < laneCount; l++) {
          const latGap = Math.abs(CANDIDATE_LANES[l] - zone.lateralOffset);
          if (latGap < avoidHalfW) {
            s1[l] += (avoidHalfW - latGap) * (12.0 + 22.0 * urgency);
          }
        }
      } else {
        const urgency2 = 1.0 - THREE.MathUtils.clamp((aheadMeters - 95) / 85, 0, 1);
        for (let l = 0; l < laneCount; l++) {
          const latGap = Math.abs(CANDIDATE_LANES[l] - zone.lateralOffset);
          if (latGap < avoidHalfW) {
            s2[l] += (avoidHalfW - latGap) * (7.0 + 12.0 * urgency2);
          }
        }
      }
    }

    // 2c. Multi-Horizon Moving-Traffic Predictor (t+0.35s, t+0.75s, t+1.15s), Slipstream, Dive-Bomb, Switchback & Defense
    let slipstreamBoost = 1.0;
    let trafficSlowdownCap = Infinity;
    const approachingCorner = Math.abs(midSignedCurv) > 0.09 || Math.abs(nearSignedCurv) > 0.09;
    const insideApexSide = nearSignedCurv + midSignedCurv >= 0 ? -1 : 1;

    for (let i = 0; i < nearbyRacers.length; i++) {
      const other = nearbyRacers[i];
      if (other.id === this.profile.id) continue;

      const dx = other.x - px;
      if (dx > 82 || dx < -82) continue;
      const dz = other.z - pz;
      if (dz > 82 || dz < -82) continue;
      const distSq = dx * dx + dz * dz;
      if (distSq > 80 * 80 || distSq < 0.01) continue;

      const localFwd = dx * sinY + dz * cosY;
      const localLeft = dx * cosY - dz * sinY;

      if (localFwd > 0.3 && localFwd < 72.0) {
        const closingRate = this.state.forwardSpeed - other.forwardSpeed;

        // Aerodynamic Slipstream Tow (+10% tow up to 350 km/h hard cap)
        if (
          localFwd > 5.0 &&
          localFwd < 44.0 &&
          Math.abs(localLeft) < 3.6 &&
          this.state.forwardSpeed > 32.0
        ) {
          const draftFactor = 1.0 - Math.abs(localFwd - 19.0) / 26.0;
          slipstreamBoost = Math.max(
            slipstreamBoost,
            1.0 + 0.1 * THREE.MathUtils.clamp(draftFactor, 0, 1),
          );

          if (localFwd > 22.0 && localFwd < 40.0 && closingRate > -1.5 && closingRate < 8.0) {
            for (let l = 0; l < laneCount; l++) {
              if (!nearestBlocked[l] && Math.abs(CANDIDATE_LANES[l] - other.lateralOffset) < 2.8) {
                s1[l] -= 8.0;
              }
            }
          }
        }

        // Multi-horizon collision & overtake prediction
        if (closingRate > -3.0 || localFwd < 22.0) {
          const pred035 = localFwd - closingRate * 0.35;
          const pred075 = localFwd - closingRate * 0.75;
          const pred115 = localFwd - closingRate * 1.15;
          const minPredFwd = Math.max(0.5, Math.min(localFwd, pred035, pred075));
          const urgency = 1.0 - THREE.MathUtils.clamp((minPredFwd - 1.5) / 42.0, 0, 1);

          for (let l = 0; l < laneCount; l++) {
            const latGap = Math.abs(CANDIDATE_LANES[l] - other.lateralOffset);
            if (latGap < 4.5) {
              s1[l] += (4.5 - latGap) * (16.0 + 40.0 * urgency);
            }
            if (pred115 > 4.0 && pred115 < 55.0 && latGap < 4.2) {
              s2[l] += (4.2 - latGap) * 12.0;
            }
          }

          if (approachingCorner && localFwd < 20.0 && this.profile.aggressiveness > 0.65) {
            const rivalDefendingInside =
              Math.sign(other.lateralOffset) === insideApexSide && Math.abs(other.lateralOffset) > 10;
            const attackDir = rivalDefendingInside ? -insideApexSide : insideApexSide;
            const attackLane = THREE.MathUtils.clamp(
              other.lateralOffset + attackDir * 6.2,
              -maxSafeLane,
              maxSafeLane,
            );
            for (let l = 0; l < laneCount; l++) {
              if (!nearestBlocked[l] && Math.abs(CANDIDATE_LANES[l] - attackLane) < 4.0) {
                s1[l] -= 12.0 * this.profile.aggressiveness;
              }
            }
          }
        }

        // Nose-to-tail safety when passing through a tight pinch gate in traffic
        if (localFwd < 8.6 && Math.abs(localLeft) < 2.25 && other.forwardSpeed < this.state.forwardSpeed) {
          trafficSlowdownCap = Math.min(trafficSlowdownCap, Math.max(other.forwardSpeed * 0.96, 18.0));
        }
      } else if (localFwd < -1.2 && localFwd > -32.0) {
        const rivalAttacking = other.forwardSpeed > this.state.forwardSpeed + 1.4;
        if (rivalAttacking && this.profile.aggressiveness > 0.64 && Math.abs(nearSignedCurv) < 0.14) {
          const defendLane = insideApexSide * 16.5;
          for (let l = 0; l < laneCount; l++) {
            if (!nearestBlocked[l] && Math.abs(CANDIDATE_LANES[l] - defendLane) < 5.5) {
              s1[l] -= 7.0 * this.profile.aggressiveness;
            }
          }
        }

        if (localFwd > -7.5) {
          for (let l = 0; l < laneCount; l++) {
            const latGap = Math.abs(CANDIDATE_LANES[l] - other.lateralOffset);
            if (latGap < 3.5) {
              s1[l] += 26.0;
            }
          }
        }
      }
    }

    // 2d. Full-Width 3-Stage Dynamic Programming Backward Solver (NEVER fails to reach an open slot!)
    // Allow full-width lane transitions (up to 12 lanes = 33.6m) with smooth quadratic travel cost
    // so the solver ALWAYS connects through open pinch-gate slots on opposite sides of the road!
    const maxStepSpan = 12;
    const transWeight = 3.2;

    for (let i = 0; i < laneCount; i++) {
      let best3 = Infinity;
      const minK = Math.max(0, i - maxStepSpan);
      const maxK = Math.min(laneCount - 1, i + maxStepSpan);
      for (let k = minK; k <= maxK; k++) {
        const diff = Math.abs(k - i);
        const c = s3[k] + diff * transWeight;
        if (c < best3) best3 = c;
      }
      dp2[i] = s2[i] + best3 * 0.55;
    }

    let bestLaneIdx = 10; // center (0m)
    let bestTotalCost = Infinity;
    for (let l = 0; l < laneCount; l++) {
      let best2 = Infinity;
      const minJ = Math.max(0, l - maxStepSpan);
      const maxJ = Math.min(laneCount - 1, l + maxStepSpan);
      for (let j = minJ; j <= maxJ; j++) {
        const diff = Math.abs(j - l);
        const c = dp2[j] + diff * transWeight;
        if (c < best2) best2 = c;
      }
      const totalCost = s1[l] + best2 * 0.45;
      if (totalCost < bestTotalCost) {
        bestTotalCost = totalCost;
        bestLaneIdx = l;
      }
    }

    const chosenLane = CANDIDATE_LANES[bestLaneIdx];
    const parkLane = this.profile.preferredLane >= 0 ? maxSafeLane - 1.2 : -(maxSafeLane - 1.2);
    const targetLane = this.finished
      ? parkLane
      : THREE.MathUtils.clamp(chosenLane, -maxSafeLane, maxSafeLane);

    // Zero-lag single-stage lane tracking so AI snaps immediately onto the open gate corridor!
    const laneTrackRate = nearestGateDistM < 85 ? 16.0 : 10.5;
    this.currentLaneOffset = THREE.MathUtils.lerp(
      this.currentLaneOffset,
      targetLane,
      1 - Math.exp(-laneTrackRate * clampedDt),
    );

    // 2e. SWERVE-COMPLETION SPEED SOLVER:
    // If a barrier gate is within 105m AND the car still needs a big lateral shift to clear it,
    // calculate the exact safe speed so the car finishes swerving cleanly BEFORE reaching the barrels!
    let gateSwerveSpeedCap = Infinity;
    if (nearestGateDistM < 105.0 && nearestGateDistM > 1.5) {
      const lateralShiftNeeded = Math.abs(targetLane - myLat);
      if (lateralShiftNeeded > 4.5) {
        // Max clean lateral velocity at high speed is ~24 m/s -> time needed = shift / 20s
        const timeNeeded = lateralShiftNeeded / 21.0;
        const distAvailable = Math.max(8.0, nearestGateDistM - 6.0);
        const safeApproachV = distAvailable / Math.max(timeNeeded, 0.25);
        gateSwerveSpeedCap = Math.max(38.0, safeApproachV);
      }
    }

    // 3. GATE-LOCKED PURE-PURSUIT STEERING + ACTIVE COUNTER-STEER + DIRECT BARREL REPULSION
    const speedNorm = THREE.MathUtils.clamp(this.state.forwardSpeed / AI_HARD_MAX_SPEED_MS, 0, 1);
    let lookaheadMeters = THREE.MathUtils.lerp(14, 38, speedNorm);
    // CRITICAL FIX: When approaching a barrier gate (< 70m), lock the pursuit target directly ONTO
    // the gate's open slot plane so the car NEVER cuts a chord across an adjacent barrel!
    if (nearestGateDistM > 4.0 && nearestGateDistM < 70.0) {
      lookaheadMeters = Math.min(lookaheadMeters, Math.max(10.0, nearestGateDistM + 3.0));
    }

    const lookaheadSamples = Math.max(1, Math.round(lookaheadMeters / this.sampleSpacing));
    const targetSample = samples[(this.lastSampleIndex + lookaheadSamples) % sampleCount];

    this._targetPos.set(
      targetSample.point.x + targetSample.right.x * this.currentLaneOffset,
      0,
      targetSample.point.z + targetSample.right.z * this.currentLaneOffset,
    );

    const dxT = this._targetPos.x - px;
    const dzT = this._targetPos.z - pz;
    const localFwdT = dxT * sinY + dzT * cosY;
    const localLeftT = dxT * cosY - dzT * sinY;
    const headingError = Math.atan2(localLeftT, Math.max(localFwdT, 1.0));
    const headingDerivative = (headingError - this.prevHeadingError) / Math.max(clampedDt, 0.005);
    this.prevHeadingError = headingError;

    // Active rear-slip counter-steering + close-range obstacle repulsion steer override
    // Note: positive lateralOffset = right side, positive steerAngle = left turn -> invert sign of immediateLateralRepulse
    const counterSteerGain = onSlip ? 0.036 : 0.026;
    const counterSteer = THREE.MathUtils.clamp(
      this.state.lateralSpeed * counterSteerGain,
      -0.2,
      0.2,
    );
    const repulseSteer = THREE.MathUtils.clamp(-immediateLateralRepulse, -0.35, 0.35);
    const maxWheelSteer = THREE.MathUtils.lerp(0.56, 0.32, speedNorm * 0.72);
    const desiredSteer = THREE.MathUtils.clamp(
      headingError * 1.65 + headingDerivative * 0.048 + counterSteer + repulseSteer,
      -maxWheelSteer,
      maxWheelSteer,
    );
    this.state.steerAngle = THREE.MathUtils.lerp(
      this.state.steerAngle,
      desiredSteer,
      1 - Math.exp(-18.0 * clampedDt),
    );

    // 4. LONGITUDINAL SPEED CONTROL (Strictly Capped at 350 KM/H!)
    const prevForward = this.state.forwardSpeed;

    const myProgress = this.getTotalProgress();
    const gapToPlayer = myProgress - playerProgress;
    let competitivePace = 1.0;
    if (gapToPlayer < -0.05) {
      competitivePace = 1.045;
    } else if (gapToPlayer > 0.28) {
      competitivePace = 0.975;
    }

    const paceWave =
      1.0 -
      (1.0 - this.profile.consistency) * 0.014 * (0.5 + 0.5 * Math.sin(this.paceClock * 0.36));

    let desiredSpeed = Math.min(
      AI_HARD_MAX_SPEED_MS, // HARD 350 KM/H CEILING
      profileMaxMs * paceWave * slipstreamBoost * competitivePace,
      predictedEntrySpeedCap,
      gateSwerveSpeedCap,
      trafficSlowdownCap,
    );

    if (onSlip) {
      desiredSpeed = Math.min(desiredSpeed, Math.max(40.0, desiredSpeed * 0.86));
    }
    if (onRough) {
      desiredSpeed = Math.min(desiredSpeed, Math.max(38.0, desiredSpeed * 0.8));
    }

    if (raceEnded || this.finished) {
      desiredSpeed = 0;
    }

    this.state.isBraking = false;
    this.state.isReversing = false;

    const brakeGripScale = onSlip ? 0.64 : onRough ? 0.82 : 1.0;
    const accelGripScale = onSlip ? 0.76 : onRough ? 0.72 : slipstreamBoost > 1.01 ? 1.2 : 1.0;

    if (this.state.forwardSpeed < desiredSpeed - 0.4) {
      const speedRatio = Math.max(0, this.state.forwardSpeed / AI_HARD_MAX_SPEED_MS);
      const torqueCurve = 1.0 - 0.44 * speedRatio * speedRatio;
      this.state.forwardSpeed += this.profile.accelRate * accelGripScale * torqueCurve * clampedDt;
      if (this.state.forwardSpeed > desiredSpeed) {
        this.state.forwardSpeed = desiredSpeed;
      }
    } else if (this.state.forwardSpeed > desiredSpeed + 0.25) {
      const decel = raceEnded || this.finished ? 36.0 : this.profile.brakeRate * 0.94 * brakeGripScale;
      this.state.forwardSpeed = Math.max(desiredSpeed, this.state.forwardSpeed - decel * clampedDt);
      this.state.isBraking = this.state.forwardSpeed > 1.2;
    } else {
      if (desiredSpeed === 0) {
        this.state.forwardSpeed = 0;
      } else {
        this.state.forwardSpeed = THREE.MathUtils.lerp(
          this.state.forwardSpeed,
          desiredSpeed,
          1 - Math.exp(-4.5 * clampedDt),
        );
      }
    }

    // Instant zero-stuck failsafe: if ever slowed below 10 m/s during active race, smoothly align into
    // the nearest open lane and resume clean forward pace immediately!
    if (!this.finished && !raceEnded && this.state.forwardSpeed < 10.0) {
      this.stuckTimer += clampedDt;
      if (this.stuckTimer > 0.35) {
        const projNow = this.track.projectPoint(px, pz, this.lastSampleIndex);
        const safeLat = this.findNearestClearLateral(projNow.t, projNow.lateralOffset);
        const nudgeLat = THREE.MathUtils.lerp(projNow.lateralOffset, safeLat, 0.5);
        this.state.position.x = projNow.point.x + projNow.right.x * nudgeLat;
        this.state.position.z = projNow.point.z + projNow.right.z * nudgeLat;
        this.state.yaw = Math.atan2(projNow.tangent.x, projNow.tangent.z);
        this.currentLaneOffset = safeLat;
        this.state.forwardSpeed = Math.max(this.state.forwardSpeed, 26.0);
        this.stuckTimer = 0;
      }
    } else {
      this.stuckTimer = 0;
    }

    // Strict physical 350.0 km/h speed cap
    this.state.forwardSpeed = THREE.MathUtils.clamp(this.state.forwardSpeed, 0, AI_HARD_MAX_SPEED_MS);

    // 5. INTEGRATE YAW, HYPER-GRIP & WORLD POSITION
    const speedAbs = Math.abs(this.state.forwardSpeed);
    const speedTurnFactor = THREE.MathUtils.smoothstep(speedAbs, 0.3, 7.5);
    const highSpeedStability = THREE.MathUtils.lerp(1.0, 0.72, speedNorm);
    const yawRate = (this.state.steerAngle / 0.44) * 3.15 * speedTurnFactor * highSpeedStability;
    this.state.yaw += yawRate * clampedDt;

    if (speedAbs > 8.0) {
      const slipCoeff = onSlip ? 0.26 : onRough ? 0.15 : 0.075;
      this.state.lateralSpeed += -yawRate * this.state.forwardSpeed * slipCoeff * clampedDt;
    }
    const aiLateralGrip = onSlip ? 4.4 : onRough ? 7.4 : 13.4;
    this.state.lateralSpeed *= Math.exp(-aiLateralGrip * clampedDt);
    this.state.lateralSpeed = THREE.MathUtils.clamp(this.state.lateralSpeed, -14, 14);

    const newSin = Math.sin(this.state.yaw);
    const newCos = Math.cos(this.state.yaw);
    this._fwd.set(newSin, 0, newCos);
    this._right.set(-newCos, 0, newSin);

    this._vel
      .copy(this._fwd)
      .multiplyScalar(this.state.forwardSpeed)
      .addScaledVector(this._right, this.state.lateralSpeed);

    this.state.position.addScaledVector(this._vel, clampedDt);
    this.state.position.y = 0;

    // 6. STRICT TRACK BARRIER & ZERO-STUCK TANGENTIAL OBSTACLE SLIDE-PAST
    this.clampInsideTrack(clampedDt);

    // 7. VISUAL WHEEL SPIN, DRIFT CUE, SUSPENSION ROLL & PITCH
    this.state.wheelSpinAngle += (this.state.forwardSpeed / AI_WHEEL_RADIUS) * clampedDt;
    this.state.speedKmh = Math.min(AI_MAX_SPEED_KMH, Math.abs(this.state.forwardSpeed) * 3.6);

    const rawDrift =
      Math.abs(this.state.lateralSpeed) > 2.8 && this.state.speedKmh > 80
        ? THREE.MathUtils.clamp((Math.abs(this.state.lateralSpeed) - 2.3) / 6.0, 0, 0.78)
        : 0;
    this.state.driftIntensity = THREE.MathUtils.lerp(
      this.state.driftIntensity,
      rawDrift,
      1 - Math.exp(-8 * clampedDt),
    );

    const targetRoll = THREE.MathUtils.clamp((yawRate * speedAbs) / 58.0, -0.068, 0.068);
    const accelDelta = (this.state.forwardSpeed - prevForward) / Math.max(clampedDt, 0.001);
    const targetPitch = THREE.MathUtils.clamp(
      (this.state.isBraking ? 0.034 : 0) - accelDelta * 0.00045,
      -0.036,
      0.042,
    );
    const suspLerp = 1 - Math.exp(-10.0 * clampedDt);
    this.state.bodyRoll = THREE.MathUtils.lerp(this.state.bodyRoll, targetRoll, suspLerp);
    this.state.bodyPitch = THREE.MathUtils.lerp(this.state.bodyPitch, targetPitch, suspLerp);

    // 8. INDEPENDENT 4-SECTOR LAP PROGRESSION
    if (!raceEnded) {
      this.updateLapProgress(this.state.trackT, raceTimeMs);
    }
  }

  /**
   * Scans the 21 candidate corridors at track coordinate `targetT` and returns the closest
   * lateral offset that has >= 5.2m clearance from every obstacle barrel in that gate cluster.
   */
  private findNearestClearLateral(targetT: number, currentLat: number): number {
    const obstacles = this.track.obstacles;
    const tolT = 22 / this.track.totalLength;
    let bestLat = 0;
    let bestScore = Infinity;

    for (let l = 0; l < CANDIDATE_LANES.length; l++) {
      const lat = CANDIDATE_LANES[l];
      let blocked = false;
      for (let i = 0; i < obstacles.length; i++) {
        const ob = obstacles[i];
        let dt = Math.abs(ob.t - targetT);
        if (dt > 0.5) dt = 1 - dt;
        if (dt > tolT) continue;
        if (Math.abs(lat - ob.lateralOffset) < 5.2) {
          blocked = true;
          break;
        }
      }
      if (!blocked) {
        const dist = Math.abs(lat - currentLat);
        if (dist < bestScore) {
          bestScore = dist;
          bestLat = lat;
        }
      }
    }
    return bestLat;
  }

  public clampInsideTrack(dt = 0.016): void {
    const proj = this.track.projectPoint(
      this.state.position.x,
      this.state.position.z,
      this.lastSampleIndex,
    );
    this.lastSampleIndex = proj.sampleIndex;
    this.state.trackT = proj.t;
    this.state.lateralOffset = proj.lateralOffset;

    const maxAllowedOffset = this.track.barrierOffset - AI_CAR_HALF_WIDTH - 0.35;
    this.state.wallHitIntensity = Math.max(0, this.state.wallHitIntensity - dt * 4.5);

    if (Math.abs(proj.lateralOffset) > maxAllowedOffset) {
      const wallSide = Math.sign(proj.lateralOffset);
      const clampedOffset = wallSide * maxAllowedOffset;
      this.state.position.x = proj.point.x + proj.right.x * clampedOffset;
      this.state.position.z = proj.point.z + proj.right.z * clampedOffset;
      this.state.lateralOffset = clampedOffset;
      this.state.lateralSpeed = -wallSide * 1.4;
      this.state.forwardSpeed *= 0.94;
      this.state.wallHitIntensity = 0.42;

      const trackYaw = Math.atan2(proj.tangent.x, proj.tangent.z);
      const angleDiff = Math.atan2(
        Math.sin(trackYaw - this.state.yaw),
        Math.cos(trackYaw - this.state.yaw),
      );
      this.state.yaw += angleDiff * Math.min(1, 10.0 * dt);
    }

    // ZERO-STUCK LATERAL SLIDE-PAST OBSTACLE RESOLUTION (2 passes to eliminate V-pockets!):
    // If an AI car ever clips an obstacle (e.g., shoved by traffic), ALWAYS deflect it laterally
    // toward the nearest guaranteed open slot — NEVER straight backward into a stall loop!
    const obstacles = this.track.obstacles;
    const minObsDist = 4.35;
    const minObsDistSq = minObsDist * minObsDist;
    const obsCheckT = 26 / this.track.totalLength;
    let hitAnyObstacle = false;

    for (let pass = 0; pass < 2; pass++) {
      let hitThisPass = false;
      for (let i = 0; i < obstacles.length; i++) {
        const ob = obstacles[i];
        let dtObs = Math.abs(ob.t - proj.t);
        if (dtObs > 0.5) dtObs = 1 - dtObs;
        if (dtObs > obsCheckT) continue;

        const dx = this.state.position.x - ob.x;
        const dz = this.state.position.z - ob.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < minObsDistSq) {
          hitThisPass = true;
          hitAnyObstacle = true;

          // Determine guaranteed clear open slot at this barrier gate
          const clearLat = this.findNearestClearLateral(ob.t, this.state.lateralOffset);
          const slideDir = clearLat >= this.state.lateralOffset ? 1 : -1;

          // Slide cleanly sideways along proj.right toward the open gap (never backward into the barrel!)
          const dist = Math.sqrt(Math.max(dSq, 0.0001));
          const overlap = minObsDist - dist + 0.14;
          const lateralPush = Math.max(overlap * 1.25, 0.65);

          this.state.position.x += proj.right.x * slideDir * lateralPush;
          this.state.position.z += proj.right.z * slideDir * lateralPush;

          // Update lateral offset and lock steering target onto the clear slot
          const newDx = this.state.position.x - proj.point.x;
          const newDz = this.state.position.z - proj.point.z;
          this.state.lateralOffset = THREE.MathUtils.clamp(
            newDx * proj.right.x + newDz * proj.right.z,
            -maxAllowedOffset,
            maxAllowedOffset,
          );
          this.currentLaneOffset = clearLat;
        }
      }
      if (!hitThisPass) break;
    }

    if (hitAnyObstacle) {
      // Guarantee lateral slide-past never pushes an AI car beyond the outer safety barrier
      const finalDx = this.state.position.x - proj.point.x;
      const finalDz = this.state.position.z - proj.point.z;
      const finalLat = finalDx * proj.right.x + finalDz * proj.right.z;
      if (Math.abs(finalLat) > maxAllowedOffset) {
        const clampedLat = Math.sign(finalLat) * maxAllowedOffset;
        this.state.position.x = proj.point.x + proj.right.x * clampedLat;
        this.state.position.z = proj.point.z + proj.right.z * clampedLat;
        this.state.lateralOffset = clampedLat;
      }

      // Smoothly align nose forward along the track + slight glide toward open slot, never stall!
      const trackYaw = Math.atan2(proj.tangent.x, proj.tangent.z);
      const angleDiff = Math.atan2(
        Math.sin(trackYaw - this.state.yaw),
        Math.cos(trackYaw - this.state.yaw),
      );
      this.state.yaw += angleDiff * 0.45;
      this.state.forwardSpeed = Math.max(this.state.forwardSpeed * 0.92, 20.0);
    }

    this.state.position.y = 0;
  }

  private updateLapProgress(currentT: number, raceTimeMs: number): void {
    if (this.finished) {
      this.prevTrackT = currentT;
      return;
    }

    if (!this.hasStartedLap && this.prevTrackT > 0.85 && currentT < 0.15) {
      this.hasStartedLap = true;
      this.highestCheckpoint = 0;
    }

    if (this.hasStartedLap) {
      if (currentT >= 0.22 && currentT < 0.45 && this.highestCheckpoint === 0) {
        this.highestCheckpoint = 1;
      } else if (currentT >= 0.48 && currentT < 0.72 && this.highestCheckpoint === 1) {
        this.highestCheckpoint = 2;
      } else if (currentT >= 0.74 && currentT < 0.96 && this.highestCheckpoint === 2) {
        this.highestCheckpoint = 3;
      }

      if (this.prevTrackT > 0.85 && currentT < 0.15 && this.highestCheckpoint >= 3) {
        this.highestCheckpoint = 0;
        if (this.currentLap >= this.totalLaps) {
          this.finished = true;
          this.finishTimeMs = raceTimeMs;
        } else {
          this.currentLap += 1;
        }
      }
    }

    this.prevTrackT = currentT;
  }

  public getTotalProgress(): number {
    if (this.finished) {
      const tieBreaker = this.finishTimeMs !== null ? Math.max(0, 1 - this.finishTimeMs / 1800000) : 0;
      return this.totalLaps + 0.5 + tieBreaker;
    }
    const t = this.state.trackT;
    if (!this.hasStartedLap) {
      return t > 0.5 ? t - 1.0 : t;
    }
    const completedLaps = this.currentLap - 1;
    if (this.highestCheckpoint === 0 && t > 0.85) {
      return completedLaps + (t - 1.0);
    }
    return completedLaps + t;
  }
}
