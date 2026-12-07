import { expect, test, type Page } from '@playwright/test';

const phase = (page: Page, name: string) => page.locator(`[data-phase="${name}"]`);
const meter = async (page: Page, name: string) => parseInt(await page.locator(`[data-meter="${name}"]`).innerText(), 10);

async function openGame(page: Page) {
  await page.goto('/');
  await expect(page.locator('.world-canvas')).toBeVisible();
  const start = page.getByRole('button', { name: 'Start run' });
  await expect(start).toBeEnabled();
  return start;
}

test('desktop player can drive, fire, and pause a run', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  const start = await openGame(page);
  await start.click();
  await expect(phase(page, 'playing')).toBeVisible();

  const ammo = await meter(page, 'ammo');
  const fuel = await meter(page, 'fuel');
  await page.keyboard.down('w');
  await page.keyboard.down('Space');
  try {
    await expect.poll(() => meter(page, 'ammo')).toBeLessThan(ammo);
    await expect.poll(() => meter(page, 'fuel')).toBeLessThan(fuel);
  } finally {
    await page.keyboard.up('w');
    await page.keyboard.up('Space');
  }

  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: 'Run paused' })).toBeVisible();
  await page.getByRole('button', { name: 'Resume run' }).click();
  await expect(phase(page, 'playing')).toBeVisible();
  expect(errors).toEqual([]);
});

test.describe('on a narrow touch screen', () => {
  test.use({ viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true });

  test('driving controls fit, work together, and release', async ({ page, context }) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    const start = await openGame(page);
    await start.tap();
    await expect(phase(page, 'playing')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);

    const layout = await page.evaluate(() => {
      const { clientWidth, scrollWidth } = document.documentElement;
      const pause = document.querySelector('[data-action="pause"]')!.getBoundingClientRect();
      const hud = document.querySelector('.hud-bottom')!.getBoundingClientRect();
      const keys = [...document.querySelectorAll('.touch-key, .drive-stick')].map(key => key.getBoundingClientRect().top);
      return { clientWidth, scrollWidth, pauseRight: pause.right, hudBottom: hud.bottom, firstKeyTop: Math.min(...keys) };
    });
    expect(layout.scrollWidth).toBeLessThanOrEqual(layout.clientWidth);
    expect(layout.pauseRight).toBeLessThanOrEqual(layout.clientWidth);
    expect(layout.firstKeyTop).toBeGreaterThanOrEqual(layout.hudBottom);

    const stick = page.locator('.drive-stick');
    const fire = page.getByRole('button', { name: 'Fire', exact: true });
    const knob = page.locator('.drive-stick-knob');
    const controls = [stick, fire];
    const touchPoints = await Promise.all(controls.map(async (control, id) => {
      const box = await control.boundingBox();
      if (!box) throw new Error('Touch control is outside the viewport');
      return { id, x: box.x + box.width / 2, y: box.y + box.height / 2 };
    }));
    const session = await context.newCDPSession(page);
    const ammo = await meter(page, 'ammo');
    const fuel = await meter(page, 'fuel');
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints });
    const stickBox = await stick.boundingBox();
    if (!stickBox) throw new Error('Driving joystick is outside the viewport');
    const drivingPoints = touchPoints.map(point => point.id === 0
      ? { ...point, x: point.x + stickBox.width * 0.4 }
      : point);
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: drivingPoints });
    try {
      await expect(stick).toHaveAttribute('data-held', 'true');
      await expect(fire).toHaveAttribute('data-held', 'true');
      const offset = await knob.evaluate((node, selector) => {
        const knob = node.getBoundingClientRect();
        const root = document.querySelector(selector)!.getBoundingClientRect();
        return knob.x + knob.width / 2 - root.x - root.width / 2;
      }, '.drive-stick');
      expect(offset).toBeGreaterThan(10);
      await expect.poll(() => meter(page, 'ammo')).toBeLessThan(ammo);
      await expect.poll(() => meter(page, 'fuel')).toBeLessThan(fuel);
    } finally {
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }
    await expect(page.locator('.touch-key[data-held], .drive-stick[data-held]')).toHaveCount(0);
    await expect.poll(() => knob.evaluate(node => {
      const knob = node.getBoundingClientRect();
      const root = node.closest('.drive-stick')!.getBoundingClientRect();
      return Math.abs(knob.x + knob.width / 2 - root.x - root.width / 2);
    })).toBeLessThan(1);

    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints });
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: drivingPoints });
    await page.keyboard.press('Escape');
    await expect(phase(page, 'paused')).toBeVisible();
    await expect(page.locator('.touch-key[data-held], .drive-stick[data-held]')).toHaveCount(0);
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    expect(errors).toEqual([]);
  });
});
