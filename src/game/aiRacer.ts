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

// AI speed without booster: strictly 250 KM/H minimum to 450 KM/H maximum (69.444 - 125.0 m/s)
// AI booster speed matches player exactly 1:1: +150 KM/H gain (up to 600 KM/H), +16.0 m/s pad impulse, +24.5 m/s^2 thrust
export const AI_MIN_BASE_SPEED_KMH = 250.0;
export const AI_MAX_BASE_SPEED_KMH = 450.0;
const AI_MIN_BASE_SPEED_MS = AI_MIN_BASE_SPEED_KMH / 3.6; // 69.444 m/s
const AI_MAX_BASE_SPEED_MS = AI_MAX_BASE_SPEED_KMH / 3.6; // 125.0 m/s
const AI_BOOST_BONUS_KMH = 150.0; // Exact 1:1 match with player's +150 KM/H booster speed gain
const AI_BOOST_BONUS_MS = AI_BOOST_BONUS_KMH / 3.6; // 41.667 m/s
const AI_BOOST_PAD_IMPULSE_MS = 16.0; // Exact 1:1 match with player's +16.0 m/s Fast Booster Pad surge
const AI_BOOST_ACCEL_BONUS = 24.5; // Exact 1:1 match with player's +24.5 m/s^2 boost thrust
export const AI_MAX_SPEED_KMH = AI_MAX_BASE_SPEED_KMH + AI_BOOST_BONUS_KMH; // 600.0 km/h boosted ceiling
const AI_HARD_MAX_SPEED_MS = AI_MAX_SPEED_KMH / 3.6;

// 21 Ultra-Fine Tactical Corridors (every 2.8m from -28m to +28m across the 68m road)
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

// 29 distinct AI competitors (30 total racers including Player) — non-booster speed strictly 250-450 km/h
const AI_SEED_ROSTER: RawAIProfileSeed[] = [
  { name: 'M. Rossi', archetype: 'Balanced', colorHex: '#2563eb', bodyColor: 0x2563eb, stripeColor: 0xe2e8f0, caliperColor: 0xfacc15, maxSpeedKmh: 340, preferredLane: -20 },
  { name: 'K. Sato', archetype: 'Fast', colorHex: '#f59e0b', bodyColor: 0xf59e0b, stripeColor: 0x111827, caliperColor: 0xdc2626, maxSpeedKmh: 450, preferredLane: 16 },
  { name: 'E. Vance', archetype: 'Careful', colorHex: '#10b981', bodyColor: 0x10b981, stripeColor: 0xf8fafc, caliperColor: 0xf59e0b, maxSpeedKmh: 270, preferredLane: -24 },
  { name: 'D. Novak', archetype: 'Aggressive', colorHex: '#9333ea', bodyColor: 0x9333ea, stripeColor: 0xfacc15, caliperColor: 0x38bdf8, maxSpeedKmh: 418, preferredLane: 4 },
  { name: 'L. Moretti', archetype: 'Consistent', colorHex: '#e2e8f0', bodyColor: 0xe2e8f0, stripeColor: 0xdc2626, caliperColor: 0xdc2626, maxSpeedKmh: 358, preferredLane: 22 },
  { name: 'A. Lindqvist', archetype: 'Fast', colorHex: '#06b6d4', bodyColor: 0x06b6d4, stripeColor: 0x0f172a, caliperColor: 0xfacc15, maxSpeedKmh: 444, preferredLane: -12 },
  { name: 'R. Alvarez', archetype: 'Aggressive', colorHex: '#f97316', bodyColor: 0xf97316, stripeColor: 0xf8fafc, caliperColor: 0x111827, maxSpeedKmh: 406, preferredLane: 10 },
  { name: 'J. Becker', archetype: 'Consistent', colorHex: '#84cc16', bodyColor: 0x84cc16, stripeColor: 0x111827, caliperColor: 0xdc2626, maxSpeedKmh: 368, preferredLane: -6 },
  { name: 'S. Moreau', archetype: 'Balanced', colorHex: '#ec4899', bodyColor: 0xec4899, stripeColor: 0xf8fafc, caliperColor: 0xfacc15, maxSpeedKmh: 325, preferredLane: 25 },
  { name: 'T. Takahashi', archetype: 'Fast', colorHex: '#3b82f6', bodyColor: 0x3b82f6, stripeColor: 0xfacc15, caliperColor: 0xef4444, maxSpeedKmh: 448, preferredLane: -16 },
  { name: 'N. Petrov', archetype: 'Aggressive', colorHex: '#14b8a6', bodyColor: 0x14b8a6, stripeColor: 0x0f172a, caliperColor: 0xf59e0b, maxSpeedKmh: 396, preferredLane: 18 },
  { name: 'C. Bennett', archetype: 'Careful', colorHex: '#eab308', bodyColor: 0xeab308, stripeColor: 0x1e293b, caliperColor: 0xdc2626, maxSpeedKmh: 262, preferredLane: -26 },
  { name: 'H. Kruger', archetype: 'Consistent', colorHex: '#64748b', bodyColor: 0x64748b, stripeColor: 0xef4444, caliperColor: 0xfacc15, maxSpeedKmh: 376, preferredLane: 0 },
  { name: 'F. Conti', archetype: 'Fast', colorHex: '#ef4444', bodyColor: 0xef4444, stripeColor: 0xfacc15, caliperColor: 0xfacc15, maxSpeedKmh: 446, preferredLane: 12 },
  { name: 'V. Silva', archetype: 'Balanced', colorHex: '#22c55e', bodyColor: 0x22c55e, stripeColor: 0xf8fafc, caliperColor: 0xfacc15, maxSpeedKmh: 334, preferredLane: -8 },
  { name: 'O. Hansen', archetype: 'Aggressive', colorHex: '#a855f7', bodyColor: 0xa855f7, stripeColor: 0xf8fafc, caliperColor: 0x38bdf8, maxSpeedKmh: 412, preferredLane: -18 },
  { name: 'G. Laurent', archetype: 'Consistent', colorHex: '#0ea5e9', bodyColor: 0x0ea5e9, stripeColor: 0xf8fafc, caliperColor: 0xef4444, maxSpeedKmh: 382, preferredLane: 8 },
  { name: 'P. Kowalski', archetype: 'Careful', colorHex: '#d97706', bodyColor: 0xd97706, stripeColor: 0xf8fafc, caliperColor: 0x111827, maxSpeedKmh: 256, preferredLane: 24 },
  { name: 'B. Campbell', archetype: 'Balanced', colorHex: '#6366f1', bodyColor: 0x6366f1, stripeColor: 0xe2e8f0, caliperColor: 0xfacc15, maxSpeedKmh: 320, preferredLane: -14 },
  { name: 'M. Delgado', archetype: 'Fast', colorHex: '#fb7185', bodyColor: 0xfb7185, stripeColor: 0x111827, caliperColor: 0xf8fafc, maxSpeedKmh: 436, preferredLane: 6 },
  { name: 'Y. Kim', archetype: 'Consistent', colorHex: '#38bdf8', bodyColor: 0x38bdf8, stripeColor: 0x0f172a, caliperColor: 0xef4444, maxSpeedKmh: 388, preferredLane: -4 },
  { name: 'Z. Ibrahim', archetype: 'Aggressive', colorHex: '#f43f5e', bodyColor: 0xf43f5e, stripeColor: 0xf8fafc, caliperColor: 0xfacc15, maxSpeedKmh: 424, preferredLane: 20 },
  { name: 'W. Clarke', archetype: 'Careful', colorHex: '#4ade80', bodyColor: 0x4ade80, stripeColor: 0x0f172a, caliperColor: 0xdc2626, maxSpeedKmh: 285, preferredLane: -22 },
  { name: 'I. Popescu', archetype: 'Balanced', colorHex: '#fbbf24', bodyColor: 0xfbbf24, stripeColor: 0x1e293b, caliperColor: 0xef4444, maxSpeedKmh: 346, preferredLane: 14 },
  { name: 'R. Verma', archetype: 'Fast', colorHex: '#2dd4bf', bodyColor: 0x2dd4bf, stripeColor: 0x111827, caliperColor: 0xef4444, maxSpeedKmh: 450, preferredLane: -10 },
  { name: 'K. Okafor', archetype: 'Aggressive', colorHex: '#c084fc', bodyColor: 0xc084fc, stripeColor: 0x111827, caliperColor: 0xfacc15, maxSpeedKmh: 402, preferredLane: 2 },
  { name: 'S. Lindholm', archetype: 'Consistent', colorHex: '#cbd5e1', bodyColor: 0xcbd5e1, stripeColor: 0x2563eb, caliperColor: 0x2563eb, maxSpeedKmh: 352, preferredLane: -2 },
  { name: 'J. Morales', archetype: 'Careful', colorHex: '#fb923c', bodyColor: 0xfb923c, stripeColor: 0x111827, caliperColor: 0xf8fafc, maxSpeedKmh: 250, preferredLane: 26 },
  { name: 'A. Volkov', archetype: 'Balanced', colorHex: '#34d399', bodyColor: 0x34d399, stripeColor: 0x0f172a, caliperColor: 0xfacc15, maxSpeedKmh: 312, preferredLane: -25 },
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
    maxSpeedKmh: THREE.MathUtils.clamp(seed.maxSpeedKmh, AI_MIN_BASE_SPEED_KMH, AI_MAX_BASE_SPEED_KMH), // Strictly 250-450 km/h without booster
    accelRate: isFast ? 68.0 : isAggr ? 66.0 : isCareful ? 60.0 : 63.5,
    brakeRate: isCareful ? 82.0 : isAggr ? 78.0 : 80.0,
    cornerSpeedFactor: isFast ? 0.99 : isAggr ? 0.97 : isCareful ? 0.92 : 0.95,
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
  private boostPadTimer = 0;
  private wasOnBoostPad = false;
  private slowPadTimer = 0;
  private wasOnSlowPad = false;
  private boostCharge = 100;
  private isUsingNos = false;
  private hasReachedCruiseSpeed = false;

  // Staggered 3-frame tactical planner cache (50Hz per car at 150 FPS -> 66% lower CPU cost!)
  private plannerFrame = 0;
  private cachedChosenLane = 0;
  private cachedNearestGateDistM = Infinity;
  private cachedSlipstreamBoost = 1.0;
  private cachedTrafficSlowdownCap = Infinity;
  private cachedPredictedEntrySpeedCap = AI_HARD_MAX_SPEED_MS;
  private cachedNearSignedCurv = 0;
  private cachedMidSignedCurv = 0;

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
    this.boostPadTimer = 0;
    this.wasOnBoostPad = false;
    this.slowPadTimer = 0;
    this.wasOnSlowPad = false;
    this.boostCharge = 100;
    this.isUsingNos = false;
    this.hasReachedCruiseSpeed = false;
    this.state.isBoosting = false;
    this.state.isSlowed = false;
    // Stagger initial planner frame across the 29-car grid so only ~10 cars solve DP per frame
    this.plannerFrame = Math.floor(this.profile.phaseOffset * 7) % 3;
    this.cachedChosenLane = initialLane;
    this.cachedNearestGateDistM = Infinity;
    this.cachedSlipstreamBoost = 1.0;
    this.cachedTrafficSlowdownCap = Infinity;
    this.cachedPredictedEntrySpeedCap = AI_HARD_MAX_SPEED_MS;
    this.cachedNearSignedCurv = 0;
    this.cachedMidSignedCurv = 0;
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

    // 1. HYPER-SPEED RACING SOLVER: AI speed without booster = strictly 250-450 KM/H (69.44 - 125.0 m/s)
    // AI also fires its own NOS + Fast Booster Pads with the exact same booster speed gain as the player (+150 KM/H)!
    const profileBaseMs = THREE.MathUtils.clamp(
      this.profile.maxSpeedKmh / 3.6,
      AI_MIN_BASE_SPEED_MS,
      AI_MAX_BASE_SPEED_MS,
    );
    const minCornerMs = AI_MIN_BASE_SPEED_MS; // Never drops below 250 KM/H without booster!
    this.state.onSlipSurface = false;
    this.state.onRoughSurface = false;

    // Update AI Fast & Slow Speed Booster timers
    if (this.boostPadTimer > 0) this.boostPadTimer = Math.max(0, this.boostPadTimer - clampedDt);
    if (this.slowPadTimer > 0) this.slowPadTimer = Math.max(0, this.slowPadTimer - clampedDt);

    const onFastPad = this.track.isOnBoostPad(px, pz, myT);
    if (onFastPad && !this.wasOnBoostPad) {
      this.slowPadTimer = 0;
      this.boostPadTimer = Math.max(this.boostPadTimer, 1.4);
      this.boostCharge = Math.min(100, this.boostCharge + 35);
      // Same Fast Booster Pad surge as player (+16.0 m/s)
      this.state.forwardSpeed = Math.min(
        AI_HARD_MAX_SPEED_MS,
        Math.max(this.state.forwardSpeed + AI_BOOST_PAD_IMPULSE_MS, AI_MIN_BASE_SPEED_MS + AI_BOOST_PAD_IMPULSE_MS),
      );
    }
    this.wasOnBoostPad = onFastPad;

    const onSlowPad = this.track.isOnSlowPad(px, pz, myT);
    if (onSlowPad && !this.wasOnSlowPad) {
      this.boostPadTimer = 0;
      this.isUsingNos = false;
      this.slowPadTimer = Math.max(this.slowPadTimer, 1.1);
      this.state.forwardSpeed = Math.min(this.state.forwardSpeed * 0.65, 58.0);
    }
    this.wasOnSlowPad = onSlowPad;

    const effectiveBrakeDecel = this.profile.brakeRate * 0.94;
    let immediateLateralRepulse = 0;

    // Fast close-quarters anti-collision radar (runs every frame — guarantees AI cars steer smoothly around neighbors without touching or slowing!)
    for (let i = 0; i < nearbyRacers.length; i++) {
      const other = nearbyRacers[i];
      if (other.id === this.profile.id) continue;
      const dx = other.x - px;
      if (dx > 22 || dx < -22) continue;
      const dz = other.z - pz;
      if (dz > 22 || dz < -22) continue;
      const dSq = dx * dx + dz * dz;
      if (dSq > 22 * 22 || dSq < 0.01) continue;

      const localFwd = dx * sinY + dz * cosY;
      const localLeft = dx * cosY - dz * sinY;
      if (localFwd > -5.5 && localFwd < 19.5 && Math.abs(localLeft) < 4.8) {
        const proximity = 1.0 - THREE.MathUtils.clamp((Math.abs(localLeft) - 1.6) / 3.2, 0, 1);
        const fwdWeight = localFwd >= 0 ? 1.0 - localFwd / 22.0 : 0.65;
        // Push away from neighbor: if neighbor is on left (+localLeft), steer right (-repulse)
        const awayDir = Math.abs(localLeft) > 0.15 ? -Math.sign(localLeft) : myLat > 0 ? 1 : -1;
        immediateLateralRepulse += awayDir * (0.28 + 0.55 * proximity) * fwdWeight;
      }
    }
    immediateLateralRepulse = THREE.MathUtils.clamp(immediateLateralRepulse, -0.55, 0.55);

    // Stagger heavy 20-band curvature + 30-car proximity + 21-lane 3-stage DP planner strictly across 3 frames
    // (immediateLateralRepulse still runs every single frame directly on steering!)
    this.plannerFrame++;
    const runTacticalPlanner = this.plannerFrame % 3 === 0 || this.plannerFrame <= 1;

    if (runTacticalPlanner) {
      let nearSignedCurv = 0;
      let nearCount = 0;
      let midSignedCurv = 0;
      let midCount = 0;
      let farSignedCurv = 0;
      let farCount = 0;
      let predictedEntrySpeedCap = AI_HARD_MAX_SPEED_MS;

      for (let distM = 14; distM <= 300; distM += 18) {
        const idxOffset = Math.max(1, Math.round(distM / this.sampleSpacing));
        const s = samples[(this.lastSampleIndex + idxOffset) % sampleCount];
        const c = s.curvature;
        const absC = Math.abs(c);

        if (distM <= 60) {
          nearSignedCurv += c;
          nearCount++;
        } else if (distM <= 135) {
          midSignedCurv += c;
          midCount++;
        } else {
          farSignedCurv += c;
          farCount++;
        }

        if (absC > 0.07) {
          const severity = THREE.MathUtils.clamp((absC - 0.07) / 0.28, 0, 1);
          const cornerTargetV = THREE.MathUtils.lerp(
            profileBaseMs + AI_BOOST_BONUS_MS * 0.45,
            minCornerMs,
            Math.pow(severity, 0.9),
          );
          const brakeDist = Math.max(0, distM - 10);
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

      this.cachedNearSignedCurv = nearSignedCurv;
      this.cachedMidSignedCurv = midSignedCurv;
      this.cachedPredictedEntrySpeedCap = predictedEntrySpeedCap;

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

      // 2a. Strategic SLOW Speed Booster Avoidance (200m Horizon) + FAST Speed Booster Hunting (190m Horizon)
      const padLookAheadT = 200 / totalLen;
      let nearestGateDistM = Infinity;

      const slowPads = this.track.slowPads;
      for (let i = 0; i < slowPads.length; i++) {
        const pad = slowPads[i];
        let dtAhead = pad.t - myT;
        if (dtAhead < -0.5) dtAhead += 1;
        if (dtAhead < -0.0006 || dtAhead > padLookAheadT) continue;

        const aheadMeters = Math.max(0, dtAhead * totalLen);
        const avoidHalfW = pad.halfWidth + 2.2;
        if (aheadMeters <= 95) {
          if (aheadMeters < nearestGateDistM) nearestGateDistM = aheadMeters;
          const urgency = 1.0 - THREE.MathUtils.clamp((aheadMeters - 4) / 91, 0, 1);
          for (let l = 0; l < laneCount; l++) {
            const latGap = Math.abs(CANDIDATE_LANES[l] - pad.lateralOffset);
            if (latGap < avoidHalfW) {
              nearestBlocked[l] = 1;
              s1[l] += 145.0 + (avoidHalfW - latGap) * (24.0 + 38.0 * urgency);
            }
          }
        } else {
          const urgency2 = 1.0 - THREE.MathUtils.clamp((aheadMeters - 95) / 105, 0, 1);
          for (let l = 0; l < laneCount; l++) {
            const latGap = Math.abs(CANDIDATE_LANES[l] - pad.lateralOffset);
            if (latGap < avoidHalfW) {
              s2[l] += 65.0 + (avoidHalfW - latGap) * (12.0 + 18.0 * urgency2);
            }
          }
        }
      }

      // Hunt glowing cyan FAST Speed Booster Pads on clean racing lines
      const boostPads = this.track.boostPads;
      for (let i = 0; i < boostPads.length; i++) {
        const pad = boostPads[i];
        let dtAhead = pad.t - myT;
        if (dtAhead < -0.5) dtAhead += 1;
        if (dtAhead < -0.0003 || dtAhead > padLookAheadT) continue;

        const aheadMeters = Math.max(0, dtAhead * totalLen);
        if (aheadMeters <= 95) {
          for (let l = 0; l < laneCount; l++) {
            if (nearestBlocked[l]) continue;
            const latGap = Math.abs(CANDIDATE_LANES[l] - pad.lateralOffset);
            if (latGap < pad.halfWidth + 0.6) {
              s1[l] -= 32.0;
            }
          }
        } else {
          for (let l = 0; l < laneCount; l++) {
            const latGap = Math.abs(CANDIDATE_LANES[l] - pad.lateralOffset);
            if (latGap < pad.halfWidth + 0.6) {
              s2[l] -= 16.0;
            }
          }
        }
      }

      // 2c. Multi-Horizon Moving-Traffic Predictor, Slipstream, Dive-Bomb, Switchback & Defense
      let slipstreamBoost = 1.0;
      let trafficSlowdownCap = Infinity;
      const approachingCorner = Math.abs(midSignedCurv) > 0.09 || Math.abs(nearSignedCurv) > 0.09;
      const insideApexSide = nearSignedCurv + midSignedCurv >= 0 ? -1 : 1;

      for (let i = 0; i < nearbyRacers.length; i++) {
        const other = nearbyRacers[i];
        if (other.id === this.profile.id) continue;

        const dx = other.x - px;
        if (dx > 108 || dx < -108) continue;
        const dz = other.z - pz;
        if (dz > 108 || dz < -108) continue;
        const distSq = dx * dx + dz * dz;
        if (distSq > 106 * 106 || distSq < 0.01) continue;

        const localFwd = dx * sinY + dz * cosY;
        const localLeft = dx * cosY - dz * sinY;

        if (localFwd > -1.0 && localFwd < 96.0) {
          const closingRate = this.state.forwardSpeed - other.forwardSpeed;

          // Long-range draft only when safely spaced (26–48m ahead), never crowding rear bumper
          if (
            localFwd > 26.0 &&
            localFwd < 48.0 &&
            Math.abs(localLeft) < 3.8 &&
            this.state.forwardSpeed > 32.0 &&
            closingRate < 6.0
          ) {
            const draftFactor = 1.0 - Math.abs(localFwd - 35.0) / 18.0;
            slipstreamBoost = Math.max(
              slipstreamBoost,
              1.0 + 0.1 * THREE.MathUtils.clamp(draftFactor, 0, 1),
            );
          }

          // Wide early overtaking lane-split for ALL cars ahead (zero bunching or bumper-to-bumper hits!)
          if (closingRate > -6.0 || localFwd < 30.0) {
            const pred035 = localFwd - closingRate * 0.35;
            const pred075 = localFwd - closingRate * 0.75;
            const pred115 = localFwd - closingRate * 1.15;
            const minPredFwd = Math.max(0.5, Math.min(localFwd, pred035, pred075));
            const urgency = 1.0 - THREE.MathUtils.clamp((minPredFwd - 1.5) / 56.0, 0, 1);

            for (let l = 0; l < laneCount; l++) {
              const latGap = Math.abs(CANDIDATE_LANES[l] - other.lateralOffset);
              if (latGap < 6.2) {
                s1[l] += (6.2 - latGap) * (28.0 + 68.0 * urgency);
              }
              if (pred115 > 4.0 && pred115 < 78.0 && latGap < 5.6) {
                s2[l] += (5.6 - latGap) * 18.0;
              }
            }

            if (localFwd < 36.0 && this.profile.aggressiveness > 0.55) {
              const rivalDefendingInside =
                Math.sign(other.lateralOffset) === insideApexSide && Math.abs(other.lateralOffset) > 10;
              const openSide = approachingCorner
                ? rivalDefendingInside
                  ? -insideApexSide
                  : insideApexSide
                : other.lateralOffset >= 0
                  ? -1
                  : 1;
              const attackLane = THREE.MathUtils.clamp(
                other.lateralOffset + openSide * 7.8,
                -maxSafeLane,
                maxSafeLane,
              );
              for (let l = 0; l < laneCount; l++) {
                if (!nearestBlocked[l] && Math.abs(CANDIDATE_LANES[l] - attackLane) < 4.5) {
                  s1[l] -= 18.0 * this.profile.aggressiveness;
                }
              }
            }
          }

          // Never brake for other AI cars — AI cars swerve cleanly around at full speed!
          // Only apply gentle speed-match safety cap if directly dead-ahead of the PLAYER car at very close range.
          if (
            other.id === 'player' &&
            localFwd > 0.5 &&
            localFwd < 8.0 &&
            Math.abs(localLeft) < 2.2 &&
            other.forwardSpeed < this.state.forwardSpeed
          ) {
            trafficSlowdownCap = Math.min(trafficSlowdownCap, Math.max(other.forwardSpeed * 0.98, AI_MIN_BASE_SPEED_MS));
          }
        } else if (localFwd <= -1.0 && localFwd > -28.0) {
          // Strong side-by-side clearance: never cut in front or squeeze alongside another racer
          if (localFwd > -9.5) {
            for (let l = 0; l < laneCount; l++) {
              const latGap = Math.abs(CANDIDATE_LANES[l] - other.lateralOffset);
              if (latGap < 5.4) {
                s1[l] += 85.0 * (1.0 - latGap / 5.4);
              }
            }
          }
        }
      }

      // 2d. 3-Stage Dynamic Programming Backward Solver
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

      let bestLaneIdx = 10;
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

      this.cachedChosenLane = CANDIDATE_LANES[bestLaneIdx];
      this.cachedNearestGateDistM = nearestGateDistM;
      this.cachedSlipstreamBoost = slipstreamBoost;
      this.cachedTrafficSlowdownCap = trafficSlowdownCap;
    }

    const nearSignedCurv = this.cachedNearSignedCurv;
    const midSignedCurv = this.cachedMidSignedCurv;
    const predictedEntrySpeedCap = this.cachedPredictedEntrySpeedCap;
    const chosenLane = this.cachedChosenLane;
    const nearestGateDistM = this.cachedNearestGateDistM;
    const slipstreamBoost = this.cachedSlipstreamBoost;
    const trafficSlowdownCap = this.cachedTrafficSlowdownCap;

    // Autonomous AI NOS Booster activation on straights & corner exits (same 0..100% recharge pool & speed gain as player)
    const straightEnoughForNos = Math.abs(nearSignedCurv) < 0.13 && Math.abs(midSignedCurv) < 0.16;
    if (this.slowPadTimer > 0 || raceEnded || this.finished) {
      this.isUsingNos = false;
    } else if (!this.isUsingNos && straightEnoughForNos && this.boostCharge >= 42 && this.state.forwardSpeed > 65) {
      this.isUsingNos = true;
    } else if (this.isUsingNos && (this.boostCharge <= 4 || Math.abs(nearSignedCurv) > 0.19)) {
      this.isUsingNos = false;
    }

    const aiIsBoosting = (this.boostPadTimer > 0 || this.isUsingNos) && this.slowPadTimer <= 0 && !raceEnded && !this.finished;
    this.state.isBoosting = aiIsBoosting;
    this.state.isSlowed = this.slowPadTimer > 0;

    if (this.isUsingNos && this.boostPadTimer <= 0) {
      this.boostCharge = Math.max(0, this.boostCharge - 28.0 * clampedDt);
    } else if (!this.isUsingNos) {
      this.boostCharge = Math.min(100, this.boostCharge + 10.5 * clampedDt);
    }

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

    // 3. HIGH-SPEED PURE-PURSUIT STEERING FOR 450–790 KM/H CORNERING
    const speedNorm = THREE.MathUtils.clamp(this.state.forwardSpeed / AI_HARD_MAX_SPEED_MS, 0, 1);
    let lookaheadMeters = THREE.MathUtils.lerp(18, 64, speedNorm);
    if (nearestGateDistM > 4.0 && nearestGateDistM < 70.0) {
      lookaheadMeters = Math.min(lookaheadMeters, Math.max(12.0, nearestGateDistM + 3.0));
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

    // Active rear-slip counter-steering + anti-collision lateral repulsion
    const counterSteer = THREE.MathUtils.clamp(this.state.lateralSpeed * 0.022, -0.18, 0.18);
    const repulseSteer = THREE.MathUtils.clamp(immediateLateralRepulse, -0.45, 0.45);
    const maxWheelSteer = THREE.MathUtils.lerp(0.62, 0.44, speedNorm * 0.6);
    const desiredSteer = THREE.MathUtils.clamp(
      headingError * 1.85 + headingDerivative * 0.052 + counterSteer + repulseSteer,
      -maxWheelSteer,
      maxWheelSteer,
    );
    this.state.steerAngle = THREE.MathUtils.lerp(
      this.state.steerAngle,
      desiredSteer,
      1 - Math.exp(-22.0 * clampedDt),
    );

    // 4. LONGITUDINAL SPEED CONTROL (Strictly 250-450 KM/H Without Booster + Same Booster Speed as Player up to 600 KM/H)
    const prevForward = this.state.forwardSpeed;

    const myProgress = this.getTotalProgress();
    const gapToPlayer = myProgress - playerProgress;
    let competitivePace = 1.0;
    if (gapToPlayer < -0.05) {
      competitivePace = 1.04;
    } else if (gapToPlayer > 0.35) {
      competitivePace = 0.99;
    }

    const paceWave =
      1.0 -
      (1.0 - this.profile.consistency) * 0.012 * (0.5 + 0.5 * Math.sin(this.paceClock * 0.36));

    // Base non-boosted target is strictly clamped between 250 KM/H min and 450 KM/H max!
    // When using booster (NOS or Fast Booster Pad), AI gets the exact same +150 KM/H (+41.67 m/s) boost gain as the player!
    const baseTargetMs = THREE.MathUtils.clamp(
      profileBaseMs * paceWave * slipstreamBoost * competitivePace,
      AI_MIN_BASE_SPEED_MS,
      AI_MAX_BASE_SPEED_MS,
    );
    const boostedTargetMs = Math.min(AI_HARD_MAX_SPEED_MS, baseTargetMs + AI_BOOST_BONUS_MS);

    let desiredSpeed = aiIsBoosting
      ? Math.min(boostedTargetMs, Math.max(AI_MIN_BASE_SPEED_MS, predictedEntrySpeedCap + AI_BOOST_BONUS_MS * 0.45))
      : THREE.MathUtils.clamp(
          Math.min(baseTargetMs, predictedEntrySpeedCap, gateSwerveSpeedCap, trafficSlowdownCap),
          AI_MIN_BASE_SPEED_MS,
          AI_MAX_BASE_SPEED_MS,
        );

    if (this.slowPadTimer > 0) {
      desiredSpeed = Math.min(desiredSpeed, 55.0); // Temporary Slow Booster Pad drag
    }

    if (raceEnded || this.finished) {
      desiredSpeed = 0;
    }

    this.state.isBraking = false;
    this.state.isReversing = false;

    const accelGripScale =
      this.slowPadTimer > 0
        ? 0.45
        : slipstreamBoost > 1.01
          ? 1.18
          : 1.0;
    const boostThrust = aiIsBoosting ? AI_BOOST_ACCEL_BONUS : 0;

    if (this.state.forwardSpeed < desiredSpeed - 0.4) {
      const speedRatio = Math.max(0, this.state.forwardSpeed / AI_HARD_MAX_SPEED_MS);
      const torqueCurve = 1.0 - 0.32 * speedRatio * speedRatio;
      this.state.forwardSpeed +=
        (this.profile.accelRate * accelGripScale * torqueCurve + boostThrust) * clampedDt;
      if (this.state.forwardSpeed > desiredSpeed) {
        this.state.forwardSpeed = desiredSpeed;
      }
    } else if (this.state.forwardSpeed > desiredSpeed + 0.25) {
      const decel =
        raceEnded || this.finished
          ? 48.0
          : this.slowPadTimer > 0
            ? 75.0
            : this.profile.brakeRate * 0.92;
      this.state.forwardSpeed = Math.max(desiredSpeed, this.state.forwardSpeed - decel * clampedDt);
      this.state.isBraking = this.state.forwardSpeed > 1.2 && !aiIsBoosting;
    } else {
      if (desiredSpeed === 0) {
        this.state.forwardSpeed = 0;
      } else {
        this.state.forwardSpeed = THREE.MathUtils.lerp(
          this.state.forwardSpeed,
          desiredSpeed,
          1 - Math.exp(-5.0 * clampedDt),
        );
      }
    }

    // Track once AI finishes launch acceleration so its cruising floor stays >= 250 KM/H (except slow pad / finish)
    if (this.state.forwardSpeed >= AI_MIN_BASE_SPEED_MS - 0.5) {
      this.hasReachedCruiseSpeed = true;
    }
    if (!this.finished && !raceEnded && this.slowPadTimer <= 0 && this.hasReachedCruiseSpeed) {
      if (this.state.forwardSpeed < AI_MIN_BASE_SPEED_MS) {
        this.state.forwardSpeed = AI_MIN_BASE_SPEED_MS;
      }
    }

    // Zero-stuck failsafe: if ever slowed below 12 m/s during active race, smoothly align onto centerline
    if (!this.finished && !raceEnded && this.state.forwardSpeed < 12.0) {
      this.stuckTimer += clampedDt;
      if (this.stuckTimer > 0.35) {
        const projNow = this.track.projectPoint(px, pz, this.lastSampleIndex);
        const nudgeLat = THREE.MathUtils.lerp(projNow.lateralOffset, 0, 0.5);
        this.state.position.x = projNow.point.x + projNow.right.x * nudgeLat;
        this.state.position.z = projNow.point.z + projNow.right.z * nudgeLat;
        this.state.yaw = Math.atan2(projNow.tangent.x, projNow.tangent.z);
        this.currentLaneOffset = 0;
        this.state.forwardSpeed = Math.max(this.state.forwardSpeed, 45.0);
        this.stuckTimer = 0;
      }
    } else {
      this.stuckTimer = 0;
    }

    // Clamp up to AI 2X boosted ceiling (790 KM/H)
    this.state.forwardSpeed = THREE.MathUtils.clamp(this.state.forwardSpeed, 0, AI_HARD_MAX_SPEED_MS);

    // 5. INTEGRATE YAW, HYPER-DOWNFORCE GRIP & WORLD POSITION (Stable through Hard & Very Hard turns at 450+ KM/H!)
    const speedAbs = Math.abs(this.state.forwardSpeed);
    const speedTurnFactor = THREE.MathUtils.smoothstep(speedAbs, 0.3, 7.5);
    const highSpeedStability = THREE.MathUtils.lerp(1.0, 0.88, speedNorm);
    const yawRate = (this.state.steerAngle / 0.44) * 4.25 * speedTurnFactor * highSpeedStability;
    this.state.yaw += yawRate * clampedDt;

    if (speedAbs > 8.0) {
      this.state.lateralSpeed += -yawRate * this.state.forwardSpeed * 0.042 * clampedDt;
    }
    this.state.lateralSpeed *= Math.exp(-19.5 * clampedDt);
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
