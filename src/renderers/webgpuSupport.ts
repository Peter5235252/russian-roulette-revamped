// WebGPU capability probe, kept free of three.js so the menu can use it without loading the renderer.

let cachedWebGpuSupport: Promise<{ supported: boolean; reason?: string }> | null = null;

export const isWebGPUSupported = async (forceRecheck: boolean = false): Promise<{ supported: boolean; reason?: string }> => {
  if (!forceRecheck && cachedWebGpuSupport) {
    return cachedWebGpuSupport;
  }

  const checkPromise = (async (): Promise<{ supported: boolean; reason?: string }> => {
    const gpu = typeof navigator !== 'undefined' ? (navigator as any).gpu : undefined;
    if (!gpu) {
      return {
        supported: false,
        reason: 'WebGPU API (navigator.gpu) is not supported or disabled in your browser.',
      };
    }
    try {
      let adapter = null;
      try {
        adapter = await gpu.requestAdapter({ powerPreference: 'high-performance' });
      } catch {
        // ignore and try default requestAdapter below
      }
      if (!adapter) {
        try {
          adapter = await gpu.requestAdapter();
        } catch {
          // ignore
        }
      }
      if (!adapter) {
        return {
          supported: false,
          reason: 'No compatible WebGPU adapter found on system.',
        };
      }
      return { supported: true };
    } catch (err: any) {
      return {
        supported: false,
        reason: err?.message || 'Failed to request WebGPU adapter.',
      };
    }
  })();

  cachedWebGpuSupport = checkPromise;
  return checkPromise;
};
