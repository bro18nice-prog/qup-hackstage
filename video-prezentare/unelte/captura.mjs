// Capturează film.html?rec cadru cu cadru (25 fps, 1920x1080) și adaugă sunetul (vocea + efectele) din qupFilm.cues.
// node captura.mjs <url film.html?rec> <iesire.mp4> <ffmpeg> <folder web>
import puppeteer from 'puppeteer-core';
import { spawn, execFileSync } from 'node:child_process';
import path from 'node:path';

const [url, out, ffmpeg, webDir] = process.argv.slice(2);
const FPS = 25;
const browser = await puppeteer.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true, args: ['--hide-scrollbars', '--force-device-scale-factor=1'],
});
const page = await browser.newPage();
await page.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 1 });
await page.goto(url, { waitUntil: 'networkidle0' });
await page.waitForFunction('window.qupFilm?.ready');
await page.evaluate(() => document.fonts.ready);
await new Promise(r => setTimeout(r, 800));
const { T, cues } = await page.evaluate(() => ({ T: window.qupFilm.T, cues: window.qupFilm.cues }));
const n = Math.ceil(T / 1000 * FPS);
const mut = out.replace(/\.mp4$/, '.mut.mp4');

const ff = spawn(ffmpeg, ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
  '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-preset', 'medium', '-movflags', '+faststart', mut], { stdio: ['pipe', 'inherit', 'inherit'] });
for (let i = 0; i < n; i++) {
  await page.evaluate(ms => window.qupFilm.seek(ms), i * 1000 / FPS);
  const buf = await page.screenshot({ type: 'jpeg', quality: 92 });
  if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));
  if (i % 250 === 0) console.log(`cadrul ${i}/${n}`);
}
ff.stdin.end();
await new Promise(r => ff.on('close', r));
await browser.close();

if (!cues.length) { execFileSync(ffmpeg, ['-y', '-loglevel', 'error', '-i', mut, '-c', 'copy', out]); console.log('gata (fără sunet)', out); process.exit(0); }

// Sunetul: fiecare cue întârziat la timpul lui, apoi amestecat
const args = ['-y', '-loglevel', 'error', '-i', mut];
const parts = [];
cues.forEach((c, i) => {
  if (c.loop) args.push('-stream_loop', '-1');
  args.push('-i', path.join(webDir, c.src));
  const d = Math.round(c.t);
  let f = `[${i + 1}:a]aformat=sample_rates=44100:channel_layouts=stereo,volume=${c.vol}`;
  if (c.loop) f += `,atrim=0:${(c.end - c.t) / 1000},afade=t=in:d=1,afade=t=out:st=${(c.end - c.t) / 1000 - 1.5}:d=1.5`;
  f += `,adelay=${d}|${d}[a${i}]`;
  parts.push(f);
});
const mix = parts.join(';') + ';' + cues.map((_, i) => `[a${i}]`).join('') + `amix=inputs=${cues.length}:normalize=0:dropout_transition=0,alimiter=limit=0.95,atrim=0:${T / 1000}[aout]`;
args.push('-filter_complex', mix, '-map', '0:v', '-map', '[aout]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', out);
execFileSync(ffmpeg, args, { stdio: 'inherit' });
console.log('gata', out);
