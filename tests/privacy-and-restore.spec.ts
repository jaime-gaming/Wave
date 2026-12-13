import { expect, test } from './helpers/returning-user';
import { wav } from './helpers/audio';
import { readFile } from 'node:fs/promises';

test('privacy choices persist and stop feedback counting', async ({ page }) => {
  await page.goto('/Settings/Privacy');
  const mood = page.getByRole('switch', { name: 'Mood Engine' });
  const feedback = page.getByRole('switch', { name: 'Feedback questions' });
  await expect(mood).toHaveAttribute('aria-checked', 'true');
  await mood.click();
  await feedback.click();
  await expect(feedback).toHaveAttribute('aria-checked', 'false');
  const before = await page.evaluate(() => localStorage.getItem('wave-local-feature-feedback-v1'));
  await page.evaluate(() =>
    window.dispatchEvent(new CustomEvent('wave:feature-used', { detail: 'Search' })),
  );
  expect(await page.evaluate(() => localStorage.getItem('wave-local-feature-feedback-v1'))).toBe(
    before,
  );
  await page.reload();
  await expect(mood).toHaveAttribute('aria-checked', 'false');
  await expect(feedback).toHaveAttribute('aria-checked', 'false');
  await feedback.click();
  await expect(feedback).toHaveAttribute('aria-checked', 'true');
});

test('adds a protected copy to a library without removing the existing song', async ({
  page,
  browser,
}) => {
  test.setTimeout(90_000);
  await page.goto('/');
  await page
    .getByLabel('Import audio files')
    .setInputFiles({ name: 'Copy song.wav', mimeType: 'audio/wav', buffer: wav('Copy song', 3) });
  await expect(page.getByRole('status')).toContainText('1 track added');
  await page.goto('/Settings/Storage');
  const card = page.locator('.storage-backup');
  await card.getByLabel('Password for your copy').fill('a secure test password');
  await card.getByLabel('Confirm password').fill('a secure test password');
  const downloading = page.waitForEvent('download');
  await card.getByRole('button', { name: 'Save a copy' }).click();
  const bytes = await readFile((await (await downloading).path())!);
  const context = await browser.newContext();
  try {
    await context.addInitScript(() => localStorage.setItem('wave-welcome-done', 'true'));
    const target = await context.newPage();
    await target.goto('/');
    await target
      .getByLabel('Import audio files')
      .setInputFiles({ name: 'Existing.wav', mimeType: 'audio/wav', buffer: wav('Existing', 4) });
    await expect(target.getByRole('status')).toContainText('1 track added');
    await target.goto('/Settings/Storage');
    await target.getByLabel('Open a copy').setInputFiles({
      name: 'copy.wavebackup',
      mimeType: 'application/octet-stream',
      buffer: bytes,
    });
    const dialog = target.getByRole('dialog', { name: 'Restore your library' });
    await dialog.getByLabel('Password for your copy').fill('a secure test password');
    await dialog.getByRole('button', { name: 'Check my copy' }).click();
    await expect(dialog.getByText(/Songs to restore: 1/)).toBeVisible();
    await dialog.getByLabel('I compared the security code.').check();
    const reloaded = target.waitForEvent('load');
    await dialog.getByRole('button', { name: 'Restore library' }).click();
    await reloaded;
    await expect
      .poll(() =>
        target.evaluate(
          async () =>
            new Promise<string[]>((resolve, reject) => {
              const open = indexedDB.open('wave-library');
              open.onerror = () => reject(open.error);
              open.onsuccess = () => {
                const db = open.result;
                const get = db.transaction('tracks').objectStore('tracks').getAll();
                get.onsuccess = () => {
                  resolve(get.result.map((track) => track.title).sort());
                  db.close();
                };
                get.onerror = () => reject(get.error);
              };
            }),
        ),
      )
      .toEqual(['Copy song', 'Existing']);
  } finally {
    await context.close();
  }
});

test('privacy offers real online search controls and a documentation link', async ({ page }) => {
  await page.goto('/Settings/Privacy');
  const automatic = page.getByRole('switch', { name: 'Online features' });
  await expect(automatic).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByRole('switch', { name: 'Automatic lyrics' })).toHaveCount(0);
  await automatic.click();
  await expect(automatic).toHaveAttribute('aria-checked', 'false');
  await expect(
    page.locator('.settings-submenu').getByRole('link', { name: 'Documentation' }),
  ).toHaveAttribute('href', '/docs/');
  await page.reload();
  await expect(automatic).toHaveAttribute('aria-checked', 'false');
});

test('desktop offers download rather than WhatsApp sharing', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await page
    .getByLabel('Import audio files')
    .setInputFiles({ name: 'Desktop.wav', mimeType: 'audio/wav', buffer: wav('Desktop', 30) });
  await expect(page.getByRole('status')).toContainText('1 track added');
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('button', { name: 'Library', exact: true })
    .click();
  await page.getByRole('button', { name: 'Options for Desktop' }).click();
  await expect(page.getByRole('button', { name: 'Share a clip' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Download a clip' }).click();
  const dialog = page.getByRole('dialog', { name: 'Download a clip' });
  await expect(dialog.getByText(/WhatsApp/)).toHaveCount(0);
  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Create clip' }).click();
  expect((await download).suggestedFilename()).toMatch(/^wave-clip\.(webm|mp4)$/);
  await expect(dialog.getByRole('link', { name: 'Download clip' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Share clip' })).toHaveCount(0);
});

test('automatic online switch pauses lyrics requests and resumes them when enabled', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('wave-welcome-done', 'true');
    localStorage.setItem('wave-lyrics-consent-v1', 'true');
    localStorage.setItem('wave-auto-lyrics', 'true');
    localStorage.setItem('wave-automatic-online', 'false');
  });
  let searches = 0;
  await page.route('https://lrclib.net/**', async (route) => {
    searches++;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: '[]',
      headers: { 'Access-Control-Allow-Origin': '*' },
    });
  });
  await page.goto('/');
  await page
    .getByLabel('Import audio files')
    .setInputFiles({ name: 'Privacy.wav', mimeType: 'audio/wav', buffer: wav('Privacy', 30) });
  await expect(page.getByRole('status')).toContainText('1 track added');
  await page.waitForTimeout(2500);
  expect(searches).toBe(0);
  await page.goto('/Settings/Privacy');
  await page.getByRole('switch', { name: 'Online features' }).click();
  await expect.poll(() => searches, { timeout: 10000 }).toBeGreaterThan(0);
});

test('turning online features off locks online choices and restores them without touching local music', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('wave-lyrics-consent-v1', 'true');
    localStorage.setItem('wave-auto-lyrics', 'true');
    localStorage.setItem('wave-video-clip', 'true');
    localStorage.setItem('wave-complete-details', 'on');
  });
  let outgoing = 0;
  await page.route(
    /^https:\/\/(lrclib\.net|itunes\.apple\.com|i\.ytimg\.com|.*piped.*|.*invidious.*)\//,
    async (route) => {
      outgoing++;
      await route.abort();
    },
  );
  await page.goto('/Settings/Privacy');
  await page.getByRole('switch', { name: 'Online features' }).click();
  const before = outgoing;
  await page.goto('/');
  await page
    .getByLabel('Import audio files')
    .setInputFiles({ name: 'Local.wav', mimeType: 'audio/wav', buffer: wav('Local', 30) });
  await expect(page.getByRole('status')).toContainText('1 track added');
  await page.goto('/Settings/Lyrics');
  const lyrics = page.getByRole('switch', { name: 'Automatic lyrics' });
  await expect(lyrics).toBeDisabled();
  await expect(lyrics).toHaveAttribute('aria-checked', 'false');
  await page.goto('/Settings/Playback');
  const video = page.getByRole('switch', { name: 'Video clip' });
  await expect(video).toBeDisabled();
  await expect(video).toHaveAttribute('aria-checked', 'false');
  await page.goto('/Settings/Library');
  const fill = page.getByRole('switch', { name: 'Find details' });
  await expect(fill).toBeDisabled();
  await expect(fill).toHaveAttribute('aria-checked', 'false');
  await page.waitForTimeout(2500);
  expect(outgoing).toBe(before);
  await page.goto('/Settings/Privacy');
  await page.getByRole('switch', { name: 'Online features' }).click();
  await page.goto('/Settings/Lyrics');
  await expect(lyrics).toBeEnabled();
  await expect(lyrics).toHaveAttribute('aria-checked', 'true');
  await page.goto('/Settings/Playback');
  await expect(video).toHaveAttribute('aria-checked', 'true');
  await page.goto('/Settings/Library');
  await expect(fill).toHaveAttribute('aria-checked', 'true');
  await page.goto('/Library');
  await expect(page.getByText('Local', { exact: true }).first()).toBeVisible();
});

test('the online choice reaches other tabs and removes an active YouTube player', async ({
  page,
  context,
}) => {
  await page.goto('/');
  await page.evaluate(async () => {
    const open = indexedDB.open('wave-library');
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('tracks', 'readwrite');
      tx.objectStore('tracks').put({
        id: 'yt-abcdefghijk',
        title: 'Online song',
        artist: 'Artist',
        album: 'YouTube',
        duration: 120,
        fileName: 'YouTube',
        size: 0,
        addedAt: Date.now(),
        favorite: false,
        source: 'youtube',
        videoId: 'abcdefghijk',
        artwork: 'https://i.ytimg.com/vi/abcdefghijk/mqdefault.jpg',
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  });
  const other = await context.newPage();
  let remote = 0;
  await other.route(/^https:\/\/(.*youtube.*|i\.ytimg\.com)\//, async (route) => {
    remote++;
    await route.abort();
  });
  await other.goto('/Library');
  await other
    .getByRole('button', { name: 'Play Online song by Artist · YouTube', exact: true })
    .click();
  await expect(other.locator('iframe[src*="youtube"]')).toHaveCount(1);
  await page.goto('/Settings/Privacy');
  await page.getByRole('switch', { name: 'Online features' }).click();
  await expect(other.locator('iframe[src*="youtube"]')).toHaveCount(0);
  await expect(other.locator('img[src*="ytimg"]')).toHaveCount(0);
  const after = remote;
  await other.reload();
  await expect(
    other.getByRole('button', { name: /Online song by Artist.*offline/ }),
  ).toBeDisabled();
  await other.waitForTimeout(800);
  expect(remote).toBe(after);
  await other.close();
});

test('privacy remains usable on a small screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 480 });
  await page.goto('/Settings/Privacy');
  const toggle = page.getByRole('switch', { name: 'Online features' });
  await toggle.scrollIntoViewIfNeeded();
  await expect(toggle).toBeInViewport();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const docs = page.locator('.privacy-settings').getByRole('link', { name: 'Documentation' });
  await docs.scrollIntoViewIfNeeded();
  await expect(docs).toBeInViewport();
});
