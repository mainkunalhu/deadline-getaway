import { expect, test, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const screenshots = path.resolve('artifacts/ui-review');
const viewports = [
  { width: 320, height: 731 },
  { width: 420, height: 900 },
  { width: 1920, height: 1080 },
  { width: 2560, height: 1440 },
];

test.beforeEach(async ({ page }) => {
  // Let browser viewports stand in for devices without triggering native browser chrome.
  await page.addInitScript(() => {
    Object.defineProperty(HTMLElement.prototype, 'requestFullscreen', {
      configurable: true,
      value: () => Promise.resolve(),
    });
  });
});

async function openGarage(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto('/?debug=1&time=18:30');
  await expect(page.locator('.world-canvas')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Play' })).toBeEnabled();
  await page.waitForFunction(() => Boolean((window as any).__deadline));
  await page.evaluate(() => document.fonts.ready);
  return errors;
}

async function saveShot(page: Page, name: string) {
  await mkdir(screenshots, { recursive: true });
  await page.evaluate(() => {
    const { sim } = (window as any).__deadline;
    sim.captureUpdate = sim.update;
    sim.captureHitTimer = sim.player.hitTimer;
    sim.update = () => {};
    sim.player.hitTimer = 0;
  });
  try {
    await page.screenshot({ path: path.join(screenshots, `${name}-after.png`), animations: 'disabled' });
  } finally {
    await page.evaluate(() => {
      const { sim } = (window as any).__deadline;
      sim.update = sim.captureUpdate;
      sim.player.hitTimer = sim.captureHitTimer;
      delete sim.captureUpdate;
      delete sim.captureHitTimer;
    });
  }
}

async function stabilizeGameplay(page: Page) {
  await page.evaluate(() => {
    const { sim } = (window as any).__deadline;
    sim.player.hitTimer = 999;
    sim.enemies.forEach((enemy: any, i: number) => Object.assign(enemy, {
      x: 70 + i * 12, z: -70, vx: 0, vz: 0, heading: 0,
    }));
    document.querySelector('.damage-flash')!.classList.remove('is-hit');
  });
  await expect(page.locator('.wave-announcement')).toHaveCount(0);
}

async function expectHudFit(page: Page) {
  const layout = await page.evaluate(() => {
    const selectors = ['.wave-hud', '.world-clock', '.score-hud', '.boss-hud', '.dispatch',
      '.top-actions', '.resources', '.drive-stick', '[data-control="fire"]', '[data-control="boost"]'];
    const boxes = selectors.flatMap(selector => {
      const element = document.querySelector(selector)!;
      const rect = element.getBoundingClientRect();
      return rect.width && rect.height ? [{ selector, rect }] : [];
    });
    const overlaps: string[] = [];
    for (const [index, a] of boxes.entries()) {
      for (const b of boxes.slice(index + 1)) {
        if (a.rect.left < b.rect.right && a.rect.right > b.rect.left &&
          a.rect.top < b.rect.bottom && a.rect.bottom > b.rect.top) {
          overlaps.push(`${a.selector} overlaps ${b.selector}`);
        }
      }
    }
    return {
      clipped: boxes.filter(({ rect }) => rect.left < 0 || rect.right > innerWidth ||
        rect.top < 0 || rect.bottom > innerHeight).map(({ selector }) => selector),
      overlaps,
      overflow: document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight,
    };
  });
  expect(layout).toEqual({ clipped: [], overlaps: [], overflow: false });
}

async function showBossWarning(page: Page) {
  await page.evaluate(() => {
    const { sim } = (window as any).__deadline;
    sim.enemies = [];
    sim.wave = 5;
    sim.waveSpawned = 0;
    sim.waveTotal = 11;
    sim.spawnTimer = Infinity;
    sim.spawnEnemy();
    Object.assign(sim.boss, { x: 0, z: 22, vx: 0, vz: 0, health: 720, hitTimer: 0 });
    sim.bossState = 'pursuit';
    sim.bossTimer = 0;
    sim.bossAttack = 0;
  });
  await expect(page.locator('.boss-hud')).toBeVisible();
  await expect(page.locator('.dispatch')).toContainText('CHARGE LOCKED');
  await page.evaluate(() => { (window as any).__deadline.sim.bossTimer = 999; });
}

async function expectViewportFit(page: Page) {
  const layout = await page.evaluate(() => {
    const inside = (element: Element) => {
      const { left, right, top, bottom } = element.getBoundingClientRect();
      return left >= 0 && right <= innerWidth && top >= 0 && bottom <= innerHeight;
    };
    const menu = document.querySelector('.menu')!;
    return {
      width: innerWidth,
      height: innerHeight,
      documentWidth: document.documentElement.scrollWidth,
      documentHeight: document.documentElement.scrollHeight,
      playFits: inside(menu.querySelector('[data-action="start"]')!),
      garageFits: inside(menu.querySelector('.garage')!),
      arrowsFit: [...menu.querySelectorAll('.garage-arrow')].every(inside),
      carName: menu.querySelector('.garage-name')!.getBoundingClientRect().toJSON(),
      carNameOverflow: menu.querySelector('.garage-name')!.scrollWidth > menu.querySelector('.garage-name')!.clientWidth,
      brand: document.querySelector('.brand')!.getBoundingClientRect().toJSON(),
      topActions: document.querySelector('.top-actions')!.getBoundingClientRect().toJSON(),
      actions: menu.querySelector('.menu-actions')!.getBoundingClientRect().toJSON(),
      dots: [...menu.querySelectorAll('.garage-car')].map(button => button.getBoundingClientRect().toJSON()),
    };
  });
  expect(layout.documentWidth).toBe(layout.width);
  expect(layout.documentHeight).toBe(layout.height);
  expect(layout.playFits).toBe(true);
  expect(layout.garageFits).toBe(true);
  expect(layout.arrowsFit).toBe(true);
  expect(layout.carNameOverflow).toBe(false);
  expect(layout.dots).toHaveLength(3);
  for (const dot of layout.dots) {
    expect(dot.x).toBeGreaterThanOrEqual(0);
    expect(dot.x + dot.width).toBeLessThanOrEqual(layout.width);
  }
  expect(layout.brand.right).toBeLessThanOrEqual(layout.topActions.x);
}

test('minimal car garage displays a real, full-resolution selected car at all four viewport sizes', async ({ page }) => {
  test.setTimeout(90000);
  const errors = await openGarage(page);
  await expect(page.locator('.menu .button')).toHaveCount(1);
  await expect(page.locator('.menu [data-action="start"]')).toHaveCount(1);
  await expect(page.locator('.menu .garage')).toBeVisible();
  await expect(page.locator('.menu-copy, .menu-tagline, .garage-description, .garage-saved, .menu-controls, .stage-label')).toHaveCount(0);
  await expect(page.locator('.garage-stat')).toHaveCount(3);
  await expect(page.locator('.garage-car')).toHaveCount(3);

  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await expectViewportFit(page);
    const preview = await page.evaluate(() => {
      const { sim, renderer } = (window as any).__deadline;
      return {
        model: sim.player.model,
        selectedGeometryIsActualModel: renderer.vehicles.get(sim.player.id)?.body.geometry === renderer.geometries.get(sim.player.model),
        nativeGeometryExists: renderer.geometries.get(sim.player.model)?.attributes.position.count > 300,
      };
    });
    expect(preview).toMatchObject({ model: 'hero', selectedGeometryIsActualModel: true, nativeGeometryExists: true });
    await saveShot(page, `menu-${viewport.width}x${viewport.height}`);
    if (viewport.width === 1920) {
      await mkdir(path.resolve('docs/screenshots'), { recursive: true });
      await page.screenshot({ path: path.resolve('docs/screenshots/menu.jpg'), type: 'jpeg', quality: 90, animations: 'disabled' });
    }
  }

  for (const [name, id, health] of [['WRAITH', 'wraith', 80], ['BASTION', 'bastion', 140], ['COPPERHEAD', 'hero', 100]] as const) {
    await page.getByRole('button', { name: `Select ${name}` }).click();
    await expect(page.locator('.garage-name')).toHaveText(name);
    await expect(page.locator(`[data-car="${id}"]`)).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => page.evaluate(() => {
      const { sim, renderer } = (window as any).__deadline;
      return { model: sim.player.model, health: sim.player.maxHealth,
        preview: renderer.vehicles.get(sim.player.id)?.body.geometry === renderer.geometries.get(sim.player.model) };
    })).toEqual({ model: id, health, preview: true });
  }
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.garage-name')).toHaveText('WRAITH');
  await page.keyboard.press('a');
  await expect(page.locator('.garage-name')).toHaveText('COPPERHEAD');
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible();
  expect(errors).toEqual([]);
});

test.describe('minimal controls on compact touch screens', () => {
  test.use({ viewport: { width: 320, height: 731 }, hasTouch: true, isMobile: true });

  test('joystick, fire and HUD remain compact, readable and separated at both phone sizes', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await openGarage(page);

    for (const viewport of [viewports[0], viewports[1]]) {
      await page.setViewportSize(viewport);
      await expectViewportFit(page);
      await saveShot(page, `menu-${viewport.width}x${viewport.height}`);
    }

    const play = page.getByRole('button', { name: 'Play' });
    await play.tap();
    await expect(page.locator('.shell')).toHaveAttribute('data-phase', 'playing');
    await expect(page.locator('.touch-key[data-control="drift"]')).toHaveCount(0);
    await expect(page.locator('.touch-key')).toHaveCount(2);
    await expect(page.locator('.resources .meter')).toHaveCount(3);
    await expect(page.locator('.map-panel, .minimap, .loadout')).toHaveCount(0);
    await expect(page.locator('.top-actions .icon-button:visible')).toHaveCount(1);
    await expect(page.locator('.wave-hud strong')).toHaveText('WAVE 01');
    await expect(page.locator('[data-wave-description]')).toContainText('FIRST RESPONSE');
    await expect(page.locator('.wave-announcement')).toHaveCount(0);
    await stabilizeGameplay(page);

    for (const viewport of [viewports[0], viewports[1]]) {
      await page.setViewportSize(viewport);
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const layout = await page.evaluate(() => {
        const box = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
        const hud = box('.hud-bottom');
        const stick = box('.drive-stick');
        const fire = box('.touch-key[data-control="fire"]');
        const boost = box('.touch-key[data-control="boost"]');
        const wave = box('.wave-hud');
        const overlaps = (a: DOMRect, b: DOMRect) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
        return {
          width: innerWidth, height: innerHeight,
          scrollWidth: document.documentElement.scrollWidth, scrollHeight: document.documentElement.scrollHeight,
          controls: [stick, fire, boost].map(({ left, right, top, bottom, width, height }) => ({ left, right, top, bottom, width, height })),
          controlsFit: [stick, fire, boost].every(r => r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight),
          controlsAboveScreen: false,
          controlsBelowHud: [stick, fire, boost].every(rect => hud.bottom <= rect.top),
          hudControlsOverlap: [stick, fire, boost].some(rect => overlaps(hud, rect)),
          waveBackground: getComputedStyle(document.querySelector('.wave-hud')!).backgroundColor,
          waveSize: { height: wave.height, width: wave.width },
          touchHeight: innerHeight - stick.top,
          touchRatio: (innerHeight - stick.top) / innerHeight,
        };
      });
      expect(layout.scrollWidth).toBe(layout.width);
      expect(layout.scrollHeight).toBe(layout.height);
      expect(layout.controlsFit).toBe(true);
      expect(layout.controlsBelowHud).toBe(true);
      expect(layout.hudControlsOverlap).toBe(false);
      expect(layout.touchRatio).toBeLessThan(0.25);
      expect(layout.controls[0].width).toBeLessThanOrEqual(82);
      expect(layout.controls[1].width).toBeLessThanOrEqual(72);
      expect(layout.controls[2].width).toBeLessThanOrEqual(48);
      expect(layout.waveBackground).toBe('rgba(0, 0, 0, 0)');
      expect(layout.waveSize.height).toBeLessThan(30);
      await expectHudFit(page);
      await saveShot(page, `gameplay-${viewport.width}x${viewport.height}`);
    }

    for (const viewport of [viewports[0], viewports[1]]) {
      await page.setViewportSize(viewport);
      await showBossWarning(page);
      await expectHudFit(page);
      await saveShot(page, `gameplay-warden-${viewport.width}x${viewport.height}`);
    }

    await page.keyboard.press('Escape');
    await expect(page.getByRole('heading', { name: 'Run paused' })).toBeVisible();
    await expect(page.locator('.pause-tools [data-action="sound"]')).toBeVisible();
    await expect(page.locator('.pause-tools [data-action="fullscreen"]')).toBeVisible();
    expect(errors).toEqual([]);
  });
});

test.describe('minimal HUD on desktop', () => {
  test('the pause-only toolbar and transparent wave label fit at 1080p and 1440p', async ({ page }) => {
    test.setTimeout(90000);
    const errors = await openGarage(page);
    for (const viewport of [viewports[2], viewports[3]]) {
      await page.setViewportSize(viewport);
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      await expectViewportFit(page);
      await saveShot(page, `menu-${viewport.width}x${viewport.height}`);
    }

    await page.getByRole('button', { name: 'Play' }).click();
    await expect(page.locator('.shell')).toHaveAttribute('data-phase', 'playing');
    await expect(page.locator('.top-actions .icon-button:visible')).toHaveCount(1);
    await expect(page.locator('.resources .meter')).toHaveCount(3);
    await expect(page.locator('.map-panel, .minimap, .loadout')).toHaveCount(0);
    await stabilizeGameplay(page);

    for (const viewport of [viewports[2], viewports[3]]) {
      await page.setViewportSize(viewport);
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const layout = await page.evaluate(() => ({
        width: innerWidth,
        height: innerHeight,
        scrollWidth: document.documentElement.scrollWidth,
        scrollHeight: document.documentElement.scrollHeight,
        waveBackground: getComputedStyle(document.querySelector('.wave-hud')!).backgroundColor,
        waveHeight: document.querySelector('.wave-hud')!.getBoundingClientRect().height,
        pauseButtonInsideViewport: (() => {
          const r = document.querySelector('[data-action="pause"]')!.getBoundingClientRect();
          return r.left >= innerWidth - r.width - 48 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight;
        })(),
      }));
      expect(layout.scrollWidth).toBe(layout.width);
      expect(layout.scrollHeight).toBe(layout.height);
      expect(layout.waveBackground).toBe('rgba(0, 0, 0, 0)');
      expect(layout.waveHeight).toBeLessThan(30);
      expect(layout.pauseButtonInsideViewport).toBe(true);
      await expectHudFit(page);
      await saveShot(page, `gameplay-${viewport.width}x${viewport.height}`);
    }

    for (const viewport of [viewports[2], viewports[3]]) {
      await page.setViewportSize(viewport);
      await showBossWarning(page);
      await expectHudFit(page);
      const bossLayout = await page.evaluate(() => ({
        height: document.querySelector('.boss-hud')!.getBoundingClientRect().height,
        trackHeight: document.querySelector('.boss-track')!.getBoundingClientRect().height,
      }));
      expect(bossLayout.height).toBeLessThan(52);
      expect(bossLayout.trackHeight).toBeLessThan(8);
      await saveShot(page, `gameplay-warden-${viewport.width}x${viewport.height}`);
    }
    expect(errors).toEqual([]);
  });
});
