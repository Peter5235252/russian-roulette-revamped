import * as THREE from 'three';
import {
  StorageInstancedBufferAttribute,
  InstancedMesh,
  MeshStandardNodeMaterial,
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
  vec4,
  color,
  mix,
  clamp,
  If,
  max,
  min,
  length,
  abs,
  normalize,
  cross,
  select,
  positionLocal,
} from 'three/tsl';

export class WebGPUComputeBloodSystem {
  public mesh: InstancedMesh | null = null;
  public computeNode: any = null;
  public maxParticles: number = 8192;

  private isWebGLMode: boolean = false;
  private posAttribute: StorageInstancedBufferAttribute | THREE.InstancedBufferAttribute | null = null;
  private velAttribute: StorageInstancedBufferAttribute | THREE.InstancedBufferAttribute | null = null;
  private lifeAttribute: StorageInstancedBufferAttribute | THREE.InstancedBufferAttribute | null = null; // x = life, y = maxLife, z = size, w = hasLanded (0 or 1)

  private uDeltaTime = uniform(0.016);
  private uGravity = uniform(9.8);
  private uTableHeight = uniform(0.553);
  private uFloorHeight = uniform(-0.89);
  private uTime = uniform(0);

  private currentHead: number = 0;
  private isInitialized: boolean = false;
  private hasGpuInitialized: boolean = false;
  private qualityScale: number = 1.0;
  private enabled: boolean = true;
  private activeRemainingSec: number = 0;

  constructor(scene: THREE.Scene, maxParticles: number = 8192, isWebGLMode: boolean = false) {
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

      // Initialize all blood particles off-screen / inactive
      const posArray = this.posAttribute.array as Float32Array;
      const velArray = this.velAttribute.array as Float32Array;
      const lifeArray = this.lifeAttribute.array as Float32Array;

      for (let i = 0; i < count; i++) {
        posArray[i * 4 + 0] = 0;
        posArray[i * 4 + 1] = -100; // deep below
        posArray[i * 4 + 2] = 0;
        posArray[i * 4 + 3] = 0;

        velArray[i * 4 + 0] = 0;
        velArray[i * 4 + 1] = 0;
        velArray[i * 4 + 2] = 0;
        velArray[i * 4 + 3] = 0.5; // particle subtype trait (0=mist, 0.5=streak, 1.0=heavy clot)

        lifeArray[i * 4 + 0] = 2; // current life (>= maxLife so inactive at boot)
        lifeArray[i * 4 + 1] = 1; // max life
        lifeArray[i * 4 + 2] = 0.015; // base size
        lifeArray[i * 4 + 3] = 0; // has landed
      }

      let instancePos: any;
      let instanceVel: any;
      let instanceLife: any;

      if (this.isWebGLMode) {
        instancePos = instancedDynamicBufferAttribute(this.posAttribute as THREE.InstancedBufferAttribute, 'vec4');
        instanceVel = instancedDynamicBufferAttribute(this.velAttribute as THREE.InstancedBufferAttribute, 'vec4');
        instanceLife = instancedDynamicBufferAttribute(this.lifeAttribute as THREE.InstancedBufferAttribute, 'vec4');
      } else {
        // Storage nodes for WebGPU TSL compute shader
        const posStorage = storage(this.posAttribute as StorageInstancedBufferAttribute, 'vec4', count);
        const velStorage = storage(this.velAttribute as StorageInstancedBufferAttribute, 'vec4', count);
        const lifeStorage = storage(this.lifeAttribute as StorageInstancedBufferAttribute, 'vec4', count);

        // WebGPU Compute Shader for Blood Physics
        this.computeNode = Fn(() => {
          const idx = instanceIndex;
          const p = posStorage.element(idx);
          const v = velStorage.element(idx);
          const l = lifeStorage.element(idx);

          const currentLife = l.x;
          const maxLife = l.y;
          const hasLanded = l.w;

          // If particle is active (currentLife < maxLife)
          If(currentLife.lessThan(maxLife), () => {
            l.x.addAssign(this.uDeltaTime);

            // If not landed on the surface yet, simulate ballistics (mist experiences stronger drag than heavy clots)
            If(hasLanded.equal(0.0), () => {
              const trait = v.w;
              const dragStep = mix(float(0.955), float(0.991), trait);
              v.y.subAssign(this.uGravity.mul(mix(float(0.68), float(1.12), trait)).mul(this.uDeltaTime));
              v.x.mulAssign(dragStep);
              v.y.mulAssign(dragStep);
              v.z.mulAssign(dragStep);
              p.x.addAssign(v.x.mul(this.uDeltaTime));
              p.y.addAssign(v.y.mul(this.uDeltaTime));
              p.z.addAssign(v.z.mul(this.uDeltaTime));

              // Check table footprint bounds: X [-3.22, 3.22], Z [-2.78, 1.58]
              const inTableX = abs(p.x).lessThanEqual(3.22);
              const inTableZ = p.z.greaterThanEqual(-2.78).and(p.z.lessThanEqual(1.58));
              const onTableFootprint = inTableX.and(inTableZ);

              // Collision against steel table top plane (spill past edges drops to floor)
              If(onTableFootprint.and(p.y.lessThanEqual(this.uTableHeight)).and(p.y.greaterThanEqual(0.38)), () => {
                p.y.assign(this.uTableHeight.add(0.002));
                v.x.assign(0.0);
                v.y.assign(0.0);
                v.z.assign(0.0);
                l.w.assign(1.0); // landed
                l.z.mulAssign(mix(float(1.65), float(2.85), trait));
              });

              // Collision against concrete floor
              If(p.y.lessThanEqual(this.uFloorHeight), () => {
                p.y.assign(this.uFloorHeight.add(0.002));
                v.x.assign(0.0);
                v.y.assign(0.0);
                v.z.assign(0.0);
                l.w.assign(1.0);
                l.z.mulAssign(mix(float(1.85), float(3.15), trait));
              });
            }).Else(() => {
              // Subtle early puddle creep / viscous spreading during first 1.8s
              If(currentLife.lessThan(1.8), () => {
                l.z.addAssign(float(0.008).mul(this.uDeltaTime));
              });
            });
          });
        })().compute(count);

        instancePos = bufferAttribute(this.posAttribute, 'vec4');
        instanceVel = bufferAttribute(this.velAttribute, 'vec4');
        instanceLife = bufferAttribute(this.lifeAttribute, 'vec4');
      }

      // Instanced Mesh Geometry: Faceted organic droplet / clot polyhedron
      const geom = new THREE.OctahedronGeometry(0.013, 0);

      // Node Material with identical TSL vertex & fragment shading on both WebGPU and WebGL 2.0
      const mat = new MeshStandardNodeMaterial();
      mat.flatShading = true;
      mat.roughness = 0.05;
      mat.metalness = 0.16;
      mat.metalnessNode = float(0.16);

      const isLanded = instanceLife.w;
      const curLife = instanceLife.x;
      const mLife = instanceLife.y;
      const isActive = curLife.lessThan(mLife);
      const lifeRatio = curLife.div(mLife.max(0.01)).clamp(0.0, 1.0);
      const trait = instanceVel.w.clamp(0.0, 1.0);

      // Scale droplet dynamically: mist stays fine, fast droplets streak along velocity vector, landed blood flattens into glossy irregular pools
      const sizeScale = instanceLife.z.div(0.013);
      const speed = length(instanceVel.xyz);
      const stretchFactor = float(1.0).add(speed.mul(float(0.35).mix(float(1.05), trait)).clamp(0.0, 4.4));
      const airborneWidth = sizeScale.mul(float(0.55).mix(float(1.05), trait));
      const airborneScale = vec3(airborneWidth, sizeScale.mul(stretchFactor), airborneWidth);
      const landedScale = vec3(sizeScale.mul(2.85), sizeScale.mul(0.085), sizeScale.mul(2.85));

      const activeScale = mix(airborneScale, landedScale, isLanded);
      const finalScale = select(isActive, activeScale, vec3(0.0, 0.0, 0.0));
      const scaledLocal = positionLocal.mul(finalScale);

      // Construct 3D velocity-aligned basis when airborne so sprays streak along real ballistic trajectory
      const safeVel = vec3(instanceVel.x, instanceVel.y.sub(0.002), instanceVel.z);
      const velDir = normalize(safeVel);
      const refAxis = select(abs(velDir.y).lessThan(0.92), vec3(0.0, 1.0, 0.0), vec3(1.0, 0.0, 0.0));
      const basisRight = normalize(cross(refAxis, velDir));
      const basisForward = cross(velDir, basisRight);
      const rotatedAirborne = basisRight
        .mul(scaledLocal.x)
        .add(velDir.mul(scaledLocal.y))
        .add(basisForward.mul(scaledLocal.z));
      const orientedLocal = mix(rotatedAirborne, scaledLocal, isLanded);

      mat.positionNode = orientedLocal.add(instancePos.xyz);

      // Visceral fresh arterial red -> deep venous crimson -> coagulated dark brownish-black scab as blood oxidizes & dries
      const arterialColor = color(0x5d0303);
      const venousColor = color(0x340102);
      const coagulatedColor = color(0x130101);
      const freshTone = mix(arterialColor, venousColor, trait);
      const colorDryFactor = lifeRatio.mul(1.35).clamp(0.0, 1.0);
      mat.colorNode = mix(freshTone, coagulatedColor, colorDryFactor);
      const dryFactor = lifeRatio.mul(1.4).mul(isLanded).clamp(0.0, 1.0);
      mat.roughnessNode = float(0.04).mix(float(0.28), dryFactor);
      mat.emissiveNode = mix(color(0x0b0000), color(0x000000), lifeRatio);

      this.mesh = new InstancedMesh(geom, mat, count);
      this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.mesh.frustumCulled = false;
      this.mesh.castShadow = false;
      this.mesh.receiveShadow = true;
      this.mesh.visible = false;

      scene.add(this.mesh);
      this.isInitialized = true;
    } catch (e) {
      console.warn('Blood Physics System initialization fallback:', e);
    }
  }

  public emitBurst(
    origin: THREE.Vector3,
    direction: THREE.Vector3,
    count: number = 32,
    speed: number = 2.5,
    spread: number = 0.6,
    lifespan: number = 18.0
  ) {
    if (!this.enabled || !this.posAttribute || !this.velAttribute || !this.lifeAttribute) return;

    const posArray = this.posAttribute.array as Float32Array;
    const velArray = this.velAttribute.array as Float32Array;
    const lifeArray = this.lifeAttribute.array as Float32Array;

    const total = this.maxParticles;
    const spawnAmount = Math.max(1, Math.min(Math.round(count * this.qualityScale), 512));
    const startHead = this.currentHead;

    for (let i = 0; i < spawnAmount; i++) {
      const idx = (startHead + i) % total;

      // Subtype mix: 36% fine high-velocity mist, 42% streaking droplets, 22% heavy arterial clots
      const roll = Math.random();
      const trait = roll < 0.36 ? Math.random() * 0.32 : roll < 0.78 ? 0.38 + Math.random() * 0.36 : 0.78 + Math.random() * 0.22;
      const spdMult = trait < 0.35 ? 1.15 + Math.random() * 0.45 : trait < 0.76 ? 0.85 + Math.random() * 0.45 : 0.45 + Math.random() * 0.40;
      const localSpread = spread * (trait < 0.35 ? 1.35 : trait < 0.76 ? 0.85 : 0.65);

      // Offset slightly around wound origin
      posArray[idx * 4 + 0] = origin.x + (Math.random() - 0.5) * 0.05;
      posArray[idx * 4 + 1] = origin.y + (Math.random() - 0.5) * 0.05;
      posArray[idx * 4 + 2] = origin.z + (Math.random() - 0.5) * 0.05;
      posArray[idx * 4 + 3] = 0;

      // Cone velocity around exit direction
      const vx = direction.x * speed * spdMult + (Math.random() - 0.5) * localSpread * speed;
      const vy = direction.y * speed * spdMult + Math.random() * localSpread * speed * 0.75 + 0.32;
      const vz = direction.z * speed * spdMult + (Math.random() - 0.5) * localSpread * speed;

      velArray[idx * 4 + 0] = vx;
      velArray[idx * 4 + 1] = vy;
      velArray[idx * 4 + 2] = vz;
      velArray[idx * 4 + 3] = trait;

      lifeArray[idx * 4 + 0] = 0.0; // life
      lifeArray[idx * 4 + 1] = lifespan + Math.random() * 5.0; // maxLife
      lifeArray[idx * 4 + 2] = trait < 0.35 ? 0.006 + Math.random() * 0.007 : trait < 0.76 ? 0.011 + Math.random() * 0.011 : 0.018 + Math.random() * 0.016;
      lifeArray[idx * 4 + 3] = 0.0; // hasLanded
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
    this.activeRemainingSec = Math.max(this.activeRemainingSec, lifespan + 5.5);
    if (this.mesh) this.mesh.visible = true;
  }

  private stepWebGLPhysics(dt: number) {
    if (!this.posAttribute || !this.velAttribute || !this.lifeAttribute) return;
    const pos = this.posAttribute.array as Float32Array;
    const vel = this.velAttribute.array as Float32Array;
    const life = this.lifeAttribute.array as Float32Array;
    const count = this.maxParticles;
    const grav = 9.8;
    const tableH = 0.553;
    const floorH = -0.89;
    let anyActive = false;

    for (let i = 0; i < count; i++) {
      const lIdx = i * 4;
      const curLife = life[lIdx];
      const maxLife = life[lIdx + 1];
      if (curLife >= maxLife) continue;

      anyActive = true;
      life[lIdx] = curLife + dt;

      if (life[lIdx + 3] === 0) {
        const pIdx = i * 4;
        const trait = Math.max(0, Math.min(1, vel[pIdx + 3] || 0.5));
        const dragStep = 0.955 + (0.991 - 0.955) * trait;
        const gravStep = grav * (0.68 + (1.12 - 0.68) * trait) * dt;
        let vx = vel[pIdx] * dragStep;
        let vy = (vel[pIdx + 1] - gravStep) * dragStep;
        let vz = vel[pIdx + 2] * dragStep;

        let px = pos[pIdx] + vx * dt;
        let py = pos[pIdx + 1] + vy * dt;
        let pz = pos[pIdx + 2] + vz * dt;

        // Collision against steel table top footprint: X [-3.22, 3.22], Z [-2.78, 1.58]
        if (Math.abs(px) <= 3.22 && pz >= -2.78 && pz <= 1.58 && py <= tableH && py >= 0.38) {
          py = tableH + 0.002;
          vx = 0;
          vy = 0;
          vz = 0;
          life[lIdx + 3] = 1.0;
          life[lIdx + 2] *= 1.65 + (2.85 - 1.65) * trait;
        } else if (py <= floorH) {
          py = floorH + 0.002;
          vx = 0;
          vy = 0;
          vz = 0;
          life[lIdx + 3] = 1.0;
          life[lIdx + 2] *= 1.85 + (3.15 - 1.85) * trait;
        }

        pos[pIdx] = px;
        pos[pIdx + 1] = py;
        pos[pIdx + 2] = pz;
        vel[pIdx] = vx;
        vel[pIdx + 1] = vy;
        vel[pIdx + 2] = vz;
      } else if (curLife < 1.8) {
        // Subtle early puddle creep / viscous spreading during first 1.8s
        life[lIdx + 2] += 0.008 * dt;
      }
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

  public update(renderer: any, delta: number, elapsedTime: number) {
    if (!this.isInitialized || !renderer) return;
    if (!this.enabled || this.activeRemainingSec <= 0) {
      if (this.mesh && this.mesh.visible) this.mesh.visible = false;
      return;
    }

    const dt = Math.min(delta, 0.05);
    this.activeRemainingSec = Math.max(0, this.activeRemainingSec - dt);
    this.uDeltaTime.value = dt;
    this.uTime.value = elapsedTime;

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
    } catch (e) {
      // Graceful ignore during context recreation
    }
  }

  public async precompile(renderer: any): Promise<void> {
    if (!this.isInitialized || this.isWebGLMode || !this.computeNode || !renderer) return;
    this.uDeltaTime.value = 0.0;
    this.uTime.value = 0.0;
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
