import * as THREE from 'three';
import type { CarPhysicsState } from './types';

type ParticleKind = 'smoke' | 'spark' | 'boost';

interface ParticleSlot {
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
  kind: ParticleKind;
}

/**
 * Pooled InstancedMesh particle emitter for rear tire drift smoke, barrier sparks,
 * and electric-cyan Speed Booster nitrous jet trails. Zero per-frame allocations.
 */
export class RacingParticles {
  public readonly group = new THREE.Group();

  private readonly maxParticles = 128;
  private readonly slots: ParticleSlot[] = [];
  private readonly mesh: THREE.InstancedMesh;
  private readonly geometry: THREE.DodecahedronGeometry;
  private readonly material: THREE.MeshBasicMaterial;
  private readonly dummy = new THREE.Object3D();
  private readonly smokeColor = new THREE.Color(0xe2e8f0);
  private readonly sparkColor = new THREE.Color(0xfbbf24);
  private readonly boostCyanColor = new THREE.Color(0x38bdf8);
  private readonly boostCoreColor = new THREE.Color(0xe0f2fe);
  private spawnAccumulator = 0;
  private boostSpawnAccumulator = 0;
  private nextSlot = 0;

  constructor() {
    this.geometry = new THREE.DodecahedronGeometry(0.26, 0);
    this.material = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
    });
    this.mesh = new THREE.InstancedMesh(this.geometry, this.material, this.maxParticles);
    this.mesh.frustumCulled = false;

    this.dummy.scale.setScalar(0);
    this.dummy.updateMatrix();

    for (let i = 0; i < this.maxParticles; i++) {
      this.slots.push({
        active: false,
        age: 0,
        life: 0.5,
        x: 0,
        y: -10,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        size: 1,
        kind: 'smoke',
      });
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      this.mesh.setColorAt(i, this.smokeColor);
    }

    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.group.add(this.mesh);
  }

  private emit(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    life: number,
    size: number,
    kind: ParticleKind,
  ): void {
    const slotIdx = this.nextSlot;
    const p = this.slots[slotIdx];
    this.nextSlot = (this.nextSlot + 1) % this.maxParticles;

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
        : kind === 'boost'
          ? Math.random() > 0.42
            ? this.boostCyanColor
            : this.boostCoreColor
          : this.smokeColor;
    this.mesh.setColorAt(slotIdx, color);
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  public emitCollisionSparks(x: number, y: number, z: number, count = 5): void {
    for (let i = 0; i < count; i++) {
      this.emit(
        x + (Math.random() - 0.5) * 0.4,
        y + Math.random() * 0.25,
        z + (Math.random() - 0.5) * 0.4,
        (Math.random() - 0.5) * 8.5,
        2.0 + Math.random() * 3.4,
        (Math.random() - 0.5) * 8.5,
        0.24 + Math.random() * 0.14,
        0.34,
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
    this.emit(
      rx,
      0.2,
      rz,
      (Math.random() - 0.5) * 1.4,
      0.75 + Math.random() * 0.6,
      (Math.random() - 0.5) * 1.4,
      0.38 + Math.random() * 0.18,
      0.7 + car.driftIntensity * 0.5,
      'smoke',
    );
  }

  public update(car: CarPhysicsState, dt: number): void {
    const clampedDt = Math.min(dt, 0.05);
    const sinY = Math.sin(car.yaw);
    const cosY = Math.cos(car.yaw);

    // Emit glowing electric-cyan Speed Booster jet particles behind the quad exhausts
    if (car.isBoosting) {
      this.boostSpawnAccumulator += clampedDt * 58;
      while (this.boostSpawnAccumulator >= 1) {
        this.boostSpawnAccumulator -= 1;
        for (const side of [-0.35, 0.35]) {
          const ex = car.position.x - sinY * 2.55 - cosY * side;
          const ez = car.position.z - cosY * 2.55 + sinY * side;
          const jetSpeed = 14 + Math.random() * 8;
          this.emit(
            ex + (Math.random() - 0.5) * 0.14,
            0.29 + (Math.random() - 0.5) * 0.08,
            ez + (Math.random() - 0.5) * 0.14,
            -sinY * jetSpeed + (Math.random() - 0.5) * 1.4,
            0.35 + (Math.random() - 0.5) * 0.5,
            -cosY * jetSpeed + (Math.random() - 0.5) * 1.4,
            0.16 + Math.random() * 0.08,
            0.48 + Math.random() * 0.28,
            'boost',
          );
        }
      }
    } else {
      this.boostSpawnAccumulator = 0;
    }

    // Emit rear-wheel smoke during drifting / handbrake slides
    if (car.driftIntensity > 0.25 && car.speedKmh > 18) {
      this.spawnAccumulator += clampedDt * (18 + car.driftIntensity * 28);
      while (this.spawnAccumulator >= 1) {
        this.spawnAccumulator -= 1;
        for (const side of [-0.92, 0.92]) {
          const rx = car.position.x - sinY * 1.38 - cosY * side;
          const rz = car.position.z - cosY * 1.38 + sinY * side;
          this.emit(
            rx + (Math.random() - 0.5) * 0.25,
            0.22,
            rz + (Math.random() - 0.5) * 0.25,
            (Math.random() - 0.5) * 1.8,
            0.9 + Math.random() * 0.8,
            (Math.random() - 0.5) * 1.8,
            0.48 + Math.random() * 0.25,
            0.85 + car.driftIntensity * 0.75,
            'smoke',
          );
        }
      }
    }

    // Emit bright sparks on barrier scrape
    if (car.wallHitIntensity > 0.35 && car.speedKmh > 25) {
      const side = Math.sign(car.lateralOffset || 1);
      const sx = car.position.x - cosY * side * 1.05;
      const sz = car.position.z + sinY * side * 1.05;
      for (let i = 0; i < 2; i++) {
        this.emit(
          sx,
          0.55 + Math.random() * 0.25,
          sz,
          -sinY * 5 + (Math.random() - 0.5) * 4,
          1.8 + Math.random() * 2.5,
          -cosY * 5 + (Math.random() - 0.5) * 4,
          0.25 + Math.random() * 0.15,
          0.35,
          'spark',
        );
      }
    }

    // Update all active pooled slots
    let anyUpdated = false;
    for (let i = 0; i < this.maxParticles; i++) {
      const p = this.slots[i];
      if (!p.active) continue;
      anyUpdated = true;

      p.age += clampedDt;
      if (p.age >= p.life) {
        p.active = false;
        this.dummy.scale.setScalar(0);
        this.dummy.position.set(0, -10, 0);
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(i, this.dummy.matrix);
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
      } else {
        p.vx *= 0.96;
        p.vz *= 0.96;
      }

      const norm = p.age / p.life;
      const scale =
        p.kind === 'spark'
          ? p.size * (1 - norm)
          : p.kind === 'boost'
            ? p.size * (1.15 - norm * 1.05)
            : p.size * (0.65 + norm * 1.45) * (1 - norm * 0.88);

      this.dummy.position.set(p.x, p.y, p.z);
      this.dummy.rotation.set(norm * 2, norm * 3, 0);
      this.dummy.scale.setScalar(Math.max(0.01, scale));
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }

    if (anyUpdated) {
      this.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
