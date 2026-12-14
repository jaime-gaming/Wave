import { useOnlineFeatures } from '../ui/network';
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useI18n } from '../i18n';
import { useWaveMotion } from '../ui/motion';
import { ANDROID_APP_URL } from '../ui/androidApp';
import { IOS_APP_URL } from '../ui/iosApp';
import { ArrowUpRight, FolderOpen, YouTube } from './Glyphs';
import { WaveSelect } from './WaveSelect';
import { WaveWordmark } from './WaveWordmark';
import { WelcomePreview } from './WelcomePreview';
import type { Track } from '../domain/types';
import {
  canShowFolderPicker,
  pickFolder,
  readFolder,
  rememberFolder,
  supportsDirectoryInput,
} from '../data/folders';

type Theme = 'dark' | 'light' | 'system';
type Progress = { done: number; total: number; added?: number; fileName?: string } | null;

function moveChoice(event: KeyboardEvent<HTMLDivElement>) {
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
  const options = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="radio"]')];
  const current = options.indexOf(document.activeElement as HTMLButtonElement);
  if (current < 0 || !options.length) return;
  event.preventDefault();
  const direction = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1;
  const target = options[(current + direction + options.length) % options.length];
  target.focus();
  target.click();
}

function WelcomeChoice({
  question,
  value,
  onChange,
  disabled = false,
}: {
  question: string;
  value: boolean;
  disabled?: boolean;
  onChange: (value: boolean) => void;
}) {
  const { t } = useI18n();
  return (
    <fieldset className="welcome-question" disabled={disabled}>
      <legend>{question}</legend>
      <div
        className="welcome-choice-options"
        role="radiogroup"
        aria-label={question}
        onKeyDown={moveChoice}
      >
        {[true, false].map((option) => (
          <button
            key={String(option)}
            type="button"
            role="radio"
            aria-checked={value === option}
            tabIndex={value === option ? 0 : -1}
            onClick={() => onChange(option)}
          >
            {t(option ? 'Yes' : 'Not now')}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function WelcomeSetup({
  animations,
  onAnimations,
  largeText,
  onLargeText,
  theme,
  onTheme,
  progress,
  tracks = [],
  error,
  message,
  onAdd,
  onFolderFiles,
  onCancelImport,
  name = '',
  onName,
  automaticLyrics = false,
  onAutomaticLyrics,
  detailsEnabled = false,
  onDetailsEnabled,
  onYouTube,
  leaving = false,
  onLeaveComplete,
  onFinish,
  messageSource = null,
}: {
  animations: boolean;
  onAnimations: (value: boolean) => void;
  largeText: boolean;
  onLargeText: (value: boolean) => void;
  theme: Theme;
  onTheme: (value: Theme) => void;
  progress: Progress;
  tracks?: Track[];
  error: string;
  message: string;
  onAdd: () => void;
  onFolderFiles?: (files: File[]) => void;
  onCancelImport?: () => void;
  name?: string;
  onName?: (value: string) => void;
  automaticLyrics?: boolean;
  onAutomaticLyrics?: (value: boolean) => void;
  detailsEnabled?: boolean;
  onDetailsEnabled?: (value: boolean) => void;
  onYouTube?: () => void;
  leaving?: boolean;
  onLeaveComplete?: () => void;
  onFinish: () => void;
  /** Which option produced the import message; shown under that option. */
  messageSource?: 'files' | 'folder' | 'youtube' | null;
}) {
  const { t, choice, setChoice } = useI18n();
  const onlineFeatures = useOnlineFeatures();
  const animation = useWaveMotion();
  const dialog = useRef<HTMLDialogElement>(null);
  const chapters = useRef<HTMLElement>(null);
  const directory = useRef<HTMLInputElement>(null);
  const [folderError, setFolderError] = useState('');
  const [folderBusy, setFolderBusy] = useState(false);
  const chooseFolder = async () => {
    setFolderError('');
    if (canShowFolderPicker()) {
      const result = await pickFolder();
      if (result.ok) {
        setFolderBusy(true);
        try {
          const files = await readFolder(result.handle);
          if (!files.length) setFolderError(t('No music files in that folder.'));
          else {
            onFolderFiles?.(files);
            void rememberFolder(result.handle).catch(() => undefined);
          }
        } catch {
          setFolderError(t('That folder could not be read. Nothing was imported.'));
        } finally {
          setFolderBusy(false);
        }
        return;
      }
      if (result.reason === 'cancelled') return;
    }
    if (supportsDirectoryInput()) directory.current?.click();
    else
      setFolderError(
        t('This browser cannot hand over a whole folder. Choose the files inside it.'),
      );
  };
  const [step, setStep] = useState(() => {
    try {
      const value = Number(localStorage.getItem('wave-welcome-step'));
      return Number.isInteger(value) && value >= 0 && value < 5 ? value : 0;
    } catch {
      return 0;
    }
  });
  const [direction, setDirection] = useState(1);
  const [furthest, setFurthest] = useState(step);
  const focusHeading = useCallback((node: HTMLHeadingElement | null) => {
    if (node) node.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    element?.querySelector<HTMLHeadingElement>('#welcome-title')?.focus({ preventScroll: true });
    return () => {
      element?.close();
    };
  }, []);
  useEffect(() => {
    if (!leaving) return;
    const timeout = window.setTimeout(() => onLeaveComplete?.(), 700);
    return () => window.clearTimeout(timeout);
  }, [leaving, onLeaveComplete]);
  useEffect(() => {
    const nav = chapters.current;
    const current = nav?.querySelector<HTMLElement>('[aria-current="step"]');
    if (!nav || !current) return;
    const left = current.offsetLeft - nav.offsetLeft;
    if (left < nav.scrollLeft) nav.scrollLeft = left;
    else if (left + current.offsetWidth > nav.scrollLeft + nav.clientWidth)
      nav.scrollLeft = left + current.offsetWidth - nav.clientWidth;
  }, [step]);
  const go = (next: number) => {
    if (dialog.current) dialog.current.scrollTop = 0;
    setDirection(next > step ? 1 : -1);
    setStep(next);
    try {
      localStorage.setItem('wave-welcome-step', String(next));
    } catch {}
    setFurthest((current) => Math.max(current, next));
  };
  const titles = [
    'Welcome to Wave',
    'Your library',
    'Make it yours',
    'Song details & lyrics',
    'Wave on your devices',
  ];
  const loading = !!progress;
  const hasMusic = tracks.length > 0;
  const importSource = messageSource ?? 'files';
  const statusVisible = (source: 'files' | 'folder' | 'youtube') =>
    message !== '' && importSource === source;
  // The import result is not interactive: it is a live-region footer fused to
  // the option that produced it, not part of the button itself.
  const importStatus = (source: 'files' | 'folder' | 'youtube') =>
    statusVisible(source) ? (
      <p className="welcome-import-status welcome-choice-status" role="status">
        {t(message)}
      </p>
    ) : null;
  const groupClass = (source: 'files' | 'folder' | 'youtube') =>
    `welcome-library-choice-group${statusVisible(source) ? ' has-status' : ''}`;
  // Enter moves to the next step (or finishes on the last one), unless a
  // textarea, select, button or link would rather have it. Text fields fall
  // through here on purpose: there is no multi-line input in this flow.
  const handleEnter = (event: KeyboardEvent<HTMLDialogElement>) => {
    if (event.key !== 'Enter' || event.defaultPrevented) return;
    if (event.nativeEvent.isComposing) return;
    if (loading) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest('textarea, [contenteditable="true"], select, button, a[href]')) return;
    event.preventDefault();
    if (step < titles.length - 1) go(step + 1);
    else onFinish();
  };
  return (
    <dialog
      ref={dialog}
      aria-labelledby="welcome-title"
      onKeyDown={handleEnter}
      onCancel={(event) => event.preventDefault()}
      className={`welcome-screen${leaving ? ' is-leaving' : ''}`}
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget && leaving) onLeaveComplete?.();
      }}
    >
      <motion.section
        className="welcome-setup"
        initial={animation.enabled ? { opacity: 0, y: 15 } : false}
        animate={{ opacity: 1, y: 0 }}
        transition={animation.reveal}
      >
        <header className="welcome-masthead">
          <WaveWordmark />
          <span>{t('A space for your music')}</span>
        </header>
        <nav ref={chapters} className="welcome-chapters" aria-label={t('Setup chapters')}>
          {titles.map((title, index) => (
            <button
              key={title}
              type="button"
              disabled={loading || index > furthest}
              aria-current={index === step ? 'step' : undefined}
              onClick={() => go(index)}
              aria-label={`${String(index + 1).padStart(2, '0')} ${t(title)}`}
            >
              <span>{String(index + 1).padStart(2, '0')}</span>
              <span>{t(title)}</span>
            </button>
          ))}
        </nav>
        <div className="welcome-content">
          <AnimatePresence mode="wait" initial={false} custom={direction}>
            {loading ? (
              <motion.div
                key="loading"
                className="welcome-step welcome-import"
                initial={animation.enabled ? { opacity: 0, y: 12 } : false}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={animation.effects}
              >
                <h2 id="welcome-title" tabIndex={-1} ref={focusHeading}>
                  {t('Bringing your music in')}
                </h2>
                <p>{t('This can take a little while. Your original files stay where they are.')}</p>
                <div className="welcome-import-card">
                  <div className="welcome-import-symbol" aria-hidden="true">
                    <span />
                    <span />
                    <span />
                    <span />
                  </div>
                  <progress
                    max={Math.max(1, progress.total)}
                    value={Math.min(progress.done, Math.max(1, progress.total))}
                    aria-label={t('Adding music')}
                  />
                </div>
                <p role="status">
                  {t('{done} of {total} files', { done: progress.done, total: progress.total })}
                </p>
                {progress.fileName && (
                  <p className="welcome-import-filename">{progress.fileName}</p>
                )}
                {onCancelImport && (
                  <button
                    type="button"
                    className="text-button welcome-cancel-import"
                    onClick={onCancelImport}
                  >
                    {t('Cancel import')}
                  </button>
                )}
              </motion.div>
            ) : (
              <motion.div
                key={step}
                className="welcome-step"
                custom={direction}
                variants={{
                  enter: (d: number) => ({
                    opacity: 0,
                    x: animation.enabled ? d * 28 : 0,
                    y: animation.enabled ? 10 : 0,
                  }),
                  center: { opacity: 1, x: 0, y: 0 },
                  exit: (d: number) => ({ opacity: 0, x: animation.enabled ? d * -18 : 0, y: 0 }),
                }}
                initial="enter"
                animate="center"
                exit="exit"
                transition={
                  animation.enabled ? { duration: 0.24, ease: [0.22, 1, 0.36, 1] } : { duration: 0 }
                }
              >
                <div className="welcome-progress-header">
                  <span>{t('Getting started')}</span>
                  <span>
                    {t('Step {current} of {total}', { current: step + 1, total: titles.length })}
                  </span>
                </div>
                <div
                  className="welcome-progress"
                  role="progressbar"
                  aria-label={t('Setup progress')}
                  aria-valuemin={1}
                  aria-valuemax={titles.length}
                  aria-valuenow={step + 1}
                  aria-valuetext={t('Step {current} of {total}', {
                    current: step + 1,
                    total: titles.length,
                  })}
                >
                  {titles.map((title, index) => (
                    <span key={title} className={index <= step ? 'is-current' : ''} />
                  ))}
                </div>
                <h2 id="welcome-title" tabIndex={-1} ref={focusHeading}>
                  {t(titles[step])}
                </h2>
                {step === 0 && (
                  <>
                    <p>{t('Your music, your space. Let’s set it up together.')}</p>
                    <p className="welcome-later">
                      {t('You can change all of this later in Settings.')}
                    </p>
                    <div className="welcome-options">
                      <div className="welcome-row">
                        <span>{t('Language')}</span>
                        <WaveSelect
                          label={t('Language')}
                          value={choice}
                          onChange={(value) => setChoice(value as 'system' | 'en' | 'es')}
                          options={[
                            { value: 'system', label: t('System') },
                            { value: 'en', label: 'English' },
                            { value: 'es', label: 'Español' },
                          ]}
                        />
                      </div>
                    </div>
                    {onName && (
                      <label className="welcome-name">
                        <span>{t('Your name (optional)')}</span>
                        <input
                          value={name}
                          maxLength={40}
                          onChange={(event) => onName(event.target.value)}
                          autoComplete="nickname"
                          placeholder={t('What should we call you?')}
                        />
                      </label>
                    )}
                    {onName && name.trim() && (
                      <p className="welcome-name-note" role="status">
                        {t('Nice to meet you, {name}.', { name: name.trim() })}
                      </p>
                    )}
                    <a
                      className="welcome-privacy-link"
                      href={`${import.meta.env.BASE_URL}docs/privacy/`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {t('Privacy & rights')}
                    </a>
                  </>
                )}
                {step === 1 && (
                  <>
                    <p>{t('Where would you like to find your music?')}</p>
                    <div className="welcome-library-choices">
                      <div className={groupClass('files')}>
                        <button
                          type="button"
                          onClick={onAdd}
                          className="welcome-library-choice"
                          aria-label={t(hasMusic ? 'Add more music' : 'Add my music')}
                          aria-describedby="welcome-local-description"
                        >
                          <span className="welcome-choice-icon">
                            <FolderOpen size={23} />
                          </span>
                          <span>
                            <strong>{t(hasMusic ? 'Add more music' : 'Add my music')}</strong>
                            <small id="welcome-local-description">
                              {t('Your files stay on this device.')}
                            </small>
                          </span>
                          <ArrowUpRight size={19} />
                        </button>
                        {importStatus('files')}
                      </div>
                      {onFolderFiles && (
                        <>
                          <div className={groupClass('folder')}>
                            <button
                              type="button"
                              onClick={() => void chooseFolder()}
                              disabled={folderBusy}
                              className="welcome-library-choice"
                              aria-label={t('Add a folder')}
                            >
                              <span className="welcome-choice-icon">
                                <FolderOpen size={23} />
                              </span>
                              <span>
                                <strong>{t('Add a folder')}</strong>
                                <small>{t('Bring in your music at once.')}</small>
                              </span>
                              <ArrowUpRight size={19} />
                            </button>
                            {importStatus('folder')}
                          </div>
                          <input
                            ref={directory}
                            type="file"
                            className="file-input"
                            aria-label={t('Choose a music folder')}
                            multiple
                            {...({ webkitdirectory: '' } as Record<string, string>)}
                            onChange={(event) => {
                              const files = [...(event.target.files ?? [])];
                              if (files.length) onFolderFiles(files);
                              event.target.value = '';
                            }}
                          />
                        </>
                      )}
                      <div className={groupClass('youtube')}>
                        <button
                          type="button"
                          disabled={!onlineFeatures}
                          onClick={onYouTube ?? onAdd}
                          className="welcome-library-choice"
                          aria-label="YouTube"
                          aria-describedby="welcome-youtube-description"
                        >
                          <span className="welcome-choice-icon">
                            <YouTube size={23} />
                          </span>
                          <span>
                            <strong>YouTube</strong>
                            <small id="welcome-youtube-description">
                              {t('Search or paste a public YouTube link. Audio stays on YouTube.')}
                            </small>
                          </span>
                          <ArrowUpRight size={19} />
                        </button>
                        {importStatus('youtube')}
                      </div>
                    </div>
                    {folderError && <p role="alert">{folderError}</p>}
                    {error && <p role="alert">{t(error)}</p>}
                  </>
                )}
                {step === 2 && (
                  <>
                    <p>
                      {name.trim()
                        ? t('Let’s make Wave yours, {name}.', { name: name.trim() })
                        : t('How should Wave feel?')}
                    </p>
                    <fieldset className="welcome-question">
                      <legend>{t('Which look do you prefer?')}</legend>
                      <div
                        className="welcome-choice-options"
                        role="radiogroup"
                        aria-label={t('Which look do you prefer?')}
                        onKeyDown={moveChoice}
                      >
                        {(['system', 'dark', 'light'] as const).map((value) => (
                          <button
                            key={value}
                            type="button"
                            role="radio"
                            aria-checked={theme === value}
                            tabIndex={theme === value ? 0 : -1}
                            onClick={() => onTheme(value)}
                          >
                            {t(value === 'system' ? 'System' : value === 'dark' ? 'Dark' : 'Light')}
                          </button>
                        ))}
                      </div>
                    </fieldset>
                    <WelcomeChoice
                      question={t('Would you like larger text?')}
                      value={largeText}
                      onChange={onLargeText}
                    />
                    <WelcomeChoice
                      question={t('Would you like animations?')}
                      value={animations}
                      onChange={onAnimations}
                    />
                    <p className="welcome-later">
                      {t('You can change all of this later in Settings.')}
                    </p>
                  </>
                )}
                {step === 3 && (
                  <>
                    <p>{t('Want Wave to find song details and lyrics?')}</p>
                    <div className="welcome-online">
                      {!onlineFeatures && <p>{t('Online features are off in Privacy.')}</p>}
                      <p>
                        {t(
                          'Song and artist names are shared to find details and lyrics. Your audio stays here.',
                        )}
                      </p>
                      {onDetailsEnabled && (
                        <WelcomeChoice
                          question={t('Would you like Wave to find missing song details?')}
                          value={onlineFeatures && detailsEnabled}
                          disabled={!onlineFeatures}
                          onChange={onDetailsEnabled}
                        />
                      )}
                      {onAutomaticLyrics && (
                        <WelcomeChoice
                          question={t('Find lyrics automatically?')}
                          value={onlineFeatures && automaticLyrics}
                          disabled={!onlineFeatures}
                          onChange={onAutomaticLyrics}
                        />
                      )}
                    </div>
                    <p className="welcome-later">
                      {t('You can change all of this later in Settings.')}
                    </p>
                  </>
                )}
                {step === 4 && (
                  <>
                    <p>{t('Where would you like to listen?')}</p>
                    <p className="welcome-ready-note">
                      {t(
                        hasMusic
                          ? name.trim()
                            ? 'Your music is ready, {name}. Explore your library, make a playlist, or find a Daily mix when enough music is available.'
                            : 'Your music is ready. Explore your library, make a playlist, or find a Daily mix when enough music is available.'
                          : 'You can add music whenever you are ready, then explore your library and make playlists.',
                        { name: name.trim() },
                      )}
                    </p>
                    <p className="welcome-later">
                      {t('Keep listening in your browser, or download an available app.')}
                    </p>
                    <div className="welcome-apps">
                      <a href={ANDROID_APP_URL} target="_blank" rel="noopener noreferrer">
                        <span>
                          <strong>{t('Wave for Android')}</strong>
                          <small>{t('Download for Android')}</small>
                        </span>
                        <ArrowUpRight size={19} />
                      </a>
                      {IOS_APP_URL && (
                        <a href={IOS_APP_URL} target="_blank" rel="noopener noreferrer">
                          <span>
                            <strong>{t('Wave for iPhone and iPad')}</strong>
                          </span>
                          <ArrowUpRight size={19} />
                        </a>
                      )}
                      <a href="/api/download/windows" target="_blank" rel="noopener noreferrer">
                        <span>
                          <strong>{t('Wave for Windows')}</strong>
                          <small>{t('Download for Windows')}</small>
                        </span>
                        <ArrowUpRight size={19} />
                      </a>
                    </div>
                    <p className="welcome-app-note">
                      {t(
                        'The Windows download may be older and unsigned, and Windows may show a security warning.',
                      )}
                    </p>
                    <p className="welcome-app-note">
                      {t(
                        'Each app keeps its own library. Link them from Settings → Devices in any app.',
                      )}
                    </p>
                    {!IOS_APP_URL && (
                      <p className="welcome-app-note">
                        {t(
                          'The iPhone and iPad app is not ready to download yet. In Safari, you can add the web player to your Home Screen.',
                        )}
                      </p>
                    )}
                  </>
                )}
              </motion.div>
            )}
          </AnimatePresence>
          {!loading && (
            <div className="welcome-actions">
              {step > 0 && (
                <button
                  className="text-button welcome-back"
                  type="button"
                  onClick={() => go(step - 1)}
                >
                  {t('Back')}
                </button>
              )}
              {step < titles.length - 1 && (
                <button
                  className="filled-button welcome-next"
                  type="button"
                  onClick={() => go(step + 1)}
                >
                  {t(step === 0 ? 'Get started' : 'Continue')}
                </button>
              )}
              <button
                className={
                  step === titles.length - 1
                    ? 'filled-button welcome-next'
                    : 'text-button welcome-skip'
                }
                type="button"
                onClick={onFinish}
              >
                {t('Explore Wave')}
              </button>
            </div>
          )}
        </div>
        <aside
          className={`welcome-visual${hasMusic ? ' is-personal' : ''}${step === 0 ? ' is-intro' : ''}`}
          aria-hidden="true"
        >
          <div className="welcome-stage-label">
            <span>WAVE / {String(step + 1).padStart(2, '0')}</span>
            <span>{t(titles[step])}</span>
          </div>
          <div className="welcome-stage-art">
            <svg
              className="welcome-wave"
              viewBox="0 0 600 180"
              fill="none"
              preserveAspectRatio="none"
            >
              <path d="M0 90 C65 90 65 30 130 30 S195 150 260 150 S325 45 390 45 S465 130 530 95 S580 65 600 65" />
            </svg>
            <WelcomePreview
              step={[0, 4, 1, 3, 6][step]}
              name={name}
              theme={theme}
              largeText={largeText}
              volumeFix={false}
              automaticLyrics={onlineFeatures && automaticLyrics}
              detailsEnabled={onlineFeatures && detailsEnabled}
              tracks={tracks}
            />
          </div>
          <div className="welcome-stage-caption">
            <span>{t('Preview')}</span>
            <span>
              {String(step + 1).padStart(2, '0')} / {String(titles.length).padStart(2, '0')}
            </span>
          </div>
        </aside>
      </motion.section>
    </dialog>
  );
}
