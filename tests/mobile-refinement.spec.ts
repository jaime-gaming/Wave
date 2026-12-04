import { test, expect } from './helpers/returning-user';
import { wav } from './helpers/audio';

for (const width of [320, 390, 430, 700, 1000]) {
  test(`Home add music and favorites do not overlap at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    const button = page.locator('.home-overview .add-menu-trigger');
    const favorite = page.locator('.home-shortcut').last();
    await expect(button).toBeVisible();
    const add = (await button.boundingBox())!;
    const fav = (await favorite.boundingBox())!;
    const intersects =
      add.x < fav.x + fav.width &&
      add.x + add.width > fav.x &&
      add.y < fav.y + fav.height &&
      add.y + add.height > fav.y;
    expect(intersects).toBe(false);
    await button.click();
    const panel = page.locator('.home-overview .add-menu-panel');
    await expect(panel).toBeVisible();
    const menu = (await panel.boundingBox())!;
    const movedFavorite = (await favorite.boundingBox())!;
    expect(menu.y + menu.height).toBeLessThanOrEqual(movedFavorite.y + 1);
    await favorite.click();
    await expect(page.locator('.home-overview .add-menu-panel')).not.toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
  });
}

test('dependent choices cannot be turned on without their main feature', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Open settings', exact: true }).click();
  await page.getByRole('button', { name: 'Lyrics', exact: true }).click();
  const main = page.getByRole('switch', { name: 'Automatic lyrics' });
  const extra = page.getByRole('switch', { name: 'Try more lyrics sources' });
  await expect(extra).toBeDisabled();
  await main.click();
  await expect(extra).toBeEnabled();
  await extra.click();
  await main.click();
  await expect(extra).toBeDisabled();
  await expect(extra).toHaveAttribute('aria-checked', 'false');
  await page.getByRole('button', { name: 'Back to settings', exact: true }).click();
  await page
    .locator('.settings-menu-grid')
    .getByRole('button', { name: 'Library', exact: true })
    .click();
  const advanced = page.getByText('Advanced options', { exact: true });
  await expect(advanced).toHaveAttribute('aria-disabled', 'true');
  await advanced.click();
  await expect(advanced.locator('..')).not.toHaveAttribute('open');
});

test('queue keeps scrolling separate from the reorder handle', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/');
  await page
    .getByLabel('Import audio files')
    .setInputFiles({ name: 'Signal.wav', mimeType: 'audio/wav', buffer: wav('Signal', 120) });
  await expect(page.getByRole('status')).toContainText('1 track added');
  await page.getByRole('button', { name: 'Play Signal by Wave Tests', exact: true }).click();
  await page.getByRole('button', { name: 'Show queue', exact: true }).click();
  const queue = page.getByRole('dialog', { name: 'Queue', exact: true });
  await expect(queue.locator('.queue-entry__play')).toHaveCSS('touch-action', 'pan-y');
  const grip = queue.getByRole('button', { name: 'Move Signal in queue' });
  await expect(grip).toHaveCSS('touch-action', 'none');
  const box = (await grip.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(44);
});
