import { test, expect, type Page } from './helpers/returning-user';
import { wav } from './helpers/audio';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('wave-mix-v2') === null) localStorage.setItem('wave-mix-v2', 'false');
    if (localStorage.getItem('wave-autoplay') === null)
      localStorage.setItem('wave-autoplay', 'false');
  });
});

const buffer = (title: string) => ({
  name: `${title}.wav`,
  mimeType: 'audio/wav',
  buffer: wav(title, 4),
});

async function importTracks(page: Page, titles: string[]) {
  await page.goto('/');
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('button', { name: 'Library', exact: true })
    .click();
  await page.getByLabel('Import audio files').setInputFiles(titles.map(buffer));
  for (const title of titles)
    await expect(page.getByRole('button', { name: `Play ${title} by Wave Tests` })).toBeVisible();
}

async function injectCovers(page: Page, colors: Record<string, string>) {
  await page.evaluate(async (paint) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const context = canvas.getContext('2d')!;
    const dataUrl = (color: string) => {
      context.fillStyle = color;
      context.fillRect(0, 0, 64, 64);
      context.fillStyle = 'rgba(255,255,255,0.35)';
      context.beginPath();
      context.arc(32, 32, 18, 0, Math.PI * 2);
      context.fill();
      return canvas.toDataURL('image/png');
    };
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('wave-library');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const transaction = db.transaction('tracks', 'readwrite');
    const store = transaction.objectStore('tracks');
    const all = await new Promise<Array<{ title: string } & Record<string, unknown>>>(
      (resolve, reject) => {
        const request = store.getAll();
        request.onsuccess = () =>
          resolve(request.result as Array<{ title: string } & Record<string, unknown>>);
        request.onerror = () => reject(request.error);
      },
    );
    for (const track of all) {
      const color = (paint as Record<string, string>)[track.title];
      if (color) store.put({ ...track, artwork: dataUrl(color) });
    }
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
    db.close();
  }, colors);
  await page.reload();
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
}

test('generated sleeves, equitable mosaic tiles and a persistent adjustable manual cover', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await importTracks(page, ['A', 'B', 'C', 'D']);
  await injectCovers(page, { A: '#c0392b', B: '#27ae60', C: '#2980b9', D: '#8e44ad' });

  // An empty playlist with no covers shows the generated Wave sleeve.
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('button', { name: 'Library', exact: true })
    .click();
  await page.getByRole('button', { name: 'Playlists', exact: true }).click();
  await page.getByRole('button', { name: 'Create playlist', exact: true }).click();
  const emptyForm = page.getByRole('dialog', { name: 'Create playlist', exact: true });
  await emptyForm.getByLabel('Playlist name').fill('Canvas');
  await emptyForm.getByRole('button', { name: 'Continue', exact: true }).click();
  await emptyForm.getByRole('button', { name: 'Create playlist', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Canvas', exact: true })).toBeVisible();
  const sleeve = page.locator('.playlist-detail .playlist-cover-editor .artwork img');
  await expect(sleeve).toBeVisible();
  await expect.poll(() => sleeve.getAttribute('src')).toMatch(/^data:image\/svg\+xml/);
  await expect(page.locator('.playlist-mosaic')).toHaveCount(0);

  // A playlist with three distinct covers divides the square into three tiles.
  await page.getByRole('button', { name: 'Back to playlists', exact: true }).click();
  await page.getByRole('button', { name: 'Create playlist', exact: true }).click();
  const form = page.getByRole('dialog', { name: 'Create playlist', exact: true });
  await form.getByLabel('Playlist name').fill('Trio');
  await form.getByRole('button', { name: 'Continue', exact: true }).click();
  await form.getByRole('button', { name: 'Create playlist', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Trio', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Add songs', exact: true }).click();
  const picker = page.getByRole('dialog', { name: 'Add songs', exact: true });
  for (const title of ['A', 'B', 'C'])
    await picker.getByRole('checkbox', { name: `${title} Wave Tests`, exact: true }).check();
  await picker.getByRole('button', { name: 'Add 3 songs', exact: true }).click();
  const mosaic = page.locator('.playlist-detail .playlist-mosaic');
  await expect(mosaic).toHaveAttribute('data-count', '3');
  await expect(mosaic.locator('img')).toHaveCount(3);

  // A manual cover, applied through the adjuster, survives adding more songs.
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 96;
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#8652a7';
    context.fillRect(0, 0, 96, 96);
    context.fillStyle = '#e6c6a3';
    context.fillRect(0, 48, 96, 48);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  await page.getByLabel('Artwork file').setInputFiles({
    name: 'cover.png',
    mimeType: 'image/png',
    buffer: Buffer.from(png, 'base64'),
  });
  const appliedImage = page.locator('.playlist-cover-editor .artwork img');
  await expect(appliedImage).toHaveCount(1);
  await expect(appliedImage).toHaveAttribute('src', /^data:image\/jpeg/);
  const applied = await appliedImage.getAttribute('src');
  expect(applied).toMatch(/^data:image\/jpeg/);
  const editor = page.locator('.playlist-inline-editor');
  await editor.getByRole('button', { name: 'Save playlist', exact: true }).click();
  await expect(page.locator('.playlist-cover-editor .artwork img')).toBeVisible();
  await expect(page.locator('.playlist-mosaic')).toHaveCount(0);

  await page.getByRole('button', { name: 'Add songs', exact: true }).click();
  const pickerAgain = page.getByRole('dialog', { name: 'Add songs', exact: true });
  await pickerAgain.getByRole('checkbox', { name: 'D Wave Tests', exact: true }).check();
  await pickerAgain.getByRole('button', { name: 'Add 1 song', exact: true }).click();
  // The listener's cover is untouched by the addition; no tiles appear.
  const manual = page.locator('.playlist-detail .playlist-cover-editor .artwork img');
  await expect(manual).toBeVisible();
  await expect(manual).toHaveAttribute('src', /^data:image\/jpeg/);
  await expect(page.locator('.playlist-mosaic')).toHaveCount(0);

  // The applied cover can be adjusted again after saving.
  await page.getByRole('button', { name: 'Edit playlist', exact: true }).click();
  await page.locator('.playlist-adjust-cover').click();
  const readjust = page.getByRole('dialog', { name: 'Adjust cover', exact: true });
  await expect(readjust).toBeVisible();
  await readjust.getByRole('button', { name: 'Apply framing', exact: true }).click();
  await page
    .locator('.playlist-inline-editor')
    .getByRole('button', { name: 'Save playlist' })
    .click();
  await expect(page.locator('.playlist-cover-editor .artwork img')).toBeVisible();

  // Wide screen sanity: nothing overflows horizontally.
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
  }
});
