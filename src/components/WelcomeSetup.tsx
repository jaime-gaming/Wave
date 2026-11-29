import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useI18n } from '../i18n';
import { useWaveMotion } from '../ui/motion';
import { MaterialSwitch } from './MaterialSwitch';
import { WaveSelect } from './WaveSelect';
import { WaveWordmark } from './WaveWordmark';
import { WelcomePreview } from './WelcomePreview';
import type { Track } from '../domain/types';

type Theme = 'dark' | 'light' | 'system';
type Progress = { done: number; total: number; added?: number; fileName?: string } | null;
export function WelcomeSetup({
  animations,
  onAnimations,
  largeText,
  onLargeText,
  artworkColors = true,
  onArtworkColors,
  theme,
  onTheme,
  name,
  onName,
  automaticLyrics,
  onAutomaticLyrics,
  wordSources,
  onWordSources,
  volumeFix,
  onVolumeFix,
  mixEnabled,
  onMixEnabled,
  progress,
  tracks = [],
  error,
  message,
  onAdd,
  onFinish,
  onPreviewPlay,
  previewPlaying = false,
}: {
  animations: boolean;
  onAnimations: (value: boolean) => void;
  largeText: boolean;
  onLargeText: (value: boolean) => void;
  artworkColors?: boolean;
  onArtworkColors?: (value: boolean) => void;
  theme: Theme;
  onTheme: (value: Theme) => void;
  name: string;
  onName: (value: string) => void;
  automaticLyrics: boolean;
  onAutomaticLyrics: (value: boolean) => void;
  wordSources: boolean;
  onWordSources: (value: boolean) => void;
  volumeFix: boolean;
  onVolumeFix: (value: boolean) => void;
  mixEnabled: boolean;
  onMixEnabled: (value: boolean) => void;
  progress: Progress;
  tracks?: Track[];
  error: string;
  message: string;
  onAdd: () => void;
  onFinish: () => void;
  onPreviewPlay?: () => void;
  previewPlaying?: boolean;
}) {
  const { t, choice, setChoice } = useI18n();
  const animation = useWaveMotion();
  const dialog = useRef<HTMLDialogElement>(null);
  const chapters = useRef<HTMLElement>(null);
  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState(1);
  const [furthest, setFurthest] = useState(0);
  const [previewExpanded, setPreviewExpanded] = useState(false);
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
    const nav = chapters.current;
    const current = nav?.querySelector<HTMLElement>('[aria-current="step"]');
    if (!nav || !current) return;
    const left = current.offsetLeft - nav.offsetLeft;
    if (left < nav.scrollLeft) nav.scrollLeft = left;
    else if (left + current.offsetWidth > nav.scrollLeft + nav.clientWidth)
      nav.scrollLeft = left + current.offsetWidth - nav.clientWidth;
  }, [step]);
  const go = (next: number) => {
    setDirection(next > step ? 1 : -1);
    setStep(next);
    setFurthest((current) => Math.max(current, next));
  };
  const titles = [
    'Welcome to Wave',
    'Your library',
    'Make it yours',
    'Your sound',
    'Find lyrics',
    'Review choices',
    'Ready to listen',
  ];
  const loading = !!progress;
  const hasMusic = tracks.length > 0;
  return (
    <dialog
      ref={dialog}
      className="welcome-screen"
      aria-labelledby="welcome-title"
      onCancel={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if (
          event.key !== 'Enter' ||
          event.repeat ||
          event.nativeEvent.isComposing ||
          event.keyCode === 229 ||
          loading
        )
          return;
        const target = event.target;
        if (
          target instanceof Element &&
          target.closest('button, select, textarea, a, [role="switch"]')
        )
          return;
        event.preventDefault();
        if (step < titles.length - 1) go(step + 1);
        else onFinish();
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
                <h2 id="welcome-title">{t('Bringing your music in')}</h2>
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
                  {step === 6 && name.trim()
                    ? t('Ready to listen, {name}', { name: name.trim() })
                    : t(titles[step])}
                </h2>
                {step === 0 && (
                  <>
                    <p>{t('Your music, your space. Let’s set it up together.')}</p>
                    <p className="welcome-hint">
                      {t(
                        'Your local music stays on this device unless you choose to share it. You can change these choices later.',
                      )}
                    </p>
                    <a
                      className="welcome-privacy-link"
                      href={`${import.meta.env.BASE_URL}privacy.html`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {t('Privacy & rights')}
                    </a>
                  </>
                )}
                {step === 2 && (
                  <>
                    <label className="welcome-name">
                      <span>{t('Your name')}</span>
                      <input
                        aria-label={t('Your name')}
                        aria-describedby="welcome-name-optional"
                        value={name}
                        maxLength={40}
                        autoComplete="off"
                        onChange={(event) => onName(event.target.value)}
                        placeholder={t('Your name')}
                      />
                      <small id="welcome-name-optional">
                        {t('Optional. Your name stays on this device and you can change it later.')}
                      </small>
                    </label>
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
                      <div className="welcome-row">
                        <span>{t('Theme')}</span>
                        <WaveSelect
                          label={t('Theme')}
                          value={theme}
                          onChange={(value) => onTheme(value as Theme)}
                          options={(['system', 'dark', 'light'] as const).map((value) => ({
                            value,
                            label: t(
                              value === 'system' ? 'System' : value === 'dark' ? 'Dark' : 'Light',
                            ),
                          }))}
                        />
                      </div>
                      <div className="welcome-row">
                        <span>{t('Colors from album artwork')}</span>
                        <MaterialSwitch
                          label={t('Colors from album artwork')}
                          checked={artworkColors}
                          onChange={(value) => onArtworkColors?.(value)}
                        />
                      </div>
                      <div className="welcome-row">
                        <span>{t('Larger text')}</span>
                        <MaterialSwitch
                          label={t('Larger text')}
                          checked={largeText}
                          onChange={onLargeText}
                        />
                      </div>
                      <div className="welcome-row">
                        <span>{t('Animations')}</span>
                        <MaterialSwitch
                          label={t('Animations')}
                          checked={animations}
                          onChange={onAnimations}
                        />
                      </div>
                    </div>
                  </>
                )}
                {step === 3 && (
                  <>
                    <div className="welcome-options">
                      <div className="welcome-row">
                        <span>
                          {t('Mix')}
                          <small>{t('Blend songs smoothly during playback.')}</small>
                        </span>
                        <MaterialSwitch
                          label={t('Mix')}
                          checked={mixEnabled}
                          onChange={onMixEnabled}
                        />
                      </div>
                      <div className="welcome-row">
                        <span>
                          {t('Fix volume')}
                          <small>{t('Balance loudness without changing your files.')}</small>
                        </span>
                        <MaterialSwitch
                          label={t('Fix volume')}
                          checked={volumeFix}
                          onChange={onVolumeFix}
                        />
                      </div>
                    </div>
                  </>
                )}
                {step === 4 && (
                  <>
                    <p>{t('Lyrics searches are optional. Your audio stays on this device.')}</p>
                    <div className="welcome-options welcome-privacy-options">
                      <div className="welcome-row">
                        <span>
                          {t('Find lyrics automatically')}
                          <small>
                            {t(
                              'Song titles and artists are sent to a lyrics service. Your audio stays here.',
                            )}
                          </small>
                        </span>
                        <MaterialSwitch
                          label={t('Find lyrics automatically')}
                          checked={automaticLyrics}
                          onChange={onAutomaticLyrics}
                        />
                      </div>
                      <div className="welcome-row">
                        <span>
                          {t('Try more lyrics sources')}
                          <small>
                            {t(
                              'Also search other services for lyrics that follow each word. Song titles and artists are shared with them.',
                            )}
                          </small>
                        </span>
                        <MaterialSwitch
                          label={t('Try more lyrics sources')}
                          checked={wordSources}
                          onChange={onWordSources}
                        />
                      </div>
                    </div>
                  </>
                )}
                {step === 1 && (
                  <>
                    <p>
                      {t('Wave does not come with songs. Add your own music or listen on YouTube.')}
                    </p>
                    <div className="welcome-library-notes">
                      <div>
                        <strong>{t('From this device')}</strong>
                        <span>{t('Your files stay on this device.')}</span>
                      </div>
                      <div>
                        <strong>YouTube</strong>
                        <span>
                          {t('Search or paste a public YouTube link. Audio stays on YouTube.')}
                        </span>
                      </div>
                    </div>
                  </>
                )}
                {step === 5 && (
                  <>
                    <p>{t('Check your choices before you start. You can change them later.')}</p>
                    <div className="welcome-summary" aria-label={t('Your choices')}>
                      <span>
                        {t('Theme')}:{' '}
                        {t(theme === 'light' ? 'Light' : theme === 'dark' ? 'Dark' : 'System')}
                      </span>
                      <span>
                        {t('Colors from album artwork')}: {t(artworkColors ? 'On' : 'Off')}
                      </span>
                      <span>
                        {t('Larger text')}: {t(largeText ? 'On' : 'Off')}
                      </span>
                      <span>
                        {t('Animations')}: {t(animations ? 'On' : 'Off')}
                      </span>
                      <span>
                        {t('Mix')}: {t(mixEnabled ? 'On' : 'Off')}
                      </span>
                      <span>
                        {t('Fix volume')}: {t(volumeFix ? 'On' : 'Off')}
                      </span>
                      <span>
                        {t('Find lyrics automatically')}: {t(automaticLyrics ? 'On' : 'Off')}
                      </span>
                      <span>
                        {t('Try more lyrics sources')}: {t(wordSources ? 'On' : 'Off')}
                      </span>
                    </div>
                  </>
                )}
                {step === 6 && (
                  <>
                    <p>
                      {t(
                        hasMusic
                          ? 'Finished adding music. You can add more or start listening.'
                          : 'Add your music now, or take a look around first.',
                      )}
                    </p>
                    <p className="welcome-summary-note">
                      {t('You can change these choices anytime in Settings.')}
                    </p>
                    {message && <p role="status">{t(message)}</p>}
                    {error && <p role="alert">{t(error)}</p>}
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
              {step === 1 && (
                <button className="tonal-button welcome-add" type="button" onClick={onAdd}>
                  {t(hasMusic ? 'Add more music' : 'Add my music')}
                </button>
              )}
              {hasMusic && step > 1 && (
                <button
                  className="text-button welcome-preview-action"
                  type="button"
                  aria-pressed={previewExpanded}
                  onClick={() => setPreviewExpanded((value) => !value)}
                >
                  {t(previewExpanded ? 'Show compact player' : 'Show expanded player')}
                </button>
              )}
              {hasMusic && onPreviewPlay && step > 1 && (
                <button
                  className="tonal-button welcome-preview-action"
                  type="button"
                  onClick={onPreviewPlay}
                >
                  {t(previewPlaying ? 'Pause preview' : 'Play preview')}
                </button>
              )}
              {step < titles.length - 1 ? (
                <button
                  className="filled-button welcome-next"
                  type="button"
                  onClick={() => go(step + 1)}
                >
                  {t(step === 0 ? 'Get started' : 'Continue')}
                </button>
              ) : (
                <button
                  className={`${hasMusic ? 'tonal-button' : 'filled-button'} welcome-add`}
                  type="button"
                  onClick={onAdd}
                >
                  {t(hasMusic ? 'Add more music' : 'Add my music')}
                </button>
              )}
              <button
                className={`${hasMusic && step === titles.length - 1 ? 'filled-button welcome-next' : 'text-button welcome-skip'}`}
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
              step={[0, 4, 1, 2, 3, 5, 6][step]}
              name={name}
              theme={theme}
              largeText={largeText}
              volumeFix={volumeFix}
              mixEnabled={mixEnabled}
              automaticLyrics={automaticLyrics}
              wordSources={wordSources}
              tracks={tracks}
              expanded={previewExpanded}
            />
          </div>
          <div className="welcome-stage-caption">
            <span>{t('A little preview')}</span>
            <span>{String(step + 1).padStart(2, '0')} / 07</span>
          </div>
        </aside>
      </motion.section>
    </dialog>
  );
}
