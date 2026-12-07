import { chromium } from '@playwright/test';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Start Vite first: bun run dev -- --port 4173 --strictPort
// Requires Playwright Chromium, ffmpeg and ffprobe. The export has no audio track.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const raw = path.join(root, 'artifacts/demo-gameplay');
const frames = path.join(raw, 'frames');
const output = path.join(root, 'docs/demo');
const baseURL = process.env.DEADLINE_URL || 'http://127.0.0.1:4173';
const preview = process.argv.includes('--preview');
const encodeOnly = process.argv.includes('--encode-only');
const fps = 30;
const viewport = { width: 1920, height: 1080 };
const runFile = promisify(execFile);

// A rehearsed keyboard take, including lane corrections, brief braking pauses,
// a brief drift, a boost and a return into the city from the waterfront.
// These are key holds, not world-space targets. The recorder never replaces the
// simulation's controls or changes positions, enemies, health or resources.
const gestures = [
  [1.5, 'wa'], [.3, 'a'], [.7, 'wa'], [.15, ''],
  [1.8, 'wd'], [.3, 'd'], [.3, 'wd'],
  [.3, 'ds'], [1.6, 'ds'], [.35, 'd'], [.7, 'ds'],
  [1.6, 'ds'], [.3, 'd'],
  [1.55, 'sa'], [.3, 'a'], [.6, 'sa'],
  [.25, 'wa'], [1.6, 'wa'], [.3, 'a'], [.2, ''],
  [1.6, 'wd'], [.3, 'd'], [.45, 'wd'],
  [1.6, 'wd'], [.35, 'd'], [.4, 'wd'], [.1, ''],
  [.15, 'wax'], [1.45, 'wa'], [.3, 'a'], [.6, 'wa'],
  [1.6, 'sa'], [.3, 'a'], [.6, 'sa'],
  [1.6, 'sa'], [.3, 'a'], [.6, 'sa'],
  [1.6, 'ds'], [.3, 'd'], [.6, 'ds'],
  [.4, 'ds!'], [1.2, 'ds'], [.3, 'd'], [.6, 'ds'],
  [.45, 'd'], [1.3, 'ds'], [.25, 'd'], [1.5, 'ds'], [.35, 'd'], [.5, 'ds'],
  [1.5, 'wd'], [.2, 'd'], [.7, 'wd'], [.5, 'wd'], [.75, 'wa'],
].map(([seconds, keys]) => ({ frames: Math.round(seconds * fps), keys: [...keys].map(key => key === '!' ? 'Shift' : key) }));

await Promise.all([mkdir(frames, { recursive: true }), mkdir(output, { recursive: true })]);

function command(name, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(name, args, { cwd: root, stdio: 'inherit' });
    child.on('error', reject);
    child.on('close', code => code === 0 ? resolve() : reject(new Error(`${name} exited ${code}`)));
  });
}

if (!encodeOnly) {
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--mute-audio'] });
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
  const errors = [];
  const samples = [];
  const inputs = [];
  const held = new Set();
  let frame = 0;
  let upgradeFrames = 0;
  let upgrades = 0;
  let stalledFrames = 0;
  let longestStall = 0;
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });

  await page.addInitScript(() => {
    // Advance the real game loop once per output frame, independent of how long
    // rendering and saving a screenshot take on this machine.
    let tick = 0;
    let nextId = 1;
    let callbacks = new Map();
    const animations = new WeakMap();
    window.requestAnimationFrame = callback => { const id = nextId++; callbacks.set(id, callback); return id; };
    window.cancelAnimationFrame = id => callbacks.delete(id);
    Object.defineProperty(performance, 'now', { value: () => 1000 + tick * 1000 / 30 });
    // Keep the browser at the requested capture size when Start requests fullscreen.
    Object.defineProperty(document, 'fullscreenEnabled', { get: () => false });
    localStorage.setItem('deadline.muted', 'true');
    window.__demoStep = () => {
      tick++;
      const now = performance.now();
      const current = callbacks;
      callbacks = new Map();
      for (const callback of current.values()) callback(now);
      // HUD and damage animations use the same clock as the recorded gameplay.
      for (const animation of document.getAnimations()) {
        if (!animations.has(animation)) { animations.set(animation, now); animation.pause(); }
        animation.currentTime = now - animations.get(animation);
      }
      const { sim } = window.__deadline;
      return {
        time: sim.time, phase: sim.phase, wave: sim.wave, kills: sim.kills,
        health: sim.player.health, fuel: sim.fuel, ammo: sim.ammo, nitro: sim.nitro,
        x: sim.player.x, z: sim.player.z, heading: sim.player.heading,
        speed: Math.hypot(sim.player.vx, sim.player.vz), distance: sim.distance,
        enemies: sim.enemies.length,
        enemyNear: sim.enemies.some(enemy => Math.hypot(enemy.x - sim.player.x, enemy.z - sim.player.z) < 42),
      };
    };
  });

  async function hold(keys) {
    const desired = new Set(keys);
    if (held.size === desired.size && [...held].every(key => desired.has(key))) return;
    for (const key of held) if (!desired.has(key)) { await page.keyboard.up(key); held.delete(key); }
    for (const key of desired) if (!held.has(key)) { await page.keyboard.down(key); held.add(key); }
    inputs.push({ frame, keys: [...held] });
  }

  async function capture() {
    const state = await page.evaluate(() => window.__demoStep());
    if (state.phase === 'gameover') throw new Error(`Run ended at frame ${frame}; rehearse the inputs before exporting.`);
    const driving = ['w', 'a', 's', 'd'].some(key => held.has(key));
    stalledFrames = state.phase === 'playing' && driving && state.speed < 2 ? stalledFrames + 1 : 0;
    longestStall = Math.max(longestStall, stalledFrames);
    if (frame % 15 === 0) samples.push({ frame, ...state });
    if (!preview || frame % (fps * 5) === 0) {
      const filename = preview ? `preview-${String(frame).padStart(5, '0')}.jpg` : `${String(frame).padStart(5, '0')}.jpg`;
      await page.screenshot({ path: path.join(preview ? raw : frames, filename), type: 'jpeg', quality: 95 });
    }
    frame++;
    if (frame % (fps * 5) === 0) console.log(`${preview ? 'Rehearsed' : 'Captured'} ${(frame / fps).toFixed(0)}s: wave ${state.wave}, ${state.kills} units down, armor ${Math.ceil(state.health)}`);
    return state;
  }

  try {
    await page.goto(`${baseURL}/?debug=1`);
    await page.getByRole('button', { name: 'Start run' }).waitFor();
    await page.waitForFunction(() => Boolean(window.__deadline) && !document.querySelector('[data-action="start"]').disabled, null, { polling: 50 });
    await page.evaluate(() => document.fonts.ready);
    await page.addStyleTag({ content: '.driving-hint { display: none !important; }' });
    await page.getByRole('button', { name: 'Start run' }).click();
    // Let ResizeObserver settle before recording, without advancing the game.
    const layout = await page.locator('.stage').boundingBox();
    if (!layout || layout.x !== 0 || layout.y !== 0 || layout.width !== viewport.width || layout.height !== viewport.height) {
      throw new Error(`The gameplay must fill the entire 16:9 frame: ${JSON.stringify(layout)}`);
    }
    let state = { phase: 'playing', enemyNear: false };
    for (const gesture of gestures) {
      for (let i = 0; i < gesture.frames; i++) {
        if (state.phase === 'upgrade') {
          await hold([]);
          // Leave the genuine upgrade screen visible long enough to read it.
          for (let j = 0; j < fps; j++) { state = await capture(); upgradeFrames++; }
          await page.keyboard.press('1');
          upgrades++;
        }
        await hold([...gesture.keys, ...(state.enemyNear ? ['Space'] : [])]);
        state = await capture();
      }
    }
    await hold([]);
    if (errors.length) throw new Error(errors.join('\n'));
    if (state.wave < 2 || state.kills < 3 || state.distance < 500) throw new Error('The take did not include enough driving and natural combat.');
    if (longestStall > fps * 1.25) throw new Error(`The car was stuck for ${(longestStall / fps).toFixed(2)}s; adjust the keyboard take.`);
    if (!samples.some(sample => sample.x > 136)) throw new Error('The take did not reach the waterfront.');
    await writeFile(path.join(raw, preview ? 'preview-evidence.json' : 'capture-evidence.json'), JSON.stringify({
      fps, viewport, duration: frame / fps, frames: frame, audio: false,
      errors, upgrades, upgradeFrames, longestStall: longestStall / fps, final: state, inputs, samples,
    }, null, 2));
    console.log(`Continuous take: ${(frame / fps).toFixed(2)}s, ${frame} frames, ${upgrades} natural upgrade choice(s).`);
  } finally {
    await browser.close();
  }
}

if (!preview) {
  const evidence = JSON.parse(await readFile(path.join(raw, 'capture-evidence.json'), 'utf8'));
  if (evidence.viewport.width !== viewport.width || evidence.viewport.height !== viewport.height || evidence.fps !== fps) {
    throw new Error('The saved frames do not match the landscape recording settings.');
  }
  const video = path.join(raw, 'deadline-gameplay.mp4');
  await command('ffmpeg', ['-hide_banner', '-loglevel', 'warning', '-y', '-framerate', String(fps), '-i', path.join(frames, '%05d.jpg'),
    '-frames:v', String(evidence.frames), '-an', '-map_metadata', '-1',
    '-vf', 'scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p,sidedata=mode=delete:type=ICC_PROFILE',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '21', '-maxrate', '5500k', '-bufsize', '11M', '-pix_fmt', 'yuv420p',
    '-color_range', 'tv', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-movflags', '+faststart', video]);
  const { stdout } = await runFile('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', video]);
  const probe = JSON.parse(stdout);
  const [stream] = probe.streams;
  if (probe.streams.length !== 1 || stream.codec_type !== 'video' || stream.width !== viewport.width || stream.height !== viewport.height || stream.r_frame_rate !== `${fps}/1` || Number(stream.nb_frames) !== evidence.frames || stream.pix_fmt !== 'yuv420p' || stream.color_range !== 'tv') {
    throw new Error('Export validation failed: expected one 1920×1080, 30 fps video stream and no audio.');
  }
  await writeFile(path.join(raw, 'export-evidence.json'), JSON.stringify(probe, null, 2));
  await command('ffmpeg', ['-hide_banner', '-loglevel', 'warning', '-y', '-ss', '5', '-i', video, '-frames:v', '1', '-q:v', '2', '-update', '1', path.join(raw, 'poster.jpg')]);
  await command('ffmpeg', ['-hide_banner', '-loglevel', 'warning', '-y', '-ss', '2', '-t', '10', '-i', video, '-filter_complex',
    'fps=8,scale=640:360:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle',
    '-loop', '0', path.join(raw, 'deadline-preview.gif')]);
  for (const filename of ['deadline-gameplay.mp4', 'deadline-preview.gif', 'poster.jpg']) {
    await rename(path.join(raw, filename), path.join(output, filename));
  }
  console.log(`Silent 16:9 gameplay: ${path.join(output, 'deadline-gameplay.mp4')}`);
}
