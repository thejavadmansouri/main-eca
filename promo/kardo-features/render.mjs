// Renders scenes.html frame-by-frame with headless Chrome (CDP) and encodes it with ffmpeg.
// Usage: node render.mjs [--fps 30] [--preview 12,30,50]   (preview writes PNG stills only)
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : def; };
const FPS = Number(opt('fps', 30));
const preview = opt('preview', null);
const outDir = join(here, 'out');
mkdirSync(outDir, { recursive: true });

const browsers = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
];
const browserPath = process.env.CHROME_PATH || browsers.find(existsSync);
if (!browserPath) throw new Error('Chrome/Edge not found; set CHROME_PATH');

const port = 9300 + Math.floor(Math.random() * 500);
const profile = join(tmpdir(), `kardo-render-${port}`);
const chrome = spawn(browserPath, [
  '--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`,
  '--allow-file-access-from-files', '--hide-scrollbars', '--force-device-scale-factor=1',
  '--window-size=1920,1080', '--no-first-run', '--no-default-browser-check', 'about:blank',
], { stdio: 'ignore' });

async function getTarget() {
  for (let i = 0; i < 50; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      const page = list.find(t => t.type === 'page');
      if (page) return page.webSocketDebuggerUrl;
    } catch { /* not up yet */ }
    await new Promise(r => setTimeout(r, 200));
  }
  throw new Error('Could not connect to headless browser');
}

const ws = new WebSocket(await getTarget());
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let seq = 0; const pending = new Map();
ws.onmessage = ev => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    const { res, rej } = pending.get(msg.id); pending.delete(msg.id);
    msg.error ? rej(new Error(msg.error.message)) : res(msg.result);
  }
};
const send = (method, params = {}) => new Promise((res, rej) => {
  const id = ++seq; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params }));
});
const evaluate = async expr => (await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result.value;

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: pathToFileURL(join(here, 'scenes.html')).href });
for (let i = 0; i < 100 && (await evaluate('document.readyState')) !== 'complete'; i++) await new Promise(r => setTimeout(r, 100));
await evaluate('document.fonts.ready.then(() => document.fonts.size)');
const fontOk = await evaluate(`document.fonts.check('700 40px Vazirmatn', 'کاردو')`);
if (!fontOk) console.warn('Warning: Vazirmatn not loaded, falling back to system font');
const DURATION = await evaluate('window.DURATION');

async function shot(t, format = 'jpeg') {
  await evaluate(`window.render(${t}); new Promise(r => requestAnimationFrame(() => r(1)))`);
  const { data } = await send('Page.captureScreenshot', { format, quality: format === 'jpeg' ? 95 : undefined, captureBeyondViewport: false });
  return Buffer.from(data, 'base64');
}

try {
  if (args.includes('--check')) {
    // Layout sanity check: report visible elements that leave the 1920x1080 frame or overflow their box.
    for (const t of [4, 11, 19, 27, 35, 43, 50, 58, 65, 71]) {
      const issues = await evaluate(`(() => { window.render(${t}); const out = [];
        for (const el of document.querySelectorAll('.scene[style*="block"] *')) {
          const r = el.getBoundingClientRect(); if (!r.width || getComputedStyle(el).opacity === '0') continue;
          if (r.left < -2 || r.top < -2 || r.right > 1922 || r.bottom > 1082) out.push('offscreen ' + el.tagName + '.' + el.className + ' ' + (el.textContent||'').trim().slice(0,30) + ' ' + [r.left,r.top,r.right,r.bottom].map(Math.round));
          if (el.children.length === 0 && el.scrollWidth > el.clientWidth + 2 && getComputedStyle(el).overflow !== 'visible') out.push('overflow ' + el.tagName + ' ' + (el.textContent||'').trim().slice(0,30));
        }
        const lines = [...document.querySelectorAll('.scene[style*="block"] h2, .scene[style*="block"] .bullets li, .scene[style*="block"] .toast b')].filter(e => e.getBoundingClientRect().height > parseFloat(getComputedStyle(e).fontSize) * 2.4 && e.tagName !== 'H2').map(e => 'wraps ' + e.textContent.trim().slice(0,30));
        return [...new Set(out.concat(lines))].slice(0, 12); })()`);
      console.log(`t=${t}s`, issues.length ? '\n  ' + issues.join('\n  ') : 'ok');
    }
  } else if (preview) {
    for (const t of preview.split(',').map(Number)) {
      const file = join(outDir, `preview-${String(t).replace('.', '_')}s.png`);
      writeFileSync(file, await shot(t, 'png'));
      console.log('wrote', file);
    }
  } else {
    const total = Math.round(DURATION * FPS);
    const output = join(outDir, 'kardo-features-1920x1080.mp4');
    const ff = spawn(process.env.FFMPEG || 'ffmpeg', [
      '-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
      '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', output,
    ], { stdio: ['pipe', 'inherit', 'inherit'] });
    const done = new Promise((res, rej) => ff.on('close', c => (c === 0 ? res() : rej(new Error(`ffmpeg exited ${c}`)))));
    const started = Date.now();
    for (let f = 0; f < total; f++) {
      const buf = await shot(f / FPS);
      if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));
      if (f % FPS === 0) process.stdout.write(`\r${Math.round((f / total) * 100)}%  (${f}/${total} frames, ${((Date.now() - started) / 1000).toFixed(0)}s)`);
    }
    ff.stdin.end();
    await done;
    console.log(`\nwrote ${output}`);
  }
} finally {
  ws.close();
  chrome.kill();
}
