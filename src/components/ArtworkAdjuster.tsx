import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { Modal } from './Modal';
import { Check, RotateCcw } from './Glyphs';
import { adjustArtwork, readArtwork, type ArtworkAdjustment } from '../data/artwork';
import { useT } from '../i18n';

type Source = File | string;
const MIN_ZOOM = 1;
const MAX_ZOOM = 4;
const clampZoom = (value: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value));
const midpoint = (a: { x: number; y: number }, b: { x: number; y: number }) => ({
  x: (a.x + b.x) / 2,
  y: (a.y + b.y) / 2,
});
const pointDistance = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.hypot(a.x - b.x, a.y - b.y);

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
  // One entry per active pointer; the gesture (pan or pinch) is derived from it.
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<
    | { mode: 'pan'; id: number; startX: number; startY: number; x: number; y: number }
    | {
        mode: 'pinch';
        startDistance: number;
        startZoom: number;
        x: number;
        y: number;
        midX: number;
        midY: number;
      }
    | null
  >(null);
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

  const clampAxis = (value: number, axis: 'x' | 'y', forZoom = zoom) => {
    if (!natural) return value;
    const side = Math.min(natural.width, natural.height) / forZoom;
    const spare = (axis === 'x' ? natural.width : natural.height) - side;
    return spare > 0 ? Math.max(-100, Math.min(100, value)) : 0;
  };
  // Range in normalized [-100, 100] units for a pointer/midpoint delta measured
  // in CSS pixels. Panning is only possible while the spare room is positive.
  const axisUnits = (axis: 'x' | 'y', forZoom = zoom) => {
    if (!natural) return 0;
    const side = Math.min(natural.width, natural.height) / forZoom;
    const spare = (axis === 'x' ? natural.width : natural.height) - side;
    return spare > 0 ? 200 / spare : 0;
  };

  const beginDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (!natural || busy) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 1) {
      gesture.current = {
        mode: 'pan',
        id: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        x,
        y,
      };
    } else if (pointers.current.size === 2) {
      const [first, second] = [...pointers.current.values()];
      const mid = midpoint(first, second);
      gesture.current = {
        mode: 'pinch',
        startDistance: Math.max(1, pointDistance(first, second)),
        startZoom: zoom,
        x,
        y,
        midX: mid.x,
        midY: mid.y,
      };
    }
  };
  const moveDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(event.pointerId)) return;
    const bounds = frame.current?.getBoundingClientRect();
    const active = gesture.current;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (!natural || !bounds || !active) return;
    event.preventDefault();
    if (active.mode === 'pinch') {
      if (pointers.current.size < 2) return;
      const [first, second] = [...pointers.current.values()];
      const mid = midpoint(first, second);
      const nextZoom = clampZoom(
        active.startZoom * (pointDistance(first, second) / active.startDistance),
      );
      setZoom(nextZoom);
      const side = Math.min(natural.width, natural.height) / nextZoom;
      const unitsX = axisUnits('x', nextZoom);
      const unitsY = axisUnits('y', nextZoom);
      const dx = ((mid.x - active.midX) / bounds.width) * side * unitsX;
      const dy = ((mid.y - active.midY) / bounds.height) * side * unitsY;
      setX(clampAxis(active.x + dx, 'x', nextZoom));
      setY(clampAxis(active.y + dy, 'y', nextZoom));
      return;
    }
    if (pointers.current.size !== 1 || active.id !== event.pointerId) return;
    const side = Math.min(natural.width, natural.height) / zoom;
    const dx = ((event.clientX - active.startX) / bounds.width) * side * axisUnits('x');
    const dy = ((event.clientY - active.startY) / bounds.height) * side * axisUnits('y');
    setX(clampAxis(active.x + dx, 'x'));
    setY(clampAxis(active.y + dy, 'y'));
  };
  const endDrag = (event: PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(event.pointerId);
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
    const remaining = [...pointers.current.entries()];
    if (remaining.length === 0) {
      gesture.current = null;
      return;
    }
    // Dropping one finger of a pinch promotes the other to a fresh pan so the
    // image does not jump.
    const [id, point] = remaining[remaining.length - 1];
    gesture.current = { mode: 'pan', id, startX: point.x, startY: point.y, x, y };
  };
  const reset = () => {
    setZoom(1);
    setX(0);
    setY(0);
  };
  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (busy) return;
    const step = event.shiftKey ? 1 : 6;
    let handled = true;
    switch (event.key) {
      case 'ArrowLeft':
        setX((value) => clampAxis(value - step, 'x'));
        break;
      case 'ArrowRight':
        setX((value) => clampAxis(value + step, 'x'));
        break;
      case 'ArrowUp':
        setY((value) => clampAxis(value - step, 'y'));
        break;
      case 'ArrowDown':
        setY((value) => clampAxis(value + step, 'y'));
        break;
      case '+':
      case '=':
        setZoom((value) => clampZoom(value * 1.2));
        break;
      case '-':
      case '_':
        setZoom((value) => clampZoom(value / 1.2));
        break;
      case '0':
        reset();
        break;
      default:
        handled = false;
    }
    if (handled) event.preventDefault();
  };
  // Wheel zoom is attached natively with passive: false so the page does not
  // scroll while the cover zooms.
  useEffect(() => {
    const element = frame.current;
    if (!element) return undefined;
    const onWheel = (event: WheelEvent) => {
      if (busy || !natural) return;
      event.preventDefault();
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 100 : 1;
      const factor = Math.exp(-event.deltaY * unit * 0.0016);
      setZoom((value) => clampZoom(value * factor));
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, [busy, natural]);
  return (
    <Modal
      title={t('Adjust cover')}
      className="artwork-adjuster-modal"
      onClose={onClose}
      closeDisabled={busy}
    >
      <p className="modal-description">
        {t('Drag the image to frame the cover. Pinch or scroll to zoom.')}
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
        aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown + - 0"
        onKeyDown={handleKeyDown}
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
