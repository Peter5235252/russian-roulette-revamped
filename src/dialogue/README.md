# Dialogue system

Context-aware, seeded, anti-repetitive speech for the Dealer, the Player's inner voice and the club NPCs.

```
src/dialogue/
  types.ts    event / context / line types (no runtime code)
  engine.ts   selector: conditions, weights, tone, mood, templating, memory, PRNG (pure TS, runs under node)
  lines.ts    the line database (~560 lines) in a small DSL
  index.ts    game wiring: createGameDialogue(seed) = engine + LINES + getSubtitleDurationScale()
```

Tests: `npm run test:dialogue` (`scripts/test-dialogue.mjs`, plain `node --test`, no browser).

## API

```ts
const dlg = createGameDialogue(initialSeed);          // index.ts
reseedGameDialogue(dlg, initialSeed);                  // new match: new PRNG stream, clears memory + mood

const result = dlg.say(event, ctx, { force?, chance?, blocked?, skipObserve? });
// -> { cues: SubtitleCue[], tone, mood, lineIds, eventType } | null   (null = deliberate silence)

dlg.observe(event, ctx?)   // record what happened (streaks, item counts, mood) without speaking
dlg.getMood()              // 'confident' | 'rattled' | 'cruel' | 'cold'
```

`SubtitleCue = { speaker, text, durationMs }`. `durationMs = (900 + 42 * chars, clamped 1.9 s..8 s) * getSubtitleDurationScale()`,
so callers must NOT scale it again. A result has one cue, or several for a two-line exchange / multi-cue sequence;
play them in order with a short gap (`useGameState.speakCues`, `Arena3D.queueSubtitleSequence`).

`say()` always observes the event first, then decides whether to speak:

* `blocked: true`: caller-side cooldown. Observe only, stay silent.
* `force: true`: always speak (informational lines such as the player's mirror result, death lines, exploration cues).
* `chance`: override the event's base chance.
* Otherwise the base chance is scaled by tension (low HP, streaks, last live round) and a speech budget
  (talked a lot recently = quieter, silent a long time = chattier). Dramatic events (`LIVE_HIT_*`, `LOW_HP`,
  `TOURNIQUET_ABSORBED`) sometimes stay silent on purpose.
* `skipObserve: true`: the caller already called `observe()` (used when a shot is reported as `LOW_HP` or
  `TOURNIQUET_ABSORBED` instead of `LIVE_HIT_*`).

### Context (`DialogueContext`)

`playerHp, playerMaxHp, dealerHp, dealerMaxHp, liveLeft, blankLeft`, optional `difficulty, branch, round, hesitationMs,
dealerKnewShell (true live / false blank / null unknown), shots, recentItems`. `shots`, `recentItems` and `round` default to what
the engine itself observed this match (blank streaks, hit streaks, item use counts, cylinders loaded).

### Events (`DialogueEvent { type, actor?, target?, item?, damage?, variant?, role?, npcId?, cost? }`)

| Event | actor / fields | Emitted from |
| --- | --- | --- |
| `ROUND_LOADED` | | `startRound` |
| `PLAYER_TURN`, `DEALER_TURN` | | `startRound`, `passTurn` |
| `DEALER_THINKING` | | dealer AI effect |
| `AIM` | shooter, target | `fireGun`, before the shot (both sides) |
| `BLANK_ON_SELF`, `BLANK_ON_OTHER` | shooter, target | `fireGun` |
| `LIVE_HIT_SELF`, `LIVE_HIT_OTHER` | shooter, target, damage | `fireGun` (non-lethal) |
| `TOURNIQUET_ABSORBED` | victim, damage | `fireGun` (halve-next-hit consumed) |
| `LOW_HP` | victim, damage | `fireGun` (survivor at or below 35% HP) |
| `ITEM_USED` | user, item | `useItem`, as the item is used |
| `ITEM_RESULT` | user, item, variant | `useItem`, after the effect (`variant`: mirror `live/blank/flipOtherLive/flipOtherBlank/flipCurrent/allLive`; pliers `live/blank`; razorblade `cut/live/blank`) |
| `CONTINUE_TURN` | who keeps the turn | `fireGun` (blank on self) |
| `ITEM_FINISH` | user | end of `useItem` |
| `IDLE` | player, ctx.hesitationMs | idle timer on the player's turn |
| `CYLINDER_EMPTY` | | `checkRoundOver` |
| `DYING` | who died | `checkRoundOver` |
| `VICTORY` | player | escape start |
| `SHOP` | player, item, cost | `buyItem` |
| `EXPLORE_SPAWN / CORRIDOR / DOOR / SEATED` | | `Arena3D` exploration triggers |
| `NPC_CHATTER` | role, npcId | `Arena3D` NPC interaction |

The Dealer's mirror result is deliberately vague (it never reveals the shell); only the player's results carry information.

## Lines

`lines.ts` uses small builders: `d()` Dealer, `p()` Player (speaker `YOU`), `n()` NPC (label from `event.role`),
`dp()` / `pd()` two-line exchanges (speaker, then reply), `q()` multi-cue sequences. Each line has a `tone`
(mocking, rattled, cold, desperate, impressed for the Dealer; fear, relief, bravado for the Player; neutral), a weight
and an optional `Cond`:

`actor, target, moods, branch, difficulty, items, variant, role, pHp, dHp (fractions), live, blank, odds, blankStreak,
hitStreak, shots, nth (nth use of this item by the actor), round, hesitation, knew, talks, totalTalks, damage`.

Templates: `{liveRounds} {blankRounds} {liveLeft} {blankLeft} {chambersLeft} {playerHp} {dealerHp} {round} {streak} {hits}
{damage} {item} {nth} {times} {cost} {secs}`. A line is skipped when a slot it uses has no value for the event
(e.g. `{streak}` with no blanks yet, `{nth}` outside item events).

## Selection

weight = line weight x (1 + 0.35 per condition, so situational lines win) x tone affinity x freshness.
Tone affinity: the Dealer's mood biases tones (rattled mood favours rattled/desperate/impressed, cruel favours
mocking/cold); the Player's HP and streaks bias fear / bravado / relief. Mood is a value that decays and drifts toward
the HP picture and reacts to hits (Dealer hit: toward rattled; Player hit: toward cruel/confident).
Freshness: never the same line id or rendered text twice in a row, last 10 lines x0.08, seen lines are discounted and
unseen lines get x2.5; memory is 80 lines deep and lasts the match.

## Determinism

The engine owns a mulberry32 PRNG seeded from `deriveDialogueSeed(initialSeed)`: a separate stream from the Rust
rules seed chain (cylinders, drops, dealer AI), so dialogue cannot change rule outcomes. Given the same seed and the
same sequence of `say()` calls, output is identical; it never touches `Math.random`. (Which calls happen can still depend on
wall-clock cooldowns passed as `blocked`, and idle timers.) `createDialogueEngine({ rng })` accepts your own RNG function.
