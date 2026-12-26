// Headless Edge (or Chrome) over the DevTools protocol, with no extra packages.
// Shared by scripts/capture-screens.mjs and scripts/export-part-svgs.mjs.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const APP = process.env.APP_URL ?? 'http://localhost:5173/';
const PORT = 9333;
const BROWSERS = [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
];

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** One browser tab: send protocol commands and run code in the page. */
export class BrowserPage {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    ws.addEventListener('message', (m) => {
      const msg = JSON.parse(m.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }
  /** Runs `fn(...args)` in the page (args must be JSON) and returns its JSON result. */
  async eval(fn, ...args) {
    const expression = typeof fn === 'string' ? fn : `(${fn})(...${JSON.stringify(args)})`;
    const r = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  }
  async waitFor(expr, ms = 10000) {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      if (await this.eval(`!!(${expr})`)) return;
      await sleep(50);
    }
    const where = await this.eval('location.href + " (" + document.readyState + ")"').catch((e) => e.message);
    throw new Error(`timed out waiting for: ${expr} — page is at ${where}`);
  }
  /** Opens the simulator (npm run dev must be running). */
  async goto(url = `${APP}?start`) {
    await this.send('Page.navigate', { url });
    await this.waitFor(`location.href.startsWith(${JSON.stringify(url)}) && document.readyState === 'complete'`);
  }
}

/** Starts a headless browser with one tab of the given size. Returns { page, close }. */
export async function launch({ width = 1920, height = 1080, PageClass = BrowserPage, args = [] } = {}) {
  const exe = BROWSERS.find((b) => existsSync(b));
  if (!exe) throw new Error('Edge or Chrome not found');
  try { await fetch(`http://127.0.0.1:${PORT}/json/version`); throw new Error(`port ${PORT} is already in use (a browser left over from an earlier run?)`); } catch (e) { if (e.message.startsWith('port')) throw e; }
  const profile = mkdtempSync(join(tmpdir(), 'uno-capture-'));
  const proc = spawn(exe, [
    '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', '--mute-audio',
    `--window-size=${width},${height}`, '--force-device-scale-factor=1', ...args, 'about:blank',
  ], { stdio: 'ignore' });
  let target;
  for (let i = 0; i < 100 && !target; i++) {
    await sleep(100);
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      target = list.find((t) => t.type === 'page');
    } catch {}
  }
  if (!target) throw new Error('browser did not start');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  const page = new PageClass(ws);
  await page.send('Page.enable');
  await page.send('Runtime.enable');
  // The simulator asks for sign-in; these scripts only need the screen, so give them stand-in marks
  // (a teacher's, so Teaching mode opens too).
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.getItem('sb-gmuacowremmxuhagoogu-auth-token') ?? localStorage.setItem('sb-gmuacowremmxuhagoogu-auth-token', '{}'); localStorage.setItem('uno-setup-done', '1'); localStorage.setItem('uno-teacher', '1'); localStorage.setItem('uno-simulator', '1')` });
  await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  const close = async () => {
    // Killing the launcher process can leave Edge running on Windows, so ask the browser to quit.
    try {
      const v = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json();
      const bws = new WebSocket(v.webSocketDebuggerUrl);
      await new Promise((r, j) => { bws.onopen = r; bws.onerror = j; });
      bws.send(JSON.stringify({ id: 1, method: 'Browser.close' }));
      await sleep(800);
    } catch {}
    ws.close();
    proc.kill();
    await sleep(500);
    try { rmSync(profile, { recursive: true, force: true }); } catch {}
  };
  return { page, close };
}
