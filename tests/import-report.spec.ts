import { test, expect } from './helpers/returning-user';
import { wav } from './helpers/audio';

// These tests interact with the Import finished dialog itself.
test.use({ autoDismissImportReport: false });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('wave-mix-v2') === null) localStorage.setItem('wave-mix-v2', 'false');
    if (localStorage.getItem('wave-autoplay') === null)
      localStorage.setItem('wave-autoplay', 'false');
  });
});

const file = (title: string) => ({
  name: `${title}.wav`,
  mimeType: 'audio/wav',
  buffer: wav(title, 4),
});

async function openLibrary(page: import('@playwright/test').Page) {
  await page.goto('/');
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('button', { name: 'Library', exact: true })
    .click();
}

test('an import lists what was added, what failed and how much space it took', async ({ page }) => {
  await openLibrary(page);
  await page
    .getByLabel('Import audio files')
    .setInputFiles([
      file('Signal'),
      { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('definitely not audio') },
    ]);
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Import finished' })).toBeVisible();
  await expect(dialog.getByText('Songs added', { exact: true }).first()).toBeVisible();
  await expect(dialog.getByText('Signal', { exact: true }).first()).toBeVisible();
  await expect(dialog.getByText('notes.txt')).toBeVisible();
  await expect(dialog.getByText('Wave does not import this format')).toBeVisible();
  await expect(dialog.getByText('Not imported', { exact: true }).first()).toBeVisible();
  await expect(dialog.getByText('Added audio', { exact: true }).first()).toBeVisible();
  await expect(dialog.getByText('Space used', { exact: true }).first()).toBeVisible();
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('button', { name: 'Play Signal by Wave Tests' })).toBeVisible();
});

test('a transient failure is retried without duplicating saved songs', async ({ page }) => {
  await page.addInitScript(() => {
    let calls = 0;
    const original = crypto.subtle.digest.bind(crypto.subtle);
    crypto.subtle.digest = async (algorithm: AlgorithmIdentifier, data: BufferSource) => {
      calls += 1;
      if (calls === 1) throw new DOMException('simulated read failure', 'OperationError');
      return original(algorithm, data);
    };
  });
  await openLibrary(page);
  await page.getByLabel('Import audio files').setInputFiles([file('Broken'), file('Signal')]);
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Import finished' })).toBeVisible();
  await expect(dialog.getByText('Broken.wav')).toBeVisible();
  await expect(dialog.getByText('The file could not be read')).toBeVisible();
  await dialog.getByRole('button', { name: 'Try the failed files again' }).click();
  await expect(dialog.getByRole('heading', { name: 'Import finished' })).toBeVisible();
  await expect(dialog.getByText('Broken', { exact: true }).first()).toBeVisible();
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('button', { name: 'Play Broken by Wave Tests' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Play Signal by Wave Tests' })).toBeVisible();
});

test('importing the same files again keeps a single copy and says so', async ({ page }) => {
  await openLibrary(page);
  await page.getByLabel('Import audio files').setInputFiles([file('Signal')]);
  await page.getByRole('dialog').getByRole('button', { name: 'Done' }).click();
  await page.getByLabel('Import audio files').setInputFiles([file('Signal')]);
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'Import finished' })).toBeVisible();
  await expect(dialog.getByText('Nothing was imported.')).toBeVisible();
  await expect(dialog.getByText('Already in your library', { exact: true }).first()).toBeVisible();
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('button', { name: 'Play Signal by Wave Tests' })).toHaveCount(1);
});
