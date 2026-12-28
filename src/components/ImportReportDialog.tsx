import { useEffect, useMemo, useState } from 'react';
import { Modal } from './Modal';
import { formatBytes, libraryFootprint } from '../data/storage';
import type { Track } from '../domain/types';
import type { ImportFailure, ImportReport } from '../hooks/useLibrary';
import { Check, HardDrive, Info } from './Glyphs';
import { useT } from '../i18n';

const FAILURE_REASONS: Record<ImportFailure['reason'], string> = {
  format: 'Wave does not import this format',
  legacy: 'In a format Wave no longer imports',
  'too-large': 'Files larger than 200 MB cannot be imported',
  empty: 'The file is empty',
  unreadable: 'The file could not be read',
  'save-failed': 'The song could not be saved',
};

const PREVIEW_COUNT = 6;

/**
 * Shown when an import ends (or is cancelled): what was added, what failed and
 * how much space the import cost, with a retry that hands only the failed
 * files back to the importer — already-saved songs are never duplicated.
 */
export function ImportReportDialog({
  report,
  tracks,
  onClose,
  onRetryFailed,
  onOpenStorage,
}: {
  report: ImportReport;
  tracks: Track[];
  onClose: () => void;
  onRetryFailed: () => void;
  onOpenStorage: () => void;
}) {
  const t = useT();
  const footprint = useMemo(() => libraryFootprint(tracks), [tracks]);
  const [usage, setUsage] = useState<number | undefined>(undefined);
  const [quota, setQuota] = useState<number | undefined>(undefined);
  const [showAllAdded, setShowAllAdded] = useState(false);
  const [showAllFailed, setShowAllFailed] = useState(false);
  useEffect(() => {
    let live = true;
    navigator.storage
      ?.estimate?.()
      .then((info) => {
        if (!live) return;
        setUsage(info?.usage);
        setQuota(info?.quota);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);

  const notImported = report.failed.length;
  const headline = report.cancelled
    ? t('You stopped the import. The songs already added are kept.')
    : report.added.length > 0
      ? t('These songs are in your library now.')
      : t('Nothing was imported.');
  const heroState = report.cancelled
    ? 'is-stopped'
    : report.added.length > 0
      ? 'is-good'
      : 'is-empty';

  const visibleAdded = showAllAdded ? report.added : report.added.slice(0, PREVIEW_COUNT);
  const visibleFailed = showAllFailed ? report.failed : report.failed.slice(0, PREVIEW_COUNT);

  return (
    <Modal
      title={report.cancelled ? t('Import stopped') : t('Import finished')}
      className="import-report-modal"
      onClose={onClose}
    >
      <div className="import-report">
        <div className="import-report-hero">
          <span className={`import-report-hero-icon ${heroState}`} aria-hidden="true">
            {heroState === 'is-good' ? <Check size={22} /> : <Info size={22} />}
          </span>
          <div className="import-report-hero-copy">
            <p className="import-report-headline">{headline}</p>
            <p className="import-report-sub">
              {t('{processed} of {total} files processed', {
                processed: report.processed,
                total: report.total,
              })}
            </p>
          </div>
        </div>

        <dl className="import-report-stats">
          <div>
            <dt>{t('Songs added')}</dt>
            <dd>{report.added.length}</dd>
          </div>
          {report.duplicates > 0 && (
            <div>
              <dt>{t('Already in your library')}</dt>
              <dd>{report.duplicates}</dd>
            </div>
          )}
          {report.merged > 0 && (
            <div>
              <dt>{t('Linked to a YouTube song')}</dt>
              <dd>{report.merged}</dd>
            </div>
          )}
          {notImported > 0 && (
            <div className="import-report-stat--bad">
              <dt>{t('Not imported')}</dt>
              <dd>{notImported}</dd>
            </div>
          )}
          <div>
            <dt>{t('Added audio')}</dt>
            <dd>{formatBytes(report.addedBytes)}</dd>
          </div>
        </dl>

        {report.added.length > 0 && (
          <section className="import-report-section" aria-label={t('Songs added')}>
            <h3>{t('Songs added')}</h3>
            <ul className="import-report-list">
              {visibleAdded.map((song) => (
                <li key={song.id}>
                  <span className="track-info">
                    <strong>{song.title}</strong>
                    <small>{song.artist}</small>
                  </span>
                </li>
              ))}
            </ul>
            {report.added.length > PREVIEW_COUNT && (
              <button
                type="button"
                className="import-report-more"
                aria-expanded={showAllAdded}
                onClick={() => setShowAllAdded((value) => !value)}
              >
                {showAllAdded
                  ? t('Show fewer')
                  : t('Show all {count} songs', { count: report.added.length })}
              </button>
            )}
          </section>
        )}

        {report.failed.length > 0 && (
          <section className="import-report-section" aria-label={t('Not imported')}>
            <h3>{t('Not imported')}</h3>
            <ul className="import-report-list">
              {visibleFailed.map((failure, index) => (
                <li key={`${failure.name}-${index}`}>
                  <span className="track-info">
                    <strong>{failure.name}</strong>
                    <small>{t(FAILURE_REASONS[failure.reason])}</small>
                  </span>
                </li>
              ))}
            </ul>
            {report.failed.length > PREVIEW_COUNT && (
              <button
                type="button"
                className="import-report-more"
                aria-expanded={showAllFailed}
                onClick={() => setShowAllFailed((value) => !value)}
              >
                {showAllFailed
                  ? t('Show fewer')
                  : t('Show all {count} files', { count: report.failed.length })}
              </button>
            )}
          </section>
        )}

        <div className="import-report-storage">
          <HardDrive size={18} aria-hidden="true" />
          <span>
            <strong>{t('Space used')}</strong>
            <small>
              {t('Your library audio: {size}', { size: formatBytes(footprint.audio) })}
              {usage !== undefined
                ? ` · ${formatBytes(usage)}${quota !== undefined ? ` / ${formatBytes(quota)}` : ''}`
                : ''}
            </small>
          </span>
        </div>

        {report.outOfSpace && (
          <p className="form-error" role="alert">
            {t(
              'Import stopped: browser storage is unavailable or full. Files already added are safe.',
            )}
          </p>
        )}

        <div className="import-report-actions">
          {report.retryable > 0 && (
            <button type="button" className="primary-button" onClick={onRetryFailed}>
              {t('Try the failed files again')}
            </button>
          )}
          <button type="button" className="text-button" onClick={onOpenStorage}>
            {t('Open storage settings')}
          </button>
          <button type="button" className="text-button" autoFocus onClick={onClose}>
            {t('Done')}
          </button>
        </div>
      </div>
    </Modal>
  );
}
