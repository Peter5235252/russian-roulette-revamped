import * as THREE from 'three';
import {
  StorageInstancedBufferAttribute,
  InstancedMesh,
  MeshBasicNodeMaterial,
} from 'three/webgpu';
import {
  Fn,
  uniform,
  instanceIndex,
  storage,
  bufferAttribute,
  instancedDynamicBufferAttribute,
  float,
  vec3,
  color,
  mix,
  If,
  max,
  clamp,
  length,
  select,
  positionLocal,
} from 'three/tsl';

export class WebGPUComputeSparksSystem {
  public mesh: InstancedMesh | null = null;
  public computeNode: any = null;
  public maxParticles: number = 4096;

  private isWebGLMode: boolean = false;
  private posAttribute: StorageInstancedBufferAttribute | THREE.InstancedBufferAttribute | null = null;
  private velAttribute: StorageInstancedBufferAttribute | THREE.InstancedBufferAttribute | null = null;
  private lifeAttribute: StorageInstancedBufferAttribute | THREE.InstancedBufferAttribute | null = null; // x = life, y = maxLife, z = size, w = bounceCount

  private uDeltaTime = uniform(0.016);
  private uGravity = uniform(15.0);
  private uTableHeight = uniform(0.535);

  private currentHead: number = 0;
  private isInitialized: boolean = false;
  private hasGpuInitialized: boolean = false;
  private qualityScale: number = 1.0;
  private enabled: boolean = true;
  private activeRemainingSec: number = 0;

  constructor(scene: THREE.Scene, maxParticles: number = 4096, isWebGLMode: boolean = false) {
    this.maxParticles = maxParticles;
    this.isWebGLMode = isWebGLMode;
    this.init(scene);
  }

  public setEnabled(enabled: boolean) {
    this.enabled = enabled;
    if (!enabled) {
      this.activeRemainingSec = 0;
      if (this.mesh) this.mesh.visible = false;
    }
  }

  public setQuality(quality: 'low' | 'medium' | 'high' | 'ultra') {
    switch (quality) {
      case 'low': this.qualityScale = 0.45; break;
      case 'medium': this.qualityScale = 0.72; break;
      case 'high': this.qualityScale = 1.0; break;
      case 'ultra': this.qualityScale = 1.4; break;
    }
  }

  private init(scene: THREE.Scene) {
    try {
      const count = this.maxParticles;

      if (this.isWebGLMode) {
        const posAttr = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4);
        posAttr.setUsage(THREE.DynamicDrawUsage);
        const velAttr = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4);
        velAttr.setUsage(THREE.DynamicDrawUsage);
        const lifeAttr = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4);
        lifeAttr.setUsage(THREE.DynamicDrawUsage);
        this.posAttribute = posAttr;
        this.velAttribute = velAttr;
        this.lifeAttribute = lifeAttr;
      } else {
        this.posAttribute = new StorageInstancedBufferAttribute(count, 4);
        this.velAttribute = new StorageInstancedBufferAttribute(count, 4);
        this.lifeAttribute = new StorageInstancedBufferAttribute(count, 4);
      }

      const posArray = this.posAttribute.array as Float32Array;
      const velArray = this.velAttribute.array as Float32Array;
      const lifeArray = this.lifeAttribute.array as Float32Array;

      for (let i = 0; i < count; i++) {
        posArray[i * 4 + 0] = 0;
        posArray[i * 4 + 1] = -100;
        posArray[i * 4 + 2] = 0;
        posArray[i * 4 + 3] = 0;

        velArray[i * 4 + 0] = 0;
        velArray[i * 4 + 1] = 0;
        velArray[i * 4 + 2] = 0;
        velArray[i * 4 + 3] = 0;

        lifeArray[i * 4 + 0] = 2; // inactive at boot (>= maxLife)
        lifeArray[i * 4 + 1] = 1;
        lifeArray[i * 4 + 2] = 0.008;
        lifeArray[i * 4 + 3] = 0;
      }

      let instancePos: any;
      let instanceVel: any;
      let instanceLife: any;

      if (this.isWebGLMode) {
        instancePos = instancedDynamicBufferAttribute(this.posAttribute as THREE.InstancedBufferAttribute, 'vec4');
        instanceVel = instancedDynamicBufferAttribute(this.velAttribute as THREE.InstancedBufferAttribute, 'vec4');
        instanceLife = instancedDynamicBufferAttribute(this.lifeAttribute as THREE.InstancedBufferAttribute, 'vec4');
      } else {
        const posStorage = storage(this.posAttribute as StorageInstancedBufferAttribute, 'vec4', count);
        const velStorage = storage(this.velAttribute as StorageInstancedBufferAttribute, 'vec4', count);
        const lifeStorage = storage(this.lifeAttribute as StorageInstancedBufferAttribute, 'vec4', count);

        // WebGPU Compute Shader for Kinetic Sparks & Shrapnel
        this.computeNode = Fn(() => {
          const idx = instanceIndex;
          const p = posStorage.element(idx);
          const v = velStorage.element(idx);
          const l = lifeStorage.element(idx);

          const currentLife = l.x;
          const maxLife = l.y;

          If(currentLife.lessThan(maxLife), () => {
            l.x.addAssign(this.uDeltaTime);

            // Apply Gravity
            v.y.subAssign(this.uGravity.mul(this.uDeltaTime));

            // Move
            p.x.addAssign(v.x.mul(this.uDeltaTime));
            p.y.addAssign(v.y.mul(this.uDeltaTime));
            p.z.addAssign(v.z.mul(this.uDeltaTime));

            // Physical table bounce collision
            If(p.y.lessThanEqual(this.uTableHeight), () => {
              p.y.assign(this.uTableHeight.add(0.003));
              // Invert Y velocity with restitution loss
              v.y.mulAssign(float(-0.45));
              // Horizontal surface friction
              v.x.mulAssign(float(0.75));
              v.z.mulAssign(float(0.75));
              l.w.addAssign(1.0); // bounce count
            });
          });
        })().compute(count);

        instancePos = bufferAttribute(this.posAttribute, 'vec4');
        instanceVel = bufferAttribute(this.velAttribute, 'vec4');
        instanceLife = bufferAttribute(this.lifeAttribute, 'vec4');
      }

      // High-velocity elongated spark geometry
      const geom = new THREE.BoxGeometry(0.006, 0.018, 0.006);

      const mat = new MeshBasicNodeMaterial();

      const curLife = instanceLife.x;
      const mLife = instanceLife.y;
      const isActive = curLife.lessThan(mLife);
      const lifeRatio = clamp(curLife.div(max(mLife, 0.001)), 0.0, 1.0);

      // Velocity-stretched spark streak with clean zero-scale culling when inactive
      const speedStretch = float(1.0).add(clamp(length(instanceVel.xyz).mul(0.28), 0.0, 2.5));
      const fadeScale = clamp(float(1.0).sub(lifeRatio.mul(0.55)), 0.25, 1.0);
      const activeScale = vec3(fadeScale, fadeScale.mul(speedStretch), fadeScale);
      const finalScale = select(isActive, activeScale, vec3(0.0, 0.0, 0.0));

      mat.positionNode = positionLocal.mul(finalScale).add(instancePos.xyz);

      // Dynamic Incandescent Thermal Color Degradation (White hot -> Gold -> Orange -> Red)
      const cWhite = color(0xffffff);
      const cGold = color(0xffd700);
      const cOrange = color(0xff5500);
      const cRed = color(0x880000);

      const stage1 = mix(cWhite, cGold, clamp(lifeRatio.mul(2.5), 0.0, 1.0));
      const stage2 = mix(stage1, cOrange, clamp(lifeRatio.mul(1.5), 0.0, 1.0));
      const finalColor = mix(stage2, cRed, clamp(lifeRatio, 0.0, 1.0));

      mat.colorNode = finalColor;

      this.mesh = new InstancedMesh(geom, mat, count);
      this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.mesh.frustumCulled = false;
      this.mesh.visible = false;

      scene.add(this.mesh);
      this.isInitialized = true;
    } catch (e) {
      console.warn('Sparks Physics System init fallback:', e);
    }
  }

  public emitSparks(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    count: number = 48,
    speed: number = 4.5,
    spread: number = 0.8,
    lifespan: number = 1.2
  ) {
    if (!this.enabled || !this.posAttribute || !this.velAttribute || !this.lifeAttribute) return;

    const posArray = this.posAttribute.array as Float32Array;
    const velArray = this.velAttribute.array as Float32Array;
    const lifeArray = this.lifeAttribute.array as Float32Array;

    const total = this.maxParticles;
    const spawnAmount = Math.max(1, Math.min(Math.round(count * this.qualityScale), 256));
    const startHead = this.currentHead;

    for (let i = 0; i < spawnAmount; i++) {
      const idx = (startHead + i) % total;

      posArray[idx * 4 + 0] = origin.x + (Math.random() - 0.5) * 0.02;
      posArray[idx * 4 + 1] = origin.y + (Math.random() - 0.5) * 0.02;
      posArray[idx * 4 + 2] = origin.z + (Math.random() - 0.5) * 0.02;
      posArray[idx * 4 + 3] = 0;

      const vx = direction.x * speed + (Math.random() - 0.5) * spread * speed;
      const vy = direction.y * speed + (Math.random() - 0.2) * spread * speed + 1.2;
      const vz = direction.z * speed + (Math.random() - 0.5) * spread * speed;

      velArray[idx * 4 + 0] = vx;
      velArray[idx * 4 + 1] = vy;
      velArray[idx * 4 + 2] = vz;
      velArray[idx * 4 + 3] = 0;

      lifeArray[idx * 4 + 0] = 0.0;
      lifeArray[idx * 4 + 1] = lifespan * (0.6 + Math.random() * 0.8);
      lifeArray[idx * 4 + 2] = 0.008;
      lifeArray[idx * 4 + 3] = 0.0;
    }

    this.currentHead = (startHead + spawnAmount) % total;
    if (!this.isWebGLMode && this.hasGpuInitialized) {
      const firstCount = Math.min(spawnAmount, total - startHead);
      const wrapCount = spawnAmount - firstCount;
      this.posAttribute.addUpdateRange(startHead * 4, firstCount * 4);
      this.velAttribute.addUpdateRange(startHead * 4, firstCount * 4);
      this.lifeAttribute.addUpdateRange(startHead * 4, firstCount * 4);
      if (wrapCount > 0) {
        this.posAttribute.addUpdateRange(0, wrapCount * 4);
        this.velAttribute.addUpdateRange(0, wrapCount * 4);
        this.lifeAttribute.addUpdateRange(0, wrapCount * 4);
      }
    }
    this.posAttribute.needsUpdate = true;
    this.velAttribute.needsUpdate = true;
    this.lifeAttribute.needsUpdate = true;
    this.activeRemainingSec = Math.max(this.activeRemainingSec, lifespan * 1.4 + 0.4);
    if (this.mesh) this.mesh.visible = true;
  }

  private stepWebGLPhysics(dt: number) {
    if (!this.posAttribute || !this.velAttribute || !this.lifeAttribute) return;
    const pos = this.posAttribute.array as Float32Array;
    const vel = this.velAttribute.array as Float32Array;
    const life = this.lifeAttribute.array as Float32Array;
    const count = this.maxParticles;
    const gravDt = 15.0 * dt;
    const tableH = 0.535;
    let anyActive = false;

    for (let i = 0; i < count; i++) {
      const lIdx = i * 4;
      const curLife = life[lIdx];
      const maxLife = life[lIdx + 1];
      if (curLife >= maxLife) continue;

      anyActive = true;
      life[lIdx] = curLife + dt;

      const pIdx = i * 4;
      let vx = vel[pIdx];
      let vy = vel[pIdx + 1] - gravDt;
      let vz = vel[pIdx + 2];

      let px = pos[pIdx] + vx * dt;
      let py = pos[pIdx + 1] + vy * dt;
      let pz = pos[pIdx + 2] + vz * dt;

      if (py <= tableH) {
        py = tableH + 0.003;
        vy *= -0.45;
        vx *= 0.75;
        vz *= 0.75;
        life[lIdx + 3] += 1.0;
      }

      pos[pIdx] = px;
      pos[pIdx + 1] = py;
      pos[pIdx + 2] = pz;
      vel[pIdx] = vx;
      vel[pIdx + 1] = vy;
      vel[pIdx + 2] = vz;
    }

    if (anyActive) {
      this.posAttribute.clearUpdateRanges();
      this.velAttribute.clearUpdateRanges();
      this.lifeAttribute.clearUpdateRanges();
      this.posAttribute.needsUpdate = true;
      this.velAttribute.needsUpdate = true;
      this.lifeAttribute.needsUpdate = true;
    } else {
      this.activeRemainingSec = 0;
      if (this.mesh) this.mesh.visible = false;
    }
  }

  public update(renderer: any, delta: number) {
    if (!this.isInitialized || !renderer) return;
    if (!this.enabled || this.activeRemainingSec <= 0) {
      if (this.mesh && this.mesh.visible) this.mesh.visible = false;
      return;
    }

    const dt = Math.min(delta, 0.05);
    this.activeRemainingSec = Math.max(0, this.activeRemainingSec - dt);
    this.uDeltaTime.value = dt;

    if (this.isWebGLMode) {
      this.stepWebGLPhysics(dt);
      return;
    }

    if (!this.computeNode) return;
    try {
      if (typeof renderer.compute === 'function') {
        renderer.compute(this.computeNode);
        this.hasGpuInitialized = true;
      }
    } catch (e) {}
  }

  public async precompile(renderer: any): Promise<void> {
    if (!this.isInitialized || this.isWebGLMode || !this.computeNode || !renderer) return;
    this.uDeltaTime.value = 0.0;
    if (typeof renderer.compute === 'function') {
      renderer.compute(this.computeNode);
      this.hasGpuInitialized = true;
    }
    if (this.mesh && this.activeRemainingSec <= 0) {
      this.mesh.visible = false;
    }
  }

  public clear() {
    if (!this.posAttribute || !this.velAttribute || !this.lifeAttribute) return;
    const posArray = this.posAttribute.array as Float32Array;
    const velArray = this.velAttribute.array as Float32Array;
    const lifeArray = this.lifeAttribute.array as Float32Array;
    for (let i = 0; i < this.maxParticles; i++) {
      posArray[i * 4 + 1] = -100;
      velArray[i * 4 + 0] = 0;
      velArray[i * 4 + 1] = 0;
      velArray[i * 4 + 2] = 0;
      lifeArray[i * 4 + 0] = lifeArray[i * 4 + 1] + 1;
    }
    this.posAttribute.clearUpdateRanges();
    this.velAttribute.clearUpdateRanges();
    this.lifeAttribute.clearUpdateRanges();
    this.posAttribute.needsUpdate = true;
    this.velAttribute.needsUpdate = true;
    this.lifeAttribute.needsUpdate = true;
    this.currentHead = 0;
    this.activeRemainingSec = 0;
    if (this.mesh) this.mesh.visible = false;
  }

  public dispose(scene: THREE.Scene) {
    if (this.mesh) {
      scene.remove(this.mesh);
      if (this.mesh.geometry) this.mesh.geometry.dispose();
      if (Array.isArray(this.mesh.material)) {
        this.mesh.material.forEach((m) => m.dispose());
      } else if (this.mesh.material) {
        this.mesh.material.dispose();
      }
      this.mesh = null;
    }
  }
}
