import { expect, test, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const shots = path.resolve('artifacts/world-update');
const browserErrors = new WeakMap<Page, string[]>();

test.beforeEach(({ page }) => {
  const errors: string[] = [];
  browserErrors.set(page, errors);
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
});

test.afterEach(({ page }) => {
  expect(browserErrors.get(page), 'browser has no console or page errors').toEqual([]);
});

async function openDebug(page: Page, time = '12:00') {
  await page.goto(`/?debug=1&time=${time}`);
  await expect(page.getByRole('button', { name: 'Start run' })).toBeEnabled();
  await page.waitForFunction(() => Boolean((window as any).__deadline));
  await page.evaluate(() => document.fonts.ready);
}

async function shot(page: Page, name: string) {
  await mkdir(shots, { recursive: true });
  await page.screenshot({ path: path.join(shots, `${name}.png`) });
}

async function expectFullViewport(page: Page) {
  const layout = await page.evaluate(() => {
    const stage = document.querySelector('.stage')!.getBoundingClientRect();
    const canvas = document.querySelector('.world-canvas')!.getBoundingClientRect();
    return {
      stage: { x: stage.x, y: stage.y, w: stage.width, h: stage.height },
      canvas: { x: canvas.x, y: canvas.y, w: canvas.width, h: canvas.height },
      w: innerWidth, h: innerHeight,
      sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight,
      footer: getComputedStyle(document.querySelector('.footer')!).display,
      brand: getComputedStyle(document.querySelector('.brand')!).display,
    };
  });
  expect(layout.stage).toEqual({ x: 0, y: 0, w: layout.w, h: layout.h });
  expect(layout.canvas).toEqual(layout.stage);
  expect(layout.sw).toBe(layout.w);
  expect(layout.sh).toBe(layout.h);
  expect(layout.footer).toBe('none');
  expect(layout.brand).toBe('none');
}

test('day and night render distinctly, clock survives pause, and coast blocks driving', async ({ page }) => {
  test.setTimeout(90000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.setViewportSize({ width: 1920, height: 1080 });
  await openDebug(page);
  await shot(page, 'menu-1920');
  await page.getByRole('button', { name: 'Start run' }).click();
  await expect(page.locator('[data-day-phase]')).toHaveText('DAY');
  await expect(page.locator('[data-clock]')).toHaveText('12:00');
  await expect(page.locator('.wave-announcement')).toBeHidden({ timeout: 8000 });
  await shot(page, 'day-1920');
  const day = await page.evaluate(() => {
    const { renderer } = (window as any).__deadline;
    return { background: renderer.scene.background.getHex(), daylight: renderer.timeOfDay.daylight };
  });
  await page.evaluate(() => (window as any).__deadline.renderer.setTimeOfDay(0));
  await expect(page.locator('[data-day-phase]')).toHaveText('NIGHT');
  await expect(page.locator('[data-clock]')).toHaveText('00:00');
  const night = await page.evaluate(() => {
    const { renderer } = (window as any).__deadline;
    return { background: renderer.scene.background.getHex(), daylight: renderer.timeOfDay.daylight };
  });
  expect(day.background).not.toBe(night.background);
  expect(day.daylight).toBeGreaterThan(night.daylight + 0.5);
  await shot(page, 'night-1920');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: 'Run paused' })).toBeVisible();
  await expect(page.locator('[data-clock]')).toHaveText('00:00');
  await page.getByRole('button', { name: 'Resume run' }).click();
  await expect(page.locator('[data-clock]')).toHaveText('00:00');

  const coast = await page.evaluate(() => {
    const { sim, renderer } = (window as any).__deadline;
    renderer.setTimeOfDay(15);
    sim.enemies = [];
    sim.spawnTimer = 999;
    sim.player.x = 152;
    sim.player.z = 0;
    sim.player.heading = Math.PI / 2;
    sim.player.health = 10000;
    const input = { throttle: 0, steer: 0, drift: false, boost: false, fire: false, aim: null, drive: { x: 1, z: 0 } };
    for (let frame = 0; frame < 240; frame++) sim.update(1 / 60, input);
    sim.player.vx = 0; sim.player.vz = 0;
    sim.player.health = sim.player.maxHealth;
    return { x: sim.player.x, z: sim.player.z };
  });
  expect(coast.x).toBeLessThanOrEqual(156 - 1.65);
  expect(coast.x).toBeGreaterThan(150);
  await page.waitForTimeout(700);
  await shot(page, 'coast-1920');
  await page.evaluate(() => {
    const { sim } = (window as any).__deadline;
    sim.player.x = -144; sim.player.z = -104;
    sim.player.vx = 0; sim.player.vz = 0;
  });
  await page.waitForTimeout(700);
  await shot(page, 'city-edge-1920');
  expect(errors).toEqual([]);
});

test('clearing the first wave leads to the visible harder interceptor wave', async ({ page }) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await openDebug(page, '19:00');
  await page.getByRole('button', { name: 'Start run' }).click();
  // Accelerate real simulation ticks; use real aiming, bullets, collisions and the upgrade loop.
  // Extra armor prevents browser speed from deciding whether this transition can be inspected.
  const result = await page.evaluate(() => {
    const { sim } = (window as any).__deadline;
    sim.player.health = 10000;
    const input = { throttle: 0, steer: 0, drift: false, boost: false, fire: true, aim: null, drive: { x: 0, z: 0 } };
    for (let frame = 0; frame < 7200 && sim.phase === 'playing'; frame++) {
      sim.update(1 / 60, input);
      if (frame % 600 === 0) sim.ammo = sim.maxAmmo;
    }
    return { phase: sim.phase, kills: sim.waveKills, total: sim.waveTotal };
  });
  expect(result).toEqual({ phase: 'upgrade', kills: 7, total: 7 });
  await expect(page.getByRole('heading', { name: 'Upgrade your ride' })).toBeVisible();
  await expect(page.locator('[data-wave-count]')).toHaveText('ALL UNITS CLEARED');
  await page.locator('[data-upgrade="gun"]').click();
  await expect(page.locator('[data-wave]')).toHaveText('02');
  await expect(page.locator('[data-announcement-wave]')).toHaveText('WAVE 02');
  await expect(page.locator('[data-announcement-name]')).toHaveText('INTERCEPTORS');
  await expect(page.locator('.wave-announcement')).toBeVisible();
  await expect(page.locator('[data-wave-count]')).toHaveText('9 / 9 UNITS REMAINING');
  await shot(page, 'wave-02-1920');
});

for (const [width, height] of [[1920, 1080], [2560, 1440], [3440, 1440], [1366, 768]]) {
  test(`fullscreen canvas fills ${width}x${height} with no page chrome or scrollbars`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openDebug(page, '20:41');
    await expectFullViewport(page);
    await page.getByRole('button', { name: 'Start run' }).click();
    await expect.poll(() => page.evaluate(() => Boolean(document.fullscreenElement))).toBe(true);
    await expectFullViewport(page);
    const controls = await page.locator('[data-action="pause"]').boundingBox();
    expect(controls).not.toBeNull();
    expect(controls!.x).toBeGreaterThanOrEqual(0);
    expect(controls!.x + controls!.width).toBeLessThanOrEqual(width);
    await expect(page.locator('.wave-announcement')).toBeHidden({ timeout: 8000 });
    await shot(page, `fullscreen-${width}`);
  });
}

test.describe('full viewport on a small phone', () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true });
  test('menu and touch HUD fit without clipping or overlapping controls', async ({ page }) => {
    await openDebug(page, '12:00');
    await shot(page, 'menu-mobile-320');
    await page.getByRole('button', { name: 'Start run' }).tap();
    await expectFullViewport(page);
    await expect(page.locator('.wave-announcement')).toBeHidden({ timeout: 8000 });
    const layout = await page.evaluate(() => {
      const hud = document.querySelector('.hud-bottom')!.getBoundingClientRect();
      const keys = [...document.querySelectorAll('.drive-stick, .touch-key')].map(key => key.getBoundingClientRect());
      const clock = document.querySelector('.world-clock')!.getBoundingClientRect();
      const toolbar = document.querySelector('.top-actions')!.getBoundingClientRect();
      return { hudBottom: hud.bottom, firstKey: Math.min(...keys.map(key => key.top)),
        keysFit: keys.every(key => key.left >= 0 && key.right <= innerWidth && key.bottom <= innerHeight),
        clockRight: clock.right, toolbarLeft: toolbar.left };
    });
    expect(layout.hudBottom).toBeLessThanOrEqual(layout.firstKey);
    expect(layout.keysFit).toBe(true);
    expect(layout.clockRight).toBeLessThanOrEqual(layout.toolbarLeft);
    await shot(page, 'mobile-320');
  });
});
