import { useOnlineFeatures } from '../ui/network';
import { PairingDigits } from './PairingDigits';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Camera, Check, Copy, Link2, QrCode, RotateCcw, Trash2 } from './Glyphs';
import { motion } from 'motion/react';
import { useWaveMotion } from '../ui/motion';
import {
  useDevices,
  readPairingLink,
  pairingLink as pairingLinkForCopy,
} from '../hooks/useDevices';
import { decodeSignal } from '../sync/signal';
import { QrScanner } from './QrScanner';
import { borrowedName } from '../sync/fileName';
import { getLoanedAudio } from '../sync/store';
import type { Track } from '../domain/types';

import { useT } from '../i18n';
const kb = (bytes: number) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
};

const failureText = (reason: string) =>
  ({
    timeout: 'The code expired before the other device answered. Show a new one.',
    rejected: 'The other device declined.',
    'unsupported-version': 'That device runs a different version of Wave.',
    self: 'That is this device. Use the other one to scan.',
    authentication: 'The two devices did not recognise each other. Start again.',
    replay: 'A message arrived twice and was refused. Start again.',
    protocol: 'The two devices could not agree on how to talk. Make sure both run the same Wave.',
    transport: 'The connection closed. Nothing was lost. Start again when you are ready.',
  })[reason] ?? 'The link failed. Nothing was changed.';

export function DevicesPage({
  tracks,
  onAddLoaned,
  onSynced,
}: {
  tracks: Track[];
  onAddLoaned: (blob: Blob, name: string) => Promise<void>;
  onSynced?: () => void | Promise<void>;
}) {
  const t = useT();
  const devices = useDevices(tracks);
  const onlineFeatures = useOnlineFeatures();
  const animation = useWaveMotion();
  const [linking, setLinking] = useState<'send' | 'receive' | null>(null);
  const [scanning, setScanning] = useState<null | 'invite' | 'reply'>(null);
  const [copied, setCopied] = useState(false);
  const [showLibrary, setShowLibrary] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirming, setConfirming] = useState<string | null>(null);
  useEffect(() => {
    if (!devices.connected) {
      // A transport disconnect invalidates selections from the remote library.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setShowLibrary(false);
      setSelected(new Set());
    }
  }, [devices.connected]);

  const lastHandledSync = useRef<import('../sync/librarySync').SyncSummary | null>(null);
  useEffect(() => {
    if (devices.lastSync && devices.lastSync !== lastHandledSync.current) {
      lastHandledSync.current = devices.lastSync;
      void onSynced?.();
    }
  }, [devices.lastSync, onSynced]);

  const [pasted, setPasted] = useState('');
  const [digits, setDigits] = useState('      ');
  const [pasteError, setPasteError] = useState(false);

  const [loaned, setLoaned] = useState<{ text: string; failed: boolean } | null>(() => {
    const address = location.hash || location.search;
    return /wave-pair(?:-code)?=/u.test(address) && !readPairingLink(address)
      ? { text: t('That link is not a Wave pairing link.'), failed: true }
      : null;
  });
  const entries = useMemo(() => devices.peerLibrary?.entries ?? [], [devices.peerLibrary]);

  const keepLoan = async (loanId: string, title: string | undefined) => {
    const blob = await getLoanedAudio(loanId);
    if (!blob) {
      setLoaned({ text: t('That copy is no longer on this device.'), failed: true });
      return;
    }
    try {
      await onAddLoaned(blob, borrowedName(title, blob.type));
      setLoaned({
        text: t('Kept “{title}” in your library.', { title: title ?? t('the song') }),
        failed: false,
      });
    } catch {
      setLoaned({ text: t('The song could not be added. Nothing was changed.'), failed: true });
    }
  };
  useEffect(() => {
    if (!loaned) return;
    const timer = setTimeout(() => setLoaned(null), 4000);
    return () => clearTimeout(timer);
  }, [loaned]);

  const [incoming, setIncoming] = useState(() => readPairingLink(location.hash || location.search));
  const [incomingMode, setIncomingMode] = useState<'offer' | 'answer' | null>(null);
  useEffect(() => {
    const receive = () => {
      const value = readPairingLink(location.hash);
      if (value) {
        setIncomingMode(null);
        setIncoming(value);
      }
    };
    window.addEventListener('hashchange', receive);
    return () => window.removeEventListener('hashchange', receive);
  }, []);
  useEffect(() => {
    let active = true;
    if (incoming) {
      history.replaceState(null, '', location.pathname);
      void decodeSignal<{ mode?: string }>(incoming)
        .then((signal) => {
          if (active) setIncomingMode(signal?.mode === 'answer' ? 'answer' : 'offer');
        })
        .catch(() => {
          if (active) setIncomingMode('offer');
        });
    }
    return () => {
      active = false;
    };
  }, [incoming]);

  const copyIncoming = async () => {
    if (!incoming) return;
    try {
      await navigator.clipboard.writeText(pairingLinkForCopy(incoming));
      setCopyFailed(false);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopyFailed(true);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(devices.link);
      setCopyFailed(false);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
      setCopyFailed(true);
    }
  };

  const share = async () => {
    if (!navigator.share) return copy();
    try {
      await navigator.share({ title: 'Wave', url: devices.link });
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return;
      await copy();
    }
  };

  const toggle = (id: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const scan = (value: string) => {
    setScanning(null);
    void (scanning === 'reply' ? devices.acceptReply(value) : devices.join(value));
  };

  const submitPaste = () => {
    const value = pasted.trim();
    if (!value) return;
    const asLink = readPairingLink(value);
    const asCode = value.startsWith('wave1.') ? value : null;
    if (!asLink && !asCode) {
      setPasteError(true);
      return;
    }
    setPasted('');
    setPasteError(false);

    const payload = asLink ?? asCode!;
    void (devices.stage === 'show-code' ? devices.acceptReply(payload) : devices.join(payload));
  };

  return (
    <div className="devices-page">
      <p className="devices-intro">
        {t(
          'Link this app with another Wave app to see and copy eligible local songs. The two apps connect directly; reconnect when you want to transfer more. Wave does not sync in the background.',
        )}
      </p>

      {devices.stage === 'idle' && !incoming && (
        <div className="devices-choices">
          <section
            className={`devices-card devices-choice${linking === 'send' ? ' is-active' : ''}`}
            aria-label={t('Start a link')}
          >
            <span className="devices-choice-icon">
              <QrCode size={23} aria-hidden="true" />
            </span>
            <div>
              <h3>{t('Start a link')}</h3>
              <p>{t('Show a code for your other device.')}</p>
            </div>
            <button
              type="button"
              className="primary-button"
              disabled={!onlineFeatures}
              aria-expanded={linking === 'send'}
              onClick={() => setLinking(linking === 'send' ? null : 'send')}
            >
              {t(linking === 'send' ? 'Close' : 'Start linking')}
            </button>
          </section>
          <section
            className={`devices-card devices-choice${linking === 'receive' ? ' is-active' : ''}`}
            aria-label={t('Receive a link')}
          >
            <span className="devices-choice-icon">
              <Camera size={23} aria-hidden="true" />
            </span>
            <div>
              <h3>{t('Receive a link')}</h3>
              <p>{t('Use a code shown on another device.')}</p>
            </div>
            <button
              type="button"
              className="tonal-button"
              disabled={!onlineFeatures}
              aria-expanded={linking === 'receive'}
              onClick={() => setLinking(linking === 'receive' ? null : 'receive')}
            >
              {t(linking === 'receive' ? 'Close' : 'Enter or scan a code')}
            </button>
          </section>
        </div>
      )}

      {!onlineFeatures && <p role="status">{t('Online features are off in Privacy.')}</p>}
      {onlineFeatures && incoming && (
        <section className="devices-card" aria-label={t('Incoming device link')}>
          {incomingMode === 'answer' && devices.stage !== 'show-code' ? (
            <>
              <h3>{t('Return to the first device')}</h3>
              <p>
                {t(
                  'This is the reply. Copy it, then paste it into the Wave page where you started. Keep that page open while connecting.',
                )}
              </p>
              <label className="devices-share-link">
                <span>{t('Reply link')}</span>
                <input
                  readOnly
                  value={pairingLinkForCopy(incoming)}
                  onFocus={(event) => event.currentTarget.select()}
                />
              </label>
              <div className="devices-actions">
                <button className="tonal-button" onClick={() => void copyIncoming()}>
                  <Copy size={16} /> {t(copied ? 'Link copied' : 'Copy link')}
                </button>
                <button className="text-button" onClick={() => setIncoming(null)}>
                  {t('Close')}
                </button>
              </div>
              {copyFailed && (
                <p role="alert">
                  {t('Could not copy the link. Select it above and copy it yourself.')}
                </p>
              )}
            </>
          ) : (
            <>
              <h3>{t('Connect this device?')}</h3>
              <p>
                {t(
                  'Only continue if you trust the person who shared this link. You may need to compare six digits on both devices.',
                )}
              </p>
              {/^[0-9]{6}$/u.test(incoming) && (
                <p>
                  {t(
                    'Wave briefly helps the devices find each other. Music and libraries do not pass through Wave. Keep both pages open.',
                  )}
                </p>
              )}
              <div className="devices-actions">
                <button
                  className="primary-button"
                  disabled={devices.busy || !incomingMode}
                  onClick={() => {
                    const payload = incoming;
                    setIncoming(null);
                    void (devices.stage === 'show-code'
                      ? devices.acceptReply(payload)
                      : devices.join(payload));
                  }}
                >
                  {t('Continue')}
                </button>
                <button className="text-button" onClick={() => setIncoming(null)}>
                  {t('Cancel')}
                </button>
              </div>
            </>
          )}
        </section>
      )}
      {devices.busy && (
        <div className="devices-card devices-preparing">
          <p className="devices-busy" role="status">
            {t('Getting the devices ready to connect…')}
          </p>
          <button className="text-button devices-start-over" onClick={devices.reset}>
            {t('Cancel')}
          </button>
        </div>
      )}
      {devices.stage === 'confirm' && !devices.confirmCode && !devices.busy && (
        <section className="devices-card" role="status">
          <h3>{t('Waiting for the other device')}</h3>
          <p>{t('Keep both Wave pages open. The numbers will appear when the devices connect.')}</p>
          <button className="text-button devices-start-over" onClick={devices.reset}>
            {t('Start over')}
          </button>
        </section>
      )}
      {devices.confirmCode && (
        <motion.section
          className="devices-card devices-confirm"
          initial={{ opacity: animation.enabled ? 0 : 1, y: animation.enabled ? 8 : 0 }}
          animate={{ opacity: 1, y: 0 }}
          transition={animation.effects}
        >
          <strong>{t('Security check')}</strong>
          <p>
            {t(
              'Both devices must show the same six digits. If they differ, close this and show a fresh code.',
            )}
          </p>
          <div className="devices-code" aria-label={t('Pairing code')}>
            {devices.confirmCode.split('').map((digit, index) => (
              <span key={index}>{digit}</span>
            ))}
          </div>
          <div className="devices-actions">
            <button className="primary-button" onClick={devices.confirm}>
              {t('They match')}
            </button>
            <button className="text-button" onClick={devices.reset}>
              {t('Cancel')}
            </button>
          </div>
        </motion.section>
      )}

      {onlineFeatures && linking === 'send' && devices.stage === 'idle' && !incoming && (
        <section className="devices-card devices-start-panel" aria-label={t('How to connect')}>
          <h3>{t('Connect in three steps')}</h3>
          <ol>
            <li>{t('Show a code on the first device.')}</li>
            <li>{t('Scan it or enter its six digits on the other device.')}</li>
            <li>{t('If numbers appear, compare both screens and confirm if they match.')}</li>
          </ol>
          <button className="primary-button" disabled={devices.busy} onClick={devices.invite}>
            <QrCode size={16} /> {t('Show my code')}
          </button>
        </section>
      )}

      {(devices.stage === 'show-code' || devices.stage === 'show-reply') && (
        <section className="devices-card devices-qr">
          <h3>
            <QrCode size={18} aria-hidden="true" />
            {devices.shortCode
              ? t('Connect the other device')
              : devices.stage === 'show-code'
                ? t('Step 1 · Send this to the other device')
                : t('Step 2 · Send this reply back')}
          </h3>
          <p>
            {devices.shortCode
              ? t(
                  'On the other device, scan this or enter the six digits below. Keep this page open.',
                )
              : devices.stage === 'show-code'
                ? t(
                    'Scan, share or copy this link. Keep this Wave page open; the other device will send a reply back here.',
                  )
                : t(
                    'On the first device, scan this or paste the reply into the Wave page you left open.',
                  )}
          </p>
          {devices.qr ? (
            <img src={devices.qr} alt={t('Wave pairing code')} className="devices-qr-image" />
          ) : (
            <p className="devices-note">
              {t('This code is too long to show as a QR. Copy or share the link instead.')}
            </p>
          )}
          {devices.shortCode && (
            <div className="devices-short-code">
              <span>{t('Connection code')}</span>
              <strong aria-label={t('Connection code')}>
                {devices.shortCode.slice(0, 3)} {devices.shortCode.slice(3)}
              </strong>
              <small>{t('This code expires soon. Only share it with someone you trust.')}</small>
            </div>
          )}
          <label className="devices-share-link">
            <span>{t('Pairing link')}</span>
            <input
              readOnly
              value={devices.link}
              onFocus={(event) => event.currentTarget.select()}
            />
          </label>
          {copyFailed && (
            <p className="devices-error" role="alert">
              {t('Could not copy the link. Select it above and copy it yourself.')}
            </p>
          )}
          <div className="devices-actions">
            <button className="tonal-button" onClick={() => void share()}>
              <Link2 size={16} /> {t('Share link')}
            </button>
            <button className="tonal-button" onClick={() => void copy()}>
              <Copy size={16} /> {copied ? t('Link copied') : t('Copy link')}
            </button>
            {devices.stage === 'show-code' && !devices.shortCode ? (
              <button
                className="primary-button"
                disabled={devices.busy}
                onClick={() => setScanning('reply')}
              >
                <Camera size={16} /> {t('Scan their reply')}
              </button>
            ) : null}
            <button className="text-button" onClick={devices.reset}>
              {t('Start over')}
            </button>
          </div>
        </section>
      )}

      {onlineFeatures &&
        !incoming &&
        ((devices.stage === 'idle' && linking === 'receive') ||
          (devices.stage === 'show-code' && !devices.shortCode)) && (
          <section className="devices-card devices-paste">
            {devices.stage === 'idle' && (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  if (/^\d{6}$/u.test(digits) && !devices.busy) {
                    setDigits('      ');
                    void devices.join(digits);
                  }
                }}
              >
                <h3>{t('Enter a connection code')}</h3>
                <p>{t('Enter the six digits shown on the other device.')}</p>
                <button
                  type="button"
                  className="tonal-button devices-scan"
                  disabled={devices.busy}
                  onClick={() => setScanning('invite')}
                >
                  <Camera size={16} /> {t('Scan a code')}
                </button>
                <PairingDigits
                  value={digits}
                  onChange={(value) => {
                    setDigits(value);
                    setPasteError(false);
                  }}
                  disabled={devices.busy}
                />
                <button
                  type="submit"
                  className="tonal-button"
                  disabled={!/^\d{6}$/u.test(digits) || devices.busy}
                >
                  {t('Connect')}
                </button>
              </form>
            )}
            <details open={devices.stage === 'show-code' ? true : undefined}>
              <summary>{t('Use a link instead')}</summary>
              <h3>
                <Link2 size={18} aria-hidden="true" />{' '}
                {t(devices.stage === 'show-code' ? 'Paste the reply here' : 'Have a code or link?')}
              </h3>
              <p>
                {t(
                  devices.stage === 'show-code'
                    ? 'Paste the reply from the other device into this box.'
                    : 'Enter the six digits or paste a link from the other device.',
                )}
              </p>
              <label className="devices-paste-field">
                <span className="sr-only">{t('Pairing code from the other device')}</span>
                <input
                  value={pasted}
                  spellCheck={false}
                  autoComplete="off"
                  placeholder={t('Six digits or link')}
                  onChange={(event) => {
                    setPasted(event.target.value);
                    setPasteError(false);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') submitPaste();
                  }}
                />
                <button
                  type="button"
                  className="tonal-button"
                  disabled={!pasted.trim() || devices.busy}
                  onClick={submitPaste}
                >
                  {t('Use it')}
                </button>
              </label>
              {pasteError && (
                <p className="devices-error" role="alert">
                  {t('Enter six digits or copy the whole link.')}
                </p>
              )}
            </details>
          </section>
        )}

      {devices.error && (
        <p className="devices-error" role="alert">
          {t(devices.error)}
        </p>
      )}
      {devices.status.kind === 'failed' && (
        <p className="devices-error" role="alert">
          {t(failureText(devices.status.reason))}
        </p>
      )}

      {devices.connected && (
        <section className="devices-card">
          <div className="devices-connected">
            <span className="devices-dot" aria-hidden="true" />
            <strong>{devices.peerName || t('Linked device')}</strong>
            <button className="text-button" onClick={devices.reset}>
              {t('Disconnect')}
            </button>
          </div>
          <p className="devices-note">{t('You can reconnect later to bring more songs.')}</p>
          {devices.progress && (
            <p className="devices-note" role="status">
              {devices.progress.total > 0
                ? t('Receiving songs… {received} of {total}', {
                    received: devices.progress.received,
                    total: devices.progress.total,
                  })
                : t('Preparing the songs…')}
            </p>
          )}
          <div className="devices-sync">
            <button
              className="primary-button"
              type="button"
              disabled={devices.syncing || devices.busy}
              onClick={() => void devices.syncNow()}
            >
              {devices.syncing ? t('Syncing libraries…') : t('Sync libraries now')}
            </button>
            <p className="devices-note">
              {t('Merges songs, edits and playlists in both directions. Nothing is deleted.')}
            </p>
            {devices.syncProgress && devices.syncProgress.total > 0 && (
              <p className="devices-note" role="status">
                {t('Syncing… {received} of {total}', {
                  received: devices.syncProgress.received,
                  total: devices.syncProgress.total,
                })}
              </p>
            )}
            {devices.lastSync && !devices.syncing && (
              <p className="devices-note" role="status">
                {t(
                  'Libraries synced. {added} added, {updated} updated, {playlists} playlists merged or created.',
                  {
                    added: devices.lastSync.tracksAdded,
                    updated: devices.lastSync.tracksUpdated,
                    playlists: devices.lastSync.playlistsAdded + devices.lastSync.playlistsMerged,
                  },
                )}
              </p>
            )}
          </div>
          <div className="devices-backup">
            <label className="tonal-button">
              {t('Send a copy of your library')}
              <input
                type="file"
                accept=".wavebackup"
                hidden
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0];
                  event.currentTarget.value = '';
                  if (file) void devices.sendBackupFile(file);
                }}
              />
            </label>
            <p className="devices-note">
              {t('Backups over the link are limited to 200 MB. Move larger copies with a file.')}
            </p>
            {devices.backupProgress && devices.backupProgress.total === -1 && (
              <p className="devices-note" role="status">
                {t('Waiting for the other device to accept…')}
              </p>
            )}
            {devices.backupProgress && devices.backupProgress.total > 0 && (
              <p className="devices-note" role="status">
                {t('Moving the copy… {received} of {total}', {
                  received: devices.backupProgress.received,
                  total: devices.backupProgress.total,
                })}
              </p>
            )}
            {devices.backupNotice && (
              <p className="devices-note" role="status">
                {t(devices.backupNotice)}
              </p>
            )}
          </div>
          {devices.backupOffer && (
            <div
              className="devices-backup-offer"
              role="alertdialog"
              aria-label={t('Backup from the other device')}
            >
              <p className="devices-note">
                {t('The other device wants to send you {name} ({size}).', {
                  name: devices.backupOffer.name,
                  size: kb(devices.backupOffer.size),
                })}
              </p>
              <button className="primary-button" onClick={() => void devices.acceptBackup()}>
                {t('Save to this device')}
              </button>
              <button className="text-button" onClick={() => void devices.declineBackup()}>
                {t('Decline')}
              </button>
            </div>
          )}
          <p className="devices-note">{t('Connected now')}</p>
          <button
            className="tonal-button"
            type="button"
            aria-expanded={showLibrary}
            onClick={() => setShowLibrary(!showLibrary)}
          >
            {t(showLibrary ? 'Hide available songs' : 'View available songs')}
          </button>
          {showLibrary && (
            <p className="devices-note">
              {t('Only songs that can be shared are shown. Some songs may be missing.')}
            </p>
          )}
          {showLibrary && !entries.length && (
            <p className="devices-note">
              {t(
                devices.peerLibrary?.complete
                  ? 'No eligible local songs on this device.'
                  : 'Waiting for its library…',
              )}
            </p>
          )}
          {showLibrary && !!entries.length && (
            <>
              <div className="devices-list-head">
                <span>
                  {t('{count} available songs on the other device', { count: entries.length })}
                </span>
                <button
                  className="text-button"
                  onClick={() =>
                    setSelected(
                      selected.size === entries.length
                        ? new Set()
                        : new Set(entries.map((entry) => entry.trackId)),
                    )
                  }
                >
                  {selected.size === entries.length ? t('Clear selection') : t('Select all')}
                </button>
                <button
                  className="primary-button"
                  disabled={!selected.size}
                  onClick={() => {
                    void devices.request(entries.filter((entry) => selected.has(entry.trackId)));
                    setSelected(new Set());
                  }}
                >
                  {selected.size ? t('Bring {count}', { count: selected.size }) : t('Select songs')}
                </button>
              </div>
              <ul className="devices-songs">
                {entries.map((entry) => (
                  <li key={entry.trackId}>
                    <label>
                      <input
                        type="checkbox"
                        checked={selected.has(entry.trackId)}
                        onChange={() => toggle(entry.trackId)}
                      />
                      <span>
                        <strong>{entry.title}</strong>
                        <small>
                          {entry.artist} · {kb(entry.size)}
                        </small>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      )}

      <section className="devices-card">
        <h3>
          <Link2 size={18} aria-hidden="true" /> {t('Remembered devices')}
        </h3>
        {!devices.devices.length && (
          <p className="devices-note">
            {t('No device linked yet. Devices you link stay in this list until you remove them.')}
          </p>
        )}
        {!!devices.devices.length && (
          <ul className="devices-device-list">
            {devices.devices.map((device) => {
              const summary = devices.summaries.find((item) => item.deviceId === device.deviceId);
              return (
                <li key={device.deviceId}>
                  <span>
                    <strong>{device.name}</strong>
                    <small>
                      {t(
                        devices.peerId === device.deviceId && devices.connected
                          ? 'Connected now'
                          : 'Remembered, not connected',
                      )}{' '}
                      · {device.platform}
                    </small>
                    <small>
                      {summary
                        ? `${t('{count} borrowed', { count: summary.tracks })} · ${kb(summary.bytes)}`
                        : t('nothing borrowed')}
                    </small>
                  </span>
                  {confirming === device.deviceId ? (
                    <>
                      <button
                        className="text-button danger"
                        onClick={async () => {
                          await devices.removeDevice(device.deviceId);
                          setConfirming(null);
                        }}
                      >
                        {t('Remove for good')}
                      </button>
                      <button className="text-button" onClick={() => setConfirming(null)}>
                        {t('Keep')}
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        className="icon-button"
                        aria-label={t('Link to {name} again', { name: device.name })}
                        disabled={!onlineFeatures || devices.busy}
                        onClick={devices.invite}
                      >
                        <RotateCcw size={17} />
                      </button>
                      <button
                        className="icon-button"
                        aria-label={t('Forget {name}', { name: device.name })}
                        onClick={() => setConfirming(device.deviceId)}
                      >
                        <Trash2 size={17} />
                      </button>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="devices-card">
        <h3>{t('Borrowed songs')}</h3>
        <p className="devices-note">
          {t(
            'These copies are available here even when the other device is off. Add them to your library to play them.',
          )}
        </p>
        <p className="devices-note">
          {t(
            '{used} of {capacity} used. Nothing here is ever removed automatically: a song that does not fit is refused, and you decide what to hand back.',
            { used: kb(devices.usedBytes), capacity: kb(devices.capacityBytes) },
          )}
        </p>
        {loaned && (
          <p className={loaned.failed ? 'devices-error' : 'devices-note'} role="status">
            {loaned.text}
          </p>
        )}
        {!devices.loans.length && <p className="devices-note">{t('Nothing borrowed.')}</p>}
        {!!devices.loans.length && (
          <ul className="devices-song-loans">
            {devices.loans.map((loan) => (
              <li key={loan.loanId}>
                <span>
                  <strong>{loan.title ?? t('Borrowed song')}</strong>
                  <small>
                    {loan.artist ?? t('From a linked device')} · {kb(loan.size)}
                  </small>
                </span>
                <button
                  className="text-button"
                  onClick={() => void keepLoan(loan.loanId, loan.title)}
                >
                  <Check size={15} /> {t('Add to library')}
                </button>
                <button
                  className="icon-button"
                  aria-label={t('Remove {title}', {
                    title: loan.title ?? t('Borrowed song'),
                  })}
                  onClick={() => void devices.removeLoan(loan.loanId)}
                >
                  <Trash2 size={17} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {linking === 'send' &&
        !devices.connected &&
        !devices.confirmCode &&
        devices.stage === 'idle' && (
          <p className="devices-note">
            {t('On the other device, open Wave → Settings → Devices and scan this screen.')}{' '}
            <ArrowRight size={14} aria-hidden="true" />
          </p>
        )}

      {scanning && <QrScanner onResult={scan} onCancel={() => setScanning(null)} />}
    </div>
  );
}
