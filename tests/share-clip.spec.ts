import { expect, test } from '@playwright/test';
import { wav } from './helpers/audio';

test('a local song produces a decorated clip with audio that can be downloaded', async ({
  page,
}) => {
  test.setTimeout(70_000);
  await page.addInitScript(() => {
    localStorage.setItem('wave-welcome-done', 'true');
    Object.defineProperty(navigator, 'canShare', {
      configurable: true,
      value: (data: ShareData) => !!data.files?.length,
    });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async (data: ShareData) => {
        const file = data.files?.[0];
        (window as unknown as { sharedClip: unknown }).sharedClip = file && {
          name: file.name,
          type: file.type,
          size: file.size,
        };
      },
    });
  });
  await page.goto('/');
  await page
    .getByLabel('Import audio files')
    .setInputFiles({ name: 'Signal.wav', mimeType: 'audio/wav', buffer: wav('Signal', 16) });
  await expect(page.getByRole('status')).toContainText('1 track added');
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('button', { name: 'Library', exact: true })
    .click();
  await page.getByRole('button', { name: 'Options for Signal' }).click();
  await page.getByRole('button', { name: 'Share a clip' }).click();
  const dialog = page.getByRole('dialog', { name: 'Share a clip' });
  await dialog.getByRole('button', { name: 'Create clip' }).click();
  await expect(dialog.getByRole('status')).toBeVisible();
  const link = dialog.getByRole('link', { name: 'Download clip' });
  await expect(link).toBeVisible({ timeout: 45_000 });
  const video = dialog.getByLabel('Clip preview');
  await expect(video).toBeVisible();
  const result = await video.evaluate(async (element: HTMLVideoElement) => {
    const blob = await (await fetch(element.src)).blob();
    await new Promise<void>((resolve, reject) => {
      if (element.readyState >= 1) resolve();
      else {
        element.onloadedmetadata = () => resolve();
        element.onerror = () => reject(new Error('bad video'));
      }
    });
    return {
      size: blob.size,
      type: blob.type,
      width: element.videoWidth,
      height: element.videoHeight,
    };
  });
  expect(result.size).toBeGreaterThan(10_000);
  expect(result.type).toMatch(/^video\/(mp4|webm)$/);
  expect(result.width).toBe(720);
  expect(result.height).toBe(1280);
  const audio = await video.evaluate(async (element: HTMLVideoElement) => {
    const media = element as HTMLVideoElement & { captureStream: () => MediaStream };
    await element.play();
    const stream = media.captureStream();
    const context = new AudioContext();
    await context.resume();
    const analyser = context.createAnalyser();
    const source = context.createMediaStreamSource(stream);
    source.connect(analyser);
    await new Promise((resolve) => setTimeout(resolve, 500));
    const samples = new Uint8Array(analyser.fftSize);
    analyser.getByteTimeDomainData(samples);
    const peak = Math.max(...Array.from(samples, (value) => Math.abs(value - 128)));
    const tracks = stream.getAudioTracks().length;
    element.pause();
    source.disconnect();
    await context.close();
    return { peak, tracks };
  });
  expect(audio.tracks).toBeGreaterThan(0);
  expect(audio.peak).toBeGreaterThan(0);
  // This exercises the browser share-sheet handoff, not WhatsApp itself.
  await expect(dialog).toContainText('WhatsApp');
  await dialog.getByRole('button', { name: 'Share clip' }).click();
  const shared = await page.evaluate(
    () =>
      (window as unknown as { sharedClip: { name: string; type: string; size: number } })
        .sharedClip,
  );
  expect(shared.name).toMatch(/\.(mp4|webm)$/);
  expect(shared.type).toMatch(/^video\/(mp4|webm)$/);
  expect(shared.size).toBe(result.size);
});
