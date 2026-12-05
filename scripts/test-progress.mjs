// Run with: npm run test:progress  (node --test, Node's built-in TypeScript stripping; needs src/wasm/pkg for the daily determinism test)
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createMemoryStore } from '../src/progress/storage.ts';
import { SAVE_KEY, SAVE_SCHEMA, clearSave, loadSave, summarize, validateMatch, writeSave } from '../src/progress/save.ts';
import { MAX_RUNS, createTally, emptyStats, favouriteItem, finishRun, loadStats, parseStats, recordAndSave, recordRun, tallyItem, tallyShot, winRate, clearStats, STATS_KEY } from '../src/progress/stats.ts';
import { claimDailyAttempt, dailySeed, dailyStatus, formatCountdown, markDailyFinished, msUntilNextDaily, shareText, utcDateKey } from '../src/progress/daily.ts';
import { dropSeed, mixSeed, roundSeed } from '../src/progress/seeds.ts';
import { freshTutorial, loadTutorial, markSeen, nextTutorialStep, saveTutorial, skipTutorial } from '../src/progress/tutorial.ts';
import { createDialogueEngine, deriveDialogueSeed } from '../src/dialogue/engine.ts';
import { LINES } from '../src/dialogue/lines.ts';

// Golden values: the Daily Chamber of 2026-12-05 must look the same for everyone, on every build of these rules.
// Changing dailySeed, the seed derivation, the live-count range or the drop weights changes these on purpose.
const GOLDEN_SEED = 1903701905;
const GOLDEN_FIRST_CYLINDER = '000001';
const GOLDEN_FIRST_DROPS = ['MIRROR,TOURNIQUET,CIGARETTE', 'TOURNIQUET,SCALPEL,CIGARETTE'];
const CORE = { api: 2, fingerprint: 'abc123' };
const chambers = () => Array.from({ length: 6 }, (_, i) => ({ isLive: i % 3 === 0, isSpent: false }));
const matchFixture = (over = {}) => ({
  branch: 'REVAMPED', difficulty: 'HARD', daily: null, initialSeed: 77, rngSeed: 99, roundsSurvived: 0, bloodCurrency: 15,
  player: { health: 60, maxHealth: 75, items: ['MIRROR', 'SCALPEL'] }, dealer: { health: 100, maxHealth: 125, items: ['MEDKIT'] },
  chambers: chambers(), currentChamberIndex: 0, turn: 'player', doubleDamageActive: null, playerHalveNextHit: false, dealerHalveNextHit: true,
  playerDamageReductionMs: 8000, dealerDamageReductionMs: null, retaliationActive: false, dealerKnownShell: null, dialogue: null,
  tally: createTally(1000), ...over,
});

test('save round-trips and the menu summary reads it', () => {
  const store = createMemoryStore();
  assert.equal(loadSave(CORE, store).status, 'none');
  assert.ok(writeSave(matchFixture(), CORE, 5000, store));
  const loaded = loadSave(CORE, store);
  assert.equal(loaded.status, 'ok');
  assert.deepEqual(loaded.save.match, matchFixture());
  assert.equal(loaded.save.savedAt, 5000);
  const summary = summarize(loaded.save);
  assert.equal(summary.difficulty, 'HARD');
  assert.equal(summary.playerHealth, 60);
  clearSave(store);
  assert.equal(loadSave(CORE, store).status, 'none');
});

test('saves from another schema, game-core API, Rust fingerprint or corrupt data are discarded and removed', () => {
  const store = createMemoryStore();
  const write = (mutate) => {
    writeSave(matchFixture(), CORE, 1, store);
    const raw = JSON.parse(store.getItem(SAVE_KEY));
    mutate(raw);
    store.setItem(SAVE_KEY, JSON.stringify(raw));
  };
  write((r) => { r.schema = SAVE_SCHEMA + 1; });
  assert.deepEqual(loadSave(CORE, store), { status: 'discarded', reason: 'schema' });
  assert.equal(store.getItem(SAVE_KEY), null, 'discarded save is removed');
  write((r) => { r.core.fingerprint = 'other'; });
  assert.deepEqual(loadSave(CORE, store), { status: 'discarded', reason: 'core' });
  write((r) => { r.core.api = 3; });
  assert.deepEqual(loadSave(CORE, store), { status: 'discarded', reason: 'core' });
  write((r) => { r.match.chambers.pop(); });
  assert.deepEqual(loadSave(CORE, store), { status: 'discarded', reason: 'corrupt' });
  write((r) => { r.match.player.items = ['NOPE']; });
  assert.equal(loadSave(CORE, store).status, 'discarded');
  store.setItem(SAVE_KEY, '{not json');
  assert.deepEqual(loadSave(CORE, store), { status: 'discarded', reason: 'corrupt' });
  assert.equal(loadSave(CORE, createMemoryStore()).status, 'none');
});

test('match validation rejects states that are not at a checkpoint', () => {
  assert.ok(validateMatch(matchFixture()));
  assert.equal(validateMatch(matchFixture({ player: { health: 0, maxHealth: 75, items: [] } })), null);
  assert.equal(validateMatch(matchFixture({ currentChamberIndex: 6 })), null);
  assert.equal(validateMatch(matchFixture({ chambers: chambers().map((c) => ({ ...c, isSpent: true })) })), null);
  assert.equal(validateMatch(matchFixture({ turn: 'nobody' })), null);
  assert.equal(validateMatch(matchFixture({ playerDamageReductionMs: 10 ** 7 })), null);
});

test('dialogue memory survives a snapshot/restore and keeps producing the same lines', () => {
  const ctx = { playerHp: 100, playerMaxHp: 100, dealerHp: 100, dealerMaxHp: 100, liveLeft: 2, blankLeft: 3, difficulty: 'NORMAL', branch: 'REVAMPED' };
  const make = () => createDialogueEngine({ seed: deriveDialogueSeed(5), lines: LINES });
  const a = make();
  for (let i = 0; i < 6; i++) a.say({ type: 'BLANK_ON_SELF', actor: 'player', target: 'player' }, ctx, { force: true });
  const snap = JSON.parse(JSON.stringify(a.snapshot()));
  const b = make();
  assert.ok(b.restore(snap));
  for (let i = 0; i < 5; i++) {
    const x = a.say({ type: 'LIVE_HIT_OTHER', actor: 'player', target: 'dealer', damage: 35 }, ctx, { force: true });
    const y = b.say({ type: 'LIVE_HIT_OTHER', actor: 'player', target: 'dealer', damage: 35 }, ctx, { force: true });
    assert.deepEqual(y?.lineIds, x?.lineIds);
  }
  assert.equal(make().restore({ nonsense: true }), false);
});

const run = (over = {}, tallyOver = {}) => {
  const tally = { ...createTally(0), rounds: 3, ...tallyOver };
  return finishRun(tally, { mode: 'REVAMPED', difficulty: 'HARD', seed: 5, daily: false, dailyKey: null, won: true, ...over }, 60_000);
};

test('tally and finishRun count shots, hits, items and blood', () => {
  const t = createTally(0);
  tallyShot(t, { shooter: 'player', target: 'player', live: false, bloodGain: 5 });
  tallyShot(t, { shooter: 'player', target: 'dealer', live: true, bloodGain: 25 });
  tallyShot(t, { shooter: 'dealer', target: 'player', live: true, bloodGain: 0 });
  tallyItem(t, 'player', 'MIRROR'); tallyItem(t, 'player', 'MIRROR'); tallyItem(t, 'dealer', 'MEDKIT');
  const r = finishRun(t, { mode: 'CLASSIC', difficulty: 'NORMAL', seed: 9, daily: false, dailyKey: null, won: false }, 90_000);
  assert.deepEqual([r.shotsSelf, r.shotsDealer, r.liveTaken, r.liveDealt, r.bloodEarned], [1, 1, 1, 1, 30]);
  assert.deepEqual(r.items, { MIRROR: 2 });
  assert.equal(r.shots, '○●●');
  assert.equal(r.durationMs, 90_000);
});

test('stats aggregate lifetime totals, win rates, streaks, favourite item and keep only 50 runs', () => {
  let stats = emptyStats();
  stats = recordRun(stats, run({ won: true }, { items: { MIRROR: 2, SCALPEL: 1 } }));
  stats = recordRun(stats, run({ won: true, difficulty: 'NORMAL' }, { items: { SCALPEL: 3 } }));
  stats = recordRun(stats, run({ won: false }));
  stats = recordRun(stats, run({ won: true, mode: 'CLASSIC' }));
  const life = stats.lifetime;
  assert.equal(life.matches, 4);
  assert.equal(life.wins, 3);
  assert.equal(life.bestStreak, 2);
  assert.equal(life.currentStreak, 1);
  assert.equal(winRate(life.byMode['REVAMPED:HARD']), 0.5);
  assert.equal(winRate(life.byMode['REVAMPED:NORMAL']), 1);
  assert.equal(winRate(life.byMode['CLASSIC:NIGHTMARE']), null);
  assert.deepEqual(favouriteItem(life), { item: 'SCALPEL', uses: 4 });
  assert.equal(life.fastestWinMs, 60_000);
  assert.equal(stats.runs[0].mode, 'CLASSIC', 'newest first');
  for (let i = 0; i < 70; i++) stats = recordRun(stats, run({ won: i % 2 === 0 }));
  assert.equal(stats.runs.length, MAX_RUNS);
  assert.equal(stats.lifetime.matches, 74, 'lifetime keeps counting past the history limit');
});

test('stats persist, survive corruption and clear', () => {
  const store = createMemoryStore();
  recordAndSave(run(), store);
  recordAndSave(run({ won: false }), store);
  const loaded = loadStats(store);
  assert.equal(loaded.runs.length, 2);
  assert.equal(loaded.lifetime.matches, 2);
  assert.deepEqual(parseStats(JSON.parse(store.getItem(STATS_KEY))), loaded);
  store.setItem(STATS_KEY, '[1,2');
  assert.deepEqual(loadStats(store), emptyStats());
  assert.deepEqual(parseStats({ schema: 99, runs: [], lifetime: {} }), emptyStats());
  recordAndSave(run(), store);
  clearStats(store);
  assert.deepEqual(loadStats(store), emptyStats());
});

test('daily stats: only official runs count for the streak, and a gap resets it', () => {
  let stats = emptyStats();
  const daily = (key, won, official = true) => run({ daily: official, dailyKey: key, won });
  stats = recordRun(stats, daily('2026-12-01', true));
  stats = recordRun(stats, daily('2026-12-02', true));
  stats = recordRun(stats, daily('2026-12-02', true, false)); // practice
  assert.equal(stats.lifetime.daily.currentStreak, 2);
  assert.equal(stats.lifetime.daily.played, 2);
  stats = recordRun(stats, daily('2026-12-05', true));
  assert.equal(stats.lifetime.daily.currentStreak, 1);
  assert.equal(stats.lifetime.daily.bestStreak, 2);
  stats = recordRun(stats, daily('2026-12-06', false));
  assert.equal(stats.lifetime.daily.currentStreak, 0);
});

test('daily seed derivation is deterministic, date specific and fixed (golden values)', () => {
  assert.equal(utcDateKey(Date.UTC(2026, 11, 5, 23, 59, 59)), '2026-12-05');
  assert.equal(utcDateKey(Date.UTC(2026, 11, 6, 0, 0, 0)), '2026-12-06');
  assert.equal(dailySeed('2026-12-05'), dailySeed('2026-12-05'));
  const seeds = new Set();
  for (let d = 1; d <= 365; d++) seeds.add(dailySeed(utcDateKey(Date.UTC(2026, 0, d))));
  assert.equal(seeds.size, 365, 'a year of distinct seeds');
  for (const s of seeds) assert.ok(Number.isInteger(s) && s > 0 && s <= 0xffffffff);
  assert.throws(() => dailySeed('tomorrow'));
  assert.equal(dailySeed('2026-12-05'), GOLDEN_SEED);
  assert.equal(msUntilNextDaily(Date.UTC(2026, 11, 5, 23, 0, 0)), 3_600_000);
  assert.equal(formatCountdown(3_725_000), '01:02:05');
});

test('one official daily attempt per UTC day, later ones are practice', () => {
  const store = createMemoryStore();
  assert.equal(dailyStatus('2026-12-05', store), 'fresh');
  assert.equal(claimDailyAttempt('2026-12-05', 1, store), true);
  assert.equal(dailyStatus('2026-12-05', store), 'in-progress');
  assert.equal(claimDailyAttempt('2026-12-05', 2, store), false);
  markDailyFinished('2026-12-05', store);
  assert.equal(dailyStatus('2026-12-05', store), 'finished');
  assert.equal(claimDailyAttempt('2026-12-06', 3, store), true);
});

test('share text', () => {
  assert.equal(shareText({ key: '2026-12-05', won: false, rounds: 4, shots: '●○○●' }), 'Daily Chamber 2026-12-05 — DIED, survived 3 rounds ●○○●');
  assert.match(shareText({ key: '2026-12-05', won: true, rounds: 1, shots: '○'.repeat(30) }), /ESCAPED, survived 1 round ○{24}…$/);
});

test('cylinder and drops derive from the seed and round number only', () => {
  assert.equal(roundSeed(1234, 1), 1234);
  assert.notEqual(roundSeed(1234, 2), roundSeed(1234, 3));
  assert.notEqual(dropSeed(1234, 2, 'player'), dropSeed(1234, 2, 'dealer'));
  assert.equal(mixSeed(1, 2), mixSeed(1, 2));
});

test('the daily seed gives the same cylinders and item drops to everyone (WASM)', async () => {
  const pkg = await import('../src/wasm/pkg/russian_roulette_wasm.js');
  await pkg.default({ module_or_path: await readFile(new URL('../src/wasm/pkg/russian_roulette_wasm_bg.wasm', import.meta.url)) });
  const play = (key, dealerDraws) => {
    const seed = dailySeed(key);
    const out = { rounds: [], drops: [] };
    // Dealer AI draws from the separate chain: any number of them must not change cylinders or drops.
    let chain = seed;
    for (let r = 1; r <= 4; r++) {
      for (let i = 0; i < dealerDraws * r; i++) chain = pkg.roll_floats({ count: 24, seed: chain }).nextSeed;
      out.rounds.push(pkg.create_round({ branch: 'REVAMPED', difficulty: 'HARD', seed: roundSeed(seed, r) }).chambers.map((c) => (c.isLive ? 1 : 0)).join(''));
      out.drops.push(['player', 'dealer'].map((who) => pkg.roll_item_drops({ branch: 'REVAMPED', difficulty: 'HARD', recipient: who, count: r === 1 ? 3 : 2, seed: dropSeed(seed, r - 1, who) }).items.join(',')));
    }
    return out;
  };
  const a = play('2026-12-05', 0);
  assert.deepEqual(play('2026-12-05', 3), a);
  assert.notDeepEqual(play('2026-12-06', 0), a);
  assert.deepEqual(a.rounds[0], GOLDEN_FIRST_CYLINDER);
  assert.deepEqual(a.drops[0], GOLDEN_FIRST_DROPS);
});

test('tutorial: marks arrive in order, only on the player turn, and completion persists', () => {
  const ctx = { gameState: 'PLAYER_TURN', branch: 'REVAMPED', difficulty: 'NORMAL', playerItems: [], bloodCurrency: 0, cheapestPrice: 10, paused: false };
  let state = freshTutorial();
  assert.equal(nextTutorialStep(state, { ...ctx, gameState: 'DEALER_TURN' }), null);
  assert.equal(nextTutorialStep(state, { ...ctx, paused: true }), null);
  assert.equal(nextTutorialStep(state, ctx), 'cylinder');
  state = markSeen(state, 'cylinder');
  assert.equal(nextTutorialStep(state, ctx), 'shooting');
  state = markSeen(state, 'shooting');
  assert.equal(nextTutorialStep(state, ctx), null, 'items and blood wait for their trigger');
  assert.equal(nextTutorialStep(state, { ...ctx, playerItems: ['MIRROR'] }), 'items');
  assert.equal(nextTutorialStep(state, { ...ctx, bloodCurrency: 10 }), 'blood');
  state = markSeen(markSeen(state, 'items'), 'blood');
  assert.equal(state.completed, true);
  const store = createMemoryStore();
  saveTutorial(state, store);
  assert.equal(loadTutorial(store).completed, true);
  assert.equal(nextTutorialStep(loadTutorial(store), ctx), null);
  assert.equal(nextTutorialStep(skipTutorial(freshTutorial()), ctx), null);
  store.setItem('rr_tutorial_v1', 'garbage');
  assert.deepEqual(loadTutorial(store), freshTutorial());
});
