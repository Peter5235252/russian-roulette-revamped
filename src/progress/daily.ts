/**
 * Daily Chamber: a fixed-rules (HARD, REVAMPED) match whose seed is derived from the UTC calendar day,
 * so every player gets the same starting cylinder and drops. One recorded attempt per UTC day; later
 * attempts are practice (same seed, not counted for the daily streak).
 *
 * Pure TypeScript, no DOM: see scripts/test-progress.mjs.
 */
import { defaultStore, isRecord, readJson, writeJson } from './storage.ts';
import type { KeyValueStore } from './storage.ts';

export const DAILY_DIFFICULTY = 'HARD' as const;
export const DAILY_BRANCH = 'REVAMPED' as const;
export const DAILY_STORAGE_KEY = 'rr_daily_v1';
const SEED_NAMESPACE = 'rr-daily-chamber:v1:';

/** UTC calendar day, `YYYY-MM-DD`. */
export function utcDateKey(now: number | Date = Date.now()): string {
  const d = typeof now === 'number' ? new Date(now) : now;
  const y = String(d.getUTCFullYear()).padStart(4, '0');
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const isDateKey = (v: unknown): v is string =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v + 'T00:00:00Z'));

/**
 * Deterministic seed for a day: FNV-1a (32 bit) over a namespaced `YYYY-MM-DD`, then a murmur3 finaliser.
 * Never 0 (the Rust xorshift treats 0 specially). The value is part of the daily contract: changing
 * it changes everybody's chamber, so the golden values in scripts/test-progress.mjs must be updated with it.
 */
export function dailySeed(dateKey: string): number {
  if (!isDateKey(dateKey)) throw new Error(`invalid daily key: ${dateKey}`);
  const text = SEED_NAMESPACE + dateKey;
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) || 1;
}

/** Milliseconds until the next UTC midnight (the next Daily Chamber). */
export function msUntilNextDaily(now: number = Date.now()): number {
  const d = new Date(now);
  const next = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1);
  return Math.max(0, next - now);
}

export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return [h, m, s].map((n) => String(n).padStart(2, '0')).join(':');
}

export interface DailyResultLike {
  key: string;
  won: boolean;
  /** Cylinders loaded during the attempt. */
  rounds: number;
  /** Glyph log of every trigger pull, in order: live `●`, blank `○`. */
  shots: string;
}

export const SHARE_GLYPH_LIMIT = 24;

/** Cylinders that were fully survived: the lost match's last cylinder was not. */
export function roundsSurvivedOf(result: Pick<DailyResultLike, 'won' | 'rounds'>): number {
  return Math.max(0, result.won ? result.rounds : result.rounds - 1);
}

/** `Daily Chamber 2026-12-05 — survived 3 rounds ●○○●…` plus the verdict. */
export function shareText(result: DailyResultLike): string {
  const n = roundsSurvivedOf(result);
  const glyphs = [...result.shots].filter((c) => c === '●' || c === '○');
  const shown = glyphs.slice(0, SHARE_GLYPH_LIMIT).join('');
  const more = glyphs.length > SHARE_GLYPH_LIMIT ? '…' : '';
  const verdict = result.won ? 'ESCAPED' : 'DIED';
  return `Daily Chamber ${result.key} — ${verdict}, survived ${n} round${n === 1 ? '' : 's'} ${shown}${more}`.trimEnd();
}

// ---------------------------------------------------------------- attempt bookkeeping

export interface DailyAttempt {
  startedAt: number;
  seed: number;
  /** Set when the official attempt finished (won or lost). */
  finished: boolean;
}

export interface DailyFile {
  schema: 1;
  /** Official (first) attempt per UTC day. Only the most recent 30 days are kept. */
  attempts: Record<string, DailyAttempt>;
}

const MAX_DAYS = 30;

export function loadDaily(store: KeyValueStore | null = defaultStore()): DailyFile {
  const raw = readJson(DAILY_STORAGE_KEY, store);
  const out: DailyFile = { schema: 1, attempts: {} };
  if (!isRecord(raw) || raw.schema !== 1 || !isRecord(raw.attempts)) return out;
  for (const [key, value] of Object.entries(raw.attempts)) {
    if (!isDateKey(key) || !isRecord(value)) continue;
    if (typeof value.startedAt !== 'number' || typeof value.seed !== 'number' || typeof value.finished !== 'boolean') continue;
    out.attempts[key] = { startedAt: value.startedAt, seed: value.seed >>> 0, finished: value.finished };
  }
  return out;
}

function saveDaily(file: DailyFile, store: KeyValueStore | null): void {
  const keys = Object.keys(file.attempts).sort();
  for (const old of keys.slice(0, Math.max(0, keys.length - MAX_DAYS))) delete file.attempts[old];
  writeJson(DAILY_STORAGE_KEY, file, store);
}

/**
 * Claims today's official attempt. Returns true the first time for a given day (the run counts toward the
 * daily record) and false afterwards (practice: same seed, nothing recorded as the daily).
 */
export function claimDailyAttempt(key: string, now: number = Date.now(), store: KeyValueStore | null = defaultStore()): boolean {
  const file = loadDaily(store);
  if (file.attempts[key]) return false;
  file.attempts[key] = { startedAt: now, seed: dailySeed(key), finished: false };
  saveDaily(file, store);
  return true;
}

export function markDailyFinished(key: string, store: KeyValueStore | null = defaultStore()): void {
  const file = loadDaily(store);
  if (!file.attempts[key]) return;
  file.attempts[key].finished = true;
  saveDaily(file, store);
}

export type DailyStatus = 'fresh' | 'in-progress' | 'finished';

export function dailyStatus(key: string, store: KeyValueStore | null = defaultStore()): DailyStatus {
  const attempt = loadDaily(store).attempts[key];
  if (!attempt) return 'fresh';
  return attempt.finished ? 'finished' : 'in-progress';
}
