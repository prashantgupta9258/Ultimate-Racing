import * as THREE from 'three';
import type { CarPhysicsState } from './types';
import { createSoftParticleTexture } from './textures';

type SmokeKind = 'smoke' | 'dust';
type GlowKind = 'spark' | 'boost' | 'mote';

interface ParticleSlot<K extends string> {
  active: boolean;
  age: number;
  life: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  kind: K;
}

/**
 * Dual-batch GPU-instanced soft billboard particle system:
 * - Normal-blended volumetric tire smoke & gravel dust puffs
 * - HDR additive emissive sparks, nitrous plasma trails, and sunlit dust motes (bloom-ready)
 * Zero per-frame allocations.
 */
export class RacingParticles {
  public readonly group = new THREE.Group();

  private readonly isMobileDevice: boolean;
  private readonly maxSmoke: number;
  private readonly maxGlow: number;
  private readonly smokeSlots: Array<ParticleSlot<SmokeKind>> = [];
  private readonly glowSlots: Array<ParticleSlot<GlowKind>> = [];

  private readonly smokeMesh: THREE.InstancedMesh;
  private readonly glowMesh: THREE.InstancedMesh;
  private readonly geometry: THREE.PlaneGeometry;
  private readonly softTex: THREE.CanvasTexture;
  private readonly smokeMat: THREE.MeshBasicMaterial;
  private readonly glowMat: THREE.MeshBasicMaterial;

  private readonly dummy = new THREE.Object3D();
  private readonly defaultQuat = new THREE.Quaternion();
  private readonly smokeColor = new THREE.Color(0xe2e8f0);
  private readonly dustColor = new THREE.Color(0xc7a97e);
  private readonly sparkColor = new THREE.Color().setRGB(3.6, 1.95, 0.36);
  private readonly boostCyanColor = new THREE.Color().setRGB(0.65, 2.35, 3.8);
  private readonly boostCoreColor = new THREE.Color().setRGB(3.2, 3.6, 4.2);
  private readonly moteColor = new THREE.Color().setRGB(0.92, 0.84, 0.66);

  private smokeAccumulator = 0;
  private dustAccumulator = 0;
  private boostAccumulator = 0;
  private moteAccumulator = 0;
  private nextSmokeSlot = 0;
  private nextGlowSlot = 0;

  constructor(isMobileDevice = false) {
    this.isMobileDevice = isMobileDevice;
    this.maxSmoke = isMobileDevice ? 72 : 112;
    this.maxGlow = isMobileDevice ? 72 : 112;
    this.softTex = createSoftParticleTexture();
    this.geometry = new THREE.PlaneGeometry(1, 1);

    this.smokeMat = new THREE.MeshBasicMaterial({
      map: this.softTex,
      color: 0xffffff,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.glowMat = new THREE.MeshBasicMaterial({
      map: this.softTex,
      color: 0xffffff,
      toneMapped: false,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.smokeMesh = new THREE.InstancedMesh(this.geometry, this.smokeMat, this.maxSmoke);
    this.glowMesh = new THREE.InstancedMesh(this.geometry, this.glowMat, this.maxGlow);
    this.smokeMesh.frustumCulled = false;
    this.glowMesh.frustumCulled = false;

    this.dummy.scale.setScalar(0);
    this.dummy.updateMatrix();

    for (let i = 0; i < this.maxSmoke; i++) {
      this.smokeSlots.push({
        active: false,
        age: 0,
        life: 0.5,
        x: 0,
        y: -20,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        size: 1,
        kind: 'smoke',
      });
      this.smokeMesh.setMatrixAt(i, this.dummy.matrix);
      this.smokeMesh.setColorAt(i, this.smokeColor);
    }

    for (let i = 0; i < this.maxGlow; i++) {
      this.glowSlots.push({
        active: false,
        age: 0,
        life: 0.4,
        x: 0,
        y: -20,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        size: 1,
        kind: 'spark',
      });
      this.glowMesh.setMatrixAt(i, this.dummy.matrix);
      this.glowMesh.setColorAt(i, this.sparkColor);
    }

    this.smokeMesh.instanceMatrix.needsUpdate = true;
    this.glowMesh.instanceMatrix.needsUpdate = true;
    if (this.smokeMesh.instanceColor) this.smokeMesh.instanceColor.needsUpdate = true;
    if (this.glowMesh.instanceColor) this.glowMesh.instanceColor.needsUpdate = true;

    this.group.add(this.smokeMesh, this.glowMesh);
  }

  private emitSmoke(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    size: number,
    kind: SmokeKind,
  ): void {
    const idx = this.nextSmokeSlot;
    const p = this.smokeSlots[idx];
    this.nextSmokeSlot = (this.nextSmokeSlot + 1) % this.maxSmoke;

    p.active = true;
    p.age = 0;
    p.life = life;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.size = size;
    p.kind = kind;

    this.smokeMesh.setColorAt(idx, kind === 'dust' ? this.dustColor : this.smokeColor);
    if (this.smokeMesh.instanceColor) this.smokeMesh.instanceColor.needsUpdate = true;
  }

  private emitGlow(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    size: number,
    kind: GlowKind,
  ): void {
    const idx = this.nextGlowSlot;
    const p = this.glowSlots[idx];
    this.nextGlowSlot = (this.nextGlowSlot + 1) % this.maxGlow;

    p.active = true;
    p.age = 0;
    p.life = life;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.size = size;
    p.kind = kind;

    const color =
      kind === 'spark'
        ? this.sparkColor
        : kind === 'mote'
          ? this.moteColor
          : Math.random() > 0.42
            ? this.boostCyanColor
            : this.boostCoreColor;
    this.glowMesh.setColorAt(idx, color);
    if (this.glowMesh.instanceColor) this.glowMesh.instanceColor.needsUpdate = true;
  }

  public emitCollisionSparks(x: number, y: number, z: number, count = 6): void {
    for (let i = 0; i < count; i++) {
      this.emitGlow(
        x + (Math.random() - 0.5) * 0.4,
        y + Math.random() * 0.25,
        z + (Math.random() - 0.5) * 0.4,
        (Math.random() - 0.5) * 9.5,
        2.2 + Math.random() * 3.8,
        (Math.random() - 0.5) * 9.5,
        0.24 + Math.random() * 0.16,
        0.38,
        'spark',
      );
    }
  }

  public emitAITireSmoke(car: CarPhysicsState, dt: number): void {
    if (car.driftIntensity < 0.28 || car.speedKmh < 70) return;
    if (Math.random() > dt * 16) return;
    const sinY = Math.sin(car.yaw);
    const cosY = Math.cos(car.yaw);
    const side = Math.random() > 0.5 ? 0.92 : -0.92;
    const rx = car.position.x - sinY * 1.38 - cosY * side;
    const rz = car.position.z - cosY * 1.38 + sinY * side;
    this.emitSmoke(
      rx,
      0.24,
      rz,
      (Math.random() - 0.5) * 1.4,
      0.75 + Math.random() * 0.6,
      (Math.random() - 0.5) * 1.4,
      0.42 + Math.random() * 0.2,
      0.8 + car.driftIntensity * 0.6,
      'smoke',
    );
  }

  public update(
    car: CarPhysicsState,
    dt: number,
    cameraPos?: THREE.Vector3,
    cameraQuat?: THREE.Quaternion,
  ): void {
    const clampedDt = Math.min(dt, 0.05);
    const sinY = Math.sin(car.yaw);
    const cosY = Math.cos(car.yaw);
    const billQuat = cameraQuat ?? this.defaultQuat;

    // 1. HDR glowing electric-cyan Speed Booster plasma particles behind quad exhausts
    if (car.isBoosting) {
      this.boostAccumulator += clampedDt * 62;
      while (this.boostAccumulator >= 1) {
        this.boostAccumulator -= 1;
        for (const side of [-0.35, 0.35]) {
          const ex = car.position.x - sinY * 2.55 - cosY * side;
          const ez = car.position.z - cosY * 2.55 + sinY * side;
          const jetSpeed = 14 + Math.random() * 8;
          this.emitGlow(
            ex + (Math.random() - 0.5) * 0.14,
            0.3 + (Math.random() - 0.5) * 0.08,
            ez + (Math.random() - 0.5) * 0.14,
            -sinY * jetSpeed + (Math.random() - 0.5) * 1.4,
            0.35 + (Math.random() - 0.5) * 0.5,
            -cosY * jetSpeed + (Math.random() - 0.5) * 1.4,
            0.16 + Math.random() * 0.08,
            0.55 + Math.random() * 0.3,
            'boost',
          );
        }
      }
    } else {
      this.boostAccumulator = 0;
    }

    // 2. Soft curling rear-wheel tire smoke during drifting / handbrake slides
    if (car.driftIntensity > 0.25 && car.speedKmh > 18) {
      this.smokeAccumulator += clampedDt * (18 + car.driftIntensity * 28);
      while (this.smokeAccumulator >= 1) {
        this.smokeAccumulator -= 1;
        for (const side of [-0.92, 0.92]) {
          const rx = car.position.x - sinY * 1.38 - cosY * side;
          const rz = car.position.z - cosY * 1.38 + sinY * side;
          this.emitSmoke(
            rx + (Math.random() - 0.5) * 0.25,
            0.25,
            rz + (Math.random() - 0.5) * 0.25,
            (Math.random() - 0.5) * 1.8,
            0.95 + Math.random() * 0.85,
            (Math.random() - 0.5) * 1.8,
            0.5 + Math.random() * 0.25,
            0.95 + car.driftIntensity * 0.85,
            'smoke',
          );
        }
      }
    }

    // 3. Gravel / shoulder dust plumes when running wide on shoulder or rough trap
    const onShoulder = Math.abs(car.lateralOffset) > 33.8 || Boolean(car.onRoughSurface);
    if (onShoulder && car.speedKmh > 35) {
      this.dustAccumulator += clampedDt * 24;
      while (this.dustAccumulator >= 1) {
        this.dustAccumulator -= 1;
        for (const side of [-0.95, 0.95]) {
          const rx = car.position.x - sinY * 1.5 - cosY * side;
          const rz = car.position.z - cosY * 1.5 + sinY * side;
          this.emitSmoke(
            rx + (Math.random() - 0.5) * 0.35,
            0.26,
            rz + (Math.random() - 0.5) * 0.35,
            (Math.random() - 0.5) * 2.2,
            1.15 + Math.random() * 0.9,
            (Math.random() - 0.5) * 2.2,
            0.46 + Math.random() * 0.22,
            1.1,
            'dust',
          );
        }
      }
    } else {
      this.dustAccumulator = 0;
    }

    // 4. HDR barrier scrape sparks
    if (car.wallHitIntensity > 0.35 && car.speedKmh > 25) {
      const side = Math.sign(car.lateralOffset || 1);
      const sx = car.position.x - cosY * side * 1.05;
      const sz = car.position.z + sinY * side * 1.05;
      for (let i = 0; i < 2; i++) {
        this.emitGlow(
          sx,
          0.55 + Math.random() * 0.25,
          sz,
          -sinY * 5 + (Math.random() - 0.5) * 4.5,
          1.9 + Math.random() * 2.8,
          -cosY * 5 + (Math.random() - 0.5) * 4.5,
          0.25 + Math.random() * 0.15,
          0.42,
          'spark',
        );
      }
    }

    // 5. Drifting sunlit atmospheric dust motes around the camera/car (desktop only to keep mobile tile-GPU fillrate maximal)
    if (cameraPos && !this.isMobileDevice) {
      this.moteAccumulator += clampedDt * 6;
      while (this.moteAccumulator >= 1) {
        this.moteAccumulator -= 1;
        this.emitGlow(
          cameraPos.x + (Math.random() - 0.5) * 28,
          1.0 + Math.random() * 6.5,
          cameraPos.z + (Math.random() - 0.5) * 28,
          (Math.random() - 0.5) * 0.6,
          0.12 + Math.random() * 0.25,
          (Math.random() - 0.5) * 0.6,
          1.8 + Math.random() * 1.2,
          0.14 + Math.random() * 0.1,
          'mote',
        );
      }
    }

    // Update volumetric smoke & dust batch
    let smokeUpdated = false;
    for (let i = 0; i < this.maxSmoke; i++) {
      const p = this.smokeSlots[i];
      if (!p.active) continue;
      smokeUpdated = true;

      p.age += clampedDt;
      if (p.age >= p.life) {
        p.active = false;
        this.dummy.scale.setScalar(0);
        this.dummy.position.set(0, -20, 0);
        this.dummy.updateMatrix();
        this.smokeMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }

      p.x += p.vx * clampedDt;
      p.y += p.vy * clampedDt;
      p.z += p.vz * clampedDt;
      p.vx *= 0.95;
      p.vz *= 0.95;

      const norm = p.age / p.life;
      const scale = p.size * (0.65 + norm * 1.75) * (1 - norm * 0.88);
      this.dummy.position.set(p.x, p.y, p.z);
      this.dummy.quaternion.copy(billQuat);
      this.dummy.scale.setScalar(Math.max(0.01, scale));
      this.dummy.updateMatrix();
      this.smokeMesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (smokeUpdated) {
      this.smokeMesh.instanceMatrix.needsUpdate = true;
    }

    // Update HDR emissive glow batch (sparks, nitrous boost flames, sunlit motes)
    let glowUpdated = false;
    for (let i = 0; i < this.maxGlow; i++) {
      const p = this.glowSlots[i];
      if (!p.active) continue;
      glowUpdated = true;

      p.age += clampedDt;
      if (p.age >= p.life) {
        p.active = false;
        this.dummy.scale.setScalar(0);
        this.dummy.position.set(0, -20, 0);
        this.dummy.updateMatrix();
        this.glowMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }

      p.x += p.vx * clampedDt;
      p.y += p.vy * clampedDt;
      p.z += p.vz * clampedDt;
      if (p.kind === 'spark') {
        p.vy -= 9.5 * clampedDt;
      } else if (p.kind === 'boost') {
        p.vx *= 0.92;
        p.vz *= 0.92;
      }

      const norm = p.age / p.life;
      const scale =
        p.kind === 'spark'
          ? p.size * (1 - norm)
          : p.kind === 'mote'
            ? p.size * Math.sin(norm * Math.PI)
            : p.size * (1.2 - norm * 1.05);

      this.dummy.position.set(p.x, p.y, p.z);
      this.dummy.quaternion.copy(billQuat);
      this.dummy.scale.setScalar(Math.max(0.005, scale));
      this.dummy.updateMatrix();
      this.glowMesh.setMatrixAt(i, this.dummy.matrix);
    }
    if (glowUpdated) {
      this.glowMesh.instanceMatrix.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.geometry.dispose();
    this.smokeMat.dispose();
    this.glowMat.dispose();
    this.softTex.dispose();
  }
}
