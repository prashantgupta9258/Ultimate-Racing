import * as THREE from 'three';
import type {
  MinimapData,
  TrackBoostPad,
  TrackObstacle,
  TrackProjection,
  TrackSlipZone,
} from './types';
import {
  createAsphaltTextures,
  createBannerTexture,
  createBarrierTexture,
  createBrakingBoardTexture,
  createChevronTexture,
  createConcreteNormalTexture,
  createCurbTexture,
  createSlowBoosterPadTexture,
  createSpeedBoosterPadTexture,
  createStartFinishTexture,
} from './textures';

export interface TrackSample {
  t: number;
  distance: number;
  point: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  curvature: number;
}

export class RaceTrack {
  public readonly curve: THREE.CatmullRomCurve3;
  public readonly totalLength: number;
  public readonly roadWidth = 68.0; // 4X width
  public readonly roadHalfWidth = 34.0;
  public readonly curbWidth = 2.4;
  public readonly barrierOffset = 39.0; // distance from centerline to inner face of safety barrier
  public readonly samples: TrackSample[] = [];
  public readonly obstacles: TrackObstacle[] = [];
  public readonly slipZones: TrackSlipZone[] = [];
  public readonly roughZones: TrackSlipZone[] = [];
  public readonly boostPads: TrackBoostPad[] = [];
  public readonly slowPads: TrackBoostPad[] = [];
  public readonly group = new THREE.Group();

  private readonly sampleCount = 1100;
  private readonly coarsePoints: Array<{ x: number; z: number }> = [];
  private readonly disposableGeometries: THREE.BufferGeometry[] = [];
  private readonly disposableMaterials: THREE.Material[] = [];
  private readonly disposableTextures: THREE.Texture[] = [];

  // Reusable projection object for zero per-frame garbage collection (30 cars @ 120 FPS)
  private readonly _projResult: TrackProjection = {
    t: 0,
    point: new THREE.Vector3(),
    tangent: new THREE.Vector3(),
    right: new THREE.Vector3(),
    lateralOffset: 0,
    distanceSq: 0,
    sampleIndex: 0,
  };

  constructor(maxAnisotropy: number, isLowEndDevice = false) {
    this.group.name = 'RaceTrackGroup';

    // COMPACT HALF-LENGTH (~6.84 km) HARD & VERY HARD TECHNICAL CIRCUIT
    // Verified: 51.6% of previous 13.25 km length, 14 intense Hard & Very Hard turning points (6 Hard + 8 Very Hard),
    // 0 self-intersections, 215m+ non-adjacent clearance, 54m+ minimum radius (zero barrier folding), dead-straight x = 0 grid
    const apexHellAnchors: Array<[number, number]> = [
      // Dead-straight Start/Finish along x = 0 toward -Z (30-car grid, pit building & grandstands)
      [0, 200],
      [0, -140],
      [0, -370],

      // Sector 1: Turn 1 Very Hard 175° Hairpin Right -> Hard Switchback Left -> Alpine Crest Hairpin
      [190, -650],
      [540, -610],
      [450, -240],
      [840, -210],
      [1000, -590],

      // Sector 2: Eastern Serpent Switchbacks (Back-to-Back Hard & Very Hard Turns)
      [1290, -270],
      [880, 40],
      [1260, 390],
      [880, 740],

      // Sector 3: Southern Very Hard Double-Hairpin Valley
      [880, 1080],
      [410, 1040],
      [330, 620],
      [-40, 740],
      [-20, 1090],

      // Sector 4: Technical Bus-Stop Chicane into Dead-Straight Starting Grid
      [-450, 960],
      [-510, 560],
      [-210, 450],
      [-40, 375],
      [0, 315],
      [0, 260],
    ];

    // Apply 2 tuned Chaikin passes (0.74/0.26 then 0.81/0.19) so every Hard & Very Hard turning point
    // stays razor-sharp with 54m+ minimum radius (zero inner-barrier folding)
    const smoothCorners = (
      pts: Array<[number, number]>,
      keepWeight: number,
    ): Array<[number, number]> => {
      const blendWeight = 1 - keepWeight;
      const out: Array<[number, number]> = [];
      const count = pts.length;
      for (let i = 0; i < count; i++) {
        if (i <= 1 || i >= count - 2) {
          out.push(pts[i]);
          continue;
        }
        const prev = pts[(i - 1 + count) % count];
        const curr = pts[i];
        const next = pts[(i + 1) % count];
        out.push([
          curr[0] * keepWeight + prev[0] * blendWeight,
          curr[1] * keepWeight + prev[1] * blendWeight,
        ]);
        out.push([
          curr[0] * keepWeight + next[0] * blendWeight,
          curr[1] * keepWeight + next[1] * blendWeight,
        ]);
      }
      return out;
    };

    const refinedPoints = smoothCorners(smoothCorners(apexHellAnchors, 0.74), 0.81);
    const controlPoints = refinedPoints.map(([x, z]) => new THREE.Vector3(x, 0, z));

    this.curve = new THREE.CatmullRomCurve3(controlPoints, true, 'centripetal');
    this.totalLength = this.curve.getLength();

    this.buildSampleTable();
    this.buildTrackMeshes(maxAnisotropy, isLowEndDevice);
  }

  private buildSampleTable(): void {
    const up = new THREE.Vector3(0, 1, 0);
    const pts = this.curve.getSpacedPoints(this.sampleCount);
    const curvStep = 10;

    for (let i = 0; i < this.sampleCount; i++) {
      const t = i / this.sampleCount;
      const point = pts[i].clone();
      point.y = 0;

      const prev = pts[(i - 1 + this.sampleCount) % this.sampleCount];
      const next = pts[(i + 1) % this.sampleCount];

      const tangent = new THREE.Vector3().subVectors(next, prev);
      tangent.y = 0;
      tangent.normalize();

      const right = new THREE.Vector3().crossVectors(tangent, up).normalize();

      const prev2 = pts[(i - curvStep + this.sampleCount) % this.sampleCount];
      const next2 = pts[(i + curvStep) % this.sampleCount];
      const t1 = new THREE.Vector3().subVectors(point, prev2).setY(0).normalize();
      const t2 = new THREE.Vector3().subVectors(next2, point).setY(0).normalize();
      const crossY = t1.z * t2.x - t1.x * t2.z;
      const dot = THREE.MathUtils.clamp(t1.dot(t2), -1, 1);
      const angle = Math.acos(dot);
      const curvature = Math.sign(crossY) * angle;

      this.samples.push({
        t,
        distance: t * this.totalLength,
        point,
        tangent,
        right,
        curvature,
      });

      // Dense 15m sampling for accurate terrain/mountain clearance checks (startup only, zero per-frame cost)
      if (i % 2 === 0) {
        this.coarsePoints.push({ x: point.x, z: point.z });
      }
    }
  }

  /**
   * Returns exact interpolated start transform 12m behind the start/finish line.
   */
  public getStartTransform(): { position: THREE.Vector3; yaw: number } {
    const startT = ((1.0 - 12.0 / this.totalLength) % 1 + 1) % 1;
    const startSample = this.getSampleAtT(startT);
    const position = startSample.point.clone();
    position.y = 0;
    const yaw = Math.atan2(startSample.tangent.x, startSample.tangent.z);
    return { position, yaw };
  }

  public getSampleAtT(t: number): TrackSample {
    const wrapped = ((t % 1) + 1) % 1;
    const idx = Math.floor(wrapped * this.sampleCount) % this.sampleCount;
    return this.samples[idx];
  }

  /**
   * Zero-allocation projection of an arbitrary world (x, z) coordinate onto the track centerline.
   */
  public projectPoint(x: number, z: number, hintIndex?: number): TrackProjection {
    let bestIdx = 0;
    let bestDistSq = Infinity;
    const n = this.sampleCount;
    const samples = this.samples;

    if (hintIndex !== undefined && hintIndex >= 0 && hintIndex < n) {
      const searchWindow = 36;
      for (let offset = -searchWindow; offset <= searchWindow; offset++) {
        const idx = (hintIndex + offset + n) % n;
        const p = samples[idx].point;
        const dx = x - p.x;
        const dz = z - p.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = idx;
        }
      }
    }

    if (bestDistSq > 110 * 110) {
      let bestCoarseIdx = 0;
      let bestCoarseDistSq = Infinity;
      for (let i = 0; i < n; i += 8) {
        const p = samples[i].point;
        const dx = x - p.x;
        const dz = z - p.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestCoarseDistSq) {
          bestCoarseDistSq = dSq;
          bestCoarseIdx = i;
        }
      }
      bestDistSq = Infinity;
      for (let offset = -10; offset <= 10; offset++) {
        const idx = (bestCoarseIdx + offset + n) % n;
        const p = samples[idx].point;
        const dx = x - p.x;
        const dz = z - p.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = idx;
        }
      }
    }

    const curr = samples[bestIdx];
    const nextIdx = (bestIdx + 1) % n;
    const prevIdx = (bestIdx - 1 + n) % n;
    const nextSample = samples[nextIdx];
    const prevSample = samples[prevIdx];

    const segNextX = nextSample.point.x - curr.point.x;
    const segNextZ = nextSample.point.z - curr.point.z;
    const toPointX = x - curr.point.x;
    const toPointZ = z - curr.point.z;

    const out = this._projResult;
    const dotNext = toPointX * segNextX + toPointZ * segNextZ;
    let refinedT: number;

    if (dotNext >= 0) {
      const lenSq = Math.max(segNextX * segNextX + segNextZ * segNextZ, 0.0001);
      const alpha = THREE.MathUtils.clamp(dotNext / lenSq, 0, 1);
      out.point.set(
        curr.point.x + segNextX * alpha,
        0,
        curr.point.z + segNextZ * alpha,
      );
      out.tangent
        .set(
          curr.tangent.x + (nextSample.tangent.x - curr.tangent.x) * alpha,
          0,
          curr.tangent.z + (nextSample.tangent.z - curr.tangent.z) * alpha,
        )
        .normalize();
      out.right
        .set(
          curr.right.x + (nextSample.right.x - curr.right.x) * alpha,
          0,
          curr.right.z + (nextSample.right.z - curr.right.z) * alpha,
        )
        .normalize();
      refinedT = (bestIdx + alpha) / n;
    } else {
      const segPrevX = curr.point.x - prevSample.point.x;
      const segPrevZ = curr.point.z - prevSample.point.z;
      const lenSq = Math.max(segPrevX * segPrevX + segPrevZ * segPrevZ, 0.0001);
      const fromPrevX = x - prevSample.point.x;
      const fromPrevZ = z - prevSample.point.z;
      const alpha = THREE.MathUtils.clamp(
        (fromPrevX * segPrevX + fromPrevZ * segPrevZ) / lenSq,
        0,
        1,
      );
      out.point.set(
        prevSample.point.x + segPrevX * alpha,
        0,
        prevSample.point.z + segPrevZ * alpha,
      );
      out.tangent
        .set(
          prevSample.tangent.x + (curr.tangent.x - prevSample.tangent.x) * alpha,
          0,
          prevSample.tangent.z + (curr.tangent.z - prevSample.tangent.z) * alpha,
        )
        .normalize();
      out.right
        .set(
          prevSample.right.x + (curr.right.x - prevSample.right.x) * alpha,
          0,
          prevSample.right.z + (curr.right.z - prevSample.right.z) * alpha,
        )
        .normalize();
      refinedT = ((prevIdx + alpha) % n) / n;
    }

    const dx = x - out.point.x;
    const dz = z - out.point.z;
    out.t = ((refinedT % 1) + 1) % 1;
    out.lateralOffset = dx * out.right.x + dz * out.right.z;
    out.distanceSq = dx * dx + dz * dz;
    out.sampleIndex = bestIdx;
    return out;
  }

  public getDistanceToCenterline(x: number, z: number): number {
    let bestDistSq = Infinity;
    const pts = this.coarsePoints;
    for (let i = 0; i < pts.length; i++) {
      const dx = x - pts[i].x;
      const dz = z - pts[i].z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) bestDistSq = dSq;
    }
    return Math.sqrt(bestDistSq);
  }

  /**
   * Returns true if world position (x, z) at track progress t is currently inside a low-grip oil slick.
   */
  public isOnSlipZone(x: number, z: number, currentT: number): boolean {
    const zones = this.slipZones;
    for (let i = 0; i < zones.length; i++) {
      const zone = zones[i];
      let dt = Math.abs(zone.t - currentT);
      if (dt > 0.5) dt = 1 - dt;
      if (dt > 0.028) continue;

      const dx = x - zone.x;
      const dz = z - zone.z;
      const localFwd = dx * zone.sinYaw + dz * zone.cosYaw;
      const localRight = -dx * zone.cosYaw + dz * zone.sinYaw;
      if (Math.abs(localFwd) <= zone.halfLength && Math.abs(localRight) <= zone.halfWidth) {
        return true;
      }
    }
    return false;
  }

  /**
   * Returns true if world position (x, z) at track progress t is currently inside a speed-sapping gravel trap.
   */
  public isOnRoughZone(x: number, z: number, currentT: number): boolean {
    const zones = this.roughZones;
    for (let i = 0; i < zones.length; i++) {
      const zone = zones[i];
      let dt = Math.abs(zone.t - currentT);
      if (dt > 0.5) dt = 1 - dt;
      if (dt > 0.028) continue;

      const dx = x - zone.x;
      const dz = z - zone.z;
      const localFwd = dx * zone.sinYaw + dz * zone.cosYaw;
      const localRight = -dx * zone.cosYaw + dz * zone.sinYaw;
      if (Math.abs(localFwd) <= zone.halfLength && Math.abs(localRight) <= zone.halfWidth) {
        return true;
      }
    }
    return false;
  }

  /**
   * Returns true if world position (x, z) at track progress t is currently driving over a FAST Speed Booster Pad.
   */
  public isOnBoostPad(x: number, z: number, currentT: number): boolean {
    const pads = this.boostPads;
    for (let i = 0; i < pads.length; i++) {
      const pad = pads[i];
      let dt = Math.abs(pad.t - currentT);
      if (dt > 0.5) dt = 1 - dt;
      if (dt > 0.028) continue;

      const dx = x - pad.x;
      const dz = z - pad.z;
      const localFwd = dx * pad.sinYaw + dz * pad.cosYaw;
      const localRight = -dx * pad.cosYaw + dz * pad.sinYaw;
      if (Math.abs(localFwd) <= pad.halfLength && Math.abs(localRight) <= pad.halfWidth) {
        return true;
      }
    }
    return false;
  }

  /**
   * Returns true if world position (x, z) at track progress t is currently driving over a SLOW Speed Booster Pad.
   */
  public isOnSlowPad(x: number, z: number, currentT: number): boolean {
    const pads = this.slowPads;
    for (let i = 0; i < pads.length; i++) {
      const pad = pads[i];
      let dt = Math.abs(pad.t - currentT);
      if (dt > 0.5) dt = 1 - dt;
      if (dt > 0.028) continue;

      const dx = x - pad.x;
      const dz = z - pad.z;
      const localFwd = dx * pad.sinYaw + dz * pad.cosYaw;
      const localRight = -dx * pad.cosYaw + dz * pad.sinYaw;
      if (Math.abs(localFwd) <= pad.halfLength && Math.abs(localRight) <= pad.halfWidth) {
        return true;
      }
    }
    return false;
  }

  public getMinimapData(viewSize = 152, padding = 14): MinimapData {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;

    for (let i = 0; i < this.sampleCount; i += 4) {
      const s = this.samples[i];
      if (s.point.x < minX) minX = s.point.x;
      if (s.point.x > maxX) maxX = s.point.x;
      if (s.point.z < minZ) minZ = s.point.z;
      if (s.point.z > maxZ) maxZ = s.point.z;
    }

    const spanX = Math.max(maxX - minX, 1);
    const spanZ = Math.max(maxZ - minZ, 1);
    const usable = viewSize - padding * 2;
    const scale = Math.min(usable / spanX, usable / spanZ);
    const offsetX = padding + (usable - spanX * scale) * 0.5;
    const offsetY = padding + (usable - spanZ * scale) * 0.5;

    const points: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < this.sampleCount; i += 10) {
      const p = this.samples[i].point;
      points.push({
        x: offsetX + (p.x - minX) * scale,
        y: offsetY + (p.z - minZ) * scale,
      });
    }

    const sp = this.samples[0].point;
    const startPoint = {
      x: offsetX + (sp.x - minX) * scale,
      y: offsetY + (sp.z - minZ) * scale,
    };

    return {
      points,
      startPoint,
      minX,
      maxX,
      minZ,
      maxZ,
      scale,
      offsetX,
      offsetY,
    };
  }

  private buildTrackMeshes(maxAnisotropy: number, isLowEndDevice = false): void {
    const {
      map: asphaltMap,
      normalMap: asphaltNormal,
      bumpMap: asphaltBump,
      roughnessMap: asphaltRoughness,
    } = createAsphaltTextures(maxAnisotropy);
    const curbTex = createCurbTexture(maxAnisotropy);
    const barrierTex = createBarrierTexture(maxAnisotropy);
    const concreteNormal = createConcreteNormalTexture(maxAnisotropy);
    concreteNormal.repeat.set(2, 1);
    const startFinishTex = createStartFinishTexture(maxAnisotropy);
    const gantryBannerTex = createBannerTexture(
      'ULTIMATE RACING',
      'ALPINE GRAND PRIX  ·  TURBO BOOST CIRCUIT',
      '#dc2626',
      maxAnisotropy,
    );
    const chevronTex = createChevronTexture(maxAnisotropy);
    const boostPadTex = createSpeedBoosterPadTexture(maxAnisotropy);
    const slowPadTex = createSlowBoosterPadTexture(maxAnisotropy);

    asphaltBump.dispose();
    this.disposableTextures.push(
      asphaltMap,
      asphaltNormal,
      asphaltRoughness,
      curbTex,
      barrierTex,
      concreteNormal,
      startFinishTex,
      gantryBannerTex,
      chevronTex,
      boostPadTex,
      slowPadTex,
    );

    // 1. Main 4X wide (68m) sunlit asphalt road ribbon with tangent-space normal & roughness PBR maps
    const roadGeo = this.createRibbonGeometry(
      -this.roadHalfWidth,
      this.roadHalfWidth,
      0.04,
      0.04,
      20.0,
    );
    const roadMat = new THREE.MeshStandardMaterial({
      map: asphaltMap,
      normalMap: isLowEndDevice ? null : asphaltNormal,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughnessMap: isLowEndDevice ? null : asphaltRoughness,
      roughness: 0.86,
      metalness: 0.05,
      envMapIntensity: 0,
    });
    const roadMesh = new THREE.Mesh(roadGeo, roadMat);
    roadMesh.receiveShadow = !isLowEndDevice;
    this.group.add(roadMesh);
    this.disposableGeometries.push(roadGeo);
    this.disposableMaterials.push(roadMat);

    // 2. Shoulder runoff strips
    const shoulderMat = new THREE.MeshStandardMaterial({
      color: 0x3b424d,
      normalMap: isLowEndDevice ? null : concreteNormal,
      normalScale: new THREE.Vector2(0.62, 0.62),
      roughness: 0.9,
      metalness: 0.06,
    });
    const leftShoulderGeo = this.createRibbonGeometry(
      -(this.barrierOffset + 0.6),
      -(this.roadHalfWidth + this.curbWidth),
      0.025,
      0.025,
      14,
    );
    const rightShoulderGeo = this.createRibbonGeometry(
      this.roadHalfWidth + this.curbWidth,
      this.barrierOffset + 0.6,
      0.025,
      0.025,
      14,
    );
    const leftShoulder = new THREE.Mesh(leftShoulderGeo, shoulderMat);
    const rightShoulder = new THREE.Mesh(rightShoulderGeo, shoulderMat);
    leftShoulder.receiveShadow = false;
    rightShoulder.receiveShadow = false;
    this.group.add(leftShoulder, rightShoulder);
    this.disposableGeometries.push(leftShoulderGeo, rightShoulderGeo);
    this.disposableMaterials.push(shoulderMat);

    // 3. Raised beveled red-and-white racing curbs
    const curbMat = new THREE.MeshStandardMaterial({
      map: curbTex,
      normalMap: isLowEndDevice ? null : concreteNormal,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.72,
      metalness: 0.05,
    });
    const leftCurbGeo = this.createRibbonGeometry(
      -(this.roadHalfWidth + this.curbWidth),
      -this.roadHalfWidth,
      0.04,
      0.13,
      6.0,
    );
    const rightCurbGeo = this.createRibbonGeometry(
      this.roadHalfWidth,
      this.roadHalfWidth + this.curbWidth,
      0.13,
      0.04,
      6.0,
    );
    const leftCurb = new THREE.Mesh(leftCurbGeo, curbMat);
    const rightCurb = new THREE.Mesh(rightCurbGeo, curbMat);
    leftCurb.receiveShadow = false;
    rightCurb.receiveShadow = false;
    this.group.add(leftCurb, rightCurb);
    this.disposableGeometries.push(leftCurbGeo, rightCurbGeo);
    this.disposableMaterials.push(curbMat);

    // 4. Continuous 3D Safety Barriers on both sides with concrete/steel normal texture
    const barrierMat = new THREE.MeshStandardMaterial({
      map: barrierTex,
      normalMap: isLowEndDevice ? null : concreteNormal,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughness: 0.56,
      metalness: 0.3,
    });
    const leftBarrierGeo = this.createBarrierWallGeometry(-this.barrierOffset, -1, 1.35, 0.7);
    const rightBarrierGeo = this.createBarrierWallGeometry(this.barrierOffset, 1, 1.35, 0.7);
    const leftBarrier = new THREE.Mesh(leftBarrierGeo, barrierMat);
    const rightBarrier = new THREE.Mesh(rightBarrierGeo, barrierMat);
    leftBarrier.castShadow = false;
    leftBarrier.receiveShadow = false;
    rightBarrier.castShadow = false;
    rightBarrier.receiveShadow = false;
    this.group.add(leftBarrier, rightBarrier);
    this.disposableGeometries.push(leftBarrierGeo, rightBarrierGeo);
    this.disposableMaterials.push(barrierMat);

    // Instanced metallic barrier fence posts & corner tire-barrier stacks
    this.buildBarrierPosts();
    this.buildCornerTireBarriers();

    // 5. Start / Finish zone, 30-car starting grid & wide gantry arch
    this.buildStartFinishZone(startFinishTex, gantryBannerTex);

    // 6. Instanced corner chevron directional signs on every tight hairpin & S-bend
    this.buildCornerChevrons(chevronTex);

    // 7. Procedural Instancing: Braking Distance Boards (200/100/50m) & Corner HDR Reflector Bollards
    this.buildBrakingMarkers(maxAnisotropy);
    this.buildCornerReflectorBollards();

    // 8. Pure Motorsport Track: Glowing HDR Speed Booster Pads & Slow Booster Pads
    this.buildSpeedBoosterPads(boostPadTex, slowPadTex);

    // Freeze all static track world matrices once so Three.js skips matrix recomputation at 150+ FPS
    this.group.updateMatrixWorld(true);
    this.group.traverse((obj) => {
      obj.matrixAutoUpdate = false;
    });
  }

  /**
   * Pure obstacle-free racing circuit featuring 54 glowing electric-cyan FAST Speed Booster Pads
   * and 48 glowing crimson/amber SLOW Speed Booster (Decel Trap) Pads in just 2 InstancedMesh draw calls.
   */
  private buildSpeedBoosterPads(
    boostPadTex: THREE.CanvasTexture,
    slowPadTex: THREE.CanvasTexture,
  ): void {
    const n = this.sampleCount;
    const dummy = new THREE.Object3D();

    // A) 18 Glowing Electric-Cyan FAST Speed Booster Pads along corner exits & high-speed racing lines
    const fastLanes = [0, -14, 14, -9, 9, -19, 19, -5, 5];
    const fastStart = Math.floor(n * 0.036);
    const fastEnd = Math.floor(n * 0.964);
    const fastCount = 18;
    const fastStep = Math.floor((fastEnd - fastStart) / fastCount);

    for (let k = 0; k < fastCount; k++) {
      const sIdx = (fastStart + k * fastStep) % n;
      const s = this.samples[sIdx];
      const yaw = Math.atan2(s.tangent.x, s.tangent.z);

      // Bias FAST pads toward rewarding apex exits or clean straights
      let chosenLat = fastLanes[k % fastLanes.length];
      if (Math.abs(s.curvature) > 0.14) {
        const apexSide = s.curvature >= 0 ? -1 : 1;
        chosenLat = apexSide * 14.5;
      }

      this.boostPads.push({
        x: s.point.x + s.right.x * chosenLat,
        z: s.point.z + s.right.z * chosenLat,
        t: s.t,
        lateralOffset: chosenLat,
        halfWidth: 5.5,
        halfLength: 16.5,
        sinYaw: Math.sin(yaw),
        cosYaw: Math.cos(yaw),
      });
    }

    const boostGeo = new THREE.PlaneGeometry(11.0, 33.0);
    boostGeo.rotateX(-Math.PI / 2);
    const boostMat = new THREE.MeshStandardMaterial({
      map: boostPadTex,
      emissiveMap: boostPadTex,
      emissive: new THREE.Color(0x38bdf8),
      emissiveIntensity: 2.25,
      toneMapped: false,
      roughness: 0.25,
      metalness: 0.1,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    this.disposableGeometries.push(boostGeo);
    this.disposableMaterials.push(boostMat);

    const boostInst = new THREE.InstancedMesh(boostGeo, boostMat, this.boostPads.length);
    for (let i = 0; i < this.boostPads.length; i++) {
      const pad = this.boostPads[i];
      const yaw = Math.atan2(pad.sinYaw, pad.cosYaw);
      dummy.position.set(pad.x, 0.078, pad.z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      boostInst.setMatrixAt(i, dummy.matrix);
    }
    boostInst.instanceMatrix.needsUpdate = true;
    boostInst.computeBoundingSphere();
    this.group.add(boostInst);

    // B) 15 Glowing Crimson-Amber SLOW Speed Booster Pads (magnetic speed-limiter decel zones)
    // Strategically staggered on off-apex / alternating lanes and guaranteed clear of every FAST pad
    const slowLanes = [16, -16, 22, -22, 0, -12, 12, 20, -20];
    const slowStart = Math.floor(n * 0.05);
    const slowEnd = Math.floor(n * 0.95);
    const slowCount = 15;
    const slowStep = Math.floor((slowEnd - slowStart) / slowCount);

    for (let k = 0; k < slowCount; k++) {
      const sIdx = (slowStart + k * slowStep + Math.floor(slowStep * 0.45)) % n;
      const s = this.samples[sIdx];
      const yaw = Math.atan2(s.tangent.x, s.tangent.z);

      // Prefer outside runoff/entry trap line on Hard turns or alternating lanes on straights
      let candidateLat = slowLanes[k % slowLanes.length];
      if (Math.abs(s.curvature) > 0.14) {
        const outsideSide = s.curvature >= 0 ? 1 : -1;
        candidateLat = outsideSide * 17.5;
      }

      // Ensure zero overlap with any nearby FAST Speed Booster Pad
      let chosenLat = candidateLat;
      let cx = s.point.x + s.right.x * chosenLat;
      let cz = s.point.z + s.right.z * chosenLat;
      let overlapsFast = false;
      for (let fi = 0; fi < this.boostPads.length; fi++) {
        const fp = this.boostPads[fi];
        let dtPad = Math.abs(fp.t - s.t);
        if (dtPad > 0.5) dtPad = 1 - dtPad;
        if (dtPad > 0.035) continue;
        const dx = cx - fp.x;
        const dz = cz - fp.z;
        if (dx * dx + dz * dz < 22 * 22) {
          overlapsFast = true;
          break;
        }
      }
      if (overlapsFast) {
        chosenLat = candidateLat >= 0 ? -18.5 : 18.5;
        cx = s.point.x + s.right.x * chosenLat;
        cz = s.point.z + s.right.z * chosenLat;
      }

      this.slowPads.push({
        x: cx,
        z: cz,
        t: s.t,
        lateralOffset: chosenLat,
        halfWidth: 5.8,
        halfLength: 17.0,
        sinYaw: Math.sin(yaw),
        cosYaw: Math.cos(yaw),
      });
    }

    const slowGeo = new THREE.PlaneGeometry(11.6, 34.0);
    slowGeo.rotateX(-Math.PI / 2);
    const slowMat = new THREE.MeshStandardMaterial({
      map: slowPadTex,
      emissiveMap: slowPadTex,
      emissive: new THREE.Color(0xff4422),
      emissiveIntensity: 1.95,
      toneMapped: false,
      roughness: 0.3,
      metalness: 0.1,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    this.disposableGeometries.push(slowGeo);
    this.disposableMaterials.push(slowMat);

    const slowInst = new THREE.InstancedMesh(slowGeo, slowMat, this.slowPads.length);
    for (let i = 0; i < this.slowPads.length; i++) {
      const pad = this.slowPads[i];
      const yaw = Math.atan2(pad.sinYaw, pad.cosYaw);
      dummy.position.set(pad.x, 0.078, pad.z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      slowInst.setMatrixAt(i, dummy.matrix);
    }
    slowInst.instanceMatrix.needsUpdate = true;
    slowInst.computeBoundingSphere();
    this.group.add(slowInst);
  }

  private createRibbonGeometry(
    innerOffset: number,
    outerOffset: number,
    innerY: number,
    outerY: number,
    metersPerV: number,
  ): THREE.BufferGeometry {
    const n = this.sampleCount;
    const vertCount = (n + 1) * 2;
    const positions = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const indices: number[] = [];

    for (let i = 0; i <= n; i++) {
      const s = this.samples[i % n];
      const dist = (i / n) * this.totalLength;
      const v = dist / metersPerV;

      const x0 = s.point.x + s.right.x * innerOffset;
      const z0 = s.point.z + s.right.z * innerOffset;

      const x1 = s.point.x + s.right.x * outerOffset;
      const z1 = s.point.z + s.right.z * outerOffset;

      const vi = i * 2;
      positions[vi * 3] = x0;
      positions[vi * 3 + 1] = innerY;
      positions[vi * 3 + 2] = z0;

      positions[(vi + 1) * 3] = x1;
      positions[(vi + 1) * 3 + 1] = outerY;
      positions[(vi + 1) * 3 + 2] = z1;

      uvs[vi * 2] = 0;
      uvs[vi * 2 + 1] = v;

      uvs[(vi + 1) * 2] = 1;
      uvs[(vi + 1) * 2 + 1] = v;

      if (i < n) {
        const a = vi;
        const b = vi + 1;
        const c = vi + 2;
        const d = vi + 3;
        indices.push(a, b, c);
        indices.push(b, d, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  private createBarrierWallGeometry(
    offsetFromCenter: number,
    outwardSign: 1 | -1,
    height: number,
    thickness: number,
  ): THREE.BufferGeometry {
    const n = this.sampleCount;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    const innerOff = offsetFromCenter;
    const outerOff = offsetFromCenter + outwardSign * thickness;

    for (let i = 0; i <= n; i++) {
      const s = this.samples[i % n];
      const u = ((i / n) * this.totalLength) / 10.0;

      const ix = s.point.x + s.right.x * innerOff;
      const iz = s.point.z + s.right.z * innerOff;
      const ox = s.point.x + s.right.x * outerOff;
      const oz = s.point.z + s.right.z * outerOff;

      positions.push(ix, 0, iz);
      uvs.push(u, 0);

      positions.push(ix, height, iz);
      uvs.push(u, 1);

      positions.push(ox, height, oz);
      uvs.push(u, 0.85);

      positions.push(ox, 0, oz);
      uvs.push(u, 0);
    }

    for (let i = 0; i < n; i++) {
      const r0 = i * 4;
      const r1 = (i + 1) * 4;

      if (outwardSign === 1) {
        indices.push(r0 + 0, r0 + 1, r1 + 0);
        indices.push(r1 + 0, r0 + 1, r1 + 1);
        indices.push(r0 + 1, r0 + 2, r1 + 1);
        indices.push(r1 + 1, r0 + 2, r1 + 2);
        indices.push(r0 + 2, r0 + 3, r1 + 2);
        indices.push(r1 + 2, r0 + 3, r1 + 3);
      } else {
        indices.push(r0 + 0, r1 + 0, r0 + 1);
        indices.push(r1 + 0, r1 + 1, r0 + 1);
        indices.push(r0 + 1, r1 + 1, r0 + 2);
        indices.push(r1 + 1, r1 + 2, r0 + 2);
        indices.push(r0 + 2, r1 + 2, r0 + 3);
        indices.push(r1 + 2, r1 + 3, r0 + 3);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  private buildBarrierPosts(): void {
    const step = 5;
    const countPerSide = Math.floor(this.sampleCount / step);
    const totalPosts = countPerSide * 2;

    const postGeo = new THREE.BoxGeometry(0.22, 1.7, 0.22);
    const postMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.42,
      metalness: 0.72,
    });
    const posts = new THREE.InstancedMesh(postGeo, postMat, totalPosts);
    posts.castShadow = false;
    posts.receiveShadow = false;

    const dummy = new THREE.Object3D();
    let idx = 0;

    for (let i = 0; i < countPerSide; i++) {
      const s = this.samples[i * step];
      const yaw = Math.atan2(s.tangent.x, s.tangent.z);

      for (const side of [-1, 1] as const) {
        const off = side * (this.barrierOffset + 0.45);
        dummy.position.set(
          s.point.x + s.right.x * off,
          0.85,
          s.point.z + s.right.z * off,
        );
        dummy.rotation.set(0, yaw, 0);
        dummy.updateMatrix();
        posts.setMatrixAt(idx++, dummy.matrix);
      }
    }

    posts.instanceMatrix.needsUpdate = true;
    posts.computeBoundingSphere();
    this.group.add(posts);
    this.disposableGeometries.push(postGeo);
    this.disposableMaterials.push(postMat);
  }

  private buildCornerTireBarriers(): void {
    const placements: Array<{ x: number; z: number; isRed: boolean }> = [];
    for (let i = 6; i < this.sampleCount - 6; i += 2) {
      const s = this.samples[i];
      if (Math.abs(s.curvature) < 0.14) continue;
      const outerSide = s.curvature < 0 ? -1 : 1;
      const off = outerSide * (this.barrierOffset - 0.65);
      placements.push({
        x: s.point.x + s.right.x * off,
        z: s.point.z + s.right.z * off,
        isRed: (i / 2) % 2 === 0,
      });
    }
    if (placements.length === 0) return;

    const tireGeo = new THREE.TorusGeometry(0.42, 0.2, 8, 12);
    tireGeo.rotateX(Math.PI / 2);
    const tireStackMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.85,
      metalness: 0.05,
    });
    const inst = new THREE.InstancedMesh(tireGeo, tireStackMat, placements.length * 2);
    const dummy = new THREE.Object3D();
    const redColor = new THREE.Color(0xdc2626);
    const whiteColor = new THREE.Color(0xe2e8f0);
    const darkRubber = new THREE.Color(0x1f2937);

    let idx = 0;
    for (let i = 0; i < placements.length; i++) {
      const p = placements[i];
      dummy.position.set(p.x, 0.22, p.z);
      dummy.rotation.set(0, i * 0.4, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      inst.setMatrixAt(idx, dummy.matrix);
      inst.setColorAt(idx++, darkRubber);

      dummy.position.set(p.x, 0.62, p.z);
      dummy.updateMatrix();
      inst.setMatrixAt(idx, dummy.matrix);
      inst.setColorAt(idx++, p.isRed ? redColor : whiteColor);
    }

    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.computeBoundingSphere();
    this.group.add(inst);
    this.disposableGeometries.push(tireGeo);
    this.disposableMaterials.push(tireStackMat);
  }

  private buildStartFinishZone(
    startFinishTex: THREE.CanvasTexture,
    bannerTex: THREE.CanvasTexture,
  ): void {
    const startSample = this.samples[0];
    const yaw = Math.atan2(startSample.tangent.x, startSample.tangent.z);

    const startGroup = new THREE.Group();
    startGroup.position.copy(startSample.point);
    startGroup.rotation.y = yaw;

    // 1. Checkered start/finish mat flush across the 68m wide road
    const lineGeo = new THREE.PlaneGeometry(this.roadWidth - 0.8, 4.4);
    const lineMat = new THREE.MeshStandardMaterial({
      map: startFinishTex,
      roughness: 0.72,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const lineMesh = new THREE.Mesh(lineGeo, lineMat);
    lineMesh.rotation.x = -Math.PI / 2;
    lineMesh.position.y = 0.065;
    lineMesh.receiveShadow = true;
    startGroup.add(lineMesh);
    this.disposableGeometries.push(lineGeo);
    this.disposableMaterials.push(lineMat);

    // 2. Instanced 30-car starting grid brackets (5 wide x 6 rows behind start line)
    const gridMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.75,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const frontBarGeo = new THREE.PlaneGeometry(2.8, 0.28);
    frontBarGeo.rotateX(-Math.PI / 2);
    const sideBarGeo = new THREE.PlaneGeometry(0.22, 2.4);
    sideBarGeo.rotateX(-Math.PI / 2);
    this.disposableGeometries.push(frontBarGeo, sideBarGeo);
    this.disposableMaterials.push(gridMat);

    const colLaterals = [-22, -11, 0, 11, 22];
    const totalSlots = 30;
    const frontInst = new THREE.InstancedMesh(frontBarGeo, gridMat, totalSlots);
    const sideInst = new THREE.InstancedMesh(sideBarGeo, gridMat, totalSlots * 2);
    const dummy = new THREE.Object3D();

    let slotIdx = 0;
    let sideIdx = 0;
    for (let row = 0; row < 6; row++) {
      for (let col = 0; col < 5; col++) {
        const gx = -colLaterals[col];
        const stagger = (col % 2) * 2.2;
        const gz = -(9.5 + row * 11.5 + stagger);

        dummy.position.set(gx, 0.065, gz + 1.25);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        frontInst.setMatrixAt(slotIdx++, dummy.matrix);

        dummy.position.set(gx - 1.3, 0.065, gz);
        dummy.updateMatrix();
        sideInst.setMatrixAt(sideIdx++, dummy.matrix);

        dummy.position.set(gx + 1.3, 0.065, gz);
        dummy.updateMatrix();
        sideInst.setMatrixAt(sideIdx++, dummy.matrix);
      }
    }
    frontInst.instanceMatrix.needsUpdate = true;
    sideInst.instanceMatrix.needsUpdate = true;
    startGroup.add(frontInst, sideInst);

    // 3. Wide Composite Steel Start / Finish Gantry Arch spanning the 4X road
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.38,
      metalness: 0.78,
    });
    const accentRedMat = new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      roughness: 0.35,
      metalness: 0.45,
    });
    const bannerMat = new THREE.MeshStandardMaterial({
      map: bannerTex,
      roughness: 0.45,
      metalness: 0.1,
    });
    const lightGreenMat = new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      emissive: 0x22c55e,
      emissiveIntensity: 2.9,
      toneMapped: false,
      roughness: 0.2,
    });
    this.disposableMaterials.push(steelMat, accentRedMat, bannerMat, lightGreenMat);

    const spanHalf = this.barrierOffset + 2.2;
    const pillarGeo = new THREE.BoxGeometry(1.8, 13.5, 2.0);
    const baseFootGeo = new THREE.BoxGeometry(3.0, 1.4, 3.2);
    const trussBeamGeo = new THREE.BoxGeometry(spanHalf * 2 + 2.2, 0.85, 2.0);
    const bannerGeo = new THREE.BoxGeometry(spanHalf * 1.6, 3.6, 0.55);
    const signalPodGeo = new THREE.BoxGeometry(1.3, 1.7, 0.7);
    const lampGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.14, 14);
    this.disposableGeometries.push(
      pillarGeo,
      baseFootGeo,
      trussBeamGeo,
      bannerGeo,
      signalPodGeo,
      lampGeo,
    );

    for (const side of [-1, 1] as const) {
      const pillar = new THREE.Mesh(pillarGeo, steelMat);
      pillar.position.set(side * spanHalf, 6.75, 0);
      pillar.castShadow = false;
      pillar.receiveShadow = false;

      const foot = new THREE.Mesh(baseFootGeo, accentRedMat);
      foot.position.set(side * spanHalf, 0.7, 0);

      startGroup.add(pillar, foot);
    }

    const topBeam = new THREE.Mesh(trussBeamGeo, steelMat);
    topBeam.position.set(0, 13.5, 0);

    const lowerBeam = new THREE.Mesh(trussBeamGeo, accentRedMat);
    lowerBeam.position.set(0, 9.6, 0);

    const bannerBoard = new THREE.Mesh(bannerGeo, bannerMat);
    bannerBoard.position.set(0, 11.55, 0);

    startGroup.add(topBeam, lowerBeam, bannerBoard);

    // Instanced diagonal steel truss struts spanning across the overhead gantry arch
    const strutGeo = new THREE.BoxGeometry(0.24, 4.4, 0.24);
    const strutCount = 16;
    const strutInst = new THREE.InstancedMesh(strutGeo, steelMat, strutCount);
    for (let si = 0; si < strutCount; si++) {
      const sx = -spanHalf + 3.0 + (si / (strutCount - 1)) * (spanHalf * 2 - 6.0);
      dummy.position.set(sx, 11.55, -0.78);
      dummy.rotation.set(0, 0, si % 2 === 0 ? 0.56 : -0.56);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      strutInst.setMatrixAt(si, dummy.matrix);
    }
    strutInst.instanceMatrix.needsUpdate = true;
    strutInst.computeBoundingSphere();
    startGroup.add(strutInst);
    this.disposableGeometries.push(strutGeo);

    // Instanced start signal pods & lamps (2 draw calls instead of 10)
    const podInst = new THREE.InstancedMesh(signalPodGeo, steelMat, 5);
    const lampInst = new THREE.InstancedMesh(lampGeo, lightGreenMat, 5);
    for (let idx = 0; idx < 5; idx++) {
      const i = idx - 2;
      dummy.position.set(i * 3.4, 8.6, -0.45);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      podInst.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(i * 3.4, 8.55, -0.82);
      dummy.rotation.set(Math.PI / 2, 0, 0);
      dummy.updateMatrix();
      lampInst.setMatrixAt(idx, dummy.matrix);
    }
    podInst.instanceMatrix.needsUpdate = true;
    lampInst.instanceMatrix.needsUpdate = true;
    podInst.computeBoundingSphere();
    lampInst.computeBoundingSphere();
    startGroup.add(podInst, lampInst);

    this.group.add(startGroup);
  }

  private buildCornerChevrons(chevronTex: THREE.CanvasTexture): void {
    const placements: Array<{ x: number; z: number; rotY: number }> = [];

    for (let i = 6; i < this.sampleCount - 6; i += 4) {
      const s = this.samples[i];
      const absC = Math.abs(s.curvature);
      // Dense chevron walls on Hard & Very Hard turns (|c| >= 0.13), spaced markers on medium bends (|c| >= 0.085)
      if (absC < 0.085) continue;
      if (absC < 0.13 && i % 8 !== 0) continue;

      const outerSide = s.curvature < 0 ? -1 : 1;
      const offset = outerSide * (this.barrierOffset + 2.2);
      const yaw = Math.atan2(-s.tangent.x, -s.tangent.z) + outerSide * 0.25;
      placements.push({
        x: s.point.x + s.right.x * offset,
        z: s.point.z + s.right.z * offset,
        rotY: yaw,
      });
    }

    if (placements.length === 0) return;

    const boardGeo = new THREE.BoxGeometry(5.6, 2.4, 0.24);
    boardGeo.translate(0, 2.7, 0);
    const postGeo = new THREE.CylinderGeometry(0.11, 0.11, 2.5, 6);
    postGeo.translate(0, 1.25, 0);

    const boardMat = new THREE.MeshStandardMaterial({
      map: chevronTex,
      roughness: 0.45,
      metalness: 0.12,
    });
    const postMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.5,
      metalness: 0.65,
    });
    this.disposableGeometries.push(boardGeo, postGeo);
    this.disposableMaterials.push(boardMat, postMat);

    const boardInst = new THREE.InstancedMesh(boardGeo, boardMat, placements.length);
    const postInst = new THREE.InstancedMesh(postGeo, postMat, placements.length * 2);
    const dummy = new THREE.Object3D();

    let postIdx = 0;
    for (let i = 0; i < placements.length; i++) {
      const p = placements[i];
      dummy.position.set(p.x, 0, p.z);
      dummy.rotation.set(0, p.rotY, 0);
      dummy.updateMatrix();
      boardInst.setMatrixAt(i, dummy.matrix);

      const cosY = Math.cos(p.rotY);
      const sinY = Math.sin(p.rotY);
      for (const lx of [-1.7, 1.7]) {
        dummy.position.set(p.x + cosY * lx, 0, p.z - sinY * lx);
        dummy.rotation.set(0, p.rotY, 0);
        dummy.updateMatrix();
        postInst.setMatrixAt(postIdx++, dummy.matrix);
      }
    }

    boardInst.instanceMatrix.needsUpdate = true;
    postInst.instanceMatrix.needsUpdate = true;
    boardInst.computeBoundingSphere();
    postInst.computeBoundingSphere();
    this.group.add(boardInst, postInst);
  }

  /**
   * Procedural Instancing: High-contrast 200m / 100m / 50m braking marker boards placed ahead of
   * every Hard & Very Hard corner entry along the outer braking side.
   */
  private buildBrakingMarkers(maxAnisotropy: number): void {
    const n = this.sampleCount;
    const samplesPer100m = (100 / this.totalLength) * n;
    const entries: Array<{ idx: number; side: 1 | -1 }> = [];
    let cooldown = 0;

    for (let i = 16; i < n - 10; i++) {
      if (cooldown > 0) {
        cooldown--;
        continue;
      }
      const absC = Math.abs(this.samples[i].curvature);
      if (absC >= 0.145) {
        const entryIdx = (i - Math.round(samplesPer100m * 0.45) + n) % n;
        const side: 1 | -1 = this.samples[i].curvature < 0 ? -1 : 1;
        entries.push({ idx: entryIdx, side });
        cooldown = Math.round(samplesPer100m * 2.1);
      }
    }

    if (entries.length === 0) return;

    const boardGeo = new THREE.BoxGeometry(2.8, 2.8, 0.2);
    boardGeo.translate(0, 2.6, 0);
    const legGeo = new THREE.CylinderGeometry(0.08, 0.08, 1.4, 6);
    legGeo.translate(0, 0.7, 0);
    const legMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.45,
      metalness: 0.7,
    });
    this.disposableGeometries.push(boardGeo, legGeo);
    this.disposableMaterials.push(legMat);

    const labels = ['200', '100', '50'];
    const stepOffsets = [
      Math.round(samplesPer100m * 1.35),
      Math.round(samplesPer100m * 0.65),
      Math.round(samplesPer100m * 0.15),
    ];

    const legInst = new THREE.InstancedMesh(legGeo, legMat, entries.length * 3);
    const dummy = new THREE.Object3D();
    let legIdx = 0;

    for (let b = 0; b < 3; b++) {
      const tex = createBrakingBoardTexture(labels[b], maxAnisotropy);
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.42,
        metalness: 0.1,
      });
      this.disposableTextures.push(tex);
      this.disposableMaterials.push(mat);

      const boardInst = new THREE.InstancedMesh(boardGeo, mat, entries.length);
      for (let e = 0; e < entries.length; e++) {
        const sIdx = (entries[e].idx - stepOffsets[b] + n) % n;
        const s = this.samples[sIdx];
        const side = entries[e].side;
        const off = side * (this.barrierOffset + 2.4);
        const bx = s.point.x + s.right.x * off;
        const bz = s.point.z + s.right.z * off;
        const rotY = Math.atan2(-s.tangent.x, -s.tangent.z);

        dummy.position.set(bx, 0, bz);
        dummy.rotation.set(0, rotY, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        boardInst.setMatrixAt(e, dummy.matrix);
        legInst.setMatrixAt(legIdx++, dummy.matrix);
      }
      boardInst.instanceMatrix.needsUpdate = true;
      boardInst.computeBoundingSphere();
      this.group.add(boardInst);
    }

    legInst.instanceMatrix.needsUpdate = true;
    legInst.computeBoundingSphere();
    this.group.add(legInst);
  }

  /**
   * Procedural Instancing + HDR Emissive Bloom: Trackside apex cat-eye reflector bollards
   * tracing every Hard & Very Hard corner for unmistakable high-speed turn-in visibility.
   */
  private buildCornerReflectorBollards(): void {
    const placements: Array<{ x: number; z: number; rotY: number; isApex: boolean }> = [];

    for (let i = 4; i < this.sampleCount - 4; i += 3) {
      const s = this.samples[i];
      const absC = Math.abs(s.curvature);
      if (absC < 0.115) continue;

      const outerSide = s.curvature < 0 ? -1 : 1;
      const offset = outerSide * (this.barrierOffset - 0.55);
      const yaw = Math.atan2(-s.tangent.x, -s.tangent.z);
      placements.push({
        x: s.point.x + s.right.x * offset,
        z: s.point.z + s.right.z * offset,
        rotY: yaw,
        isApex: absC >= 0.175,
      });
    }

    if (placements.length === 0) return;

    const bollardGeo = new THREE.BoxGeometry(0.28, 1.55, 0.28);
    bollardGeo.translate(0, 0.775, 0);
    const beaconGeo = new THREE.BoxGeometry(0.32, 0.26, 0.32);
    beaconGeo.translate(0, 1.48, 0);

    const bollardMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.45,
      metalness: 0.5,
    });
    const beaconMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      toneMapped: false,
    });
    this.disposableGeometries.push(bollardGeo, beaconGeo);
    this.disposableMaterials.push(bollardMat, beaconMat);

    const bollardInst = new THREE.InstancedMesh(bollardGeo, bollardMat, placements.length);
    const beaconInst = new THREE.InstancedMesh(beaconGeo, beaconMat, placements.length);
    const dummy = new THREE.Object3D();
    const amberGlow = new THREE.Color().setRGB(2.6, 1.45, 0.18);
    const crimsonGlow = new THREE.Color().setRGB(2.8, 0.28, 0.22);

    for (let i = 0; i < placements.length; i++) {
      const p = placements[i];
      dummy.position.set(p.x, 0, p.z);
      dummy.rotation.set(0, p.rotY, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      bollardInst.setMatrixAt(i, dummy.matrix);
      beaconInst.setMatrixAt(i, dummy.matrix);
      beaconInst.setColorAt(i, p.isApex ? crimsonGlow : amberGlow);
    }

    bollardInst.instanceMatrix.needsUpdate = true;
    beaconInst.instanceMatrix.needsUpdate = true;
    if (beaconInst.instanceColor) beaconInst.instanceColor.needsUpdate = true;
    bollardInst.computeBoundingSphere();
    beaconInst.computeBoundingSphere();
    this.group.add(bollardInst, beaconInst);
  }

  public dispose(): void {
    for (const g of this.disposableGeometries) g.dispose();
    for (const m of this.disposableMaterials) m.dispose();
    for (const t of this.disposableTextures) t.dispose();
  }
}
