/**
 * Desktop-shell behaviour. The desktop launcher opens the game in its bundled, chrome-less app window
 * at `/?desktop=1`. In that mode the page removes the remaining browser affordances it can reach
 * (context menu, devtools / view-source / address-bar / reload shortcuts) and reports which renderer
 * the game actually got to the local launcher server. In an ordinary browser tab none of this runs.
 */

const FLAG_KEY = 'rr_desktop_shell';

export const isDesktopShell = (): boolean => {
  if (typeof window === 'undefined') return false;
  try {
    if (new URLSearchParams(window.location.search).get('desktop') === '1') {
      // Remember it so an in-app navigation that drops the query string keeps the shell behaviour.
      window.sessionStorage.setItem(FLAG_KEY, '1');
      return true;
    }
    return window.sessionStorage.getItem(FLAG_KEY) === '1';
  } catch {
    return false;
  }
};

/** Browser shortcuts a page can still intercept. Ctrl/Cmd+W/N/T are reserved by the browser and cannot be. */
const isBlockedShortcut = (event: KeyboardEvent): boolean => {
  const key = event.key.toLowerCase();
  const mod = event.ctrlKey || event.metaKey;
  if (event.key === 'F12' || event.key === 'F5' || event.key === 'F3' || event.key === 'F6' || event.key === 'F7') return true;
  if (mod && event.shiftKey && ['i', 'j', 'c', 'r', 'delete', 'o', 'b'].includes(key)) return true;
  if (mod && ['u', 's', 'p', 'o', 'l', 'k', 'e', 'd', 'g', 'f', 'h', 'j', 'r', '+', '=', '-', '_', '0'].includes(key)) return true;
  if (event.altKey && ['arrowleft', 'arrowright', 'home'].includes(key)) return true;
  if (event.key === 'BrowserBack' || event.key === 'BrowserForward' || event.key === 'BrowserRefresh' || event.key === 'BrowserSearch' || event.key === 'BrowserFavorites') return true;
  return false;
};

let installed = false;

export const installDesktopShell = (): void => {
  if (installed || !isDesktopShell()) return;
  installed = true;
  document.documentElement.dataset.desktop = 'true';
  document.title = 'Russian Roulette Revamped';

  window.addEventListener('contextmenu', (event) => event.preventDefault(), { capture: true });
  window.addEventListener(
    'keydown',
    (event) => {
      if (isBlockedShortcut(event)) event.preventDefault();
    },
    { capture: true },
  );
  // Mouse back/forward side buttons navigate history in a browser window.
  window.addEventListener(
    'mouseup',
    (event) => {
      if (event.button === 3 || event.button === 4) event.preventDefault();
    },
    { capture: true },
  );
  window.addEventListener('auxclick', (event) => event.preventDefault(), { capture: true });
  window.addEventListener('dragover', (event) => event.preventDefault());
  window.addEventListener('drop', (event) => event.preventDefault());
};

export interface RendererReport {
  /** The backend the game actually initialised. */
  backend: 'webgpu' | 'webgl2';
  /** True when WebGPU was not usable and the game fell back to WebGL 2. */
  fallback?: boolean;
  /** Why WebGPU was not used, when known. */
  reason?: string;
  adapter?: string;
}

/** Posts the renderer the game got to the launcher's local server (desktop shell only). */
export const reportRenderer = (report: RendererReport): void => {
  if (!isDesktopShell()) return;
  try {
    void fetch('/__roulette/renderer', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(report).slice(0, 1024),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Reporting is best effort.
  }
};
