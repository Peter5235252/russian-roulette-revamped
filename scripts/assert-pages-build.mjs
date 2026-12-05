import { access, readFile, readdir } from 'node:fs/promises';
import { constants } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeFingerprint } from './wasm-tools.mjs';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const fail = (message) => {
  console.error(`Pages artifact check failed: ${message}`);
  process.exit(1);
};

await access(join(dist, 'index.html'), constants.R_OK);
const info = JSON.parse(await readFile(join(dist, 'build-info.json'), 'utf8'));
if (info.fingerprint !== computeFingerprint()) fail('build-info.json does not match the current Rust sources.');

// The WASM must be a content-hashed asset so JS and WASM can never be cached apart.
if (!/^assets\/[\w.-]+-[\w-]{8,}\.wasm$/.test(info.wasm)) fail(`WASM is not a hashed asset: ${info.wasm}`);
if (!info.glue || !/-[\w-]{8,}\.js$/.test(info.glue)) fail(`WASM glue is not a hashed chunk: ${info.glue}`);
const wasm = await readFile(join(dist, info.wasm));
if (wasm.subarray(0, 4).toString('hex') !== '0061736d') fail('invalid WASM binary.');

const stray = (await readdir(dist, { recursive: true })).filter((f) => /(^|\/)wasm\//.test(f));
if (stray.length) fail(`unhashed wasm/ output must not ship: ${stray.join(', ')}`);

const html = await readFile(join(dist, 'index.html'), 'utf8');
if (/(src|href)="\//.test(html)) fail('index.html uses root-absolute URLs; the Pages subpath would break.');

console.log(`Pages artifact OK: ${info.wasm} (fingerprint ${info.fingerprint}).`);
