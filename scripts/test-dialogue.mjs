// Run with: npm run test:dialogue   (node --test, uses Node's built-in TypeScript stripping)
import assert from 'node:assert/strict';
import test from 'node:test';
import { createDialogueEngine, deriveDialogueSeed, estimateDurationMs } from '../src/dialogue/engine.ts';
import { LINES, countLines } from '../src/dialogue/lines.ts';
import { ALL_EVENT_TYPES } from '../src/dialogue/types.ts';

const ctx = (over = {}) => ({
  playerHp: 100, playerMaxHp: 100, dealerHp: 100, dealerMaxHp: 100,
  liveLeft: 2, blankLeft: 3, difficulty: 'NORMAL', branch: 'REVAMPED', ...over,
});
const engine = (seed = 1, extra = {}) => createDialogueEngine({ seed: deriveDialogueSeed(seed), lines: LINES, ...extra });
const byId = new Map(Object.values(LINES).flat().map(l => [l.id, l]));
const inR = (v, r) => r === undefined || (v >= r[0] && v <= r[1]);

test('line inventory is large, unique and complete', () => {
  const stats = countLines();
  assert.ok(stats.total >= 250, `only ${stats.total} lines`);
  assert.equal(byId.size, stats.total, 'ids are unique');
  for (const type of ALL_EVENT_TYPES) assert.ok((LINES[type] ?? []).length > 0, `no lines for ${type}`);
  assert.ok(stats.replies > 0, 'has two-line exchanges');
  assert.ok(stats.bySpeaker.dealer >= 100 && stats.bySpeaker.player >= 60 && stats.bySpeaker.npc >= 30);
  for (const l of byId.values()) assert.ok(l.text.length > 3);
});

test('selection respects actor, item, variant and HP conditions', () => {
  const seen = new Set();
  for (let seed = 1; seed <= 150; seed++) {
    const e = engine(seed);
    const r = e.say({ type: 'ITEM_RESULT', actor: 'player', item: 'MIRROR', variant: 'live' }, ctx(), { force: true });
    assert.ok(r);
    const line = byId.get(r.lineIds[0]);
    assert.deepEqual(line.cond.items, ['MIRROR']);
    assert.ok(line.cond.variant.includes('live'));
    assert.equal(r.cues[0].speaker, 'YOU');
    seen.add(line.id);
  }
  assert.ok(seen.size >= 3, 'multiple valid mirror lines get used');

  // Context conditions (HP fractions, odds, streaks, branch) always hold for the chosen line.
  const events = [
    { type: 'LOW_HP', actor: 'player', damage: 30 }, { type: 'BLANK_ON_SELF', actor: 'player', target: 'player' },
    { type: 'LIVE_HIT_OTHER', actor: 'dealer', target: 'player', damage: 20 }, { type: 'IDLE', actor: 'player' },
    { type: 'PLAYER_TURN', actor: 'player' }, { type: 'DEALER_TURN', actor: 'dealer' },
  ];
  for (let seed = 1; seed <= 200; seed++) {
    const e = engine(seed);
    const c = ctx({ playerHp: 20 + (seed % 5) * 20, dealerHp: 100 - (seed % 4) * 25, hesitationMs: 8000, branch: seed % 2 ? 'CLASSIC' : 'REVAMPED' });
    for (const ev of events) {
      const r = e.say(ev, c, { force: true });
      if (!r) continue;
      const cond = byId.get(r.lineIds[0]).cond ?? {};
      assert.ok(inR(c.playerHp / c.playerMaxHp, cond.pHp), `${r.lineIds[0]} pHp`);
      assert.ok(inR(c.dealerHp / c.dealerMaxHp, cond.dHp), `${r.lineIds[0]} dHp`);
      assert.ok(!cond.branch || cond.branch === c.branch, `${r.lineIds[0]} branch`);
      assert.ok(!cond.actor || [].concat(cond.actor).includes(ev.actor), `${r.lineIds[0]} actor`);
    }
  }
});

test('streak and mood context change what is said', () => {
  const streakShots = Array.from({ length: 4 }, () => ({ shooter: 'player', target: 'player', live: false, damage: 0 }));
  let streakLines = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const r = engine(seed).say({ type: 'BLANK_ON_SELF', actor: 'player', target: 'player' }, ctx({ shots: streakShots }), { force: true });
    const cond = byId.get(r.lineIds[0]).cond ?? {};
    assert.ok(inR(4, cond.blankStreak));
    if (cond.blankStreak) streakLines++;
  }
  assert.ok(streakLines > 20, 'streak lines are favoured when a streak exists');

  // Mood drifts: the Dealer getting shot repeatedly turns rattled; hurting the player makes him cruel/confident.
  const losing = engine(5);
  for (let i = 0; i < 4; i++) {
    losing.observe({ type: 'LIVE_HIT_OTHER', actor: 'player', target: 'dealer', damage: 25 }, ctx({ dealerHp: 100 - 25 * (i + 1), playerHp: 90 }));
  }
  assert.equal(losing.getMood(), 'rattled');
  const winning = engine(5);
  for (let i = 0; i < 3; i++) {
    winning.observe({ type: 'LIVE_HIT_OTHER', actor: 'dealer', target: 'player', damage: 25 }, ctx({ playerHp: 100 - 25 * (i + 1), dealerHp: 100 }));
  }
  assert.ok(['cruel', 'confident'].includes(winning.getMood()), winning.getMood());
  assert.ok(winning.getMoodValue() > 0 && losing.getMoodValue() < 0);

  // Rattled Dealer lines lean on the rattled / desperate / impressed tones.
  const tones = { rattled: 0, mocking: 0 };
  for (let seed = 1; seed <= 300; seed++) {
    const e = engine(seed);
    for (let i = 0; i < 4; i++) e.observe({ type: 'LIVE_HIT_OTHER', actor: 'player', target: 'dealer', damage: 25 }, ctx({ dealerHp: 100 - 25 * (i + 1) }));
    const r = e.say({ type: 'DEALER_THINKING', actor: 'dealer' }, ctx({ dealerHp: 20 }), { force: true });
    if (r.tone === 'rattled' || r.tone === 'desperate') tones.rattled++;
    if (r.tone === 'mocking') tones.mocking++;
  }
  assert.ok(tones.rattled > tones.mocking, JSON.stringify(tones));
});

test('templating fills slots, counts ordinals and never leaks braces', () => {
  const e = engine(9);
  const c = ctx({ liveLeft: 1, blankLeft: 4 });
  const texts = [];
  for (let n = 1; n <= 3; n++) {
    const r = e.say({ type: 'ITEM_USED', actor: 'player', item: 'WHISKEY' }, c, { force: true });
    texts.push(r.cues.map(x => x.text).join(' '));
  }
  assert.ok(texts.slice(1).some(t => /second|third|twice|three times/i.test(t) || /whiskey/i.test(t)));

  // ordinal slot: force an ITEM_USED that needs {nth}
  let found = null;
  for (let seed = 1; seed <= 300 && !found; seed++) {
    const eng = engine(seed);
    eng.say({ type: 'ITEM_USED', actor: 'player', item: 'SYRINGE' }, c, { force: true });
    const r = eng.say({ type: 'ITEM_USED', actor: 'player', item: 'SYRINGE' }, c, { force: true });
    if (/second syringe/i.test(r.cues[0].text)) found = r.cues[0].text;
  }
  assert.ok(found, 'a line mentions "second syringe"');

  // Singular/plural + zero handling
  for (let seed = 1; seed <= 400; seed++) {
    const eng = engine(seed);
    const lc = ctx({ liveLeft: seed % 4, blankLeft: seed % 3 });
    const r = eng.say({ type: 'ROUND_LOADED' }, lc, { force: true });
    const t = r.cues.map(x => x.text).join(' ');
    assert.ok(!/[{}]/.test(t), t);
    assert.ok(!/one live rounds|no live round\b/.test(t), t);
  }

  // Fuzz every event: no unresolved braces, no empty cues.
  for (let seed = 1; seed <= 60; seed++) {
    const eng = engine(seed);
    for (const type of ALL_EVENT_TYPES) {
      for (const actor of ['player', 'dealer']) {
        const r = eng.say({ type, actor, target: actor === 'player' ? 'dealer' : 'player', item: 'RAZORBLADE', damage: 20, role: 'PATRON', npcId: seed, cost: 30, variant: 'live' },
          ctx({ hesitationMs: 9000 }), { force: true });
        if (!r) continue;
        for (const cue of r.cues) {
          assert.ok(cue.text.trim().length > 0 && !/[{}]/.test(cue.text), `${type}: ${cue.text}`);
          assert.ok(cue.speaker.length > 0);
        }
      }
    }
  }
});

test('missing slots disqualify a line', () => {
  // {streak} needs a blank streak; with no shots, no chosen line may require it.
  for (let seed = 1; seed <= 100; seed++) {
    const r = engine(seed).say({ type: 'DEALER_TURN', actor: 'dealer' }, ctx({ shots: [] }), { force: true });
    assert.ok(!byId.get(r.lineIds[0]).slots.includes('streak'));
  }
});

test('anti-repetition: never the same line twice in a row, unseen lines preferred', () => {
  let dupes = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const e = engine(seed);
    const ids = [];
    for (let i = 0; i < 60; i++) {
      const r = e.say({ type: 'IDLE', actor: 'player' }, ctx({ hesitationMs: 8000 }), { force: true });
      ids.push(r.lineIds[0]);
      if (i > 0) assert.notEqual(ids[i], ids[i - 1], 'immediate repeat');
    }
    // the first 6 picks should be distinct (unseen lines are preferred)
    dupes += 6 - new Set(ids.slice(0, 6)).size;
    assert.ok(new Set(ids).size >= 14, 'variety over a match');
  }
  assert.ok(dupes <= 6, `too many early repeats: ${dupes}`);

  // rendered text is never repeated back-to-back even across different ids
  const e = engine(77);
  let prev = '';
  for (let i = 0; i < 100; i++) {
    const r = e.say({ type: 'PLAYER_TURN', actor: 'player' }, ctx(), { force: true });
    const t = r.cues[r.cues.length - 1].text;
    assert.notEqual(t, prev);
    prev = t;
  }
});

test('seeded determinism, independent of Math.random', () => {
  const script = () => {
    const e = engine(1234);
    const out = [];
    const c = ctx();
    out.push(e.say({ type: 'ROUND_LOADED' }, c));
    for (let i = 0; i < 40; i++) {
      out.push(e.say({ type: 'BLANK_ON_SELF', actor: i % 2 ? 'player' : 'dealer', target: i % 2 ? 'player' : 'dealer' }, c));
      out.push(e.say({ type: 'ITEM_USED', actor: 'player', item: 'MEDKIT' }, c));
      out.push(e.say({ type: 'IDLE', actor: 'player' }, ctx({ hesitationMs: 7000 })));
    }
    return JSON.stringify(out);
  };
  const realRandom = Math.random;
  Math.random = () => { throw new Error('dialogue must not use Math.random'); };
  try {
    const a = script();
    const b = script();
    assert.equal(a, b);
  } finally {
    Math.random = realRandom;
  }
  const other = (() => { const e = engine(4321); return JSON.stringify(Array.from({ length: 40 }, () => e.say({ type: 'IDLE', actor: 'player' }, ctx(), { force: true }))); })();
  const same = (() => { const e = engine(1234); return JSON.stringify(Array.from({ length: 40 }, () => e.say({ type: 'IDLE', actor: 'player' }, ctx(), { force: true }))); })();
  assert.notEqual(other, same);
  assert.notEqual(deriveDialogueSeed(1), deriveDialogueSeed(2));

  // reset() restarts the stream and memory
  const e = engine(55);
  const first = JSON.stringify(Array.from({ length: 10 }, () => e.say({ type: 'IDLE', actor: 'player' }, ctx(), { force: true })));
  e.reset(deriveDialogueSeed(55));
  const again = JSON.stringify(Array.from({ length: 10 }, () => e.say({ type: 'IDLE', actor: 'player' }, ctx(), { force: true })));
  assert.equal(first, again);
});

test('spontaneity: silence, cooldown blocking, exchanges and budget', () => {
  const e = engine(3);
  assert.equal(e.say({ type: 'IDLE', actor: 'player' }, ctx(), { chance: 0 }), null);
  assert.ok(e.say({ type: 'IDLE', actor: 'player' }, ctx(), { force: true }));

  // blocked = silent, but the shot is still observed (streaks / mood stay accurate)
  const b = engine(3);
  assert.equal(b.say({ type: 'LIVE_HIT_OTHER', actor: 'dealer', target: 'player', damage: 10 }, ctx(), { blocked: true }), null);
  assert.equal(b.getState().shots.length, 1);

  // natural speech rate is neither always nor never
  let spoke = 0, total = 0, twoLine = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const eng = engine(seed);
    for (let i = 0; i < 6; i++) {
      const r = eng.say({ type: 'BLANK_ON_SELF', actor: 'player', target: 'player' }, ctx({ pHp: 50 }));
      total++;
      if (r) { spoke++; if (r.cues.length > 1) twoLine++; }
    }
  }
  const rate = spoke / total;
  assert.ok(rate > 0.2 && rate < 0.8, `speech rate ${rate}`);
  assert.ok(twoLine > 0, 'two-line exchanges occur');
  assert.ok(twoLine / spoke < 0.35, 'exchanges stay occasional');
  // Dramatic beats can stay silent even when the roll would speak
  let silentLowHp = 0;
  for (let seed = 1; seed <= 400; seed++) {
    if (!engine(seed).say({ type: 'LOW_HP', actor: 'player' }, ctx({ playerHp: 10 }), { chance: 1 })) silentLowHp++;
  }
  assert.ok(silentLowHp > 0 && silentLowHp < 120, `deliberate silence ${silentLowHp}`);
});

test('cue durations follow text length times the subtitle scale', () => {
  const scaled = engine(1, { durationScale: () => 1.5 });
  const plain = engine(1);
  const a = scaled.say({ type: 'EXPLORE_SEATED' }, ctx(), { force: true });
  const b = plain.say({ type: 'EXPLORE_SEATED' }, ctx(), { force: true });
  assert.deepEqual(a.cues.map(c => c.text), b.cues.map(c => c.text));
  a.cues.forEach((cue, i) => {
    assert.equal(cue.durationMs, Math.round(estimateDurationMs(cue.text) * 1.5));
    assert.equal(b.cues[i].durationMs, estimateDurationMs(cue.text));
  });
  assert.ok(estimateDurationMs('a'.repeat(120)) > estimateDurationMs('short line'));
  const fast = engine(1, { durationScale: () => 0.65 }).say({ type: 'EXPLORE_SEATED' }, ctx(), { force: true });
  assert.ok(fast.cues[0].durationMs < b.cues[0].durationMs);
});

test('exploration: NPC chatter is role-specific and notices repeat visits', () => {
  for (const role of ['LOOKOUT', 'BARTENDER', 'HUSTLER', 'ENFORCER', 'PATRON']) {
    const e = engine(8);
    const seen = new Set();
    for (let i = 0; i < 12; i++) {
      const r = e.say({ type: 'NPC_CHATTER', role, npcId: role }, ctx(), { force: true });
      assert.equal(r.cues[0].speaker, role);
      assert.ok(byId.get(r.lineIds[0]).cond.role.includes(role));
      seen.add(r.lineIds[0]);
    }
    assert.ok(seen.size >= 5, `${role} variety`);
  }
  let repeatLine = 0;
  for (let seed = 1; seed <= 100; seed++) {
    const e = engine(seed);
    e.say({ type: 'NPC_CHATTER', role: 'PATRON', npcId: 'p1' }, ctx(), { force: true });
    const r = e.say({ type: 'NPC_CHATTER', role: 'PATRON', npcId: 'p1' }, ctx(), { force: true });
    const c = byId.get(r.lineIds[0]).cond;
    assert.ok(!c.talks || c.talks[0] <= 2);
    if (c.talks) repeatLine++;
  }
  assert.ok(repeatLine > 0, 'repeat-conversation lines appear');
});
