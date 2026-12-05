// Vite plugin that owns the Rust/WASM rules engine:
//  - build/dev start: guarantees src/wasm/pkg matches the Rust sources
//    (rebuilding, or failing with an actionable message);
//  - exposes the source fingerprint as `virtual:game-core-fingerprint`;
//  - dev: watches the crates, rebuilds (debounced) and reloads the page;
//  - build: emits build-info.json describing the hashed WASM asset.
import { relative } from 'node:path';
import { buildWasm, computeFingerprint, ensureWasm, root, watchedPaths } from './wasm-tools.mjs';

const VIRTUAL_ID = 'virtual:game-core-fingerprint';
const RESOLVED_ID = '\0' + VIRTUAL_ID;
const RELEVANT = /(\.rs|Cargo\.toml|Cargo\.lock)$/;

export default function rouletteWasm() {
  let isBuild = false;
  return {
    name: 'roulette-wasm',
    config(_, env) {
      isBuild = env.command === 'build';
      return {
        build: {
          // Never inline the WASM module as base64: keep it a cacheable hashed file.
          assetsInlineLimit: (file) => (file.endsWith('.wasm') ? false : undefined),
        },
        server: { fs: { allow: [root] } },
      };
    },
    async buildStart() {
      // Dev accepts any profile (fast iteration); production requires release.
      try {
        await ensureWasm({ profile: isBuild ? 'release' : 'dev', log: this.environment?.logger ?? console });
      } catch (error) {
        this.error(error.message);
      }
    },
    resolveId(id) {
      return id === VIRTUAL_ID ? RESOLVED_ID : undefined;
    },
    load(id) {
      if (id === RESOLVED_ID) return `export const fingerprint = ${JSON.stringify(computeFingerprint())};`;
    },
    generateBundle(_, bundle) {
      const files = Object.keys(bundle);
      const wasm = files.filter((f) => f.endsWith('.wasm'));
      if (wasm.length !== 1) this.error(`Expected exactly one hashed .wasm asset, found: ${wasm.join(', ') || 'none'}`);
      const glue = files.find((f) => /russian_roulette_wasm-[^/]*\.js$/.test(f));
      this.emitFile({
        type: 'asset',
        fileName: 'build-info.json',
        source: JSON.stringify({ fingerprint: computeFingerprint(), wasm: wasm[0], glue: glue ?? null }, null, 2) + '\n',
      });
    },
    configureServer(server) {
      const logger = server.config.logger;
      let timer;
      let running = false;
      let again = false;

      const rebuild = async () => {
        if (running) {
          again = true;
          return;
        }
        running = true;
        const started = Date.now();
        logger.info('[wasm] Rust sources changed, rebuilding rules engine...', { timestamp: true });
        try {
          const info = await buildWasm({ profile: 'dev', quiet: true });
          const fingerprintModule = server.moduleGraph.getModuleById(RESOLVED_ID);
          if (fingerprintModule) server.moduleGraph.invalidateModule(fingerprintModule);
          server.moduleGraph.invalidateAll();
          logger.info(`[wasm] rebuilt in ${((Date.now() - started) / 1000).toFixed(1)}s (${info.fingerprint}); reloading`, {
            timestamp: true,
          });
          server.ws.send({ type: 'full-reload', path: '*' });
        } catch (error) {
          const output = String(error.output ?? '').trim();
          logger.error(`[wasm] rebuild failed:\n${output || error.message}`, { timestamp: true });
          server.ws.send({
            type: 'error',
            err: { message: `Rust/WASM rebuild failed. ${error.message}`, stack: output, plugin: 'roulette-wasm' },
          });
        } finally {
          running = false;
          if (again) {
            again = false;
            rebuild();
          }
        }
      };

      const onFile = (file) => {
        if (!RELEVANT.test(file) || !watchedPaths.some((p) => file.startsWith(p))) return;
        logger.info(`[wasm] ${relative(root, file)} changed`, { timestamp: true });
        clearTimeout(timer);
        timer = setTimeout(rebuild, 200);
      };
      server.watcher.add(watchedPaths);
      server.watcher.on('change', onFile).on('add', onFile).on('unlink', onFile);
    },
  };
}
