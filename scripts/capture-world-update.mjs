import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = path.join(root, 'artifacts/world-update');
const baseURL = process.env.DEADLINE_URL || 'http://127.0.0.1:4173';
const errors = [];
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });

try {
  await mkdir(output, { recursive: true });
  const views = [
    { name: 'city-edge-1920', x: -149, z: -85, hours: 15, width: 1920, height: 1080 },
    { name: 'coast-1920', x: 152, z: 0, hours: 15, width: 1920, height: 1080 },
    { name: 'lighthouse-day-1920', x: 147, z: -70, hours: 12, width: 1920, height: 1080 },
    { name: 'lighthouse-night-1920', x: 147, z: -70, hours: 0, width: 1920, height: 1080 },
    { name: 'coast-2560', x: 152, z: -22, hours: 15, width: 2560, height: 1440 },
    { name: 'lighthouse-night-2560', x: 147, z: -70, hours: 0, width: 2560, height: 1440 },
  ];
  // Native fullscreen locks the browser window bounds. Set each size before starting its run.
  for (const [width, height] of [[1920, 1080], [2560, 1440]]) {
    const page = await browser.newPage({ viewport: { width, height } });
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    await page.goto(`${baseURL}/?debug=1&time=12:00`);
    await page.getByRole('button', { name: 'Start run' }).click();
    await page.waitForFunction(() => Boolean(window.__deadline));
    await page.evaluate(() => document.fonts.ready);
    await page.locator('.wave-announcement').waitFor({ state: 'hidden' });
    await page.evaluate(() => {
      const { sim } = window.__deadline;
      sim.enemies = [];
      sim.spawnTimer = Infinity;
      sim.supplyTimer = Infinity;
      sim.time = 20;
    });

    for (const view of views.filter(view => view.width === width)) {
      await page.evaluate(({ x, z, hours }) => {
        const { sim, renderer } = window.__deadline;
        renderer.setTimeOfDay(hours);
        Object.assign(sim.player, { x, z, vx: 0, vz: 0, heading: Math.PI / 2, health: sim.player.maxHealth });
      }, view);
      // Let the follow camera settle before capturing an actual rendered game frame.
      await page.waitForTimeout(1400);
      const screenshot = path.join(output, `${view.name}.png`);
      await page.screenshot({ path: screenshot });
      console.log(screenshot);
    }
    await page.close();
  }

  if (errors.length) throw new Error(errors.join('\n'));
  console.log('Captured coastal views with no console or page errors.');
} finally {
  await browser.close();
}
