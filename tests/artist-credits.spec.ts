import { test, expect } from './helpers/returning-user';
import { wav } from './helpers/audio';
import type { Locator, Page } from '@playwright/test';

async function clickComma(page: Page, credits: Locator) {
  const comma = await credits.evaluate((element) => {
    const node = [...element.childNodes].find(
      (child) => child.nodeType === Node.TEXT_NODE && child.textContent?.includes(','),
    );
    if (!node) throw new Error('Missing plain comma');
    const range = document.createRange();
    range.setStart(node, 0);
    range.setEnd(node, 1);
    const box = range.getBoundingClientRect();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  });
  await page.mouse.click(comma.x, comma.y);
}

test('collaborators open independently in library, album, player and queue', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('wave-animations-enabled', 'false');
    localStorage.setItem('wave-automatic-lyrics', 'false');
  });
  await page.goto('/Library');
  await page.getByLabel('Import audio files').setInputFiles({
    name: 'Together.wav',
    mimeType: 'audio/wav',
    buffer: wav('Together', 30, 8000, 16, 'Alice, Bob', 'Duet'),
  });
  await expect(page.getByRole('status')).toContainText('1 track added');
  const row = page.locator('.song-row').filter({ hasText: 'Together' });
  const credits = row.locator('.artist-credits');
  await expect(credits).toHaveText('Alice, Bob');
  await expect(credits.getByRole('button')).toHaveText(['Alice', 'Bob']);
  const url = page.url();
  await clickComma(page, credits);
  await expect(page).toHaveURL(url);
  await expect(page.getByRole('contentinfo', { name: 'Music player' })).toHaveCount(0);
  await credits.getByRole('button', { name: 'Open artist Bob' }).click();
  await expect(page.getByRole('heading', { name: 'Bob', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Play Together by Alice, Bob' })).toBeVisible();
  await page.goto('/Library');
  await page.getByRole('button', { name: 'Play Together by Alice, Bob' }).click();
  const compact = page.locator('.compact-title-open');
  await expect(compact.locator('.artist-credits')).toHaveText('Alice, Bob');
  await clickComma(page, compact.locator('.artist-credits'));
  await expect(page.getByRole('dialog', { name: 'Now playing' })).toHaveCount(0);
  const alice = compact.getByRole('button', { name: 'Open artist Alice' });
  await alice.focus();
  await expect(alice).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Alice', exact: true })).toBeVisible();
  await page
    .getByRole('contentinfo', { name: 'Music player' })
    .getByRole('button', { name: 'Show queue' })
    .click();
  const queue = page.getByRole('dialog', { name: 'Queue' });
  const queueCredits = queue.locator('.queue-entry__artists');
  await expect(queueCredits).toHaveText('Alice, Bob');
  await clickComma(page, queueCredits);
  await expect(queue).toBeVisible();
  await queueCredits.getByRole('button', { name: 'Open artist Bob' }).click();
  await expect(page.getByRole('heading', { name: 'Bob', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Browse albums' }).click();
  const album = page.locator('.album-card').filter({ hasText: 'Duet' }).first();
  await expect(album.locator('.artist-credits')).toHaveText('Alice, Bob');
  await album.getByRole('button', { name: 'Open artist Alice' }).click();
  await expect(page.getByRole('heading', { name: 'Alice', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Open now playing' }).click();
  const stage = page.locator('.stage-metadata .artist-credits');
  await expect(stage).toHaveText('Alice, Bob');
  await stage.getByRole('button', { name: 'Open artist Bob' }).click();
  await expect(page.getByRole('heading', { name: 'Bob', exact: true })).toBeVisible();
});

test('comma names stay one artist and credits have no extra spacing', async ({ page }) => {
  await page.goto('/Library');
  await page.getByLabel('Import audio files').setInputFiles([
    {
      name: 'A.wav',
      mimeType: 'audio/wav',
      buffer: wav('Together', 30, 8000, 16, 'Alice, Bob', 'Duet'),
    },
    {
      name: 'B.wav',
      mimeType: 'audio/wav',
      buffer: wav('Creator', 30, 8000, 16, 'Tyler, the Creator', 'Album'),
    },
  ]);
  await expect(page.getByRole('status')).toContainText('2 tracks added');
  const credits = page
    .locator('.song-row')
    .filter({ hasText: 'Together' })
    .locator('.artist-credits');
  const space = await credits.evaluate((el) => {
    const buttons = el.querySelectorAll('button');
    const range = document.createRange();
    range.selectNode(el.childNodes[1]);
    return (
      buttons[1].getBoundingClientRect().left -
      buttons[0].getBoundingClientRect().right -
      range.getBoundingClientRect().width
    );
  });
  expect(Math.abs(space)).toBeLessThan(2);
  const creator = page
    .locator('.song-row')
    .filter({ hasText: 'Creator' })
    .locator('.artist-credits');
  await expect(creator.getByRole('button')).toHaveCount(1);
  await creator.getByRole('button', { name: 'Open artist Tyler, the Creator' }).click();
  await expect(
    page.getByRole('heading', { name: 'Tyler, the Creator', exact: true }),
  ).toBeVisible();
});

test('the workspace stays clear of the player', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 800 });
  await page.goto('/Library');
  await page.getByLabel('Import audio files').setInputFiles({
    name: 'long.wav',
    mimeType: 'audio/wav',
    buffer: wav(
      'A very long song name to check the player does not cover content',
      30,
      8000,
      16,
      'Artist',
      'Album',
    ),
  });
  await page.locator('.song-row .song-name').click();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const row = await page.locator('.song-row').boundingBox();
  const player = await page.locator('.player-bar').boundingBox();
  expect(row!.y + row!.height).toBeLessThanOrEqual(player!.y);
});
