import { settingsMenu, closeSettings } from './helpers/settings';
import { test, expect, type Page } from './helpers/returning-user';
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('wave-autoplay') === null)
      localStorage.setItem('wave-autoplay', 'false');
  });
});

import { wav } from './helpers/audio';
async function setup(
  page: Page,
  { mix = false, covers = false }: { mix?: boolean; covers?: boolean } = {},
) {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(
    ({ mix }) => {
      if (localStorage.getItem('wave-mix-v2') === null)
        localStorage.setItem('wave-mix-v2', String(mix));
      const Native = window.Audio,
        all: HTMLAudioElement[] = [];
      Object.defineProperty(window, '__mixAudio', { value: all });
      window.Audio = class extends Native {
        constructor(src?: string) {
          super(src);
          all.push(this);
        }
      };
    },
    { mix },
  );
  await page.route('https://lrclib.net/api/**', (r) => r.fulfill({ status: 404, body: '{}' }));
  await page.goto('/');
  await page.getByLabel('Import audio files').setInputFiles(
    ['A', 'B', 'C'].map((title) => {
      const duration = mix ? 20 : 120,
        buffer = wav(title, duration),
        offset = buffer.indexOf(Buffer.from('data')) + 8;
      if (mix && title === 'A') buffer.fill(0, offset + 18 * 8000 * 2);
      if (mix && title === 'B') buffer.fill(0, offset, offset + 2 * 8000 * 2);
      return { name: `${title}.wav`, mimeType: 'audio/wav', buffer };
    }),
  );
  await expect(page.getByRole('status')).toContainText('3 tracks added');
  if (covers) {
    await page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve) => {
        const r = indexedDB.open('wave-library');
        r.onsuccess = () => resolve(r.result);
      });
      const tx = db.transaction('tracks', 'readwrite'),
        store = tx.objectStore('tracks'),
        r = store.getAll();
      r.onsuccess = () => {
        for (const track of r.result) {
          const c = document.createElement('canvas');
          c.width = c.height = 24;
          const ctx = c.getContext('2d')!;
          ctx.fillStyle =
            track.title === 'A' ? '#cf4848' : track.title === 'B' ? '#4848cf' : '#48cf48';
          ctx.fillRect(0, 0, 24, 24);
          store.put({ ...track, artwork: c.toDataURL() });
        }
      };
      await new Promise<void>((resolve) => (tx.oncomplete = () => resolve()));
      db.close();
    });
    await page.reload();
  }
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('button', { name: 'Library', exact: true })
    .click();
  await page.getByRole('combobox', { name: 'Sort tracks' }).click();
  await page.getByRole('option', { name: 'Title A–Z' }).click();
  await page.getByRole('button', { name: 'Play all songs', exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as unknown as { __mixAudio: HTMLAudioElement[] }).__mixAudio.some(
          (a) => !a.paused && a.currentTime > 0.2,
        ),
      ),
    )
    .toBe(true);
}
const playing = (page: Page) =>
  page.evaluate(() => {
    const a = (window as unknown as { __mixAudio: HTMLAudioElement[] }).__mixAudio.find(
      (a) => !a.paused,
    )!;
    return { src: a.src, time: a.currentTime };
  });
test('queue reordering preserves native playback and survives reload, with keyboard and drag controls', async ({
  page,
}) => {
  await page.setViewportSize({ width: 960, height: 900 });
  await setup(page);
  const bar = page.locator('.player-bar');
  const oldLeft = (await bar.boundingBox())!.x;
  await page.getByRole('button', { name: 'Widen sidebar' }).click();
  await expect.poll(async () => (await bar.boundingBox())!.x).toBeGreaterThan(oldLeft + 40);
  await page.getByRole('button', { name: 'Narrow sidebar' }).click();
  await page.getByRole('button', { name: 'Show queue', exact: true }).click();
  const queue = page.getByRole('dialog', { name: 'Queue', exact: true }),
    titles = queue.locator('.queue-entry__info strong');
  await expect(titles).toHaveText(['A', 'B', 'C']);
  const before = await playing(page);
  await expect(queue.locator('.queue-drag, .queue-order-actions')).toHaveCount(0);
  const song = queue.getByRole('button', { name: 'Play A from queue' });
  await song.press('Alt+ArrowDown');
  await expect(titles).toHaveText(['B', 'A', 'C']);
  expect((await playing(page)).src).toBe(before.src);
  expect((await playing(page)).time).toBeGreaterThanOrEqual(before.time);
  await song.press('Alt+ArrowDown');
  await expect(titles).toHaveText(['B', 'C', 'A']);
  await expect(queue.locator('[aria-live="polite"]')).toHaveText('A, position 3 of 3');
  // The Alt+Arrow reorders above animate through springs; measure only
  // after they settle so the drag starts from a stable layout.
  await page.waitForTimeout(400);
  const drag = queue.getByRole('button', { name: 'Play B from queue' }),
    box = await drag.boundingBox();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.mouse.down();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2 + 90, { steps: 20 });
  await page.mouse.up();
  await expect(titles).toHaveText(['C', 'B', 'A']);
  expect((await playing(page)).src).toBe(before.src);
  for (const [width, height] of [
    [320, 568],
    [700, 360],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height });
    expect(await queue.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  }
  await page.reload();
  if (!(await queue.isVisible())) {
    await page.getByRole('button', { name: 'Show queue', exact: true }).click();
  }
  await expect(titles).toHaveText(['C', 'B', 'A']);
  await expect(queue.locator('[aria-current="true"] .queue-entry__info strong')).toHaveText('A');
});
test('right-click offers track and general actions, bounded placement and keyboard focus', async ({
  page,
}) => {
  await setup(page);
  const row = page
    .locator('.song-row')
    .filter({ has: page.getByRole('button', { name: 'Play A by Wave Tests', exact: true }) });
  const opener = row.getByRole('button', { name: 'Play A by Wave Tests', exact: true });
  await opener.focus();
  await opener.click({ button: 'right' });
  const menu = page.getByRole('menu', { name: 'A', exact: true });
  await expect(menu.getByRole('menuitem', { name: 'Already in queue' })).toBeDisabled();
  await page.keyboard.press('End');
  await expect(menu.getByRole('menuitem', { name: 'Song options' })).toBeFocused();
  await page.keyboard.press('Home');
  await expect(menu.getByRole('menuitem', { name: 'Play song', exact: true })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(menu.getByRole('menuitem', { name: 'Add to favorites', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(menu).toHaveCount(0);
  await expect(row.getByRole('button', { name: 'Unfavorite A' })).toBeVisible();
  await expect(opener).toBeFocused();
  await opener.press('Shift+F10');
  await expect(menu).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(opener).toBeFocused();
  await page.setViewportSize({ width: 320, height: 568 });
  await page.mouse.click(310, 555, { button: 'right' });
  const dialog = page.locator('.context-menu');
  await expect(dialog).toBeVisible();
  expect(
    await dialog.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return r.left >= 8 && r.top >= 8 && r.right <= innerWidth - 7 && r.bottom <= innerHeight - 7;
    }),
  ).toBe(true);
  await page.mouse.click(20, 20);
  await expect(dialog).toHaveCount(0);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator('.workspace h1').first().click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Settings', exact: true })).toBeVisible();
  await page
    .getByRole('heading', { name: 'Settings', exact: true })
    .click({ button: 'right', modifiers: ['Shift'] });
  await expect(dialog).toHaveCount(0);
  await closeSettings(page);
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('button', { name: 'Search', exact: true })
    .click();
  await page.getByRole('searchbox').click({ button: 'right' });
  await expect(dialog).toHaveCount(0);
});
test('mix uses silence-safe cue points and animates artwork palette over real two-deck overlap', async ({
  page,
}) => {
  await setup(page, { mix: true, covers: true });
  await expect
    .poll(() =>
      page.evaluate(() => Number(document.documentElement.style.getPropertyValue('--wave-hue'))),
    )
    .toBe(0);
  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as unknown as { __mixAudio: HTMLAudioElement[] }).__mixAudio.some(
          (a) => !a.paused && a.currentTime > 1,
        ),
      ),
    )
    .toBe(true);
  await page.getByRole('button', { name: 'Open now playing', exact: true }).click();
  await page.evaluate(() => {
    const a = (window as unknown as { __mixAudio: HTMLAudioElement[] }).__mixAudio.find(
      (a) => !a.paused,
    )!;
    a.currentTime = 14.4;
    a.dispatchEvent(new Event('timeupdate'));
  });
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as unknown as { __mixAudio: HTMLAudioElement[] }).__mixAudio.filter(
            (a) => !a.paused,
          ).length,
      ),
    )
    .toBe(2);
  await expect(page.locator('html')).toHaveAttribute('data-palette-transition', 'mix');
  // Graph-routed decks keep element.volume at the master level; their actual
  // crossfade gains are verified by the MixAudio/MixGraph unit tests.
  const data = await page.evaluate(() => {
    const all = (window as unknown as { __mixAudio: HTMLAudioElement[] }).__mixAudio.filter(
      (a) => !a.paused,
    );
    return {
      incoming: Math.min(...all.map((a) => a.currentTime)),
    };
  });
  expect(data.incoming).toBeGreaterThanOrEqual(1.8);
  const hue = await page.locator('html').evaluate((el) => el.style.getPropertyValue('--wave-hue'));
  await expect
    .poll(() => page.locator('html').evaluate((el) => el.style.getPropertyValue('--wave-hue')))
    .not.toBe(hue);
  await expect(page.locator('.stage-aura i')).toHaveCount(4);
  await expect(page.locator('.stage-aura .music-lighting__presence')).toHaveCount(1);
  await expect(page.locator('.stage-aura svg')).toHaveCount(0);
  expect(
    await page
      .locator('.stage-aura .music-lighting__bass')
      .evaluate((el) => getComputedStyle(el).backgroundImage),
  ).toContain('radial-gradient');
  await page.evaluate(() => {
    const incoming = (window as unknown as { __mixAudio: HTMLAudioElement[] }).__mixAudio
      .filter((a) => !a.paused)
      .sort((a, b) => a.currentTime - b.currentTime)[0];
    incoming.currentTime = 7;
    incoming.dispatchEvent(new Event('timeupdate'));
  });
  await expect(page.locator('html')).not.toHaveAttribute('data-palette-transition', 'mix');
  await expect
    .poll(() =>
      page.evaluate(() => Number(document.documentElement.style.getPropertyValue('--wave-hue'))),
    )
    .toBe(240);
  await page
    .getByRole('dialog', { name: 'Now playing' })
    .getByRole('button', { name: 'Pause', exact: true })
    .click();
  await expect
    .poll(() =>
      page.evaluate(() => Number(document.documentElement.style.getPropertyValue('--wave-hue'))),
    )
    .toBe(226);
});
test('Mix can be disabled and remembered without a manual duration control', async ({ page }) => {
  await setup(page, { mix: true });
  await page.getByRole('button', { name: 'Open settings' }).click();
  await settingsMenu(page, 'Playback');
  const settings = page.getByRole('region', { name: 'Settings', exact: true }),
    toggle = settings.getByRole('switch', { name: 'Mix', exact: true });
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
  await toggle.click();
  await page.reload();
  await page.getByRole('button', { name: 'Open settings' }).click();
  await settingsMenu(page, 'Playback');
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  await expect(settings.getByRole('slider')).toHaveCount(0);
  await closeSettings(page);
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('button', { name: 'Library', exact: true })
    .click();
  await page.getByRole('combobox', { name: 'Sort tracks' }).click();
  await page.getByRole('option', { name: 'Title A–Z' }).click();
  await page.getByRole('button', { name: 'Play all songs', exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as unknown as { __mixAudio: HTMLAudioElement[] }).__mixAudio.some(
          (a) => !a.paused && a.currentTime > 0.2,
        ),
      ),
    )
    .toBe(true);
  await page.evaluate(() => {
    const a = (window as unknown as { __mixAudio: HTMLAudioElement[] }).__mixAudio.find(
      (a) => !a.paused,
    )!;
    a.currentTime = 16.2;
    a.dispatchEvent(new Event('timeupdate'));
  });
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as unknown as { __mixAudio: HTMLAudioElement[] }).__mixAudio.filter(
            (a) => !a.paused,
          ).length,
      ),
    )
    .toBe(1);
  expect(
    await page.evaluate(() =>
      Math.min(
        ...(window as unknown as { __mixAudio: HTMLAudioElement[] }).__mixAudio
          .filter((a) => !a.paused)
          .map((a) => a.currentTime),
      ),
    ),
  ).toBeGreaterThan(16);
});

test('the whole queue song can be dragged on touch without starting that song', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await setup(page);
  await page.getByRole('button', { name: 'Show queue', exact: true }).click();
  const queue = page.getByRole('dialog', { name: 'Queue', exact: true });
  const before = await playing(page);
  const row = queue.getByRole('button', { name: 'Play B from queue' });
  const box = (await row.boundingBox())!;
  const x = box.x + box.width * 0.7,
    y = box.y + box.height / 2;
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x, y, id: 1 }],
  });
  for (let step = 1; step <= 12; step++) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x, y: y + step * 7, id: 1 }],
    });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(queue.locator('.queue-entry__info strong')).toHaveText(['A', 'C', 'B']);
  expect((await playing(page)).src).toBe(before.src);
  await queue.getByRole('button', { name: 'Play C from queue' }).click();
  await expect(queue.locator('[aria-current="true"] .queue-entry__info strong')).toHaveText('C');
});

test('dragging a queue song to the edge scrolls a long queue', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto('/');
  await page.getByLabel('Import audio files').setInputFiles(
    Array.from({ length: 14 }, (_, index) => ({
      name: `Song ${String(index).padStart(2, '0')}.wav`,
      mimeType: 'audio/wav',
      buffer: wav(`Song ${String(index).padStart(2, '0')}`, 5),
    })),
  );
  await expect(page.locator('.toast[role=status]')).toContainText('14 tracks added');
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('button', { name: 'Library', exact: true })
    .click();
  await page.getByRole('combobox', { name: 'Sort tracks' }).click();
  await page.getByRole('option', { name: 'Title A–Z' }).click();
  await page.getByRole('button', { name: 'Play all songs', exact: true }).click();
  await page.getByRole('button', { name: 'Show queue', exact: true }).click();
  const queue = page.getByRole('dialog', { name: 'Queue', exact: true });
  const list = queue.locator('.queue-list');
  const first = queue.getByRole('button', { name: 'Play Song 00 from queue' });
  const source = (await first.boundingBox())!,
    bounds = (await list.boundingBox())!;
  // The list's empty right gutter remains a native touch-scroll surface even
  // though touching a song itself starts direct drag.
  const cdp = await page.context().newCDPSession(page);
  const x = bounds.x + bounds.width - 8,
    y = bounds.y + bounds.height * 0.7;
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x, y, id: 2 }],
  });
  for (let step = 1; step <= 10; step++) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x, y: y - step * 20, id: 2 }],
    });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect.poll(() => list.evaluate((element) => element.scrollTop)).toBeGreaterThan(20);
  await list.evaluate((element) => {
    element.scrollTop = 0;
  });
  await page.mouse.move(source.x + source.width / 2, source.y + source.height / 2);
  await page.mouse.down();
  await page.mouse.move(source.x + source.width / 2, bounds.y + bounds.height - 8, { steps: 20 });
  await expect.poll(() => list.evaluate((element) => element.scrollTop)).toBeGreaterThan(20);
  await page.mouse.up();
});

test('expanded rail is a half-screen navigation and a vertical compact player', async ({
  page,
}) => {
  await page.setViewportSize({ width: 960, height: 900 });
  await setup(page);
  const edge = page.getByRole('button', { name: 'Widen sidebar' });
  await edge.hover();
  await expect
    .poll(() => edge.evaluate((el) => Number(getComputedStyle(el, '::after').opacity)))
    .toBeGreaterThan(0.3);
  await edge.click();
  const rail = page.locator('.navigation-shell');
  await expect.poll(async () => (await rail.boundingBox())!.width).toBeCloseTo(480, 0);
  await expect(page.locator('.workspace')).toHaveAttribute('inert', '');
  await expect(page.locator('.workspace')).toHaveCSS('filter', /blur/);
  const cover = await page.locator('.compact-cover-open').boundingBox();
  const title = await page.locator('.compact-title-open').boundingBox();
  const controls = await page.locator('.compact-transport').boundingBox();
  expect(cover!.x).toBeGreaterThanOrEqual(480);
  expect(cover!.width).toBeGreaterThan(200);
  expect(title!.y).toBeGreaterThanOrEqual(cover!.y + cover!.height - 1);
  expect(controls!.y).toBeGreaterThan(title!.y + title!.height);
  await expect(page.getByRole('dialog', { name: 'Now playing' })).not.toBeVisible();
  for (const width of [720, 1098]) {
    await page.setViewportSize({ width, height: 700 });
    await expect.poll(async () => (await rail.boundingBox())!.width).toBeCloseTo(width / 2, 0);
    expect((await page.locator('.compact-cover-open').boundingBox())!.x).toBeGreaterThanOrEqual(
      width / 2,
    );
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
  }
  await page.getByRole('button', { name: 'Browse albums' }).click();
  await expect(page.locator('.workspace')).toBeVisible();
  await expect(page.locator('.workspace')).not.toHaveAttribute('inert', '');
  await expect(page.getByRole('button', { name: 'Widen sidebar' })).toBeVisible();
});

test('AutoPlay does not interrupt the mix into the final queued song', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('wave-autoplay', 'true'));
  await setup(page, { mix: true });
  await page.getByRole('button', { name: 'Next track', exact: true }).first().click();
  await expect(page.locator('.player-bar')).toHaveAttribute('data-track-id', /.+/);
  await expect(page.locator('.compact-title-open strong')).toHaveText('B');
  await page.evaluate(() => {
    const active = (window as unknown as { __mixAudio: HTMLAudioElement[] }).__mixAudio.find(
      (a) => !a.paused,
    )!;
    active.currentTime = 17.4;
    active.dispatchEvent(new Event('timeupdate'));
  });
  await expect(page.locator('.compact-title-open strong')).toHaveText('C');
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as unknown as { __mixAudio: HTMLAudioElement[] }).__mixAudio.filter(
            (a) => !a.paused,
          ).length,
      ),
    )
    .toBe(2);
  await page.waitForTimeout(600);
  expect(
    await page.evaluate(
      () =>
        (window as unknown as { __mixAudio: HTMLAudioElement[] }).__mixAudio.filter(
          (a) => !a.paused,
        ).length,
    ),
  ).toBe(2);
});
