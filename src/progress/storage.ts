/**
 * Tiny localStorage helpers shared by the save, stats, daily and tutorial modules.
 * Everything here is pure TypeScript with no DOM imports so the modules can be unit tested
 * under plain node (`npm run test:progress`) with an injected key/value store.
 * All access is wrapped: private mode, quota errors or a missing localStorage never throw.
 */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function defaultStore(): KeyValueStore | null {
  try {
    const store = (globalThis as { localStorage?: KeyValueStore }).localStorage;
    return store ?? null;
  } catch {
    return null;
  }
}

/** A throw-away in-memory store (tests, and the fallback when storage is unavailable). */
export function createMemoryStore(initial: Record<string, string> = {}): KeyValueStore & { dump(): Record<string, string> } {
  const data = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key) => (data.has(key) ? (data.get(key) as string) : null),
    setItem: (key, value) => { data.set(key, String(value)); },
    removeItem: (key) => { data.delete(key); },
    dump: () => Object.fromEntries(data),
  };
}

/** Parsed JSON or null (missing, unreadable, or not valid JSON). */
export function readJson(key: string, store: KeyValueStore | null = defaultStore()): unknown {
  if (!store) return null;
  try {
    const raw = store.getItem(key);
    return raw === null ? null : JSON.parse(raw);
  } catch {
    return null;
  }
}

export function writeJson(key: string, value: unknown, store: KeyValueStore | null = defaultStore()): boolean {
  if (!store) return false;
  try {
    store.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function removeKey(key: string, store: KeyValueStore | null = defaultStore()): void {
  try { store?.removeItem(key); } catch { /* best effort */ }
}

export const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
export const isInt = (v: unknown, min = -Infinity, max = Infinity): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
export const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
