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
    await expect(nav.getByRole('link')).toHaveCount(7);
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
  await expect(page.getByRole('heading', { name: 'Documentación de Wave' })).toBeVisible();
  await page.goto(`${base}/help-en.html`);
  await expect(page.getByRole('heading', { name: 'Wave guide' })).toBeVisible();
  await page.goto(base);
  await expect(page.locator('#root')).toBeVisible();
});

test('settings provides a guide link and navigation announces the current section', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.locator('[data-page-announcement]')).toHaveText('Search');
  await page.goto('/Settings');
  const link = page.getByRole('link', { name: 'Help and user guide' });
  await expect(link).toHaveAttribute('href', '/help-en.html');
  await link.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Wave guide' })).toBeVisible();
});

test('documentation hub opens the guide and privacy page', async ({ page }) => {
  await page.goto('/Settings');
  await page.getByRole('link', { name: 'Documentation' }).click();
  await expect(page).toHaveURL(/\/docs\/$/);
  await expect(page.getByRole('heading', { name: 'Documentación de Wave' })).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Saltar al contenido' })).toBeFocused();
  await page.getByRole('link', { name: 'Guía de uso' }).click();
  await expect(page.getByRole('heading', { name: 'Guía de Wave' })).toBeVisible();
  await page.goBack();
  await page
    .getByRole('navigation', { name: 'Documentación en español' })
    .getByRole('link', { name: 'Privacy & rights' })
    .click();
  await expect(page.getByRole('heading', { name: 'Privacy & rights' })).toBeVisible();
});
