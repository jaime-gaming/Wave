import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { Modal } from './Modal';
import { Check, RotateCcw } from './Glyphs';
import { adjustArtwork, readArtwork, type ArtworkAdjustment } from '../data/artwork';
import { useT } from '../i18n';

type Source = File | string;

export function ArtworkAdjuster({
  source,
  onApply,
  onClose,
}: {
  source: Source;
  onApply: (artwork: string) => void;
  onClose: () => void;
}) {
  const t = useT();
  // File previews are read into a data URL rather than a blob URL: blob URLs
  // created during render get revoked by StrictMode's development double-effects
  // before the image has decoded. Data URLs carry no lifecycle to manage.
  const [preview, setPreview] = useState<string | null>(() =>
    typeof source === 'string' ? source : null,
  );
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [x, setX] = useState(0);
  const [y, setY] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const frame = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    id: number;
    startX: number;
    startY: number;
    x: number;
    y: number;
  } | null>(null);
  useEffect(() => {
    if (typeof source === 'string') return undefined;
    let active = true;
    const reader = new FileReader();
    reader.onload = () => {
      if (active && typeof reader.result === 'string') setPreview(reader.result);
    };
    reader.readAsDataURL(source);
    return () => {
      active = false;
    };
  }, [source]);
  useLayoutEffect(() => {
    frame.current?.focus();
  }, []);

  const adjustment: ArtworkAdjustment = { zoom, x, y };
  const cropSide = natural ? Math.min(natural.width, natural.height) / zoom : 1;
  const spareX = natural ? natural.width - cropSide : 0;
  const spareY = natural ? natural.height - cropSide : 0;
  const sourceX = (spareX / 2) * (1 + x / 100);
  const sourceY = (spareY / 2) * (1 + y / 100);
  const imageStyle = natural
    ? {
        width: `${(natural.width / cropSide) * 100}%`,
        height: `${(natural.height / cropSide) * 100}%`,
        left: `${(-sourceX / cropSide) * 100}%`,
        top: `${(-sourceY / cropSide) * 100}%`,
      }
    : undefined;

  const beginDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (!natural || busy || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { id: event.pointerId, startX: event.clientX, startY: event.clientY, x, y };
  };
  const moveDrag = (event: PointerEvent<HTMLDivElement>) => {
    const start = drag.current;
    const bounds = frame.current?.getBoundingClientRect();
    if (!start || start.id !== event.pointerId || !natural || !bounds) return;
    event.preventDefault();
    const side = Math.min(natural.width, natural.height) / zoom;
    const spareW = natural.width - side;
    const spareH = natural.height - side;
    const dx = ((event.clientX - start.startX) / bounds.width) * side;
    const dy = ((event.clientY - start.startY) / bounds.height) * side;
    if (spareW > 0) setX(Math.max(-100, Math.min(100, start.x + (dx / (spareW / 2)) * 100)));
    if (spareH > 0) setY(Math.max(-100, Math.min(100, start.y + (dy / (spareH / 2)) * 100)));
  };
  const endDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (drag.current?.id === event.pointerId) drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
  };
  const reset = () => {
    setZoom(1);
    setX(0);
    setY(0);
  };
  return (
    <Modal
      title={t('Adjust cover')}
      className="artwork-adjuster-modal"
      onClose={onClose}
      closeDisabled={busy}
    >
      <p className="modal-description">
        {t('Drag the image or use the controls to choose the part shown on the playlist.')}
      </p>
      <div
        ref={frame}
        className="artwork-adjuster-frame"
        role="application"
        tabIndex={0}
        aria-label={t('Cover crop preview. Drag to reposition the image.')}
        aria-valuetext={t('Zoom {zoom} times, horizontal {x}, vertical {y}', {
          zoom: zoom.toFixed(1),
          x: Math.round(x),
          y: Math.round(y),
        })}
        onPointerDown={beginDrag}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        {preview && (
          <img
            src={preview}
            alt=""
            draggable={false}
            style={imageStyle}
            onLoad={(event) =>
              setNatural({
                width: event.currentTarget.naturalWidth,
                height: event.currentTarget.naturalHeight,
              })
            }
          />
        )}
        <span className="artwork-adjuster-grid" aria-hidden="true" />
      </div>
      <div className="artwork-adjuster-controls">
        <label>
          <span>
            {t('Zoom')} <output>{zoom.toFixed(1)}×</output>
          </span>
          <input
            type="range"
            min="1"
            max="4"
            step="0.01"
            value={zoom}
            disabled={busy}
            onChange={(event) => setZoom(Number(event.currentTarget.value))}
            aria-label={t('Cover zoom')}
          />
        </label>
        <label>
          <span>
            {t('Horizontal position')} <output>{Math.round(x)}</output>
          </span>
          <input
            type="range"
            min="-100"
            max="100"
            step="1"
            value={x}
            disabled={busy || spareX === 0}
            onChange={(event) => setX(Number(event.currentTarget.value))}
            aria-label={t('Horizontal cover position')}
          />
        </label>
        <label>
          <span>
            {t('Vertical position')} <output>{Math.round(y)}</output>
          </span>
          <input
            type="range"
            min="-100"
            max="100"
            step="1"
            value={y}
            disabled={busy || spareY === 0}
            onChange={(event) => setY(Number(event.currentTarget.value))}
            aria-label={t('Vertical cover position')}
          />
        </label>
      </div>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <div className="modal-actions">
        <button type="button" className="text-button" onClick={reset} disabled={busy}>
          <RotateCcw size={17} />
          {t('Reset framing')}
        </button>
        <span className="modal-actions-spacer" />
        <button type="button" className="tonal-button" onClick={onClose} disabled={busy}>
          {t('Cancel')}
        </button>
        <button
          type="button"
          className="filled-button"
          disabled={busy || !natural}
          onClick={async () => {
            setBusy(true);
            setError('');
            try {
              const artwork =
                typeof source === 'string'
                  ? await adjustArtwork(source, adjustment)
                  : await readArtwork(source, adjustment);
              onApply(artwork);
            } catch (reason) {
              setError(
                reason instanceof Error ? t(reason.message) : t('This image could not be read.'),
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          <Check size={18} />
          {busy ? t('Applying…') : t('Apply framing')}
        </button>
      </div>
    </Modal>
  );
}
