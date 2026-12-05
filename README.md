# Russian Roulette Revamped

A crime-noir horror roulette duel in the browser. You walk through a nightclub, take a seat across from the Dealer, and gamble your life on a revolver with a randomized chamber. Rendered in real time with Three.js (WebGPU with a WebGL fallback), with the rules implemented in a deterministic Rust core compiled to WebAssembly.

## Game modes

- **Revamped** (default) - the full experience. On your turn you shoot yourself or the Dealer, use items from your rack, and buy items in the shop. Chamber information is limited by difficulty.
- **Classic** - the stripped-down duel (no Scalpel, lower self-damage from live rounds, you shoot yourself only). It is locked until you complete a Revamped playthrough.

### Difficulties

| Difficulty | Revamped | Classic |
| --- | --- | --- |
| Normal | 85 HP, 3 items, full chamber HUD, Dealer 120 HP | 100 HP, 3 items, 25 self-live damage, Dealer 150 HP |
| Hard | 85 HP, 2 items, shot count only, Dealer 100 HP | 90 HP, 2 items, 20 self-live damage, Dealer 160 HP |
| Very Hard | 75 HP, 1 item, no HUD, Dealer 90 HP | 75 HP, 1 item, 15 self-live damage, Dealer 160 HP |
| Nightmare | 70 HP, 1 item, no one-shots, deceptive HUD, Dealer 90 HP | 65 HP, 1 item, 12 self-live damage, Dealer 170 HP |

Shop prices scale with difficulty (x1.0 / 1.25 / 1.45 / 1.55). The authoritative numbers are in `src/startingSetup.ts` (health, starting items, per-cylinder refills) and the Rust core; the strings in `src/App.tsx` (`getDifficultyConfig`) must match.

## Items

From `ITEM_METADATA` in `src/gameData.ts`:

| Item | Rarity | Base price | Effect |
| --- | --- | --- | --- |
| Mirror | Common | 10 | Peer into the chamber and see what is loaded. |
| Pliers | Common | 15 | Pry out the current shell, leaving the chamber empty. Leaves you bleeding. |
| Whiskey | Common | 15 | Restores a small amount of health, blurs the mind. |
| Tourniquet | Uncommon | 20 | Halves the damage of the next live round that hits you. |
| Cigarette | Uncommon | 25 | Absorbs 40% of every hit you take for 20 seconds. |
| Scalpel | Uncommon | 35 | Doubles the damage of your next shot. |
| Defibrillator | Rare | 50 | Restores 40 HP but permanently burns 10 Max HP. |
| Pentagram | Rare | 55 | Swaps your health percentage with the Dealer's (each side keeps its own maximum). |
| Rusty Razorblade | Exotic | 60 | Deals 10 damage to yourself. A blank chamber becomes live; an already live round does double damage. |
| Syringe | Exotic | 75 | Instantly restores 50 HP. |
| First Aid Medkit | Exotic | 150 | Fully restores health. |

Item drop rolls are seeded and reproducible (`roll_item_drops` in `crates/game-core`).

## Saves, records, daily and tutorial

All stored in `localStorage` (no server):

- **Continue** (`rr_save_v1`): the match is checkpointed at the start of every player/Dealer turn and after a shop purchase, never mid-animation. Continue resumes at the table at the start of that turn. The save carries a schema number plus the game-core API version and Rust-source fingerprint; any mismatch (or corrupt data) discards it. It is cleared when the duel is decided.
- **Records** (`rr_stats_v1`): last 50 runs plus lifetime totals (win rate per mode/difficulty, streaks, favourite item, shots, hits, blood, daily streak). Clear it from the Records screen.
- **Daily Chamber** (`rr_daily_v1`): HARD, Revamped, seed derived from the UTC date. The cylinder and the drops of cylinder N depend only on seed and N, so everyone sees the same ones. The first attempt each UTC day is recorded; later ones are practice. A shareable result text can be copied.
- **Tutorial** (`rr_tutorial_v1`): short coach-mark cards in your first match (cylinder, shooting, items, blood). Skip or replay from the menu or Settings > Comfort & Access.

## Balance simulation

`npm run sim:balance` (`scripts/balance-sim.mjs`) plays the real WASM rules and dealer AIs headlessly: a scripted "reasonable" player (perfect-ish knowledge, sloppy 8% of shots and 15% of item uses) against the Dealer, the AI playing both seats, and a one-extra-copy item value sweep on identical seeds. Options: `--matches N` (default 2000), `--ablation N` (items sweep size), `--only REVAMPED:HARD`, `--no-ablation`, `--quick`, `--json file`. Test with `npm run test:progress`.

## Settings

Open with `Esc` or `Tab` (or the gamepad menu button). Tabs:

- **Graphics** - presets (Low to Ultra, or Custom), WebGPU/WebGL backend, anti-aliasing, post-processing, shadows, reflections, texture filtering, bloom, SSR, GTAO, volumetric smoke, GPU compute physics, motion blur, particle quality, upscaling and sharpening, brightness.
- **Audio** - master and ambient volume, controller rumble.
- **Controls** - input type (keyboard and mouse, gamepad, touch) with auto-detect, controller glyph layout (Xbox, PlayStation, Nintendo, universal), stick and touch sensitivity, button remapping, keyboard HUD.
- **Comfort & Access** (`src/settings/accessibility.ts`, stored in `localStorage` as `rr_accessibility_v1`):
  - Comfort presets: Minimal, Low, Default, Intense (set gore and screen shake together).
  - Gore intensity and screen shake: Off, Low, Normal, High. Shake defaults to Low if the OS requests reduced motion.
  - Colorblind modes: Off, Deuteranopia, Protanopia, Tritanopia. Live and blank rounds also always carry shape cues (filled vs. hollow glyphs).
  - Subtitle speed (Slow, Normal, Fast) and size (Small, Medium, Large).

## Controls

Keyboard and mouse:

| Input | Action |
| --- | --- |
| Mouse | Look (pointer lock) |
| `W` `A` `S` `D` / arrow keys | Walk; `Shift` sprints |
| `E`, `F`, `Space`, `Enter` | Interact (sit, grab, stand, continue) |
| `S` (at the table) | Shoot yourself |
| `D` or `F` (at the table, Revamped) | Shoot the Dealer |
| `1`-`9` | Use the item in that rack slot |
| Left / right arrows or `A` / `D` | Cycle targets and items at the table |
| Up / down arrows | Look at / away from the shop |
| Mouse click | Fire at the Dealer (Revamped) or yourself (Classic) |
| `Esc` / `Tab` | Settings |
| Menu: `W`/`S`/up/down, `A`/`D`/left/right, `Space`/`Enter` | Change mode, change difficulty, start |

Gamepad and touch are supported; configure them in Settings, Controls. Exact bindings are in `src/controller.ts` and `src/components/Arena3D.tsx`.

## Development

Requirements:

- Node.js 22.18+ (CI uses 24)
- Rust (stable) with the `wasm32-unknown-unknown` target: `rustup target add wasm32-unknown-unknown`
- `wasm-bindgen-cli` 0.2.130 (must match the crate): `cargo install wasm-bindgen-cli --version 0.2.130 --locked`

```bash
npm ci
npm run dev            # rebuilds WASM if stale, watches crates/ and reloads on Rust changes
```

| Command | Purpose |
| --- | --- |
| `npm run dev` | Vite dev server |
| `npm run build` | Production build into `dist/` |
| `npm run build:pages` | Relative-base build for GitHub Pages, with hashed WASM output check (run `build:wasm` first or let Vite rebuild it) |
| `npm run preview` | Preview a production build |
| `npm run build:wasm` | Build the Rust core into `src/wasm/pkg/` (Vite then emits hashed assets) |
| `npm run lint` | TypeScript type check (`tsc --noEmit`) |
| `npm run test:core` | Rust rules-core tests |
| `npm run test:wasm` | Node tests against the built WASM module |
| `cargo test --locked --workspace` | All Rust tests |
| `npm run test:dialogue` | Dialogue engine tests |
| `npm run test:browser` | Playwright smoke test of `dist` (needs `npx playwright install chromium`; env vars `ROULETTE_*`) |

`npm run dev` / `npm run build` rebuild `src/wasm/pkg` when it does not match the Rust sources, and fail with instructions if cargo/wasm-bindgen are missing. A Nix flake (`flake.nix`) and `scripts/nixos-test.sh` are provided for NixOS.

## Desktop launcher

`launcher/` contains a Rust GPUI launcher that installs, verifies and updates a packaged copy of the static game plus a pinned, bundled Chromium (Chrome for Testing, downloaded at install time), and runs the game in a frameless app window of that Chromium with a private profile (WebGPU enabled, WebGL 2 fallback). Closing the window stops the local server. It never uses your own browser. Build targets, packaging and NixOS testing are described in [docs/launcher.md](docs/launcher.md). Release builds are produced by `.github/workflows/release.yml`.

## Deployment

`.github/workflows/deploy-pages.yml` builds the WASM core and the site with `npm run build:pages` and deploys to GitHub Pages.

## Project structure

```
src/                 React app, 3D arena, audio, input, settings
  App.tsx            menu, HUD, difficulty config
  components/        Arena3D, settings panel, shop, item rack, subtitles
  graphics/          procedural textures, club environment, revolver and gore models, WebGPU passes
  renderers/         WebGPU/WebGL renderer manager
  hooks/             useGameState
  ai/                Dealer tactical engine
  settings/          accessibility settings
  wasm/              TypeScript bindings for the Rust core
crates/game-core/    deterministic rules core (Rust)
crates/game-wasm/    wasm-bindgen boundary
launcher/            desktop launcher / installer (Rust, GPUI)
scripts/             WASM tests, browser test, Pages build check, packaging
docs/                launcher and WASM port notes
public/              static assets 
```

See [docs/wasm-port.md](docs/wasm-port.md) for how the rules core and the browser interact.
