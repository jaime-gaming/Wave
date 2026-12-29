import { expect, test } from '@playwright/test';
import { autoDismissImportReport } from './helpers/overlays';
import { wav } from './helpers/audio';

// The import report modal intercepts pointer events once an import lands; these
// tests never assert on it, so dismiss it automatically.
test.beforeEach(async ({ page }) => {
  await autoDismissImportReport(page);
});

test.use({ hasTouch: true, isMobile: true });

test('a local song produces a decorated clip with audio that can be downloaded', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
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
    .setInputFiles({ name: 'Signal.wav', mimeType: 'audio/wav', buffer: wav('Signal', 30) });
  await expect(page.getByRole('status')).toContainText('1 track added');
  {
    // Synthetic cover and audio: the screenshot documents a real Wave-generated clip,
    // not a WhatsApp publication or copyrighted recording.
    await page.evaluate(async () => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 500;
      const ctx = canvas.getContext('2d')!;
      const gradient = ctx.createLinearGradient(0, 0, 500, 500);
      gradient.addColorStop(0, '#e92d2d');
      gradient.addColorStop(1, '#9b1010');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 500, 500);
      ctx.fillStyle = '#f83838';
      ctx.beginPath();
      ctx.arc(250, 220, 120, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ad1818';
      ctx.fillRect(0, 310, 500, 190);
      ctx.fillStyle = '#f83838';
      ctx.font = 'bold 38px sans-serif';
      ctx.fillText('SIGNAL', 44, 405);
      const artwork = canvas.toDataURL('image/png');
      const request = indexedDB.open('wave-library');
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('tracks', 'readwrite');
        const store = tx.objectStore('tracks');
        const all = store.getAll();
        all.onsuccess = () => {
          for (const track of all.result) store.put({ ...track, artwork });
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    });
    await page.reload();
  }
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('button', { name: 'Library', exact: true })
    .click();
  await page.getByRole('button', { name: 'Options for Signal' }).click();
  await page.getByRole('button', { name: 'Share a clip' }).click();
  const dialog = page.getByRole('dialog', { name: 'Share a clip' });
  await expect(dialog.getByRole('img', { name: 'Clip design preview' })).toBeVisible();
  await expect(dialog.getByText(/25-second clip with your cover/)).toBeVisible();
  await dialog.getByRole('button', { name: /Soft/ }).click();
  await expect(dialog.getByRole('button', { name: /Soft/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await dialog.getByRole('button', { name: 'Choose myself' }).click();
  await dialog.getByRole('slider', { name: /Start at/ }).fill('5');
  await expect(dialog.getByText('0:05').first()).toBeVisible();
  // Moving the slider only seeks; hearing the moment is always an explicit
  // action. Use the button, then the audio element must be playing.
  await dialog.getByRole('button', { name: 'Listen to this moment' }).click();
  await expect
    .poll(() =>
      dialog.locator('.clip-moment audio').evaluate((element: HTMLAudioElement) => !element.paused),
    )
    .toBe(true);
  await expect(dialog.locator('.clip-waveform')).toBeVisible();
  await expect(dialog.locator('.clip-waveform line')).toHaveCount(160);
  await dialog.getByRole('button', { name: 'Create clip' }).click();
  await expect(dialog.getByRole('status')).toBeVisible();
  const link = dialog.getByRole('link', { name: 'Download clip' });
  await expect(link).toBeVisible({ timeout: 90_000 });
  const preview = dialog.getByLabel('Clip preview');
  await expect(preview).toBeVisible();
  await expect
    .poll(() => preview.evaluate((element: HTMLVideoElement) => element.currentTime), {
      timeout: 8000,
    })
    .toBeGreaterThan(0);
  await page.evaluate(
    (url) => {
      const element = document.createElement('video');
      element.src = url ?? '';
      element.setAttribute('data-test-clip', '');
      Object.assign(element.style, {
        position: 'fixed',
        width: '1px',
        height: '1px',
        opacity: '0',
        pointerEvents: 'none',
      });
      document.body.append(element);
    },
    await link.getAttribute('href'),
  );
  const video = page.locator('video[data-test-clip]');
  if (process.env.WAVE_CAPTURE_SHARE) {
    await video.evaluate(async (element: HTMLVideoElement) => {
      await element.play();
      await new Promise((resolve) => setTimeout(resolve, 1500));
      element.pause();
    });
    await page.mouse.move(0, 0);
    await page.waitForTimeout(800);
    await page.screenshot({ path: 'docs/media/share-clip-mobile.png' });
  }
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
      duration: element.duration,
    };
  });
  expect(result.size).toBeGreaterThan(10_000);
  expect(result.type).toMatch(/^video\/(mp4|webm)$/);
  expect(result.width).toBe(720);
  expect(result.height).toBe(1280);
  expect(result.duration).toBeGreaterThanOrEqual(24.9);
  expect(result.duration).toBeLessThan(25.3);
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
  const endingAudio = await video.evaluate(async (element: HTMLVideoElement) => {
    await new Promise<void>((resolve) => {
      element.onseeked = () => resolve();
      element.currentTime = 22;
    });
    const stream = (
      element as HTMLVideoElement & { captureStream: () => MediaStream }
    ).captureStream();
    const context = new AudioContext();
    const source = context.createMediaStreamSource(stream);
    const analyser = context.createAnalyser();
    source.connect(analyser);
    await context.resume();
    await element.play();
    await new Promise((resolve) => setTimeout(resolve, 500));
    const samples = new Uint8Array(analyser.fftSize);
    analyser.getByteTimeDomainData(samples);
    const peak = Math.max(...Array.from(samples, (value) => Math.abs(value - 128)));
    element.pause();
    source.disconnect();
    await context.close();
    return peak;
  });
  expect(endingAudio).toBeGreaterThan(0);
  const paletteFrames = await video.evaluate(async (element: HTMLVideoElement) => {
    const canvas = document.createElement('canvas');
    canvas.width = element.videoWidth;
    canvas.height = element.videoHeight;
    const context = canvas.getContext('2d')!;
    const pixel = async (time: number) => {
      await new Promise<void>((resolve) => {
        element.onseeked = () => resolve();
        element.currentTime = time;
      });
      context.drawImage(element, 0, 0);
      return Array.from(context.getImageData(15, 120, 1, 1).data);
    };
    return { before: await pixel(0.07), after: await pixel(1.3) };
  });
  expect(paletteFrames.before[2]).toBeGreaterThan(paletteFrames.before[0]);
  expect(paletteFrames.after[0]).toBeGreaterThan(paletteFrames.after[2]);
  const fadeLevels = await video.evaluate(async (element: HTMLVideoElement) => {
    const stream = (
      element as HTMLVideoElement & { captureStream: () => MediaStream }
    ).captureStream();
    const context = new AudioContext();
    const source = context.createMediaStreamSource(stream);
    const analyser = context.createAnalyser();
    source.connect(analyser);
    await context.resume();
    const sample = async (time: number) => {
      await new Promise<void>((resolve) => {
        element.onseeked = () => resolve();
        element.currentTime = time;
      });
      await element.play();
      await new Promise((resolve) => setTimeout(resolve, 180));
      const values = new Float32Array(analyser.fftSize);
      analyser.getFloatTimeDomainData(values);
      element.pause();
      return Math.sqrt(values.reduce((sum, value) => sum + value * value, 0) / values.length);
    };
    const full = await sample(22.1),
      fading = await sample(24.55);
    source.disconnect();
    await context.close();
    return { full, fading };
  });
  expect(fadeLevels.full).toBeGreaterThan(0.001);
  expect(fadeLevels.fading).toBeLessThan(fadeLevels.full * 0.4);
  const writing = await video.evaluate(async (element: HTMLVideoElement) => {
    const canvas = document.createElement('canvas');
    canvas.width = element.videoWidth;
    canvas.height = element.videoHeight;
    const ctx = canvas.getContext('2d')!;
    const count = async (time: number) => {
      await new Promise<void>((resolve) => {
        element.onseeked = () => resolve();
        element.currentTime = time;
      });
      ctx.drawImage(element, 0, 0);
      const pixels = ctx.getImageData(100, 550, 520, 120).data;
      let bright = 0;
      for (let i = 0; i < pixels.length; i += 4)
        if (pixels[i] > 180 && pixels[i + 1] > 180 && pixels[i + 2] > 180) bright++;
      return bright;
    };
    return { early: await count(21), complete: await count(22) };
  });
  expect(writing.complete).toBeGreaterThan(writing.early);
  const ending = await video.evaluate(async (element: HTMLVideoElement) => {
    await new Promise<void>((resolve, reject) => {
      element.onseeked = () => resolve();
      element.onerror = () => reject(new Error('could not seek clip'));
      element.currentTime = 24;
    });
    const canvas = document.createElement('canvas');
    canvas.width = element.videoWidth;
    canvas.height = element.videoHeight;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(element, 0, 0);
    const bright = (x: number, y: number, w: number, h: number) => {
      const data = ctx.getImageData(x, y, w, h).data;
      let count = 0;
      for (let i = 0; i < data.length; i += 4)
        if (data[i] > 180 && data[i + 1] > 180 && data[i + 2] > 180) count++;
      return count;
    };
    return { logo: bright(100, 550, 520, 120), link: bright(100, 710, 520, 60) };
  });
  expect(ending.logo).toBeGreaterThan(300);
  expect(ending.link).toBeGreaterThan(100);
  // This exercises the browser share-sheet handoff, not WhatsApp itself.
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

test('older browsers can still create the full clip using the slower option', async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => {
    localStorage.setItem('wave-welcome-done', 'true');
    Object.defineProperty(window, 'VideoEncoder', { configurable: true, value: undefined });
    Object.defineProperty(window, 'AudioEncoder', { configurable: true, value: undefined });
  });
  await page.goto('/');
  await page
    .getByLabel('Import audio files')
    .setInputFiles({ name: 'Fallback.wav', mimeType: 'audio/wav', buffer: wav('Fallback', 30) });
  await expect(page.getByRole('status')).toContainText('1 track added');
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('button', { name: 'Library', exact: true })
    .click();
  await page.getByRole('button', { name: 'Options for Fallback' }).click();
  await page.getByRole('button', { name: 'Share a clip' }).click();
  const dialog = page.getByRole('dialog', { name: 'Share a clip' });
  await dialog.getByRole('button', { name: 'Create clip' }).click();
  const progress = dialog.getByRole('progressbar', { name: 'Clip progress' });
  await expect(progress).toBeVisible();
  expect((await progress.boundingBox())!.height).toBeLessThanOrEqual(4);
  await expect
    .poll(async () => Number(await progress.getAttribute('value')), { timeout: 10000 })
    .toBeGreaterThan(0.05);
  const link = dialog.getByRole('link', { name: 'Download clip' });
  await expect(link).toBeVisible({ timeout: 65_000 });
  const file = await link.evaluate(async (element: HTMLAnchorElement) => {
    const blob = await (await fetch(element.href)).blob();
    return { type: blob.type, size: blob.size };
  });
  expect(file.type).toMatch(/^video\/(mp4|webm)$/);
  expect(file.size).toBeGreaterThan(10_000);
  const fade = await link.evaluate(async (element: HTMLAnchorElement) => {
    const video = document.createElement('video');
    video.src = element.href;
    video.muted = true;
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error('bad recording'));
    });
    const stream = (
      video as HTMLVideoElement & { captureStream: () => MediaStream }
    ).captureStream();
    const context = new AudioContext();
    const source = context.createMediaStreamSource(stream);
    const analyser = context.createAnalyser();
    source.connect(analyser);
    await context.resume();
    const sample = async (time: number) => {
      await new Promise<void>((resolve) => {
        video.onseeked = () => resolve();
        video.currentTime = time;
      });
      await video.play();
      await new Promise((resolve) => setTimeout(resolve, 180));
      const values = new Float32Array(analyser.fftSize);
      analyser.getFloatTimeDomainData(values);
      video.pause();
      return Math.sqrt(values.reduce((sum, value) => sum + value * value, 0) / values.length);
    };
    const full = await sample(22.1),
      fading = await sample(24.55);
    source.disconnect();
    await context.close();
    return { full, fading };
  });
  expect(fade.full).toBeGreaterThan(0.001);
  expect(fade.fading).toBeLessThan(fade.full * 0.5);
});

test('the clip screen fits and its action remains reachable on a small screen', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 480 });
  await page.addInitScript(() => localStorage.setItem('wave-welcome-done', 'true'));
  await page.goto('/');
  await page
    .getByLabel('Import audio files')
    .setInputFiles({ name: 'Small.wav', mimeType: 'audio/wav', buffer: wav('Small', 30) });
  await expect(page.getByRole('status')).toContainText('1 track added');
  await page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('button', { name: 'Library', exact: true })
    .click();
  await page.getByRole('button', { name: 'Options for Small' }).click();
  await page.getByRole('button', { name: 'Share a clip' }).click();
  const dialog = page.getByRole('dialog', { name: 'Share a clip' });
  await dialog.getByRole('button', { name: 'Choose myself' }).click();
  const slider = dialog.getByRole('slider', { name: /Start at/ });
  await slider.fill('3');
  await expect(slider).toHaveValue('3');
  const timeline = dialog.locator('.clip-timeline');
  const box = await timeline.boundingBox();
  if (!box) throw new Error('Timeline is missing');
  await page.mouse.click(box.x + 2, box.y + box.height / 2);
  await expect(slider).toHaveValue('0');
  await page.mouse.click(box.x + box.width - 2, box.y + box.height / 2);
  await expect(slider).toHaveValue('5');
  await slider.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(slider).toHaveValue('4');
  const create = dialog.getByRole('button', { name: 'Create clip' });
  await create.scrollIntoViewIfNeeded();
  await expect(create).toBeInViewport();
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await create.click();
  const download = dialog.getByRole('link', { name: 'Download clip' });
  await expect(download).toBeVisible({ timeout: 90000 });
  await download.scrollIntoViewIfNeeded();
  await expect(download).toBeInViewport();
  await expect(dialog.getByLabel('Clip preview')).toBeVisible();
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
});
