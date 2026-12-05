import * as THREE from 'three';
import { RenderPipeline, BlendMode } from 'three/webgpu';
import {
  Fn,
  pass,
  mrt,
  output,
  normalView,
  metalness,
  roughness,
  uniform,
  vec2,
  vec3,
  vec4,
  float,
  int,
  mix,
  screenUV,
  uv,
  length,
  smoothstep,
  convertToTexture,
  clamp,
  abs,
  max,
  min,
  select,
  Loop,
  If,
  screenCoordinate,
  interleavedGradientNoise,
  getViewPosition,
  getScreenPosition,
  perspectiveDepthToViewZ,
} from 'three/tsl';
import { ao } from 'three/examples/jsm/tsl/display/GTAONode.js';
import { ssr } from 'three/examples/jsm/tsl/display/SSRNode.js';
import { bloom } from 'three/examples/jsm/tsl/display/BloomNode.js';
import { fxaa } from 'three/examples/jsm/tsl/display/FXAANode.js';
import { smaa } from 'three/examples/jsm/tsl/display/SMAANode.js';
import { film } from 'three/examples/jsm/tsl/display/FilmNode.js';
import { chromaticAberration } from 'three/examples/jsm/tsl/display/ChromaticAberrationNode.js';
import { fsr1 } from 'three/examples/jsm/tsl/display/FSR1Node.js';
import { ControllerSettings } from '../controller';
import { perfLog, perfSpan } from './perfMarks';

interface CachedGraph {
  outputNode: any;
  scenePass: any;
  mrtActive: boolean;
  disposables: any[];
  mbSamples: number;
}

/** Hard cap on graphs kept alive (the live graph plus recently used ones, e.g. the previous toggle state). Each owns its own render targets (GTAO/SSR/bloom/scene). */
const MAX_CACHED_GRAPHS = 5;

/**
 * Approximate render-target bytes one graph holds per internal-resolution pixel. Measured on WebGPU via
 * renderer.info.memory.texturesSize: Ultra (native) ~117 B/px, High/Cinematic (upscaled) ~210-225 B/px
 * (GTAO/SSR/bloom/MRT scene targets). 160 is a middle estimate.
 */
const GRAPH_BYTES_PER_PIXEL = 160;

/** Render-target memory budget (MB) for all cached graphs, by rough hardware tier. Undefined tier uses the standard budget. */
export const graphCacheBudgetMB = (tier?: string): number => {
  switch (tier) {
    case 'high_throughput': return 1024;
    case 'constrained_integrated': return 384;
    case 'software_emulated': return 0; // live graph only
    case 'standard_desktop':
    default: return 768;
  }
};

/** Internal render scale for a spatial-upscaling preset (single source of truth for Arena3D). */
export const upscalingPresetScale = (preset: string | undefined): number => {
  switch (preset) {
    case 'native': return 1.0;
    case 'ultra_quality': return 0.88;
    case 'balanced': return 0.67;
    case 'performance': return 0.5;
    case 'quality':
    default: return 0.77;
  }
};

export class WebGPUAdvancedPipeline {
  public renderPipeline: RenderPipeline | null = null;
  public scenePass: any = null;

  public uVelocity = uniform(vec2(0.0, 0.0));
  public uMotionBlurSamples = uniform(int(8));
  public uMotionBlurEnabled = uniform(1.0);
  public uMotionBlurShutter = uniform(0.5);
  public uMbMaxRadius = uniform(0.042);
  public uFrameHasMotion = uniform(0.0);

  public uCurrProjInv = uniform(new THREE.Matrix4());
  public uPrevProj = uniform(new THREE.Matrix4());
  public uCurrViewToPrevView = uniform(new THREE.Matrix4());
  public uCameraNear = uniform(0.1);
  public uCameraFar = uniform(160.0);

  public uAoIntensity = uniform(1.0);
  public uSsrIntensity = uniform(1.0);
  public uBloomIntensity = uniform(0.35);
  public uAberrationStrength = uniform(0.08);
  public uVignetteStrength = uniform(0.28);

  private currentKey: string = '';
  private mrtActive: boolean = false;
  private motionBlurScale: number = 0.5;
  private baseAberration: number = 0.0;
  private currentVelX: number = 0;
  private currentVelY: number = 0;
  private disposableNodes: any[] = [];
  /** Built graphs keyed by graphKey, in LRU order (oldest first). Switching back to a key reuses its nodes, so no rebuild or recompile. */
  private graphCache = new Map<string, CachedGraph>();
  private activeGraph: CachedGraph | null = null;
  private lastScale: number = 1.0;
  /** Open measure covering the first render after a graph switch (where pipeline compilation would show up). */
  private endFirstFrameSpan: ((extra?: Record<string, unknown>) => number) | null = null;

  // Motion-blur camera reprojection state
  private hasPrevCamState = false;
  private prevViewMatrix = new THREE.Matrix4();
  private prevProjMatrix = new THREE.Matrix4();
  private prevCamPos = new THREE.Vector3();
  private prevCamFwd = new THREE.Vector3(0, 0, -1);
  private prevGameState = '';
  private tempWorldMat = new THREE.Matrix4();
  private tempCamPos = new THREE.Vector3();
  private tempCamFwd = new THREE.Vector3();

  constructor(private renderer: any, private scene: THREE.Scene, private camera: THREE.Camera) {
    this.initPipeline();
  }

  public initPipeline() {
    if (!this.renderer) return;

    try {
      this.renderPipeline = new RenderPipeline(this.renderer);
      this.scenePass = pass(this.scene, this.camera);
      this.mrtActive = false;
      this.snapMotionHistory();
    } catch (e) {
      console.warn('Advanced Pipeline init fallback:', e);
    }
  }

  public snapMotionHistory() {
    if (!this.camera) return;
    this.camera.updateMatrixWorld(true);
    const persp = this.camera as THREE.PerspectiveCamera;
    this.prevViewMatrix.copy(this.camera.matrixWorldInverse);
    this.prevProjMatrix.copy(this.camera.projectionMatrix);
    this.prevCamPos.setFromMatrixPosition(this.camera.matrixWorld);
    this.camera.getWorldDirection(this.prevCamFwd);
    this.uCurrProjInv.value.copy(this.camera.projectionMatrixInverse);
    this.uPrevProj.value.copy(this.prevProjMatrix);
    this.uCurrViewToPrevView.value.identity();
    if (typeof persp.near === 'number') this.uCameraNear.value = persp.near;
    if (typeof persp.far === 'number') this.uCameraFar.value = persp.far;
    this.uFrameHasMotion.value = 0.0;
    this.hasPrevCamState = true;
  }

  private createRealisticMotionBlurPass(inputNode: any, depthNode: any, numSamples: number) {
    // McGuire-inspired depth-reconstructed per-pixel camera velocity + bilateral occlusion weighting
    // + Interleaved Gradient Noise (IGN) shutter dithering. Uses Three.js backend-agnostic helpers
    // so both WebGPU (WGSL) and WebGL 2.0 (GLSL 3.00 ES) execute identically without Y/depth flips.
    const realisticMotionBlurFn = Fn(() => {
      const uvs = uv();
      const centerColor = inputNode.sample(uvs);
      const result = centerColor.toVar();

      // Uniform control flow branch: 0.00ms extra cost when camera & recoil are completely still (WGSL-safe)
      If(this.uFrameHasMotion.greaterThan(float(0.5)), () => {
        const centerDepth = depthNode.sample(uvs).r;
        const viewPos = getViewPosition(uvs, centerDepth, this.uCurrProjInv);
        const prevViewPos = this.uCurrViewToPrevView.mul(vec4(viewPos, 1.0)).xyz;
        const prevUv = getScreenPosition(prevViewPos, this.uPrevProj);

        const centerZ = perspectiveDepthToViewZ(centerDepth, this.uCameraNear, this.uCameraFar).negate();
        // Attenuate camera-pan blur on held close-range viewmodels (<0.95m) so turns stay tactile & crisp,
        // while keeping recoil/gunshot impulse active across the entire frame.
        const worldViewWeight = smoothstep(float(0.58), float(1.05), centerZ);

        // Sky / far background clamp & UV delta
        const camVel = uvs.sub(prevUv).mul(worldViewWeight);
        // Subtle radial lens kick accent during recoil/shockwaves
        const centerOffset = uvs.sub(vec2(0.5, 0.5));
        const radialShock = centerOffset.mul(length(this.uVelocity).mul(0.85));
        const rawVel = camVel.mul(this.uMotionBlurShutter).add(this.uVelocity).add(radialShock);

        const speed = length(rawVel);
        const clampedVel = select(
          speed.greaterThan(this.uMbMaxRadius),
          rawVel.mul(this.uMbMaxRadius.div(max(speed, float(0.00001)))),
          rawVel
        );

        const jitter = interleavedGradientNoise(screenCoordinate.xy).sub(0.5);
        const accumColor = centerColor.rgb.toVar();
        const accumWeight = float(1.0).toVar();
        const fSamples = float(numSamples);

        Loop({ start: int(1), end: int(numSamples), type: 'int', condition: '<=' }, ({ i }: any) => {
          const t = float(i).sub(0.5).add(jitter).div(fSamples).sub(0.5);
          const sampleUv = clamp(uvs.add(clampedVel.mul(t)), vec2(0.001), vec2(0.999));

          const sCol = inputNode.sample(sampleUv);
          const sDepth = depthNode.sample(sampleUv).r;
          const sZ = perspectiveDepthToViewZ(sDepth, this.uCameraNear, this.uCameraFar).negate();

          // Bilateral depth comparison prevents distant background sky/walls from bleeding sharply over foreground silhouettes
          const zDiff = abs(sZ.sub(centerZ));
          const depthScale = max(min(centerZ, sZ), float(0.45)).mul(0.32);
          const depthMatch = float(1.0).sub(smoothstep(depthScale.mul(0.3), depthScale, zDiff));
          const isCloserSample = sZ.lessThan(centerZ);
          const sampleWeight = select(isCloserSample, max(depthMatch, float(0.35)), max(depthMatch, float(0.04)));

          accumColor.addAssign(sCol.rgb.mul(sampleWeight));
          accumWeight.addAssign(sampleWeight);
        });

        result.assign(vec4(accumColor.div(max(accumWeight, float(0.001))), centerColor.a));
      });

      return result;
    });

    return realisticMotionBlurFn();
  }

  private disposeEntry(entry: CachedGraph) {
    for (const node of entry.disposables) {
      if (node && typeof node.dispose === 'function') {
        try { node.dispose(); } catch (e) {}
      }
    }
    entry.disposables.length = 0;
    if (entry.scenePass && typeof entry.scenePass.dispose === 'function') {
      try { entry.scenePass.dispose(); } catch (e) {}
    }
  }

  private disposeGraphNodes() {
    for (const entry of this.graphCache.values()) this.disposeEntry(entry);
    this.graphCache.clear();
    this.activeGraph = null;
    this.currentKey = '';
    this.disposableNodes.length = 0;
  }

  private cacheBudgetMB = graphCacheBudgetMB();

  public setCacheBudgetMB(mb: number) {
    this.cacheBudgetMB = mb;
  }

  /** How many graphs fit the memory budget at the current drawing-buffer size (always at least the live one). */
  public get graphCacheLimit(): number {
    try {
      const size = this.renderer?.getDrawingBufferSize?.(new THREE.Vector2());
      if (!size || !size.x || !size.y) return MAX_CACHED_GRAPHS;
      const graphMB = (size.x * size.y * this.lastScale * this.lastScale * GRAPH_BYTES_PER_PIXEL) / 1048576;
      return Math.max(1, Math.min(MAX_CACHED_GRAPHS, Math.floor(this.cacheBudgetMB / Math.max(1, graphMB))));
    } catch {
      return MAX_CACHED_GRAPHS;
    }
  }

  private evictOldest() {
    const limit = this.graphCacheLimit;
    while (this.graphCache.size > limit) {
      const oldestKey = this.graphCache.keys().next().value as string;
      const entry = this.graphCache.get(oldestKey)!;
      if (entry === this.activeGraph) {
        // Never evict the live graph; move it to the newest slot instead.
        this.graphCache.delete(oldestKey);
        this.graphCache.set(oldestKey, entry);
        continue;
      }
      this.graphCache.delete(oldestKey);
      this.disposeEntry(entry);
    }
  }

  /**
   * Drops every cached graph except the live one. Call when a shadow map is disposed/recreated: dormant graphs
   * keep render objects bound to the old (destroyed) shadow texture, and only the live graph's bindings refresh,
   * so switching back to a dormant graph would submit a destroyed texture (WebGPU validation error).
   */
  public invalidateDormantGraphs() {
    for (const [key, entry] of this.graphCache) {
      if (entry === this.activeGraph) continue;
      this.graphCache.delete(key);
      this.disposeEntry(entry);
    }
  }

  private trackDisposable(node: any) {
    if (node && typeof node.dispose === 'function') {
      this.disposableNodes.push(node);
    }
    return node;
  }

  private supportsFloatMRT(isWebGL: boolean): boolean {
    if (!isWebGL) return true;
    try {
      const gl = this.renderer?.backend?.gl;
      if (!gl) return true;
      return !!(
        gl.getExtension('EXT_color_buffer_float') ||
        gl.getExtension('EXT_color_buffer_half_float')
      );
    } catch {
      return true;
    }
  }

  public rebuildGraph(settings: ControllerSettings, scale: number = 1.0) {
    if (!this.renderPipeline || !this.scenePass) return;

    const isWebGL = this.renderer?.backend?.isWebGLBackend === true;
    const canUseFloatMRT = this.supportsFloatMRT(isWebGL);
    const gtaoQ = settings.gtaoQuality || 'low';
    const ssrQ = settings.ssrQuality || 'low';
    const mbQ = settings.motionBlurQuality || 'low';
    const aaMode = settings.antiAliasing || 'fxaa';
    const postProfile = settings.postProcessing || 'low';

    // Both WebGPU (WGSL) and WebGL 2.0 (GLSL 3.00 ES) run the full TSL GTAO + SSR MRT pipeline
    const gtaoOn = canUseFloatMRT && settings.gtaoEnabled !== false;
    const ssrOn = canUseFloatMRT && settings.ssrEnabled !== false;
    const needsMrt = gtaoOn || ssrOn;
    const mbOn = settings.motionBlurEnabled !== false && (settings.motionBlurIntensity ?? 0.35) > 0.01;
    const upscaling = settings.webGpuUpscalingPreset || 'balanced';
    const sharpeningVal = settings.webGpuSharpening !== undefined ? settings.webGpuSharpening : 0.6;
    const contrastAdaptiveSharpness = Math.max(0.0, (1.0 - sharpeningVal) * 1.8);
    const bloomVal = settings.bloomIntensity !== undefined ? settings.bloomIntensity : 0.25;
    const mbIntensity = settings.motionBlurIntensity !== undefined ? settings.motionBlurIntensity : 0.35;

    // Track continuous scales for updateFrame()
    const mbQualityMult = mbQ === 'low' ? 0.62 : mbQ === 'medium' ? 0.85 : mbQ === 'high' ? 1.05 : 1.3;
    this.motionBlurScale = mbOn ? mbIntensity * mbQualityMult : 0;
    this.uMotionBlurEnabled.value = mbOn ? 1.0 : 0.0;
    this.baseAberration = postProfile === 'cinematic' ? 0.036 : postProfile === 'high' ? 0.014 : 0.0;
    this.uAberrationStrength.value = this.baseAberration;
    this.uVignetteStrength.value = postProfile === 'cinematic' ? 0.36 : postProfile === 'high' ? 0.22 : 0.16;

    // Calibrate tone-mapping exposure evenly across post-processing profiles so shadows retain rich contrast
    if (this.renderer) {
      this.renderer.toneMappingExposure =
        postProfile === 'cinematic' ? 0.98 : postProfile === 'high' ? 1.0 : 1.03;
    }

    const graphKey = `${isWebGL ? 'webgl' : 'webgpu'}_${postProfile}_${aaMode}_${gtaoOn ? gtaoQ : 'off'}_${ssrOn ? ssrQ : 'off'}_${mbOn ? mbQ : 'off'}_${bloomVal.toFixed(2)}_${upscaling}_${sharpeningVal.toFixed(2)}_${scale}`;
    this.lastScale = scale;
    const mbSamplesMap: Record<string, number> = { low: 6, medium: 8, high: 12, ultra: 16 };
    const mbSamples = mbSamplesMap[mbQ] || 8;
    if (graphKey === this.currentKey) return;

    // Cache hit: reuse the already-built (and already-compiled) node graph and its render targets.
    const cached = this.graphCache.get(graphKey);
    if (cached) {
      const endSpan = perfSpan('graph:hit', { graphKey });
      this.graphCache.delete(graphKey);
      this.graphCache.set(graphKey, cached); // mark most-recently-used
      this.currentKey = graphKey;
      this.activeGraph = cached;
      this.scenePass = cached.scenePass;
      this.mrtActive = cached.mrtActive;
      this.uMotionBlurSamples.value = cached.mbSamples;
      this.renderPipeline.outputNode = cached.outputNode;
      this.renderPipeline.needsUpdate = true;
      this.snapMotionHistory();
      perfLog(`graph hit ${graphKey}: ${endSpan().toFixed(2)}ms`);
      this.beginFirstFrameSpan('hit', graphKey);
      return;
    }

    const endBuildSpan = perfSpan('graph:miss', { graphKey });
    this.currentKey = graphKey;

    // Cache miss: build a fresh graph with its own PassNode (own render targets and resolution scale).
    // Dispose the bootstrap PassNode if it was never stored in graphCache; previous cached graphs stay alive until evicted.
    const previousUnboundPass = this.scenePass;
    const isPrevCached =
      previousUnboundPass &&
      Array.from(this.graphCache.values()).some((g) => g.scenePass === previousUnboundPass);
    if (previousUnboundPass && !isPrevCached && typeof previousUnboundPass.dispose === 'function') {
      try { previousUnboundPass.dispose(); } catch (e) {}
    }

    this.disposableNodes = [];
    try {
      this.scenePass = pass(this.scene, this.camera);
      if (needsMrt) {
        // Pack metalness (.r) and roughness (.g) into a single RGBA16F attachment (3 MRT targets total).
        // Skip G-buffer normal/metalrough writes on transparent materials (e.g. smoke/dust/light cones) so they
        // never stamp rectangular quad artifacts into GTAO or SSR buffers.
        const gbufferNormal = Fn((_inputs: any, builder: any) =>
          builder?.material?.transparent
            ? vec4(0.0, 0.0, 0.0, 0.0)
            : vec4(normalView, float(1.0))
        )();
        const gbufferMetalRough = Fn((_inputs: any, builder: any) =>
          builder?.material?.transparent
            ? vec4(0.0, 0.0, 0.0, 0.0)
            : vec4(metalness, roughness, float(0.0), float(1.0))
        )();
        const gbufferBlend = new BlendMode(THREE.CustomBlending);
        gbufferBlend.blendSrc = THREE.SrcAlphaFactor;
        gbufferBlend.blendDst = THREE.OneMinusSrcAlphaFactor;
        gbufferBlend.blendEquation = THREE.AddEquation;
        gbufferBlend.blendSrcAlpha = THREE.ZeroFactor;
        gbufferBlend.blendDstAlpha = THREE.OneFactor;
        gbufferBlend.blendEquationAlpha = THREE.AddEquation;

        this.scenePass.setMRT(
          mrt({
            output: output,
            normal: gbufferNormal,
            metalrough: gbufferMetalRough,
          })
            .setBlendMode('normal', gbufferBlend)
            .setBlendMode('metalrough', gbufferBlend)
        );
      }
      this.mrtActive = needsMrt;
    } catch (mrtErr) {
      console.warn('MRT configuration update fallback:', mrtErr);
      this.mrtActive = false;
      try {
        this.scenePass = pass(this.scene, this.camera);
      } catch (e) {}
    }

    this.uMotionBlurSamples.value = mbSamples;

    try {
      if (typeof this.scenePass.setResolutionScale === 'function') {
        this.scenePass.setResolutionScale(scale);
      }

      const depthTex = this.scenePass.getTextureNode('depth');
      let currentNode: any;

      if (this.mrtActive) {
        const colorTex = this.scenePass.getTextureNode('output');
        const normalTex = this.scenePass.getTextureNode('normal');
        const metalRoughTex = this.scenePass.getTextureNode('metalrough');

        currentNode = colorTex;

        // 1. Ground Truth Ambient Occlusion (GTAO) — applied before specular SSR so contact shadows look natural
        if (gtaoOn) {
          try {
            const aoPass = this.trackDisposable(ao(depthTex, normalTex, this.camera));
            if (aoPass.samples && aoPass.samples.value !== undefined) {
              aoPass.samples.value = gtaoQ === 'low' ? 6 : gtaoQ === 'medium' ? 10 : gtaoQ === 'high' ? 14 : 16;
            }
            if (aoPass.radius && aoPass.radius.value !== undefined) {
              aoPass.radius.value = gtaoQ === 'low' ? 0.24 : gtaoQ === 'medium' ? 0.30 : gtaoQ === 'high' ? 0.36 : 0.44;
            }
            if (aoPass.resolutionScale !== undefined) {
              aoPass.resolutionScale = gtaoQ === 'low' ? 0.5 : gtaoQ === 'medium' ? 0.75 : 1.0;
            }
            const aoTex = aoPass.getTextureNode();
            const aoWeight = gtaoQ === 'low' ? 0.48 : gtaoQ === 'medium' ? 0.68 : gtaoQ === 'high' ? 0.85 : 0.96;
            const aoColor = mix(vec3(1.0), vec3(aoTex.r), float(aoWeight));
            currentNode = vec4(currentNode.rgb.mul(aoColor), currentNode.a);
          } catch (e) {
            console.warn('GTAO pass setup fallback:', e);
          }
        }

        // 2. Screen Space Reflections (SSR) — real-time reflections on wet blood, rain puddles, chrome, and gunmetal
        if (ssrOn) {
          try {
            const ssrPass = this.trackDisposable(
              ssr(colorTex, depthTex, normalTex, metalRoughTex.r, metalRoughTex.g, this.camera)
            );

            if (ssrPass.maxDistance && ssrPass.maxDistance.value !== undefined) {
              ssrPass.maxDistance.value = ssrQ === 'low' ? 3.8 : ssrQ === 'medium' ? 6.2 : ssrQ === 'high' ? 9.5 : 13.5;
            }
            if (ssrPass.thickness && ssrPass.thickness.value !== undefined) {
              ssrPass.thickness.value = ssrQ === 'low' ? 0.09 : ssrQ === 'medium' ? 0.11 : ssrQ === 'high' ? 0.13 : 0.15;
            }
            if (ssrPass.quality && ssrPass.quality.value !== undefined) {
              ssrPass.quality.value = ssrQ === 'low' ? 0.30 : ssrQ === 'medium' ? 0.56 : ssrQ === 'high' ? 0.82 : 1.0;
            }
            if (ssrPass.blurQuality && ssrPass.blurQuality.value !== undefined) {
              ssrPass.blurQuality.value = ssrQ === 'low' ? 1 : ssrQ === 'medium' ? 2 : ssrQ === 'high' ? 2 : 3;
            }
            if (ssrPass.opacity && ssrPass.opacity.value !== undefined) {
              ssrPass.opacity.value = ssrQ === 'low' ? 0.24 : ssrQ === 'medium' ? 0.30 : ssrQ === 'high' ? 0.36 : 0.42;
            }
            if (ssrPass.resolutionScale !== undefined) {
              ssrPass.resolutionScale = ssrQ === 'low' ? 0.5 : ssrQ === 'medium' ? 0.75 : 1.0;
            }

            const ssrGain = ssrQ === 'low' ? 0.48 : ssrQ === 'medium' ? 0.60 : ssrQ === 'high' ? 0.70 : 0.78;
            const ssrColor = vec3(ssrPass.rgb).mul(float(ssrGain));
            currentNode = vec4(currentNode.rgb.add(ssrColor), currentNode.a);
          } catch (e) {
            console.warn('SSR pass setup fallback:', e);
          }
        }
      } else {
        // Fast single-target Beauty pass (used when both GTAO & SSR are disabled)
        currentNode = typeof this.scenePass.getTextureNode === 'function'
          ? this.scenePass.getTextureNode()
          : this.scenePass;
      }

      // 3. Calibrated HDR Bloom (neon signage, streetlamps, embers, TV CRT tubes, headlights, muzzle flash)
      if (bloomVal > 0.01) {
        try {
          const bloomStrengthMult =
            postProfile === 'cinematic' ? 0.44 : postProfile === 'high' ? 0.36 : 0.28;
          const bloomRadius =
            postProfile === 'cinematic' ? 0.58 : postProfile === 'high' ? 0.50 : 0.40;
          const bloomThreshold =
            postProfile === 'cinematic' ? 0.78 : postProfile === 'high' ? 0.82 : 0.86;
          const bloomNode = this.trackDisposable(
            bloom(
              currentNode,
              bloomVal * bloomStrengthMult,
              bloomRadius,
              bloomThreshold
            )
          );
          currentNode = currentNode.add(bloomNode);
        } catch (e) {
          console.warn('Bloom pass setup fallback:', e);
        }
      }

      // 4. Optical Chromatic Aberration & Gritty Bleach-Bypass Mood (before motion blur so streaks glow cleanly)
      if (postProfile === 'high' || postProfile === 'cinematic') {
        try {
          const caNode = this.trackDisposable(
            chromaticAberration(currentNode, this.uAberrationStrength, vec2(0.5, 0.5), float(1.06))
          );
          currentNode = caNode;
        } catch (e) {
          console.warn('Chromatic aberration pass setup fallback:', e);
        }

        const luma = currentNode.r.mul(0.299).add(currentNode.g.mul(0.587)).add(currentNode.b.mul(0.114));
        const gritSat = postProfile === 'cinematic' ? float(0.89) : float(0.94);
        const gradedRgb = mix(vec3(luma), currentNode.rgb, gritSat);
        // Subtle filmic shadow toe / highlight punch that keeps grit & stylized contrast crisp
        const filmicContrast = postProfile === 'cinematic' ? float(1.055) : float(1.03);
        const punchedRgb = clamp(
          gradedRgb.sub(0.5).mul(filmicContrast).add(0.5),
          vec3(0.0),
          vec3(1.6)
        );
        currentNode = vec4(punchedRgb, currentNode.a);
      }

      // 5. Realistic Per-Pixel Depth-Reconstructed Bilateral Motion Blur (WebGPU & WebGL2)
      if (mbOn) {
        try {
          const mbInput =
            typeof currentNode.sample === 'function'
              ? currentNode
              : this.trackDisposable(convertToTexture(currentNode));
          currentNode = this.createRealisticMotionBlurPass(mbInput, depthTex, mbSamples);
        } catch (e) {
          console.warn('Motion Blur pass setup fallback:', e);
        }
      }

      // 6. Optical Vignette & Filmic Grain (applied after motion blur so grain never smears into streaks)
      if (postProfile === 'high' || postProfile === 'cinematic') {
        const screenDist = length(screenUV.sub(vec2(0.5, 0.5)));
        const vignetteMask = float(1.0).sub(smoothstep(float(0.30), float(0.86), screenDist).mul(this.uVignetteStrength));
        currentNode = vec4(currentNode.rgb.mul(vignetteMask), currentNode.a);

        try {
          const grainStrength = postProfile === 'cinematic' ? float(0.032) : float(0.016);
          currentNode = this.trackDisposable(film(currentNode, grainStrength));
        } catch (e) {
          console.warn('Film grain pass setup fallback:', e);
        }
      } else {
        const screenDist = length(screenUV.sub(vec2(0.5, 0.5)));
        const vignetteMask = float(1.0).sub(smoothstep(float(0.36), float(0.88), screenDist).mul(this.uVignetteStrength));
        currentNode = vec4(currentNode.rgb.mul(vignetteMask), currentNode.a);
      }

      // 7. Anti-Aliasing (SMAA / FXAA) — runs before Spatial Upscaling for crisp edge reconstruction
      try {
        if (aaMode === 'smaa') {
          currentNode = this.trackDisposable(smaa(currentNode));
        } else {
          currentNode = this.trackDisposable(fxaa(currentNode));
        }
      } catch (e) {
        console.warn('Anti-aliasing pass setup fallback:', e);
      }

      // 8. Spatial Upscaling & Robust Contrast-Adaptive Sharpening (active when not Native 100%)
      if (upscaling !== 'native') {
        try {
          currentNode = this.trackDisposable(fsr1(currentNode, contrastAdaptiveSharpness));
        } catch (e) {
          console.warn('Spatial Upscaling / Contrast-Adaptive Sharpening pass fallback:', e);
        }
      }

      this.renderPipeline.outputNode = currentNode;
      this.renderPipeline.needsUpdate = true;
      this.snapMotionHistory();

      const entry: CachedGraph = {
        outputNode: currentNode,
        scenePass: this.scenePass,
        mrtActive: this.mrtActive,
        disposables: this.disposableNodes,
        mbSamples,
      };
      this.graphCache.set(graphKey, entry);
      this.activeGraph = entry;
      this.evictOldest();
      perfLog(`graph miss ${graphKey}: ${endBuildSpan({ cached: this.graphCache.size }).toFixed(2)}ms (cache ${this.graphCache.size}/${this.graphCacheLimit})`);
      this.beginFirstFrameSpan('miss', graphKey);
    } catch (err) {
      endBuildSpan({ failed: true });
      console.warn('Advanced Pipeline rebuild error, falling back to scenePass:', err);
      this.renderPipeline.outputNode = this.scenePass;
      // Don't cache a failed build; retry on the next settings change.
      this.currentKey = '';
    }
  }

  private hasRendered = false;

  private beginFirstFrameSpan(outcome: 'hit' | 'miss', graphKey: string) {
    // The first render is the warm-up render, not a switch; only measure switches after that.
    if (!this.hasRendered) return;
    this.endFirstFrameSpan = perfSpan('graph:first-frame', { outcome, graphKey });
  }

  /** Key of the live graph (for diagnostics). */
  public get activeGraphKey(): string {
    return this.currentKey;
  }

  public updateFrame(
    delta: number,
    gameState: string,
    _aimProgress: number,
    cameraShake: number,
    recoilKick: number
  ) {
    const dt = Math.max(0.001, Math.min(delta, 0.1));
    const decay = Math.exp(-16.0 * dt);

    // Physical gunshot recoil & shockwave velocity for Motion Blur and dynamic chromatic lens jolt
    const impulse = recoilKick * 0.022 + cameraShake * 0.0024;
    if (impulse > 0.0015 && this.motionBlurScale > 0) {
      const clampedMag = Math.min(0.018, impulse * this.motionBlurScale);
      const targetX = clampedMag * 0.32;
      const targetY = -clampedMag * 0.88;
      this.currentVelX = this.currentVelX * decay + targetX * (1 - decay);
      this.currentVelY = this.currentVelY * decay + targetY * (1 - decay);
    } else {
      this.currentVelX *= decay;
      this.currentVelY *= decay;
    }

    this.uVelocity.value.set(this.currentVelX, this.currentVelY);
    this.uAberrationStrength.value = Math.min(0.18, this.baseAberration + recoilKick * 0.14 + cameraShake * 0.01);

    // Update per-pixel depth-reprojection motion blur matrices
    if (this.camera) {
      this.camera.updateMatrixWorld(true);
      const persp = this.camera as THREE.PerspectiveCamera;
      if (typeof persp.near === 'number') this.uCameraNear.value = persp.near;
      if (typeof persp.far === 'number') this.uCameraFar.value = persp.far;

      this.tempCamPos.setFromMatrixPosition(this.camera.matrixWorld);
      this.camera.getWorldDirection(this.tempCamFwd);

      const posJump = this.hasPrevCamState ? this.tempCamPos.distanceTo(this.prevCamPos) : 99;
      const fwdDot = this.hasPrevCamState ? this.tempCamFwd.dot(this.prevCamFwd) : 0;
      const stateCut =
        this.prevGameState !== '' &&
        this.prevGameState !== gameState &&
        (gameState === 'MENU' || this.prevGameState === 'MENU');

      if (!this.hasPrevCamState || posJump > 2.4 || fwdDot < 0.25 || stateCut) {
        // Camera cut/teleport: zero velocity on cut frame so there is no one-frame streak
        this.prevViewMatrix.copy(this.camera.matrixWorldInverse);
        this.prevProjMatrix.copy(this.camera.projectionMatrix);
        this.prevCamPos.copy(this.tempCamPos);
        this.prevCamFwd.copy(this.tempCamFwd);
        this.uCurrViewToPrevView.value.identity();
        this.uCurrProjInv.value.copy(this.camera.projectionMatrixInverse);
        this.uPrevProj.value.copy(this.prevProjMatrix);
        this.uFrameHasMotion.value = 0.0;
        this.hasPrevCamState = true;
      } else {
        this.uCurrProjInv.value.copy(this.camera.projectionMatrixInverse);
        this.uPrevProj.value.copy(this.prevProjMatrix);
        // currView -> world -> prevView
        this.tempWorldMat.copy(this.prevViewMatrix).multiply(this.camera.matrixWorld);
        this.uCurrViewToPrevView.value.copy(this.tempWorldMat);

        // Normalize shutter exposure around 60fps so 120Hz & 30Hz monitors get consistent physical motion blur
        const fpsNorm = Math.max(0.35, Math.min(1.85, (1 / 60) / dt));
        this.uMotionBlurShutter.value = 0.62 * fpsNorm * this.motionBlurScale;

        const rotDelta = Math.max(0, 1.0 - fwdDot);
        const impulseMag = Math.hypot(this.currentVelX, this.currentVelY);
        const motionScore = posJump * 0.45 + rotDelta * 3.5 + impulseMag * 6.0;
        this.uFrameHasMotion.value =
          this.motionBlurScale > 0 && motionScore > 0.0005 ? 1.0 : 0.0;

        this.prevViewMatrix.copy(this.camera.matrixWorldInverse);
        this.prevProjMatrix.copy(this.camera.projectionMatrix);
        this.prevCamPos.copy(this.tempCamPos);
        this.prevCamFwd.copy(this.tempCamFwd);
      }
      this.prevGameState = gameState;
    }
  }

  public render() {
    if (this.renderPipeline) {
      this.renderPipeline.render();
      this.hasRendered = true;
      if (this.endFirstFrameSpan) {
        const ms = this.endFirstFrameSpan();
        this.endFirstFrameSpan = null;
        perfLog(`first frame after graph switch (CPU): ${ms.toFixed(2)}ms`);
      }
    }
  }

  public dispose() {
    const livePass = this.scenePass;
    const livePassCached = Array.from(this.graphCache.values()).some((g) => g.scenePass === livePass);
    this.disposeGraphNodes();
    if (livePass && !livePassCached && typeof livePass.dispose === 'function') {
      try {
        livePass.dispose();
      } catch (e) {}
    }
    this.scenePass = null;
    if (this.renderPipeline && typeof this.renderPipeline.dispose === 'function') {
      try {
        this.renderPipeline.dispose();
      } catch (e) {}
    }
    this.renderPipeline = null;
  }
}
