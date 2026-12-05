import { WebGPURenderer } from 'three/webgpu';
import { reportRenderer } from '../desktop';
import { isWebGPUSupported } from './webgpuSupport';
import {
  RENDERER_NOTICE_EVENT,
  isSessionWebGLFallback,
  clearSessionWebGLFallback,
  notifyRendererNotice,
  fallbackToWebGLForSession,
  registerDeviceLoss,
  type RendererLossInfo,
} from './sessionFallback';

export { isWebGPUSupported };

export {
  RENDERER_NOTICE_EVENT,
  isSessionWebGLFallback,
  clearSessionWebGLFallback,
  notifyRendererNotice,
  fallbackToWebGLForSession,
  registerDeviceLoss,
};
export type { RendererLossInfo };

const withTimeout = <T,>(promise: Promise<T>, ms: number, label: string): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms / 1000}s`)), ms);
    promise.then(
      (value) => { clearTimeout(timer); resolve(value); },
      (error) => { clearTimeout(timer); reject(error); },
    );
  });

const acquireWebGL2Context = (canvas: HTMLCanvasElement): WebGL2RenderingContext | null => {
  const attempts: Array<WebGLContextAttributes | undefined> = [
    { antialias: false, alpha: true, depth: true, stencil: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: false },
    { antialias: false, alpha: true, depth: true, stencil: false, powerPreference: 'default', failIfMajorPerformanceCaveat: false },
    { antialias: false, alpha: true, depth: true, stencil: false, failIfMajorPerformanceCaveat: false },
    { alpha: true, depth: true, failIfMajorPerformanceCaveat: false },
    undefined,
  ];
  for (const attrs of attempts) {
    try {
      const ctx = attrs
        ? (canvas.getContext('webgl2', attrs) as WebGL2RenderingContext | null)
        : (canvas.getContext('webgl2') as WebGL2RenderingContext | null);
      if (ctx) return ctx;
    } catch {
      // Try next less-restrictive context configuration
    }
  }
  return null;
};

export const canAcquireWebGL2Context = (): boolean => {
  if (typeof document === 'undefined') return false;
  try {
    const probe = document.createElement('canvas');
    probe.width = 2;
    probe.height = 2;
    const gl = acquireWebGL2Context(probe);
    if (!gl) return false;
    try {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {}
    return true;
  } catch {
    return false;
  }
};

const waitMs = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const acquireWebGL2ContextWithRetry = async (
  canvas: HTMLCanvasElement
): Promise<WebGL2RenderingContext | null> => {
  const backoffs = [0, 220, 550];
  for (let i = 0; i < backoffs.length; i++) {
    if (backoffs[i] > 0) {
      await waitMs(backoffs[i]);
    }
    const ctx = acquireWebGL2Context(canvas);
    if (ctx) return ctx;
  }
  return null;
};

export const createWebGPURenderer = async (
  canvas: HTMLCanvasElement,
  options?: {
    forceWebGL?: boolean;
    /** Re-probe the WebGPU adapter instead of trusting the cached answer (used when rebuilding after a loss). */
    recheck?: boolean;
    /** Called once when the GPU device / GL context behind this renderer is lost (not on intentional dispose). */
    onLost?: (info: RendererLossInfo, renderer: any) => void;
  }
) => {
  const check = await isWebGPUSupported(options?.recheck === true);
  const shouldUseWebGL = !check.supported || options?.forceWebGL === true || isSessionWebGLFallback();

  if (shouldUseWebGL && !check.supported) {
    console.info(`WebGPU is unsupported (${check.reason || 'no compatible adapter'}). Initializing WebGL 2.0 backend.`);
  }

  // Install benign teardown filters once (device lost logs & dropped popErrorScope rejections on device destruction)
  if (typeof window !== 'undefined' && !(window as any).__deviceLostFilterInstalled) {
    (window as any).__deviceLostFilterInstalled = true;
    const originalConsoleError = console.error.bind(console);
    console.error = (...args: any[]) => {
      if (args.length > 0 && typeof args[0] === 'string') {
        if (args[0].includes('WebGPURenderer') && args[0].includes('Device Lost')) {
          return;
        }
      }
      originalConsoleError(...args);
    };

    window.addEventListener('unhandledrejection', (event: PromiseRejectionEvent) => {
      const msg = String(event?.reason?.message || event?.reason || '');
      if (/instance dropped in popErrorScope/i.test(msg)) {
        event.preventDefault();
      }
    });
  }

  let preAcquiredContext: WebGL2RenderingContext | undefined;
  if (shouldUseWebGL) {
    const gl = await acquireWebGL2ContextWithRetry(canvas);
    if (!gl) {
      throw new Error(
        'WebGL 2.0 graphics context could not be initialized. Please enable hardware acceleration or reload the page.'
      );
    }
    preAcquiredContext = gl;
  }

  const rendererOptions: any = {
    canvas,
    antialias: false,
    powerPreference: 'high-performance',
    forceWebGL: shouldUseWebGL,
  };
  if (preAcquiredContext) {
    rendererOptions.context = preAcquiredContext;
  }

  const renderer = new WebGPURenderer(rendererOptions);

  // Disable Three.js silent internal WebGL fallback when WebGPU is selected
  if (!shouldUseWebGL && typeof (renderer as any)._getFallback === 'function') {
    (renderer as any)._getFallback = (err: any) => {
      throw err instanceof Error ? err : new Error('WebGPU backend failed to initialize.');
    };
  }

  let isDisposed = false;

  // Override onDeviceLost to prevent verbose error spam during intentional renderer destruction
  (renderer as any).onDeviceLost = (info: any) => {
    if (isDisposed) return;
    if (info?.api === 'WebGL') {
      return;
    }
    console.warn(`[WebGPURenderer] Device loss: ${info?.message || 'unknown'}`);
  };

  const originalDispose = renderer.dispose.bind(renderer);
  renderer.dispose = () => {
    isDisposed = true;
    try {
      const backend = (renderer as any).backend;
      if (backend && backend._onContextLost && renderer.domElement) {
        renderer.domElement.removeEventListener('webglcontextlost', backend._onContextLost, false);
      }
    } catch (e) {}
    try {
      originalDispose();
    } catch (e) {}
  };

  try {
    await withTimeout((renderer as any).init(), 20000, 'Renderer init');
  } catch (err) {
    isDisposed = true;
    try { originalDispose(); } catch {}
    throw err;
  }

  // Device loss / context loss / validation errors: report once, never for intentional teardown.
  let lossReported = false;
  const reportLoss = (info: RendererLossInfo) => {
    if (isDisposed || lossReported) return;
    lossReported = true;
    console.warn(`[renderer] ${info.api} lost (${info.reason}): ${info.message}`);
    try { options?.onLost?.(info, renderer); } catch (e) { console.warn('[renderer] onLost handler failed', e); }
  };
  const e2eRecent: string[] = ((window as any).__rrGpuErrors ??= []);
  try {
    const dev = (renderer as any)?.backend?.device;
    if (dev && dev.lost && typeof dev.lost.then === 'function') {
      dev.lost.then((lost: any) => reportLoss({ api: 'WebGPU', reason: String(lost?.reason ?? 'unknown'), message: String(lost?.message ?? '') }));
      dev.addEventListener?.('uncapturederror', (event: any) => {
        const msg = String(event?.error?.message ?? event?.error ?? 'unknown GPU error');
        if (e2eRecent.length < 20) e2eRecent.push(msg);
        console.warn('[renderer] uncaptured WebGPU error:', msg);
      });
      (renderer as any).__rrLoseDevice = () => { try { dev.destroy(); } catch {} };
    }
  } catch {}
  try {
    if ((renderer as any)?.backend?.isWebGLBackend === true) {
      canvas.addEventListener('webglcontextlost', (event) => {
        // preventDefault keeps a restore possible and stops the browser treating the canvas as dead.
        event.preventDefault();
        reportLoss({ api: 'WebGL', reason: 'contextlost', message: 'WebGL context lost' });
      });
      (renderer as any).__rrLoseDevice = () => {
        try {
          const gl = (renderer as any).backend?.gl ?? canvas.getContext('webgl2');
          gl?.getExtension('WEBGL_lose_context')?.loseContext();
        } catch {}
      };
    }
  } catch {}

  // Tell the desktop launcher (if any) which renderer the game really got.
  try {
    const backend = (renderer as any).backend;
    const isWebGL = backend?.isWebGLBackend === true;
    const info = backend?.adapter?.info;
    reportRenderer({
      backend: isWebGL ? 'webgl2' : 'webgpu',
      fallback: isWebGL && !check.supported ? true : undefined,
      reason: isWebGL ? (check.supported ? (options?.forceWebGL ? 'WebGL 2 selected in settings' : undefined) : check.reason) : undefined,
      adapter: info ? [info.vendor, info.architecture, info.device, info.description].filter(Boolean).join(' ') : undefined,
    });
  } catch {}

  // Guard Three.js internal device.popErrorScope() calls against OperationError rejections on device teardown/loss
  try {
    const gpuDevice = (renderer as any)?.backend?.device;
    if (gpuDevice && typeof gpuDevice.popErrorScope === 'function') {
      const origPopErrorScope = gpuDevice.popErrorScope.bind(gpuDevice);
      const safePopErrorScope = () => {
        if (isDisposed) return Promise.resolve(null);
        try {
          return origPopErrorScope().catch((err: any) => {
            const msg = String(err?.message || err || '');
            if (isDisposed || /instance dropped|destroyed|device lost/i.test(msg)) {
              return null;
            }
            throw err;
          });
        } catch {
          return Promise.resolve(null);
        }
      };
      try {
        Object.defineProperty(gpuDevice, 'popErrorScope', {
          value: safePopErrorScope,
          configurable: true,
          writable: true,
        });
      } catch {
        try {
          gpuDevice.popErrorScope = safePopErrorScope;
        } catch {}
      }
    }
  } catch {}

  return renderer;
};
