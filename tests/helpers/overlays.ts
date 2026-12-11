import type { Page } from '@playwright/test';

/**
 * The import report opens at the end of every import and intercepts pointer
 * events until it is dismissed. Interaction tests auto-dismiss it with
 * "Done". Tests that exercise the report itself must opt out with
 * `test.use({ autoDismissImportReport: false })`.
 */
export async function autoDismissImportReport(page: Page): Promise<void> {
  await page.addLocatorHandler(
    page.getByRole('dialog', { name: 'Import finished' }),
    async (dialog) => {
      await dialog.getByRole('button', { name: 'Done' }).click();
    },
  );
}
