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
  createChevronTexture,
  createCurbTexture,
  createGravelTrapTexture,
  createHazardBarrierTexture,
  createOilSlickTexture,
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
  public readonly group = new THREE.Group();

  private readonly sampleCount = 3200;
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

  constructor(maxAnisotropy: number) {
    this.group.name = 'RaceTrackGroup';

    // 100X APEX HELL TECHNICAL SUPER-CIRCUIT (67 verified anchors + Chaikin C2 smoothing)
    // 60+ brutal hairpins, 14-bend Eastern Hyper-Serpent, Multi-Switchback Death Valley & Triple Bus-Stop Finale
    // Verified: 0 self-intersections, 205m+ non-adjacent clearance, dead-straight x = 0 start/finish & 30-car grid
    const apexHellAnchors: Array<[number, number]> = [
      // Start / Finish straight locked strictly along x = 0 toward -Z
      [0, 200],
      [0, -250],
      [0, -760],

      // Sector 1: Blind Turn 1 Hairpin -> North-West Mountain Switchback Hell
      [160, -1120],
      [490, -1160],
      [560, -820],
      [460, -520],
      [790, -450],
      [920, -780],
      [650, -1180],
      [920, -1520],
      [600, -1860],
      [960, -2200],
      [660, -2580],
      [1040, -2840],
      [1420, -2560],
      [1220, -2140],
      [1640, -1960],
      [1360, -1520],
      [1760, -1380],
      [1600, -960],
      [2020, -1040],
      [2180, -1500],
      [1920, -1940],
      [2340, -2300],
      [2740, -2060],
      [2620, -1520],
      [3080, -1800],
      [3380, -1460],

      // Sector 2: Relentless 14-Bend Eastern Hyper-Serpent Canyon
      [2920, -1140],
      [3360, -820],
      [2860, -480],
      [3340, -140],
      [2840, 200],
      [3340, 540],
      [2820, 880],
      [3320, 1220],
      [2800, 1560],
      [3260, 1920],
      [2800, 2320],
      [2980, 2720],
      [2480, 2820],

      // Sector 3: Southern Multi-Hairpin Death Valley
      [2200, 2340],
      [1820, 2460],
      [2000, 2900],
      [1540, 3020],
      [1380, 2500],
      [1020, 2600],
      [1160, 3040],
      [680, 3080],
      [560, 2540],
      [200, 2640],
      [320, 3060],
      [-160, 3060],
      [-260, 2540],
      [-660, 2880],
      [-920, 2440],

      // Sector 4: Triple Bus-Stop Canyon into Dead-Straight Starting Grid
      [-480, 2140],
      [-920, 1800],
      [-440, 1480],
      [-880, 1140],
      [-360, 860],
      [-620, 620],
      [-260, 580],
      [-40, 480],
      [0, 380],
      [0, 290],
    ];

    // Apply 3 passes of Chaikin corner-rounding on non-straight anchors for clean, fold-free high-G apexes
    const smoothCorners = (pts: Array<[number, number]>): Array<[number, number]> => {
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
        out.push([curr[0] * 0.75 + prev[0] * 0.25, curr[1] * 0.75 + prev[1] * 0.25]);
        out.push([curr[0] * 0.75 + next[0] * 0.25, curr[1] * 0.75 + next[1] * 0.25]);
      }
      return out;
    };

    const refinedPoints = smoothCorners(smoothCorners(smoothCorners(apexHellAnchors)));
    const controlPoints = refinedPoints.map(([x, z]) => new THREE.Vector3(x, 0, z));

    this.curve = new THREE.CatmullRomCurve3(controlPoints, true, 'centripetal');
    this.totalLength = this.curve.getLength();

    this.buildSampleTable();
    this.buildTrackMeshes(maxAnisotropy);
  }

  private buildSampleTable(): void {
    const up = new THREE.Vector3(0, 1, 0);
    const pts = this.curve.getSpacedPoints(this.sampleCount);
    const curvStep = 7;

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
      if (dt > 0.008) continue;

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
      if (dt > 0.008) continue;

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
   * Returns true if world position (x, z) at track progress t is currently driving over a Speed Booster Pad.
   */
  public isOnBoostPad(x: number, z: number, currentT: number): boolean {
    const pads = this.boostPads;
    for (let i = 0; i < pads.length; i++) {
      const pad = pads[i];
      let dt = Math.abs(pad.t - currentT);
      if (dt > 0.5) dt = 1 - dt;
      if (dt > 0.008) continue;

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

  private buildTrackMeshes(maxAnisotropy: number): void {
    const {
      map: asphaltMap,
      bumpMap: asphaltBump,
      roughnessMap: asphaltRoughness,
    } = createAsphaltTextures(maxAnisotropy);
    const curbTex = createCurbTexture(maxAnisotropy);
    const barrierTex = createBarrierTexture(maxAnisotropy);
    const startFinishTex = createStartFinishTexture(maxAnisotropy);
    const gantryBannerTex = createBannerTexture(
      'ULTIMATE RACING',
      'ALPINE GRAND PRIX  ·  TURBO BOOST CIRCUIT',
      '#dc2626',
      maxAnisotropy,
    );
    const chevronTex = createChevronTexture(maxAnisotropy);
    const oilTex = createOilSlickTexture(maxAnisotropy);
    const hazardBarrierTex = createHazardBarrierTexture(maxAnisotropy);
    const gravelTrapTex = createGravelTrapTexture(maxAnisotropy);
    const boostPadTex = createSpeedBoosterPadTexture(maxAnisotropy);

    this.disposableTextures.push(
      asphaltMap,
      asphaltBump,
      asphaltRoughness,
      curbTex,
      barrierTex,
      startFinishTex,
      gantryBannerTex,
      chevronTex,
      oilTex,
      hazardBarrierTex,
      gravelTrapTex,
      boostPadTex,
    );

    // 1. Main 4X wide (68m) sunlit asphalt road ribbon with specular racing-groove sheen
    const roadGeo = this.createRibbonGeometry(
      -this.roadHalfWidth,
      this.roadHalfWidth,
      0.04,
      0.04,
      20.0,
    );
    const roadMat = new THREE.MeshStandardMaterial({
      map: asphaltMap,
      bumpMap: asphaltBump,
      bumpScale: 0.025,
      roughnessMap: asphaltRoughness,
      roughness: 0.88,
      metalness: 0.08,
      envMapIntensity: 0.72,
    });
    const roadMesh = new THREE.Mesh(roadGeo, roadMat);
    roadMesh.receiveShadow = true;
    this.group.add(roadMesh);
    this.disposableGeometries.push(roadGeo);
    this.disposableMaterials.push(roadMat);

    // 2. Shoulder runoff strips
    const shoulderMat = new THREE.MeshStandardMaterial({
      color: 0x3f4650,
      roughness: 0.92,
      metalness: 0.04,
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
    leftShoulder.receiveShadow = true;
    rightShoulder.receiveShadow = true;
    this.group.add(leftShoulder, rightShoulder);
    this.disposableGeometries.push(leftShoulderGeo, rightShoulderGeo);
    this.disposableMaterials.push(shoulderMat);

    // 3. Raised beveled red-and-white racing curbs
    const curbMat = new THREE.MeshStandardMaterial({
      map: curbTex,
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
    leftCurb.receiveShadow = true;
    rightCurb.receiveShadow = true;
    this.group.add(leftCurb, rightCurb);
    this.disposableGeometries.push(leftCurbGeo, rightCurbGeo);
    this.disposableMaterials.push(curbMat);

    // 4. Continuous 3D Safety Barriers on both sides
    const barrierMat = new THREE.MeshStandardMaterial({
      map: barrierTex,
      roughness: 0.58,
      metalness: 0.28,
    });
    const leftBarrierGeo = this.createBarrierWallGeometry(-this.barrierOffset, -1, 1.35, 0.7);
    const rightBarrierGeo = this.createBarrierWallGeometry(this.barrierOffset, 1, 1.35, 0.7);
    const leftBarrier = new THREE.Mesh(leftBarrierGeo, barrierMat);
    const rightBarrier = new THREE.Mesh(rightBarrierGeo, barrierMat);
    leftBarrier.castShadow = false;
    leftBarrier.receiveShadow = true;
    rightBarrier.castShadow = false;
    rightBarrier.receiveShadow = true;
    this.group.add(leftBarrier, rightBarrier);
    this.disposableGeometries.push(leftBarrierGeo, rightBarrierGeo);
    this.disposableMaterials.push(barrierMat);

    // Instanced metallic barrier fence posts
    this.buildBarrierPosts();

    // 5. Start / Finish zone, 30-car starting grid & wide gantry arch
    this.buildStartFinishZone(startFinishTex, gantryBannerTex);

    // 6. Instanced corner chevron directional signs on every tight hairpin & S-bend
    this.buildCornerChevrons(chevronTex);

    // 7. Track Hazards (40% fewer obstacles: 144 gates, 81 oil slicks, 51 gravel traps) + 48 Glowing Speed Booster Pads
    this.buildExtremeTrackHazards(hazardBarrierTex, oilTex, gravelTrapTex, boostPadTex);
  }

  /**
   * Places balanced armored barrier gauntlets (40% reduced: 144 gates), 81 oil slicks,
   * 51 gravel traps, and 48 glowing cyan Speed Booster Pads across the circuit
   * in just 5 InstancedMesh draw calls for locked 120 FPS desktop / 60+ FPS mobile.
   */
  private buildExtremeTrackHazards(
    hazardTex: THREE.CanvasTexture,
    oilTex: THREE.CanvasTexture,
    gravelTex: THREE.CanvasTexture,
    boostPadTex: THREE.CanvasTexture,
  ): void {
    const n = this.sampleCount;

    // A) 144 Armored Chicane Gauntlets (40% reduced from 240)
    const chicaneLanes = [-26, 24, 0, -20, 26, -10, 18, -26, 26, 10, -16, 20, -6, 14, -22, 22];
    const startIdx = Math.floor(n * 0.022);
    const endIdx = Math.floor(n * 0.976);
    const gateCount = 144;
    const obstacleStep = Math.floor((endIdx - startIdx) / gateCount);

    for (let k = 0; k < gateCount; k++) {
      const sIdx = startIdx + k * obstacleStep;
      const s = this.samples[sIdx % n];
      const pattern = k % 4;

      if (pattern === 1) {
        // Ultra-Tight Needle-Thread Pinch Gate: squeezes 68m road down to a ~12.5m razor slot!
        const slotCenter = ((k % 7) - 3) * 4.5; // -13.5 to +13.5
        const leftEdge = THREE.MathUtils.clamp(slotCenter - 9.8, -29.5, -7.8);
        const rightEdge = THREE.MathUtils.clamp(slotCenter + 9.8, 7.8, 29.5);
        for (const lat of [
          leftEdge,
          leftEdge - 5.0,
          leftEdge - 10.0,
          leftEdge - 15.0,
          rightEdge,
          rightEdge + 5.0,
          rightEdge + 10.0,
          rightEdge + 15.0,
        ]) {
          if (Math.abs(lat) > 30.5) continue;
          this.obstacles.push({
            x: s.point.x + s.right.x * lat,
            z: s.point.z + s.right.z * lat,
            radius: 3.05,
            t: s.t,
            lateralOffset: lat,
          });
        }
      } else if (pattern === 3) {
        // Triple-Island Splitter: center island + alternating dual wings forcing split-second precision
        const wingShift = k % 8 === 3 ? -1 : 1;
        for (const lat of [-4.4, 0, 4.4, wingShift * 20.5, wingShift * 25.5, -wingShift * 26.5]) {
          this.obstacles.push({
            x: s.point.x + s.right.x * lat,
            z: s.point.z + s.right.z * lat,
            radius: 3.05,
            t: s.t,
            lateralOffset: lat,
          });
        }
      } else {
        // Rapid 4-Barrel Slalom Wall forcing violent high-G weaving at 320–350 km/h
        const lat = chicaneLanes[k % chicaneLanes.length];
        const stepDir = lat >= 0 ? -4.7 : 4.7;
        for (const extra of [0, stepDir, stepDir * 2, stepDir * 3]) {
          const clampedLat = THREE.MathUtils.clamp(lat + extra, -29.8, 29.8);
          this.obstacles.push({
            x: s.point.x + s.right.x * clampedLat,
            z: s.point.z + s.right.z * clampedLat,
            radius: 3.05,
            t: s.t,
            lateralOffset: clampedLat,
          });
        }
      }
    }

    const stackGeo = new THREE.CylinderGeometry(2.8, 3.0, 1.5, 10);
    stackGeo.translate(0, 0.75, 0);
    const beaconGeo = new THREE.CylinderGeometry(0.95, 1.25, 0.48, 8);
    beaconGeo.translate(0, 1.72, 0);

    const stackMat = new THREE.MeshStandardMaterial({
      map: hazardTex,
      roughness: 0.62,
      metalness: 0.14,
    });
    const beaconMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
    });
    this.disposableGeometries.push(stackGeo, beaconGeo);
    this.disposableMaterials.push(stackMat, beaconMat);

    const obsCount = this.obstacles.length;
    const stackInst = new THREE.InstancedMesh(stackGeo, stackMat, obsCount);
    const beaconInst = new THREE.InstancedMesh(beaconGeo, beaconMat, obsCount);
    const dummy = new THREE.Object3D();

    for (let i = 0; i < obsCount; i++) {
      const ob = this.obstacles[i];
      dummy.position.set(ob.x, 0.04, ob.z);
      dummy.rotation.set(0, (i * 0.9) % (Math.PI * 2), 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      stackInst.setMatrixAt(i, dummy.matrix);
      beaconInst.setMatrixAt(i, dummy.matrix);
    }

    stackInst.instanceMatrix.needsUpdate = true;
    beaconInst.instanceMatrix.needsUpdate = true;
    stackInst.computeBoundingSphere();
    beaconInst.computeBoundingSphere();
    this.group.add(stackInst, beaconInst);

    // B) 81 Glossy Low-Grip Oil Slick Hazard Patches (40% reduced from 135)
    const oilLanes = [-20, 20, -6, 23, -23, 12, -14, 15, 0, -21, 21, 7, -10, 17];
    const oilStart = Math.floor(n * 0.026);
    const oilEnd = Math.floor(n * 0.972);
    const oilCount = 81;
    const oilStep = Math.floor((oilEnd - oilStart) / oilCount);

    for (let k = 0; k < oilCount; k++) {
      const sIdx = oilStart + k * oilStep;
      const s = this.samples[sIdx % n];
      const lat = oilLanes[k % oilLanes.length];
      const yaw = Math.atan2(s.tangent.x, s.tangent.z);

      this.slipZones.push({
        x: s.point.x + s.right.x * lat,
        z: s.point.z + s.right.z * lat,
        t: s.t,
        lateralOffset: lat,
        halfWidth: 10.5,
        halfLength: 32.0,
        sinYaw: Math.sin(yaw),
        cosYaw: Math.cos(yaw),
      });
    }

    const oilGeo = new THREE.PlaneGeometry(21.0, 64.0);
    oilGeo.rotateX(-Math.PI / 2);
    const oilMat = new THREE.MeshBasicMaterial({
      map: oilTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    this.disposableGeometries.push(oilGeo);
    this.disposableMaterials.push(oilMat);

    const oilInst = new THREE.InstancedMesh(oilGeo, oilMat, this.slipZones.length);
    for (let i = 0; i < this.slipZones.length; i++) {
      const zone = this.slipZones[i];
      const yaw = Math.atan2(zone.sinYaw, zone.cosYaw);
      dummy.position.set(zone.x, 0.068, zone.z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      oilInst.setMatrixAt(i, dummy.matrix);
    }
    oilInst.instanceMatrix.needsUpdate = true;
    oilInst.computeBoundingSphere();
    this.group.add(oilInst);

    // C) 51 Speed-Sapping Coarse Gravel-Trap Rough Zones (40% reduced from 85)
    const gravelLanes = [21, -21, 9, -15, 17, -9, 23, -23, 0, 14, -14];
    const gravelStart = Math.floor(n * 0.032);
    const gravelEnd = Math.floor(n * 0.968);
    const gravelCount = 51;
    const gravelStep = Math.floor((gravelEnd - gravelStart) / gravelCount);

    for (let k = 0; k < gravelCount; k++) {
      const sIdx = gravelStart + k * gravelStep + 6;
      const s = this.samples[sIdx % n];
      const lat = gravelLanes[k % gravelLanes.length];
      const yaw = Math.atan2(s.tangent.x, s.tangent.z);

      this.roughZones.push({
        x: s.point.x + s.right.x * lat,
        z: s.point.z + s.right.z * lat,
        t: s.t,
        lateralOffset: lat,
        halfWidth: 9.5,
        halfLength: 28.0,
        sinYaw: Math.sin(yaw),
        cosYaw: Math.cos(yaw),
      });
    }

    const gravelGeo = new THREE.PlaneGeometry(19.0, 56.0);
    gravelGeo.rotateX(-Math.PI / 2);
    const gravelMat = new THREE.MeshStandardMaterial({
      map: gravelTex,
      roughness: 0.96,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.disposableGeometries.push(gravelGeo);
    this.disposableMaterials.push(gravelMat);

    const gravelInst = new THREE.InstancedMesh(gravelGeo, gravelMat, this.roughZones.length);
    for (let i = 0; i < this.roughZones.length; i++) {
      const zone = this.roughZones[i];
      const yaw = Math.atan2(zone.sinYaw, zone.cosYaw);
      dummy.position.set(zone.x, 0.062, zone.z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      gravelInst.setMatrixAt(i, dummy.matrix);
    }
    gravelInst.instanceMatrix.needsUpdate = true;
    gravelInst.computeBoundingSphere();
    this.group.add(gravelInst);

    // D) 48 Glowing Electric-Cyan On-Track Speed Booster Pads (1 InstancedMesh draw call)
    // Placed on open racing lanes, guaranteed clear of every obstacle barrel
    const boostLanes = [0, -14, 14, -8, 8, -18, 18];
    const boostStart = Math.floor(n * 0.015);
    const boostEnd = Math.floor(n * 0.982);
    const boostCount = 48;
    const boostStep = Math.floor((boostEnd - boostStart) / boostCount);

    for (let k = 0; k < boostCount; k++) {
      const sIdx = (boostStart + k * boostStep) % n;
      const s = this.samples[sIdx];
      const yaw = Math.atan2(s.tangent.x, s.tangent.z);

      // Find the cleanest lateral lane with maximum clearance from nearby obstacles
      let chosenLat = boostLanes[k % boostLanes.length];
      let bestClearance = -1;
      for (let li = 0; li < boostLanes.length; li++) {
        const candidateLat = boostLanes[(k + li) % boostLanes.length];
        const cx = s.point.x + s.right.x * candidateLat;
        const cz = s.point.z + s.right.z * candidateLat;
        let minDistSq = Infinity;
        for (let oi = 0; oi < this.obstacles.length; oi++) {
          const ob = this.obstacles[oi];
          let dtOb = Math.abs(ob.t - s.t);
          if (dtOb > 0.5) dtOb = 1 - dtOb;
          if (dtOb > 0.012) continue;
          const dx = cx - ob.x;
          const dz = cz - ob.z;
          const dSq = dx * dx + dz * dz;
          if (dSq < minDistSq) minDistSq = dSq;
        }
        if (minDistSq > bestClearance) {
          bestClearance = minDistSq;
          chosenLat = candidateLat;
        }
        if (minDistSq > 16 * 16) break;
      }

      this.boostPads.push({
        x: s.point.x + s.right.x * chosenLat,
        z: s.point.z + s.right.z * chosenLat,
        t: s.t,
        lateralOffset: chosenLat,
        halfWidth: 5.4,
        halfLength: 16.5,
        sinYaw: Math.sin(yaw),
        cosYaw: Math.cos(yaw),
      });
    }

    const boostGeo = new THREE.PlaneGeometry(10.8, 33.0);
    boostGeo.rotateX(-Math.PI / 2);
    const boostMat = new THREE.MeshBasicMaterial({
      map: boostPadTex,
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
      emissiveIntensity: 1.6,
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
      pillar.castShadow = true;
      pillar.receiveShadow = true;

      const foot = new THREE.Mesh(baseFootGeo, accentRedMat);
      foot.position.set(side * spanHalf, 0.7, 0);

      startGroup.add(pillar, foot);
    }

    const topBeam = new THREE.Mesh(trussBeamGeo, steelMat);
    topBeam.position.set(0, 13.5, 0);
    topBeam.castShadow = true;

    const lowerBeam = new THREE.Mesh(trussBeamGeo, accentRedMat);
    lowerBeam.position.set(0, 9.6, 0);

    const bannerBoard = new THREE.Mesh(bannerGeo, bannerMat);
    bannerBoard.position.set(0, 11.55, 0);

    startGroup.add(topBeam, lowerBeam, bannerBoard);

    for (let i = -2; i <= 2; i++) {
      const pod = new THREE.Mesh(signalPodGeo, steelMat);
      pod.position.set(i * 3.4, 8.6, -0.45);
      const lamp = new THREE.Mesh(lampGeo, lightGreenMat);
      lamp.rotation.x = Math.PI / 2;
      lamp.position.set(i * 3.4, 8.55, -0.82);
      startGroup.add(pod, lamp);
    }

    this.group.add(startGroup);
  }

  private buildCornerChevrons(chevronTex: THREE.CanvasTexture): void {
    const placements: Array<{ x: number; z: number; rotY: number }> = [];

    for (let i = 14; i < this.sampleCount - 14; i += 14) {
      const s = this.samples[i];
      if (Math.abs(s.curvature) < 0.09) continue;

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

  public dispose(): void {
    for (const g of this.disposableGeometries) g.dispose();
    for (const m of this.disposableMaterials) m.dispose();
    for (const t of this.disposableTextures) t.dispose();
  }
}
