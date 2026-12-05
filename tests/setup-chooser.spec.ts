import { expect, test } from '@playwright/test';
import { wav } from './helpers/audio';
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
    for (const heading of ['Your library', 'Make it yours', 'A little help online']) {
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
  const favorites = await collection.locator('.home-shortcut').last().boundingBox();
  expect(collectionPanel!.y + collectionPanel!.height).toBeLessThanOrEqual(favorites!.y + 1);
  expect(collectionPanel!.x).toBeGreaterThanOrEqual(0);
  expect(collectionPanel!.x + collectionPanel!.width).toBeLessThanOrEqual(390);
  await page.keyboard.press('Escape');
  await expect(add).toHaveAttribute('aria-expanded', 'false');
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
    await expect(page.getByText(/cada aplicación mantiene su propia biblioteca/i)).toBeVisible();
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
  await expect(heading).toHaveText('Appearance');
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
  test(`setup keeps its actions visible while its questions scroll at ${size.width} × ${size.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    await page.goto('/');
    await page.getByRole('button', { name: 'Get started' }).click();
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByRole('heading', { name: 'Make it yours' })).toBeVisible();
    const step = page.locator('.welcome-step');
    const next = page.getByRole('button', { name: 'Continue' });
    await expect(next).toBeInViewport();
    const dimensions = await step.evaluate((el) => ({
      height: el.clientHeight,
      content: el.scrollHeight,
    }));
    if (size.width < 700) expect(dimensions.content).toBeGreaterThan(dimensions.height);
    await step.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    await expect(
      page.getByRole('radiogroup', { name: 'Would you like animations?' }),
    ).toBeInViewport();
    await expect(next).toBeInViewport();
    await next.click();
    await expect(page.getByRole('heading', { name: 'A little help online' })).toBeVisible();
    await expect(next).toBeInViewport();
  });
}
