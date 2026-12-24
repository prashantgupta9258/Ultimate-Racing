import type * as THREE from 'three';

export type GamePhase = 'menu' | 'garage' | 'modes' | 'playing' | 'paused' | 'finished';

export type RaceMode = 'grand_prix' | 'time_trial' | 'practice';

export type GarageViewAngle = 'three_quarter' | 'front' | 'side' | 'rear';

export type ControllerMode =
  | 'classic'
  | 'classic_inverted'
  | 'auto_accelerate'
  | 'auto_accelerate_tilt'
  | 'tilt'
  | 'motion'
  | 'external_gamepad'
  | 'steering_wheel'
  | 'joystick';

export type CameraMode = 'chase' | 'far_chase' | 'hood' | 'bumper';

export interface CameraModeConfig {
  id: CameraMode;
  label: string;
  shortLabel: string;
}

export const CAMERA_MODES: CameraModeConfig[] = [
  { id: 'chase', label: 'Chase Cam', shortLabel: 'CHASE' },
  { id: 'far_chase', label: 'Wide Chase', shortLabel: 'WIDE' },
  { id: 'hood', label: 'Hood Cam', shortLabel: 'HOOD' },
  { id: 'bumper', label: 'Bumper Cam', shortLabel: 'BUMPER' },
];

export interface CarInputState {
  accelerate: boolean;
  brake: boolean;
  left: boolean;
  right: boolean;
  handbrake: boolean;
  boost: boolean;
  /** Continuous steering axis: +1 = full left, -1 = full right */
  steerAxis?: number;
  /** Continuous throttle axis: 0..1 */
  throttleAxis?: number;
  /** Continuous brake axis: 0..1 */
  brakeAxis?: number;
}

export interface VirtualInputState {
  accelerate: boolean;
  brake: boolean;
  left: boolean;
  right: boolean;
  handbrake: boolean;
  boost: boolean;
  steerAxis: number; // +1 = left, -1 = right
}

export interface CarDimensions {
  width: number;
  length: number;
  height: number;
  halfWidth: number;
  halfLength: number;
  wheelRadius: number;
}

export interface CarAppearanceOptions {
  bodyColor: number;
  stripeColor?: number;
  caliperColor?: number;
}

export interface SavedCarCustomization {
  presetId: string; // preset id or 'custom'
  bodyColor: number;
  stripeColor: number;
  caliperColor: number;
}

export interface CarPreset {
  id: string;
  name: string;
  paintLabel: string;
  bodyColor: number;
  stripeColor: number;
  caliperColor: number;
}

export interface CarPhysicsState {
  position: THREE.Vector3;
  yaw: number;
  forwardSpeed: number; // m/s
  lateralSpeed: number; // m/s
  speedKmh: number;
  steerAngle: number; // radians
  wheelSpinAngle: number; // radians
  bodyRoll: number; // radians
  bodyPitch: number; // radians
  isBraking: boolean;
  isReversing: boolean;
  isHandbraking: boolean;
  driftIntensity: number; // 0..1
  wallHitIntensity: number; // 0..1 transient impact
  trackT: number; // 0..1 normalized closed-circuit progress
  lateralOffset: number; // meters from track centerline
  wrongWay: boolean;
  onSlipSurface?: boolean;
  onRoughSurface?: boolean;
  sharpTurnCue?: 'LEFT' | 'RIGHT' | null;
  boostCharge?: number; // 0..100
  isBoosting?: boolean;
  onBoostPad?: boolean;
  onSlowPad?: boolean;
  isSlowed?: boolean;
  inSlipstream?: boolean;
  tireGrip?: number; // 35..100 %
}

export interface TrackObstacle {
  x: number;
  z: number;
  radius: number;
  t: number;
  lateralOffset: number;
}

export interface TrackSlipZone {
  x: number;
  z: number;
  t: number;
  lateralOffset: number;
  halfWidth: number;
  halfLength: number;
  sinYaw: number;
  cosYaw: number;
}

export type TrackBoostPad = TrackSlipZone;

export interface RacerStanding {
  id: string;
  name: string;
  color: string;
  isPlayer: boolean;
  position: number;
  lap: number;
  finished: boolean;
  progress: number;
}

export interface MinimapRacer {
  id: string;
  x: number;
  z: number;
  color: string;
  isPlayer: boolean;
}

export type CountdownDisplay = '3' | '2' | '1' | 'GO!' | null;

export interface RaceTelemetry {
  phase: GamePhase;
  raceMode: RaceMode;
  speedKmh: number;
  maxSpeedRecorded: number;
  rpmNormalized: number; // 0..1
  gear: string; // 'R' | 'N' | '1'..'6'
  currentLap: number;
  totalLaps: number;
  completedLaps: number;
  raceTimeMs: number;
  currentLapTimeMs: number;
  bestLapTimeMs: number | null;
  averageLapTimeMs: number | null;
  personalBestLapMs: number | null;
  isNewPersonalBest: boolean;
  position: number;
  totalRacers: number;
  standings: RacerStanding[];
  opponentsBeaten: number;
  countdownText: CountdownDisplay;
  countdownStep: number; // 3, 2, 1, 0 (GO), -1 (inactive)
  cameraMode: CameraMode;
  cameraLabel: string;
  isBraking: boolean;
  isHandbraking: boolean;
  boostCharge: number; // 0..100
  isBoosting: boolean;
  isSlowed: boolean;
  inSlipstream: boolean;
  tireGrip: number; // 35..100 %
  wrongWay: boolean;
  onSlipSurface: boolean;
  onRoughSurface: boolean;
  sharpTurnCue: 'LEFT' | 'RIGHT' | null;
  lapBannerText: string | null;
  overtakeBannerText: string | null;
  carX: number;
  carZ: number;
  carYaw: number;
  minimapRacers: MinimapRacer[];
  isMuted: boolean;
  masterVolume: number; // 0..1
  controllerMode: ControllerMode;
  gamepadName: string | null;
}

export interface TrackProjection {
  t: number;
  point: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  lateralOffset: number;
  distanceSq: number;
  sampleIndex: number;
}

export interface MinimapData {
  points: Array<{ x: number; y: number }>;
  startPoint: { x: number; y: number };
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  scale: number;
  offsetX: number;
  offsetY: number;
}
