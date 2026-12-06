// Shared helpers for building and validating the Rust -> WASM rules engine.
// Used by `npm run build:wasm`, the Vite plugin (scripts/vite-plugin-wasm.mjs),
// scripts/test-wasm.mjs and scripts/assert-pages-build.mjs.
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, rmSync, renameSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('..', import.meta.url));
/** Generated wasm-bindgen output. Gitignored, never served from /public. */
export const pkgDir = join(root, 'src/wasm/pkg');
export const OUT_NAME = 'russian_roulette_wasm';
/** Single source of truth: the exact pin in crates/game-wasm/Cargo.toml. */
export const WASM_BINDGEN_VERSION =
  /wasm-bindgen\s*=\s*"=([\d.]+)"/.exec(readFileSync(join(root, 'crates/game-wasm/Cargo.toml'), 'utf8'))?.[1] ?? 'unknown';
const TARGET = 'wasm32-unknown-unknown';

/** Everything that can change the compiled rules engine. */
const fingerprintInputs = ['Cargo.toml', 'Cargo.lock', 'crates/game-core', 'crates/game-wasm'];
export const watchedPaths = fingerprintInputs.map((p) => join(root, p));

function collect(path, out) {
  if (!existsSync(path)) return;
  const entries = readdirSync(path, { withFileTypes: true });
  for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const full = join(path, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'target') collect(full, out);
    } else out.push(full);
  }
}

/** Content hash of the Rust sources (line endings normalised). Git independent. */
export function computeFingerprint() {
  const files = [];
  for (const input of fingerprintInputs) {
    const full = join(root, input);
    if (!existsSync(full)) continue;
    if (statSync(full).isDirectory()) collect(full, files);
    else files.push(full);
  }
  const hash = createHash('sha256');
  for (const file of files) {
    hash.update(relative(root, file).split(sep).join('/') + '\0');
    hash.update(readFileSync(file, 'utf8').replace(/\r\n/g, '\n') + '\0');
  }
  return hash.digest('hex').slice(0, 16);
}

export function readBuildInfo() {
  try {
    const info = JSON.parse(readFileSync(join(pkgDir, 'build-info.json'), 'utf8'));
    for (const file of [`${OUT_NAME}.js`, `${OUT_NAME}_bg.wasm`]) {
      if (!existsSync(join(pkgDir, file))) return null;
    }
    return info;
  } catch {
    return null;
  }
}

function hasTool(command, args = ['--version']) {
  return spawnSync(command, args, { stdio: 'ignore' }).status === 0;
}

export function toolsAvailable() {
  return hasTool('cargo') && hasTool('wasm-bindgen');
}

/**
 * Returns null when the generated WASM matches the sources (and the required
 * profile), otherwise a human readable reason.
 */
export function staleReason({ profile = 'release' } = {}) {
  const info = readBuildInfo();
  if (!info) return `no generated WASM found in ${relative(root, pkgDir)}/`;
  const current = computeFingerprint();
  if (info.fingerprint !== current) {
    return `generated WASM (${info.fingerprint}) does not match the Rust sources (${current})`;
  }
  if (profile === 'release' && info.profile !== 'release') {
    return `generated WASM is a ${info.profile} build but a release build is required`;
  }
  return null;
}

function run(command, args, options) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: root, ...options });
    let output = '';
    child.stdout?.on('data', (d) => (output += d));
    child.stderr?.on('data', (d) => (output += d));
    child.on('error', (error) => reject(Object.assign(error, { output })));
    child.on('close', (code) =>
      code === 0 ? resolve(output) : reject(Object.assign(new Error(`${command} exited with code ${code}`), { output })),
    );
  });
}

/**
 * Compiles the Rust crate and writes the wasm-bindgen output into
 * src/wasm/pkg atomically (the previous output survives a failed build).
 * Resolves with the build info; rejects with an Error whose `output` holds the
 * compiler output.
 */
export async function buildWasm({ profile = 'release', quiet = false } = {}) {
  if (!toolsAvailable()) throw new Error(missingToolsMessage());
  const fingerprint = computeFingerprint();
  const env = { ...process.env, GAME_CORE_FINGERPRINT: fingerprint };
  const stdio = quiet ? 'pipe' : 'inherit';
  const cargoArgs = ['build', '--locked', '-p', 'russian-roulette-wasm', '--target', TARGET];
  if (profile === 'release') cargoArgs.push('--release');
  await run('cargo', cargoArgs, { env, stdio });
  const wasmInput = join(root, 'target', TARGET, profile === 'release' ? 'release' : 'debug', `${OUT_NAME}.wasm`);
  const tmp = `${pkgDir}.tmp`;
  rmSync(tmp, { recursive: true, force: true });
  await run(
    'wasm-bindgen',
    ['--target', 'web', '--out-dir', tmp, '--out-name', OUT_NAME, wasmInput],
    { env, stdio },
  );
  const info = { fingerprint, profile, wasmBindgen: WASM_BINDGEN_VERSION };
  mkdirSync(tmp, { recursive: true });
  writeFileSync(join(tmp, 'build-info.json'), JSON.stringify(info, null, 2) + '\n');
  rmSync(pkgDir, { recursive: true, force: true });
  renameSync(tmp, pkgDir);
  return info;
}

export function missingToolsMessage() {
  return [
    'The Rust/WASM rules engine is missing or out of date and cargo/wasm-bindgen are not installed.',
    '  Install Rust (https://rustup.rs), then:',
    `    rustup target add ${TARGET}`,
    `    cargo install wasm-bindgen-cli --version ${WASM_BINDGEN_VERSION} --locked`,
    '    npm run build:wasm',
    '  Or copy a prebuilt src/wasm/pkg/ made from the same Rust sources.',
  ].join('\n');
}

/**
 * Makes sure src/wasm/pkg matches the Rust sources: rebuilds when stale and
 * fails with an actionable error when it cannot. Returns the build info.
 */
export async function ensureWasm({ profile = 'release', log = console } = {}) {
  const reason = staleReason({ profile });
  if (!reason) return readBuildInfo();
  if (!toolsAvailable()) {
    throw new Error(`${reason}.\n${missingToolsMessage()}`);
  }
  log.info?.(`[wasm] ${reason}; rebuilding (${profile})...`);
  return buildWasm({ profile });
}
