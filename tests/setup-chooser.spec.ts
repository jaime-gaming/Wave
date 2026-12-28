import { expect, test } from '@playwright/test';
import { wav } from './helpers/audio';
import { autoDismissImportReport } from './helpers/overlays';
import { mkdir, writeFile } from 'node:fs/promises';

for (const size of [
  { width: 320, height: 640 },
  { width: 390, height: 844 },
  { width: 667, height: 375 },
  { width: 768, height: 1024 },
  { width: 1440, height: 900 },
]) {
  test(`setup fits ${size.width} by ${size.height} and keeps downloads optional`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Welcome to Wave' })).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'Language' })).toBeVisible();
    await page.getByRole('button', { name: 'Get started' }).click();
    for (const heading of ['Your library', 'Make it yours', 'Song details & lyrics']) {
      await expect(page.getByRole('heading', { name: heading })).toBeVisible();
      await page.getByRole('button', { name: 'Continue' }).click();
    }
    await expect(page.getByRole('heading', { name: 'Wave on your devices' })).toBeVisible();
    await expect(page.getByRole('link', { name: /Wave for Android/ })).toHaveAttribute(
      'href',
      '/api/download/android',
    );
    await expect(page.getByRole('link', { name: /Wave for Windows/ })).toHaveAttribute(
      'href',
      '/api/download/windows',
    );
    await expect(page.getByText(/iPhone and iPad app is not ready/)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Explore Wave' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      size.width,
    );
    expect(
      await page.locator('.welcome-screen').evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    ).toBe(true);
  });
}

test('setup imports music and shows it without a play preview button', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Get started' }).click();
  await page.getByRole('button', { name: 'Add my music' }).click();
  await page
    .getByLabel('Import audio files')
    .setInputFiles({ name: 'Signal.wav', mimeType: 'audio/wav', buffer: wav('Signal', 5) });
  await expect(page.getByRole('button', { name: 'Add more music' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Play preview' })).toHaveCount(0);
  await expect(page.locator('.welcome-preview')).toContainText('Signal');
  await page.getByRole('button', { name: 'Explore Wave' }).click();
  await expect(page.getByRole('dialog', { name: 'Your library' })).toHaveCount(0);
});

test('downloading an app leaves the web setup open', async ({ page, context }) => {
  await context.route('**/api/download/android', (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: 'Download' }),
  );
  await page.goto('/');
  await page.getByRole('button', { name: 'Get started' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: 'Wave on your devices' })).toBeVisible();
  const popupEvent = page.waitForEvent('popup');
  await page.getByRole('link', { name: /Wave for Android/ }).click();
  const popup = await popupEvent;
  await expect(page.getByRole('heading', { name: 'Wave on your devices' })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('wave-welcome-done'))).toBeNull();
  await popup.close();
  await page.getByRole('button', { name: 'Explore Wave' }).click();
  await expect(page.getByRole('main')).toBeVisible();
});

test('attached add menus open, close on scroll and give access to the original choices', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('wave-welcome-done', 'true'));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const header = page.locator('.header-actions').getByRole('button', { name: 'Add music' });
  await header.click();
  await expect(header).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('button', { name: /From this device/ })).toBeVisible();
  await page.waitForTimeout(150);
  await expect(header).toHaveAttribute('aria-expanded', 'true');
  const panel = page.locator('.header-actions .add-menu-panel');
  const box = await panel.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(390);
  const triggerBox = await header.boundingBox();
  expect(
    Math.abs(box!.y + box!.height / 2 - (triggerBox!.y + triggerBox!.height / 2)),
  ).toBeLessThan(2);
  expect(box!.height).toBeLessThanOrEqual(56);
  expect(box!.x).toBeLessThan(triggerBox!.x);
  expect(Math.abs(box!.x + box!.width - (triggerBox!.x + triggerBox!.width))).toBeLessThan(3);
  await page.evaluate(() => {
    document.body.style.minHeight = '3000px';
    window.scrollTo(0, 300);
  });
  await expect(page.locator('.header-actions .add-menu-trigger')).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  const dock = page.locator('.section-scroll-dock__bar');
  await expect(dock.getByRole('button', { name: 'Add music' })).toBeVisible();
  await expect(dock.getByRole('button', { name: 'Open settings' })).toBeVisible();
  expect(
    (await dock.getByRole('button', { name: 'Add music' }).boundingBox())!.width,
  ).toBeGreaterThanOrEqual(42);
  await page.evaluate(() => window.scrollTo(0, 0));
  const collection = page.getByRole('region', { name: 'Your collection' });
  const add = collection.getByRole('button', { name: 'Add music' });
  await add.click();
  await expect(add).toHaveAttribute('aria-expanded', 'true');
  await expect(collection.getByRole('button', { name: /From this device/ })).toBeVisible();
  await page.waitForTimeout(200);
  const collectionPanel = await collection.locator('.add-menu-panel').boundingBox();
  const collectionTrigger = await add.boundingBox();
  expect(collectionPanel!.y).toBeLessThanOrEqual(collectionTrigger!.y + 1);
  expect(collectionPanel!.y + collectionPanel!.height).toBeGreaterThan(
    collectionTrigger!.y + collectionTrigger!.height,
  );
  const favorites = collection.locator('.home-shortcut').last();
  expect(collectionPanel!.x).toBeGreaterThanOrEqual(0);
  expect(collectionPanel!.x + collectionPanel!.width).toBeLessThanOrEqual(390);
  await add.click();
  await favorites.click();
  await expect(page).toHaveURL(/Library\/Favorites/i);
});

test('Wave menus open from their trigger and keep keyboard selection', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Get started' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  const theme = page.getByRole('radiogroup', { name: 'Which look do you prefer?' });
  const selected = theme.getByRole('radio', { name: 'System' });
  await selected.focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(theme.getByRole('radio', { name: 'Light' })).toHaveAttribute('aria-checked', 'true');
});

test('welcome respects reduced motion and keeps remaining choices reachable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.locator('.welcome-visual')).toHaveCSS('animation-name', 'none');
  await expect(page.locator('.welcome-wave path').first()).toHaveCSS('animation-name', 'none');
  await page.getByRole('button', { name: 'Get started' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('radiogroup', { name: 'Which look do you prefer?' })).toBeVisible();
  await expect(page.getByRole('switch', { name: 'Find lyrics automatically' })).toHaveCount(0);
});

test('chapters revisit completed choices without skipping ahead', async ({ page }) => {
  await page.goto('/');
  const chapters = page.getByRole('navigation', { name: 'Setup chapters' });
  await expect(chapters.getByRole('button', { name: '03 Make it yours' })).toBeDisabled();
  await page.getByRole('button', { name: 'Get started' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(chapters.getByRole('button', { name: '03 Make it yours' })).toHaveAttribute(
    'aria-current',
    'step',
  );
  await chapters.getByRole('button', { name: '01 Welcome to Wave' }).click();
  await expect(page.getByRole('heading', { name: 'Welcome to Wave' })).toBeVisible();
  await chapters.getByRole('button', { name: '03 Make it yours' }).click();
  await expect(page.getByRole('heading', { name: 'Make it yours' })).toBeVisible();
});

for (const size of [
  { width: 320, height: 480 },
  { width: 390, height: 844 },
  { width: 667, height: 375 },
  { width: 1440, height: 900 },
]) {
  test(`the short setup is usable in Spanish at ${size.width} × ${size.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    await page.addInitScript(() => localStorage.setItem('wave-language', 'es'));
    await page.goto('/');
    await expect(page.getByRole('link', { name: 'Privacidad y derechos' })).toHaveAttribute(
      'href',
      /docs\/privacy\/$/,
    );
    await page.getByRole('button', { name: 'Empezar' }).click();
    await expect(page.getByRole('heading', { name: 'Tu biblioteca' })).toBeVisible();
    await page.getByRole('button', { name: 'Continuar' }).click();
    await page
      .getByRole('radiogroup', { name: '¿Quieres el texto más grande?' })
      .getByRole('radio', { name: 'Sí' })
      .click();
    await page.getByRole('button', { name: 'Continuar' }).click();
    await page.getByRole('button', { name: 'Continuar' }).click();
    await expect(page.getByRole('link', { name: /Wave para Android/ })).toBeVisible();
    await expect(page.getByText(/conserva su propia biblioteca/i)).toBeVisible();
    await page.getByRole('button', { name: 'Explorar Wave' }).scrollIntoViewIfNeeded();
    await expect(page.getByRole('button', { name: 'Explorar Wave' })).toBeInViewport();
    expect(
      await page.locator('.welcome-screen').evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    ).toBe(true);
  });
}

test('setup hands off to the app and leaves focus there', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Get started' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Explore Wave' }).click();
  await expect(page.locator('.welcome-screen')).toHaveCount(0);
  await expect(page.getByRole('main')).toBeVisible();
  await expect(page.locator('#main')).toBeFocused();
});

test('the YouTube option opens the matching choice during setup', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Get started' }).click();
  await page.locator('.welcome-library-choice').filter({ hasText: 'YouTube' }).click();
  await expect(page.getByRole('dialog').last()).toContainText(/YouTube/);
  await expect(page.locator('.welcome-screen')).toBeVisible();
});

test('name and optional online features are chosen separately', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Your name (optional)').fill('Alex');
  await page.getByRole('button', { name: 'Get started' }).click();
  await expect(page.getByRole('button', { name: 'Add a folder' })).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('Let’s make Wave yours, Alex.')).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();
  const autoFill = page.getByRole('radiogroup', {
    name: 'Would you like Wave to find missing song details?',
  });
  const lyrics = page.getByRole('radiogroup', { name: 'Find lyrics automatically?' });
  await expect(autoFill.getByRole('radio', { name: 'Not now' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await expect(lyrics.getByRole('radio', { name: 'Not now' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await lyrics.getByRole('radio', { name: 'Yes' }).click();
  await expect(autoFill.getByRole('radio', { name: 'Not now' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  expect(await page.evaluate(() => localStorage.getItem('wave-lyrics-consent-v1'))).toBe('true');
  expect(await page.evaluate(() => localStorage.getItem('wave-listener-name'))).toBe('Alex');
});

test('a folder can be selected directly during setup', async ({ page }, testInfo) => {
  const folder = testInfo.outputPath('music');
  await mkdir(folder, { recursive: true });
  await writeFile(`${folder}/Folder.wav`, wav('Folder', 5));
  await page.goto('/');
  await page.getByRole('button', { name: 'Get started' }).click();
  await page.getByLabel('Choose a music folder').setInputFiles(folder);
  await expect(page.getByRole('button', { name: 'Add more music' })).toBeVisible();
  await expect(page.locator('.welcome-preview')).toContainText('Folder');
});

test('the mobile appearance preview uses the Wave mark and larger text grows', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Get started' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  const visual = page.locator('.welcome-visual');
  await expect(visual).toBeVisible();
  await expect(visual.locator('.welcome-preview-kicker .wave-wordmark-mark')).toBeAttached();
  const heading = visual.locator('.welcome-preview-body > strong');
  await expect(heading).toHaveText('Made for you');
  const before = await heading.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  await page
    .getByRole('radiogroup', { name: 'Would you like larger text?' })
    .getByRole('radio', { name: 'Yes' })
    .click();
  const after = await heading.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(after).toBeGreaterThan(before);
});

for (const size of [
  { width: 320, height: 480 },
  { width: 667, height: 375 },
  { width: 1440, height: 700 },
]) {
  test(`setup questions and actions scroll together at ${size.width} × ${size.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    await page.goto('/');
    await page.getByRole('button', { name: 'Get started' }).click();
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByRole('heading', { name: 'Make it yours' })).toBeVisible();
    const screen = page.locator('.welcome-screen');
    await expect(screen).toHaveCSS('overflow-y', 'auto');
    await page.mouse.move(size.width / 2, size.height / 2);
    await page.mouse.wheel(0, 1600);
    const choice = page.getByRole('radiogroup', { name: 'Would you like animations?' });
    // The preview now follows the questions, so the bottom of the dialog is below both.
    await choice.scrollIntoViewIfNeeded();
    await expect(choice).toBeInViewport();
    const next = page.getByRole('button', { name: 'Continue' });
    await next.scrollIntoViewIfNeeded();
    await expect(next).toBeInViewport();
    await next.click();
    await expect(page.getByRole('heading', { name: 'Song details & lyrics' })).toBeVisible();
  });
}

test('setup resumes at the library after importing and reloading before finishing', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Get started' }).click();
  await page
    .getByLabel('Import audio files')
    .setInputFiles({ name: 'Kept.wav', mimeType: 'audio/wav', buffer: wav('Kept', 5) });
  await expect(page.getByRole('button', { name: 'Add more music' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('dialog', { name: 'Your library' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add more music' })).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: 'Make it yours' })).toBeVisible();
  await page.getByRole('button', { name: 'Explore Wave' }).click();
  await expect(page.getByRole('dialog', { name: 'Make it yours' })).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.welcome-screen')).toHaveCount(0);
});

test('opening Add music never shifts collection shortcuts even near the top', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('wave-welcome-done', 'true'));
  await page.setViewportSize({ width: 320, height: 480 });
  await page.goto('/');
  const collection = page.getByRole('region', { name: 'Your collection' });
  const favorites = collection.locator('.home-shortcut').last();
  const before = await favorites.boundingBox();
  const add = collection.getByRole('button', { name: 'Add music' });
  await add.click();
  await expect(collection.getByRole('button', { name: /From this device/ })).toBeVisible();
  const after = await favorites.boundingBox();
  await page.waitForTimeout(350);
  const panel = await collection.locator('.add-menu-panel').boundingBox();
  expect(panel!.x).toBeGreaterThanOrEqual(0);
  expect(panel!.x + panel!.width).toBeLessThanOrEqual(320);
  expect(panel!.y + panel!.height).toBeLessThanOrEqual(480);
  expect(before).not.toBeNull();
  expect(after!.x).toBeCloseTo(before!.x, 0);
  expect(after!.y).toBeCloseTo(before!.y, 0);
  const trigger = await add.boundingBox();
  expect(panel!.y).toBeLessThanOrEqual(trigger!.y + 1);
  expect(panel!.y + panel!.height).toBeGreaterThan(trigger!.y + trigger!.height);
  await expect(favorites).toBeVisible();
  await add.click();
  await favorites.click();
  await expect(page).toHaveURL(/Library\/Favorites/i);
});

test('online help shows the matching lyrics preview', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Get started' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: 'Song details & lyrics' })).toBeVisible();
  const preview = page.locator('.welcome-preview--lyrics');
  await expect(preview).toBeVisible();
  await expect(preview.getByLabel('Example player')).toBeVisible();
  await expect(preview).not.toContainText('Try more lyrics sources');
  await expect(preview.locator('.welcome-demo-words')).not.toHaveClass(/is-on/);
  await page
    .getByRole('radiogroup', { name: 'Find lyrics automatically?' })
    .getByRole('radio', { name: 'Yes' })
    .click();
  await expect(preview.locator('.welcome-demo-words')).toHaveClass(/is-on/);
  await page
    .getByRole('radiogroup', { name: 'Would you like Wave to find missing song details?' })
    .getByRole('radio', { name: 'Yes' })
    .click();
  await expect(preview.locator('.welcome-demo-title strong')).toHaveText('Your music');
});

test('expanding the sidebar morphs the compact player and honors reduced motion', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('wave-welcome-done', 'true'));
  await page.setViewportSize({ width: 900, height: 800 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Widen sidebar' }).click();
  const bar = page.locator('.player-bar');
  await expect(page.locator('.app-shell')).toHaveClass(/has-wide-rail/);
  expect(await bar.evaluate((el) => el.getAnimations().length)).toBe(0);
  expect(
    await bar.locator('.mini-play').evaluate((el) => el.getAnimations().length),
  ).toBeGreaterThan(0);
  await page.waitForTimeout(500);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByRole('button', { name: 'Narrow sidebar' }).click();
  expect(await bar.evaluate((el) => el.getAnimations().length)).toBe(0);
  expect(await bar.locator('.mini-play').evaluate((el) => el.getAnimations().length)).toBe(0);
});

test('sidebar animates the song artwork and controls while playback continues', async ({
  page,
}) => {
  await autoDismissImportReport(page);
  await page.addInitScript(() => localStorage.setItem('wave-welcome-done', 'true'));
  await page.setViewportSize({ width: 900, height: 800 });
  await page.goto('/Library');
  await page
    .getByLabel('Import audio files')
    .setInputFiles({ name: 'Signal.wav', mimeType: 'audio/wav', buffer: wav('Signal', 30) });
  await expect(page.getByRole('status')).toContainText('1 track added');
  await page.getByRole('button', { name: 'Play Signal by Wave Tests', exact: true }).click();
  const bar = page.locator('.player-bar');
  await expect(bar.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Widen sidebar' }).click();
  await expect(bar.locator('.rail-player-surface')).toHaveCount(1);
  expect(
    await bar
      .locator('.rail-player-surface')
      .evaluate((element) =>
        element.getAnimations().some((item) => item.id === 'rail-player-surface'),
      ),
  ).toBe(true);
  expect(await bar.evaluate((element) => getComputedStyle(element).backgroundColor)).toBe(
    'rgba(0, 0, 0, 0)',
  );
  expect(
    await bar.evaluate(
      (element) => element.getAnimations().filter((item) => item.id === 'rail-player-part').length,
    ),
  ).toBe(0);
  expect(
    await bar
      .locator('.compact-cover-open')
      .evaluate(
        (element) =>
          element.getAnimations().filter((item) => item.id === 'rail-player-part').length,
      ),
  ).toBeGreaterThan(0);
  await expect(bar.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
  await page.waitForTimeout(500);
  await bar.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(bar.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
});

for (const size of [
  { width: 320, height: 480 },
  { width: 390, height: 700 },
  { width: 820, height: 620 },
]) {
  test(`setup keeps all choices reachable at ${size.width} × ${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto('/');
    await page.getByRole('button', { name: 'Get started' }).click();
    await page.getByRole('button', { name: 'YouTube', exact: true }).scrollIntoViewIfNeeded();
    await expect(page.getByRole('button', { name: 'YouTube', exact: true })).toBeInViewport();
    await page.getByRole('button', { name: 'Continue' }).click();
    for (const label of [
      'Which look do you prefer?',
      'Would you like larger text?',
      'Would you like animations?',
    ]) {
      const choice = page.getByRole('radiogroup', { name: label });
      await choice.scrollIntoViewIfNeeded();
      await expect(choice).toBeInViewport();
    }
    await page.getByRole('button', { name: 'Continue' }).click();
    for (const label of [
      'Would you like Wave to find missing song details?',
      'Find lyrics automatically?',
    ]) {
      const choice = page.getByRole('radiogroup', { name: label });
      await choice.scrollIntoViewIfNeeded();
      await expect(choice).toBeInViewport();
    }
    expect(
      await page
        .locator('.welcome-screen')
        .evaluate((element) => getComputedStyle(element).overflowY),
    ).toBe('auto');
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('link', { name: /Wave for Windows/ }).scrollIntoViewIfNeeded();
    await expect(page.getByRole('link', { name: /Wave for Windows/ })).toBeInViewport();
    await page.getByRole('button', { name: 'Explore Wave' }).scrollIntoViewIfNeeded();
    await expect(page.getByRole('button', { name: 'Explore Wave' })).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    if (size.width > 760) {
      const preview = page.locator('.welcome-visual');
      await expect(preview).toBeVisible();
      expect(
        await preview.evaluate((element) => [
          getComputedStyle(element).overflowY,
          getComputedStyle(element).pointerEvents,
        ]),
      ).toEqual(['hidden', 'auto']);
    }
  });
}

test('music lighting transitions with the compact, rail and full player and respects reduced motion', async ({
  page,
}) => {
  await page.setViewportSize({ width: 900, height: 800 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await autoDismissImportReport(page);
  await page.addInitScript(() => localStorage.setItem('wave-welcome-done', 'true'));
  await page.goto('/Library');
  await page
    .getByLabel('Import audio files')
    .setInputFiles({ name: 'Glow.wav', mimeType: 'audio/wav', buffer: wav('Glow', 30) });
  await expect(page.getByRole('status')).toContainText('1 track added');
  await page.getByRole('button', { name: 'Play Glow by Wave Tests', exact: true }).click();
  await page.getByRole('button', { name: 'Widen sidebar' }).click();
  const railLight = page.locator('.compact-lighting-morph');
  await expect
    .poll(() =>
      railLight.evaluate((element) =>
        element.getAnimations().some((a) => a.id === 'rail-lighting-morph'),
      ),
    )
    .toBe(true);
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'Open now playing' }).click();
  const stageLight = page.locator('.stage-lighting-morph');
  await expect(stageLight).toBeAttached();
  await expect
    .poll(() =>
      stageLight.evaluate((element) =>
        element.getAnimations().some((a) => a.id === 'player-lighting-morph'),
      ),
    )
    .toBe(true);
  const frames = await stageLight.evaluate((element) =>
    (
      element.getAnimations().find((a) => a.id === 'player-lighting-morph')!
        .effect as KeyframeEffect
    )
      .getKeyframes()
      .map((frame) => frame.opacity),
  );
  expect(frames).toEqual(['0.35', '1']);
  await page.waitForTimeout(500);
  await page
    .getByRole('dialog', { name: 'Now playing' })
    .getByRole('button', { name: 'Close dialog' })
    .click();
  const reverse = await stageLight.evaluate((element) =>
    (
      element.getAnimations().find((a) => a.id === 'player-lighting-morph')!
        .effect as KeyframeEffect
    )
      .getKeyframes()
      .map((frame) => frame.opacity),
  );
  expect(reverse).toEqual(['1', '0.35']);
  await expect(stageLight).toHaveCount(0);
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('button', { name: 'Home' })
    .click();
  await expect
    .poll(() =>
      railLight.evaluate((element) =>
        element.getAnimations().some((a) => a.id === 'rail-lighting-morph'),
      ),
    )
    .toBe(true);
  const railBack = await railLight.evaluate((element) =>
    (element.getAnimations().find((a) => a.id === 'rail-lighting-morph')!.effect as KeyframeEffect)
      .getKeyframes()
      .map((frame) => frame.opacity),
  );
  expect(railBack).toEqual(['1', '0.35']);
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'Widen sidebar' }).click();
  await page.waitForTimeout(500);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByRole('button', { name: 'Narrow sidebar' }).click();
  expect(await railLight.evaluate((element) => element.getAnimations().length)).toBe(0);
  await page.getByRole('button', { name: 'Open now playing' }).click();
  await expect(page.getByRole('dialog', { name: 'Now playing' })).toBeVisible();
  expect(
    await page
      .locator('.stage-lighting-morph')
      .evaluate((element) => element.getAnimations().length),
  ).toBe(0);
});

test('the album shortcut uses the new sleeve glyph without changing its action', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => localStorage.setItem('wave-welcome-done', 'true'));
  await page.goto('/');
  const albums = page.getByRole('button', { name: 'Browse albums' });
  await expect(albums.locator('svg.wave-glyph--albums')).toHaveCount(1);
  await albums.click();
  await expect(albums).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.app-shell')).toHaveAttribute('data-technical-version', 'web0.3.0');
});

for (const width of [390, 800, 1280]) {
  test(`large Add music menu is attached and choices work at ${width}px`, async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('wave-welcome-done', 'true'));
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    const collection = page.getByRole('region', { name: 'Your collection' });
    const trigger = collection.getByRole('button', { name: 'Add music' });
    await trigger.click();
    const panel = collection.locator('.add-menu-panel');
    await expect(panel.getByRole('button', { name: /From this device/ })).toBeVisible();
    await page.waitForTimeout(350);
    const box = (await panel.boundingBox())!;
    const button = (await trigger.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(box.width).toBeCloseTo(button.width, 0);
    expect(box.x).toBeCloseTo(button.x, 0);
    expect(box.y).toBeLessThanOrEqual(button.y + 1);
    expect(box.y + box.height).toBeGreaterThan(button.y + button.height);
    const choices = await panel.locator('.add-music-choice').all();
    let bottom = button.y + button.height;
    for (const choice of choices) {
      const bounds = (await choice.boundingBox())!;
      expect(bounds.y).toBeGreaterThanOrEqual(bottom - 1);
      expect(bounds.x).toBeGreaterThanOrEqual(box.x - 1);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(box.x + box.width + 1);
      bottom = bounds.y + bounds.height;
    }
    const chooser = page.waitForEvent('filechooser');
    await panel.getByRole('button', { name: /From this device/ }).click();
    expect(await chooser).toBeTruthy();
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await trigger.click();
    await panel.getByRole('button', { name: /YouTube/ }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
  });
}

test('the plus rotates into a minus rather than disappearing', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('wave-welcome-done', 'true'));
  await page.goto('/');
  const trigger = page.locator('.home-overview .add-menu-trigger');
  const line = trigger.locator('.add-menu-glyph-vertical');
  await trigger.click();
  await page.waitForTimeout(250);
  const style = await line.evaluate((el) => ({
    transform: getComputedStyle(el).transform,
    opacity: getComputedStyle(el).opacity,
  }));
  expect(style.opacity).toBe('1');
  const matrix = style.transform
    .match(/matrix\(([^)]+)\)/)?.[1]
    .split(',')
    .map(Number);
  expect(matrix).toBeTruthy();
  expect(Math.abs(matrix![0])).toBeLessThan(0.01);
  expect(Math.abs(matrix![1])).toBeCloseTo(1, 2);
});

test('rail morph uses the actual endpoint colors in both directions', async ({ page }) => {
  await autoDismissImportReport(page);
  await page.addInitScript(() => localStorage.setItem('wave-welcome-done', 'true'));
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize({ width: 900, height: 800 });
  await page.goto('/');
  await page
    .getByLabel('Import audio files')
    .setInputFiles({ name: 'Signal.wav', mimeType: 'audio/wav', buffer: wav('Signal', 30) });
  await expect(page.getByRole('status')).toContainText('1 track added');
  await page.getByRole('button', { name: 'Play Signal by Wave Tests', exact: true }).click();
  const bar = page.locator('.player-bar');
  const normalize = (color: string | number | null | undefined) =>
    page.evaluate((value) => {
      const element = document.createElement('span');
      element.style.color = String(value ?? '');
      document.body.append(element);
      const result = getComputedStyle(element).color;
      element.remove();
      return result;
    }, color);
  const initial = await bar.evaluate((el) => getComputedStyle(el).backgroundColor);
  await page.getByRole('button', { name: 'Widen sidebar' }).click();
  const surface = bar.locator('.rail-player-surface');
  await expect(surface).toHaveCount(1);
  const frames = await surface.evaluate((el) =>
    (el.getAnimations().find((a) => a.id === 'rail-player-surface')!.effect as KeyframeEffect)
      .getKeyframes()
      .map((f) => f.backgroundColor),
  );
  expect(await normalize(frames[0])).toBe(await normalize(initial));
  await expect(surface).toHaveCount(0);
  const expectedWide = await normalize(frames[1]);
  await expect
    .poll(async () => normalize(await bar.evaluate((el) => getComputedStyle(el).backgroundColor)))
    .toBe(expectedWide);
  const wide = await bar.evaluate((el) => getComputedStyle(el).backgroundColor);
  await page.getByRole('button', { name: 'Narrow sidebar' }).click();
  await expect(surface).toHaveCount(1);
  const reverse = await surface.evaluate((el) =>
    (el.getAnimations().find((a) => a.id === 'rail-player-surface')!.effect as KeyframeEffect)
      .getKeyframes()
      .map((f) => f.backgroundColor),
  );
  expect(await normalize(reverse[0])).toBe(await normalize(wide));
  await expect(surface).toHaveCount(0);
  const target = await normalize(reverse[1]);
  await expect
    .poll(async () => normalize(await bar.evaluate((el) => getComputedStyle(el).backgroundColor)))
    .toBe(target);
});

test('reversing the sidebar mid-flight starts from the visible player surface', async ({
  page,
}) => {
  await autoDismissImportReport(page);
  await page.addInitScript(() => localStorage.setItem('wave-welcome-done', 'true'));
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize({ width: 900, height: 800 });
  await page.goto('/');
  await page
    .getByLabel('Import audio files')
    .setInputFiles({ name: 'Signal.wav', mimeType: 'audio/wav', buffer: wav('Signal', 30) });
  await expect(page.getByRole('status')).toContainText('1 track added');
  await page.getByRole('button', { name: 'Play Signal by Wave Tests', exact: true }).click();
  await page.getByRole('button', { name: 'Widen sidebar' }).click();
  const bar = page.locator('.player-bar');
  const surface = bar.locator('.rail-player-surface');
  await expect(surface).toHaveCount(1);
  // Capture immediately before reversing in the same browser task, so there is
  // no uncertain delay from a second round-trip to Playwright.
  const result = await page.evaluate(() => {
    const old = document.querySelector<HTMLElement>('.rail-player-surface')!;
    const bounds = old.getBoundingClientRect();
    const color = getComputedStyle(old).backgroundColor;
    document.querySelector<HTMLButtonElement>('button[aria-label="Narrow sidebar"]')!.click();
    return { left: bounds.left, width: bounds.width, color };
  });
  await expect(surface).toHaveCount(1);
  const start = await surface.evaluate((el) => {
    const frames = (
      el.getAnimations().find((a) => a.id === 'rail-player-surface')!.effect as KeyframeEffect
    ).getKeyframes();
    return {
      left: parseFloat(String(frames[0].left)),
      width: parseFloat(String(frames[0].width)),
      color: frames[0].backgroundColor,
    };
  });
  expect(start.left).toBeCloseTo(result.left, 0);
  expect(start.width).toBeCloseTo(result.width, 0);
  expect(start.color).toBe(result.color);
});

for (const size of [
  { width: 240, height: 320 },
  { width: 320, height: 240 },
  { width: 500, height: 300 },
]) {
  test(`setup remains usable on a very small ${size.width} × ${size.height} viewport`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    const dialog = page.getByRole('dialog');
    const next = page.getByRole('button', { name: 'Get started' });
    await next.scrollIntoViewIfNeeded();
    await next.click();
    for (const name of ['Your library', 'Make it yours', 'Song details & lyrics']) {
      await expect(page.getByRole('heading', { name })).toBeVisible();
      const button = page.getByRole('button', { name: 'Continue' });
      await button.scrollIntoViewIfNeeded();
      await button.click();
    }
    await expect(page.getByRole('heading', { name: 'Wave on your devices' })).toBeVisible();
    const finish = page.getByRole('button', { name: 'Explore Wave' });
    await finish.scrollIntoViewIfNeeded();
    await finish.click();
    await expect(dialog).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      size.width,
    );
  });
}

test('setup scrolls with enlarged text and keyboard-only navigation', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 500 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.evaluate(() => {
    document.documentElement.style.zoom = '200%';
  });
  await page.getByRole('button', { name: 'Get started' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  const large = page
    .getByRole('radiogroup', { name: 'Would you like larger text?' })
    .getByRole('radio', { name: 'Yes' });
  await large.focus();
  await page.keyboard.press('Space');
  await expect(large).toHaveAttribute('aria-checked', 'true');
  const next = page.getByRole('button', { name: 'Continue' });
  await next.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Song details & lyrics' })).toBeVisible();
  const screen = page.locator('.welcome-screen');
  const preview = page.locator('.welcome-visual');
  await preview.scrollIntoViewIfNeeded();
  await expect(preview.locator('.welcome-preview')).toBeInViewport();
  expect(await screen.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await page.getByRole('button', { name: 'Explore Wave' }).focus();
  await page.keyboard.press('Enter');
  await expect(screen).toHaveCount(0);
});

test('large Add music menu stays usable with enlarged text and a short window', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('wave-welcome-done', 'true'));
  await page.setViewportSize({ width: 320, height: 420 });
  await page.goto('/');
  await page.addStyleTag({ content: 'html { zoom: 1.5 }' });
  const collection = page.getByRole('region', { name: 'Your collection' });
  const trigger = collection.getByRole('button', { name: 'Add music' });
  await trigger.scrollIntoViewIfNeeded();
  await trigger.focus();
  await page.keyboard.press('Enter');
  await expect(trigger).toHaveAttribute('aria-expanded', 'true');
  const panel = collection.locator('.add-menu-panel');
  const first = panel.getByRole('button', { name: /From this device/ });
  await first.focus();
  await expect(first).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await expect(trigger).toBeFocused();
});

for (const size of [
  { width: 320, height: 480 },
  { width: 667, height: 375 },
  { width: 1024, height: 550 },
  { width: 240, height: 320 },
]) {
  test(`the setup preview is reachable on every step at ${size.width} × ${size.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    const preview = page.locator('.welcome-visual');
    for (let step = 0; step < 5; step++) {
      await expect(preview).toBeVisible();
      await preview.scrollIntoViewIfNeeded();
      await expect(preview.locator('.welcome-preview')).toBeInViewport();
      expect(
        await page
          .locator('.welcome-screen')
          .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      ).toBe(true);
      if (step < 4) {
        const next = page.getByRole('button', { name: step === 0 ? 'Get started' : 'Continue' });
        await next.scrollIntoViewIfNeeded();
        await next.click();
      }
    }
  });
}
