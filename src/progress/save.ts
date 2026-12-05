/**
 * In-progress match save ("Continue").
 *
 * localStorage key `rr_save_v1` holds:
 *   { schema: 1, core: { api, fingerprint }, savedAt, match: SavedMatch }
 *
 * Saves are written only at safe checkpoints (the start of a player or Dealer turn, and after a shop
 * purchase) so a resume never lands mid-animation. A save is discarded (and removed) when its schema
 * number differs, when it was written by another game-core API version or Rust-source fingerprint (the
 * rules may have changed), or when it fails validation. Pure TypeScript, tested by scripts/test-progress.mjs.
 */
import { defaultStore, isInt, isNum, isRecord, readJson, removeKey, writeJson } from './storage.ts';
import type { KeyValueStore } from './storage.ts';
import { DIFFICULTIES, ITEM_NAMES } from './stats.ts';
import type { Branch, Diff, ItemName, RunTally } from './stats.ts';

export const SAVE_KEY = 'rr_save_v1';
export const SAVE_SCHEMA = 1;
const CYLINDER_SIZE = 6;
const MAX_ITEMS = 8;

export interface CoreVersion {
  api: number;
  fingerprint: string;
}

export interface SavedParticipant {
  health: number;
  maxHealth: number;
  items: ItemName[];
}

export interface SavedChamber {
  isLive: boolean;
  isSpent: boolean;
  isEjected?: boolean;
}

export interface SavedMatch {
  branch: Branch;
  difficulty: Diff;
  /** Daily Chamber attempt data, or null for an ordinary match. */
  daily: { key: string; official: boolean } | null;
  initialSeed: number;
  rngSeed: number;
  roundsSurvived: number;
  bloodCurrency: number;
  player: SavedParticipant;
  dealer: SavedParticipant;
  chambers: SavedChamber[];
  currentChamberIndex: number;
  /** Whose turn it was at the checkpoint; the match resumes at the start of that turn. */
  turn: 'player' | 'dealer';
  doubleDamageActive: 'player' | 'dealer' | null;
  playerHalveNextHit: boolean;
  dealerHalveNextHit: boolean;
  /** Cigarette protection left, in ms of play time (absolute browser time is meaningless after a reload). */
  playerDamageReductionMs: number | null;
  dealerDamageReductionMs: number | null;
  retaliationActive: boolean;
  dealerKnownShell: boolean | null;
  /** Dialogue engine memory (opaque here; the engine validates it on restore). */
  dialogue: unknown;
  tally: RunTally;
}

export interface SaveFile {
  schema: number;
  core: CoreVersion;
  savedAt: number;
  match: SavedMatch;
}

export type SaveLoad =
  | { status: 'none' }
  | { status: 'ok'; save: SaveFile }
  | { status: 'discarded'; reason: 'schema' | 'core' | 'corrupt' };

const isDiff = (v: unknown): v is Diff => typeof v === 'string' && (DIFFICULTIES as readonly string[]).includes(v);
const isItem = (v: unknown): v is ItemName => typeof v === 'string' && (ITEM_NAMES as readonly string[]).includes(v);
const isSide = (v: unknown): v is 'player' | 'dealer' => v === 'player' || v === 'dealer';

function cleanParticipant(v: unknown): SavedParticipant | null {
  if (!isRecord(v) || !isInt(v.health, 1) || !isInt(v.maxHealth, 1) || !Array.isArray(v.items)) return null;
  if (v.health > v.maxHealth || v.items.length > MAX_ITEMS || !v.items.every(isItem)) return null;
  return { health: v.health, maxHealth: v.maxHealth, items: [...v.items] as ItemName[] };
}

function cleanTally(v: unknown): RunTally | null {
  if (!isRecord(v) || !isRecord(v.items) || typeof v.shots !== 'string') return null;
  const counts = [v.rounds, v.shotsSelf, v.shotsDealer, v.liveTaken, v.liveDealt];
  if (!isNum(v.startedAt) || !counts.every((n) => isInt(n, 0)) || !isNum(v.bloodEarned) || v.bloodEarned < 0) return null;
  const items: RunTally['items'] = {};
  for (const [k, n] of Object.entries(v.items)) {
    if (!isItem(k) || !isInt(n, 0)) return null;
    items[k] = n;
  }
  return {
    startedAt: v.startedAt, rounds: v.rounds as number, shotsSelf: v.shotsSelf as number, shotsDealer: v.shotsDealer as number,
    liveTaken: v.liveTaken as number, liveDealt: v.liveDealt as number, items, bloodEarned: v.bloodEarned, shots: v.shots,
  };
}

/** Deep validation. A match that is not at a checkpoint-able state (someone dead, cylinder exhausted) is invalid. */
export function validateMatch(v: unknown): SavedMatch | null {
  if (!isRecord(v)) return null;
  if ((v.branch !== 'CLASSIC' && v.branch !== 'REVAMPED') || !isDiff(v.difficulty)) return null;
  let daily: SavedMatch['daily'] = null;
  if (v.daily !== null) {
    if (!isRecord(v.daily) || typeof v.daily.key !== 'string' || typeof v.daily.official !== 'boolean') return null;
    daily = { key: v.daily.key, official: v.daily.official };
  }
  const player = cleanParticipant(v.player);
  const dealer = cleanParticipant(v.dealer);
  const tally = cleanTally(v.tally);
  if (!player || !dealer || !tally) return null;
  if (!isNum(v.initialSeed) || !isNum(v.rngSeed) || !isInt(v.roundsSurvived, 0) || !isInt(v.bloodCurrency, 0)) return null;
  if (!Array.isArray(v.chambers) || v.chambers.length !== CYLINDER_SIZE) return null;
  const chambers: SavedChamber[] = [];
  for (const c of v.chambers) {
    if (!isRecord(c) || typeof c.isLive !== 'boolean' || typeof c.isSpent !== 'boolean') return null;
    chambers.push(c.isEjected === undefined ? { isLive: c.isLive, isSpent: c.isSpent } : { isLive: c.isLive, isSpent: c.isSpent, isEjected: Boolean(c.isEjected) });
  }
  if (chambers.every((c) => c.isSpent)) return null;
  if (!isInt(v.currentChamberIndex, 0, CYLINDER_SIZE - 1) || chambers[v.currentChamberIndex].isSpent) return null;
  if (v.turn !== 'player' && v.turn !== 'dealer') return null;
  if (!(v.doubleDamageActive === null || isSide(v.doubleDamageActive))) return null;
  if (typeof v.playerHalveNextHit !== 'boolean' || typeof v.dealerHalveNextHit !== 'boolean' || typeof v.retaliationActive !== 'boolean') return null;
  for (const ms of [v.playerDamageReductionMs, v.dealerDamageReductionMs]) {
    if (!(ms === null || (isNum(ms) && ms >= 0 && ms <= 60_000))) return null;
  }
  if (!(v.dealerKnownShell === null || typeof v.dealerKnownShell === 'boolean')) return null;
  return {
    branch: v.branch, difficulty: v.difficulty, daily, initialSeed: v.initialSeed >>> 0, rngSeed: v.rngSeed >>> 0,
    roundsSurvived: v.roundsSurvived, bloodCurrency: v.bloodCurrency, player, dealer, chambers,
    currentChamberIndex: v.currentChamberIndex, turn: v.turn, doubleDamageActive: v.doubleDamageActive as 'player' | 'dealer' | null,
    playerHalveNextHit: v.playerHalveNextHit, dealerHalveNextHit: v.dealerHalveNextHit,
    playerDamageReductionMs: v.playerDamageReductionMs as number | null, dealerDamageReductionMs: v.dealerDamageReductionMs as number | null,
    retaliationActive: v.retaliationActive, dealerKnownShell: v.dealerKnownShell as boolean | null,
    dialogue: v.dialogue ?? null, tally,
  };
}

export function writeSave(match: SavedMatch, core: CoreVersion, now: number = Date.now(), store: KeyValueStore | null = defaultStore()): boolean {
  const file: SaveFile = { schema: SAVE_SCHEMA, core: { api: core.api, fingerprint: core.fingerprint }, savedAt: now, match };
  return writeJson(SAVE_KEY, file, store);
}

export const clearSave = (store: KeyValueStore | null = defaultStore()): void => removeKey(SAVE_KEY, store);

/**
 * Reads the save. Incompatible or corrupt data is removed so it can never be offered again.
 * `core` is the engine the page is running; a save from any other build of the rules is discarded.
 */
export function loadSave(core: CoreVersion, store: KeyValueStore | null = defaultStore()): SaveLoad {
  if (!store) return { status: 'none' };
  let rawText: string | null = null;
  try { rawText = store.getItem(SAVE_KEY); } catch { return { status: 'none' }; }
  if (rawText === null) return { status: 'none' };
  const discard = (reason: 'schema' | 'core' | 'corrupt'): SaveLoad => {
    clearSave(store);
    return { status: 'discarded', reason };
  };
  const raw = readJson(SAVE_KEY, store);
  if (!isRecord(raw)) return discard('corrupt');
  if (raw.schema !== SAVE_SCHEMA) return discard('schema');
  if (!isRecord(raw.core) || raw.core.api !== core.api || raw.core.fingerprint !== core.fingerprint) return discard('core');
  const match = validateMatch(raw.match);
  if (!match || !isNum(raw.savedAt)) return discard('corrupt');
  return { status: 'ok', save: { schema: SAVE_SCHEMA, core: { api: core.api, fingerprint: core.fingerprint }, savedAt: raw.savedAt, match } };
}

/** What the main menu shows next to CONTINUE. */
export interface SaveSummary {
  branch: Branch;
  difficulty: Diff;
  daily: boolean;
  playerHealth: number;
  playerMaxHealth: number;
  dealerHealth: number;
  dealerMaxHealth: number;
  round: number;
  savedAt: number;
}

export function summarize(save: SaveFile): SaveSummary {
  const m = save.match;
  return {
    branch: m.branch, difficulty: m.difficulty, daily: m.daily !== null,
    playerHealth: m.player.health, playerMaxHealth: m.player.maxHealth,
    dealerHealth: m.dealer.health, dealerMaxHealth: m.dealer.maxHealth,
    round: m.tally.rounds, savedAt: save.savedAt,
  };
}
