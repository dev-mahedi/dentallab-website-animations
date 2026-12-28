// Screenshots and MP4 export. Needs Google Chrome and ffmpeg; no npm packages.
//   node tools/capture.mjs animations/x.html --shots 0,1.5,3 --out dir     PNG at each second
//   node tools/capture.mjs animations/x.html --mp4 out.mp4 [--fps 30]      whole loop as video
//   options: --size 1920x1080
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, basename } from 'node:path';
import { pathToFileURL } from 'node:url';

const [file, ...rest] = process.argv.slice(2);
const opt = {}; for (let i = 0; i < rest.length; i += 2) opt[rest[i].slice(2)] = rest[i + 1];
const [W, H] = (opt.size || '1920x1080').split('x').map(Number), fps = +(opt.fps || 30);
// At most three captures run at once on this computer; the rest wait their turn.
const slots = join(tmpdir(), 'dl-slots'); mkdirSync(slots, { recursive: true });
const alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
let slot; while (!slot) {
  for (let i = 0; i < 3 && !slot; i++) { const f = join(slots, i + '.pid');
    try { writeFileSync(f, String(process.pid), { flag: 'wx' }); slot = f; } catch { try { const pid = +readFileSync(f, 'utf8'); if (pid && !alive(pid)) rmSync(f, { force: true }); } catch {} } }
  if (!slot) await new Promise(r => setTimeout(r, 300));
}
const dir = mkdtempSync(join(tmpdir(), 'dl-capture-'));
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--hide-scrollbars', '--no-first-run', '--allow-file-access-from-files', `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore' });
let code = 0;
// If this script is stopped early, take its browser with it.
for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(s, () => { chrome.kill('SIGKILL'); rmSync(slot, { force: true }); process.exit(1); });
try {
  const portFile = join(dir, 'DevToolsActivePort');
  for (let i = 0; i < 100 && !existsSync(portFile); i++) await new Promise(r => setTimeout(r, 100));
  const port = readFileSync(portFile, 'utf8').split('\n')[0];
  const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(p => p.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
  let id = 0; const wait = new Map(), errors = [];
  ws.onmessage = e => { const m = JSON.parse(e.data);
    if (m.id) { const w = wait.get(m.id); wait.delete(m.id); m.error ? w[1](new Error(m.error.message)) : w[0](m.result); }
    else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push('console: ' + m.params.args.map(a => a.value || a.description).join(' '));
    else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errors.push('log: ' + m.params.entry.text + ' ' + (m.params.entry.url || '')); };
  const cdp = (method, params = {}) => new Promise((a, b) => { wait.set(++id, [a, b]); ws.send(JSON.stringify({ id, method, params })); });
  const js = async expression => { const r = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
  await cdp('Runtime.enable'); await cdp('Log.enable'); await cdp('Page.enable');
  await cdp('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await cdp('Page.navigate', { url: pathToFileURL(resolve(file)).href + '?capture' });
  let ready = false; for (let i = 0; i < 150 && !ready; i++) { await new Promise(r => setTimeout(r, 100)); ready = await js('!!(window.__stage && window.__stage.ready)').catch(() => false); }
  if (!ready) throw new Error('Page never became ready. ' + errors.join('\n'));
  const shot = async (t, fmt) => { await js(`(__stage.seek(${t}), new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))))`); return Buffer.from((await cdp('Page.captureScreenshot', fmt === 'jpeg' ? { format: 'jpeg', quality: 95 } : { format: 'png' })).data, 'base64'); };
  const duration = await js('__stage.duration'), name = basename(file, '.html');
  if (opt.mp4) {
    const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-r', String(fps), '-i', '-', '-c:v', 'libx264', '-crf', '17', '-vf', 'scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p', '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart', opt.mp4], { stdio: ['pipe', 'inherit', 'inherit'] });
    const n = Math.round(duration * fps);
    for (let i = 0; i < n; i++) if (!ff.stdin.write(await shot(i / fps, 'jpeg'))) await new Promise(r => ff.stdin.once('drain', r));
    ff.stdin.end(); await new Promise(r => ff.on('close', r)); console.log(`${opt.mp4}: ${n} frames, ${duration}s`);
  } else {
    const times = (opt.shots || Array.from({ length: 8 }, (_, i) => (duration * (i + .5) / 8).toFixed(2)).join(',')).split(',').map(Number), out = opt.out || '.';
    mkdirSync(out, { recursive: true });
    for (const [i, t] of times.entries()) writeFileSync(join(out, `${name}-${String(i).padStart(2, '0')}.png`), await shot(t));
    if (times.length > 1) { const cols = Math.min(4, times.length); spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', join(out, `${name}-%02d.png`), '-vf', `scale=720:-2,tile=${cols}x${Math.ceil(times.length / cols)}:padding=6:color=black`, '-frames:v', '1', join(out, `${name}-sheet.png`)]); }
    console.log(`${name}: ${duration}s, shots at ${times.join(', ')} -> ${out}`);
  }
  if (errors.length) { console.log('PAGE ERRORS:\n' + [...new Set(errors)].join('\n')); code = 2; }
} catch (e) { console.error(e.message); code = 1; } finally {
  chrome.kill(); await new Promise(r => chrome.exitCode !== null ? r() : chrome.on('close', r)); rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); rmSync(slot, { force: true });
}
process.exit(code);
