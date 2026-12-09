import { test, expect } from './helpers/returning-user';

test('the narrow Wave mark flattens on hover and returns when leaving or clicking', async ({
  page,
}) => {
  await page.setViewportSize({ width: 900, height: 800 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');
  const brand = page.getByRole('link', { name: 'Wave home' });
  const path = brand.locator('.wave-wordmark-mark path');
  await expect(path).toBeVisible();
  const original = await path.getAttribute('d');
  await brand.hover();
  await expect.poll(() => path.getAttribute('d')).not.toBe(original);
  await page.mouse.move(500, 700);
  await expect.poll(() => path.getAttribute('d')).toBe(original);
  await brand.hover();
  await expect.poll(() => path.getAttribute('d')).not.toBe(original);
  await brand.click();
  await expect.poll(() => path.getAttribute('d')).toBe(original);
});

test('the logo does not animate when reduced motion is requested', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 800 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const brand = page.getByRole('link', { name: 'Wave home' });
  const path = brand.locator('.wave-wordmark-mark path');
  const original = await path.getAttribute('d');
  await brand.hover();
  await expect(path).toHaveAttribute('d', original!);
});
