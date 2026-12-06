// Usage: node scripts/build-wasm.mjs [--profile=release|dev] [--if-stale]
import { buildWasm, ensureWasm, pkgDir, root } from './wasm-tools.mjs';
import { relative as rel } from 'node:path';

const args = process.argv.slice(2);
const profile = (args.find((a) => a.startsWith('--profile=')) ?? '--profile=release').split('=')[1];
if (!['release', 'dev'].includes(profile)) throw new Error(`Unknown profile "${profile}"`);

try {
  const info = args.includes('--if-stale') ? await ensureWasm({ profile }) : await buildWasm({ profile });
  console.log(`[wasm] ${rel(root, pkgDir)}/ ready (fingerprint ${info.fingerprint}, ${info.profile})`);
} catch (error) {
  console.error(`\n[wasm] ${error.message}`);
  process.exit(1);
}
