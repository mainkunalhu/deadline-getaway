import { expect, test, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const shots = path.resolve('docs/screenshots');
const errors = new WeakMap<Page, string[]>();
test.beforeEach(({ page }) => {
  const messages: string[] = []; errors.set(page, messages);
  page.on('pageerror', e => messages.push(e.message));
  page.on('console', m => { if (m.type() === 'error') messages.push(m.text()); });
});
test.afterEach(({ page }) => expect(errors.get(page), 'no page or console errors').toEqual([]));

async function open(page: Page) {
  await page.goto('/?debug=1&time=18:30');
  await expect(page.getByRole('button', { name: 'Start run' })).toBeEnabled();
  await page.waitForFunction(() => Boolean((window as any).__deadline));
  await page.evaluate(() => document.fonts.ready);
}
async function shot(page: Page, name: string) {
  await mkdir(shots, { recursive: true });
  // Freeze only the inspection pose while Chromium captures; gameplay resumes below.
  await page.evaluate(() => {
    const { sim } = (window as any).__deadline;
    sim.captureUpdate = sim.update; sim.captureHitTimer = sim.player.hitTimer;
    sim.update = () => {}; sim.player.hitTimer = 0;
  });
  try { await page.screenshot({ path: path.join(shots, `${name}.png`) }); }
  finally {
    await page.evaluate(() => {
      const { sim } = (window as any).__deadline;
      sim.update = sim.captureUpdate; sim.player.hitTimer = sim.captureHitTimer;
      delete sim.captureUpdate; delete sim.captureHitTimer;
    });
  }
}
async function clearWave(page: Page) {
  await page.evaluate(() => {
    const { sim } = (window as any).__deadline;
    while (sim.waveSpawned < sim.waveTotal) sim.spawnEnemy();
    for (const enemy of [...sim.enemies]) sim.destroyEnemy(enemy);
    sim.enemies = [];
  });
  await expect(page.getByRole('heading', { name: 'Upgrade your ride' })).toBeVisible();
}

test('all three garage cars render, persist selection, and keep their stats on retry', async ({ page }) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 1920, height: 1080 }); await open(page);
  await expect(page.locator('.garage-car')).toHaveCount(3);
  for (const [id, name, health] of [['hero', 'COPPERHEAD', 100], ['wraith', 'WRAITH', 80], ['bastion', 'BASTION', 140]] as const) {
    await page.getByRole('button', { name: `Select ${name}` }).click();
    await expect(page.locator(`[data-car="${id}"]`)).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => page.evaluate(() => {
      const { sim, renderer } = (window as any).__deadline;
      return { model: sim.player.model, health: sim.player.maxHealth, rendered: renderer.vehicles.get(0)?.body.geometry === renderer.geometries.get(sim.player.model) };
    })).toEqual({ model: id, health, rendered: true });
    expect(await page.evaluate(() => [...document.querySelectorAll<HTMLImageElement>('.garage-car img')].every(i => i.complete && i.naturalWidth > 0))).toBe(true);
    await shot(page, `garage-${id}`);
  }
  await page.reload();
  await expect(page.getByRole('button', { name: 'Start run' })).toBeEnabled();
  await expect(page.locator('[data-car="bastion"]')).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => localStorage.getItem('deadline.car'))).toBe('bastion');
  await page.getByRole('button', { name: 'Start run' }).click();
  await expect(page.locator('[data-car-name]')).toHaveText('BASTION');
  await expect(page.locator('[data-meter="armor"]')).toHaveText('140');
  await expect(page.locator('[data-wave-count]')).toHaveText('7 / 7 UNITS REMAINING');
  await page.evaluate(() => (window as any).__deadline.sim.end('Retry garage test.'));
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.locator('[data-car-name]')).toHaveText('BASTION');
  await expect(page.locator('[data-meter="armor"]')).toHaveText('140');
});

test('three new police models appear in real waves with different geometry and roles', async ({ page }) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 1920, height: 1080 }); await open(page);
  await page.getByRole('button', { name: 'Start run' }).click();
  await page.evaluate(() => {
    const { sim } = (window as any).__deadline;
    sim.enemies = []; sim.wave = 3; sim.waveSpawned = 0; sim.waveTotal = 11;
    sim.waveIntroTimer = 0; sim.spawnTimer = Infinity; sim.player.hitTimer = 999;
    for (let i = 0; i < 5; i++) sim.spawnEnemy();
    sim.enemies.forEach((e: any, i: number) => Object.assign(e, { x: 0, z: -14 - i * 9, heading: 0 }));
  });
  await expect.poll(() => page.evaluate(() => {
    const { sim, renderer } = (window as any).__deadline;
    return sim.enemies.filter((e: any) => ['interceptor', 'riot', 'transport'].includes(e.kind)).map((e: any) => ({ kind: e.kind, role: e.role, rendered: renderer.vehicles.get(e.id)?.body.geometry === renderer.geometries.get(e.kind) }));
  })).toEqual([{ kind: 'riot', role: 'blocker', rendered: true }, { kind: 'interceptor', role: 'interceptor', rendered: true }, { kind: 'transport', role: 'escort', rendered: true }]);
  for (const kind of ['interceptor', 'riot', 'transport']) {
    await page.evaluate(kind => {
      const { sim } = (window as any).__deadline;
      const enemy = sim.enemies.find((e: any) => e.kind === kind);
      // Inspect one real wave member at the clear central intersection.
      sim.enemies.forEach((e: any, i: number) => Object.assign(e, { x: 0, z: -55 - i * 10, vx: 0, vz: 0 }));
      Object.assign(enemy, { x: 0, z: 13, heading: Math.PI, health: enemy.maxHealth });
      sim.player.x = 0; sim.player.z = 0; sim.player.vx = 0; sim.player.vz = 0;
    }, kind);
    await shot(page, `police-${kind}`);
  }
});

test('four tiered upgrade choices strengthen the turret and lead to a defeatable boss encounter', async ({ page }) => {
  test.setTimeout(150000);
  await page.setViewportSize({ width: 1920, height: 1080 }); await open(page);
  await page.getByRole('button', { name: 'Start run' }).click();
  await page.evaluate(() => { (window as any).__deadline.sim.player.hitTimer = 999; });
  for (const id of ['gun', 'twin', 'rapid', 'pierce']) {
    await clearWave(page);
    await expect(page.locator('.upgrade-card')).toHaveCount(4);
    await expect(page.locator(`[data-upgrade="${id}"] .upgrade-tier`)).toContainText('TIER 0→1');
    if (id === 'gun') await shot(page, 'upgrade-four-choices');
    await page.locator(`[data-upgrade="${id}"]`).click();
  }
  await expect(page.locator('[data-announcement-name]')).toHaveText('THE WARDEN');
  await expect(page.locator('.boss-hud')).toBeVisible();
  await expect(page.locator('[data-boss-health]')).toHaveText('720 / 720');
  await expect(page.locator('[data-turret-tier]')).toHaveText('TURRET MK V');
  await expect(page.locator('[data-weapon-stats]')).toHaveText('23 DMG · TWIN · AP 1');
  await page.evaluate(() => {
    const { sim } = (window as any).__deadline;
    sim.waveIntroTimer = 0;
    Object.assign(sim.boss, { x: 0, z: 22, heading: Math.PI, vx: 0, vz: 0 });
    sim.bossState = 'pursuit'; sim.bossTimer = 0;
  });
  await expect(page.locator('[data-boss-state]')).toContainText('LEAVE THE AMBER LANE');
  await page.evaluate(() => { (window as any).__deadline.sim.bossTimer = 60; });
  expect(await page.evaluate(() => {
    const { sim, renderer } = (window as any).__deadline;
    return renderer.bossTelegraph.visible && renderer.vehicles.get(sim.boss.id)?.body.geometry === renderer.geometries.get('boss');
  })).toBe(true);
  await shot(page, 'warden-charge');
  const volley = await page.evaluate(() => {
    const { sim } = (window as any).__deadline;
    sim.boss.health = 350; sim.bossState = 'pursuit'; sim.bossAttack = 1; sim.bossTimer = 0;
    sim.update(1 / 60, { throttle: 0, steer: 0, drift: false, boost: false, fire: false, aim: null });
    return sim.bossState;
  });
  expect(volley).toBe('volleyWarning');
  await expect(page.locator('[data-boss-state]')).toContainText('DODGE THE RED LANES');
  await page.evaluate(() => { (window as any).__deadline.sim.bossTimer = 60; });
  const laneStarts = await page.evaluate(() => {
    const { sim, renderer } = (window as any).__deadline;
    renderer.bossTelegraph.updateMatrixWorld(true);
    return renderer.bossTelegraph.children.slice(1).filter((lane: any) => lane.visible).map((lane: any) => {
      const point = lane.position.clone().set(0, lane.geometry.parameters.height / 2, 0);
      lane.localToWorld(point);
      return Math.hypot(point.x - sim.boss.x, point.z - sim.boss.z);
    });
  });
  expect(laneStarts).toHaveLength(5);
  for (const distance of laneStarts) expect(distance).toBeCloseTo(4, 4);
  await shot(page, 'warden-volley');
  const shells = await page.evaluate(() => {
    const { sim } = (window as any).__deadline;
    sim.bossTimer = 0;
    sim.update(1 / 60, { throttle: 0, steer: 0, drift: false, boost: false, fire: false, aim: null });
    return sim.bullets.filter((b: any) => b.enemy).length;
  });
  expect(shells).toBe(5);
  // Keep the recovery window open for deterministic live firing / hit / victory verification.
  await page.evaluate(() => {
    const { sim } = (window as any).__deadline;
    for (const e of [...sim.enemies]) if (e.kind !== 'boss') sim.destroyEnemy(e);
    sim.enemies = sim.enemies.filter((e: any) => e.kind === 'boss');
    sim.waveSpawned = sim.waveTotal; sim.spawnTimer = Infinity;
    sim.bossState = 'recovery'; sim.bossTimer = 999; sim.ammo = 1000;
    sim.bullets = []; sim.ammo = sim.maxAmmo;
    Object.assign(sim.boss, { x: 0, z: 17, vx: 0, vz: 0, health: 720 });
  });
  await page.keyboard.down('Space');
  try {
    await expect.poll(() => page.evaluate(() => {
      const { sim, renderer } = (window as any).__deadline;
      return { damaged: (sim.boss?.health ?? 720) < 720, twin: renderer.vehicles.get(0)?.turret.children.filter((c: any) => c.visible).length };
    })).toEqual({ damaged: true, twin: 2 });
    await shot(page, 'turret-mk-v');
    await expect(page.getByRole('heading', { name: 'Warden defeated' })).toBeVisible({ timeout: 60000 });
  } finally { await page.keyboard.up('Space'); }
  await expect(page.locator('.boss-hud')).toBeHidden();
  await shot(page, 'warden-defeated');
  expect(await page.evaluate(() => (window as any).__deadline.sim.score)).toBeGreaterThan(3000);
  await page.getByRole('button', { name: 'Continue pursuit' }).click();
  await expect(page.locator('.upgrade-card')).toHaveCount(4);
  await page.keyboard.press('Digit4');
  await expect(page.locator('[data-wave]')).toHaveText('06');
});

test.describe('garage and four upgrades on a 320px phone', () => {
  test.use({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true });
  test('all selections and cards stay inside the viewport', async ({ page }) => {
    await open(page);
    for (const name of ['COPPERHEAD', 'WRAITH', 'BASTION']) {
      const car = page.getByRole('button', { name: `Select ${name}` });
      await expect(car).toBeInViewport();
    }
    await page.getByRole('button', { name: 'Select WRAITH' }).tap();
    await shot(page, 'garage-mobile');
    await page.getByRole('button', { name: 'Start run' }).tap();
    await clearWave(page);
    await expect(page.locator('.upgrade-card')).toHaveCount(4);
    for (const card of await page.locator('.upgrade-card').all()) await expect(card).toBeInViewport();
    const fits = await page.evaluate(() => [...document.querySelectorAll('.upgrade-card')].every(el => {
      const b = el.getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth && el.scrollWidth <= el.clientWidth;
    }));
    expect(fits).toBe(true);
    await shot(page, 'upgrade-mobile');
    await page.locator('[data-upgrade="twin"]').tap();
    await expect(page.locator('[data-turret-tier]')).toHaveText('TURRET MK II');
  });
});
