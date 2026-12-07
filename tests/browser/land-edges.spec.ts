import { expect, test } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const output = path.resolve('artifacts/land-edges');

test('all three land boundaries have closed residential dead ends and allow the car to turn back', async ({ page }) => {
  test.setTimeout(90000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await mkdir(output, { recursive: true });
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto('/?debug=1&time=12:00');
  await page.getByRole('button', { name: 'Start run' }).click();
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator('.wave-announcement')).toBeHidden({ timeout: 8000 });
  await page.evaluate(() => {
    const { sim } = (window as any).__deadline;
    sim.enemies = [];
    sim.spawnTimer = Infinity;
    sim.time = 20;
  });
  for (const view of [
    { side: 'west', x: -144, z: 0, heading: Math.PI * 1.5, dx: -1, dz: 0 },
    { side: 'north', x: 0, z: -144, heading: Math.PI, dx: 0, dz: -1 },
    { side: 'south', x: 0, z: 144, heading: 0, dx: 0, dz: 1 },
  ]) {
    const result = await page.evaluate(({ x, z, heading, dx, dz }) => {
      const { sim, renderer, world } = (window as any).__deadline;
      renderer.setTimeOfDay(12);
      Object.assign(sim.player, { x, z, vx: 0, vz: 0, heading, health: 10000 });
      const input = { throttle: 0, steer: 0, drift: false, boost: false, fire: false, aim: null, drive: { x: dx, z: dz } };
      for (let i = 0; i < 180; i++) sim.update(1 / 60, input);
      const stopped = { x: sim.player.x, z: sim.player.z };
      input.drive = { x: -dx, z: -dz };
      for (let i = 0; i < 90; i++) sim.update(1 / 60, input);
      const returned = Math.hypot(sim.player.x-stopped.x,sim.player.z-stopped.z);
      Object.assign(sim.player,{ x, z, vx: 0, vz: 0, heading, health: sim.player.maxHealth });
      return { stopped, returned,
        houses: world.buildings.filter((b: any) => ['tenement','brownstone','walkup'].includes(b.style)).length,
        landscapes: world.edgeLots.filter((lot: any) => lot.kind !== 'homes').length };
    }, view);
    expect(Math.max(Math.abs(result.stopped.x),Math.abs(result.stopped.z))).toBeLessThanOrEqual(154.36);
    expect(result.returned).toBeGreaterThan(12);
    expect(result.houses).toBeGreaterThan(20);
    expect(result.houses).toBeLessThan(49);
    expect(result.landscapes).toBeGreaterThan(24);
    await page.waitForTimeout(1200);
    await page.screenshot({ path: path.join(output,`${view.side}-day-1920.png`) });
    await page.evaluate(() => (window as any).__deadline.renderer.setTimeOfDay(0));
    await expect(page.locator('[data-day-phase]')).toHaveText('NIGHT');
    await page.screenshot({ path: path.join(output,`${view.side}-night-1920.png`) });
  }
  for (const [name,z] of [['northwest',-144],['southwest',144]] as const) {
    await page.evaluate(z => {
      const { sim, renderer } = (window as any).__deadline;
      renderer.setTimeOfDay(15);
      Object.assign(sim.player,{ x: -144, z, vx: 0, vz: 0 });
    },z);
    await page.waitForTimeout(1200);
    await page.screenshot({ path: path.join(output,`${name}-corner-1920.png`) });
  }
  for (const view of [
    { name: 'west-gardens', x: -144, z: -44 },
    { name: 'south-gardens', x: -44, z: 144 },
    { name: 'community-garden', x: -144, z: 89 },
  ]) {
    await page.evaluate(({ x, z }) => {
      const { sim, renderer } = (window as any).__deadline;
      renderer.setTimeOfDay(12);
      Object.assign(sim.player,{ x, z, vx: 0, vz: 0 });
    },view);
    await page.waitForTimeout(1200);
    await page.screenshot({ path: path.join(output,`${view.name}-1920.png`) });
  }
  expect(errors).toEqual([]);
});
