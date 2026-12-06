import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { computeFingerprint } from './wasm-tools.mjs';
import { extname, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { dailySeed, utcDateKey } from '../src/progress/daily.ts';

const { chromium, firefox } = process.env.ROULETTE_PLAYWRIGHT_MODULE
  ? await import(pathToFileURL(process.env.ROULETTE_PLAYWRIGHT_MODULE))
  : await import('playwright');
const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const prefix = '/russian-roulette-revamped/';
const info = JSON.parse(await readFile(new URL('../dist/build-info.json', import.meta.url), 'utf8'));
assert.equal(info.fingerprint, computeFingerprint(), 'dist is stale: rebuild with npm run build:pages');
// Firefox is local-only (ROULETTE_BROWSER=Firefox or ROULETTE_FIREFOX=1); CI runs Chromium.
const mime = { '.html': 'text/html', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
const server = createServer(async (request, response) => {
  const path = new URL(request.url, 'http://127.0.0.1').pathname;
  const asset = path.startsWith(prefix) ? path.slice(prefix.length) || 'index.html' : '';
  if (!asset || !asset.split('/').every(part => /^[\w.-]+$/.test(part) && part !== '..')) {
    response.writeHead(404).end();
    return;
  }
  try {
    const data = await readFile(resolve(dist, asset));
    response.writeHead(200, { 'Content-Type': mime[extname(asset)] ?? 'application/octet-stream' }).end(data);
  } catch {
    response.writeHead(404).end();
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}${prefix}`;
try {
  const engines = [
    ['Chromium', chromium, {
      executablePath: process.env.ROULETTE_CHROMIUM,
      args: process.env.ROULETTE_RENDERER === 'webgpu'
        ? ['--enable-unsafe-webgpu', '--enable-features=Vulkan', '--ozone-platform=wayland']
        : ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader-webgl'],
    }],
    ['Firefox', firefox, { firefoxUserPrefs: { 'webgl.force-enabled': true, 'dom.webgpu.enabled': false } }],
  ];
  for (const [name, engine, options] of engines) {
    if (process.env.ROULETTE_BROWSER && process.env.ROULETTE_BROWSER !== name) continue;
    if (!process.env.ROULETTE_BROWSER && name === 'Firefox' && process.env.ROULETTE_FIREFOX !== '1') continue;
    const browser = await engine.launch({ headless: process.env.ROULETTE_HEADED !== '1', ...options });
    let page;
    const messages = [];
    try {
      page = await browser.newPage({ viewport: { width: 900, height: 660 } });
      const errors = [];
      page.on('pageerror', (error) => errors.push(String(error)));
      page.on('console', (message) => {
        if (['error', 'warning'].includes(message.type()) && messages.length < 25) messages.push(message.text());
        // External requests (Google Fonts, ...) are blocked on purpose; anything else is a failure.
        const blockedExternal = /^Failed to load resource/.test(message.text()) && !message.location().url.startsWith(url);
        if (message.type() === 'error' && !blockedExternal) errors.push(`console.error: ${message.text()} @ ${message.location().url}`);
      });
      page.on('requestfailed', (request) => {
        // Chromium cancels in-flight <audio preload=metadata> fetches (net::ERR_ABORTED) once metadata is
        // read or on reload; this static test server has no Range support. Benign, so ignore audio only.
        const benignMediaAbort = /\/audio\/[\w-]+\.mp3$/.test(request.url()) && request.failure()?.errorText === 'net::ERR_ABORTED';
        if (request.url().startsWith(url) && !benignMediaAbort) errors.push(`request failed: ${request.url()} ${request.failure()?.errorText}`);
      });
      await page.route('**/*', (route) => route.request().url().startsWith(url) ? route.continue() : route.abort());
      if (process.env.ROULETTE_RENDERER !== 'webgpu') {
        await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: undefined, configurable: true }));
      }
      await page.addInitScript(() => {
        const getContext = HTMLCanvasElement.prototype.getContext;
        window.testRendererContexts = [];
        HTMLCanvasElement.prototype.getContext = function (type, ...args) {
          const context = getContext.call(this, type, ...args);
          if (context && (type === 'webgpu' || type === 'webgl2')) window.testRendererContexts.push(type);
          return context;
        };
      });
      const wasm = page.waitForResponse((result) => result.url().endsWith('.wasm'));
      await page.goto(url + '?e2e');
      const wasmResponse = await wasm;
      assert.equal(wasmResponse.status(), 200);
      // The WASM must come from the content-hashed asset recorded at build time.
      assert.equal(wasmResponse.url(), url + info.wasm);
      assert.match(info.wasm, /^assets\/russian_roulette_wasm_bg-[\w-]{8,}\.wasm$/);
      assert.equal(wasmResponse.headers()['content-type'], 'application/wasm');
      // Disabled with "Loading rules engine…" until coreStatus === 'ready'.
      const start = page.getByRole('button', { name: 'ENTER CLUB' });
      await start.waitFor({ timeout: 30_000 });
      assert.ok(await start.isEnabled());
      assert.equal(await page.getByText('RULES ENGINE FAILED').count(), 0);
      const branch = process.env.ROULETTE_BRANCH === 'CLASSIC' ? 'CLASSIC' : 'REVAMPED';
      if (branch === 'CLASSIC') {
        await page.getByRole('tab', { name: 'CLASSIC', exact: true }).click();
      }
      if (process.env.ROULETTE_RENDERER === 'webgpu') {
        assert.ok(await page.evaluate(async () => !!(await navigator.gpu?.requestAdapter())),
          `${name} did not expose a WebGPU adapter in this environment`);
      } else {
        assert.ok(await page.evaluate(() => document.createElement('canvas').getContext('webgl2') !== null),
          `${name} did not expose WebGL 2 in this environment`);
      }
      const expected = await page.evaluate(async ({ base, branch, glue, wasmAsset }) => {
        const core = await import(base + glue);
        await core.default({ module_or_path: base + wasmAsset });
        const seed = Array.from({ length: 99 }, (_, i) => i + 1).find(candidate => {
          const round = core.create_round({ branch, difficulty: 'NORMAL', seed: candidate });
          return !round.chambers[0].isLive;
        });
        const out = core.create_round({ branch, difficulty: 'NORMAL', seed });
        const original = Crypto.prototype.getRandomValues;
        Crypto.prototype.getRandomValues = function (target) {
          if (target instanceof Uint32Array && target.length === 1) {
            target[0] = seed;
            return target;
          }
          return original.call(this, target);
        };
        return out.liveCount;
      }, { base: url, branch, glue: info.glue, wasmAsset: info.wasm });
      await start.click();
      // The match opens in the club (EXPLORING); sit at the table through the ?e2e hook.
      await page.waitForFunction(() => window.__rrE2E, undefined, { timeout: 45_000 });
      const gameStateIs = (state) => page.waitForFunction(
        (expected) => document.querySelector('[data-gamestate]')?.dataset.gamestate === expected,
        state, { timeout: 60_000, polling: 100 });
      await gameStateIs('EXPLORING');
      await page.evaluate(() => window.__rrE2E.enterTable());
      await gameStateIs('PLAYER_TURN');
      const self = page.getByText('SHOOT SELF', { exact: true });
      await self.waitFor({ timeout: 45_000, state: 'attached' });
      assert.equal(await page.locator('canvas').count(), 1);
      const count = page.getByText('CYLINDER', { exact: true }).locator('..');
      assert.match(await count.innerText(), /6/);
      const totals = count.locator('..');
      assert.match(await totals.innerText(), new RegExp('LIVE\\s+' + expected));
      // --- GPU loss recovery: simulate a lost device / GL context mid-match; the renderer and canvas are rebuilt
      // from scratch and the match (state, cylinder, HUD) is untouched.
      const rendererInfo = () => page.evaluate(() => window.__rrE2E.rendererInfo());
      const loseAndRecover = async (expectBackend) => {
        const before = await rendererInfo();
        const cylinderBefore = await count.locator('..').innerText();
        await page.evaluate(() => window.__rrE2E.loseDevice());
        await page.waitForFunction((n) => {
          const i = window.__rrE2E.rendererInfo();
          return i && i.recoveries > n && !i.switching && i.backend !== 'none';
        }, before.recoveries, { timeout: 120_000, polling: 200 });
        const after = await rendererInfo();
        assert.equal(after.backend, expectBackend, 'rebuilt on the expected backend');
        assert.equal(after.canvasCount, 1, 'old canvas was removed');
        assert.equal(after.contextLost, false);
        // The rebuilt renderer keeps drawing frames.
        await page.waitForFunction((frames) => window.__rrE2E.rendererInfo().frames > frames + 5, after.frames, { timeout: 30_000 });
        assert.equal(await page.locator('[data-gamestate]').getAttribute('data-gamestate'), 'PLAYER_TURN');
        assert.equal(await count.locator('..').innerText(), cylinderBefore);
        assert.equal(await page.getByText('SHOOT SELF', { exact: true }).count(), 1);
        return after;
      };
      if (process.env.ROULETTE_RENDERER === 'webgpu') {
        // Loss 1: destroyed device -> fresh WebGPU. Loss 2 (same session): falls back to WebGL 2.
        await loseAndRecover('webgpu');
        await loseAndRecover('webgl2');
        await page.getByTestId('renderer-notice').waitFor({ timeout: 10_000 });
      } else {
        await loseAndRecover('webgl2');
        await loseAndRecover('webgl2');
      }
      await self.evaluate((element) => element.click());
      await page.waitForFunction(() =>
        [...document.querySelectorAll('span')].some(el => el.textContent === 'CYLINDER' && el.parentElement.textContent === 'CYLINDER5'),
        undefined, { timeout: 20_000 });
      if (branch === 'CLASSIC') {
        await page.waitForFunction(() =>
          [...document.querySelectorAll('span')].some(el => el.textContent === 'CYLINDER' && el.parentElement.textContent === 'CYLINDER4'),
          undefined, { timeout: 20_000 });
      }
      await page.setViewportSize({ width: 820, height: 580 });
      if (process.env.ROULETTE_RENDERER === 'webgpu') {
        assert.ok(await page.evaluate(() => window.testRendererContexts.includes('webgpu')));
      }
      // --- Save / Continue: a checkpoint was written when the turn started again after the blank self-shot.
      const readSave = () => page.evaluate(() => JSON.parse(localStorage.getItem('rr_save_v1') ?? 'null'));
      await page.waitForFunction(() => {
        const save = JSON.parse(localStorage.getItem('rr_save_v1') ?? 'null');
        return save && save.match.chambers.filter(c => !c.isSpent).length === 5;
      }, undefined, { timeout: 20_000 });
      const saved = await readSave();
      assert.equal(saved.schema, 1);
      assert.equal(saved.core.fingerprint, info.fingerprint);
      assert.equal(saved.match.turn, 'player');
      await page.reload();
      const cont = page.getByRole('button', { name: 'CONTINUE' });
      await cont.waitFor({ timeout: 30_000 });
      assert.match(await page.getByTestId('save-summary').innerText(), new RegExp(branch));
      assert.equal(await page.getByRole('button', { name: 'ENTER CLUB' }).count(), 0);
      await page.waitForFunction(() => !document.querySelector('button[aria-busy="true"]'), undefined, { timeout: 30_000 });
      await cont.click();
      // Resumes at the table (no club walk) at the start of the saved turn with the same cylinder.
      await page.getByText('SHOOT SELF', { exact: true }).waitFor({ timeout: 90_000, state: 'attached' });
      await page.waitForFunction(() =>
        [...document.querySelectorAll('span')].some(el => el.textContent === 'CYLINDER' && el.parentElement.textContent === 'CYLINDER5'),
        undefined, { timeout: 30_000 });
      const resumed = await readSave();
      assert.deepEqual(resumed.match.chambers, saved.match.chambers);
      assert.equal(resumed.match.player.health, saved.match.player.health);
      assert.deepEqual(resumed.match.player.items, saved.match.player.items);

      // --- Daily Chamber: fixed seed, HARD + REVAMPED, same cylinder as create_round(dailySeed).
      await page.reload();
      await cont.waitFor({ timeout: 30_000 });
      await page.getByRole('button', { name: 'DAILY CHAMBER' }).click();
      const key = utcDateKey(Date.now());
      assert.equal(await page.getByTestId('daily-date').innerText(), key);
      await page.getByRole('button', { name: 'PLAY DAILY CHAMBER' }).click();
      await page.getByRole('button', { name: 'DISCARD & START' }).click(); // a save existed
      await page.waitForFunction(() => window.__rrE2E, undefined, { timeout: 90_000 });
      for (let attempt = 0; attempt < 90; attempt++) {
        await page.evaluate(() => window.__rrE2E.enterTable());
        const ready = await page.evaluate(() => JSON.parse(localStorage.getItem('rr_save_v1') ?? 'null')?.match.daily != null);
        if (ready) break;
        await page.waitForTimeout(1000);
      }
      const daily = await readSave();
      assert.deepEqual(daily.match.daily, { key, official: true });
      assert.equal(daily.match.difficulty, 'HARD');
      assert.equal(daily.match.branch, 'REVAMPED');
      assert.equal(daily.match.initialSeed, dailySeed(key));
      const dailyCylinder = await page.evaluate(async ({ base, glue, wasmAsset, seed }) => {
        const core = await import(base + glue);
        await core.default({ module_or_path: base + wasmAsset });
        return core.create_round({ branch: 'REVAMPED', difficulty: 'HARD', seed }).chambers.map(c => c.isLive);
      }, { base: url, glue: info.glue, wasmAsset: info.wasm, seed: dailySeed(key) });
      assert.deepEqual(daily.match.chambers.map(c => c.isLive), dailyCylinder);
      assert.equal(await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('rr_daily_v1')).attempts).length), 1);
      await page.reload();
      await cont.waitFor({ timeout: 30_000 });
      assert.deepEqual(errors, []);
      console.log(`${name} ${browser.version()} passed subpath, hashed WASM, gameplay, console and reload checks`);
    } catch (error) {
      console.error(name, messages, await page?.locator('body').innerText().catch(() => ''));
      throw error;
    } finally {
      await browser.close();
    }
  }
} finally {
  await new Promise(resolve => server.close(resolve));
}
