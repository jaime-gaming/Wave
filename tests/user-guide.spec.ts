import { expect, test } from './helpers/returning-user';

for (const [path, heading, skip, contents] of [
  ['/help.html', 'Guía de Wave', 'Saltar al contenido', 'En esta guía'],
  ['/help-en.html', 'Wave guide', 'Skip to content', 'In this guide'],
] as const) {
  test(`${path} has keyboard navigation and a readable structure`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
    await page.keyboard.press('Tab');
    const link = page.getByRole('link', { name: skip });
    await expect(link).toBeFocused();
    await expect(link).toBeInViewport();
    await page.keyboard.press('Enter');
    await expect(page.locator('main')).toBeFocused();
    const nav = page.getByRole('navigation', { name: contents });
    await expect(nav.getByRole('link')).toHaveCount(8);
    const href = await nav.getByRole('link').first().getAttribute('href');
    await nav.getByRole('link').first().click();
    await expect(page).toHaveURL(new RegExp(`${href}$`));
    await expect(page.locator(href!)).toBeInViewport();
    await page.setViewportSize({ width: 320, height: 700 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      .toBe(true);
  });
}

test('help pages stay available offline without replacing the app shell', async ({
  page,
  context,
}) => {
  test.skip(!process.env.WAVE_PREVIEW_URL, 'Offline verification requires the production preview.');
  const base = process.env.WAVE_PREVIEW_URL!;
  await page.goto(base);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.goto(`${base}/help.html`);
  await expect(page.getByRole('heading', { name: 'Guía de Wave' })).toBeVisible();
  await context.setOffline(true);
  await page.goto(`${base}/docs`);
  await expect(page).toHaveURL(/\/docs\/$/);
  await expect(page.getByRole('heading', { name: 'Documentation' })).toBeVisible();
  await page.goto(`${base}/docs/es`);
  await expect(page.getByRole('heading', { name: 'Documentación' })).toBeVisible();
  await page.goto(`${base}/docs/privacy`);
  await expect(page.getByRole('heading', { name: 'Privacy & rights' })).toBeVisible();
  await page.goto(`${base}/docs/guia`);
  await expect(page.getByRole('heading', { name: 'Guía de Wave' })).toBeVisible();
  await page.goto(`${base}/help-en.html`);
  await expect(page.getByRole('heading', { name: 'Wave guide' })).toBeVisible();
  await page.goto(base);
  await expect(page.locator('#root')).toBeVisible();
});

test('settings and About provide documentation without separate guide or privacy links', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.locator('[data-page-announcement]')).toHaveText('Search');
  await page.goto('/Settings');
  await expect(page.getByRole('link', { name: 'Help and user guide' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Privacy & rights' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Documentation' })).toHaveAttribute('href', '/docs/');
  await page.getByRole('button', { name: /About/ }).click();
  await expect(page.getByRole('link', { name: 'Documentation' })).toHaveCount(2);
  await page.locator('.settings-documentation').click();
  await expect(page.getByRole('heading', { name: 'Documentation' })).toBeVisible();
});

test('documentation offers English first, Spanish, and clean addresses', async ({ page }) => {
  await page.goto('/docs');
  await expect(page).toHaveURL(/\/docs\/$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Skip to content' });
  await expect(skip).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('main')).toBeFocused();
  await page.getByRole('link', { name: 'Español' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'es');
  await expect(page.getByRole('heading', { name: 'Documentación' })).toBeVisible();
  await page.locator('.docs-guide').click();
  await expect(page).toHaveURL(/\/docs\/guia\/$/);
  await expect(page.getByRole('heading', { name: 'Guía de Wave' })).toBeVisible();
  await page.goto('/docs/privacy');
  await expect(page).toHaveURL(/\/docs\/privacy\/$/);
  await expect(page.getByRole('heading', { name: 'Privacy & rights' })).toBeVisible();
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 700 });
    await page.goto('/docs/');
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      .toBe(true);
  }
});

test('guide topics lead directly to their sections and follow the selected theme', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('wave-theme', 'dark'));
  await page.goto('/docs/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  const topics = page.getByRole('navigation', { name: 'In the guide' });
  await expect(topics.getByRole('link')).toHaveCount(8);
  await topics.getByRole('link', { name: /Keep and restore your music/ }).click();
  await expect(page).toHaveURL(/\/docs\/guide\/#copies$/);
  await expect(page.locator('#copies')).toBeInViewport();
  await page.goto('/docs/es/');
  const spanishTopics = page.getByRole('navigation', { name: 'En la guía' });
  await spanishTopics.getByRole('link', { name: /Guardar y recuperar tu música/ }).click();
  await expect(page).toHaveURL(/\/docs\/guia\/#copias$/);
  await expect(page.locator('#copias')).toBeInViewport();
  await page.getByRole('link', { name: 'Documentación', exact: true }).click();
  await expect(page).toHaveURL(/\/docs\/es\/$/);
});

test('language changes blur the documentation and respect reduced motion', async ({ page }) => {
  await page.goto('/docs/');
  const switched = page.waitForURL('**/docs/es/');
  await page.getByRole('link', { name: 'Español' }).click();
  await expect(page.locator('body')).toHaveClass(/docs-language-leaving/);
  await switched;
  await expect(page.locator('html')).toHaveAttribute('lang', 'es');
  await expect(page.getByRole('heading', { name: 'Documentación' })).toBeVisible();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.getByRole('link', { name: 'English' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('body')).not.toHaveClass(/docs-language-leaving/);
});

test('documentation language transition staggers surfaces while the header slides without blur', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/docs/');
  await page.getByRole('link', { name: 'Español' }).click();
  const first = page.locator('.docs-topic').first();
  const last = page.locator('.docs-topic').last();
  expect(await first.evaluate((el) => getComputedStyle(el).animationDelay)).toBe('0.12s');
  expect(await last.evaluate((el) => getComputedStyle(el).animationDelay)).toBe('0.33s');
  await expect(page.locator('.docs-top')).toHaveCSS('animation-name', 'docs-header-out');
  await expect(page.locator('.docs-top')).toHaveCSS('filter', 'none');
  await expect(page).toHaveURL(/\/docs\/es\/$/);
});

test('guide and privacy have explicit ways back to Wave and documentation on mobile', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  for (const [url, wave, docs] of [
    ['/docs/guide/', 'Back to Wave', 'Back to documentation'],
    ['/docs/guia/', 'Volver a Wave', 'Volver a la documentación'],
    ['/docs/privacy/', 'Back to Wave', 'Back to documentation'],
  ]) {
    await page.goto(url);
    const links = page.locator('.docs-return-links');
    await expect(links.getByRole('link', { name: wave })).toHaveAttribute('href', '../../');
    await expect(links.getByRole('link', { name: docs })).toHaveAttribute(
      'href',
      url.includes('guia') ? '../es/' : '../',
    );
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await links.getByRole('link', { name: docs }).click();
    await expect(page).toHaveURL(url.includes('guia') ? /\/docs\/es\/$/ : /\/docs\/$/);
  }
});
