/**
 * Run history and lifetime statistics.
 *
 * Persisted in localStorage under `rr_stats_v1`:
 *   { schema: 1, runs: RunRecord[] (newest first, max 50), lifetime: Lifetime }
 * Lifetime aggregates are updated incrementally for every recorded run, so they keep growing after the
 * 50-run history rolls over. Everything is pure and node-testable (see scripts/test-progress.mjs).
 */
import { defaultStore, isInt, isNum, isRecord, readJson, removeKey, writeJson } from './storage.ts';
import type { KeyValueStore } from './storage.ts';

export const STATS_KEY = 'rr_stats_v1';
export const STATS_SCHEMA = 1;
export const MAX_RUNS = 50;

export type Branch = 'CLASSIC' | 'REVAMPED';
export type Diff = 'NORMAL' | 'HARD' | 'VERY_HARD' | 'NIGHTMARE';
export type ItemName =
  | 'MIRROR' | 'PLIERS' | 'WHISKEY' | 'TOURNIQUET' | 'PENTAGRAM' | 'CIGARETTE'
  | 'SCALPEL' | 'DEFIBRILLATOR' | 'SYRINGE' | 'RAZORBLADE' | 'MEDKIT';

export const BRANCHES: readonly Branch[] = ['CLASSIC', 'REVAMPED'];
export const DIFFICULTIES: readonly Diff[] = ['NORMAL', 'HARD', 'VERY_HARD', 'NIGHTMARE'];
export const ITEM_NAMES: readonly ItemName[] = [
  'MIRROR', 'PLIERS', 'WHISKEY', 'TOURNIQUET', 'PENTAGRAM', 'CIGARETTE',
  'SCALPEL', 'DEFIBRILLATOR', 'SYRINGE', 'RAZORBLADE', 'MEDKIT',
];

/** Counters collected while a match is played (also stored inside the match save). */
export interface RunTally {
  /** Epoch ms the match began (shifted forward on resume so `now - startedAt` is play time). */
  startedAt: number;
  /** Cylinders loaded. */
  rounds: number;
  shotsSelf: number;
  shotsDealer: number;
  /** Live rounds that hit the player / the Dealer. */
  liveTaken: number;
  liveDealt: number;
  items: Partial<Record<ItemName, number>>;
  bloodEarned: number;
  /** Glyph log of every trigger pull: `●` live, `○` blank (capped at 120). */
  shots: string;
}

export interface RunRecord {
  id: string;
  /** Epoch ms the match ended. */
  endedAt: number;
  /** ISO timestamp of `endedAt`, for display and export. */
  date: string;
  mode: Branch;
  difficulty: Diff;
  seed: number;
  /** This was the official Daily Chamber attempt of its UTC day. */
  daily: boolean;
  /** UTC day key when the run used the daily seed (official or practice). */
  dailyKey: string | null;
  rounds: number;
  shotsSelf: number;
  shotsDealer: number;
  liveTaken: number;
  liveDealt: number;
  items: Partial<Record<ItemName, number>>;
  bloodEarned: number;
  won: boolean;
  durationMs: number;
  shots: string;
}

export interface ModeLine { matches: number; wins: number }

export interface Lifetime {
  matches: number;
  wins: number;
  losses: number;
  currentStreak: number;
  bestStreak: number;
  /** Keyed `MODE:DIFFICULTY`, e.g. `REVAMPED:HARD`. */
  byMode: Record<string, ModeLine>;
  items: Partial<Record<ItemName, number>>;
  shotsSelf: number;
  shotsDealer: number;
  liveTaken: number;
  liveDealt: number;
  bloodEarned: number;
  rounds: number;
  playMs: number;
  fastestWinMs: number | null;
  daily: { played: number; wins: number; currentStreak: number; bestStreak: number; lastKey: string | null };
}

export interface StatsFile {
  schema: typeof STATS_SCHEMA;
  runs: RunRecord[];
  lifetime: Lifetime;
}

export function emptyLifetime(): Lifetime {
  return {
    matches: 0, wins: 0, losses: 0, currentStreak: 0, bestStreak: 0, byMode: {}, items: {},
    shotsSelf: 0, shotsDealer: 0, liveTaken: 0, liveDealt: 0, bloodEarned: 0, rounds: 0, playMs: 0,
    fastestWinMs: null, daily: { played: 0, wins: 0, currentStreak: 0, bestStreak: 0, lastKey: null },
  };
}

export const emptyStats = (): StatsFile => ({ schema: STATS_SCHEMA, runs: [], lifetime: emptyLifetime() });

export function createTally(now: number = Date.now()): RunTally {
  return { startedAt: now, rounds: 0, shotsSelf: 0, shotsDealer: 0, liveTaken: 0, liveDealt: 0, items: {}, bloodEarned: 0, shots: '' };
}

const SHOT_LOG_LIMIT = 120;

/** Records one trigger pull. `target` is who actually took the shot (after Classic redirection). */
export function tallyShot(
  tally: RunTally,
  shot: { shooter: 'player' | 'dealer'; target: 'player' | 'dealer'; live: boolean; bloodGain: number },
): void {
  if (shot.shooter === 'player') {
    if (shot.target === 'player') tally.shotsSelf++;
    else tally.shotsDealer++;
    tally.bloodEarned += Math.max(0, shot.bloodGain);
  }
  if (shot.live) {
    if (shot.target === 'player') tally.liveTaken++;
    else tally.liveDealt++;
  }
  if (tally.shots.length < SHOT_LOG_LIMIT) tally.shots += shot.live ? '●' : '○';
}

/** Only the player's own item uses count toward "items used". */
export function tallyItem(tally: RunTally, user: 'player' | 'dealer', item: ItemName): void {
  if (user !== 'player') return;
  tally.items[item] = (tally.items[item] ?? 0) + 1;
}

export function finishRun(
  tally: RunTally,
  meta: { mode: Branch; difficulty: Diff; seed: number; daily: boolean; dailyKey: string | null; won: boolean },
  now: number = Date.now(),
): RunRecord {
  return {
    id: `${now.toString(36)}-${(meta.seed >>> 0).toString(36)}`,
    endedAt: now,
    date: new Date(now).toISOString(),
    mode: meta.mode,
    difficulty: meta.difficulty,
    seed: meta.seed >>> 0,
    daily: meta.daily,
    dailyKey: meta.dailyKey,
    rounds: tally.rounds,
    shotsSelf: tally.shotsSelf,
    shotsDealer: tally.shotsDealer,
    liveTaken: tally.liveTaken,
    liveDealt: tally.liveDealt,
    items: { ...tally.items },
    bloodEarned: tally.bloodEarned,
    won: meta.won,
    durationMs: Math.max(0, now - tally.startedAt),
    shots: tally.shots,
  };
}

/** Pure: returns new stats with the run added (newest first, trimmed to 50) and lifetime updated. */
export function recordRun(stats: StatsFile, run: RunRecord): StatsFile {
  const prev = stats.lifetime;
  const key = `${run.mode}:${run.difficulty}`;
  const line = prev.byMode[key] ?? { matches: 0, wins: 0 };
  const currentStreak = run.won ? prev.currentStreak + 1 : 0;
  const items: Partial<Record<ItemName, number>> = { ...prev.items };
  for (const [item, n] of Object.entries(run.items) as [ItemName, number][]) items[item] = (items[item] ?? 0) + n;
  let daily = prev.daily;
  if (run.daily) {
    // Streak counts consecutive UTC days won; a gap resets it.
    const consecutive = daily.lastKey !== null && run.dailyKey !== null && dayDiff(daily.lastKey, run.dailyKey) === 1;
    const streak = run.won ? (consecutive || daily.lastKey === null ? daily.currentStreak : 0) + 1 : 0;
    daily = {
      played: daily.played + 1,
      wins: daily.wins + (run.won ? 1 : 0),
      currentStreak: streak,
      bestStreak: Math.max(daily.bestStreak, streak),
      lastKey: run.dailyKey,
    };
  }
  const lifetime: Lifetime = {
    matches: prev.matches + 1,
    wins: prev.wins + (run.won ? 1 : 0),
    losses: prev.losses + (run.won ? 0 : 1),
    currentStreak,
    bestStreak: Math.max(prev.bestStreak, currentStreak),
    byMode: { ...prev.byMode, [key]: { matches: line.matches + 1, wins: line.wins + (run.won ? 1 : 0) } },
    items,
    shotsSelf: prev.shotsSelf + run.shotsSelf,
    shotsDealer: prev.shotsDealer + run.shotsDealer,
    liveTaken: prev.liveTaken + run.liveTaken,
    liveDealt: prev.liveDealt + run.liveDealt,
    bloodEarned: prev.bloodEarned + run.bloodEarned,
    rounds: prev.rounds + run.rounds,
    playMs: prev.playMs + run.durationMs,
    fastestWinMs: run.won ? (prev.fastestWinMs === null ? run.durationMs : Math.min(prev.fastestWinMs, run.durationMs)) : prev.fastestWinMs,
    daily,
  };
  return { schema: STATS_SCHEMA, runs: [run, ...stats.runs].slice(0, MAX_RUNS), lifetime };
}

function dayDiff(a: string, b: string): number {
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86_400_000);
}

export const winRate = (line: ModeLine | undefined): number | null =>
  line && line.matches > 0 ? line.wins / line.matches : null;

/** The most used item of all time (ties: the one that comes first in ITEM_NAMES), or null. */
export function favouriteItem(lifetime: Lifetime): { item: ItemName; uses: number } | null {
  let best: { item: ItemName; uses: number } | null = null;
  for (const item of ITEM_NAMES) {
    const uses = lifetime.items[item] ?? 0;
    if (uses > 0 && (best === null || uses > best.uses)) best = { item, uses };
  }
  return best;
}

// ---------------------------------------------------------------- persistence

const isBranch = (v: unknown): v is Branch => v === 'CLASSIC' || v === 'REVAMPED';
const isDiff = (v: unknown): v is Diff => typeof v === 'string' && (DIFFICULTIES as readonly string[]).includes(v);

function cleanItems(v: unknown): Partial<Record<ItemName, number>> | null {
  if (!isRecord(v)) return null;
  const out: Partial<Record<ItemName, number>> = {};
  for (const [k, n] of Object.entries(v)) {
    if (!(ITEM_NAMES as readonly string[]).includes(k) || !isInt(n, 0)) return null;
    out[k as ItemName] = n;
  }
  return out;
}

function cleanRun(v: unknown): RunRecord | null {
  if (!isRecord(v)) return null;
  const items = cleanItems(v.items);
  if (
    !items || typeof v.id !== 'string' || !isNum(v.endedAt) || typeof v.date !== 'string' || !isBranch(v.mode) ||
    !isDiff(v.difficulty) || !isNum(v.seed) || typeof v.daily !== 'boolean' ||
    !(v.dailyKey === null || typeof v.dailyKey === 'string') || !isInt(v.rounds, 0) || !isInt(v.shotsSelf, 0) ||
    !isInt(v.shotsDealer, 0) || !isInt(v.liveTaken, 0) || !isInt(v.liveDealt, 0) || !isNum(v.bloodEarned) ||
    typeof v.won !== 'boolean' || !isNum(v.durationMs) || typeof v.shots !== 'string'
  ) return null;
  return {
    id: v.id, endedAt: v.endedAt, date: v.date, mode: v.mode, difficulty: v.difficulty, seed: v.seed >>> 0,
    daily: v.daily, dailyKey: v.dailyKey as string | null, rounds: v.rounds, shotsSelf: v.shotsSelf,
    shotsDealer: v.shotsDealer, liveTaken: v.liveTaken, liveDealt: v.liveDealt, items,
    bloodEarned: v.bloodEarned, won: v.won, durationMs: v.durationMs, shots: v.shots.slice(0, SHOT_LOG_LIMIT),
  };
}

function cleanLifetime(v: unknown): Lifetime | null {
  if (!isRecord(v) || !isRecord(v.byMode) || !isRecord(v.daily)) return null;
  const items = cleanItems(v.items);
  const d = v.daily;
  const numbers = [
    v.matches, v.wins, v.losses, v.currentStreak, v.bestStreak, v.shotsSelf, v.shotsDealer, v.liveTaken, v.liveDealt,
    v.bloodEarned, v.rounds, v.playMs, d.played, d.wins, d.currentStreak, d.bestStreak,
  ];
  if (!items || !numbers.every((n) => isNum(n) && (n as number) >= 0)) return null;
  if (!(v.fastestWinMs === null || isNum(v.fastestWinMs)) || !(d.lastKey === null || typeof d.lastKey === 'string')) return null;
  const byMode: Record<string, ModeLine> = {};
  for (const [k, line] of Object.entries(v.byMode)) {
    if (!isRecord(line) || !isInt(line.matches, 0) || !isInt(line.wins, 0)) return null;
    byMode[k] = { matches: line.matches, wins: line.wins };
  }
  return {
    matches: v.matches as number, wins: v.wins as number, losses: v.losses as number,
    currentStreak: v.currentStreak as number, bestStreak: v.bestStreak as number, byMode, items,
    shotsSelf: v.shotsSelf as number, shotsDealer: v.shotsDealer as number, liveTaken: v.liveTaken as number,
    liveDealt: v.liveDealt as number, bloodEarned: v.bloodEarned as number, rounds: v.rounds as number,
    playMs: v.playMs as number, fastestWinMs: v.fastestWinMs as number | null,
    daily: {
      played: d.played as number, wins: d.wins as number, currentStreak: d.currentStreak as number,
      bestStreak: d.bestStreak as number, lastKey: d.lastKey as string | null,
    },
  };
}

/** Reads and validates stats; anything unreadable or from another schema yields empty stats. */
export function parseStats(raw: unknown): StatsFile {
  if (!isRecord(raw) || raw.schema !== STATS_SCHEMA || !Array.isArray(raw.runs)) return emptyStats();
  const lifetime = cleanLifetime(raw.lifetime);
  if (!lifetime) return emptyStats();
  const runs = raw.runs.map(cleanRun).filter((r): r is RunRecord => r !== null).slice(0, MAX_RUNS);
  return { schema: STATS_SCHEMA, runs, lifetime };
}

export const loadStats = (store: KeyValueStore | null = defaultStore()): StatsFile => parseStats(readJson(STATS_KEY, store));

export function saveStats(stats: StatsFile, store: KeyValueStore | null = defaultStore()): boolean {
  return writeJson(STATS_KEY, stats, store);
}

/** Loads, records and saves one run. Returns the updated stats. */
export function recordAndSave(run: RunRecord, store: KeyValueStore | null = defaultStore()): StatsFile {
  const next = recordRun(loadStats(store), run);
  saveStats(next, store);
  return next;
}

export const clearStats = (store: KeyValueStore | null = defaultStore()): void => removeKey(STATS_KEY, store);
