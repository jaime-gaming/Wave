import { artworkColor } from '../domain/palette';
import { clipSpectrum, smoothClipLights, outroStrokeProgress } from '../domain/clipLighting';
import { spectrumBands } from '../domain/musicSpectrum';
import type { Track } from '../domain/types';
import { WORD } from '../domain/waveWordmark';

export const SHARE_CLIP_SECONDS = 25;
export const SHARE_CLIP_MIN_SECONDS = 25;
export const SHARE_CLIP_OUTRO_SECONDS = 5;
// Keep essential content away from the edges where social apps often place controls.
export const SHARE_CLIP_SAFE = { left: 112, right: 608, top: 190, bottom: 1060 } as const;

export function clipOutroProgress(elapsed: number, duration: number): number {
  return Math.max(
    0,
    Math.min(1, (elapsed - (duration - SHARE_CLIP_OUTRO_SECONDS)) / SHARE_CLIP_OUTRO_SECONDS),
  );
}
export type ClipLook = 'glow' | 'soft';
export interface ShareClipOptions {
  startAt?: number;
  look?: ClipLook;
}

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

/** The chosen moment is bounded by the decoded song, not only its metadata. */
export function clipStart(buffer: AudioBuffer, duration: number, startAt?: number): number {
  if (startAt === undefined || !Number.isFinite(startAt)) return energeticStart(buffer, duration);
  return Math.max(0, Math.min(startAt, buffer.duration - duration));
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

type ClipPalette = { hue: number; saturation: number };
const DEFAULT_PALETTE: ClipPalette = { hue: 226, saturation: 24 };

/** Sample the same weighted artwork hue and saturation used by Wave's player. */
function artworkPalette(image: HTMLImageElement | null): ClipPalette {
  if (!image) return DEFAULT_PALETTE;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 24;
    const ctx = canvas.getContext('2d');
    if (!ctx) return DEFAULT_PALETTE;
    ctx.drawImage(image, 0, 0, 24, 24);
    return artworkColor(ctx.getImageData(0, 0, 24, 24).data);
  } catch {
    return DEFAULT_PALETTE;
  }
}

/** The music remains audible through the ending, then fades over its final three seconds. */
export function clipFadeGain(seconds: number): number {
  return Math.max(0, Math.min(1, (SHARE_CLIP_SECONDS - seconds) / 3));
}

export function clipLightLevels(bins: Uint8Array, sampleRate: number): [number, number, number] {
  if (!bins.length || !Number.isFinite(sampleRate) || sampleRate <= 0) return [0, 0, 0];
  const average = (low: number, high: number) => {
    const first = Math.min(
      bins.length - 1,
      Math.max(0, Math.floor((low / (sampleRate / 2)) * bins.length)),
    );
    const last = Math.min(
      bins.length,
      Math.max(first + 1, Math.ceil((high / (sampleRate / 2)) * bins.length)),
    );
    let sum = 0;
    for (let index = first; index < last; index++) sum += bins[index];
    return sum / (last - first) / 255;
  };
  return [average(35, 250), average(250, 2000), average(2000, 9000)];
}

function paint(
  canvas: HTMLCanvasElement,
  track: Track,
  image: HTMLImageElement | null,
  progress: number,
  levels: readonly number[] = [0.2, 0.2, 0.2],
  palette: ClipPalette = DEFAULT_PALETTE,
  elapsed = 1,
  look: ClipLook = 'glow',
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  const w = canvas.width;
  const h = canvas.height;
  const background = (color: ClipPalette) => {
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, `hsl(${color.hue} ${color.saturation}% 27%)`);
    bg.addColorStop(0.55, `hsl(${color.hue} ${color.saturation}% 10%)`);
    bg.addColorStop(1, `hsl(${color.hue} ${color.saturation}% 12%)`);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
  };
  background(DEFAULT_PALETTE);
  ctx.save();
  ctx.beginPath();
  const reveal = Math.max(0, Math.min(1, elapsed));
  const eased = 1 - (1 - reveal) ** 3;
  ctx.arc(w / 2, h, Math.hypot(w / 2, h) * eased, 0, Math.PI * 2);
  ctx.clip();
  background(palette);
  ctx.restore();
  const glow = (x: number, y: number, radius: number, hue: number, strength: number) => {
    const light = ctx.createRadialGradient(x, y, 0, x, y, radius);
    light.addColorStop(0, `hsla(${hue}, 75%, 68%, ${strength})`);
    light.addColorStop(1, `hsla(${hue}, 75%, 68%, 0)`);
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, w, h);
  };
  const lightStrength = look === 'soft' ? 0.35 : 1;
  glow(
    w * 0.1,
    h * 0.96,
    w * (0.75 + levels[0] * 0.2),
    palette.hue,
    (0.14 + levels[0] * 0.22) * lightStrength,
  );
  glow(
    w * 0.9,
    h * 0.75,
    w * (0.75 + levels[1] * 0.2),
    palette.hue + 32,
    (0.1 + levels[1] * 0.2) * lightStrength,
  );
  glow(w * 0.5, h * 0.04, w * 0.75, palette.hue - 24, (0.07 + levels[2] * 0.14) * lightStrength);
  ctx.save();
  ctx.translate(SHARE_CLIP_SAFE.left, 208);
  ctx.scale(1.6, 1.6);
  ctx.lineWidth = 3.8;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#f0f4ff';
  WORD.forEach((path, index) => {
    ctx.save();
    if (index > 0) ctx.translate(index < 3 ? 1.4 : index === 3 ? 3 : 8.5, 0);
    ctx.stroke(new Path2D(path));
    ctx.restore();
  });
  ctx.restore();
  const x = SHARE_CLIP_SAFE.left,
    y = 300,
    size = SHARE_CLIP_SAFE.right - SHARE_CLIP_SAFE.left;
  ctx.save();
  const arrival = 1 - (1 - Math.min(1, Math.max(0, elapsed / 0.8))) ** 3;
  const drift = look === 'glow' ? Math.sin(elapsed * 0.8) * 2 : 0;
  ctx.translate(w / 2, y + size / 2 + drift);
  const scaleIn = 0.94 + 0.06 * arrival;
  ctx.scale(scaleIn, scaleIn);
  ctx.translate(-w / 2, -(y + size / 2));
  ctx.shadowColor = `hsla(${palette.hue}, 75%, 50%, ${0.12 + levels[0] * 0.18 * lightStrength})`;
  ctx.shadowBlur = 34;
  ctx.fillStyle = '#1b2334';
  ctx.beginPath();
  ctx.roundRect(x, y, size, size, 28);
  ctx.fill();
  ctx.shadowBlur = 0;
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
  ctx.fillText(text(ctx, track.title, size), x, 866);
  ctx.fillStyle = '#c4d1e8';
  ctx.font = '400 31px sans-serif';
  ctx.fillText(text(ctx, track.artist, size), x, 914);
  ctx.fillStyle = '#6f7d96';
  ctx.fillRect(x, 957, size, 4);
  ctx.fillStyle = '#b7ccff';
  ctx.fillRect(x, 957, size * Math.max(0, Math.min(1, progress)), 4);
  ctx.fillStyle = '#b7ccff';
  ctx.font = '600 25px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('wave.jaime-gaming.com', w / 2, 1032);
  ctx.textAlign = 'left';
}

let wordLengths: number[] | undefined;
function wordmarkLengths(): number[] {
  if (wordLengths) return wordLengths;
  wordLengths = WORD.map((path, index) => {
    try {
      const svgPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      svgPath.setAttribute('d', path);
      return svgPath.getTotalLength();
    } catch {
      return [65, 39, 11, 23, 13, 33][index];
    }
  });
  return wordLengths;
}

function paintOutro(canvas: HTMLCanvasElement, progress: number, palette: ClipPalette) {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  const w = canvas.width,
    h = canvas.height;
  const background = ctx.createLinearGradient(0, 0, w, h);
  background.addColorStop(0, `hsl(${palette.hue} ${palette.saturation}% 27%)`);
  background.addColorStop(1, `hsl(${palette.hue} ${palette.saturation}% 10%)`);
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, w, h);
  const seconds = Math.max(0, progress * SHARE_CLIP_OUTRO_SECONDS - 0.35);
  const scale = 4.4;
  ctx.save();
  ctx.translate((w - 93 * scale) / 2, h * 0.43);
  ctx.scale(scale, scale);
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#f0f4ff';
  WORD.forEach((path, index) => {
    ctx.save();
    if (index > 0) ctx.translate(index < 3 ? 1.4 : index === 3 ? 3 : 8.5, 0);
    const length = wordmarkLengths()[index];
    ctx.setLineDash([length, length]);
    ctx.lineDashOffset = length * (1 - outroStrokeProgress(index, seconds));
    ctx.stroke(new Path2D(path));
    ctx.restore();
  });
  ctx.restore();
  ctx.globalAlpha = Math.min(1, Math.max(0, (seconds - 0.7) * 2));
  ctx.fillStyle = '#dbe7ff';
  ctx.textAlign = 'center';
  ctx.font = '600 30px sans-serif';
  ctx.fillText('wave.jaime-gaming.com', w / 2, h * 0.58);
  ctx.globalAlpha = 1;
}

function paintFrame(
  canvas: HTMLCanvasElement,
  outroCanvas: HTMLCanvasElement,
  track: Track,
  image: HTMLImageElement | null,
  elapsed: number,
  levels: readonly number[],
  palette: ClipPalette,
  look: ClipLook,
) {
  const outro = clipOutroProgress(elapsed, SHARE_CLIP_SECONDS);
  paint(canvas, track, image, Math.min(1, elapsed / 20), levels, palette, elapsed, look);
  if (outro > 0) {
    paintOutro(outroCanvas, outro, palette);
    const ctx = canvas.getContext('2d')!;
    ctx.save();
    ctx.globalAlpha = Math.min(1, outro * 5);
    ctx.drawImage(outroCanvas, 0, 0);
    ctx.restore();
  }
}

/**
 * Encode frames and audio without waiting for playback when the browser supports it.
 * The export is always an MP4 container: H.264/AAC when the platform can encode it,
 * otherwise VP8/Opus, both of which are legal MP4 sample entries.
 */
async function renderFast(
  canvas: HTMLCanvasElement,
  track: Track,
  buffer: AudioBuffer,
  offset: number,
  image: HTMLImageElement | null,
  signal: AbortSignal,
  palette: ClipPalette,
  onProgress: (value: number) => void,
  look: ClipLook,
): Promise<File | null> {
  const {
    Output,
    Mp4OutputFormat,
    BufferTarget,
    CanvasSource,
    AudioBufferSource,
    canEncodeVideo,
    canEncodeAudio,
    Quality,
  } = await import('mediabunny');
  const channels = Math.min(2, buffer.numberOfChannels);
  const audioOptions = { numberOfChannels: channels, sampleRate: buffer.sampleRate };
  const videoOptions = { width: canvas.width, height: canvas.height, frameRate: 15 };
  const avc = await canEncodeVideo('avc', videoOptions);
  const aac = await canEncodeAudio('aac', audioOptions);
  const opus = await canEncodeAudio('opus', audioOptions);
  const vp8 = await canEncodeVideo('vp8', videoOptions);
  const combo =
    avc && aac
      ? { video: 'avc' as const, audio: 'aac' as const }
      : avc && opus
        ? { video: 'avc' as const, audio: 'opus' as const }
        : vp8 && opus
          ? { video: 'vp8' as const, audio: 'opus' as const }
          : null;
  if (!combo) return null;
  const output = new Output({
    format: new Mp4OutputFormat(),
    target: new BufferTarget(),
  });
  const video = new CanvasSource(canvas, {
    codec: combo.video,
    quality: new Quality('medium'),
  });
  const audio = new AudioBufferSource({
    codec: combo.audio,
    quality: new Quality('medium'),
  });
  output.addVideoTrack(video, { frameRate: 15 });
  output.addAudioTrack(audio);
  const outro = document.createElement('canvas');
  outro.width = canvas.width;
  outro.height = canvas.height;
  const check = () => {
    if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
  };
  try {
    check();
    await output.start();
    await Promise.all([
      (async () => {
        let levels: [number, number, number] = [0, 0, 0];
        for (let frame = 0; frame < SHARE_CLIP_SECONDS * 15; frame++) {
          check();
          const seconds = frame / 15;
          levels = smoothClipLights(levels, clipSpectrum(buffer, offset + seconds), 1 / 15);
          paintFrame(canvas, outro, track, image, seconds, levels, palette, look);
          onProgress(0.05 + (0.85 * (frame + 1)) / (SHARE_CLIP_SECONDS * 15));
          await video.add(seconds, 1 / 15);
        }
        video.close();
      })(),
      (async () => {
        const start = Math.floor(offset * buffer.sampleRate);
        for (let second = 0; second < SHARE_CLIP_SECONDS; second++) {
          check();
          const part = new AudioBuffer({
            length: buffer.sampleRate,
            numberOfChannels: channels,
            sampleRate: buffer.sampleRate,
          });
          for (let channel = 0; channel < channels; channel++) {
            const samples = buffer
              .getChannelData(channel)
              .subarray(
                start + second * buffer.sampleRate,
                start + (second + 1) * buffer.sampleRate,
              );
            const faded = Float32Array.from(
              samples,
              (value, index) => value * clipFadeGain(second + index / buffer.sampleRate),
            );
            part.copyToChannel(faded, channel);
          }
          await audio.add(part);
        }
        audio.close();
      })(),
    ]);
    check();
    onProgress(0.94);
    await output.finalize();
    const bytes = output.target.buffer;
    if (!bytes) throw new Error('recording-failed');
    onProgress(1);
    return new File([bytes], 'wave-clip.mp4', { type: 'video/mp4' });
  } catch (error) {
    await output.cancel().catch(() => {});
    throw error;
  }
}

/**
 * The recording fallback may only capture WebM; re-mux it into an MP4 container
 * (a stream copy, no re-encoding) so the download is always an .mp4 file.
 * Returns null when the platform cannot read the recording, so callers can keep
 * the original file rather than fail the download.
 */
async function muxRecordingAsMp4(recording: Blob): Promise<File | null> {
  if (recording.type.startsWith('video/mp4'))
    return new File([recording], 'wave-clip.mp4', { type: 'video/mp4' });
  try {
    const {
      Input,
      Output,
      Mp4OutputFormat,
      BufferTarget,
      BlobSource,
      WebMInputFormat,
      Conversion,
    } = await import('mediabunny');
    const input = new Input({
      formats: [new WebMInputFormat()],
      source: new BlobSource(recording),
    });
    const output = new Output({ format: new Mp4OutputFormat(), target: new BufferTarget() });
    const conversion = await Conversion.init({ input, output });
    if (!conversion.isValid) return null;
    await conversion.execute();
    const bytes = output.target.buffer;
    if (!bytes || !bytes.byteLength) return null;
    return new File([bytes], 'wave-clip.mp4', { type: 'video/mp4' });
  } catch {
    return null;
  }
}

/** Paint the same design used by the recording, before spending time creating it. */
export async function renderShareClipPreview(
  canvas: HTMLCanvasElement,
  track: Track,
  look: ClipLook = 'glow',
): Promise<void> {
  canvas.width = 720;
  canvas.height = 1280;
  const image = await coverImage(track.artwork);
  paint(canvas, track, image, 0, undefined, artworkPalette(image), 1, look);
}

/** Creates the clip locally; falls back to recording in real time on older browsers. */
export async function renderShareClip(
  track: Track,
  signal: AbortSignal,
  onProgress: (value: number) => void = () => {},
  options: ShareClipOptions = {},
): Promise<File> {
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
  if (typeof AudioContext === 'undefined') throw new Error('unsupported-browser');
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
    const offset = clipStart(buffer, duration, options.startAt);
    const look = options.look === 'soft' ? 'soft' : 'glow';
    const image = await coverImage(track.artwork);
    const palette = artworkPalette(image);
    onProgress(0.05);
    if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
    canvas.width = 720;
    canvas.height = 1280;
    try {
      const fast = await renderFast(
        canvas,
        track,
        buffer,
        offset,
        image,
        signal,
        palette,
        onProgress,
        look,
      );
      if (fast) return fast;
    } catch (error) {
      if (signal.aborted) throw error;
      // A supported encoder may still fail at runtime. Try recording instead.
      onProgress(0.05);
    }
    if (!canvas.captureStream || typeof MediaRecorder === 'undefined')
      throw new Error('unsupported-browser');
    const mimeType = ['video/mp4', 'video/webm;codecs=vp8,opus', 'video/webm'].find((type) =>
      MediaRecorder.isTypeSupported(type),
    );
    if (!mimeType) throw new Error('unsupported-browser');
    const outroCanvas = document.createElement('canvas');
    outroCanvas.width = canvas.width;
    outroCanvas.height = canvas.height;
    paint(canvas, track, image, 0, undefined, palette, 0, look);
    stream = canvas.captureStream(15);
    const destination = context.createMediaStreamDestination();
    for (const audioTrack of destination.stream.getAudioTracks()) stream.addTrack(audioTrack);
    source = context.createBufferSource();
    source.buffer = buffer;
    const analyser = context.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.55;
    const bins = new Float32Array(analyser.frequencyBinCount);
    let levels: [number, number, number] = [0, 0, 0];
    source.connect(analyser);
    const fade = context.createGain();
    fade.gain.setValueAtTime(1, context.currentTime);
    fade.gain.setValueAtTime(1, context.currentTime + duration - 3);
    fade.gain.linearRampToValueAtTime(0, context.currentTime + duration);
    analyser.connect(fade);
    fade.connect(destination);
    const recorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: 2_000_000,
      audioBitsPerSecond: 128_000,
    });
    const chunks: Blob[] = [];
    const startedAt = context.currentTime;
    const recording = await new Promise<Blob>((resolve, reject) => {
      let done = false;
      const timer = setInterval(() => {
        analyser.getFloatFrequencyData(bins);
        levels = smoothClipLights(
          levels,
          spectrumBands(bins, context.sampleRate, analyser.fftSize),
          0.1,
        );
        const elapsed = context.currentTime - startedAt;
        paintFrame(canvas, outroCanvas, track, image, elapsed, levels, palette, look);
        onProgress(0.05 + 0.9 * Math.min(1, elapsed / duration));
      }, 100);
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
    const mp4 = await muxRecordingAsMp4(recording);
    onProgress(1);
    if (mp4) return mp4;
    // Keep the download working on platforms that cannot re-mux; the file is
    // still truthfully named after what it contains.
    return new File([recording], 'wave-clip.webm', { type: recording.type });
  } finally {
    source?.disconnect();
    stream?.getTracks().forEach((item) => item.stop());
    await context.close();
  }
}
