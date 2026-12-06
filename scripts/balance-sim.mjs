// Headless balance simulation. Run with: npm run sim:balance [-- --player average --matches 3000 --ablation 1200 --seed 1 --json out.json --quick]
//
// Plays whole matches against the REAL rules: the Rust core compiled to WASM (src/wasm/pkg, checked
// against the Rust source fingerprint) and the real dealer AIs (Rust `decide_classic_dealer`, and the
// TypeScript tactical engine bundled with esbuild). The match flow mirrors src/hooks/useGameState.ts.
//
//   * "novice", "average" and "skilled" player policies (see PROFILES): human-like players that make
//     occasional mistakes, use items on gut feel and sometimes hold items too long.
//   * "ai-vs-ai": the dealer AI also plays the player's seat (roles swapped), measuring the seat/first-move edge.
//   * item impact: ablation runs remove one item from the player's side (drops + shop) or from the
//     dealer's drops, and report the change in the player's win rate against the baseline.
import { readFile } from 'node:fs/promises';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { computeFingerprint } from './wasm-tools.mjs';

const args = new Map();
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (!a.startsWith('--')) continue;
  const next = process.argv[i + 1];
  if (next === undefined || next.startsWith('--')) args.set(a.slice(2), true);
  else { args.set(a.slice(2), next); i++; }
}
const quick = args.has('quick');
const MATCHES = Number(args.get('matches') ?? (quick ? 400 : 2000));
const ABLATION = Number(args.get('ablation') ?? (quick ? 150 : 1000));
const BASE_SEED = Number(args.get('seed') ?? 1) >>> 0;
const ONLY = args.get('only'); // e.g. REVAMPED:HARD
const NO_ABLATION = args.has('no-ablation');
const NO_SHOP = args.has('no-shop'); // exploration aid: the player never buys
const REQUESTED_PLAYER = String(args.get('player') ?? 'average').toLowerCase();
const PLAYER_ALIASES = { scripted: 'skilled', reasonable: 'average' };
const PLAYER_PROFILE = PLAYER_ALIASES[REQUESTED_PLAYER] ?? REQUESTED_PLAYER;

// Human-like policies. These are deliberately not optimal: knowledge is fuzzy, items are sometimes
// held until it is too late, and a nervous player occasionally pulls the wrong trigger.
const PROFILES = {
  novice: {
    knowledgeNoise: 0.28, guessChance: 0.35, forgetKnown: 0.25,
    mirrorUse: 0.30, pentagramUse: 0.55,
    holdItem: 0.42, holdEmergency: 0.10,
    healFrac: 0.48, healHpRev: 45, healHpClassic: 35,
    liveP: 0.72, blankP: 0.22, selfSafeHpRev: 80, selfSafeHpClassic: 65,
    scalpelP: 0.72, tourniquetP: 0.52, cigP: 0.58,
    badShot: 0.18, gutItem: 0.12, shopChance: 0.2, maxItemsPerTurn: 1, classicMaxItemsPerTurn: 1, maxBuysPerTurn: 1,
  },
  average: {
    knowledgeNoise: 0.16, guessChance: 0.18, forgetKnown: 0.10,
    mirrorUse: 0.62, pentagramUse: 0.80,
    holdItem: 0.22, holdEmergency: 0.03,
    healFrac: 0.38, healHpRev: 45, healHpClassic: 35,
    liveP: 0.64, blankP: 0.25, selfSafeHpRev: 70, selfSafeHpClassic: 55,
    scalpelP: 0.58, tourniquetP: 0.42, cigP: 0.46,
    badShot: 0.09, gutItem: 0.06, shopChance: 0.35, maxItemsPerTurn: 2, classicMaxItemsPerTurn: 1, maxBuysPerTurn: 1,
  },
  skilled: {
    knowledgeNoise: 0.06, guessChance: 0.04, forgetKnown: 0.0,
    mirrorUse: 0.92, pentagramUse: 1.0,
    holdItem: 0.06, holdEmergency: 0.0,
    healFrac: 0.32, healHpRev: 45, healHpClassic: 35,
    liveP: 0.58, blankP: 0.28, selfSafeHpRev: 70, selfSafeHpClassic: 60,
    scalpelP: 0.52, tourniquetP: 0.36, cigP: 0.40,
    badShot: 0.03, gutItem: 0.02, shopChance: 0.6, maxItemsPerTurn: 3, classicMaxItemsPerTurn: 2, maxBuysPerTurn: 2,
  },
};
if (!PROFILES[PLAYER_PROFILE]) {
  console.error(`Unknown --player "${REQUESTED_PLAYER}". Use novice, average or skilled.`);
  process.exit(1);
}
const PROFILE = PROFILES[PLAYER_PROFILE];

// ---------- load WASM + TS modules ----------
const root = fileURLToPath(new URL('..', import.meta.url));
const pkg = await import(new URL('../src/wasm/pkg/russian_roulette_wasm.js', import.meta.url));
const wasmBytes = await readFile(new URL('../src/wasm/pkg/russian_roulette_wasm_bg.wasm', import.meta.url));
await pkg.default({ module_or_path: wasmBytes });
if (pkg.build_fingerprint() !== computeFingerprint()) {
  console.error('src/wasm/pkg is stale (Rust sources changed). Run `npm run build:wasm` first.');
  process.exit(1);
}
const bundled = await build({
  stdin: {
    contents: `export { decideDealerMove } from './src/ai/tacticalEngine.ts';
export { getItemPrice, ITEM_METADATA } from './src/gameData.ts';
export { getStartingSetup } from './src/startingSetup.ts';`,
    resolveDir: root,
    sourcefile: 'balance-entry.ts',
    loader: 'ts',
  },
  bundle: true, write: false, format: 'esm', platform: 'node', logLevel: 'silent',
});
const ts = await import('data:text/javascript;base64,' + Buffer.from(bundled.outputFiles[0].text).toString('base64'));
const { decideDealerMove, getItemPrice, getStartingSetup } = ts;
// Exploration aid: --setup '{"REVAMPED:VERY_HARD":{"dealerHealth":120}}' overrides the shipped starting table.
const SETUP_OVERRIDE = typeof args.get('setup') === 'string' ? JSON.parse(args.get('setup')) : {};

// ---------- deterministic Math.random (the tactical engine falls back to it) ----------
let mathState = 0x9e3779b9;
Math.random = () => {
  mathState = (mathState + 0x6d2b79f5) >>> 0;
  let t = mathState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const ITEMS = ['MIRROR', 'PLIERS', 'WHISKEY', 'TOURNIQUET', 'CIGARETTE', 'SCALPEL', 'DEFIBRILLATOR', 'PENTAGRAM', 'RAZORBLADE', 'SYRINGE', 'MEDKIT'];
const SHOP = ['MIRROR', 'PLIERS', 'RAZORBLADE', 'WHISKEY', 'TOURNIQUET', 'PENTAGRAM', 'CIGARETTE', 'SYRINGE', 'SCALPEL', 'DEFIBRILLATOR'];
const DIFFS = ['NORMAL', 'HARD', 'VERY_HARD', 'NIGHTMARE'];
const BRANCHES = ['REVAMPED', 'CLASSIC'];
const TARGETS = { NORMAL: [65, 70], HARD: [47, 53], VERY_HARD: [35, 41], NIGHTMARE: [25, 31] };
const LIVE_RANGE = {
  CLASSIC: { NORMAL: [1, 2], HARD: [1, 3], VERY_HARD: [2, 4], NIGHTMARE: [2, 5] },
  REVAMPED: { NORMAL: [1, 3], HARD: [1, 4], VERY_HARD: [2, 4], NIGHTMARE: [2, 5] },
};

// Virtual clock (ms) per action, from the animation schedule in useGameState (cigarette lasts 20 s of real time).
const T_SHOT = 3600, T_ITEM = 3400, T_ITEM_LONG = 5000, T_DEALER_THINK = 1200;

function startingSetup(difficulty, branch) {
  const t = { ...getStartingSetup(difficulty, branch), ...(SETUP_OVERRIDE[`${branch}:${difficulty}`] ?? {}) };
  return { pHp: t.playerHealth, pItems: t.playerItems, dHp: t.dealerHealth, dItems: t.dealerItems, pRefill: t.playerRefill, dRefill: t.dealerRefill };
}

// ---------- the match ----------
function playMatch({ branch, difficulty, seed, playerSeat, ablate, extra }) {
  const classic = branch === 'CLASSIC';
  const setup = startingSetup(difficulty, branch);
  const S = {
    seed: seed >>> 0 || 1,
    chambers: [], idx: 0,
    p: { health: setup.pHp, maxHealth: setup.pHp, items: [] },
    d: { health: setup.dHp, maxHealth: setup.dHp, items: [] },
    double: null, pCig: null, dCig: null, pHalve: false, dHalve: false,
    blood: 0, clock: 1_000_000, retaliation: { player: false, dealer: false },
    known: { player: null, dealer: null }, itemsThisTurn: 0,
  };
  const stats = { shots: 0, selfShots: 0, dealerShots: 0, liveSelf: 0, liveDealer: 0, rounds: 0, actions: 0, used: {}, bought: {}, bloodEarned: 0 };

  const advance = (next) => { S.seed = next >>> 0; };
  const rollDrops = (count, recipient) => {
    const out = [];
    for (let i = 0; i < count; i++) {
      for (let attempt = 0; attempt < 40; attempt++) {
        const r = pkg.roll_item_drops({ count: 1, difficulty, recipient, branch, seed: S.seed });
        advance(r.nextSeed);
        const item = r.items[0];
        if (ablate && ablate.side === recipient && ablate.item === item) continue;
        out.push(item);
        break;
      }
    }
    return out;
  };
  const floats = (n) => { const r = pkg.roll_floats({ count: n, seed: S.seed }); advance(r.nextSeed); return r.values; };

  const startRound = (initial) => {
    const r = pkg.create_round({ difficulty, branch, seed: S.seed });
    advance(r.nextSeed);
    S.chambers = r.chambers; S.idx = 0; S.double = null;
    S.retaliation = { player: false, dealer: false };
    S.known = { player: null, dealer: null }; S.itemsThisTurn = 0;
    stats.rounds++;
    if (!initial) {
      const pd = rollDrops(setup.pRefill, 'player');
      const dd = rollDrops(setup.dRefill, 'dealer');
      S.p.items = [...S.p.items, ...pd].slice(0, 8);
      S.d.items = [...S.d.items, ...dd].slice(0, 8);
    }
  };

  S.p.items = rollDrops(setup.pItems, 'player');
  if (extra) S.p.items.push(extra); // item impact: one forced extra copy on identical seeds
  S.d.items = rollDrops(setup.dItems, 'dealer');
  startRound(true);

  const live = () => S.chambers.filter(c => c.isLive && !c.isSpent).length;
  const blank = () => S.chambers.filter(c => !c.isLive && !c.isSpent).length;
  const mine = (who) => (who === 'player' ? S.p : S.d);
  const cigActive = (who) => { const e = who === 'player' ? S.pCig : S.dCig; return Boolean(e && S.clock < e); };
  const other = (who) => (who === 'player' ? 'dealer' : 'player');

  // ---- human knowledge (deliberately fuzzy) ----
  const gaussian = () => {
    let u = 0, v = 0;
    while (u === 0) u = Math.random();
    while (v === 0) v = Math.random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  const humanP = () => {
    const k = S.known.player;
    let base;
    if (k !== null && Math.random() >= PROFILE.forgetKnown) {
      base = k ? 1 : 0;
    } else {
      const l = live(), b = blank(), tot = l + b;
      if (tot === 0) base = 0.5;
      else if (l === 0) base = 0;
      else if (b === 0) base = 1;
      else if (difficulty === 'NORMAL') base = l / tot; // full chamber HUD
      else {
        // Other difficulties: Bayesian estimate from what has been fired this round and the prior live range.
        const [lo, hi] = LIVE_RANGE[branch][difficulty];
        const fired = 6 - tot;
        const firedLive = S.chambers.filter(c => c.isSpent && c.isLive).length;
        const C = (n, k) => { if (k < 0 || k > n) return 0; let r = 1; for (let i = 0; i < k; i++) r = r * (n - i) / (i + 1); return r; };
        let num = 0, den = 0;
        for (let L = lo; L <= hi; L++) {
          const w = C(6 - fired, L - firedLive) / C(6, L);
          den += w; num += w * (L - firedLive) / (6 - fired);
        }
        base = den > 0 ? num / den : l / tot;
      }
      if (Math.random() < PROFILE.guessChance) base = 0.5;
      else base += gaussian() * PROFILE.knowledgeNoise;
    }
    return Math.max(0.02, Math.min(0.98, base));
  };

  // ---- human decision ----
  const playerPolicy = () => {
    const me = S.p, foe = S.d, items = me.items;
    const has = (t) => items.indexOf(t);
    const hpFrac = me.health / me.maxHealth;
    const p = humanP();
    const total = live() + blank();
    const missing = me.maxHealth - me.health;
    const itemsLocked = S.itemsThisTurn >= (classic ? PROFILE.classicMaxItemsPerTurn : PROFILE.maxItemsPerTurn);
    const hold = (emergency = false) => Math.random() < (emergency ? PROFILE.holdEmergency : PROFILE.holdItem);
    const item = (type, emergency = false) => {
      const index = has(type);
      return index >= 0 && !hold(emergency) ? { item: index } : null;
    };

    // Healing first when in danger. A held item stays in the rack (that is the mistake).
    const danger = classic ? me.health <= PROFILE.healHpClassic : me.health <= PROFILE.healHpRev;
    if (danger || hpFrac <= PROFILE.healFrac) {
      if (has('MEDKIT') >= 0 && missing >= 1) {
        const choice = item('MEDKIT', danger);
        if (choice) return choice;
      } else if (has('SYRINGE') >= 0 && missing >= 25) {
        const choice = item('SYRINGE', danger);
        if (choice) return choice;
      } else if (has('DEFIBRILLATOR') >= 0 && me.maxHealth > 30 && missing >= 25) {
        const choice = item('DEFIBRILLATOR', danger);
        if (choice) return choice;
      } else if (has('WHISKEY') >= 0 && missing >= 20) {
        const choice = item('WHISKEY', danger);
        if (choice) return choice;
      }
    }
    if (missing >= 45) {
      const choice = item('MEDKIT');
      if (choice) return choice;
    }
    if (missing >= 30) {
      const choice = item('WHISKEY');
      if (choice) return choice;
    }

    // Gut-feel item use: not optimal, but plausible.
    if (!itemsLocked && Math.random() < PROFILE.gutItem) {
      const candidates = [];
      const add = (type) => { const index = has(type); if (index >= 0) candidates.push(index); };
      if (missing >= 20) add('WHISKEY');
      if (missing >= 25) add('SYRINGE');
      if (hpFrac < foe.health / foe.maxHealth - 0.25) add('PENTAGRAM');
      if (total > 1 && S.known.player === null) add('MIRROR');
      if (!S.pHalve && p >= 0.35) add('TOURNIQUET');
      if (!cigActive('player') && p >= 0.35) add('CIGARETTE');
      if (!S.double && p >= 0.5 && foe.health > 35 && me.health > 30) add('RAZORBLADE');
      if (!S.double && p >= 0.5 && foe.health > 35) add('SCALPEL');
      if (candidates.length > 0) return { item: candidates[Math.floor(Math.random() * candidates.length)] };
    }

    if (classic) {
      // Classic: the only choices are items before the forced self-shot.
      if (itemsLocked) return { shoot: 'player' };
      if (has('PENTAGRAM') >= 0 && me.health / me.maxHealth < foe.health / foe.maxHealth - 0.3 && Math.random() < PROFILE.pentagramUse) {
        const choice = item('PENTAGRAM');
        if (choice) return choice;
      }
      if (p > 0 && p < 1 && has('MIRROR') >= 0 && total > 2 && S.known.player === null && Math.random() < PROFILE.mirrorUse) return { item: has('MIRROR') };
      // Pliers swap the current shell for the next one (which I then fire): only worth it when the current shell is much likelier live.
      const nextIfLive = total > 1 ? (live() - 1) / (total - 1) : 0;
      if (p >= 0.6 && p - nextIfLive >= 0.2 && total > 1 && me.health > 10 && has('PLIERS') >= 0) {
        const choice = item('PLIERS');
        if (choice) return choice;
      }
      if (items.length >= 7 && has('MIRROR') >= 0) {
        const choice = item('MIRROR');
        if (choice) return choice;
      }
      if (p > 0.25 && !S.pHalve && has('TOURNIQUET') >= 0) {
        const choice = item('TOURNIQUET');
        if (choice) return choice;
      }
      if (p > 0.25 && !cigActive('player') && has('CIGARETTE') >= 0) {
        const choice = item('CIGARETTE');
        if (choice) return choice;
      }
      return { shoot: 'player' };
    }

    // Revamped
    if (!itemsLocked) {
      if (p > 0.02 && p < 0.98 && has('MIRROR') >= 0 && total > 1 && S.known.player === null && Math.random() < PROFILE.mirrorUse) {
        return { item: has('MIRROR') };
      }
      if (has('PENTAGRAM') >= 0 && hpFrac < foe.health / foe.maxHealth - 0.3 && foe.health > 40 && Math.random() < PROFILE.pentagramUse) {
        const choice = item('PENTAGRAM');
        if (choice) return choice;
      }
    }
    if (p >= PROFILE.liveP) {
      if (!itemsLocked && !S.double && has('SCALPEL') >= 0 && foe.health > 35) {
        const choice = item('SCALPEL');
        if (choice) return choice;
      }
      if (!itemsLocked && !S.double && has('RAZORBLADE') >= 0 && foe.health > 35 && me.health > 25) {
        const choice = item('RAZORBLADE');
        if (choice) return choice;
      }
      return { shoot: 'dealer' };
    }
    if (p <= PROFILE.blankP) {
      if (!itemsLocked && !S.double && has('RAZORBLADE') >= 0 && me.health > 30 && foe.health > 0) {
        const choice = item('RAZORBLADE');
        if (choice) return choice;
      }
      return { shoot: 'player' }; // free blank: +5 blood, keep the turn
    }
    // Unknown shell.
    if (!itemsLocked) {
      if (items.length >= 8 && has('PLIERS') >= 0 && p < 0.35 && me.health > 30) {
        const choice = item('PLIERS');
        if (choice) return choice;
      }
      if (!S.pHalve && p >= PROFILE.tourniquetP && hpFrac <= 0.8 && has('TOURNIQUET') >= 0) {
        const choice = item('TOURNIQUET');
        if (choice) return choice;
      }
      if (!cigActive('player') && p >= PROFILE.cigP && hpFrac <= 0.6 && has('CIGARETTE') >= 0) {
        const choice = item('CIGARETTE');
        if (choice) return choice;
      }
      if (!S.double && p >= PROFILE.scalpelP && foe.health > 35 && has('SCALPEL') >= 0) {
        const choice = item('SCALPEL');
        if (choice) return choice;
      }
    }
    const selfSafe = me.health > (S.pHalve ? 35 : PROFILE.selfSafeHpRev) && p <= PROFILE.blankP;
    return { shoot: selfSafe ? 'player' : 'dealer' };
  };

  // ---- shop: spend blood the way a sensible player would ----
  const shop = () => {
    const wants = classic
      ? ['TOURNIQUET', 'CIGARETTE', 'SYRINGE', 'PLIERS', 'WHISKEY']
      : ['MIRROR', 'SYRINGE', 'TOURNIQUET', 'SCALPEL', 'WHISKEY', 'CIGARETTE'];
    if (NO_SHOP) return;
    if (Math.random() > PROFILE.shopChance) return;
    for (let guard = 0; guard < PROFILE.maxBuysPerTurn; guard++) {
      const items = S.p.items;
      if (items.length >= 8) return;
      let bought = false;
      for (const item of wants) {
        if (ablate && ablate.side === 'player' && ablate.item === item) continue;
        if (items.includes(item) && !['MIRROR', 'TOURNIQUET'].includes(item)) continue;
        if (items.filter(i => i === item).length >= 2) continue;
        const cost = getItemPrice(item, difficulty);
        if (S.blood >= cost) {
          S.blood -= cost; S.p.items = [...items, item];
          stats.bought[item] = (stats.bought[item] ?? 0) + 1; bought = true; break;
        }
      }
      if (!bought) return;
    }
  };

  // ---- dealer AI (also used for the player's seat in ai-vs-ai) ----
  const aiDecide = (who) => {
    const foe = other(who);
    const dealerLike = mine(who), playerLike = mine(foe);
    const known = S.known[who];
    if (classic) {
      const [itemRoll, mirrorRoll] = floats(2);
      const d = pkg.decide_classic_dealer({
        difficulty, dealer: dealerLike, player: playerLike, liveCount: live(), blankCount: blank(), knownCurrentShell: known,
        dealerDamageReductionActive: cigActive(who), dealerHalveNextHit: who === 'dealer' ? S.dHalve : S.pHalve,
        itemsUsedThisTurn: S.itemsThisTurn, itemRoll, mirrorRoll,
      });
      return d.action === 'USE_ITEM' ? { item: d.itemIndex } : { shoot: who };
    }
    const rolls = floats(24); let cursor = 0;
    const d = decideDealerMove({
      difficulty, branch, dealer: dealerLike, player: playerLike, liveCount: live(), blankCount: blank(),
      knownCurrentShell: known,
      doubleDamageActive: S.double === null ? null : S.double === who ? 'dealer' : 'player',
      retaliationActive: S.retaliation[who],
      dealerDamageReductionActive: cigActive(who), playerDamageReductionActive: cigActive(foe),
      dealerHalveNextHit: who === 'dealer' ? S.dHalve : S.pHalve, playerHalveNextHit: who === 'dealer' ? S.pHalve : S.dHalve,
      itemsUsedThisTurn: S.itemsThisTurn,
      rng: () => (cursor < rolls.length ? rolls[cursor++] : Math.random()),
    });
    if (d.action === 'USE_ITEM' && d.itemIndex >= 0 && d.itemIndex < dealerLike.items.length) return { item: d.itemIndex };
    return { shoot: d.action === 'SHOOT' && d.target === 'dealer' ? who : foe };
  };

  const done = () => S.p.health <= 0 || S.d.health <= 0;
  let turn = 'player';
  let turnFresh = true;
  for (let guard = 0; guard < 4000 && !done(); guard++) {
    stats.actions++;
    const who = turn;
    if (who === 'player' && turnFresh && playerSeat === 'script') shop();
    turnFresh = false;
    if (who === 'dealer') S.clock += T_DEALER_THINK;
    let decision = who === 'player' && playerSeat === 'script' ? playerPolicy() : aiDecide(who);
    if (who === 'player' && playerSeat === 'script' && decision.shoot !== undefined && !classic && Math.random() < PROFILE.badShot) {
      // A nervous trigger pull at the wrong target.
      decision = { shoot: Math.random() < 0.5 ? 'player' : 'dealer' };
    }

    if (decision.item !== undefined) {
      const user = mine(who);
      const itemType = user.items[decision.item];
      if (!itemType || (classic && itemType === 'SCALPEL')) { // invalid choice: fall back to shooting
        decision.item = undefined; decision.shoot = who === 'player' ? 'player' : 'dealer';
      } else {
        const res = pkg.resolve_item({
          branch, chambers: S.chambers, currentChamberIndex: S.idx, player: S.p, dealer: S.d, user: who, itemIndex: decision.item,
          doubleDamageActive: S.double, playerDamageReductionEnd: S.pCig, dealerDamageReductionEnd: S.dCig,
          playerHalveNextHit: S.pHalve, dealerHalveNextHit: S.dHalve, nowMs: S.clock,
        });
        S.chambers = res.chambers; S.idx = res.currentChamberIndex; S.p = res.player; S.d = res.dealer; S.double = res.doubleDamageActive;
        S.pCig = res.playerDamageReductionEnd; S.dCig = res.dealerDamageReductionEnd; S.pHalve = res.playerHalveNextHit; S.dHalve = res.dealerHalveNextHit;
        S.itemsThisTurn++;
        if (who === 'player') stats.used[itemType] = (stats.used[itemType] ?? 0) + 1;
        S.clock += (itemType === 'MEDKIT' ? T_ITEM_LONG : T_ITEM);
        if (itemType === 'PLIERS') S.known[who] = null;
        if (who === 'dealer') { if (res.dealerKnownShell !== null) S.known.dealer = res.dealerKnownShell; }
        else if (itemType === 'MIRROR') S.known.player = S.chambers[S.idx].isLive; // the player reads the mirror
        else if (itemType === 'RAZORBLADE') S.known.player = true;
        if (res.cylinderEmpty) { startRound(false); turn = 'player'; turnFresh = true; }
        continue;
      }
    }

    // ---- shoot ----
    const shooter = who;
    const target = decision.shoot === undefined ? 'dealer' : (decision.shoot === shooter ? shooter : other(shooter));
    const eff = classic ? shooter : target;
    if (shooter === 'dealer') S.retaliation.dealer = false;
    if (shooter === 'player') S.retaliation.player = false;
    const res = pkg.resolve_shot({
      branch, difficulty, chambers: S.chambers, currentChamberIndex: S.idx, player: S.p, dealer: S.d, shooter, target: eff,
      doubleDamageActive: S.double, playerDamageReductionActive: cigActive('player'), dealerDamageReductionActive: cigActive('dealer'),
      playerHalveNextHit: S.pHalve, dealerHalveNextHit: S.dHalve, bloodCurrency: S.blood,
    });
    stats.shots++;
    if (shooter === 'player') {
      if (eff === 'player') { stats.selfShots++; if (res.chamberWasLive) stats.liveSelf++; }
      else { stats.dealerShots++; if (res.chamberWasLive) stats.liveDealer++; }
      stats.bloodEarned += res.bloodCurrency - S.blood;
    }
    S.chambers = res.chambers; S.p = res.player; S.d = res.dealer; S.double = res.doubleDamageActive;
    S.blood = res.bloodCurrency; S.pHalve = res.playerHalveNextHit; S.dHalve = res.dealerHalveNextHit;
    S.clock += T_SHOT;
    S.idx = (S.idx + 1) % 6; S.known = { player: null, dealer: null };
    if (!res.chamberWasLive && res.retaliationActive) S.retaliation[other(shooter)] = true;
    if (done()) break;
    if (res.cylinderEmpty) { startRound(false); turn = 'player'; turnFresh = true; continue; }
    if (!res.chamberWasLive && res.retainsTurn) continue; // blank on self keeps the turn
    S.itemsThisTurn = 0;
    turn = other(turn); turnFresh = true;
  }
  const win = S.d.health <= 0 && S.p.health > 0;
  return { win, stalled: !done(), stats };
}

// ---------- aggregation ----------
function mix(a, b) { let h = (a ^ Math.imul(b, 0x9e3779b1)) >>> 0; h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0; h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0; return (h ^ (h >>> 16)) >>> 0 || 1; }
function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; }

function runBatch(branch, difficulty, n, playerSeat, ablate, salt, extra) {
  // Common random numbers: the seed list depends only on the config, never on the variant being measured.
  const base = mix(BASE_SEED, hashStr(`${branch}:${difficulty}`));
  let wins = 0, stalled = 0, rounds = 0, shots = 0, actions = 0, selfShots = 0, liveSelf = 0, bloodEarned = 0;
  const usedMatches = {}, usedWins = {};
  for (let i = 0; i < n; i++) {
    mathState = mix(base, i + 7);
    const r = playMatch({ branch, difficulty, seed: mix(base, i), playerSeat, ablate, extra });
    if (r.win) wins++;
    if (r.stalled) stalled++;
    rounds += r.stats.rounds; shots += r.stats.shots; actions += r.stats.actions; selfShots += r.stats.selfShots; liveSelf += r.stats.liveSelf; bloodEarned += r.stats.bloodEarned;
    for (const item of Object.keys(r.stats.used)) { usedMatches[item] = (usedMatches[item] ?? 0) + 1; if (r.win) usedWins[item] = (usedWins[item] ?? 0) + 1; }
  }
  const rate = wins / n;
  return {
    n, win: rate, se: Math.sqrt(rate * (1 - rate) / n), stalled,
    rounds: rounds / n, shots: shots / n, actions: actions / n, selfShots: selfShots / n, liveSelf: liveSelf / n, blood: bloodEarned / n,
    usedMatches, usedWins,
  };
}

const pct = (x) => (100 * x).toFixed(1).padStart(5) + '%';
const signed = (x) => ((x >= 0 ? '+' : '') + (100 * x).toFixed(1)).padStart(6);
const report = { player: PLAYER_PROFILE, matches: MATCHES, ablation: ABLATION, seed: BASE_SEED, fingerprint: pkg.build_fingerprint(), configs: {} };
const started = Date.now();

for (const branch of BRANCHES) {
  for (const difficulty of DIFFS) {
    if (ONLY && ONLY !== `${branch}:${difficulty}`) continue;
    const key = `${branch}:${difficulty}`;
    const scripted = runBatch(branch, difficulty, MATCHES, 'script', null, 'base');
    const selfPlay = runBatch(branch, difficulty, MATCHES, 'ai', null, 'ai');
    const entry = { scripted, selfPlay, ablation: {} };
    report.configs[key] = entry;
    const t = TARGETS[difficulty];
    console.log(`\n=== ${key.padEnd(20)} ${PLAYER_PROFILE} player win ${pct(scripted.win)} (+-${(196 * scripted.se).toFixed(1)}) [target ${t[0]}-${t[1]}%]  ai-vs-ai seat win ${pct(selfPlay.win)}`);
    console.log(`    avg rounds ${scripted.rounds.toFixed(2)}  shots ${scripted.shots.toFixed(1)}  actions ${scripted.actions.toFixed(1)}  self-shots ${scripted.selfShots.toFixed(1)}  stalled ${scripted.stalled}`);
    const usage = ITEMS.map(i => `${i.slice(0, 4)} ${(100 * (scripted.usedMatches[i] ?? 0) / scripted.n).toFixed(0)}%`).join('  ');
    console.log(`    items used in matches: ${usage}`);
    if (NO_ABLATION) continue;
    const lines = [];
    const ref = runBatch(branch, difficulty, ABLATION, 'script', null, 'ref');
    for (const item of ITEMS) {
      if (classic(branch) && item === 'SCALPEL') continue;
      const withItem = runBatch(branch, difficulty, ABLATION, 'script', null, 'x', item);
      entry.ablation[item] = { extraCopyDelta: withItem.win - ref.win, reference: ref.win };
      lines.push(`    ${item.padEnd(14)} +1 extra copy at start: ${signed(withItem.win - ref.win)} pts`);
    }
    console.log(`  item value: win-rate change from one forced extra copy, same ${ABLATION} seeds (noise about +-${(196 * Math.sqrt(0.25 / ABLATION) * 0.5).toFixed(1)} pts, paired):`);
    console.log(lines.join('\n'));
  }
}
function classic(branch) { return branch === 'CLASSIC'; }

console.log(`\nDone in ${((Date.now() - started) / 1000).toFixed(1)} s.`);
console.log(`\nSummary (${PLAYER_PROFILE} player win rate vs target):`);
for (const [key, e] of Object.entries(report.configs)) {
  const [, d] = key.split(':');
  const t = TARGETS[d];
  const w = 100 * e.scripted.win;
  console.log(`  ${key.padEnd(20)} ${w.toFixed(1).padStart(5)}%  target ${t[0]}-${t[1]}%  ${w >= t[0] - 2 && w <= t[1] + 2 ? 'ok' : 'OUT'}`);
}
if (typeof args.get('json') === 'string') writeFileSync(args.get('json'), JSON.stringify(report, null, 2));
