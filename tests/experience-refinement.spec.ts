import { expect, test } from '@playwright/test';
import { wav } from './helpers/audio';

test('the welcome Mix demo is interactive and does not change the Mix preference', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Get started' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  const mix = page.getByRole('switch', { name: 'Mix', exact: true });
  const before = await mix.getAttribute('aria-checked');
  await page.getByRole('button', { name: 'Preview a Mix' }).click();
  await expect(page.getByRole('button', { name: 'Stop Mix preview' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.locator('.welcome-preview-mix')).toHaveClass(/is-demonstrating/);
  await expect(mix).toHaveAttribute('aria-checked', before!);
  await expect(
    page.getByText('Visual demonstration only; no sound or music is played.'),
  ).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('search finds a saved lyric phrase locally and prefers the title match', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => localStorage.setItem('wave-welcome-done', 'true'));
  await page.goto('/');
  await page.getByLabel('Import audio files').setInputFiles([
    { name: 'Signal.wav', mimeType: 'audio/wav', buffer: wav('Signal', 10) },
    { name: 'city.wav', mimeType: 'audio/wav', buffer: wav('City slows beneath', 10) },
  ]);
  await expect(page.getByRole('status')).toContainText('2 tracks added');
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('wave-library');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const tx = db.transaction('tracks', 'readwrite');
    const store = tx.objectStore('tracks');
    const request = store.getAll();
    request.onsuccess = () => {
      const track = request.result.find((item) => item.title === 'Signal');
      store.put({
        ...track,
        lyrics: {
          raw: 'The city slows beneath the lights',
          source: 'local',
          offsetMs: 0,
          lines: [{ text: 'The city slows beneath the lights' }],
        },
      });
    };
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  });
  await page.reload();
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('button', { name: 'Search', exact: true })
    .click();
  await page.getByRole('searchbox', { name: 'Search library' }).fill('city slows beneath');
  const results = page.getByRole('region', { name: 'Song results' });
  await expect(results.getByRole('button', { name: 'Play Signal by Wave Tests' })).toBeVisible();
  const playButtons = results.locator('button[aria-label^="Play "]');
  await expect(playButtons.first()).toHaveAttribute('aria-label', 'Play City slows beneath');
});

test('the player morph changes icon size and glow during flight rather than at handoff', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => localStorage.setItem('wave-welcome-done', 'true'));
  await page.goto('/');
  await page.getByLabel('Import audio files').setInputFiles({
    name: 'Signal.wav',
    mimeType: 'audio/wav',
    buffer: wav('Signal', 30),
  });
  await expect(page.getByRole('status')).toContainText('1 track added');
  await page.getByRole('button', { name: 'Play Signal by Wave Tests', exact: true }).click();
  await page
    .locator('.player-bar')
    .getByRole('button', { name: 'Open now playing' })
    .evaluate((button) => {
      button.addEventListener(
        'click',
        () => {
          const samples: { glow: number; icon: number }[] = [];
          (window as unknown as { morphSamples: typeof samples }).morphSamples = samples;
          const start = performance.now();
          const frame = () => {
            const ghost = document.querySelector<HTMLElement>('.player-morph-control--play');
            const glow = ghost?.querySelectorAll<HTMLElement>('.player-morph-shadow')[1];
            const icon = ghost?.querySelector<HTMLElement>('.player-morph-icon');
            if (ghost && glow && icon && getComputedStyle(ghost).visibility === 'visible')
              samples.push({
                glow: Number(getComputedStyle(glow).opacity),
                icon: icon.getBoundingClientRect().width,
              });
            if (performance.now() - start < 750) requestAnimationFrame(frame);
          };
          requestAnimationFrame(frame);
        },
        { once: true },
      );
    });
  await page.locator('.player-bar').getByRole('button', { name: 'Open now playing' }).click();
  await expect(page.locator('.stage-play')).toBeVisible();
  const samples = await page.evaluate(
    () => (window as unknown as { morphSamples: { glow: number; icon: number }[] }).morphSamples,
  );
  expect(samples.some((sample) => sample.glow > 0.05 && sample.glow < 0.95)).toBe(true);
  expect(new Set(samples.map((sample) => Math.round(sample.icon * 10))).size).toBeGreaterThan(1);
});
