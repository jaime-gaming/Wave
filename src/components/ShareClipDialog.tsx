import { useEffect, useRef, useState } from 'react';
import type { Track } from '../domain/types';
import { useT } from '../i18n';
import { renderShareClip, renderShareClipPreview, type ClipLook } from '../services/shareClip';
import { Modal } from './Modal';
import { analysisBytesFor, MAX_ANALYSIS_SECONDS } from '../audio/mixAnalysis';
import { Download, Pause, Play, Scissors } from './Glyphs';

const clock = (value: number) =>
  `${Math.floor(value / 60)}:${String(Math.floor(value % 60)).padStart(2, '0')}`;

function ClipPlayback({ url, onPreviewStart }: { url: string; onPreviewStart?: () => void }) {
  const t = useT();
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  useEffect(() => {
    let active = true;
    const result = video.current?.play();
    if (result)
      void result.catch(() => {
        if (active) setBlocked(true);
      });
    return () => {
      active = false;
    };
  }, [url]);
  const toggle = () => {
    const element = video.current;
    if (!element) return;
    if (element.paused) {
      const result = element.play();
      if (result) void result.catch(() => setBlocked(true));
    } else element.pause();
  };
  return (
    <div className="share-clip-player">
      <video
        ref={video}
        src={url}
        autoPlay
        playsInline
        aria-label={t('Clip preview')}
        onPlay={() => {
          setPlaying(true);
          setBlocked(false);
          onPreviewStart?.();
        }}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
        onLoadedMetadata={(event) =>
          setDuration(
            Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0,
          )
        }
      />
      <div className="share-clip-player-controls">
        <button
          className="share-clip-play"
          type="button"
          onClick={toggle}
          aria-label={t(playing ? 'Pause clip' : 'Play clip')}
        >
          {playing ? <Pause size={20} /> : <Play size={20} />}
        </button>
        <span>{clock(time)}</span>
        <input
          type="range"
          aria-label={t('Clip position')}
          min={0}
          max={duration || 25}
          step="0.1"
          value={Math.min(time, duration || 25)}
          onChange={(event) => {
            if (video.current) video.current.currentTime = Number(event.target.value);
          }}
        />
        <span>{clock(duration || 25)}</span>
      </div>
      {blocked && <p role="status">{t('Press play to watch your clip.')}</p>}
    </div>
  );
}

function MomentPicker({
  track,
  start,
  onChange,
  onPreviewStart,
}: {
  track: Track;
  start: number;
  onChange: (value: number) => void;
  onPreviewStart?: () => void;
}) {
  const t = useT();
  const audio = useRef<HTMLAudioElement>(null);
  const offset = useRef(12.5);
  const current = useRef(start);
  const previewRequest = useRef(0);
  const dragging = useRef(false);
  const [result, setResult] = useState<{ blob: Blob; peaks: number[] } | null>(null);
  const [failed, setFailed] = useState<Blob | null>(null);
  const [blocked, setBlocked] = useState(false);
  useEffect(() => {
    if (!track.blob) return;
    const element = audio.current;
    const url = URL.createObjectURL(track.blob);
    if (element) element.src = url;
    let cancelled = false;
    const requestCounter = previewRequest;
    let context: AudioContext | undefined;
    if (
      track.blob.size <= analysisBytesFor() &&
      track.duration <= MAX_ANALYSIS_SECONDS &&
      typeof AudioContext !== 'undefined'
    ) {
      try {
        context = new AudioContext();
        const decoder = context;
        void track.blob
          .arrayBuffer()
          .then((bytes) => decoder.decodeAudioData(bytes))
          .then((buffer) => {
            if (cancelled) return;
            const result = Array.from({ length: 160 }, (_, i) => {
              let peak = 0;
              const from = Math.floor((i * buffer.length) / 160),
                to = Math.floor(((i + 1) * buffer.length) / 160);
              for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
                const samples = buffer.getChannelData(ch);
                for (let j = from; j < to; j++) peak = Math.max(peak, Math.abs(samples[j]));
              }
              return peak;
            });
            const max = Math.max(...result, 0.00001);
            const peaks = result.map((value) => value / max);
            const blob = track.blob;
            if (blob) setResult({ blob, peaks });
          })
          .catch(() => {
            const blob = track.blob;
            if (!cancelled && blob) setFailed(blob);
          })
          .finally(() => {
            void decoder.close().catch(() => {});
          });
      } catch {
        const blob = track.blob;
        queueMicrotask(() => {
          if (!cancelled && blob) setFailed(blob);
        });
      }
    } else {
      const blob = track.blob;
      queueMicrotask(() => {
        if (!cancelled && blob) setFailed(blob);
      });
    }
    return () => {
      cancelled = true;
      requestCounter.current++;
      element?.pause();
      element?.removeAttribute('src');
      element?.load();
      URL.revokeObjectURL(url);
      void context?.close().catch(() => {});
    };
  }, [track.blob, track.duration]);
  const peaks = result && result.blob === track.blob ? result.peaks : [];
  const unavailable = failed !== null && failed === track.blob;
  const clampStart = (value: number) =>
    Math.max(0, Math.min(Math.max(0, Math.floor(track.duration - 25)), Math.round(value)));
  // Moving the selection only seeks: the audio stays paused so dragging the
  // waveform never restarts the preview over and over.
  const seek = (value: number) => {
    const next = clampStart(value);
    current.current = next;
    onChange(next);
    const element = audio.current;
    if (!element) return;
    try {
      element.currentTime = next;
    } catch {
      /* The media is still loading. */
    }
  };
  // Hearing the moment is always an explicit action, or the moment a drag ends.
  const preview = () => {
    const element = audio.current;
    if (!element) return;
    onPreviewStart?.();
    try {
      element.pause();
      element.currentTime = current.current;
    } catch {
      /* The media is still loading. */
    }
    const serial = ++previewRequest.current;
    const promise = element.play();
    if (promise)
      void promise
        .then(() => {
          if (previewRequest.current === serial) setBlocked(false);
        })
        .catch(() => {
          if (previewRequest.current === serial) setBlocked(true);
        });
  };
  const position = (event: React.PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    if (!(box.width > 0)) return current.current;
    return Math.max(
      0,
      Math.min(track.duration, ((event.clientX - box.left) / box.width) * track.duration),
    );
  };
  return (
    <div className="clip-moment">
      <label htmlFor="clip-start">
        {t('Start at')} <strong>{clock(start)}</strong>
      </label>
      <p className="clip-timeline-hint">{t('Drag the highlighted moment or use the slider.')}</p>
      <div
        className="clip-timeline"
        aria-hidden="true"
        onPointerDown={(event) => {
          const at = position(event);
          offset.current = at >= start && at <= start + 25 ? at - start : 12.5;
          dragging.current = true;
          try {
            event.currentTarget.setPointerCapture(event.pointerId);
          } catch {
            /* Capture is best-effort; the drag ref still ends on pointerup. */
          }
          audio.current?.pause();
          seek(at - offset.current);
        }}
        onPointerMove={(event) => {
          if (dragging.current) seek(position(event) - offset.current);
        }}
        onPointerUp={(event) => {
          dragging.current = false;
          try {
            event.currentTarget.releasePointerCapture(event.pointerId);
          } catch {
            /* The capture may never have been set. */
          }
          preview();
        }}
        onPointerCancel={() => {
          dragging.current = false;
        }}
      >
        {peaks.length > 0 && (
          <svg className="clip-waveform" viewBox="0 0 320 80" preserveAspectRatio="none">
            {peaks.map((peak, i) => (
              <line
                key={i}
                x1={i * 2 + 1}
                x2={i * 2 + 1}
                y1={40 - Math.max(1, peak * 36)}
                y2={40 + Math.max(1, peak * 36)}
              />
            ))}
          </svg>
        )}
        <span
          className="clip-timeline-selection"
          style={{
            left: `${(100 * start) / Math.max(25, track.duration)}%`,
            width: `${(100 * Math.min(25, track.duration)) / Math.max(25, track.duration)}%`,
          }}
        />
      </div>
      {!peaks.length && (
        <p className="clip-wave-status" role="status">
          {t(
            unavailable
              ? 'Waveform unavailable. You can still choose a moment.'
              : 'Drawing your waveform…',
          )}
        </p>
      )}
      <input
        id="clip-start"
        type="range"
        min={0}
        max={Math.max(0, Math.floor(track.duration - 25))}
        step={1}
        value={start}
        aria-valuetext={`${clock(start)} – ${clock(start + 25)}`}
        onChange={(event) => seek(Number(event.target.value))}
      />
      <div className="clip-moment-times">
        <span>{clock(start)}</span>
        <span>{t('25 seconds')}</span>
        <span>{clock(start + 25)}</span>
      </div>
      <audio
        ref={audio}
        preload="metadata"
        onLoadedMetadata={(event) => {
          try {
            event.currentTarget.currentTime = current.current;
          } catch {}
        }}
        onTimeUpdate={(event) => {
          if (event.currentTarget.currentTime >= current.current + 25) event.currentTarget.pause();
        }}
      />
      <button type="button" className="text-button clip-moment-play" onClick={preview}>
        <Play size={16} aria-hidden="true" /> {t('Listen to this moment')}
      </button>
      {blocked && (
        <p className="clip-wave-status" role="status">
          {t('The browser blocked the sound. Use the button to hear this moment.')}
        </p>
      )}
    </div>
  );
}

export function ShareClipDialog({
  track,
  onClose,
  mobileSharing = false,
  onPreviewStart,
}: {
  track: Track;
  onClose: () => void;
  mobileSharing?: boolean;
  onPreviewStart?: () => void;
}) {
  const t = useT();
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [look, setLook] = useState<ClipLook>('glow');
  const [manual, setManual] = useState(false);
  const [start, setStart] = useState(0);
  const request = useRef<AbortController | null>(null);
  const objectUrl = useRef('');
  const preview = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (preview.current) void renderShareClipPreview(preview.current, track, look).catch(() => {});
  }, [track, look]);
  useEffect(
    () => () => {
      request.current?.abort();
      if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    },
    [],
  );
  const prepare = async () => {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setProgress(0);
    setError('');
    try {
      const result = await renderShareClip(
        track,
        controller.signal,
        (value) => {
          if (!controller.signal.aborted) setProgress(value);
        },
        { look, ...(manual ? { startAt: start } : {}) },
      );
      if (!controller.signal.aborted) {
        if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
        objectUrl.current = URL.createObjectURL(result);
        setUrl(objectUrl.current);
        setFile(result);
        if (!mobileSharing) {
          const link = document.createElement('a');
          link.href = objectUrl.current;
          link.download = result.name;
          link.click();
        }
      }
    } catch (reason) {
      if (!controller.signal.aborted) {
        setError(
          t(
            reason instanceof Error && reason.message === 'unsupported-track'
              ? 'Choose a song on this device between 25 seconds and 10 minutes. Very large files may not work.'
              : 'This browser could not create the clip. Try another browser or device.',
          ),
        );
      }
    } finally {
      if (request.current === controller) request.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  };
  const share = async () => {
    if (!file || !navigator.share || !navigator.canShare?.({ files: [file] })) return;
    try {
      await navigator.share({ files: [file] });
    } catch (reason) {
      if (!(reason instanceof DOMException && reason.name === 'AbortError'))
        setError(t('Sharing was not available. You can download the clip instead.'));
    }
  };
  const canShare =
    mobileSharing && !!file && !!navigator.share && !!navigator.canShare?.({ files: [file] });
  return (
    <Modal
      className="share-clip-modal"
      title={t(mobileSharing ? 'Share a clip' : 'Download a clip')}
      onClose={() => {
        request.current?.abort();
        onClose();
      }}
    >
      {!file && (
        <div className="share-clip-composer">
          <div className="share-clip-hero">
            <canvas
              key={`${track.id}:${look}`}
              ref={preview}
              className="share-clip-design"
              role="img"
              aria-label={t('Clip design preview')}
            />
            <div className="share-clip-introduction">
              <span className="share-clip-label">
                <Scissors size={16} /> {t('Made with Wave')}
              </span>
              <h3>{t('A little moment of your music')}</h3>
              <p>{t('A 25-second clip with your cover, music and a Wave ending.')}</p>
              <p>{t('Only share music you have the right to share.')}</p>
            </div>
          </div>
          <fieldset className="clip-choice" disabled={busy}>
            <legend>{t('Choose a look')}</legend>
            <div className="clip-choice-buttons">
              <button type="button" aria-pressed={look === 'glow'} onClick={() => setLook('glow')}>
                <span className="clip-look-icon clip-look-icon--glow" aria-hidden="true" />
                <span>
                  <strong>{t('Glow')}</strong>
                  <small>{t('Lights move with the music')}</small>
                </span>
              </button>
              <button type="button" aria-pressed={look === 'soft'} onClick={() => setLook('soft')}>
                <span className="clip-look-icon clip-look-icon--soft" aria-hidden="true" />
                <span>
                  <strong>{t('Soft')}</strong>
                  <small>{t('A quieter look')}</small>
                </span>
              </button>
            </div>
          </fieldset>
          <fieldset className="clip-choice" disabled={busy}>
            <legend>{t('Choose a moment')}</legend>
            <div className="clip-moment-buttons">
              <button type="button" aria-pressed={!manual} onClick={() => setManual(false)}>
                {t('Let Wave choose')}
              </button>
              <button type="button" aria-pressed={manual} onClick={() => setManual(true)}>
                {t('Choose myself')}
              </button>
            </div>
            {manual && !busy && (
              <MomentPicker
                track={track}
                start={start}
                onChange={setStart}
                onPreviewStart={onPreviewStart}
              />
            )}
          </fieldset>
          {busy && (
            <div className="clip-creating" role="status">
              <span>{t('Creating clip')}</span>
              <progress
                className="share-clip-progress-bar"
                max={1}
                value={progress}
                aria-label={t('Clip progress')}
              />
            </div>
          )}
        </div>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {!file && (
        <div className="share-clip-footer">
          <button
            className="filled-button"
            type="button"
            disabled={busy}
            onClick={() => void prepare()}
          >
            {t('Create clip')}
          </button>
        </div>
      )}
      {file && (
        <div className="share-clip-result">
          <div className="clip-result-heading">
            <strong>{t('Your clip is ready')}</strong>
            <p>
              {t(
                mobileSharing
                  ? 'Watch it here, then save or share it.'
                  : 'Preview your clip or download it again.',
              )}
            </p>
          </div>
          <ClipPlayback url={url} onPreviewStart={onPreviewStart} />
          <div className="share-clip-actions">
            {canShare && (
              <button className="filled-button" type="button" onClick={() => void share()}>
                {t('Share clip')}
              </button>
            )}
            {url && (
              <a
                className={canShare ? 'tonal-button' : 'filled-button'}
                href={url}
                download={file.name}
              >
                <Download size={17} aria-hidden="true" /> {t('Download clip')}
              </a>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
