import { test, expect } from './helpers/returning-user';
import { wav } from './helpers/audio';

test('the same YouTube iframe survives player expansion and collapse', async ({ page }) => {
  await page.route('https://www.youtube-nocookie.com/**', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<body style="margin:0;background:rgb(14,117,90)"></body>',
    }),
  );
  await page.goto('/');
  await page.getByLabel('Import audio files').setInputFiles({
    name: 'Signal.wav',
    mimeType: 'audio/wav',
    buffer: wav('Signal', 120),
  });
  await expect(page.getByRole('status')).toContainText('1 track added');
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const request = indexedDB.open('wave-library');
      request.onsuccess = () => resolve(request.result);
    });
    const tx = db.transaction('tracks', 'readwrite');
    const store = tx.objectStore('tracks');
    const request = store.getAll();
    request.onsuccess = () => {
      const track = request.result[0];
      store.put({
        ...track,
        blob: undefined,
        source: 'youtube',
        youtubeOnly: true,
        videoId: 'dQw4w9WgXcQ',
      });
    };
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  });
  await page.reload();
  await page.getByRole('button', { name: 'Play Signal by Wave Tests' }).click();
  const frame = page.locator('iframe[title="YouTube video for Signal"]');
  await expect(frame).toHaveCount(1);
  // A real embed sends onReady; this stub must do so before the fallback timeout.
  await frame
    .contentFrame()
    .locator('body')
    .evaluate(() => window.parent.postMessage(JSON.stringify({ event: 'onReady' }), '*'));
  await frame.evaluate((element) => {
    (window as unknown as { originalFrame: Element }).originalFrame = element;
  });
  const sameFrame = () =>
    frame.evaluate(
      (element) => element === (window as unknown as { originalFrame: Element }).originalFrame,
    );
  await page.getByRole('button', { name: 'Open now playing' }).click();
  await expect(page.getByRole('dialog', { name: 'Now playing' })).toBeVisible();
  expect(await sameFrame()).toBe(true);
  await expect(page.locator('.youtube-persistent-visible')).toHaveCount(1);
  await page
    .getByRole('dialog', { name: 'Now playing' })
    .getByRole('button', { name: 'Close dialog' })
    .click();
  await expect(page.getByRole('button', { name: 'Open now playing' })).toBeVisible();
  expect(await sameFrame()).toBe(true);
  await expect(page.locator('.youtube-silent')).toHaveCount(1);
  const navigation = page.getByRole('navigation', { name: 'Main navigation' });
  for (const name of ['Search', 'Library', 'Remix', 'Home']) {
    await navigation.getByRole('button', { name, exact: true }).click();
    expect(await sameFrame(), name).toBe(true);
  }
});

test('a named Home greeting responds to play and pause', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('wave-listener-name', 'Alex'));
  await page.goto('/');
  await page.getByLabel('Import audio files').setInputFiles({
    name: 'Signal.wav',
    mimeType: 'audio/wav',
    buffer: wav('Signal', 120),
  });
  await expect(page.getByRole('status')).toContainText('1 track added');
  const title = page.locator('.library-header h1');
  const paused = await title.innerText();
  await page.getByRole('button', { name: 'Play Signal by Wave Tests' }).click();
  await expect(title).not.toHaveText(paused);
  const playing = await title.innerText();
  await page.locator('.player-bar').getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(title).not.toHaveText(playing);
});

test('expanded rail controls fit short viewports without a scrolling player', async ({ page }) => {
  await page.setViewportSize({ width: 720, height: 480 });
  await page.goto('/');
  await page.getByLabel('Import audio files').setInputFiles({
    name: 'Signal.wav',
    mimeType: 'audio/wav',
    buffer: wav('Signal', 120),
  });
  await expect(page.getByRole('status')).toContainText('1 track added');
  await page.getByRole('button', { name: 'Play Signal by Wave Tests' }).click();
  await page.getByRole('button', { name: 'Widen sidebar' }).click();
  const bar = page.locator('.player-bar');
  for (const height of [700, 480, 375, 320]) {
    await page.setViewportSize({ width: 720, height });
    await expect
      .poll(() => bar.evaluate((el) => el.scrollHeight - el.clientHeight))
      .toBeLessThanOrEqual(1);
    const rect = await bar.boundingBox();
    for (const selector of [
      '.compact-cover-open',
      '.compact-title-open',
      '.mini-play',
      '.mini-next',
      '.compact-volume',
      '.compact-modes',
      '.compact-queue',
    ]) {
      const box = await bar.locator(selector).boundingBox();
      expect(box, selector).toBeTruthy();
      expect(box!.y, selector).toBeGreaterThanOrEqual(rect!.y - 1);
      expect(box!.y + box!.height, selector).toBeLessThanOrEqual(rect!.y + rect!.height + 1);
    }
  }
});

test('volume icons follow mute, low and high levels in both player views', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await page.getByLabel('Import audio files').setInputFiles({
    name: 'Signal.wav',
    mimeType: 'audio/wav',
    buffer: wav('Signal', 120),
  });
  await expect(page.getByRole('status')).toContainText('1 track added');
  await page.getByRole('button', { name: 'Play Signal by Wave Tests' }).click();
  const compact = page.locator('.player-bar');
  const volume = compact.getByRole('slider', { name: 'Volume' });
  await volume.fill('0.2');
  await expect(compact.locator('.compact-volume .volume-low')).toBeVisible();
  await page.getByRole('button', { name: 'Open now playing' }).click();
  const stage = page.getByRole('dialog', { name: 'Now playing' });
  await expect(stage.locator('.stage-volume .volume-low')).toBeVisible();
  await stage.getByRole('slider', { name: 'Volume' }).fill('0.8');
  await expect(stage.locator('.stage-volume .wave-glyph--volume')).not.toHaveClass(/volume-low/);
  await stage.getByRole('button', { name: 'Mute', exact: true }).click();
  await expect(stage.getByRole('button', { name: 'Unmute', exact: true })).toBeVisible();
});

test('the player surface changes colour over the morph rather than switching instantly', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  await page.getByLabel('Import audio files').setInputFiles({
    name: 'Signal.wav',
    mimeType: 'audio/wav',
    buffer: wav('Signal', 120),
  });
  await expect(page.getByRole('status')).toContainText('1 track added');
  await page.getByRole('button', { name: 'Play Signal by Wave Tests' }).click();
  await page.locator('.player-bar').evaluate((el: HTMLElement) => {
    el.style.backgroundColor = 'rgb(210, 40, 50)';
  });
  await page.evaluate(() => {
    const output: string[] = [];
    Object.defineProperty(window, '__morphColors', { value: output });
    const observer = new MutationObserver(() => {
      const element = document.querySelector('.player-morph-background');
      if (!element) return;
      observer.disconnect();
      // Sample on a timer, not rAF: headless shells stop producing frames once
      // the transition settles, which starves rAF-based sampling below the
      // expected number of distinct samples.
      const started = performance.now();
      function sample() {
        output.push(getComputedStyle(element!).backgroundColor);
        // Headless CI can throttle timers; leave more room than the original
        // 600 ms burst so the morph window still produces plenty of reads.
        if (performance.now() - started < 1500) setTimeout(sample, 50);
      }
      setTimeout(sample, 0);
    });
    observer.observe(document.body, { childList: true, subtree: true });
  });
  await page.getByRole('button', { name: 'Open now playing' }).click();
  await expect
    .poll(() =>
      page.evaluate(() => (window as unknown as { __morphColors: string[] }).__morphColors.length),
    )
    .toBeGreaterThan(5);
  const colors = await page.evaluate(
    () => (window as unknown as { __morphColors: string[] }).__morphColors,
  );
  expect(new Set(colors).size).toBeGreaterThan(2);
  const dialog = page.getByRole('dialog', { name: 'Now playing' });
  await expect(dialog).not.toHaveClass(/player-background-morphing/);
  await expect(dialog.locator('.player-morph-background')).toHaveCSS('visibility', 'hidden');
});

test('morphs between the wide sidebar player and the full player in both directions', async ({
  page,
}) => {
  await page.setViewportSize({ width: 960, height: 900 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  await page
    .getByLabel('Import audio files')
    .setInputFiles({ name: 'Signal.wav', mimeType: 'audio/wav', buffer: wav('Signal', 120) });
  await expect(page.getByRole('status')).toContainText('1 track added');
  await page.getByRole('button', { name: 'Play Signal by Wave Tests' }).click();
  await page.getByRole('button', { name: 'Widen sidebar' }).click();
  const cover = page.locator('.compact-cover-open');
  await expect.poll(async () => (await cover.boundingBox())!.width).toBeGreaterThan(200);
  await cover.click();
  const dialog = page.getByRole('dialog', { name: 'Now playing' });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator('.player-morph-art')).toHaveCount(1);
  await expect(dialog).not.toHaveClass(/player-cover-morphing/);
  await expect(dialog.locator('.stage-cover')).toBeVisible();
  await dialog.getByRole('button', { name: 'Close dialog' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(cover).toBeVisible();
  await expect(page.locator('.player-bar')).not.toHaveClass(/player-cover-morph-source/);
  await expect(page.getByRole('button', { name: 'Narrow sidebar' })).toBeVisible();
});
