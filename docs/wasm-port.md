# Browser and WebAssembly

The Rust crate `crates/game-core` is the single source of truth for game rules. `src/hooks/useGameState.ts` calls it through the typed wrapper `src/wasm/gameCore.ts` (wasm-bindgen, **API version 2**) and applies the results on its animation schedule; it keeps timing, audio, speech, haptics and UI state. There is no TypeScript rules fallback: `useGameState` loads the module on mount and exposes `coreStatus` (`loading` | `ready` | `error`), `coreError` and `retryCore`. `startGame` awaits initialization, and a load failure or API mismatch must be shown on screen by the UI.

## Rules owned by Rust

| Area | Details |
| --- | --- |
| Rounds | `create_round`: seeded cylinder, live-count ranges for all eight branch/difficulty pairs. |
| Shots | `resolve_shot`: shell consumption, target (Classic redirects to the shooter), damage, double damage (consumed by any trigger pull, even a blank), cigarette window flag (absorbs 40% of the hit), pending tourniquet, blood-currency gains, Revamped retaliation, `retainsTurn`, and `cylinderEmpty`. **Nightmare rule:** in Revamped the Dealer cannot one-shot a player above 35 HP; damage is capped at `health - 5`. |
| Tourniquet | Sets a per-participant pending flag (`playerHalveNextHit` / `dealerHalveNextHit`). The next LIVE round that hits that participant is halved (rounded up, before the cigarette reduction) and clears the flag; blanks and hits on the other participant do not consume it. It no longer changes max HP. |
| Items | `resolve_item`: all 11 items, inventory removal, Classic mirror and scalpel restriction, pliers ejecting the shell, advancing the cylinder and reporting `cylinderEmpty` (the game reloads the round), dealer shell knowledge. |
| Drops | `roll_item_drops`: per difficulty/recipient/branch rarity weights and pools (formerly `getRandomItemsByDifficulty`). |
| Classic dealer | `decide_classic_dealer`: priorities, caps and thresholds, tourniquet-aware. The Revamped dealer policy (`src/ai/tacticalEngine.ts`) stays in TypeScript and models the tourniquet flags. |

## Seeded randomness

All game-affecting randomness is xorshift32 seeded from `initialSeed`. Cylinder N is `create_round(roundSeed(initialSeed, N))` (cylinder 1 uses `initialSeed` itself) and its item drops use `dropSeed(initialSeed, N, recipient)` (`src/progress/seeds.ts`), so they never depend on how many numbers the Dealer AI drew earlier: that is what makes a Daily Chamber identical for every player. The Dealer AI's gates (`roll_floats`) use the remaining chain `rngSeed`, which advances with each call. `startGame(difficulty, nextRound, branch, skipClubWalk, seed?)` accepts an optional seed; otherwise a random one is chosen. Classic dealer gates and the Revamped dealer's random choices draw from `roll_floats`, so a run is reproducible from `initialSeed` given the same inputs. Dialogue picks, idle taunts and other cosmetic randomness still use `Math.random`.

## Source audit

Initial health and starting inventory counts per difficulty stay in the hook. Round and match progression, the shop, HUD, Three.js rendering, controls, audio and persistence stay in the browser layer. Cigarette timing uses browser time injected into the core (`nowMs`, and booleans for the shot).

## Build and verify

Install Node 22.18+ (CI uses Node 24), stable Rust with the `wasm32-unknown-unknown` target, and the wasm-bindgen CLI at the version pinned in `crates/game-wasm/Cargo.toml` (`0.2.130`).

```sh
cargo install wasm-bindgen-cli --version 0.2.130 --locked
npm ci
npm run lint
cargo test --locked --workspace
npm run test:dialogue
npm run build:wasm      # optional: build:pages / dev / build do it when stale
npm run build:pages
npm run test:wasm
npx playwright install chromium && npm run test:browser
```

### Hashed WASM assets

`scripts/build-wasm.mjs` (`npm run build:wasm`) compiles `crates/game-wasm` and runs wasm-bindgen into **`src/wasm/pkg/`** (gitignored, not under `public/`). Vite owns the output: `src/wasm/gameCore.ts` dynamically imports `./pkg/russian_roulette_wasm.js` (a hashed JS chunk) and imports the binary with `./pkg/russian_roulette_wasm_bg.wasm?url` (a hashed asset, never inlined), then calls `init({ module_or_path: url })`. Both land in `dist/assets/` with content hashes, so a deploy can never pair new JS with an old WASM in a returning player's cache; the URL is relative to the page, so it works under the Pages subpath (`--base=./`). `dist/build-info.json` records the fingerprint, WASM asset and glue chunk names for the tests and the launcher check.

### Stale-build protection

The *fingerprint* is the first 16 hex digits of a SHA-256 over `Cargo.toml`, `Cargo.lock`, `crates/game-core` and `crates/game-wasm` (line endings normalised, git independent). `scripts/wasm-tools.mjs` passes it to cargo as `GAME_CORE_FINGERPRINT`; `crates/game-wasm` bakes it in via `option_env!` and exports `build_fingerprint()`. The Vite plugin (`scripts/vite-plugin-wasm.mjs`) serves the same hash as `virtual:game-core-fingerprint`, and `loadGameCore()` throws "Rules engine out of date ... rebuild" on a mismatch (shown in the RULES ENGINE FAILED overlay), next to the `API_VERSION` check.

`npm run dev`, `npm run build` and `build:pages` run the plugin first: if `src/wasm/pkg` already matches the sources (and is a release build for production), nothing is rebuilt, so a frontend-only build works with prebuilt matching WASM and no Rust toolchain. If it is stale and cargo/wasm-bindgen are missing, the command fails with install instructions.

### Dev sync

In `npm run dev` the plugin watches the Rust crates, rebuilds with the (fast) dev profile after a 200 ms debounce, and reloads the page. Compiler errors go to the terminal and the Vite error overlay; the previous WASM stays in place, so the page then reports the out-of-date rules engine on reload.

### Tests

`scripts/test-wasm.mjs` instantiates the exact hashed `.wasm` from `dist/` (checked byte-for-byte against `src/wasm/pkg` and the fingerprint). `scripts/test-browser.mjs` serves `dist` at `/russian-roulette-revamped/`, waits for the rules engine (the start button is disabled with "Loading rules engine…" until `coreStatus` is `ready`), asserts the WASM was fetched from the hashed asset URL, starts a match, plays a turn (the `?e2e` URL flag registers `window.__rrE2E.enterTable()`, since the test cannot walk the 3D club), reloads, and fails on any console error or failed same-origin request. Chromium runs by default; Firefox only with `ROULETTE_FIREFOX=1`. The tested renderer depends on the available GPU and browser.

Pushes to `main` build and deploy through GitHub Actions (`.github/workflows/deploy-pages.yml`): Rust tests, type-check, dialogue tests, WASM build, site build, WASM tests, then the browser smoke test; the deploy job needs all of them. Pull requests run the same checks without publishing. `release.yml` uses the same toolchain action and WASM steps, so the desktop launcher ships the same hashed WASM.
