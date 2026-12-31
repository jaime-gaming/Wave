import { test, expect, type Page } from './helpers/returning-user';
import { createHash } from 'node:crypto';
import { wav } from './helpers/audio';
import jsQR from 'jsqr';

async function prepare(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('wave-animations-enabled', 'false');
    Object.defineProperty(navigator, 'share', {
      value: async (data: { url: string }) => {
        (window as unknown as { shared: string }).shared = data.url;
      },
    });
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (text: string) => {
          (window as unknown as { copied: string }).copied = text;
        },
      },
    });
  });
}

async function copiedLink(page: Page) {
  await page.getByRole('button', { name: 'Copy link' }).click();
  return page.evaluate(() => (window as unknown as { copied: string }).copied);
}

test('two browsers pair with pasted links and transfer a verified local song', async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const hostContext = await browser.newContext({ baseURL });
  const guestContext = await browser.newContext({ baseURL });
  await hostContext.addInitScript(() => localStorage.setItem('wave-welcome-done', 'true'));
  await guestContext.addInitScript(() => localStorage.setItem('wave-welcome-done', 'true'));
  const host = await hostContext.newPage();
  const guest = await guestContext.newPage();
  try {
    await prepare(host);
    await prepare(guest);
    // Exercise the offline/manual fallback separately from the short-code route.
    await host.route('**/api/pair/create', (route) => route.fulfill({ status: 503, body: '{}' }));
    await host.goto('/Library');
    const audio = wav('Signal', 4);
    await host
      .getByLabel('Import audio files')
      .setInputFiles({ name: 'Signal.wav', mimeType: 'audio/wav', buffer: audio });
    await expect(host.getByRole('status')).toContainText('1 track added');
    await host.goto('/Settings/Devices');
    await guest.goto('/Settings/Devices');
    await host.getByRole('button', { name: 'Start linking' }).click();
    await host.getByRole('button', { name: 'Show my code' }).click();
    await expect(host.getByAltText('Wave pairing code')).toBeVisible({ timeout: 20_000 });
    await host.getByRole('button', { name: 'Share link' }).click();
    const shared = await host.evaluate(() => (window as unknown as { shared: string }).shared);
    const invite = await copiedLink(host);
    const qr = await host
      .getByAltText('Wave pairing code')
      .evaluate(async (image: HTMLImageElement) => {
        if (!image.complete || image.naturalWidth === 0) {
          await new Promise<void>((resolve, reject) => {
            image.addEventListener('load', () => resolve(), { once: true });
            image.addEventListener('error', () => reject(new Error('Pairing QR failed to load')), {
              once: true,
            });
          });
        }
        const width = image.naturalWidth;
        const height = image.naturalHeight;
        const canvas = document.createElement('canvas');
        canvas.width = width + 20;
        canvas.height = height + 20;
        const ctx = canvas.getContext('2d')!;
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(image, 10, 10, width, height);
        return {
          data: Array.from(ctx.getImageData(0, 0, canvas.width, canvas.height).data),
          width: canvas.width,
          height: canvas.height,
        };
      });
    expect(jsQR(new Uint8ClampedArray(qr.data), qr.width, qr.height)?.data).toBe(invite);
    expect(shared).toBe(invite);
    await expect(host.getByLabel('Pairing link')).toHaveValue(invite);
    await guest.goto(invite);
    await expect(guest.getByRole('region', { name: 'Incoming device link' })).toBeVisible();
    await guest.getByRole('button', { name: 'Continue' }).click();
    await expect(guest.getByAltText('Wave pairing code')).toBeVisible({ timeout: 20_000 });
    const reply = await copiedLink(guest);
    // Sending the first link back must not break the waiting first device.
    await host.getByLabel('Pairing code from the other device').fill(invite);
    await host.getByRole('button', { name: 'Use it' }).click();
    await expect(host.getByRole('alert')).toContainText('Use the reply');
    // Opening a reply in a fresh tab cannot restore the first connection.
    const replyTab = await hostContext.newPage();
    await replyTab.goto(reply);
    await expect(
      replyTab.getByRole('heading', { name: 'Return to the first device' }),
    ).toBeVisible();
    await expect(replyTab.getByLabel('Reply link')).toHaveValue(reply);
    await replyTab.close();
    // Opening it as a fragment in the original page preserves that connection.
    await host.evaluate((link) => {
      location.hash = new URL(link).hash;
    }, reply);
    await expect(host.getByRole('region', { name: 'Incoming device link' })).toBeVisible();
    await host.getByRole('button', { name: 'Continue' }).click();
    const hostCode = host.getByLabel('Pairing code', { exact: true });
    const guestCode = guest.getByLabel('Pairing code', { exact: true });
    await expect(hostCode).toBeVisible({ timeout: 20_000 });
    await expect(guestCode).toBeVisible({ timeout: 20_000 });
    expect(await hostCode.textContent()).toBe(await guestCode.textContent());
    await host.getByRole('button', { name: 'They match' }).click();
    await guest.getByRole('button', { name: 'They match' }).click();
    await expect(host.getByRole('button', { name: 'Disconnect' })).toBeVisible();
    await expect(guest.getByRole('button', { name: 'Disconnect' })).toBeVisible();
    await expect(guest.getByRole('button', { name: 'Disconnect' })).toBeVisible();
    const remembered = guest.locator('.devices-device-list li');
    await expect(remembered).toContainText('Connected now');
    await guest.getByRole('button', { name: 'View available songs' }).click();
    await expect(guest.getByText(/Only songs that can be shared/)).toBeVisible();
    await guest.getByRole('button', { name: 'Select all' }).click();
    await expect(guest.getByRole('checkbox', { name: /Signal/ })).toBeChecked();
    await guest.getByRole('button', { name: 'Bring 1' }).click();
    await expect(guest.getByText('Signal', { exact: true }).last()).toBeVisible({
      timeout: 30_000,
    });
    const receivedHash = await expect
      .poll(
        async () =>
          guest.evaluate(async () => {
            const db = await new Promise<IDBDatabase>((resolve, reject) => {
              const request = indexedDB.open('wave-sync');
              request.onsuccess = () => resolve(request.result);
              request.onerror = () => reject(request.error);
            });
            const audio = await new Promise<Array<{ bytes: ArrayBuffer; type: string }>>(
              (resolve, reject) => {
                const request = db.transaction('audio').objectStore('audio').getAll();
                request.onsuccess = () => resolve(request.result);
                request.onerror = () => reject(request.error);
              },
            );
            db.close();
            if (!audio.length) return '';
            const digest = await crypto.subtle.digest('SHA-256', audio[0].bytes);
            return (
              Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join(
                '',
              ) +
              ':' +
              audio[0].type
            );
          }),
        { timeout: 30_000 },
      )
      .toBe(`${createHash('sha256').update(audio).digest('hex')}:audio/wav`);
    void receivedHash;

    await hostContext.close();
    await guest.reload();
    await expect(guest.locator('.devices-device-list li')).toContainText(
      'Remembered, not connected',
    );
    const borrowed = guest.locator('.devices-song-loans li').filter({ hasText: 'Signal' });
    await expect(borrowed).toBeVisible();
    await borrowed.getByRole('button', { name: 'Add to library' }).click();
    await expect(guest.getByText('Kept “Signal” in your library.')).toBeVisible();
    await guest.goto('/Library');
    await expect(
      guest.getByRole('button', { name: 'Play Signal by Wave Tests', exact: true }),
    ).toBeVisible();
    await guest.getByRole('button', { name: 'Play Signal by Wave Tests', exact: true }).click();
    await expect(guest.getByRole('button', { name: 'Pause', exact: true }).first()).toBeVisible();
  } finally {
    await hostContext.close();
    await guestContext.close();
  }
});

test('device linking controls fit a narrow browser window', async ({ page }) => {
  await page.setViewportSize({ width: 240, height: 480 });
  await page.goto('/Settings/Devices');
  await expect(page.getByRole('region', { name: 'Start a link' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Show my code' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Start linking' }).click();
  await expect(page.getByRole('button', { name: 'Show my code' })).toBeVisible();
  await page.getByRole('button', { name: 'Enter or scan a code' }).click();
  await expect(page.getByRole('group', { name: 'Six-digit connection code' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(240);
});

test('connection instructions are readable in Spanish on a narrow screen', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('wave-language', 'es'));
  await page.setViewportSize({ width: 320, height: 600 });
  await page.goto('/Settings/Devices');
  await page.getByRole('button', { name: 'Empezar a vincular' }).click();
  await expect(page.getByText('Conecta en tres pasos')).toBeVisible();
  await page.getByRole('button', { name: 'Introducir o escanear un código' }).click();
  await expect(page.getByText('Introduce un código de conexión')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('cancelling preparation does not reopen the connection screen later', async ({ page }) => {
  await page.addInitScript(() => {
    class SlowPeer {
      iceGatheringState = 'gathering';
      localDescription: { toJSON: () => { type: string; sdp: string } } | null = null;
      createDataChannel() {
        return { readyState: 'connecting', close: () => {} };
      }
      async createOffer() {
        return { type: 'offer', sdp: 'test' };
      }
      async setLocalDescription() {
        this.localDescription = { toJSON: () => ({ type: 'offer', sdp: 'test' }) };
      }
      close() {}
    }
    Object.defineProperty(window, 'RTCPeerConnection', { value: SlowPeer });
  });
  await page.goto('/Settings/Devices');
  await page.getByRole('button', { name: 'Start linking' }).click();
  await page.getByRole('button', { name: 'Show my code' }).click();
  await expect(page.getByText('Getting the devices ready to connect…')).toBeVisible();
  await page.locator('.devices-preparing').getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('button', { name: 'Show my code' })).toBeEnabled();
  await page.waitForTimeout(500);
  await expect(page.getByAltText('Wave pairing code')).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

// The handshake waits in this file are CPU-sensitive on shared runners; running
// them one at a time inside this file keeps the rendezvous responsive.
test.describe.configure({ mode: 'serial' });

test('six digits connect two browsers without exchanging a reply', async ({ browser, baseURL }) => {
  test.setTimeout(120_000);
  const first = await browser.newContext({ baseURL });
  const second = await browser.newContext({ baseURL });
  await first.addInitScript(() => localStorage.setItem('wave-welcome-done', 'true'));
  await second.addInitScript(() => localStorage.setItem('wave-welcome-done', 'true'));
  const host = await first.newPage(),
    guest = await second.newPage();
  try {
    await prepare(host);
    await prepare(guest);
    await host.goto('/Library');
    const audio = wav('Signal', 4);
    await host
      .getByLabel('Import audio files')
      .setInputFiles({ name: 'Signal.wav', mimeType: 'audio/wav', buffer: audio });
    await expect(host.getByRole('status')).toContainText('1 track added');
    await host.goto('/Settings/Devices');
    await guest.goto('/Settings/Devices');
    await host.getByRole('button', { name: 'Start linking' }).click();
    await host.getByRole('button', { name: 'Show my code' }).click();
    const codeElement = host.getByLabel('Connection code', { exact: true });
    await expect(codeElement).toBeVisible({ timeout: 20000 });
    const code = (await codeElement.textContent())!.replace(/\s/gu, '');
    expect(code).toMatch(/^\d{6}$/u);
    await guest.getByRole('button', { name: 'Enter or scan a code' }).click();
    const firstDigit = guest.getByRole('textbox', { name: 'Digit 1 of 6' });
    await firstDigit.focus();
    await guest.keyboard.type(code);
    for (let i = 0; i < 6; i++)
      await expect(guest.getByRole('textbox', { name: `Digit ${i + 1} of 6` })).toHaveValue(
        code[i],
      );
    await guest.keyboard.press('Enter');
    const a = host.getByLabel('Pairing code', { exact: true }),
      b = guest.getByLabel('Pairing code', { exact: true });
    await expect(a).toBeVisible({ timeout: 30000 });
    await expect(b).toBeVisible({ timeout: 30000 });
    expect(await a.textContent()).toBe(await b.textContent());
    await host.getByRole('button', { name: 'They match' }).click();
    await guest.getByRole('button', { name: 'They match' }).click();
    await expect(host.getByRole('button', { name: 'Disconnect' })).toBeVisible();
    await expect(guest.getByRole('button', { name: 'Disconnect' })).toBeVisible();
    await guest.getByRole('button', { name: 'View available songs' }).click();
    await guest.getByRole('button', { name: 'Select all' }).click();
    await guest.getByRole('button', { name: 'Bring 1' }).click();
    await expect(guest.getByText('Signal', { exact: true }).last()).toBeVisible({ timeout: 30000 });
    await expect
      .poll(
        () =>
          guest.evaluate(async () => {
            const db = await new Promise<IDBDatabase>((resolve, reject) => {
              const request = indexedDB.open('wave-sync');
              request.onsuccess = () => resolve(request.result);
              request.onerror = () => reject(request.error);
            });
            const copies = await new Promise<Array<{ bytes: ArrayBuffer }>>((resolve, reject) => {
              const request = db.transaction('audio').objectStore('audio').getAll();
              request.onsuccess = () => resolve(request.result);
              request.onerror = () => reject(request.error);
            });
            db.close();
            if (!copies.length) return '';
            const hash = await crypto.subtle.digest('SHA-256', copies[0].bytes);
            return Array.from(new Uint8Array(hash), (byte) =>
              byte.toString(16).padStart(2, '0'),
            ).join('');
          }),
        { timeout: 30000 },
      )
      .toBe(createHash('sha256').update(audio).digest('hex'));
  } finally {
    await first.close();
    await second.close();
  }
});

test('the short QR link opens the invitation on another browser', async ({ browser, baseURL }) => {
  test.setTimeout(120_000);
  const first = await browser.newContext({ baseURL });
  const second = await browser.newContext({ baseURL });
  await first.addInitScript(() => localStorage.setItem('wave-welcome-done', 'true'));
  await second.addInitScript(() => localStorage.setItem('wave-welcome-done', 'true'));
  const host = await first.newPage(),
    guest = await second.newPage();
  try {
    await prepare(host);
    await host.goto('/Settings/Devices');
    await host.getByRole('button', { name: 'Start linking' }).click();
    await host.getByRole('button', { name: 'Show my code' }).click();
    await expect(host.getByLabel('Connection code', { exact: true })).toBeVisible({
      timeout: 20000,
    });
    const link = await host.getByLabel('Pairing link').inputValue();
    expect(link).toContain('#wave-pair-code=');
    await guest.goto(link);
    await expect(guest.getByRole('region', { name: 'Incoming device link' })).toBeVisible();
    await guest.getByRole('button', { name: 'Continue' }).click();
    const a = host.getByLabel('Pairing code', { exact: true }),
      b = guest.getByLabel('Pairing code', { exact: true });
    await expect(a).toBeVisible({ timeout: 30000 });
    await expect(b).toBeVisible({ timeout: 30000 });
    expect(await a.textContent()).toBe(await b.textContent());
    await host.getByRole('button', { name: 'They match' }).click();
    await guest.getByRole('button', { name: 'They match' }).click();
    await expect(host.getByRole('button', { name: 'Disconnect' })).toBeVisible();
  } finally {
    await first.close();
    await second.close();
  }
});

test('the six boxes accept typing, corrections and a pasted code', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 600 });
  await page.goto('/Settings/Devices');
  await page.getByRole('button', { name: 'Enter or scan a code' }).click();
  const digit = (index: number) => page.getByRole('textbox', { name: `Digit ${index} of 6` });
  await digit(1).click();
  await page.keyboard.type('123456');
  for (let index = 1; index <= 6; index++) await expect(digit(index)).toHaveValue(String(index));
  await digit(4).click();
  await page.keyboard.press('Backspace');
  await expect(page.getByRole('button', { name: 'Connect', exact: true })).toBeDisabled();
  await page.keyboard.type('9');
  await expect(digit(4)).toHaveValue('9');
  await digit(6).evaluate((input) => {
    const data = new DataTransfer();
    data.setData('text/plain', '012 345');
    input.dispatchEvent(
      new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data }),
    );
  });
  for (let index = 1; index <= 6; index++)
    await expect(digit(index)).toHaveValue('012345'[index - 1]);
  await expect(page.getByRole('button', { name: 'Connect', exact: true })).toBeEnabled();
  await page.getByText('Use a link instead').click();
  await expect(page.getByLabel('Pairing code from the other device')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
