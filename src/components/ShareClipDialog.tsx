import { useEffect, useRef, useState } from 'react';
import type { Track } from '../domain/types';
import { useT } from '../i18n';
import { renderShareClip, renderShareClipPreview } from '../services/shareClip';
import { Modal } from './Modal';

export function ShareClipDialog({ track, onClose }: { track: Track; onClose: () => void }) {
  const t = useT();
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);
  const objectUrl = useRef('');
  const preview = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = preview.current;
    if (canvas) void renderShareClipPreview(canvas, track).catch(() => {});
  }, [track]);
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
    setError('');
    try {
      const result = await renderShareClip(track, controller.signal);
      if (!controller.signal.aborted) {
        if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
        objectUrl.current = URL.createObjectURL(result);
        setUrl(objectUrl.current);
        setFile(result);
      }
    } catch (reason) {
      if (!controller.signal.aborted) {
        setError(
          t(
            reason instanceof Error && reason.message === 'unsupported-track'
              ? 'This clip needs a local song of 15 seconds to 10 minutes, up to 48 MB.'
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
  const canShare = !!file && !!navigator.share && !!navigator.canShare?.({ files: [file] });
  return (
    <Modal
      title={t('Share a clip')}
      onClose={() => {
        request.current?.abort();
        onClose();
      }}
    >
      {!file && (
        <div className="share-clip-intro">
          <canvas
            ref={preview}
            className="share-clip-design"
            aria-label={t('Example of your clip design')}
            role="img"
          />
          <div>
            <strong>{t('Made for your status')}</strong>
            <p>
              {t(
                'A vertical video with your cover, song and artist. Wave picks an energetic section and creates it on this device.',
              )}
            </p>
            <ol>
              <li>{t('Create and preview the clip')}</li>
              <li>{t('Share to WhatsApp or download')}</li>
              <li>{t('Choose Status in WhatsApp')}</li>
            </ol>
          </div>
        </div>
      )}
      <p className="modal-description">
        {t('The clip is 15–20 seconds. Only share music you have the right to share.')}
      </p>
      {busy && (
        <p role="status">
          {t('Creating your clip. This takes about 20 seconds; keep this page open.')}
        </p>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {!file && (
        <button
          className="filled-button"
          type="button"
          disabled={busy}
          onClick={() => void prepare()}
        >
          {t('Create clip')}
        </button>
      )}
      {file && (
        <div className="share-clip-result">
          <video src={url} controls playsInline aria-label={t('Clip preview')} />
          <p>
            {t(
              'Choose WhatsApp in the share sheet, then select Status. Availability depends on your device and video format.',
            )}
          </p>
          <p>
            {t(
              'If WhatsApp is not offered, download the clip and select it from your gallery. Some devices may not accept this video format.',
            )}
          </p>
          <div className="share-clip-actions">
            {canShare && (
              <button className="filled-button" type="button" onClick={() => void share()}>
                {t('Share clip')}
              </button>
            )}
            {url && (
              <a className="tonal-button" href={url} download={file.name}>
                {t('Download clip')}
              </a>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
