import type { Track } from '../domain/types';

export const SHARE_CLIP_SECONDS = 20;
export const SHARE_CLIP_MIN_SECONDS = 15;
const MAX_AUDIO_BYTES = 48 * 1024 * 1024;
const MAX_AUDIO_SECONDS = 600;

/** Find the loudest contiguous window using 1/4-second RMS buckets. */
export function energeticStart(buffer: AudioBuffer, lengthSeconds: number): number {
  const windowSize = Math.max(1, Math.round(buffer.sampleRate / 4));
  const windowCount = Math.ceil(buffer.length / windowSize);
  const energy = new Float64Array(windowCount);
  for (let bin = 0; bin < windowCount; bin++) {
    const from = bin * windowSize;
    const to = Math.min(buffer.length, from + windowSize);
    let total = 0;
    for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
      const data = buffer.getChannelData(channel);
      for (let i = from; i < to; i++) total += data[i] * data[i];
    }
    energy[bin] = total / Math.max(1, (to - from) * buffer.numberOfChannels);
  }
  const width = Math.max(1, Math.floor(lengthSeconds * 4));
  let total = 0;
  for (let i = 0; i < Math.min(width, windowCount); i++) total += energy[i];
  let best = total;
  let bestBin = 0;
  for (let i = width; i < windowCount; i++) {
    total += energy[i] - energy[i - width];
    if (total > best) {
      best = total;
      bestBin = i - width + 1;
    }
  }
  return Math.max(0, Math.min(bestBin / 4, buffer.duration - lengthSeconds));
}

function text(ctx: CanvasRenderingContext2D, value: string, max: number) {
  if (ctx.measureText(value).width <= max) return value;
  const letters = Array.from(value);
  while (letters.length && ctx.measureText(`${letters.join('')}…`).width > max) letters.pop();
  return `${letters.join('')}…`;
}

async function coverImage(artwork?: string): Promise<HTMLImageElement | null> {
  // Never draw a remote image that could taint the recording canvas.
  if (!artwork || !/^(?:data:image\/|blob:)/iu.test(artwork)) return null;
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = artwork;
  });
}

function paint(
  canvas: HTMLCanvasElement,
  track: Track,
  image: HTMLImageElement | null,
  progress: number,
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  const w = canvas.width;
  const h = canvas.height;
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#253b62');
  bg.addColorStop(0.55, '#101722');
  bg.addColorStop(1, '#121624');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#f0f4ff';
  ctx.font = '700 34px sans-serif';
  ctx.fillText('WAVE', 62, 110);
  const x = 62,
    y = 220,
    size = w - 124;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, size, size, 28);
  ctx.clip();
  if (image && image.naturalWidth && image.naturalHeight) {
    const scale = Math.max(size / image.naturalWidth, size / image.naturalHeight);
    const iw = image.naturalWidth * scale,
      ih = image.naturalHeight * scale;
    ctx.drawImage(image, x + (size - iw) / 2, y + (size - ih) / 2, iw, ih);
  } else {
    ctx.fillStyle = '#344969';
    ctx.fillRect(x, y, size, size);
    ctx.fillStyle = '#dbe7ff';
    ctx.textAlign = 'center';
    ctx.font = '160px sans-serif';
    ctx.fillText('♫', w / 2, y + size * 0.61);
    ctx.textAlign = 'left';
  }
  ctx.restore();
  ctx.fillStyle = '#f7f9ff';
  ctx.font = '700 46px sans-serif';
  ctx.fillText(text(ctx, track.title, w - 124), 62, 900);
  ctx.fillStyle = '#c4d1e8';
  ctx.font = '400 31px sans-serif';
  ctx.fillText(text(ctx, track.artist, w - 124), 62, 950);
  ctx.fillStyle = '#6f7d96';
  ctx.fillRect(62, 1004, w - 124, 4);
  ctx.fillStyle = '#b7ccff';
  ctx.fillRect(62, 1004, (w - 124) * Math.max(0, Math.min(1, progress)), 4);
  ctx.fillStyle = '#b7ccff';
  ctx.font = '600 25px sans-serif';
  ctx.fillText('wave.jaime-gaming.com', 62, h - 82);
}

/** Paint the same design used by the recording, before spending time creating it. */
export async function renderShareClipPreview(
  canvas: HTMLCanvasElement,
  track: Track,
): Promise<void> {
  canvas.width = 720;
  canvas.height = 1280;
  const image = await coverImage(track.artwork);
  paint(canvas, track, image, 0);
}

/** Records locally in real time. The caller must start this from a user gesture. */
export async function renderShareClip(track: Track, signal: AbortSignal): Promise<File> {
  if (
    !track.blob ||
    track.blob.size > MAX_AUDIO_BYTES ||
    !Number.isFinite(track.duration) ||
    track.duration < SHARE_CLIP_MIN_SECONDS ||
    track.duration > MAX_AUDIO_SECONDS
  )
    throw new Error('unsupported-track');
  if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
  const canvas = document.createElement('canvas');
  if (
    !canvas.captureStream ||
    typeof MediaRecorder === 'undefined' ||
    typeof AudioContext === 'undefined'
  )
    throw new Error('unsupported-browser');
  const mimeType = ['video/mp4', 'video/webm;codecs=vp8,opus', 'video/webm'].find((type) =>
    MediaRecorder.isTypeSupported(type),
  );
  if (!mimeType) throw new Error('unsupported-browser');
  const context = new AudioContext();
  let stream: MediaStream | undefined;
  let source: AudioBufferSourceNode | undefined;
  try {
    await context.resume();
    const bytes = await track.blob.arrayBuffer();
    const buffer = await context.decodeAudioData(bytes);
    if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
    if (buffer.duration < SHARE_CLIP_MIN_SECONDS || buffer.duration > MAX_AUDIO_SECONDS)
      throw new Error('unsupported-track');
    const duration = Math.min(SHARE_CLIP_SECONDS, buffer.duration);
    const offset = energeticStart(buffer, duration);
    const image = await coverImage(track.artwork);
    if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
    canvas.width = 720;
    canvas.height = 1280;
    paint(canvas, track, image, 0);
    stream = canvas.captureStream(15);
    const destination = context.createMediaStreamDestination();
    for (const audioTrack of destination.stream.getAudioTracks()) stream.addTrack(audioTrack);
    source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(destination);
    const recorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: 2_000_000,
      audioBitsPerSecond: 128_000,
    });
    const chunks: Blob[] = [];
    const startedAt = context.currentTime;
    const recording = await new Promise<Blob>((resolve, reject) => {
      let done = false;
      const timer = setInterval(
        () => paint(canvas, track, image, (context.currentTime - startedAt) / duration),
        100,
      );
      const timeout = setTimeout(
        () => {
          if (done) return;
          done = true;
          finish();
          try {
            source?.stop();
          } catch {
            /* already stopped */
          }
          if (recorder.state !== 'inactive') recorder.stop();
          reject(new Error('recording-failed'));
        },
        (duration + 15) * 1000,
      );
      const finish = () => {
        clearTimeout(timeout);
        clearInterval(timer);
        signal.removeEventListener('abort', abort);
      };
      const abort = () => {
        if (done) return;
        done = true;
        finish();
        try {
          source?.stop();
        } catch {
          /* already stopped */
        }
        if (recorder.state !== 'inactive') recorder.stop();
        reject(new DOMException('Cancelled', 'AbortError'));
      };
      signal.addEventListener('abort', abort, { once: true });
      recorder.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data);
      };
      recorder.onerror = () => {
        if (!done) {
          done = true;
          finish();
          reject(new Error('recording-failed'));
        }
      };
      recorder.onstop = () => {
        if (!done) {
          done = true;
          finish();
          resolve(new Blob(chunks, { type: mimeType.split(';')[0] }));
        }
      };
      source!.onended = () => {
        if (recorder.state !== 'inactive') recorder.stop();
      };
      try {
        recorder.start();
        source!.start(0, offset, duration);
      } catch (error) {
        done = true;
        finish();
        reject(error);
      }
      if (signal.aborted) abort();
    });
    if (!recording.size) throw new Error('recording-failed');
    return new File([recording], `wave-clip.${mimeType.startsWith('video/mp4') ? 'mp4' : 'webm'}`, {
      type: recording.type,
    });
  } finally {
    source?.disconnect();
    stream?.getTracks().forEach((item) => item.stop());
    await context.close();
  }
}
