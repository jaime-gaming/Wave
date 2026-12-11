import { test as base } from '@playwright/test';
import { autoDismissImportReport } from './overlays';

export const test = base.extend<{ autoDismissImportReport: boolean }>({
  // Set to false in tests that assert on the Import finished dialog itself.
  autoDismissImportReport: [true, { option: true }],
  page: async ({ page, autoDismissImportReport: enabled }, provide) => {
    if (enabled) await autoDismissImportReport(page);
    await provide(page);
  },
  context: async ({ context }, provide) => {
    await context.addInitScript(() => localStorage.setItem('wave-welcome-done', 'true'));
    await provide(context);
  },
});
export { expect } from '@playwright/test';
export type { Page } from '@playwright/test';
