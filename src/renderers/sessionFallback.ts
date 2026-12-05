// GPU device-loss policy for this page session. Free of three.js so the menu and settings can import it cheaply.

export type RendererLossInfo = { api: 'WebGPU' | 'WebGL'; reason: string; message: string };

export const RENDERER_NOTICE_EVENT = 'rr:renderer-notice';

let sessionWebGLFallback = false;
let webGpuLossCount = 0;

export const isSessionWebGLFallback = (): boolean => sessionWebGLFallback;

/** The player explicitly picked a backend in Settings: forget the automatic fallback. */
export const clearSessionWebGLFallback = (): void => {
  sessionWebGLFallback = false;
  webGpuLossCount = 0;
};

export const notifyRendererNotice = (message: string): void => {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(RENDERER_NOTICE_EVENT, { detail: { message } }));
  } catch {}
};

/** Remember that WebGPU failed this session and tell the player. */
export const fallbackToWebGLForSession = (message = 'Graphics device was lost. Switched to WebGL 2 for this session.'): void => {
  sessionWebGLFallback = true;
  notifyRendererNotice(message);
};

/**
 * Decide how to rebuild after a device loss. WebGPU gets one rebuild when the device was destroyed on purpose
 * ('destroyed'); an unexpected reason or a second loss pins the session to WebGL 2.
 * Returns true when the rebuild must use WebGL.
 */
export const registerDeviceLoss = (info: RendererLossInfo): boolean => {
  if (info.api === 'WebGL') {
    notifyRendererNotice('Graphics context was lost. Restarting the renderer.');
    return sessionWebGLFallback;
  }
  webGpuLossCount += 1;
  if (info.reason !== 'destroyed' || webGpuLossCount >= 2) {
    fallbackToWebGLForSession();
    return true;
  }
  notifyRendererNotice('Graphics device was lost. Restarting the renderer.');
  return sessionWebGLFallback;
};
