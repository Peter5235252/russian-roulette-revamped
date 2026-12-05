# Desktop launcher

The GPUI launcher manages two components independently of the development server: the **game package** (a small native static server plus the WASM game that Pages builds) and a **Chromium runtime** (Chrome for Testing, pinned by version and SHA-256). **Play** verifies both, starts the game server on `127.0.0.1:53483`, and opens the game in the bundled Chromium as a frameless app window titled "Russian Roulette Revamped": no tabs, no address bar, no browser menu, no browser branding, no infobars. The system browser is never used, not even as a fallback. If either component is missing or damaged, Play is unavailable and the launcher offers **Install** or **Verify or repair**.

Closing the game window (or **Stop game**, or quitting the launcher) stops the server and the browser. The stable local origin keeps `localStorage` (settings and saves) across game and runtime updates. A browser with WebGL 2 is the minimum; WebGPU is enabled in the bundled Chromium and the game falls back to WebGL 2 on its own when WebGPU cannot start. The original audio samples and preferred fonts are fetched from their existing CDNs when connected.

## Build targets

| Native target | Build requirements and runtime |
| --- | --- |
| Linux x86_64 GNU | Stable Rust, C compiler, pkg-config and the packages listed in the release workflow. Runtime requires an X11 or Wayland desktop and Vulkan or OpenGL drivers (Chromium is downloaded by the launcher). The release binary uses the runner's glibc baseline. |
| Windows x86_64 MSVC | Stable MSVC Rust, Visual Studio C++ build tools and Windows SDK. Runtime requires a DirectX 11-capable display driver (Chromium is downloaded by the launcher). |
| macOS arm64 and x86_64 | Stable Rust, Xcode and its command-line tools with Metal support. Apple Silicon and Intel are built separately. |

Build with `cargo build --locked --release -p russian-roulette-launcher --features gpui-ui`. This produces `roulette-launcher` and `roulette-game`, with `.exe` extensions on Windows. The release launcher and its game server run without extra console windows on Windows. The macOS launcher ZIP contains a Finder-ready **Russian Roulette Revamped.app**, ad-hoc signed and verified during packaging. Developer ID signing and notarization are unavailable. On Linux a downloaded raw launcher may need its execute permission set. Use the NixOS procedure below for a native build against Nix libraries.

## Test on NixOS

From the repository in a graphical Wayland or X11 session, run:

```bash
nix develop -c bash scripts/nixos-test.sh launcher
```

The pinned Nix shell supplies the Rust/WASM toolchain, Node, and GPUI's native graphics libraries for x86_64 NixOS. The command builds the game and launcher and opens **Local preview**. Select **Install game** (it downloads the Chromium runtime and installs the game), then **Play game**. The launcher opens the installed WASM build in the bundled Chromium app window. Set `ROULETTE_PREVIEW_AUTOPLAY=1` to install and play without clicking. **Settings & files** exposes the local installation, logs, verify/repair, and uninstall. This preview needs no published desktop release and makes no changes to your system configuration.

To exercise an update, close the launcher and restart with a higher preview version:

```bash
nix develop -c bash scripts/nixos-test.sh launcher 0.1.1
```

Select **Install update**. The preview keeps its install state under `target/local-launcher/installation/` and uses `http://127.0.0.1:53484/` for its saves and preferences. The regular launcher uses port `53483` and the user's usual application-data directory. If your shell has flakes disabled, prefix `develop` with `--extra-experimental-features 'nix-command flakes'`.

Run the repeatable headless checks with:

```bash
nix develop -c bash scripts/nixos-test.sh check
```

This builds the native launcher and WASM package, runs Rust and TypeScript checks, and exercises a valid install, a rejected corrupt update, a successful update, WASM serving, and uninstall. For a browser-only development session, enter `nix develop`, then run `npm ci` and `npm run dev`.

## The Chromium runtime

| | |
| --- | --- |
| Distribution | [Chrome for Testing](https://googlechromelabs.github.io/chrome-for-testing/), Stable channel. Pinned: see `launcher/runtime.json` (currently 158.0.8127.107) |
| Platforms | `linux64`, `win64`, `mac-arm64`, `mac-x64` zip archives from `storage.googleapis.com/chrome-for-testing-public/<version>/<platform>/` |
| Integrity | Archive size and SHA-256 are pinned in `launcher/runtime.json`, copied into the release manifest (`runtimes`), checked after download, and recorded per file at extraction for verify/repair |
| Size | about 200 to 215 MiB download, 375 to 450 MiB installed |

Why Chrome for Testing: it is the only Chromium build Google publishes with immutable, versioned, per-platform URLs for exactly these four targets and a machine-readable index, so a pin never goes stale and an update is a one-line change (`python scripts/update-chromium-pin.py [VERSION]` downloads all four archives and rewrites the pins). Official Chromium snapshot builds are addressed by revision number and are garbage-collected over time. Third-party builds (ungoogled-chromium and similar) have no uniform four-platform channel. Chrome for Testing is the branded-for-testing build, so the launcher passes `--disable-infobars` to hide its "intended for automated testing" bar.

Redistribution: the runtime is not shipped inside the launcher binary or the game package. The launcher downloads it from Google's own servers at install time, like the game package, which keeps the launcher small (a 400 MB blob would be in every launcher download and every release), lets Chromium be updated without a launcher release, and avoids redistributing Google binaries ourselves. The cost is a first-run download of about 200 MiB. For offline or CI installs set `ROULETTE_RUNTIME_ARCHIVE_DIR` to a folder holding the archive; it is still verified against the pinned size and SHA-256.

The profile lives at `<install>/runtime-profile` and is private to the launcher. Uninstall removes the game and the runtime but keeps the profile (saves, settings) and logs.

### Launch command line

```
chrome --app=http://127.0.0.1:53483/?desktop=1 --user-data-dir=<install>/runtime-profile --class=RouletteRevamped
       [--window-size=1280,800 on the very first launch; afterwards Chromium restores the last size and position]
       --no-first-run --no-default-browser-check --hide-crash-restore-bubble --noerrdialogs
       --disable-search-engine-choice-screen --disable-infobars
       --disable-background-networking --disable-component-update --disable-sync --disable-default-apps
       --disable-extensions --disable-component-extensions-with-background-pages --disable-breakpad
       --disable-client-side-phishing-detection --disable-domain-reliability --disable-print-preview --no-pings
       --no-service-autorun --password-store=basic --use-mock-keychain
       --disable-features=Translate,TranslateUI,MediaRouter,OptimizationHints,GlobalMediaControls,AutofillServerCommunication
       --overscroll-history-navigation=0 --disable-pinch --autoplay-policy=no-user-gesture-required
       --enable-unsafe-webgpu [Linux: --ozone-platform-hint=auto]
```

The launcher log (`logs/launcher.log`) records the exact command line of every start.

WebGPU: Chrome 158 exposes WebGPU on all three platforms when the GPU and driver allow it; `--enable-unsafe-webgpu` also turns it on for drivers Chromium would otherwise leave off. The commonly quoted `--enable-features=Vulkan` is deliberately not passed: with a Wayland session it produces a blank window (`'--ozone-platform=wayland' is not compatible with Vulkan`). `--disable-infobars` is what removes the "unsupported command-line flag" infobar the WebGPU switch would otherwise raise. The game keeps its WebGL 2 fallback and reports what it actually got to the local server (`POST /__roulette/renderer`, desktop mode only). The server logs `[renderer] {...}` to `logs/game.log`, and the launcher shows it ("Renderer: WebGPU (...)" or "WebGL 2 (fallback: ...)") and writes `renderer: ...` to `logs/launcher.log`.

### Profile preferences instead of policies

Chromium reads managed policies only from system locations (`/etc/opt/chrome_for_testing/policies` on Linux, the registry on Windows, managed preferences on macOS), which a per-user launcher must not write. Before each launch the launcher therefore merges these keys into the private profile's `Default/Preferences` and `Local State`: `devtools.availability = 2` (developer tools, view-source and their shortcuts are disabled), `translate.enabled = false`, password manager, autofill, safe-browsing and sign-in prompts off, `profile.exit_type = Normal` (no crash-restore bubble after the launcher stopped the browser), and no default-browser check. The page also suppresses the context menu and the shortcuts a page can intercept (F12, Ctrl/Cmd+Shift+I/J/C, Ctrl+U/S/P/L/F/G/D/R, F5, F3, F6, F7, zoom keys, Alt+Left/Right, mouse back/forward) when it is opened with `?desktop=1`. F11 and normal window close are left to the browser.

### Remaining browser tells, by platform

* Linux, Wayland: Chromium names an `--app` window's app id `chrome-127.0.0.1__-Default` regardless of `--class`. Play writes `~/.local/share/applications/chrome-127.0.0.1__-Default.desktop` (name, icon) and `io.github.Peter5235252.RouletteRevamped.desktop` (menu entry) so desktops that match by app id show the game's name and icon. The window icon itself comes from the page's favicon. Not written in local-preview mode. Uninstall removes both.
* All platforms: Ctrl/Cmd+W, Ctrl/Cmd+N, Ctrl/Cmd+T and Ctrl+Tab are reserved by Chromium and cannot be blocked by a page or a profile. Ctrl+N or Ctrl+T opens an ordinary browser window of the bundled Chromium (with the private profile). Without system-wide policies this cannot be closed.
* Windows: the taskbar groups the window under Chromium's own application id; the window icon is the game's favicon, but the pinned/taskbar icon of a running window can show the Chrome for Testing icon because `chrome.exe` is not modified (patching it would invalidate its signature). Not verified here; only a Windows run can show it.
* macOS: the Dock and menu bar show the bundled "Google Chrome for Testing" application name and icon, and its menu bar menus (Chrome for Testing, File, Edit, View, ...) remain. The launcher itself ships as a proper `.app` bundle with the game icon. A custom-branded app wrapper around the runtime would need re-signing and is not done. Not verified here.
* Any platform: a second Chromium started with the same profile (for example one left over after a launcher crash) opens the window in that instance. The launcher detects the immediate exit and tells you to close the leftover process.

NixOS: Chrome for Testing is a prebuilt dynamically linked binary. Enable `programs.nix-ld.enable = true;` (with the usual browser libraries) before Play. On other Linux distributions it needs the same libraries as Chrome (`nss`, `atk`, `at-spi2`, `cups`, `libdrm`, `mesa/gbm`, `alsa`, `libxkbcommon`, X11/Wayland client libraries). The distribution's regular Chrome or Chromium dependencies are enough.

## Install and update

The launcher checks the GitHub Releases manifest on startup. You can turn startup checks off, check manually, open release notes, and play the installed copy offline. The launcher shows the installed game and Chromium versions, the latest release, the combined download size (game plus runtime), and reports download progress, size, and speed per step ("Step 1 of 2: Downloading the Chromium runtime", "Step 2 of 2: Installing the game"). Install is one flow that downloads whatever is missing or outdated; Play stays disabled until both components exist and verify. While the game runs you see the renderer the game got and can stop it. Use Tab or Shift+Tab to move between controls and Enter or Space to activate one. Choose a parent installation folder in **Settings & files** before installing. The launcher uses a dedicated `roulette-revamped` subdirectory and saves the selection in its default application-data folder. Choose a new folder after uninstalling.

The installer compares semantic versions, verifies archive size and SHA-256, and checks all extracted files against the manifest (game) or the inventory recorded from the pinned archive (runtime). It extracts only regular files (plus relative in-tree symlinks for the macOS framework) into a private directory and switches the installation record after verification. Previous game versions remain on disk; a replaced runtime is deleted after the switch. **Verify / repair** checks both components and re-downloads whichever is damaged from its pinned archive. **Uninstall** removes the game and the runtime and leaves the profile and logs intact. Transfer retries resume when the server provides a matching strong ETag and byte range. Cancelling removes partial downloads. Logs: `logs/launcher.log` (launches, renderer), `logs/game.log` (server), `logs/runtime.log` (Chromium stderr).

## Release

Create a `vMAJOR.MINOR.PATCH` tag, then push the tag or run the release workflow for it. The workflow builds the browser site once and packages it with each native launcher and game server. Each native job smoke-tests a local install, version update, runtime download and verification, a headless launch of the server and the bundled Chromium, WASM fetch, renderer reporting, window-close shutdown, and uninstall using its packaged archive. The workflow assembles checksums and `manifest.json` after all targets succeed. Artifacts upload to a draft before the release becomes visible. The launcher reads the manifest from the latest published release and downloads the selected target ZIP.

The manifest includes schema version, game version, publication date, release notes URL, minimum launcher version, platform archives with their HTTPS URLs, sizes, SHA-256 hashes, entrypoints, and file inventories, and the pinned Chromium `runtimes` (version, URL, size, SHA-256, archive prefix, executable). The launcher trusts the project's HTTPS GitHub release metadata as the source of checksums.
