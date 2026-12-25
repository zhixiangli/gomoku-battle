import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../..');
const distDir = path.join(repoRoot, 'dist');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

function findChrome() {
  const candidates = [process.env.CHROME_BIN, 'google-chrome', 'chromium', 'chromium-browser'].filter(Boolean);
  for (const cmd of candidates) {
    const res = spawnSync('which', [cmd], { stdio: 'ignore' });
    if (res.status === 0) {
      return cmd;
    }
  }
  throw new Error('No headless Chrome/Chromium binary found (set CHROME_BIN or install google-chrome).');
}

function startStaticServer(rootDir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const reqPath = (req.url || '/').split('?')[0];
      const rel = reqPath === '/' ? 'index.html' : decodeURIComponent(reqPath.replace(/^\/+/, ''));
      const filePath = path.resolve(rootDir, rel);
      if (!filePath.startsWith(rootDir)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, url: `http://127.0.0.1:${addr.port}/` });
    });
  });
}

async function launchChrome(chromeBin) {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gomoku-chrome-'));
  const proc = spawn(
    chromeBin,
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      '--disable-dev-shm-usage',
      '--no-first-run',
      '--no-default-browser-check',
      '--remote-debugging-port=0',
      `--user-data-dir=${userDataDir}`,
      '--window-size=1280,900',
      'about:blank',
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  );

  const port = await new Promise((resolve, reject) => {
    let stderr = '';
    const timer = setTimeout(() => {
      reject(new Error(`Timed out waiting for Chrome DevTools port. stderr:\n${stderr}`));
    }, 15000);

    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
      const match = stderr.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//);
      if (match) {
        clearTimeout(timer);
        resolve(Number.parseInt(match[1], 10));
      }
    });
    proc.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Chrome exited early with code ${code}. stderr:\n${stderr}`));
    });
  });

  const targetsResp = await fetch(`http://127.0.0.1:${port}/json/list`);
  const targets = await targetsResp.json();
  const pageTarget = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
  if (!pageTarget) {
    throw new Error(`No inspectable page target found: ${JSON.stringify(targets)}`);
  }

  return { proc, userDataDir, wsUrl: pageTarget.webSocketDebuggerUrl };
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', () => resolve(), { once: true });
      this.ws.addEventListener('error', (err) => reject(err), { once: true });
    });
    this.ws.addEventListener('message', (event) => {
      const msg = JSON.parse(String(event.data));
      if (msg.id !== undefined) {
        const entry = this.pending.get(msg.id);
        if (entry) {
          this.pending.delete(msg.id);
          if (msg.error) {
            entry.reject(new Error(`${entry.method}: ${msg.error.message}`));
          } else {
            entry.resolve(msg.result);
          }
        }
        return;
      }
      const handlers = this.listeners.get(msg.method);
      if (handlers) {
        for (const fn of handlers) {
          fn(msg.params);
        }
      }
    });
  }

  on(method, fn) {
    if (!this.listeners.has(method)) {
      this.listeners.set(method, new Set());
    }
    this.listeners.get(method).add(fn);
  }

  off(method, fn) {
    const set = this.listeners.get(method);
    if (set) {
      set.delete(fn);
    }
  }

  async send(method, params = {}) {
    await this.ready;
    const id = this.nextId;
    this.nextId += 1;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, method });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression: `(() => { ${expression} })()`,
      returnByValue: true,
      awaitPromise: true,
    });
    if (res.exceptionDetails) {
      const text =
        res.exceptionDetails.exception?.description ||
        res.exceptionDetails.text ||
        'Unknown evaluation error';
      throw new Error(`Page eval failed: ${text}`);
    }
    return res.result.value;
  }

  async pressKey(key, code, windowsVirtualKeyCode) {
    await this.send('Input.dispatchKeyEvent', {
      type: 'keyDown',
      key,
      code,
      windowsVirtualKeyCode,
      nativeVirtualKeyCode: windowsVirtualKeyCode,
    });
    await this.send('Input.dispatchKeyEvent', {
      type: 'keyUp',
      key,
      code,
      windowsVirtualKeyCode,
      nativeVirtualKeyCode: windowsVirtualKeyCode,
    });
  }

  async screenshot(outPath, { fullPage = false } = {}) {
    const { data } = await this.send('Page.captureScreenshot', {
      format: 'png',
      captureBeyondViewport: fullPage,
    });
    fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
  }

  close() {
    this.ws.close();
  }
}

async function waitForCondition(cdp, expr, timeoutMs = 4000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await cdp.eval(`return Boolean(${expr});`)) {
      return;
    }
    await delay(40);
  }
  throw new Error(`Timed out waiting for condition: ${expr}`);
}

describe('replay viewer in headless Chrome', () => {
  let server;
  let url;
  let chrome;
  let cdp;
  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];

  before(async () => {
    assert.equal(
      fs.existsSync(path.join(distDir, 'index.html')),
      true,
      'Run `node web/build.mjs` before browser tests.',
    );
    const chromeBin = findChrome();
    ({ server, url } = await startStaticServer(distDir));
    chrome = await launchChrome(chromeBin);
    cdp = new CdpClient(chrome.wsUrl);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Network.enable');

    cdp.on('Runtime.consoleAPICalled', (params) => {
      if (params.type === 'error') {
        consoleErrors.push(params.args.map((a) => a.value ?? a.description).join(' '));
      }
    });
    cdp.on('Runtime.exceptionThrown', (params) => {
      pageErrors.push(params.exceptionDetails.exception?.description || params.exceptionDetails.text);
    });
    cdp.on('Network.responseReceived', (params) => {
      if (params.response.url.startsWith(url) && params.response.status >= 400) {
        failedRequests.push(`${params.response.status} ${params.response.url}`);
      }
    });

    const loadDone = new Promise((resolve) => {
      const handler = () => {
        cdp.off('Page.loadEventFired', handler);
        resolve();
      };
      cdp.on('Page.loadEventFired', handler);
    });

    await cdp.send('Page.navigate', { url });
    await loadDone;
    await waitForCondition(cdp, `document.querySelectorAll('#layer-stones .stone').length === 29`);
  });

  after(async () => {
    if (cdp) {
      cdp.close();
    }
    if (chrome) {
      chrome.proc.kill('SIGTERM');
      await new Promise((resolve) => chrome.proc.once('exit', resolve));
      fs.rmSync(chrome.userDataDir, { recursive: true, force: true });
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('renders the default 29-move game with winning line and zero errors', async () => {
    const snap = await cdp.eval(`
      return {
        black: document.getElementById('black-name').textContent,
        white: document.getElementById('white-name').textContent,
        status: document.getElementById('status-badge').textContent,
        counter: document.getElementById('ply-counter').textContent,
        stones: document.querySelectorAll('#layer-stones .stone').length,
        numbers: document.querySelectorAll('#layer-stones .stone-number').length,
        winLines: document.querySelectorAll('[data-winning-line="true"]').length,
        winCoords: [...document.querySelectorAll('[data-winning-stone="true"]')].map((n) => n.dataset.coord),
        lastRing: document.querySelector('[data-last-move-ring="true"]')?.dataset.coord ?? null,
        jsonlHidden: document.getElementById('jsonl-games-section').hidden,
      };
    `);

    assert.equal(snap.black, 'Alpha-Beta Search');
    assert.equal(snap.white, 'AlphaZero (400 sims)');
    assert.equal(snap.status, 'Black wins');
    assert.equal(snap.counter, 'Move 29 / 29');
    assert.equal(snap.stones, 29);
    assert.equal(snap.numbers, 29);
    assert.equal(snap.winLines, 1);
    assert.deepEqual(snap.winCoords.sort(), ['D10', 'E11', 'F12', 'G13', 'H14']);
    assert.equal(snap.lastRing, 'H14');
    assert.equal(snap.jsonlHidden, true);

    if (process.env.SCREENSHOT_DIR) {
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: 1280,
        height: 860,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await delay(80);
      fs.mkdirSync(process.env.SCREENSHOT_DIR, { recursive: true });
      await cdp.screenshot(path.join(process.env.SCREENSHOT_DIR, 'desktop-final.png'));
    }
  });

  it('supports prev, next, first, last, scrubber, move list, and number toggle', async () => {
    await cdp.eval(`document.getElementById('btn-prev').click()`);
    const afterPrev = await cdp.eval(`
      return {
        stones: document.querySelectorAll('#layer-stones .stone').length,
        winLines: document.querySelectorAll('[data-winning-line="true"]').length,
        lastRing: document.querySelector('[data-last-move-ring="true"]')?.dataset.coord,
        counter: document.getElementById('ply-counter').textContent,
      };
    `);
    assert.deepEqual(afterPrev, { stones: 28, winLines: 0, lastRing: 'C9', counter: 'Move 28 / 29' });

    await cdp.eval(`document.getElementById('btn-next').click()`);
    assert.equal(await cdp.eval(`return document.querySelectorAll('[data-winning-line="true"]').length`), 1);

    await cdp.eval(`document.getElementById('btn-first').click()`);
    const afterFirst = await cdp.eval(`
      return {
        stones: document.querySelectorAll('#layer-stones .stone').length,
        lastRing: document.querySelector('[data-last-move-ring="true"]'),
        firstDisabled: document.getElementById('btn-first').disabled,
        prevDisabled: document.getElementById('btn-prev').disabled,
      };
    `);
    assert.equal(afterFirst.stones, 0);
    assert.equal(afterFirst.lastRing, null);
    assert.equal(afterFirst.firstDisabled, true);
    assert.equal(afterFirst.prevDisabled, true);

    await cdp.eval(`
      const s = document.getElementById('ply-scrubber');
      s.value = '10';
      s.dispatchEvent(new Event('input', { bubbles: true }));
    `);
    assert.equal(
      await cdp.eval(`return document.querySelector('[data-last-move-ring="true"]').dataset.coord`),
      'H11',
    );

    await cdp.eval(`document.querySelector('.move-item[data-ply="23"]').click()`);
    assert.equal(
      await cdp.eval(`return document.querySelector('[data-last-move-ring="true"]').dataset.coord`),
      'D10',
    );

    await cdp.eval(`document.getElementById('btn-numbers').click()`);
    assert.equal(await cdp.eval(`return document.querySelectorAll('.stone-number').length`), 0);
    assert.equal(
      await cdp.eval(`return document.getElementById('btn-numbers').getAttribute('aria-pressed')`),
      'false',
    );

    await cdp.eval(`document.getElementById('btn-numbers').click()`);
    assert.equal(await cdp.eval(`return document.querySelectorAll('.stone-number').length`), 23);

    await cdp.eval(`document.getElementById('btn-last').click()`);
    assert.equal(await cdp.eval(`return document.querySelectorAll('#layer-stones .stone').length`), 29);
  });

  it('plays from the start when pressing Play at the final move and pauses cleanly', async () => {
    await cdp.eval(`
      const sel = document.getElementById('speed-select');
      sel.value = '4';
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      document.getElementById('btn-play').click();
    `);

    const immediately = await cdp.eval(`
      return {
        label: document.getElementById('play-label').textContent,
        stones: document.querySelectorAll('#layer-stones .stone').length,
      };
    `);
    assert.equal(immediately.label, 'Pause');
    assert.equal(immediately.stones, 0);

    await waitForCondition(cdp, `document.querySelectorAll('#layer-stones .stone').length >= 2`, 3000);
    await cdp.eval(`document.getElementById('btn-play').click()`);
    const pausedAt = await cdp.eval(`return document.querySelectorAll('#layer-stones .stone').length`);
    assert.equal(await cdp.eval(`return document.getElementById('play-label').textContent`), 'Play');
    await delay(280);
    assert.equal(await cdp.eval(`return document.querySelectorAll('#layer-stones .stone').length`), pausedAt);
  });

  it('handles keyboard shortcuts without hijacking text inputs', async () => {
    await cdp.eval(`document.activeElement?.blur()`);
    await cdp.pressKey('End', 'End', 35);
    assert.equal(await cdp.eval(`return document.querySelectorAll('#layer-stones .stone').length`), 29);
    await cdp.pressKey('ArrowLeft', 'ArrowLeft', 37);
    assert.equal(await cdp.eval(`return document.querySelectorAll('#layer-stones .stone').length`), 28);
    await cdp.pressKey('ArrowRight', 'ArrowRight', 39);
    assert.equal(await cdp.eval(`return document.querySelectorAll('#layer-stones .stone').length`), 29);
    await cdp.pressKey('Home', 'Home', 36);
    assert.equal(await cdp.eval(`return document.querySelectorAll('#layer-stones .stone').length`), 0);

    // Space toggles playback when unfocused.
    await cdp.pressKey(' ', 'Space', 32);
    assert.equal(await cdp.eval(`return document.getElementById('play-label').textContent`), 'Pause');
    await cdp.pressKey(' ', 'Space', 32);
    assert.equal(await cdp.eval(`return document.getElementById('play-label').textContent`), 'Play');
    await cdp.pressKey('Home', 'Home', 36);

    // Focus textarea and verify ArrowRight/Space do not alter board state.
    await cdp.eval(`document.getElementById('sgf-input').focus()`);
    await cdp.pressKey('ArrowRight', 'ArrowRight', 39);
    await cdp.pressKey(' ', 'Space', 32);
    assert.equal(await cdp.eval(`return document.querySelectorAll('#layer-stones .stone').length`), 0);
    assert.equal(await cdp.eval(`return document.getElementById('play-label').textContent`), 'Play');
  });

  it('loads valid custom hex SGF, reports invalid input, and resets to default', async () => {
    await cdp.eval(`
      document.getElementById('sgf-input').value = 'B[77];W[78];B[a0]';
      document.getElementById('btn-load-sgf').click();
    `);
    const custom = await cdp.eval(`
      return {
        coords: [...document.querySelectorAll('#layer-stones .stone')].map((n) => n.dataset.coord),
        lastRing: document.querySelector('[data-last-move-ring="true"]').dataset.coord,
        errHidden: document.getElementById('sgf-error').hidden,
      };
    `);
    assert.deepEqual(custom, { coords: ['H8', 'I8', 'A11'], lastRing: 'A11', errHidden: true });

    await cdp.eval(`
      document.getElementById('sgf-input').value = 'B[7f]';
      document.getElementById('btn-load-sgf').click();
    `);
    const errHex = await cdp.eval(`
      return {
        hidden: document.getElementById('sgf-error').hidden,
        text: document.getElementById('sgf-error').textContent,
        stones: document.querySelectorAll('#layer-stones .stone').length,
      };
    `);
    assert.equal(errHex.hidden, false);
    assert.match(errHex.text, /range/i);
    assert.equal(errHex.stones, 3);

    await cdp.eval(`
      document.getElementById('sgf-input').value = '(;GM[1];B[hh])';
      document.getElementById('btn-load-sgf').click();
    `);
    assert.match(
      await cdp.eval(`return document.getElementById('sgf-error').textContent`),
      /standard SGF/i,
    );

    await cdp.eval(`document.getElementById('btn-reset-default').click()`);
    assert.equal(await cdp.eval(`return document.querySelectorAll('#layer-stones .stone').length`), 29);
  });

  it('loads and switches games from a JSONL tournament log and resets cleanly', async () => {
    const jsonl = [
      JSON.stringify({
        game: 1,
        black: 'Bot A',
        white: 'Bot B',
        result: 'ONGOING',
        winner: null,
        sgf: 'B[00];W[01];B[02]',
      }),
      JSON.stringify({
        game: 2,
        black: 'Bot B',
        white: 'Bot A',
        result: 'DRAW',
        winner: null,
        sgf: '',
      }),
    ].join('\n');

    await cdp.eval(`
      document.getElementById('tab-jsonl').click();
      document.getElementById('jsonl-input').value = ${JSON.stringify(jsonl)};
      document.getElementById('btn-load-jsonl').click();
    `);

    const loaded = await cdp.eval(`
      return {
        sectionHidden: document.getElementById('jsonl-games-section').hidden,
        options: document.querySelectorAll('.game-option').length,
        black: document.getElementById('black-name').textContent,
        white: document.getElementById('white-name').textContent,
        stones: document.querySelectorAll('#layer-stones .stone').length,
      };
    `);
    assert.deepEqual(loaded, {
      sectionHidden: false,
      options: 2,
      black: 'Bot A',
      white: 'Bot B',
      stones: 3,
    });

    await cdp.eval(`document.querySelector('.game-option[data-game-index="1"]').click()`);
    const game2 = await cdp.eval(`
      return {
        black: document.getElementById('black-name').textContent,
        status: document.getElementById('status-badge').textContent,
        stones: document.querySelectorAll('#layer-stones .stone').length,
      };
    `);
    assert.deepEqual(game2, { black: 'Bot B', status: 'DRAW', stones: 0 });

    await cdp.eval(`
      document.getElementById('jsonl-input').value = '{not json}';
      document.getElementById('btn-load-jsonl').click();
    `);
    assert.match(
      await cdp.eval(`return document.getElementById('jsonl-error').textContent`),
      /line 1/i,
    );

    await cdp.eval(`document.getElementById('btn-clear-jsonl').click()`);
    assert.equal(await cdp.eval(`return document.getElementById('jsonl-games-section').hidden`), true);
    assert.equal(await cdp.eval(`return document.querySelectorAll('#layer-stones .stone').length`), 29);
  });

  it('has no horizontal overflow on a 390x844 mobile viewport', async () => {
    await cdp.eval(`document.getElementById('tab-sgf').click()`);
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await delay(100);
    for (const tabId of ['tab-sgf', 'tab-jsonl']) {
      await cdp.eval(`document.getElementById('${tabId}').click()`);
      await delay(50);
      const metrics = await cdp.eval(`
        return {
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
          boardWidth: document.getElementById('board-svg').getBoundingClientRect().width,
        };
      `);
      assert.ok(
        metrics.scrollWidth <= metrics.innerWidth,
        `mobile overflow on ${tabId}: scrollWidth=${metrics.scrollWidth} > innerWidth=${metrics.innerWidth}`,
      );
      assert.ok(metrics.boardWidth >= 300, `board too narrow on mobile: ${metrics.boardWidth}`);
    }
    await cdp.eval(`document.getElementById('tab-sgf').click()`);

    if (process.env.SCREENSHOT_DIR) {
      await cdp.screenshot(path.join(process.env.SCREENSHOT_DIR, 'mobile-final.png'));
    }
  });

  it('recorded zero console errors, page exceptions, or failed local requests', () => {
    assert.deepEqual(consoleErrors, []);
    assert.deepEqual(pageErrors, []);
    assert.deepEqual(failedRequests, []);
  });
});
