# Claude Code handoff — finish the revamp balance pass

Date: 2026-12-05
Repository: `/home/csemanpeter/Asztal/russian-roulette-revamped`
Branch: `feat/revamp-improvements` (base `efcde1c`, **everything is uncommitted**)
Source of truth for the overall project: `docs/handoff/REVAMP_SUMMARY.md`

This document covers only what is left: finish the balance re-tune, fix the one failing browser check, run the full local verification, and then ask the owner before committing/pushing/opening a PR.

---

## 0. TL;DR

The balance re-tune is **done and hits every target** with the new `average` human-like bot (see §3). The Rust/WASM rules, setup table, README and difficulty cards are already updated. All automated checks pass **except** `npm run test:browser`, which fails because its `?e2e` helper never actually sits down at the table (root cause and fix in §4).

Remaining work: fix `scripts/test-browser.mjs`, re-run the full verification matrix, do the manual browser/launcher play-test, decide what to do with the leftover `vite.analyze.config.ts`, then **stop and ask the owner** before any commit/push/PR to `main`.

---

## 1. Hard rules

- **Do not commit, push, open a PR, or merge to `main` without the owner's explicit go-ahead.** Merging to `main` deploys GitHub Pages.
- Keep the Pentagram percentage-swap fix. It is a real bug fix, not a balance knob.
- Start from the ORIGINAL starting health and item counts when re-tuning (already reflected in the current table).
- Use `pkexec`, not `sudo`, if elevation is ever needed.
- Prefer `npm run ...` scripts over ad-hoc commands.

---

## 2. Repository state

- Branch `feat/revamp-improvements`, base `efcde1c`, **no commits yet** on top of it.
- `git status` is large and expected (the whole revamp is uncommitted). Do not "clean up" unrelated files.
- `src/startingSetup.ts` is **new** (did not exist at `HEAD`); it is the single shared setup table used by both the game hook and the simulator.
- `src/wasm/pkg/` is generated and gitignored. Rebuild it after any Rust edit.
- `vite.analyze.config.ts` is an untracked leftover from the aborted perf/split work. It is not referenced by any script. **Recommend deleting it** unless the owner asks to keep the bundle-size analysis helper.

---

## 3. What is already done

### 3.1 Human-like player policies in `scripts/balance-sim.mjs`

`PROFILES` now defines `novice`, `average`, `skilled` (aliases: `reasonable -> average`, `scripted -> skilled`). They model fuzzy knowledge, gut-feel item use, held items, occasional wrong-target shots, shop chance, and per-turn item caps. CLI: `--player novice|average|skilled`.

The simulator plays the real WASM rules and the real dealer AIs. Final run flags used: `--matches 2000 --no-ablation --player <profile> --setup '<json>'`. The shipped table is read through `getStartingSetup`, so no `--setup` override is needed once the table matches.

### 3.2 Final shipped setup (`src/startingSetup.ts`)

| Branch | Difficulty | Player HP | Player items | Dealer HP | Dealer items | Player refill | Dealer refill |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Revamped | Normal | 85 | 3 | 120 | 3 | 2 | 1 |
| Revamped | Hard | 85 | 2 | 100 | 4 | 2 | 2 |
| Revamped | Very Hard | 75 | 1 | 90 | 3 | 2 | 1 |
| Revamped | Nightmare | 70 | 1 | 90 | 3 | 2 | 1 |
| Classic | Normal | 100 | 3 | 150 | 2 | 1 | 2 |
| Classic | Hard | 90 | 2 | 160 | 3 | 2 | 1 |
| Classic | Very Hard | 75 | 1 | 160 | 3 | 2 | 1 |
| Classic | Nightmare | 65 | 1 | 170 | 4 | 2 | 1 |

`playerRefill` / `dealerRefill` are **new**: items granted each time the cylinder reloads. They are wired in `src/hooks/useGameState.ts` (round start), not in Rust.

### 3.3 Final simulation results (2,000 matches, same seeds)

`average` (the tuning target):

| Match | Win rate | Target | |
| --- | ---: | --- | --- |
| REVAMPED:NORMAL | 70.5% | 65–70% | ok (edge) |
| REVAMPED:HARD | 49.3% | 47–53% | ok |
| REVAMPED:VERY_HARD | 35.3% | 35–41% | ok |
| REVAMPED:NIGHTMARE | 25.2% | 25–31% | ok |
| CLASSIC:NORMAL | 67.6% | 65–70% | ok |
| CLASSIC:HARD | 50.4% | 47–53% | ok |
| CLASSIC:VERY_HARD | 38.8% | 35–41% | ok |
| CLASSIC:NIGHTMARE | 26.4% | 25–31% | ok |

`skilled` (a stronger-than-human sanity check, not a target):

| Match | Win rate |
| --- | ---: |
| REVAMPED:NORMAL | 80.0% |
| REVAMPED:HARD | 70.7% |
| REVAMPED:VERY_HARD | 52.4% |
| REVAMPED:NIGHTMARE | 37.8% |
| CLASSIC:NORMAL | 86.2% |
| CLASSIC:HARD | 63.0% |
| CLASSIC:VERY_HARD | 61.3% |
| CLASSIC:NIGHTMARE | 51.9% |

`novice` (just for context): 57.5/34.9/21.4/16.6 Revamped and 44.0/40.3/25.5/14.0 Classic. These are expected to be below target; do not tune to them.

The sim's own summary marks a result `ok` within ±2 points. Revamped Normal at 70.5% is 0.5 over a strict 70 ceiling; if the owner wants it strictly under, move Revamped Normal dealer HP 120 → 125 and re-check (do not over-tune).

### 3.4 Rules changes already applied (flag these to the owner)

- **Classic damage is now symmetric.** Both seats take the difficulty-scaled self-shot: Normal 25, Hard 20, Very Hard 15, Nightmare 12. `crates/game-core/src/lib.rs` no longer gives the Dealer a flat `BASE_DAMAGE` in Classic. This was necessary to make Classic tunable; it is a real rules change.
- **Classic Normal dealer item-skip gate is 0.78** in `crates/game-core/src/classic_dealer.rs` (`input.item_roll >= 0.78`), i.e. the Dealer skips an item and shoots about 22% of the time on Normal.
- **Cigarette**: 40% reduction for 20 seconds (`CIGARETTE_REDUCTION_PERCENT = 40`, `CIGARETTE_DURATION_MS = 20_000`).
- **Tourniquet**: halves the next live hit on its owner, before Cigarette, rounded; blanks do not consume it.
- **Pentagram**: percentage-of-max-health swap (the bug fix).

`src/App.tsx` `getDifficultyConfig` descriptions match the table above. `README.md` difficulty table and item table match too. `src/gameData.ts` item descriptions already state the current effects.

### 3.5 Verification already passing

These were run after the final table/Rust edits and pass:

- `cargo test --locked --workspace` (36 game-core tests + launcher tests)
- `npm run lint` (`tsc --noEmit`)
- `npm run test:dialogue` (10/10)
- `npm run test:progress` (14/14)
- `npm run build:wasm`
- `npm run build:pages` + `assert-pages-build` (fingerprint OK)
- `npm run test:wasm` (7/7)

Rust/WASM test updates already made:
- `crates/game-core/src/lib.rs`: extended `classic_rules_redirect_to_the_shooter_and_pay_currency` to assert a Dealer Classic self-shot also takes the symmetric difficulty damage.
- `scripts/test-wasm.mjs`: reference formula now uses `const base = classic ? selfDamage : ...` for both seats.

---

## 4. The one failing check: `npm run test:browser`

### Symptom

The test gets past the menu, then times out waiting for `SHOOT SELF`:

```
locator.waitFor: Timeout 45000ms exceeded.
waiting for getByText('SHOOT SELF', { exact: true })
at scripts/test-browser.mjs:126
```

The page is still on the club-exploration HUD (`BLOOD 0`, `WASD WALK`, `SETTINGS`), i.e. it never sat down.

### Root cause (verified)

`scripts/test-browser.mjs` around lines 120–125 does:

```js
await page.waitForFunction(() => window.__rrE2E, undefined, { timeout: 45_000 });
await page.waitForFunction(async () => {
  await window.__rrE2E.enterTable();
  return [...document.querySelectorAll('span')].some(el => el.textContent === 'CYLINDER');
}, undefined, { timeout: 60_000, polling: 1000 });
```

In this Playwright/Chromium combination the **async predicate resolves prematurely** while the app is still on `MENU` (observed: a single evaluation, `before=MENU after=MENU cyl=false`, and `waitForFunction` returned in ~2 ms). The helper is called at `MENU`, where `enterTableFromExploration()` correctly returns early because `gameState !== 'EXPLORING'`. The test then proceeds without ever entering the table, so `SHOOT SELF` never mounts.

Calling the hook from a normal `page.evaluate` **after** the app is exploring works: `EXPLORING -> LOADING -> PLAYER_TURN` in about 400 ms, and it stays on `PLAYER_TURN` with `SHOOT SELF` present for at least 12 s.

### Recommended fix

Replace the async `waitForFunction` with a deterministic polling loop. A temporary `data-gamestate={gameState}` attribute was added to the arena wrapper at `src/App.tsx:761` to make this reliable; keep it (harmless, useful for e2e) or use a different stable signal.

```js
// Wait until the club is explorable, then sit down exactly once.
await page.waitForFunction(
  () => document.querySelector('[data-gamestate]')?.dataset.gamestate === 'EXPLORING',
  undefined,
  { timeout: 45_000, polling: 100 }
);
await page.evaluate(() => window.__rrE2E.enterTable());
// Wait for the table UI to actually be interactive.
await page.waitForFunction(
  () => document.querySelector('[data-gamestate]')?.dataset.gamestate === 'PLAYER_TURN',
  undefined,
  { timeout: 60_000, polling: 100 }
);
// then the existing:
const self = page.getByText('SHOOT SELF', { exact: true });
await self.waitFor({ timeout: 45_000, state: 'attached' });
```

Notes:
- Do **not** call `enterTable()` repeatedly; one call after `EXPLORING` is enough and repeated calls race the `LOADING` state.
- The later Daily Chamber loop (`scripts/test-browser.mjs:180`) already uses a normal `page.evaluate` poll against the save and is fine.
- After the fix, remove the `data-gamestate` debug attribute only if you replace it with an equivalent signal. If you keep it, it should be committed with the test.

---

## 5. Remaining work, in order

1. **Fix `scripts/test-browser.mjs`** per §4 and get `npm run test:browser` to pass (Chromium). Then optionally run Firefox with `ROULETTE_BROWSER=Firefox` if Playwright Firefox is installed; this is local-only.
2. **Re-run the full local verification matrix** after the fix (see §6).
3. **Audit remaining stale balance text.** Search the repo for old numbers/targets that no longer match the table:
   - `grep -rn "175\|180\|140\|110\|55 HP\|50 HP\|Self-Live\|self-live" src README.md docs`
   - Confirm `src/gameData.ts` and `README.md` still describe Cigarette 40%/20 s, Tourniquet next-hit half, Pentagram percentage swap, Scalpel double, Defibrillator 40 HP / -10 max.
   - Confirm `scripts/test-wasm.mjs` "Classic dealer policy preserves source item priorities, gates and caps" matches the current `0.78` gate; update if it hard-codes the old value.
   - Confirm `scripts/test-progress.mjs` fixtures are valid for the new max-health values (they currently pass, but check they do not encode old Revamped Normal 100 HP assumptions).
4. **Manual browser play-test** (use `npm run dev`, or `npm run preview` after `build:pages`):
   - Dialogue pacing and on-screen subtitle speed/size.
   - Coach marks / first-match tutorial (and the "Skip" path).
   - Colorblind palettes and ● LIVE / ○ BLANK markers.
   - Gore Off/Low/Normal/High and screen shake Off/Low/Normal/High.
   - Gamepad menu + table controls if a controller is available.
   - Verify the new Classic symmetric damage and refills feel right in actual play.
5. **Launcher check**: launch the desktop launcher and visually confirm its UI. Windows/macOS testing is **not possible on this machine**; note that as unverified in the final report.
6. **Decide `vite.analyze.config.ts`**: delete it (recommended) or add it intentionally. It is currently untracked and unreferenced.
7. **Report to the owner** with: final table, average/skilled/novice results, what passed, what is unverified (Windows/macOS launcher), and the Classic symmetric-damage change. **Wait for explicit approval** before `git add`/commit/push/PR to `main`.

---

## 6. Exact verification commands

```bash
cd /home/csemanpeter/Asztal/russian-roulette-revamped
export PATH="$HOME/.cargo/bin:$PATH"

cargo test --locked --workspace
npm run lint
npm run test:dialogue
npm run test:progress
npm run build:wasm
npm run build:pages
npm run test:wasm
npm run test:browser
```

Balance re-check against the shipped table (no override needed once the table is final):

```bash
npm run sim:balance -- --matches 2000 --no-ablation --player average
npm run sim:balance -- --matches 2000 --no-ablation --player skilled
npm run sim:balance -- --matches 2000 --no-ablation --player novice
```

If you do need to explore a setup without editing the table:

```bash
npm run sim:balance -- --matches 2000 --no-ablation --player average \
  --setup '{"REVAMPED:NIGHTMARE":{"dealerHealth":95},"CLASSIC:NORMAL":{"dealerHealth":155}}'
```

Rebuild WASM after **any** Rust edit, otherwise the sim and browser will refuse the stale fingerprint.

---

## 7. Key files

| File | Role |
| --- | --- |
| `docs/handoff/REVAMP_SUMMARY.md` | Overall project handoff (what the revamp contains). |
| `scripts/balance-sim.mjs` | Policies (`PROFILES`), targets (`TARGETS`), setup override, no-ablation driver. |
| `src/startingSetup.ts` | **Single source of truth** for health/items/refills per branch + difficulty. |
| `src/App.tsx` | `getDifficultyConfig` descriptions; `data-gamestate` e2e attribute at line 761. |
| `src/hooks/useGameState.ts` | Applies `getStartingSetup` and the refills (`rollDrops(setup.playerRefill/... )`). |
| `src/gameData.ts` | Item metadata/descriptions and prices. |
| `README.md` | Difficulty and item tables. |
| `crates/game-core/src/lib.rs` | Rules constants, Classic symmetric damage, Cigarette/Tourniquet/Pentagram/Nightmare; tests. |
| `crates/game-core/src/classic_dealer.rs` | Classic Dealer AI caps/gates (Normal skip gate `0.78`). |
| `scripts/test-wasm.mjs` | WASM reference formulas and Classic dealer policy assertions. |
| `scripts/test-progress.mjs` | Save/stats fixtures and assertions. |
| `scripts/test-browser.mjs` | Playwright e2e; **currently failing**, fix per §4. |
| `vite.analyze.config.ts` | Untracked perf leftover; delete unless the owner wants it. |

---

## 8. Open decisions for the owner

1. **Classic symmetric damage** (both seats 25/20/15/12) is a gameplay rules change made to hit the Classic targets. If the owner insists on the old asymmetric Classic rule, the Classic tuning must be redone and the current Classic table will not hold.
2. **Skilled-bot Nightmare** is 37.8% (Revamped) / 51.9% (Classic), i.e. Nightmare is not brutal for a skilled player. This is a direct consequence of tuning the average bot to ~25–28%. Confirm whether that is acceptable or whether Nightmare should be harder (which would push the average below target).
3. **Revamped Normal at 70.5%** is at the top edge. Confirm whether to accept it or nudge dealer HP 120 → 125.
4. **Windows/macOS launcher** remains unverified on this machine.

---

## 9. Environment

- CachyOS / KDE Wayland, i5-8500, GTX 1660 SUPER, 15.56 GiB RAM.
- Node 26.14.0 (CI uses Node 24), npm 12.2.3, Rust 1.100.1, wasm-bindgen 0.2.130, `wasm32-unknown-unknown` installed.
- Playwright Chromium is installed locally; browser tests run headless with SwiftShader/ANGLE.
- Use `/tmp/opencode` for scratch scripts.
