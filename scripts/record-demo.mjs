import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Run a development server first: bun run dev -- --port 4173 --strictPort
// Requires Playwright Chromium and ffmpeg. No downloaded footage or music.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const raw = path.join(root, 'artifacts/demo-recording');
const frames = path.join(raw, 'frames');
const output = path.join(root, 'docs/demo');
const baseURL = process.env.DEADLINE_URL || 'http://127.0.0.1:4173';
const preview = process.argv.includes('--preview');
const encodeOnly = process.argv.includes('--encode-only');
const fps = 30;
const duration = 24;

await Promise.all([mkdir(frames, { recursive: true }), mkdir(output, { recursive: true })]);

function command(name, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(name, args, { cwd: root, stdio: 'inherit' });
    child.on('error', reject);
    child.on('close', code => code === 0 ? resolve() : reject(new Error(`${name} exited ${code}`)));
  });
}

async function synthesizeMusic() {
  // Original 120 BPM E-minor arcade score: kick, snare, hats, bass and arpeggio.
  const rate = 44100;
  const count = rate * duration;
  const wav = Buffer.alloc(44 + count * 4);
  wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(2, 22);
  wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 4, 28);
  wav.writeUInt16LE(4, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(count * 4, 40);
  const note = midi => 440 * 2 ** ((midi - 69) / 12);
  const roots = [40, 40, 43, 38, 36, 36, 38];
  const arp = [0, 7, 12, 15, 12, 7, 19, 7];
  let seed = 90210;
  for (let i = 0; i < count; i++) {
    const t = i / rate;
    const beat = t * 2;
    const beatIndex = Math.floor(beat);
    const kickAge = (beat % 1) / 2;
    const snareAge = ((beat + 1) % 2) / 2;
    const hatAge = (beat * 2 % 1) / 4;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = seed / 2147483648 - 1;
    const kick = Math.sin(2 * Math.PI * (47 * kickAge + 6 * (1 - Math.exp(-kickAge * 35)))) * Math.exp(-kickAge * 15) * .7;
    const snare = (noise * .8 + Math.sin(2 * Math.PI * 175 * snareAge) * .2) * Math.exp(-snareAge * 25) * .26;
    const hat = noise * Math.exp(-hatAge * 85) * .08;
    const rootNote = roots[Math.min(roots.length - 1, Math.floor(t / 4))];
    const bassAge = (beat * 2 % 1) / 4;
    const bassHz = note(rootNote + (beatIndex % 4 === 3 ? 7 : 0));
    const bass = (Math.sin(2 * Math.PI * bassHz * t) + .24 * Math.sin(2 * Math.PI * bassHz * 2 * t)) * Math.exp(-bassAge * 8) * .22;
    const arpStep = Math.floor(beat * 2);
    const arpHz = note(rootNote + 24 + arp[arpStep % arp.length]);
    const lead = (Math.sin(2 * Math.PI * arpHz * t) + .16 * Math.sin(2 * Math.PI * arpHz * 3 * t)) * Math.exp(-bassAge * 14) * .12;
    const fade = Math.min(1, t / .25, (duration - t) / 1.1);
    for (let channel = 0; channel < 2; channel++) {
      const stereoLead = lead * (channel === arpStep % 2 ? 1 : .6);
      const sample = Math.tanh((kick + snare + hat + bass + stereoLead) * .85) * fade;
      wav.writeInt16LE(Math.round(sample * 29000), 44 + i * 4 + channel * 2);
    }
  }
  await writeFile(path.join(raw, 'original-score.wav'), wav);
}

if (!encodeOnly) {
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  // Advance the real animation loop by exactly 1/30 second per captured frame.
  // Rendering speed therefore cannot produce dropped frames or long freezes.
  await page.addInitScript(() => {
    let now = 1000;
    let nextId = 1;
    let callbacks = new Map();
    window.requestAnimationFrame = callback => { const id = nextId++; callbacks.set(id, callback); return id; };
    window.cancelAnimationFrame = id => callbacks.delete(id);
    Object.defineProperty(performance, 'now', { value: () => now });
    window.__demoStep = () => {
      now += 1000 / 30;
      const current = callbacks; callbacks = new Map();
      for (const callback of current.values()) callback(now);
    };
    // Keep the capture matte outside the stage; native fullscreen would hide it.
    Element.prototype.requestFullscreen = async () => {};
  });

  try {
    await page.goto(`${baseURL}/?debug=1&time=19:30`);
    await page.getByRole('button', { name: 'Start run' }).waitFor();
    await page.waitForFunction(() => Boolean(window.__deadline) && !document.querySelector('[data-action="start"]').disabled);
    await page.evaluate(() => document.fonts.ready);
    await page.addStyleTag({ content: `
      .shell { position: absolute; top: 240px; height: 1440px !important; }
      .driving-hint, .stage-label { display: none !important; }
      *, *::before, *::after { animation: none !important; transition: none !important; }
      .demo-header, .demo-footer { position: absolute; left: 0; width: 1080px; z-index: 100; pointer-events: none; background: #0a1014; color: #f0eee0; }
      .demo-header { top: 0; height: 240px; padding: 42px 64px 0; border-bottom: 3px solid #c6f564; }
      .demo-kicker { color: #c6f564; font: 500 22px/1.4 var(--mono); letter-spacing: .16em; }
      .demo-title { font: italic 800 132px/.95 var(--display); letter-spacing: -.02em; margin-top: 8px; }
      .demo-stamp { position: absolute; top: 62px; right: 64px; color: #8faaa7; font: 500 18px/1.6 var(--mono); text-align: right; }
      .demo-footer { top: 1680px; height: 240px; padding: 28px 64px; border-top: 1px solid #3d514e; }
      .demo-label { color: #c6f564; font: 500 20px/1.3 var(--mono); letter-spacing: .12em; }
      .demo-caption { font: 800 68px/1.1 var(--display); margin: 10px 0 5px; letter-spacing: .025em; }
      .demo-detail { font: 400 25px/1.45 var(--sans); color: #afc3bf; }
      .demo-progress { position: absolute; bottom: 0; left: 0; height: 5px; background: #c6f564; }
    ` });
    await page.evaluate(() => {
      document.body.insertAdjacentHTML('beforeend', `
        <div class="demo-header"><div class="demo-kicker">COPPERLINE CITY / SURVIVAL RACER</div><div class="demo-title">DEADLINE<span style="color:#c6f564">.</span></div><div class="demo-stamp">REAL<br>GAMEPLAY</div></div>
        <div class="demo-footer"><div class="demo-label"></div><div class="demo-caption"></div><div class="demo-detail"></div><div class="demo-progress"></div></div>
      `);
      const { sim, renderer } = window.__deadline;
      const update = sim.update.bind(sim);
      window.__demoDriver = { waypoints: [], fire: false, speed: .62 };
      sim.update = (dt, original) => {
        const driver = window.__demoDriver;
        const target = driver.waypoints[0];
        let drive = { x: 0, z: 0 };
        if (target) {
          const dx = target.x - sim.player.x, dz = target.z - sim.player.z;
          const distance = Math.hypot(dx, dz);
          if (distance < 2.5) driver.waypoints.shift();
          else drive = { x: dx / distance * driver.speed, z: dz / distance * driver.speed };
        }
        update(dt, { ...original, drive, fire: driver.fire, boost: driver.boost || false, drift: false, aim: null });
      };
      renderer.resize();
    });
    await page.getByRole('button', { name: 'Start run' }).click();
    await page.evaluate(() => window.__demoStep());
    // ResizeObserver has now seen the final stage dimensions.
    await page.evaluate(() => {
      const { renderer } = window.__deadline;
      renderer.resize();
      renderer.camera.left = -28.5; renderer.camera.right = 28.5;
      renderer.camera.top = 38; renderer.camera.bottom = -38;
      renderer.camera.updateProjectionMatrix();
    });

    const scenes = [
      { id: 'chase', seconds: 4, label: '01 / THE GETAWAY', title: 'DRIVE. FIRE. STAY ALIVE.', detail: 'A muscle car. A roof gun. A city on your tail.', hours: 19.5,
        x: -10, z: 0, heading: Math.PI / 2, speed: .62, fire: true,
        waypoints: [{ x: 52, z: 0 }, { x: 52, z: -52 }] },
      { id: 'wave-02', seconds: 4, label: '02 / ESCALATING PURSUIT', title: 'THEY BRING INTERCEPTORS.', detail: 'Clear a wave. Upgrade your ride. Go again.', hours: 19.5,
        x: 0, z: 0, heading: Math.PI / 2, speed: .42, fire: true,
        waypoints: [{ x: 45, z: 0 }] },
      { id: 'coast', seconds: 8, label: '03 / THE COAST BY DAY', title: 'TAKE THE SCENIC ESCAPE.', detail: 'Moving surf, fishing boats and the lighthouse.', hours: 12,
        x: 146, z: -10, heading: Math.PI, speed: .5, fire: false,
        waypoints: [{ x: 146, z: -102 }] },
      { id: 'night', seconds: 8, label: '04 / COPPERLINE AFTER DARK', title: 'THE CITY NEVER LETS GO.', detail: 'Play it locally · github.com/mainkunalhu/deadline-getaway', hours: 0,
        x: -52, z: 15, heading: Math.PI, speed: .64, fire: true,
        waypoints: [{ x: -52, z: -52 }, { x: 0, z: -52 }] },
    ];

    let frame = 0;
    const evidence = [];
    for (const scene of scenes) {
      if (scene.id === 'wave-02') {
        const clear = await page.evaluate(() => {
          const { sim } = window.__deadline;
          // Complete the opening response through real aiming, bullets and collisions.
          // Extra armor is used only during this unrecorded transition setup.
          sim.player.health = 10000;
          window.__demoDriver = { waypoints: [], speed: 0, fire: true };
          for (let i = 0; i < 7200 && sim.phase === 'playing'; i++) {
            if (i % 600 === 0) sim.ammo = sim.maxAmmo;
            sim.update(1 / 60, {});
          }
          sim.drainEvents();
          window.__demoStep();
          return { phase: sim.phase, kills: sim.waveKills };
        });
        if (clear.phase !== 'upgrade' || clear.kills !== 3) throw new Error(`Opening wave did not clear: ${JSON.stringify(clear)}`);
        await page.locator('[data-upgrade="gun"]').click();
      }

      await page.evaluate(scene => {
        const { sim, renderer } = window.__deadline;
        renderer.setTimeOfDay(scene.hours);
        const halfHeight = scene.id === 'coast' ? 56 : 38;
        renderer.camera.left = -halfHeight * .75; renderer.camera.right = halfHeight * .75;
        renderer.camera.top = halfHeight; renderer.camera.bottom = -halfHeight;
        renderer.camera.updateProjectionMatrix();
        Object.assign(sim.player, { x: scene.x, z: scene.z, vx: 0, vz: 0, heading: scene.heading, health: sim.player.maxHealth });
        renderer.focus.set(scene.x, 0, scene.z);
        sim.fuel = 100; sim.ammo = sim.maxAmmo; sim.nitro = 100;
        window.__demoDriver = { waypoints: structuredClone(scene.waypoints), speed: scene.speed, fire: scene.fire };
        if (scene.id === 'chase' || scene.id === 'night') {
          sim.enemies = [];
          for (let i = 0; i < 3; i++) sim.spawnEnemy();
          const placements = scene.id === 'chase'
            ? [{ x: -29, z: 0 }, { x: -43, z: 0 }, { x: 0, z: -25 }]
            : [{ x: -52, z: 37 }, { x: -52, z: -11 }, { x: -32, z: 0 }];
          sim.enemies.forEach((enemy, i) => Object.assign(enemy, { ...placements[i], vx: 0, vz: 0, path: [], pathTimer: 0 }));
          sim.waveIntroTimer = 0;
        }
        if (scene.id === 'coast') { sim.enemies = []; sim.spawnTimer = 999; sim.waveIntroTimer = 0; }
        else sim.spawnTimer = scene.id === 'wave-02' ? .4 : 1.9;
        document.querySelector('.demo-label').textContent = scene.label;
        document.querySelector('.demo-caption').textContent = scene.title;
        document.querySelector('.demo-detail').textContent = scene.detail;
        window.__demoStep();
      }, scene);

      const total = preview ? 2 : scene.seconds * fps;
      for (let shotFrame = 0; shotFrame < total; shotFrame++) {
        await page.evaluate(progress => {
          document.querySelector('.demo-progress').style.width = `${progress * 100}%`;
          window.__demoStep();
        }, frame / (duration * fps));
        const filename = preview ? `${scene.id}-preview.jpg` : `${String(frame).padStart(5, '0')}.jpg`;
        await page.screenshot({ path: path.join(preview ? raw : frames, filename), type: 'jpeg', quality: 95 });
        frame++;
      }
      evidence.push(await page.evaluate(id => {
        const { sim } = window.__deadline;
        return { shot: id, phase: sim.phase, wave: sim.wave, kills: sim.kills, ammo: sim.ammo, player: { x: sim.player.x, z: sim.player.z }, enemies: sim.enemies.length };
      }, scene.id));
      console.log(`Captured ${scene.id}: ${total} frames`);
    }
    if (errors.length) throw new Error(errors.join('\n'));
    await writeFile(path.join(raw, preview ? 'preview-evidence.json' : 'capture-evidence.json'), JSON.stringify({ fps, duration, frames: frame, errors, shots: evidence }, null, 2));
  } finally {
    await browser.close();
  }
}

if (!preview) {
  await synthesizeMusic();
  const video = path.join(output, 'deadline-social-vertical.mp4');
  await command('ffmpeg', ['-hide_banner', '-loglevel', 'warning', '-y', '-framerate', String(fps), '-i', path.join(frames, '%05d.jpg'), '-i', path.join(raw, 'original-score.wav'),
    '-t', String(duration), '-c:v', 'libx264', '-preset', 'medium', '-crf', '21', '-maxrate', '8M', '-bufsize', '16M', '-pix_fmt', 'yuv420p',
    '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-af', 'loudnorm=I=-16:TP=-1.5:LRA=9', '-movflags', '+faststart', video]);
  await command('ffmpeg', ['-hide_banner', '-loglevel', 'warning', '-y', '-ss', '1', '-i', video, '-frames:v', '1', '-q:v', '2', '-update', '1', path.join(output, 'poster.jpg')]);
  await command('ffmpeg', ['-hide_banner', '-loglevel', 'warning', '-y', '-i', video, '-filter_complex',
    '[0:v]split=5[a][b][c][d][e];[a]trim=0:2.5,setpts=PTS-STARTPTS[a0];[b]trim=4:6,setpts=PTS-STARTPTS[b0];[c]trim=9:11,setpts=PTS-STARTPTS[c0];[d]trim=13:15.5,setpts=PTS-STARTPTS[d0];[e]trim=16:20,setpts=PTS-STARTPTS[e0];[a0][b0][c0][d0][e0]concat=n=5:v=1:a=0,fps=6,scale=324:576:flags=lanczos,split[p0][p1];[p0]palettegen=max_colors=96:stats_mode=diff[p];[p1][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle',
    '-loop', '0', path.join(output, 'deadline-preview.gif')]);
  console.log(`Social demo: ${video}`);
}
