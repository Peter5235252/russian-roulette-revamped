# Revamp work summary (2026-12-05)

Branch: `feat/revamp-improvements`, created from `main` at `efcde1c`. **Nothing is committed or pushed yet.** All the work is uncommitted changes on this branch. The live GitHub Pages site (https://peter5235252.github.io/russian-roulette-revamped/) still serves the old version until this is merged to `main`.

Each workstream was done by a single Sonnet subagent, one at a time. The orchestrator re-ran the checks after each one.

## Done

### 1. Rust/WASM rules engine (the single source of truth)
- `src/hooks/useGameState.ts` now gets every shot, item, round and item drop from the Rust core through `src/wasm/gameCore.ts`. The duplicate TypeScript rules are gone. API version is 2.
- **Tourniquet fixed.** It halves the next live hit on its user, rounded up, before the Cigarette reduction. Blanks don't use it up. The Dealer AI models it.
- The Nightmare rule ("no one-shot above 35 HP") moved into Rust. Pliers that empty the cylinder now reload it.
- Item drops use the seeded generator (`roll_item_drops`), so a whole run can be replayed from one seed. Dialogue uses its own separate PRNG.
- The UI shows "Loading rules engine…" until the WASM is ready, an error overlay with Retry if it fails, and a 🩸 ½ badge when a Tourniquet is pending.

### 2. WASM kept in sync / GitHub Pages
- `npm run build:wasm` writes to `src/wasm/pkg/` (gitignored). Vite gives the `.wasm` and its loader script content-hashed names, so returning players never get mismatched files.
- A fingerprint of the Rust sources is built into the WASM and checked at load. A stale build stops with an error and instructions.
- In dev, a Vite plugin watches `crates/`, rebuilds and reloads (`scripts/vite-plugin-wasm.mjs` and `scripts/wasm-tools.mjs`).
- `.github/workflows/deploy-pages.yml` (Node 24) runs, in order: cargo tests, lint, dialogue tests, progress tests, WASM build, Pages build, WASM tests, a balance-sim smoke run, and a Playwright browser test under the Pages subpath. Deploy happens only if all of them pass. `release.yml` uses the same WASM build.

### 3. Comfort & Access settings (`src/settings/accessibility.ts` and a new Settings tab)
- Gore: Off / Low / Normal / High. Off removes all blood, gore and gore sounds, and uses a neutral dark flash on hits.
- Screen shake: Off / Low / Normal / High. It defaults to Low when the system asks for reduced motion.
- Presets: Minimal / Low / Default / Intense, shown as "Custom" when gore and shake are set separately.
- Colorblind: Deuteranopia, Protanopia and Tritanopia palettes, plus ● LIVE / ○ BLANK markers and a bullet tip on live shells.
- Subtitles: Slow / Normal / Fast speed and Small / Medium / Large size.

### 4. AI Studio cleanup
- Removed `@google/genai`, dotenv, Express, `server.ts`, tsx, esbuild, `.env.example`, `metadata.json`, the unused AI Studio PNG, and the root debug scripts.
- The package is renamed to `russian-roulette-revamped` 0.1.0. Dev and build now use plain Vite. A new `README.md` was added.

### 5. Reactive dialogue (`src/dialogue/`)
- 562 lines plus 16 two-line exchanges across 25 events. Lines carry conditions and tone, and the Dealer has a mood that changes over the match.
- Lines fill in real details such as the live count, item names and ordinals. Lines don't repeat back-to-back, unseen ones come up first, and sometimes nobody speaks.
- Covers club NPCs and the walk-in scenes. Tests: `npm run test:dialogue`.

### 6. Desktop launcher with bundled Chromium (see `docs/launcher.md`)
- The runtime is Chrome for Testing 158.0.8127.107, pinned per platform with SHA-256 in `launcher/runtime.json`. The launcher downloads it at install time; `scripts/update-chromium-pin.py` refreshes the pin.
- The game opens in a frameless `--app` window with a private profile and devtools disabled by profile preference. With `?desktop=1` the game also blocks the context menu and browser shortcuts. WebGPU is turned on with `--enable-unsafe-webgpu`, and the WebGL 2 fallback still works.
- Tested on this machine (KDE Wayland, NVIDIA): no browser UI was visible, WebGPU started, and closing the window stopped the server.
- **Known leaks, kept by the owner's choice:** Ctrl+N and Ctrl+T open a plain Chromium window. macOS shows "Google Chrome for Testing" in the Dock and menu bar. Windows may group the window under the Chrome icon. Chrome for Testing doesn't auto-update.

### 7. Progress, stats, tutorial, Daily Chamber (`src/progress/`)
- Save and Continue (`rr_save_v1`, versioned against the core fingerprint), Records screen (`rr_stats_v1`, last 50 runs plus lifetime stats), coach-mark tutorial (`rr_tutorial_v1`).
- Daily Chamber: Hard, Revamped. The seed is FNV-1a of the UTC date. One counted attempt per day, with a shareable result. Tests: `npm run test:progress`.

## In progress / not yet done

1. **Splitting the giant files and load performance: abandoned.** The tree compiles (`npm run lint`, `build:pages` and all tests pass). The leftover `vite.analyze.config.ts` is unreferenced; the owner decides whether to delete it.
2. **Balance re-tune: done.** Re-tuned against the human-like `average` bot (`scripts/balance-sim.mjs`, setup in `src/startingSetup.ts`, original starting HP and item counts restored, plus per-reload item refills). All eight branch/difficulty pairs land in or at the edge of target (Revamped Normal 70.5%). Classic self-shot damage is now symmetric for both seats, and the Classic Normal dealer item-skip gate is 0.78. Item descriptions, README tables and Rust/WASM tests are updated. See `CLAUDE_CODE_HANDOFF.md` for the table and sim results.
3. **Final verification.** Play-test in a real browser: dialogue pacing, coach marks, colorblind and gore settings, gamepad. Also check the launcher's own UI visually, and test the launcher on Windows and macOS. Confirm the Node 24 CI run on GitHub.
4. **Commit, push and PR to `main`.** These need the owner's go-ahead. Merging to `main` deploys to Pages.

## How to verify locally
```bash
export PATH="$HOME/.cargo/bin:$PATH"
cargo test --locked --workspace
npm run lint
npm run test:dialogue && npm run test:progress
npm run build:wasm && npm run build:pages && npm run test:wasm
npm run test:browser
npm run dev   # play locally
```

Toolchain on this machine: rustup stable with wasm32-unknown-unknown, wasm-bindgen-cli 0.2.130, Node 26 (CI uses 24), and Playwright Chromium.
