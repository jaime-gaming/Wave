import { test, expect } from './helpers/returning-user';
for (const reduced of [false, true]) {
  test(`page motion rises from below and reduced-motion=${reduced}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: reduced ? 'reduce' : 'no-preference' });
    await page.addInitScript(() => {
      sessionStorage.setItem('wave-booted', '1');
      localStorage.setItem('wave-animations-enabled', 'true');
      localStorage.setItem('wave-automatic-lyrics', 'false');
    });
    await page.goto('/Library');
    await expect(page.getByLabel('Import audio files')).toBeEnabled();
    await expect(page.locator('.library-surface')).toHaveCSS('transform', 'none');
    await page.evaluate(() => {
      const samples: Array<{ x: number; y: number; exiting: boolean }> = [];
      Object.defineProperty(window, '__routeMotion', { value: samples });
      const button = [...document.querySelectorAll<HTMLButtonElement>('button')].find(
        (element) => element.textContent?.trim() === 'Search',
      );
      button?.addEventListener(
        'click',
        () => {
          const start = performance.now();
          const sample = () => {
            for (const target of document.querySelectorAll<HTMLElement>('.library-surface')) {
              const matrix = new DOMMatrixReadOnly(getComputedStyle(target).transform);
              samples.push({ x: matrix.m41, y: matrix.m42, exiting: target.inert });
            }
            if (performance.now() - start < 1800) requestAnimationFrame(sample);
          };
          requestAnimationFrame(sample);
        },
        { once: true },
      );
    });
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await expect(page.getByRole('searchbox', { name: 'Search library' })).toBeVisible();
    if (!reduced) {
      await expect
        .poll(() =>
          page.evaluate(() =>
            (
              window as unknown as { __routeMotion: Array<{ y: number; exiting: boolean }> }
            ).__routeMotion.some(({ y, exiting }) => !exiting && y > 1),
          ),
        )
        .toBe(true);
    }
    await expect(page.locator('.library-surface:not([inert])')).toHaveCSS('transform', 'none');
    const samples = await page.evaluate(
      () =>
        (window as unknown as { __routeMotion: Array<{ x: number; y: number; exiting: boolean }> })
          .__routeMotion,
    );
    if (reduced) expect(samples.every(({ x }) => Math.abs(x) < 0.1)).toBe(true);
    else {
      expect(samples.some(({ y, exiting }) => !exiting && y > 1)).toBe(true);
      expect(samples.every(({ x }) => Math.abs(x) < 0.1)).toBe(true);
    }
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    const playback = page.getByRole('button', { name: 'Playback', exact: true });
    await playback.focus();
    await playback.press('Enter');
    await expect(page.getByRole('switch', { name: 'Fix volume' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Settings', exact: true }).first()).toBeVisible();
    await expect(page.locator('.wave-ripple')).toHaveCount(0);
  });
}

test('settings navigation returns to the hub and the sidebar edge widens the rail', async ({
  page,
}) => {
  await page.setViewportSize({ width: 960, height: 900 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Playback', exact: true }).click();
  await expect(page.getByRole('switch', { name: 'Fix volume' })).toBeVisible();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Playback', exact: true })).toBeVisible();
  const rail = page.locator('.navigation-shell');
  const before = (await rail.boundingBox())!.width;
  await page.getByRole('button', { name: 'Widen sidebar' }).click();
  await expect.poll(async () => (await rail.boundingBox())!.width).toBeGreaterThan(before + 40);
  await expect(page.getByRole('group', { name: 'Collection shortcuts' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Browse albums' })).toBeVisible();
  await expect(
    page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button'),
  ).toHaveCount(4);
  await expect(page.getByRole('button', { name: 'Narrow sidebar' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('button', { name: 'Narrow sidebar' }).press('Enter');
  await expect.poll(async () => (await rail.boundingBox())!.width).toBeLessThan(before + 2);
});

test('artwork color preference persists and returns the app to the standard palette', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Appearance', exact: true }).click();
  const toggle = page.getByRole('switch', { name: 'Colors from album artwork' });
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
  const colorRow = toggle.locator('xpath=ancestor::div[contains(@class, "settings-switch-row")]');
  await expect(colorRow).toHaveCount(1);
  await expect(colorRow.locator('.settings-row-note')).toHaveCount(0);
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('wave-artwork-colors')))
    .toBe('false');
  await expect
    .poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue('--wave-hue')))
    .toBe('226');
  await page.reload();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Appearance', exact: true }).click();
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  await toggle.click();
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem('wave-artwork-colors')))
    .toBe('true');
});

test('the sidebar divider itself lights up when its edge is hovered', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 900 });
  await page.goto('/');
  const rail = page.locator('.navigation-shell');
  const edge = page.getByRole('button', { name: 'Widen sidebar' });
  const normal = await rail.evaluate((node) => getComputedStyle(node).borderRightColor);
  await edge.hover();
  await expect
    .poll(() => rail.evaluate((node) => getComputedStyle(node).borderRightColor))
    .not.toBe(normal);
  expect(await rail.evaluate((node) => getComputedStyle(node).borderRightWidth)).toBe('1px');
  expect(await edge.evaluate((node) => getComputedStyle(node, '::after').content)).toBe('none');
  await edge.click();
  await expect(page.getByRole('button', { name: 'Narrow sidebar' })).toBeVisible();
  await expect.poll(async () => Math.round((await rail.boundingBox())!.width)).toBe(480);
  const narrow = page.getByRole('button', { name: 'Narrow sidebar' });
  await page.mouse.move(700, 600);
  await expect
    .poll(() => rail.evaluate((node) => getComputedStyle(node).borderRightColor))
    .toBe(normal);
  await narrow.hover();
  await expect
    .poll(() => rail.evaluate((node) => getComputedStyle(node).borderRightColor))
    .not.toBe(normal);
  expect(await rail.evaluate((node) => getComputedStyle(node).borderRightWidth)).toBe('1px');
});
