import { WebGPURenderer } from 'three/webgpu';
import { reportRenderer } from '../desktop';
import { isWebGPUSupported } from './webgpuSupport';

export { isWebGPUSupported };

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
  options?: { forceWebGL?: boolean }
) => {
  const check = await isWebGPUSupported();
  const shouldUseWebGL = !check.supported || options?.forceWebGL === true;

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

  await (renderer as any).init();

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
