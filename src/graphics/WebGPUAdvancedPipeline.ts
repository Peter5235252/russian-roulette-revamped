import * as THREE from 'three';
import { RenderPipeline } from 'three/webgpu';
import {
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
  length,
  smoothstep,
  convertToTexture,
} from 'three/tsl';
import { ao } from 'three/examples/jsm/tsl/display/GTAONode.js';
import { ssr } from 'three/examples/jsm/tsl/display/SSRNode.js';
import { motionBlur } from 'three/examples/jsm/tsl/display/MotionBlur.js';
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

/** Hard cap on graphs kept alive (live graph + the four preset variants). Each owns its own render targets (GTAO/SSR/bloom/scene). */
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

/**
 * Post-processing-relevant fields of the four graphics presets (mirrors SettingsPanel.applyGraphicsPreset).
 * Used to pre-build and pre-compile the graphs a player is most likely to switch to, during the loading screen.
 */
export const POST_PROCESSING_PRESET_VARIANTS: Array<Partial<ControllerSettings>> = [
  { antiAliasing: 'fxaa', postProcessing: 'low', bloomIntensity: 0.0, gtaoEnabled: false, gtaoQuality: 'low', ssrEnabled: false, ssrQuality: 'low', motionBlurEnabled: false, motionBlurQuality: 'low', motionBlurIntensity: 0.0, webGpuUpscalingPreset: 'balanced', webGpuSharpening: 0.65 },
  { antiAliasing: 'fxaa', postProcessing: 'high', bloomIntensity: 0.25, gtaoEnabled: true, gtaoQuality: 'medium', ssrEnabled: true, ssrQuality: 'medium', motionBlurEnabled: true, motionBlurQuality: 'medium', motionBlurIntensity: 0.45, webGpuUpscalingPreset: 'balanced', webGpuSharpening: 0.6 },
  { antiAliasing: 'smaa', postProcessing: 'cinematic', bloomIntensity: 0.35, gtaoEnabled: true, gtaoQuality: 'high', ssrEnabled: true, ssrQuality: 'high', motionBlurEnabled: true, motionBlurQuality: 'high', motionBlurIntensity: 0.65, webGpuUpscalingPreset: 'quality', webGpuSharpening: 0.5 },
  { antiAliasing: 'smaa', postProcessing: 'cinematic', bloomIntensity: 0.4, gtaoEnabled: true, gtaoQuality: 'ultra', ssrEnabled: true, ssrQuality: 'ultra', motionBlurEnabled: true, motionBlurQuality: 'ultra', motionBlurIntensity: 0.85, webGpuUpscalingPreset: 'native', webGpuSharpening: 0.4 },
];

/** Internal render scale for a spatial-upscaling preset (single source of truth for Arena3D and prewarm). */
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

  public uAoIntensity = uniform(1.0);
  public uSsrIntensity = uniform(1.0);
  public uBloomIntensity = uniform(0.35);
  public uAberrationStrength = uniform(0.08);
  public uVignetteStrength = uniform(0.28);

  private isConfigured: boolean = false;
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
  private lastSettings: ControllerSettings | null = null;
  private lastScale: number = 1.0;
  /** Open measure covering the first render after a graph switch (where pipeline compilation would show up). */
  private endFirstFrameSpan: ((extra?: Record<string, unknown>) => number) | null = null;

  constructor(private renderer: any, private scene: THREE.Scene, private camera: THREE.Camera) {
    this.initPipeline();
  }

  public initPipeline() {
    if (!this.renderer) return;

    try {
      this.renderPipeline = new RenderPipeline(this.renderer);
      this.scenePass = pass(this.scene, this.camera);
      this.mrtActive = false;
      this.isConfigured = true;
    } catch (e) {
      console.warn('Advanced Pipeline init fallback:', e);
    }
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
    const mbQualityMult = mbQ === 'low' ? 0.5 : mbQ === 'medium' ? 0.75 : mbQ === 'high' ? 1.0 : 1.35;
    this.motionBlurScale = mbOn ? mbIntensity * mbQualityMult : 0;
    this.baseAberration = postProfile === 'cinematic' ? 0.14 : postProfile === 'high' ? 0.04 : 0.0;
    this.uAberrationStrength.value = this.baseAberration;
    this.uVignetteStrength.value = postProfile === 'cinematic' ? 0.38 : postProfile === 'high' ? 0.22 : 0.16;

    // Calibrate tone-mapping exposure evenly across post-processing profiles so higher tiers stay grounded
    if (this.renderer) {
      this.renderer.toneMappingExposure =
        postProfile === 'cinematic' ? 0.96 : postProfile === 'high' ? 0.98 : 1.02;
    }

    const graphKey = `${isWebGL ? 'webgl' : 'webgpu'}_${postProfile}_${aaMode}_${gtaoOn ? gtaoQ : 'off'}_${ssrOn ? ssrQ : 'off'}_${mbOn ? mbQ : 'off'}_${bloomVal.toFixed(2)}_${upscaling}_${sharpeningVal.toFixed(2)}_${scale}`;
    this.lastSettings = settings;
    this.lastScale = scale;
    const mbSamplesMap: Record<string, number> = { low: 4, medium: 6, high: 8, ultra: 12 };
    const mbSamples = mbSamplesMap[mbQ] || 4;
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
      perfLog(`graph hit ${graphKey}: ${endSpan().toFixed(2)}ms`);
      this.beginFirstFrameSpan('hit', graphKey);
      return;
    }

    const endBuildSpan = perfSpan('graph:miss', { graphKey });
    this.currentKey = graphKey;

    // Cache miss: build a fresh graph with its own PassNode (own render targets and resolution scale).
    // Previous graphs stay alive in the cache until evicted, so switching back later costs nothing.
    this.disposableNodes = [];
    try {
      this.scenePass = pass(this.scene, this.camera);
      if (needsMrt) {
        // Pack metalness (.r) and roughness (.g) into a single RGBA16F attachment (3 MRT targets total)
        this.scenePass.setMRT(
          mrt({
            output: output,
            normal: normalView,
            metalrough: vec4(metalness, roughness, float(0.0), float(1.0)),
          })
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

      let currentNode: any;

      if (this.mrtActive) {
        const colorTex = this.scenePass.getTextureNode('output');
        const normalTex = this.scenePass.getTextureNode('normal');
        const depthTex = this.scenePass.getTextureNode('depth');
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
              aoPass.radius.value = gtaoQ === 'low' ? 0.22 : gtaoQ === 'medium' ? 0.28 : gtaoQ === 'high' ? 0.34 : 0.42;
            }
            if (aoPass.resolutionScale !== undefined) {
              aoPass.resolutionScale = gtaoQ === 'low' ? 0.5 : gtaoQ === 'medium' ? 0.75 : 1.0;
            }
            const aoTex = aoPass.getTextureNode();
            const aoWeight = gtaoQ === 'low' ? 0.45 : gtaoQ === 'medium' ? 0.65 : gtaoQ === 'high' ? 0.84 : 0.96;
            const aoColor = mix(vec3(1.0), vec3(aoTex.r), float(aoWeight));
            currentNode = vec4(currentNode.rgb.mul(aoColor), currentNode.a);
          } catch (e) {
            console.warn('GTAO pass setup fallback:', e);
          }
        }

        // 2. Screen Space Reflections (SSR) — real-time reflections on gunmetal, wet blood puddles, and glass
        if (ssrOn) {
          try {
            const ssrPass = this.trackDisposable(
              ssr(colorTex, depthTex, normalTex, metalRoughTex.r, metalRoughTex.g, this.camera)
            );

            if (ssrPass.maxDistance && ssrPass.maxDistance.value !== undefined) {
              ssrPass.maxDistance.value = ssrQ === 'low' ? 3.2 : ssrQ === 'medium' ? 5.5 : ssrQ === 'high' ? 8.5 : 12.0;
            }
            if (ssrPass.thickness && ssrPass.thickness.value !== undefined) {
              ssrPass.thickness.value = ssrQ === 'low' ? 0.08 : ssrQ === 'medium' ? 0.1 : ssrQ === 'high' ? 0.12 : 0.14;
            }
            if (ssrPass.quality && ssrPass.quality.value !== undefined) {
              ssrPass.quality.value = ssrQ === 'low' ? 0.28 : ssrQ === 'medium' ? 0.52 : ssrQ === 'high' ? 0.8 : 1.0;
            }
            if (ssrPass.blurQuality && ssrPass.blurQuality.value !== undefined) {
              ssrPass.blurQuality.value = ssrQ === 'low' ? 1 : ssrQ === 'medium' ? 2 : ssrQ === 'high' ? 2 : 3;
            }
            if (ssrPass.opacity && ssrPass.opacity.value !== undefined) {
              ssrPass.opacity.value = ssrQ === 'low' ? 0.20 : ssrQ === 'medium' ? 0.26 : ssrQ === 'high' ? 0.32 : 0.38;
            }
            if (ssrPass.resolutionScale !== undefined) {
              ssrPass.resolutionScale = ssrQ === 'low' ? 0.5 : ssrQ === 'medium' ? 0.75 : 1.0;
            }

            const ssrGain = ssrQ === 'low' ? 0.45 : ssrQ === 'medium' ? 0.55 : ssrQ === 'high' ? 0.65 : 0.72;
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

      // 3. Calibrated HDR Bloom (confined to hot filaments, embers, TV CRT tubes, eyes, muzzle flash)
      if (bloomVal > 0.01) {
        try {
          const bloomStrengthMult =
            postProfile === 'cinematic' ? 0.38 : postProfile === 'high' ? 0.32 : 0.26;
          const bloomRadius =
            postProfile === 'cinematic' ? 0.56 : postProfile === 'high' ? 0.48 : 0.38;
          const bloomThreshold =
            postProfile === 'cinematic' ? 0.84 : postProfile === 'high' ? 0.88 : 0.92;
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

      // 4. Gritty Optical Lens Calibration
      if (postProfile === 'high' || postProfile === 'cinematic') {
        try {
          const caNode = this.trackDisposable(
            chromaticAberration(currentNode, this.uAberrationStrength, vec2(0.5, 0.5), float(1.06))
          );
          currentNode = caNode;
        } catch (e) {
          console.warn('Chromatic aberration pass setup fallback:', e);
        }

        // Subtle gritty bleach-bypass style desaturation & shadow depth without washing out highlights
        const luma = currentNode.r.mul(0.299).add(currentNode.g.mul(0.587)).add(currentNode.b.mul(0.114));
        const gritSat = postProfile === 'cinematic' ? float(0.88) : float(0.93);
        const gradedRgb = mix(vec3(luma), currentNode.rgb, gritSat);
        currentNode = vec4(gradedRgb, currentNode.a);

        // Atmospheric optical vignette framing the gritty scene
        const screenDist = length(screenUV.sub(vec2(0.5, 0.5)));
        const vignetteMask = float(1.0).sub(smoothstep(float(0.30), float(0.85), screenDist).mul(this.uVignetteStrength));
        currentNode = vec4(currentNode.rgb.mul(vignetteMask), currentNode.a);

        try {
          const grainStrength = postProfile === 'cinematic' ? float(0.036) : float(0.018);
          currentNode = this.trackDisposable(film(currentNode, grainStrength));
        } catch (e) {
          console.warn('Film grain pass setup fallback:', e);
        }
      } else {
        // Zero-extra-pass inline noir mood on Low preset (fused ALU vignette + slight gritty contrast)
        const screenDist = length(screenUV.sub(vec2(0.5, 0.5)));
        const vignetteMask = float(1.0).sub(smoothstep(float(0.36), float(0.88), screenDist).mul(this.uVignetteStrength));
        currentNode = vec4(currentNode.rgb.mul(vignetteMask), currentNode.a);
      }

      // 5. Object & Recoil Velocity Motion Blur (completely bypassed when disabled)
      if (mbOn) {
        try {
          const mbInput =
            typeof currentNode.sample === 'function'
              ? currentNode
              : this.trackDisposable(convertToTexture(currentNode));
          const mbNode = this.trackDisposable(motionBlur(mbInput, this.uVelocity, int(mbSamples)));
          currentNode = mbNode;
        } catch (e) {
          console.warn('Motion Blur pass setup fallback:', e);
        }
      }

      // 6. Anti-Aliasing (SMAA / FXAA) — runs before Spatial Upscaling for crisp edge reconstruction
      try {
        if (aaMode === 'smaa') {
          currentNode = this.trackDisposable(smaa(currentNode));
        } else {
          currentNode = this.trackDisposable(fxaa(currentNode));
        }
      } catch (e) {
        console.warn('Anti-aliasing pass setup fallback:', e);
      }

      // 7. Spatial Upscaling & Robust Contrast-Adaptive Sharpening (active when not Native 100%)
      if (upscaling !== 'native') {
        try {
          currentNode = this.trackDisposable(fsr1(currentNode, contrastAdaptiveSharpness));
        } catch (e) {
          console.warn('Spatial Upscaling / Contrast-Adaptive Sharpening pass fallback:', e);
        }
      }

      this.renderPipeline.outputNode = currentNode;
      this.renderPipeline.needsUpdate = true;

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

  /** renderer.info.memory snapshot (public three API): unique programs, render targets and texture bytes. */
  private memorySnapshot() {
    const m = this.renderer?.info?.memory;
    return { programs: m?.programs ?? 0, renderTargets: m?.renderTargets ?? 0, texturesMB: +((m?.texturesSize ?? 0) / 1048576).toFixed(1) };
  }

  private beginFirstFrameSpan(outcome: 'hit' | 'miss', graphKey: string) {
    // The very first render is the warm-up render, not a switch; only measure switches after that.
    if (!this.hasRendered) return;
    this.endFirstFrameSpan = perfSpan('graph:first-frame', { outcome, graphKey });
  }

  /** Key of the live graph (for diagnostics). */
  public get activeGraphKey(): string {
    return this.currentKey;
  }

  /**
   * Build and compile the graphs for the given settings variants (typically the graphics presets), then
   * switch back to the settings that were active. Call during the loading screen, after scene warm-up, so
   * later preset/toggle changes hit the cache instead of building and compiling mid-game.
   * Each variant renders one frame, which is what actually triggers shader/pipeline compilation.
   */
  public prewarm(variants: Array<Partial<ControllerSettings>>, shouldContinue: () => boolean = () => true) {
    const base = this.lastSettings;
    const baseScale = this.lastScale;
    if (!base || !this.renderPipeline) return;
    // The live graph takes one slot; building more variants than the budget keeps would just evict them again.
    const slots = Math.max(0, this.graphCacheLimit - 1);
    const endPrewarm = perfSpan('prewarm', { variants: Math.min(variants.length, slots), limit: this.graphCacheLimit, before: this.memorySnapshot() });
    for (const variant of variants.slice(0, slots)) {
      if (!shouldContinue()) break;
      try {
        const merged = { ...base, ...variant } as ControllerSettings;
        this.rebuildGraph(merged, upscalingPresetScale(merged.webGpuUpscalingPreset || 'quality'));
        const endRender = perfSpan('prewarm:render', { graphKey: this.currentKey });
        this.renderPipeline.render();
        const after = this.memorySnapshot();
        const ms = endRender(after);
        perfLog(`prewarm render ${this.currentKey}: ${ms.toFixed(0)}ms`, after);
        this.endFirstFrameSpan = null; // prewarm renders are measured above
      } catch (e) {
        console.warn('Post-processing prewarm variant skipped:', e);
      }
    }
    // Restore the live settings (cache hit if it was among the variants, otherwise a rebuild).
    this.rebuildGraph(base, baseScale);
    this.endFirstFrameSpan = null;
    perfLog(`prewarm total: ${endPrewarm({ cached: this.graphCache.size, after: this.memorySnapshot() }).toFixed(1)}ms, ${this.graphCache.size} graphs cached`, this.memorySnapshot());
  }

  public updateFrame(
    delta: number,
    gameState: string,
    aimProgress: number,
    cameraShake: number,
    recoilKick: number
  ) {
    const dt = Math.max(0.001, Math.min(delta, 0.1));
    const decay = Math.exp(-16.0 * dt);

    // Physical gunshot recoil & shockwave velocity for Motion Blur and dynamic chromatic lens jolt
    const impulse = recoilKick * 0.028 + cameraShake * 0.003;
    if (impulse > 0.002 && this.motionBlurScale > 0) {
      const targetX = (Math.random() - 0.5) * impulse * this.motionBlurScale;
      const targetY = (Math.random() - 0.35) * impulse * this.motionBlurScale;
      this.currentVelX = this.currentVelX * decay + targetX * (1 - decay);
      this.currentVelY = this.currentVelY * decay + targetY * (1 - decay);
    } else {
      this.currentVelX *= decay;
      this.currentVelY *= decay;
    }

    this.uVelocity.value.set(this.currentVelX, this.currentVelY);
    this.uAberrationStrength.value = Math.min(0.85, this.baseAberration + recoilKick * 0.32 + cameraShake * 0.025);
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
