// Wave asks for feedback only when a feature is actually used; plain page
// visits never prompt, and the answer stays on this device (see LocalFeedback).
import { expect, test } from './helpers/returning-user';
import { wav } from './helpers/audio';

const seedEligibleFeedback = () => {
  localStorage.setItem(
    'wave-local-feature-feedback-v1',
    JSON.stringify({ firstSeen: Date.now() - 10 * 86400000, nextAt: 0, uses: 12, ratings: [] }),
  );
  Math.random = () => 0;
};

test('the opinion prompt works on Search', async ({ page }) => {
  await page.addInitScript(seedEligibleFeedback);
  await page.goto('/Search?q=wave');
  const card = page.locator('.local-feedback');
  await expect(card).toContainText('What do you think of Search?');
  await expect(card.getByRole('button', { name: 'I like it' })).toBeVisible();
  await expect(card.getByRole('button', { name: 'It could be better' })).toBeVisible();
  await card.getByRole('button', { name: 'I like it' }).click();
  await expect(card).toContainText('Thank you for your feedback');
  await card.getByRole('button', { name: 'Done' }).click();
  await expect(card).toHaveCount(0);
});

test('the opinion prompt works on Library', async ({ page }) => {
  await page.addInitScript(seedEligibleFeedback);
  await page.goto('/');
  await page
    .getByLabel('Import audio files')
    .setInputFiles({ name: 'Signal.wav', mimeType: 'audio/wav', buffer: wav('Signal', 30) });
  await expect(page.getByRole('status')).toContainText('1 track added');
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('button', { name: 'Library', exact: true })
    .click();
  await page.getByRole('button', { name: 'Favorite Signal', exact: true }).click();
  const card = page.locator('.local-feedback');
  await expect(card).toContainText('What do you think of Library?');
  await card.getByRole('button', { name: 'Close' }).click();
  await expect(card).toHaveCount(0);
});

test('the opinion prompt works on Remix', async ({ page }) => {
  await page.addInitScript(seedEligibleFeedback);
  await page.goto('/');
  await page
    .getByLabel('Import audio files')
    .setInputFiles({ name: 'Signal.wav', mimeType: 'audio/wav', buffer: wav('Signal', 30) });
  await expect(page.getByRole('status')).toContainText('1 track added');
  // The Remix page renders an empty state until some listening is recorded.
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open('wave-library');
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    const tx = db.transaction(['tracks', 'plays'], 'readwrite');
    const getAll = tx.objectStore('tracks').getAll();
    const trackId: string = await new Promise((resolve, reject) => {
      getAll.onsuccess = () => resolve(getAll.result[0].id);
      getAll.onerror = () => reject(getAll.error);
    });
    const now = Date.now();
    for (let i = 0; i < 3; i++)
      tx.objectStore('plays').put({
        id: `seed-play-${i}`,
        trackId,
        at: now - i * 60_000,
        seconds: 120,
        completed: true,
      });
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  });
  await page.goto('/Remix');
  await page.getByRole('button', { name: /Listening time/ }).click();
  const card = page.locator('.local-feedback');
  await expect(card).toContainText('What do you think of Remix?');
  await card.getByRole('button', { name: 'Close' }).click();
  await expect(card).toHaveCount(0);
});

test('plain page visits never prompt', async ({ page }) => {
  await page.addInitScript(seedEligibleFeedback);
  for (const path of ['/', '/Settings']) {
    await page.goto(path);
    await expect(page.locator('.local-feedback')).toHaveCount(0);
  }
});

test('a question can appear in the full player above its content', async ({ page }) => {
  await page.addInitScript(seedEligibleFeedback);
  await page.goto('/');
  await page
    .getByLabel('Import audio files')
    .setInputFiles({ name: 'Signal.wav', mimeType: 'audio/wav', buffer: wav('Signal', 30) });
  await expect(page.getByRole('status')).toContainText('1 track added');
  await page.getByRole('button', { name: 'Play Signal by Wave Tests', exact: true }).click();
  await page.getByRole('button', { name: 'Open now playing' }).click();
  const dialog = page.getByRole('dialog', { name: 'Now playing' });
  await expect(dialog.locator('.local-feedback')).toContainText(
    'What do you think of Now playing?',
  );
  await expect(dialog.locator('.local-feedback')).toBeVisible();
});
