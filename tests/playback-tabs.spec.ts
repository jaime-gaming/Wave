import { test, expect } from './helpers/returning-user';
import { wav } from './helpers/audio';
import { autoDismissImportReport } from './helpers/overlays';

test.beforeEach(() => {
  test.setTimeout(60_000);
});

test('playback moves between tabs and the previous tab stays paused', async ({ context }) => {
  const first = await context.newPage();
  await autoDismissImportReport(first);
  await first.goto('/Library');
  await first
    .getByLabel('Import audio files')
    .setInputFiles({ name: 'Tabs.wav', mimeType: 'audio/wav', buffer: wav('Tabs', 60) });
  await expect(first.getByRole('status')).toContainText('1 track added');
  await first.getByRole('button', { name: 'Play Tabs by Wave Tests', exact: true }).click();
  await expect(first.getByRole('button', { name: 'Pause', exact: true }).first()).toBeVisible();
  const second = await context.newPage();
  await autoDismissImportReport(second);
  await second.goto('/Library');
  await second.getByRole('button', { name: 'Play Tabs by Wave Tests', exact: true }).click();
  await expect(second.getByRole('button', { name: 'Pause', exact: true }).first()).toBeVisible();
  await expect(first.getByText('Your music is playing in another tab')).toBeVisible();
  await expect(first.getByRole('button', { name: 'Play', exact: true }).first()).toBeVisible();
  await first.getByRole('button', { name: 'Play', exact: true }).first().click();
  await expect(second.getByText('Your music is playing in another tab')).toBeVisible();
  await expect(second.getByRole('button', { name: 'Play', exact: true }).first()).toBeVisible();
  await expect(first.getByText('Your music is playing in another tab')).not.toBeVisible();
});

test('tab handoff still works when BroadcastChannel is unavailable', async ({ context }) => {
  await context.addInitScript(() => {
    Object.defineProperty(window, 'BroadcastChannel', { value: undefined, configurable: true });
  });
  const first = await context.newPage();
  await autoDismissImportReport(first);
  await first.goto('/Library');
  await first
    .getByLabel('Import audio files')
    .setInputFiles({ name: 'Fallback.wav', mimeType: 'audio/wav', buffer: wav('Fallback', 60) });
  await expect(first.getByRole('status')).toContainText('1 track added');
  await first.getByRole('button', { name: 'Play Fallback by Wave Tests', exact: true }).click();
  const second = await context.newPage();
  await autoDismissImportReport(second);
  await second.goto('/Library');
  await second.getByRole('button', { name: 'Play Fallback by Wave Tests', exact: true }).click();
  await expect(first.getByText('Your music is playing in another tab')).toBeVisible();
  await expect(first.getByRole('button', { name: 'Play', exact: true }).first()).toBeVisible();
  await second.close();
  await expect(first.getByRole('button', { name: 'Play', exact: true }).first()).toBeVisible();
  await first.getByRole('button', { name: 'Play', exact: true }).first().click();
  await expect(first.getByText('Your music is playing in another tab')).not.toBeVisible();
});
