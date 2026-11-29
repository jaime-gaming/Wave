import { expect, test } from '@playwright/test';

for (const size of [
  { width: 320, height: 568 },
  { width: 1440, height: 900 },
]) {
  test(`the error screen uses an unbacked Wave mark with its cross above it at ${size.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    await page.goto('/');
    await page.evaluate(async () => {
      const reactPath = '/node_modules/.vite/deps/react.js';
      const { default: React } = await import(reactPath);
      const domPath = '/node_modules/.vite/deps/react-dom_client.js';
      const { default: ReactDOM } = await import(domPath);
      const componentPath = '/src/components/AppError.tsx';
      const { AppError } = await import(componentPath);
      const host = document.createElement('div');
      document.body.replaceChildren(host);
      function Broken(): never {
        throw new Error('test failure');
      }
      ReactDOM.createRoot(host).render(
        React.createElement(AppError, null, React.createElement(Broken)),
      );
    });
    const alert = page.getByRole('alert');
    await expect(alert).toContainText('We couldn’t open this screen');
    await expect(alert).not.toContainText('Wave');
    const mark = alert.locator('.app-crash-mark');
    await expect(mark).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    const wave = await mark.locator('path').first().boundingBox();
    const cross = await mark.locator('path').last().boundingBox();
    expect(cross!.y + cross!.height).toBeLessThan(wave!.y);
    expect(Math.abs(cross!.x + cross!.width / 2 - (wave!.x + wave!.width / 2))).toBeLessThan(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      size.width,
    );
    await expect(alert.getByRole('button', { name: 'Reload' })).toBeVisible();
  });
}
