import { expect, test } from '@playwright/test';
import { wav } from './helpers/audio';

for (const size of [
  { width: 320, height: 640 },
  { width: 390, height: 844 },
  { width: 667, height: 375 },
  { width: 768, height: 1024 },
  { width: 1440, height: 900 },
]) {
  test(`setup fits ${size.width} by ${size.height} and previews lyrics choices`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Welcome to Wave' })).toBeVisible();
    await page.getByRole('button', { name: 'Get started' }).click();
    for (const heading of ['Your library', 'Make it yours', 'Your sound']) {
      await expect(page.getByRole('heading', { name: heading })).toBeVisible();
      await page.getByRole('button', { name: 'Continue' }).click();
    }
    await expect(page.getByRole('heading', { name: 'Find lyrics' })).toBeVisible();
    await page.getByRole('switch', { name: 'Try more lyrics sources' }).click();
    await expect(page.locator('.welcome-preview-lyrics')).toHaveClass(/is-expanded/);
    const titleBox = await page.getByRole('heading', { name: 'Find lyrics' }).boundingBox();
    expect(titleBox!.x).toBeGreaterThanOrEqual(0);
    expect(titleBox!.x + titleBox!.width).toBeLessThanOrEqual(size.width + 1);
    expect(await page.locator('.welcome-setup').evaluate((element) => element.scrollLeft)).toBe(0);
    await expect(page.locator('.welcome-screen')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      size.width,
    );
    const dimensions = await page
      .locator('.welcome-screen')
      .evaluate((element) => ({ width: element.clientWidth, scroll: element.scrollWidth }));
    expect(dimensions.scroll).toBeLessThanOrEqual(dimensions.width + 1);
  });
}

test('setup previews imported songs and promotes the finish action', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Get started' }).click();
  await page.getByRole('button', { name: 'Add my music' }).click();
  await page.getByLabel('Choose music files').setInputFiles({
    name: 'Signal.wav',
    mimeType: 'audio/wav',
    buffer: wav('Signal', 5),
  });
  await expect(page.getByRole('button', { name: 'Add more music' })).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Show expanded player' }).click();
  await expect(page.locator('.welcome-preview-player')).toHaveClass(/is-expanded/);
  await page.getByRole('button', { name: 'Play preview' }).click();
  await expect(page.getByRole('button', { name: 'Pause preview' })).toBeVisible();
  await expect(page.locator('.welcome-preview')).toContainText('Signal');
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
  expect(collectionPanel!.y).toBeLessThanOrEqual(collectionTrigger!.y + 2);
  expect(collectionPanel!.y + collectionPanel!.height).toBeGreaterThanOrEqual(
    collectionTrigger!.y + collectionTrigger!.height - 2,
  );
  expect(collectionPanel!.x).toBeGreaterThanOrEqual(0);
  expect(collectionPanel!.x + collectionPanel!.width).toBeLessThanOrEqual(390);
  await page.keyboard.press('Escape');
  await expect(add).toHaveAttribute('aria-expanded', 'false');
});

test('Wave menus open from their trigger and keep keyboard selection', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Get started' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  const theme = page.getByRole('combobox', { name: 'Theme' });
  await theme.click();
  await expect(page.getByRole('listbox', { name: 'Theme' })).toBeVisible();
  await page.keyboard.press('Home');
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await expect(theme).toContainText('Light');
  await expect(theme).toHaveAttribute('aria-expanded', 'false');
});

test('welcome animations respect reduced motion and setup remains navigable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Welcome to Wave' })).toBeVisible();
  await expect(page.locator('.welcome-visual')).toHaveCSS('animation-name', 'none');
  await expect(page.locator('.welcome-wave path').first()).toHaveCSS('animation-name', 'none');
  await page.getByRole('button', { name: 'Get started' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByLabel('Theme')).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('switch', { name: 'Find lyrics automatically' })).toHaveAttribute(
    'aria-checked',
    'false',
  );
});

test('all welcome steps remain reachable on a short narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 480 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Get started' }).click();
  for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('button', { name: 'Add my music' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Explore Wave' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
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
  test(`the full personal setup is usable in Spanish at ${size.width} × ${size.height}`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    await page.addInitScript(() => localStorage.setItem('wave-language', 'es'));
    await page.goto('/');
    const dialog = page.getByRole('dialog');
    const privacy = page.getByRole('link', { name: 'Privacidad y derechos' });
    await expect(privacy).toHaveAttribute('href', /privacy\.html$/);
    await expect(privacy).toHaveAttribute('target', '_blank');
    await page.getByRole('button', { name: 'Empezar' }).click();
    await page.getByRole('button', { name: 'Continuar' }).click();
    await page.getByRole('textbox', { name: 'Tu nombre' }).fill('Mar');
    await page.getByRole('switch', { name: 'Texto más grande' }).click();
    const colorSwitch = page.getByRole('switch', { name: 'Colores de la portada del álbum' });
    const colorLabel = colorSwitch.locator('xpath=../span');
    const labelBox = (await colorLabel.boundingBox())!;
    const switchBox = (await colorSwitch.boundingBox())!;
    expect(labelBox.x + labelBox.width).toBeLessThanOrEqual(switchBox.x + 1);
    expect(
      Math.abs(labelBox.y + labelBox.height / 2 - (switchBox.y + switchBox.height / 2)),
    ).toBeLessThan(3);
    if (process.env.WAVE_CAPTURE_SETUP && [390, 1440].includes(size.width)) {
      await page.mouse.move(0, 0);
      await page.screenshot({
        path: `docs/media/setup-${size.width === 390 ? 'mobile' : 'desktop'}.png`,
      });
    }
    for (let step = 3; step <= 6; step++) {
      const next = page.getByRole('button', { name: 'Continuar', exact: true });
      await next.scrollIntoViewIfNeeded();
      await expect(next).toBeInViewport();
      const box = (await next.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(size.width + 1);
      expect(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth + 1)).toBe(true);
      await next.click();
      if (step === 4) {
        await expect(
          page.getByRole('switch', { name: 'Buscar letras automáticamente' }),
        ).toHaveAttribute('aria-checked', 'false');
      }
    }
    await expect(
      page.getByRole('heading', { name: 'Todo listo para escuchar, Mar' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Explorar Wave' }).scrollIntoViewIfNeeded();
    await expect(page.getByRole('button', { name: 'Explorar Wave' })).toBeInViewport();
  });
}
