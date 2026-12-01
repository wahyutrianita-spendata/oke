import * as THREE from 'three';

interface Particle {
  active: boolean;
  life: number;
  maxLife: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  startScale: number;
  endScale: number;
}

const MAX_FLAME_PARTICLES = 180;
const MAX_SMOKE_PARTICLES = 160;

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

export class RaceParticleSystem {
  public readonly group = new THREE.Group();

  private flameMesh: THREE.InstancedMesh;
  private smokeMesh: THREE.InstancedMesh;
  private flamePool: Particle[] = [];
  private smokePool: Particle[] = [];
  private flameCursor = 0;
  private smokeCursor = 0;

  private flameGeo: THREE.SphereGeometry;
  private flameMat: THREE.MeshBasicMaterial;
  private smokeGeo: THREE.DodecahedronGeometry;
  private smokeMat: THREE.MeshBasicMaterial;

  constructor() {
    this.flameGeo = new THREE.SphereGeometry(0.24, 8, 6);
    this.flameMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.flameMesh = new THREE.InstancedMesh(this.flameGeo, this.flameMat, MAX_FLAME_PARTICLES);
    this.flameMesh.frustumCulled = false;

    this.smokeGeo = new THREE.DodecahedronGeometry(0.32, 0);
    this.smokeMat = new THREE.MeshBasicMaterial({
      color: 0xb8c4e0,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    });
    this.smokeMesh = new THREE.InstancedMesh(this.smokeGeo, this.smokeMat, MAX_SMOKE_PARTICLES);
    this.smokeMesh.frustumCulled = false;

    for (let i = 0; i < MAX_FLAME_PARTICLES; i++) {
      this.flamePool.push({
        active: false,
        life: 0,
        maxLife: 0.25,
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        startScale: 1,
        endScale: 0.1,
      });
      _dummy.position.set(0, -100, 0);
      _dummy.scale.setScalar(0.001);
      _dummy.updateMatrix();
      this.flameMesh.setMatrixAt(i, _dummy.matrix);
      this.flameMesh.setColorAt(i, _color.setHex(0x38bdf8));
    }

    for (let i = 0; i < MAX_SMOKE_PARTICLES; i++) {
      this.smokePool.push({
        active: false,
        life: 0,
        maxLife: 0.5,
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        startScale: 0.4,
        endScale: 1.8,
      });
      _dummy.position.set(0, -100, 0);
      _dummy.scale.setScalar(0.001);
      _dummy.updateMatrix();
      this.smokeMesh.setMatrixAt(i, _dummy.matrix);
    }

    this.group.add(this.flameMesh, this.smokeMesh);
  }

  public spawnNitroFlame(
    carX: number,
    carY: number,
    carZ: number,
    heading: number,
    driftYaw: number,
    carSpeed: number,
  ): void {
    const yaw = heading + driftYaw;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);

    // Emit from dual rear exhausts (-2.35 forward, +/- 0.48 right)
    for (const side of [-0.48, 0.48]) {
      const p = this.flamePool[this.flameCursor];
      this.flameCursor = (this.flameCursor + 1) % MAX_FLAME_PARTICLES;

      p.active = true;
      p.life = 0;
      p.maxLife = 0.14 + Math.random() * 0.1;
      p.x = carX - fx * 2.38 + rx * side + (Math.random() - 0.5) * 0.08;
      p.y = carY + 0.34 + (Math.random() - 0.5) * 0.06;
      p.z = carZ - fz * 2.38 + rz * side + (Math.random() - 0.5) * 0.08;

      const exhaustPush = Math.max(12, carSpeed * 0.35 + 14);
      p.vx = -fx * exhaustPush + (Math.random() - 0.5) * 1.8;
      p.vy = 0.4 + Math.random() * 0.9;
      p.vz = -fz * exhaustPush + (Math.random() - 0.5) * 1.8;
      p.startScale = 0.85 + Math.random() * 0.35;
      p.endScale = 0.05;
    }
  }

  public spawnDriftSmoke(
    carX: number,
    carY: number,
    carZ: number,
    heading: number,
    driftYaw: number,
  ): void {
    const yaw = heading + driftYaw;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);

    // Emit from dual rear tires (-1.36 forward, +/- 0.98 right)
    for (const side of [-0.98, 0.98]) {
      const p = this.smokePool[this.smokeCursor];
      this.smokeCursor = (this.smokeCursor + 1) % MAX_SMOKE_PARTICLES;

      p.active = true;
      p.life = 0;
      p.maxLife = 0.38 + Math.random() * 0.22;
      p.x = carX - fx * 1.38 + rx * side + (Math.random() - 0.5) * 0.2;
      p.y = carY + 0.22;
      p.z = carZ - fz * 1.38 + rz * side + (Math.random() - 0.5) * 0.2;

      p.vx = (Math.random() - 0.5) * 2.4;
      p.vy = 1.4 + Math.random() * 1.2;
      p.vz = (Math.random() - 0.5) * 2.4;
      p.startScale = 0.55;
      p.endScale = 2.1 + Math.random() * 0.6;
    }
  }

  public update(dt: number): void {
    // Update flames
    for (let i = 0; i < MAX_FLAME_PARTICLES; i++) {
      const p = this.flamePool[i];
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        _dummy.position.set(0, -100, 0);
        _dummy.scale.setScalar(0.001);
        _dummy.updateMatrix();
        this.flameMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      const u = p.life / p.maxLife;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const scale = p.startScale + (p.endScale - p.startScale) * u;
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(scale, scale, scale * 1.6);
      _dummy.updateMatrix();
      this.flameMesh.setMatrixAt(i, _dummy.matrix);

      // Core white-cyan -> outer electric blue
      if (u < 0.3) _color.setHex(0xe0f2fe);
      else if (u < 0.7) _color.setHex(0x38bdf8);
      else _color.setHex(0x3b82f6);
      this.flameMesh.setColorAt(i, _color);
    }
    this.flameMesh.instanceMatrix.needsUpdate = true;
    if (this.flameMesh.instanceColor) this.flameMesh.instanceColor.needsUpdate = true;

    // Update smoke
    for (let i = 0; i < MAX_SMOKE_PARTICLES; i++) {
      const p = this.smokePool[i];
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        _dummy.position.set(0, -100, 0);
        _dummy.scale.setScalar(0.001);
        _dummy.updateMatrix();
        this.smokeMesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }
      const u = p.life / p.maxLife;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const scale = (p.startScale + (p.endScale - p.startScale) * u) * (1 - u * 0.35);
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(u * 2.0, u * 1.5, 0);
      _dummy.scale.setScalar(Math.max(0.01, scale));
      _dummy.updateMatrix();
      this.smokeMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.smokeMesh.instanceMatrix.needsUpdate = true;
  }

  public dispose(): void {
    this.flameGeo.dispose();
    this.flameMat.dispose();
    this.smokeGeo.dispose();
    this.smokeMat.dispose();
  }
}
