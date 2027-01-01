import * as THREE from 'three';
import type {
  CarPhysicsState,
  CountdownDisplay,
  MinimapRacer,
  RaceMode,
  RacerStanding,
} from './types';
import type { RaceTrack } from './track';
import type { ArcadeCarPhysics } from './carPhysics';
import { InstancedAICarBatch } from './carModel';
import { AI_OPPONENT_PROFILES, AIRacer, type NearbyRacerSnapshot } from './aiRacer';

export interface GridSlotTransform {
  position: THREE.Vector3;
  yaw: number;
  lateralOffset: number;
}

export interface RaceManagerUpdateResult {
  canMove: boolean;
  countdownChanged: boolean;
  countdownStep: number;
  countdownText: CountdownDisplay;
  playerCollisionIntensity: number;
  collisionSparks: Array<{ x: number; y: number; z: number }>;
  playerOvertakeText: string | null;
  playerGainedPosition: boolean;
  nearestAiDistance: number;
  nearestAiSpeedKmh: number;
  playerInSlipstream: boolean;
}

interface CollisionBody {
  id: string;
  isPlayer: boolean;
  state: CarPhysicsState;
  clamp: () => void;
}

const GRAND_PRIX_TOTAL_RACERS = 1 + AI_OPPONENT_PROFILES.length; // 30 total racers (5X)

/**
 * Coordinates the racing competition across all three modes:
 * - Grand Prix: 30-car staggered grid (5 wide x 6 rows), 3-2-1-GO countdown, 29 GPU-instanced AI opponents
 * - Time Trial: solo 3-lap time attack with countdown, AI hidden and inactive
 * - Practice: open solo free-drive with no countdown or AI opponents
 */
export class RaceManager {
  public readonly aiRacers: AIRacer[] = [];
  public readonly group = new THREE.Group();

  public mode: RaceMode = 'grand_prix';
  public standings: RacerStanding[] = [];
  public minimapRacers: MinimapRacer[] = [];
  public playerPosition = 13;
  public totalRacers = GRAND_PRIX_TOTAL_RACERS;
  public opponentsBeaten = 17;

  public countdownStep = -1;
  public countdownText: CountdownDisplay = null;
  private countdownTimer = 0;
  private playerColorHex = '#d91c24';

  private readonly track: RaceTrack;
  private readonly playerPhysics: ArcadeCarPhysics;
  private readonly aiBatch: InstancedAICarBatch;
  private readonly playerGridIndex = 12; // Row 3 Center (P13 of 30) right in the thick of the pack

  private prevPlayerPosition = 13;
  private overtakeCooldown = 0;
  private overtakeBannerText: string | null = null;
  private overtakeBannerTimer = 0;

  // Pre-allocated arrays & pools for ZERO per-frame garbage collection at 150+ FPS
  private readonly nearbySnapshots: NearbyRacerSnapshot[] = [];
  private readonly collisionBodies: CollisionBody[] = [];
  private readonly standingsPool: RacerStanding[] = [];
  private readonly minimapPool: MinimapRacer[] = [];
  private readonly soloMinimapPool: MinimapRacer[] = [
    { id: 'player', x: 0, z: 0, color: '#d91c24', isPlayer: true },
  ];
  private readonly reusableResult: RaceManagerUpdateResult = {
    canMove: false,
    countdownChanged: false,
    countdownStep: -1,
    countdownText: null,
    playerCollisionIntensity: 0,
    collisionSparks: [],
    playerOvertakeText: null,
    playerGainedPosition: false,
    nearestAiDistance: Infinity,
    nearestAiSpeedKmh: 0,
    playerInSlipstream: false,
  };
  private standingsTimer = 0;

  constructor(track: RaceTrack, playerPhysics: ArcadeCarPhysics) {
    this.track = track;
    this.playerPhysics = playerPhysics;
    this.group.name = 'AIOpponentsGroup';

    for (const profile of AI_OPPONENT_PROFILES) {
      this.aiRacers.push(new AIRacer(track, profile, playerPhysics.totalLaps));
    }

    // Single GPU-instanced batch renders all 29 AI cars in 9 draw calls total
    this.aiBatch = new InstancedAICarBatch(
      AI_OPPONENT_PROFILES.map((p) => ({
        bodyColor: p.bodyColor,
        stripeColor: p.stripeColor,
      })),
    );
    this.group.add(this.aiBatch.group);

    this.collisionBodies.push({
      id: 'player',
      isPlayer: true,
      state: this.playerPhysics.state,
      clamp: () => this.playerPhysics.clampInsideTrack(),
    });
    for (const ai of this.aiRacers) {
      this.collisionBodies.push({
        id: ai.profile.id,
        isPlayer: false,
        state: ai.state,
        clamp: () => ai.clampInsideTrack(),
      });
    }

    for (let i = 0; i < GRAND_PRIX_TOTAL_RACERS; i++) {
      this.nearbySnapshots.push({
        id: '',
        x: 0,
        z: 0,
        forwardSpeed: 0,
        lateralOffset: 0,
        trackT: 0,
      });
      this.standingsPool.push({
        id: '',
        name: '',
        color: '#ffffff',
        isPlayer: false,
        position: i + 1,
        lap: 1,
        finished: false,
        progress: 0,
      });
      this.minimapPool.push({
        id: '',
        x: 0,
        z: 0,
        color: '#ffffff',
        isPlayer: false,
      });
    }

    this.arrangeStartingGrid();
    this.computeStandings(false);
  }

  /**
   * Computes non-overlapping 5x6 staggered starting grid transforms (30 cars)
   * across the 68m wide (4X) road behind the start/finish line.
   */
  public getGridSlots(): GridSlotTransform[] {
    const baseStart = this.track.getStartTransform();
    const len = this.track.totalLength;
    const colLaterals = [-22, -11, 0, 11, 22];

    const slots: GridSlotTransform[] = [];
    for (let row = 0; row < 6; row++) {
      for (let col = 0; col < 5; col++) {
        const lateral = colLaterals[col];
        const stagger = (col % 2) * 2.2;
        const metersBehindLine = 9.5 + row * 11.5 + stagger;
        const gridT = ((1.0 - metersBehindLine / len) % 1 + 1) % 1;
        const sample = this.track.getSampleAtT(gridT);
        const position = new THREE.Vector3(
          sample.point.x + sample.right.x * lateral,
          0,
          sample.point.z + sample.right.z * lateral,
        );
        const yaw = Number.isFinite(sample.tangent.x)
          ? Math.atan2(sample.tangent.x, sample.tangent.z)
          : baseStart.yaw;
        slots.push({ position, yaw, lateralOffset: lateral });
      }
    }
    return slots;
  }

  public get isAIActive(): boolean {
    return this.mode === 'grand_prix';
  }

  public setPlayerColorHex(hex: string): void {
    this.playerColorHex = hex;
    this.computeStandings(false);
  }

  public setAIVisible(visible: boolean): void {
    this.group.visible = visible;
  }

  public setRaceMode(mode: RaceMode): void {
    this.mode = mode;
    this.playerPhysics.infiniteLaps = mode === 'practice';
    this.totalRacers = mode === 'grand_prix' ? GRAND_PRIX_TOTAL_RACERS : 1;
    this.group.visible = mode === 'grand_prix';
    this.arrangeStartingGrid();
  }

  public arrangeStartingGrid(): void {
    const slots = this.getGridSlots();

    if (this.mode === 'grand_prix') {
      const playerSlot = slots[this.playerGridIndex];
      this.playerPhysics.resetToStartGrid({
        position: playerSlot.position,
        yaw: playerSlot.yaw,
      });

      let aiIdx = 0;
      for (let slotIdx = 0; slotIdx < slots.length; slotIdx++) {
        if (slotIdx === this.playerGridIndex) continue;
        const slot = slots[slotIdx];
        const ai = this.aiRacers[aiIdx];
        if (ai) {
          ai.resetToGrid(slot.position, slot.yaw, slot.lateralOffset);
          this.aiBatch.updateCar(aiIdx, ai.state);
        }
        aiIdx++;
      }
      this.aiBatch.commitFrame();
      this.group.visible = true;
    } else {
      this.playerPhysics.resetToStartGrid(this.track.getStartTransform());
      let aiIdx = 0;
      for (let slotIdx = 0; slotIdx < slots.length; slotIdx++) {
        if (slotIdx === this.playerGridIndex) continue;
        const slot = slots[slotIdx];
        const ai = this.aiRacers[aiIdx];
        if (ai) {
          ai.resetToGrid(slot.position, slot.yaw, slot.lateralOffset);
          this.aiBatch.updateCar(aiIdx, ai.state);
        }
        aiIdx++;
      }
      this.aiBatch.commitFrame();
      this.group.visible = false;
    }

    this.countdownStep = -1;
    this.countdownText = null;
    this.countdownTimer = 0;
    this.overtakeBannerText = null;
    this.overtakeBannerTimer = 0;
    this.overtakeCooldown = 0;

    this.computeStandings(false);
    this.prevPlayerPosition = this.playerPosition;
  }

  public startCountdown(): boolean {
    this.arrangeStartingGrid();
    if (this.mode === 'practice') {
      this.countdownStep = -1;
      this.countdownText = null;
      this.countdownTimer = 0;
      return false;
    }
    this.countdownStep = 3;
    this.countdownText = '3';
    this.countdownTimer = 0.9;
    return true;
  }

  public cancelCountdown(): void {
    this.countdownStep = -1;
    this.countdownText = null;
    this.countdownTimer = 0;
  }

  public get canCarsMove(): boolean {
    return this.countdownStep <= 0;
  }

  public get activeOvertakeBanner(): string | null {
    return this.overtakeBannerText;
  }

  public advanceCountdown(
    dt: number,
    isPlaying: boolean,
  ): { countdownChanged: boolean; countdownStep: number; countdownText: CountdownDisplay } {
    const clampedDt = Math.min(dt, 0.05);
    let countdownChanged = false;

    if (isPlaying && this.countdownStep >= 0) {
      this.countdownTimer -= clampedDt;
      if (this.countdownTimer <= 0) {
        if (this.countdownStep === 3) {
          this.countdownStep = 2;
          this.countdownText = '2';
          this.countdownTimer = 0.9;
          countdownChanged = true;
        } else if (this.countdownStep === 2) {
          this.countdownStep = 1;
          this.countdownText = '1';
          this.countdownTimer = 0.9;
          countdownChanged = true;
        } else if (this.countdownStep === 1) {
          this.countdownStep = 0;
          this.countdownText = 'GO!';
          this.countdownTimer = 0.85;
          countdownChanged = true;
        } else if (this.countdownStep === 0) {
          this.countdownStep = -1;
          this.countdownText = null;
          this.countdownTimer = 0;
        }
      }
    }

    return {
      countdownChanged,
      countdownStep: this.countdownStep,
      countdownText: this.countdownText,
    };
  }

  public update(
    dt: number,
    isPlaying: boolean,
    isFinished: boolean,
    skipCountdownAdvance = false,
  ): RaceManagerUpdateResult {
    const clampedDt = Math.min(dt, 0.05);
    const cd = skipCountdownAdvance
      ? {
          countdownChanged: false,
          countdownStep: this.countdownStep,
          countdownText: this.countdownText,
        }
      : this.advanceCountdown(clampedDt, isPlaying);

    const result = this.reusableResult;
    result.canMove = false;
    result.countdownChanged = cd.countdownChanged;
    result.countdownStep = cd.countdownStep;
    result.countdownText = cd.countdownText;
    result.playerCollisionIntensity = 0;
    result.collisionSparks.length = 0;
    result.playerOvertakeText = this.overtakeBannerText;
    result.playerGainedPosition = false;
    result.nearestAiDistance = Infinity;
    result.nearestAiSpeedKmh = 0;
    result.playerInSlipstream = false;

    const canMove = (isPlaying || isFinished) && this.countdownStep <= 0;
    result.canMove = canMove;

    if (!this.isAIActive) {
      this.overtakeBannerText = null;
      this.overtakeBannerTimer = 0;
      if (isPlaying || isFinished) {
        this.standingsTimer += clampedDt;
        if (this.standingsTimer >= 0.05 || isFinished) {
          this.standingsTimer = 0;
          this.computeStandings(isFinished);
        }
      }
      return result;
    }

    // 1. Snapshot all 30 cars into pre-allocated avoidance array
    this.nearbySnapshots[0].id = 'player';
    this.nearbySnapshots[0].x = this.playerPhysics.state.position.x;
    this.nearbySnapshots[0].z = this.playerPhysics.state.position.z;
    this.nearbySnapshots[0].forwardSpeed = this.playerPhysics.state.forwardSpeed;
    this.nearbySnapshots[0].lateralOffset = this.playerPhysics.state.lateralOffset;
    this.nearbySnapshots[0].trackT = this.playerPhysics.state.trackT;

    for (let i = 0; i < this.aiRacers.length; i++) {
      const ai = this.aiRacers[i];
      const snap = this.nearbySnapshots[i + 1];
      snap.id = ai.profile.id;
      snap.x = ai.state.position.x;
      snap.z = ai.state.position.z;
      snap.forwardSpeed = ai.state.forwardSpeed;
      snap.lateralOffset = ai.state.lateralOffset;
      snap.trackT = ai.state.trackT;
    }

    // 2. Step all 29 smart AI opponents + zero-GC player slipstream drafting detection
    const raceTimeMs = this.playerPhysics.raceTimeMs;
    const playerPos = this.playerPhysics.state.position;
    const playerSinY = Math.sin(this.playerPhysics.state.yaw);
    const playerCosY = Math.cos(this.playerPhysics.state.yaw);
    const playerProgress = this.playerPhysics.getTotalProgress();
    let nearestDistSq = Infinity;

    for (let i = 0; i < this.aiRacers.length; i++) {
      const ai = this.aiRacers[i];
      ai.step(clampedDt, canMove, isFinished, raceTimeMs, this.nearbySnapshots, playerProgress);

      const dx = ai.state.position.x - playerPos.x;
      const dz = ai.state.position.z - playerPos.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < nearestDistSq) {
        nearestDistSq = dSq;
        result.nearestAiSpeedKmh = ai.state.speedKmh;
      }

      // Aerodynamic Slipstream Pocket: rival 4m–38m directly ahead within +/- 3.5m lateral wake
      if (!result.playerInSlipstream && dSq > 16 && dSq < 38 * 38) {
        const localFwd = dx * playerSinY + dz * playerCosY;
        if (localFwd > 4.0 && localFwd < 38.0) {
          const localLeft = dx * playerCosY - dz * playerSinY;
          if (Math.abs(localLeft) < 3.5) {
            result.playerInSlipstream = true;
          }
        }
      }
    }
    if (nearestDistSq < Infinity) {
      result.nearestAiDistance = Math.sqrt(nearestDistSq);
    }

    // 3. Pairwise car-to-car collision detection & controlled separation
    if (canMove) {
      this.resolveCarCollisions(result);
    }

    // 4. Sync GPU-instanced matrices for all 29 AI cars in one batch pass only while moving/finishing
    if ((isPlaying && canMove) || isFinished) {
      for (let i = 0; i < this.aiRacers.length; i++) {
        this.aiBatch.updateCar(i, this.aiRacers[i].state);
      }
      this.aiBatch.commitFrame();
    }

    // 5. Update standings & overtake feedback
    if (this.overtakeCooldown > 0) this.overtakeCooldown -= clampedDt;
    if (this.overtakeBannerTimer > 0) {
      this.overtakeBannerTimer -= clampedDt;
      if (this.overtakeBannerTimer <= 0) {
        this.overtakeBannerText = null;
      }
    }

    if (isPlaying || isFinished) {
      this.standingsTimer += clampedDt;
      if (this.standingsTimer >= 0.05 || isFinished) {
        this.standingsTimer = 0;
        this.computeStandings(isFinished);

        if (
          isPlaying &&
          canMove &&
          this.playerPhysics.raceTimeMs > 1800 &&
          this.playerPosition < this.prevPlayerPosition &&
          this.overtakeCooldown <= 0
        ) {
          this.overtakeBannerText =
            this.playerPosition === 1 ? 'TAKING THE LEAD! P1' : `OVERTAKE! P${this.playerPosition}`;
          this.overtakeBannerTimer = 1.65;
          this.overtakeCooldown = 1.4;
          result.playerGainedPosition = true;
        }
        this.prevPlayerPosition = this.playerPosition;
      }
    }

    result.playerOvertakeText = this.overtakeBannerText;
    return result;
  }

  private resolveCarCollisions(result: RaceManagerUpdateResult): void {
    const sphereRadius = 1.03;
    const minDist = sphereRadius * 2;
    const minDistSq = minDist * minDist;
    const sphereOffset = 1.16;

    const count = this.collisionBodies.length;
    for (let i = 0; i < count; i++) {
      const a = this.collisionBodies[i];
      const axPos = a.state.position.x;
      const azPos = a.state.position.z;

      for (let j = i + 1; j < count; j++) {
        const b = this.collisionBodies[j];

        // Ultra-fast AABB reject (skips >95% of 30-car pairs immediately)
        const bdx = b.state.position.x - axPos;
        if (bdx > 5.5 || bdx < -5.5) continue;
        const bdz = b.state.position.z - azPos;
        if (bdz > 5.5 || bdz < -5.5) continue;
        if (bdx * bdx + bdz * bdz > 5.4 * 5.4) continue;

        const sinA = Math.sin(a.state.yaw);
        const cosA = Math.cos(a.state.yaw);
        const sinB = Math.sin(b.state.yaw);
        const cosB = Math.cos(b.state.yaw);

        let deepestOverlap = 0;
        let pushNx = 0;
        let pushNz = 0;
        let contactX = 0;
        let contactZ = 0;

        for (const sa of [-sphereOffset, sphereOffset]) {
          const ax = a.state.position.x + sinA * sa;
          const az = a.state.position.z + cosA * sa;

          for (const sb of [-sphereOffset, sphereOffset]) {
            const bx = b.state.position.x + sinB * sb;
            const bz = b.state.position.z + cosB * sb;

            const dx = bx - ax;
            const dz = bz - az;
            const dSq = dx * dx + dz * dz;

            if (dSq < minDistSq) {
              const dist = Math.sqrt(Math.max(dSq, 0.0001));
              const overlap = minDist - dist;
              if (overlap > deepestOverlap) {
                deepestOverlap = overlap;
                pushNx = dx / dist;
                pushNz = dz / dist;
                contactX = (ax + bx) * 0.5;
                contactZ = (az + bz) * 0.5;
              }
            }
          }
        }

        if (deepestOverlap > 0.002) {
          const isPlayerPair = a.isPlayer || b.isPlayer;

          if (!isPlayerPair) {
            // AI-vs-AI Smart Anti-Collision: separate purely laterally across the track
            // so AI cars smoothly glide side-by-side without bumping or losing forward speed!
            const midX = (a.state.position.x + b.state.position.x) * 0.5;
            const midZ = (a.state.position.z + b.state.position.z) * 0.5;
            const proj = this.track.projectPoint(midX, midZ);
            const rightX = proj.right.x;
            const rightZ = proj.right.z;

            // Project separation vector onto track right axis so forward speed is untouched
            const latDot = pushNx * rightX + pushNz * rightZ;
            const pushSign = Math.abs(latDot) > 0.08
              ? Math.sign(latDot)
              : a.state.lateralOffset <= b.state.lateralOffset
                ? 1
                : -1;
            const latSep = Math.min(Math.max(deepestOverlap * 0.68, 0.24), 0.78);

            a.state.position.x -= rightX * pushSign * latSep;
            a.state.position.z -= rightZ * pushSign * latSep;
            b.state.position.x += rightX * pushSign * latSep;
            b.state.position.z += rightZ * pushSign * latSep;

            // Gently nudge lateral velocity outward (zero forwardSpeed penalty!)
            a.state.lateralSpeed = THREE.MathUtils.clamp(a.state.lateralSpeed - pushSign * 1.4, -10, 10);
            b.state.lateralSpeed = THREE.MathUtils.clamp(b.state.lateralSpeed + pushSign * 1.4, -10, 10);

            a.clamp();
            b.clamp();
            continue;
          }

          const sep = Math.min(deepestOverlap * 0.54, 0.55);
          a.state.position.x -= pushNx * sep;
          a.state.position.z -= pushNz * sep;
          b.state.position.x += pushNx * sep;
          b.state.position.z += pushNz * sep;

          const aRightX = -cosA;
          const aRightZ = sinA;
          const bRightX = -cosB;
          const bRightZ = sinB;

          const avx = sinA * a.state.forwardSpeed + aRightX * a.state.lateralSpeed;
          const avz = cosA * a.state.forwardSpeed + aRightZ * a.state.lateralSpeed;
          const bvx = sinB * b.state.forwardSpeed + bRightX * b.state.lateralSpeed;
          const bvz = cosB * b.state.forwardSpeed + bRightZ * b.state.lateralSpeed;

          const relApproach = (avx - bvx) * pushNx + (avz - bvz) * pushNz;
          if (relApproach > 0.15) {
            const impulse = Math.min(relApproach * 0.42, 8.5);
            const impactNorm = THREE.MathUtils.clamp(relApproach / 18.0, 0.15, 1.0);

            const aFwdDot = sinA * pushNx + cosA * pushNz;
            const aRightDot = aRightX * pushNx + aRightZ * pushNz;
            a.state.forwardSpeed -= aFwdDot * impulse;
            a.state.lateralSpeed -= aRightDot * impulse * 0.65;
            if (a.isPlayer) {
              a.state.forwardSpeed *= 1 - 0.08 * impactNorm;
            } else if (a.state.forwardSpeed < 0) {
              a.state.forwardSpeed = 0;
            }

            const bFwdDot = sinB * pushNx + cosB * pushNz;
            const bRightDot = bRightX * pushNx + bRightZ * pushNz;
            b.state.forwardSpeed += bFwdDot * impulse;
            b.state.lateralSpeed += bRightDot * impulse * 0.65;
            if (b.isPlayer) {
              b.state.forwardSpeed *= 1 - 0.08 * impactNorm;
            } else if (b.state.forwardSpeed < 0) {
              b.state.forwardSpeed = 0;
            }

            result.playerCollisionIntensity = Math.max(
              result.playerCollisionIntensity,
              impactNorm,
            );
            result.collisionSparks.push({ x: contactX, y: 0.55, z: contactZ });
          }

          a.clamp();
          b.clamp();
        }
      }
    }
  }

  public computeStandings(playerFinished: boolean): void {
    if (!this.isAIActive) {
      this.standings = [];
      this.playerPosition = 1;
      this.opponentsBeaten = 0;
      const solo = this.soloMinimapPool[0];
      solo.x = this.playerPhysics.state.position.x;
      solo.z = this.playerPhysics.state.position.z;
      solo.color = this.playerColorHex;
      this.minimapRacers = this.soloMinimapPool;
      return;
    }

    const entries = this.standingsPool;
    const playerProgress = playerFinished
      ? this.playerPhysics.totalLaps +
        0.5 +
        Math.max(0, 1 - this.playerPhysics.raceTimeMs / 1800000)
      : this.playerPhysics.getTotalProgress();

    const pEntry = entries[0];
    pEntry.id = 'player';
    pEntry.name = 'YOU';
    pEntry.color = this.playerColorHex;
    pEntry.isPlayer = true;
    pEntry.position = 1;
    pEntry.lap = Math.min(this.playerPhysics.currentLap, this.playerPhysics.totalLaps);
    pEntry.finished = playerFinished;
    pEntry.progress = playerProgress;

    for (let i = 0; i < this.aiRacers.length; i++) {
      const ai = this.aiRacers[i];
      const e = entries[i + 1];
      e.id = ai.profile.id;
      e.name = ai.profile.name;
      e.color = ai.profile.colorHex;
      e.isPlayer = false;
      e.position = 1;
      e.lap = Math.min(ai.currentLap, ai.totalLaps);
      e.finished = ai.finished;
      e.progress = ai.getTotalProgress();
    }

    entries.sort((a, b) => b.progress - a.progress);

    for (let i = 0; i < entries.length; i++) {
      entries[i].position = i + 1;
      if (entries[i].isPlayer) {
        this.playerPosition = i + 1;
      }
    }

    this.standings = entries;
    this.opponentsBeaten = Math.max(0, this.totalRacers - this.playerPosition);

    const markers = this.minimapPool;
    for (let i = 0; i < this.aiRacers.length; i++) {
      const ai = this.aiRacers[i];
      const m = markers[i];
      m.id = ai.profile.id;
      m.x = ai.state.position.x;
      m.z = ai.state.position.z;
      m.color = ai.profile.colorHex;
      m.isPlayer = false;
    }
    const pm = markers[this.aiRacers.length];
    pm.id = 'player';
    pm.x = this.playerPhysics.state.position.x;
    pm.z = this.playerPhysics.state.position.z;
    pm.color = this.playerColorHex;
    pm.isPlayer = true;
    this.minimapRacers = markers;
  }

  public dispose(): void {
    this.aiBatch.dispose();
  }
}
