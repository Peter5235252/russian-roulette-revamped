/**
 * Context-aware dialogue selector. Pure TypeScript, no DOM / React / game imports,
 * so it runs under plain node (see scripts/test-dialogue.mjs).
 *
 * The engine owns its own seeded PRNG: it never touches the rules seed chain
 * (cylinders, item drops, dealer AI), so dialogue cannot change rule outcomes.
 */
import type {
  Cond, DialogueContext, DialogueEvent, DialogueEventType, DialogueResult, ItemName, ItemRecord,
  LineDef, LineTable, Mood, Range, SayOptions, ShotRecord, Side, SubtitleCue, Tone,
} from './types.ts';

// ---------------------------------------------------------------- utilities

/** mulberry32: tiny, fast, good enough for picking lines. */
export function createSeededRng(seed: number): SeededRng {
  let a = seed >>> 0;
  const next = (() => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }) as SeededRng;
  next.getState = () => a >>> 0;
  next.setState = (state: number) => { a = state | 0; };
  return next;
}

/** A mulberry32 generator whose position can be saved and restored (match save/resume). */
export interface SeededRng {
  (): number;
  getState(): number;
  setState(state: number): void;
}

/** Everything the engine remembers about a match; plain JSON. Used by the save system. */
export interface DialogueSnapshot {
  rngState: number | null;
  moodValue: number;
  cylinders: number;
  shots: ShotRecord[];
  recentItems: ItemRecord[];
  itemCounts: [string, number][];
  npcTalks: [string, number][];
  totalTalks: number;
  history: string[];
  lastText: string;
  seen: [string, number][];
  spokeWindow: boolean[];
  lastFracs: { p: number; d: number };
}

/** Derive the dialogue seed from the match's initialSeed (a separate stream from the rules chain). */
export function deriveDialogueSeed(initialSeed: number): number {
  let h = (initialSeed >>> 0) ^ 0xd1a10635;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) || 1;
}

/** Reading-speed duration for a subtitle, before the accessibility scale (about 22 chars/second). */
export function estimateDurationMs(text: string): number {
  return Math.max(1900, Math.min(8000, Math.round(900 + text.length * 42)));
}

const NUM_WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const ORDINALS = ['zeroth', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];
const numWord = (n: number): string => NUM_WORDS[n] ?? String(n);
const ordinal = (n: number): string => ORDINALS[n] ?? `${n}th`;
const timesWord = (n: number): string => (n === 1 ? 'once' : n === 2 ? 'twice' : `${numWord(n)} times`);
const plural = (n: number, noun: string): string => `${numWord(n)} ${noun}${n === 1 ? '' : 's'}`;

const ITEM_NOUN: Record<ItemName, string> = {
  MIRROR: 'mirror', PLIERS: 'pliers', WHISKEY: 'whiskey', TOURNIQUET: 'tourniquet',
  PENTAGRAM: 'pentagram', CIGARETTE: 'cigarette', SCALPEL: 'scalpel',
  DEFIBRILLATOR: 'defibrillator', SYRINGE: 'syringe', RAZORBLADE: 'razorblade', MEDKIT: 'medkit',
};

const other = (s: Side): Side => (s === 'player' ? 'dealer' : 'player');
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const inRange = (v: number | undefined, r: Range | undefined): boolean =>
  r === undefined || (v !== undefined && v >= r[0] && v <= r[1]);

// ---------------------------------------------------------------- tuning

/** Base probability that an event produces speech at all (the rest is deliberate silence). */
const EVENT_CHANCE: Record<DialogueEventType, number> = {
  ROUND_LOADED: 0.6, PLAYER_TURN: 0.3, DEALER_TURN: 0.26, DEALER_THINKING: 0.26, AIM: 0.34,
  BLANK_ON_SELF: 0.5, BLANK_ON_OTHER: 0.66, LIVE_HIT_SELF: 0.75, LIVE_HIT_OTHER: 0.72,
  TOURNIQUET_ABSORBED: 0.85, LOW_HP: 0.8, ITEM_USED: 0.28, ITEM_RESULT: 0.4, CONTINUE_TURN: 0.3,
  ITEM_FINISH: 0.16, IDLE: 0.6, CYLINDER_EMPTY: 0.55, DYING: 1, VICTORY: 0.85, SHOP: 0.5,
  EXPLORE_SPAWN: 1, EXPLORE_CORRIDOR: 1, EXPLORE_DOOR: 1, EXPLORE_SEATED: 1, NPC_CHATTER: 1,
};

/** Events where an occasional beat of silence is part of the drama. */
const DRAMATIC_SILENCE: Partial<Record<DialogueEventType, number>> = {
  LIVE_HIT_SELF: 0.1, LIVE_HIT_OTHER: 0.06, LOW_HP: 0.1, TOURNIQUET_ABSORBED: 0.05,
};

const MOOD_TONE: Record<Mood, Partial<Record<Tone, number>>> = {
  confident: { mocking: 1.6, cold: 1, impressed: 0.6, rattled: 0.2, desperate: 0.1 },
  cruel: { mocking: 1.8, cold: 1.4, impressed: 0.3, rattled: 0.1, desperate: 0.05 },
  rattled: { rattled: 2.4, desperate: 1.6, impressed: 1.5, cold: 0.7, mocking: 0.45 },
  cold: { cold: 1.8, mocking: 1, impressed: 1, rattled: 0.5, desperate: 0.3 },
};

const HISTORY_CAP = 80;
const RECENT_WINDOW = 10;

// ---------------------------------------------------------------- engine

export interface DialogueEngineOptions {
  /** Seed for the built-in PRNG (use deriveDialogueSeed(initialSeed)). Ignored if rng is given. */
  seed?: number;
  /** Bring your own [0,1) RNG. */
  rng?: () => number;
  /** Subtitle-speed multiplier read each time a cue is built. Default 1. */
  durationScale?: () => number;
  /** Line database. */
  lines: LineTable;
}

export interface DialogueEngine {
  /** Restart for a new match: new PRNG stream, clears memory, mood and counters. */
  reset(seed?: number): void;
  /** Record what happened without speaking. say() calls this itself. */
  observe(event: DialogueEvent, ctx?: DialogueContext): void;
  /** Observe the event, then maybe produce speech. null = deliberate silence. */
  say(event: DialogueEvent, ctx: DialogueContext, opts?: SayOptions): DialogueResult | null;
  getMood(): Mood;
  getMoodValue(): number;
  /** Serialisable copy of the engine's memory, mood and PRNG position. */
  snapshot(): DialogueSnapshot;
  /** Restores a snapshot made by snapshot(); malformed input is ignored (engine left as is). */
  restore(snapshot: DialogueSnapshot): boolean;
  /** Debug / tests. */
  getState(): {
    mood: Mood; moodValue: number; cylinders: number; shots: ShotRecord[];
    recentItems: ItemRecord[]; history: string[]; seen: Record<string, number>;
  };
}

interface Derived {
  pFrac: number; dFrac: number; odds: number;
  blankStreak: number; hitStreak: number; shotsN: number;
  nth: number | undefined; talks: number | undefined; totalTalks: number;
  knew: 'live' | 'blank' | 'none';
}

export function createDialogueEngine(options: DialogueEngineOptions): DialogueEngine {
  const lineTable = options.lines;
  const scale = options.durationScale ?? (() => 1);
  const externalRng = options.rng;
  let rng: () => number = externalRng ?? createSeededRng(options.seed ?? 1);
  const rngState = () => (typeof (rng as Partial<SeededRng>).getState === 'function' ? (rng as SeededRng).getState() : null);

  let moodValue = 0;
  let cylinders = 0;
  let shots: ShotRecord[] = [];
  let recentItems: ItemRecord[] = [];
  let itemCounts = new Map<string, number>();
  let npcTalks = new Map<string, number>();
  let totalTalks = 0;
  let history: string[] = [];
  let lastText = '';
  let seen = new Map<string, number>();
  let spokeWindow: boolean[] = [];

  const moodLabel = (pFrac: number, dFrac: number): Mood => {
    if (moodValue <= -0.25 || (dFrac <= 0.25 && dFrac < pFrac)) return 'rattled';
    if (moodValue >= 0.3 && pFrac <= 0.55) return 'cruel';
    if (moodValue >= 0.1) return 'confident';
    return 'cold';
  };
  let lastFracs = { p: 1, d: 1 };
  const currentMood = (): Mood => moodLabel(lastFracs.p, lastFracs.d);

  const nudgeMood = (delta: number, c?: DialogueContext) => {
    if (c) {
      lastFracs = {
        p: c.playerMaxHp > 0 ? clamp(c.playerHp / c.playerMaxHp, 0, 1) : 1,
        d: c.dealerMaxHp > 0 ? clamp(c.dealerHp / c.dealerMaxHp, 0, 1) : 1,
      };
      // Drift toward the HP picture: winning -> cruel/confident, losing -> rattled.
      moodValue += (clamp((lastFracs.d - lastFracs.p) * 1.1, -1, 1) - moodValue) * 0.14;
    }
    moodValue = clamp(moodValue * 0.94 + delta, -1, 1);
  };

  const observe = (event: DialogueEvent, ctx?: DialogueContext): void => {
    const dmgFrac = ctx && event.damage
      ? event.damage / Math.max(1, (event.target ?? event.actor) === 'dealer' ? ctx.dealerMaxHp : ctx.playerMaxHp)
      : 0;
    switch (event.type) {
      case 'ROUND_LOADED':
        cylinders += 1;
        shots = [];
        nudgeMood(0, ctx);
        break;
      case 'BLANK_ON_SELF':
      case 'BLANK_ON_OTHER':
      case 'LIVE_HIT_SELF':
      case 'LIVE_HIT_OTHER': {
        const shooter: Side = event.actor ?? 'player';
        const self = event.type.endsWith('ON_SELF') || event.type.endsWith('HIT_SELF');
        const victim: Side = self ? shooter : (event.target ?? other(shooter));
        const live = event.type.startsWith('LIVE');
        shots.push({ shooter, target: victim, live, damage: event.damage ?? 0 });
        if (live) nudgeMood(victim === 'dealer' ? -(0.16 + dmgFrac * 0.5) : 0.1 + dmgFrac * 0.4, ctx);
        else nudgeMood(shooter === 'player' && victim === 'dealer' ? 0.05 : 0.02, ctx);
        break;
      }
      case 'TOURNIQUET_ABSORBED':
        nudgeMood(event.actor === 'dealer' ? -0.04 : 0.06, ctx);
        break;
      case 'ITEM_USED':
        if (event.item && event.actor) {
          const key = `${event.actor}:${event.item}`;
          itemCounts.set(key, (itemCounts.get(key) ?? 0) + 1);
          recentItems.push({ user: event.actor, item: event.item });
          if (recentItems.length > 12) recentItems.shift();
        }
        break;
      case 'NPC_CHATTER':
        totalTalks += 1;
        if (event.npcId !== undefined) {
          const k = String(event.npcId);
          npcTalks.set(k, (npcTalks.get(k) ?? 0) + 1);
        }
        break;
      default:
        break;
    }
  };

  const streak = (list: ShotRecord[], pred: (s: ShotRecord) => boolean): number => {
    let n = 0;
    for (let i = list.length - 1; i >= 0 && pred(list[i]); i--) n++;
    return n;
  };

  const derive = (ev: DialogueEvent, c: DialogueContext, shotList: ShotRecord[]): Derived => {
    const total = c.liveLeft + c.blankLeft;
    const key = ev.item && ev.actor ? `${ev.actor}:${ev.item}` : '';
    return {
      pFrac: c.playerMaxHp > 0 ? clamp(c.playerHp / c.playerMaxHp, 0, 1) : 0,
      dFrac: c.dealerMaxHp > 0 ? clamp(c.dealerHp / c.dealerMaxHp, 0, 1) : 0,
      odds: total > 0 ? c.liveLeft / total : 0,
      blankStreak: streak(shotList, s => !s.live),
      hitStreak: streak(shotList, s => s.live),
      shotsN: shotList.length,
      nth: key ? itemCounts.get(key) : undefined,
      talks: ev.npcId !== undefined ? npcTalks.get(String(ev.npcId)) : undefined,
      totalTalks,
      knew: c.dealerKnewShell === true ? 'live' : c.dealerKnewShell === false ? 'blank' : 'none',
    };
  };

  const matches = (cond: Cond | undefined, ev: DialogueEvent, c: DialogueContext, d: Derived, mood: Mood, round: number): boolean => {
    if (!cond) return true;
    if (cond.actor !== undefined) {
      const allowed = Array.isArray(cond.actor) ? cond.actor : [cond.actor];
      if (!ev.actor || !allowed.includes(ev.actor)) return false;
    }
    if (cond.target !== undefined && ev.target !== cond.target) return false;
    if (cond.moods && !cond.moods.includes(mood)) return false;
    if (cond.branch && c.branch !== cond.branch) return false;
    if (cond.difficulty && (!c.difficulty || !cond.difficulty.includes(c.difficulty))) return false;
    if (cond.items && (!ev.item || !cond.items.includes(ev.item))) return false;
    if (cond.variant && (!ev.variant || !cond.variant.includes(ev.variant))) return false;
    if (cond.role && (!ev.role || !cond.role.includes(ev.role.toUpperCase()))) return false;
    if (!inRange(d.pFrac, cond.pHp) || !inRange(d.dFrac, cond.dHp)) return false;
    if (!inRange(c.liveLeft, cond.live) || !inRange(c.blankLeft, cond.blank)) return false;
    if (!inRange(d.odds, cond.odds)) return false;
    if (!inRange(d.blankStreak, cond.blankStreak) || !inRange(d.hitStreak, cond.hitStreak)) return false;
    if (!inRange(d.shotsN, cond.shots)) return false;
    if (cond.nth && !inRange(d.nth, cond.nth)) return false;
    if (!inRange(round, cond.round)) return false;
    if (cond.hesitation && !inRange(c.hesitationMs, cond.hesitation)) return false;
    if (cond.talks && !inRange(d.talks, cond.talks)) return false;
    if (cond.totalTalks && !inRange(d.totalTalks, cond.totalTalks)) return false;
    if (cond.damage && !inRange(ev.damage, cond.damage)) return false;
    if (cond.knew && cond.knew !== 'any' && cond.knew !== d.knew) return false;
    if (cond.knew === 'any' && d.knew === 'none') return false;
    return true;
  };

  const buildSlots = (ev: DialogueEvent, c: DialogueContext, d: Derived, round: number): Record<string, string> => {
    const slots: Record<string, string> = {
      liveLeft: numWord(c.liveLeft),
      blankLeft: numWord(c.blankLeft),
      liveRounds: c.liveLeft === 0 ? 'no live rounds' : plural(c.liveLeft, 'live round'),
      blankRounds: c.blankLeft === 0 ? 'no blanks' : plural(c.blankLeft, 'blank'),
      chambersLeft: plural(c.liveLeft + c.blankLeft, 'chamber'),
      playerHp: String(Math.max(0, Math.round(c.playerHp))),
      dealerHp: String(Math.max(0, Math.round(c.dealerHp))),
      round: ordinal(round),
    };
    if (d.blankStreak > 0) slots.streak = numWord(d.blankStreak);
    if (d.hitStreak > 0) slots.hits = numWord(d.hitStreak);
    if (ev.damage !== undefined) slots.damage = String(Math.round(ev.damage));
    if (ev.item) slots.item = ITEM_NOUN[ev.item];
    if (d.nth !== undefined) {
      slots.nth = ordinal(d.nth);
      slots.times = timesWord(d.nth);
    }
    if (ev.cost !== undefined) slots.cost = String(ev.cost);
    if (c.hesitationMs !== undefined) slots.secs = numWord(Math.max(1, Math.round(c.hesitationMs / 1000)));
    return slots;
  };

  const playerToneWeight = (tone: Tone, d: Derived): number => {
    const low = d.pFrac < 0.35;
    const high = d.pFrac > 0.7;
    switch (tone) {
      case 'fear': return (low ? 2.2 : high ? 0.6 : 1) * (d.hitStreak >= 1 || d.odds > 0.5 ? 1.3 : 1);
      case 'bravado': return (low ? 0.45 : high ? 1.7 : 1) * (d.blankStreak >= 2 ? 1.4 : 1);
      case 'relief': return (d.blankStreak >= 1 ? 1.5 : 1) * (low ? 1.3 : 1);
      default: return 1;
    }
  };

  const render = (text: string, slots: Record<string, string>): string =>
    text.replace(/\{(\w+)\}/g, (_m, k: string) => slots[k] ?? '');

  const speakerLabel = (speaker: string, ev: DialogueEvent): string => {
    if (speaker === 'dealer') return 'THE DEALER';
    if (speaker === 'player') return 'YOU';
    if (speaker === 'npc') return (ev.role ?? 'PATRON').toUpperCase();
    return speaker;
  };

  const makeCue = (speaker: string, text: string, ev: DialogueEvent): SubtitleCue => ({
    speaker: speakerLabel(speaker, ev),
    text,
    durationMs: Math.max(600, Math.round(estimateDurationMs(text) * scale())),
  });

  const pick = (ev: DialogueEvent, c: DialogueContext, d: Derived, mood: Mood, round: number): DialogueResult | null => {
    const pool = lineTable[ev.type];
    if (!pool || pool.length === 0) return null;
    const slots = buildSlots(ev, c, d, round);
    const recent = history.slice(-RECENT_WINDOW);
    const lastId = history[history.length - 1];

    interface Cand { line: LineDef; text: string; w: number }
    const build = (avoidImmediate: boolean): Cand[] => {
      const out: Cand[] = [];
      for (const line of pool) {
        if (!line.slots.every(s => slots[s] !== undefined)) continue;
        if (!matches(line.cond, ev, c, d, mood, round)) continue;
        const text = render(line.text, slots);
        if (avoidImmediate && (line.id === lastId || text === lastText)) continue;
        let w = line.weight;
        const specificity = line.cond ? Object.keys(line.cond).length : 0;
        w *= 1 + 0.35 * specificity;
        w *= line.speaker === 'dealer' ? (MOOD_TONE[mood][line.tone] ?? 1) : line.speaker === 'player' ? playerToneWeight(line.tone, d) : 1;
        const times = seen.get(line.id) ?? 0;
        w *= times === 0 ? 2.5 : 1 / (1 + 0.6 * times);
        if (recent.includes(line.id)) w *= 0.08;
        else if (times > 0) w *= 0.4;
        if (w > 0) out.push({ line, text, w });
      }
      return out;
    };
    let cands = build(true);
    if (cands.length === 0) cands = build(false);
    if (cands.length === 0) return null;

    const totalW = cands.reduce((s, x) => s + x.w, 0);
    let r = rng() * totalW;
    let chosen = cands[cands.length - 1];
    for (const cand of cands) {
      r -= cand.w;
      if (r <= 0) { chosen = cand; break; }
    }

    const cues: SubtitleCue[] = [makeCue(chosen.line.speaker, chosen.text, ev)];
    for (const f of chosen.line.then ?? []) {
      cues.push(makeCue(f.speaker, render(f.text, slots), ev));
    }
    history.push(chosen.line.id);
    if (history.length > HISTORY_CAP) history.shift();
    seen.set(chosen.line.id, (seen.get(chosen.line.id) ?? 0) + 1);
    lastText = cues[cues.length - 1].text;
    return { cues, tone: chosen.line.tone, mood, lineIds: [chosen.line.id], eventType: ev.type };
  };

  const say = (ev: DialogueEvent, ctx: DialogueContext, opts: SayOptions = {}): DialogueResult | null => {
    if (!opts.skipObserve) observe(ev, ctx);
    if (opts.blocked && !opts.force) return null;

    lastFracs = {
      p: ctx.playerMaxHp > 0 ? clamp(ctx.playerHp / ctx.playerMaxHp, 0, 1) : 1,
      d: ctx.dealerMaxHp > 0 ? clamp(ctx.dealerHp / ctx.dealerMaxHp, 0, 1) : 1,
    };
    const shotList = ctx.shots ?? shots;
    const round = ctx.round ?? Math.max(1, cylinders);
    const c: DialogueContext = { ...ctx, recentItems: ctx.recentItems ?? recentItems };
    const d = derive(ev, c, shotList);
    const mood = currentMood();

    if (!opts.force) {
      let chance = opts.chance ?? EVENT_CHANCE[ev.type];
      let tension = 1;
      if (d.pFrac <= 0.4) tension += 0.3;
      if (d.dFrac <= 0.4) tension += 0.2;
      if (d.blankStreak >= 3 || d.hitStreak >= 2) tension += 0.25;
      if (c.liveLeft > 0 && c.blankLeft === 0) tension += 0.2;
      const recentSpeech = spokeWindow.slice(-5).filter(Boolean).length;
      const silentRun = (() => { let n = 0; for (let i = spokeWindow.length - 1; i >= 0 && !spokeWindow[i]; i--) n++; return n; })();
      const budget = recentSpeech >= 3 ? 0.4 : silentRun >= 4 ? 1.7 : 1;
      chance = clamp(chance * tension * budget, 0, 0.97);
      const roll = rng();
      const silentBeat = DRAMATIC_SILENCE[ev.type];
      const dramaticRoll = silentBeat !== undefined ? rng() : 1;
      const speaks = roll < chance && !(silentBeat !== undefined && dramaticRoll < silentBeat);
      if (!speaks) {
        spokeWindow.push(false);
        if (spokeWindow.length > 12) spokeWindow.shift();
        return null;
      }
    }
    const result = pick(ev, c, d, mood, round);
    spokeWindow.push(result !== null);
    if (spokeWindow.length > 12) spokeWindow.shift();
    return result;
  };

  const reset = (seed?: number): void => {
    if (!externalRng) rng = createSeededRng(seed ?? options.seed ?? 1);
    moodValue = 0;
    cylinders = 0;
    shots = [];
    recentItems = [];
    itemCounts = new Map();
    npcTalks = new Map();
    totalTalks = 0;
    history = [];
    lastText = '';
    seen = new Map();
    spokeWindow = [];
    lastFracs = { p: 1, d: 1 };
  };

  const snapshot = (): DialogueSnapshot => ({
    rngState: rngState(), moodValue, cylinders, shots: shots.map((x) => ({ ...x })), recentItems: recentItems.map((x) => ({ ...x })),
    itemCounts: [...itemCounts], npcTalks: [...npcTalks], totalTalks, history: [...history], lastText,
    seen: [...seen], spokeWindow: [...spokeWindow], lastFracs: { ...lastFracs },
  });

  const restore = (snap: DialogueSnapshot): boolean => {
    const pairs = (v: unknown): v is [string, number][] =>
      Array.isArray(v) && v.every((e) => Array.isArray(e) && e.length === 2 && typeof e[0] === 'string' && Number.isFinite(e[1]));
    if (
      !snap || typeof snap !== 'object' || !Number.isFinite(snap.moodValue) || !Number.isFinite(snap.cylinders) ||
      !Array.isArray(snap.shots) || !Array.isArray(snap.recentItems) || !Array.isArray(snap.history) ||
      !pairs(snap.itemCounts) || !pairs(snap.npcTalks) || !pairs(snap.seen) || !Array.isArray(snap.spokeWindow) ||
      !snap.lastFracs || !Number.isFinite(snap.lastFracs.p) || !Number.isFinite(snap.lastFracs.d)
    ) return false;
    if (snap.rngState !== null && snap.rngState !== undefined && typeof (rng as Partial<SeededRng>).setState === 'function') {
      (rng as SeededRng).setState(snap.rngState);
    }
    moodValue = snap.moodValue;
    cylinders = snap.cylinders;
    shots = snap.shots.map((x) => ({ ...x }));
    recentItems = snap.recentItems.map((x) => ({ ...x }));
    itemCounts = new Map(snap.itemCounts);
    npcTalks = new Map(snap.npcTalks);
    totalTalks = Number.isFinite(snap.totalTalks) ? snap.totalTalks : 0;
    history = snap.history.filter((x) => typeof x === 'string');
    lastText = typeof snap.lastText === 'string' ? snap.lastText : '';
    seen = new Map(snap.seen);
    spokeWindow = snap.spokeWindow.map(Boolean);
    lastFracs = { p: snap.lastFracs.p, d: snap.lastFracs.d };
    return true;
  };

  return {
    reset,
    snapshot,
    restore,
    observe,
    say,
    getMood: currentMood,
    getMoodValue: () => moodValue,
    getState: () => ({
      mood: currentMood(), moodValue, cylinders, shots: [...shots], recentItems: [...recentItems],
      history: [...history], seen: Object.fromEntries(seen),
    }),
  };
}
