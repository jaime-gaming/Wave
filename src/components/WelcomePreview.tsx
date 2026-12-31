import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState, type CSSProperties } from 'react';
import { Check, Heart, Music2, PlayPauseGlyph, SlidersHorizontal } from './Glyphs';
import { useT } from '../i18n';
import { useWaveMotion } from '../ui/motion';
import { Artwork } from './Artwork';
import { WaveWordmark } from './WaveWordmark';
import type { Track } from '../domain/types';

/** A different visual story for each chapter, not a second interactive app. */
export function WelcomePreview({
  step,
  name,
  theme,
  largeText,
  volumeFix,
  mixEnabled = false,
  automaticLyrics,
  detailsEnabled,
  tracks = [],
  expanded = false,
}: {
  step: number;
  name: string;
  theme: 'dark' | 'light' | 'system';
  largeText: boolean;
  volumeFix: boolean;
  mixEnabled?: boolean;
  automaticLyrics: boolean;
  detailsEnabled: boolean;
  tracks?: Track[];
  expanded?: boolean;
}) {
  const t = useT();
  const animation = useWaveMotion();
  const [rotation, setRotation] = useState(0);
  useEffect(() => {
    if ((step !== 4 && step !== 6) || tracks.length < 2 || !animation.enabled) return;
    const timer = window.setInterval(() => setRotation((value) => value + 1), 4000);
    return () => window.clearInterval(timer);
  }, [step, tracks.length, animation.enabled]);
  const start = tracks.length ? rotation % tracks.length : 0;
  const featured = Array.from(
    { length: Math.min(3, tracks.length) },
    (_, index) => tracks[(start + index) % tracks.length],
  );
  const view =
    step === 0
      ? 'home'
      : step === 1
        ? 'appearance'
        : step === 2
          ? 'sound'
          : step === 3
            ? 'lyrics'
            : step === 5
              ? 'review'
              : 'library';
  const themeName = t(theme === 'light' ? 'Light' : theme === 'dark' ? 'Dark' : 'System');
  const tiles = featured.length ? featured : [null, null, null];
  return (
    <div
      className={`welcome-preview welcome-preview--${theme} welcome-preview--${view}${largeText ? ' is-large-text' : ''}`}
    >
      <div className="welcome-preview-kicker">
        <WaveWordmark variant="mark" />
        <Music2 size={18} />
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={view}
          className="welcome-preview-body"
          initial={animation.enabled ? { opacity: 0, y: 18 } : false}
          animate={{ opacity: 1, y: 0 }}
          exit={animation.enabled ? { opacity: 0, y: -12 } : { opacity: 0 }}
          transition={{ duration: animation.enabled ? 0.28 : 0 }}
        >
          {(view === 'home' || view === 'library') && (
            <>
              <p>
                {name.trim()
                  ? t('Your music, {name}', { name: name.trim() })
                  : t('Your music, your space.')}
              </p>
              <strong>{t(view === 'home' ? 'Made for you' : 'Library')}</strong>
              <div className="welcome-preview-tiles welcome-preview-library">
                {tiles.map((track, index) => (
                  <motion.div
                    className="welcome-preview-album"
                    key={track?.id ?? index}
                    layout={animation.enabled}
                  >
                    {track ? (
                      <Artwork track={track} />
                    ) : (
                      <i
                        className={`welcome-sleeve welcome-sleeve--${['one', 'two', 'three'][index]}`}
                      />
                    )}
                    <span>{track?.title ?? t('Example')}</span>
                  </motion.div>
                ))}
              </div>
              {view === 'library' && (
                <div className="welcome-preview-meta">
                  <span>
                    {featured.length ? `${tracks.length} · ${t('Songs')}` : t('Ready to listen')}
                  </span>
                  <Check size={18} />
                </div>
              )}
            </>
          )}
          {view === 'appearance' && (
            <>
              <p>
                {name.trim()
                  ? t('Your music, {name}', { name: name.trim() })
                  : t('Your music, your space.')}
              </p>
              <strong>{t('Made for you')}</strong>
              <div className="welcome-preview-tiles welcome-preview-library">
                {tiles.map((track, index) => (
                  <div className="welcome-preview-album" key={track?.id ?? index}>
                    {track ? (
                      <Artwork track={track} />
                    ) : (
                      <i
                        className={`welcome-sleeve welcome-sleeve--${['one', 'two', 'three'][index]}`}
                      />
                    )}
                    <span>{track?.title ?? t('Example')}</span>
                  </div>
                ))}
              </div>
            </>
          )}
          {view === 'sound' && (
            <>
              <p>{t('Your sound')}</p>
              <strong>{t('Mix')}</strong>
              <div
                className={`welcome-preview-levels${mixEnabled && animation.enabled ? ' is-demonstrating' : mixEnabled ? ' is-preview' : ''}`}
              >
                {Array.from({ length: 13 }, (_, index) => (
                  <i key={index} />
                ))}
              </div>
              <div
                className={`welcome-preview-mix${mixEnabled && animation.enabled ? ' is-demonstrating' : mixEnabled ? ' is-preview' : ''}`}
              >
                <span />
                <span />
              </div>
              <div className="welcome-preview-row">
                <span>{t('Mix')}</span>
                <i className={mixEnabled ? 'is-on' : ''} />
              </div>
              <div className="welcome-preview-row">
                <SlidersHorizontal size={18} />
                <span>{t('Fix volume')}</span>
                <i className={volumeFix ? 'is-on' : ''} />
              </div>
            </>
          )}
          {view === 'review' && (
            <>
              <p>{t('Your choices')}</p>
              <strong>{t('Review choices')}</strong>
              {[
                [t('Theme'), themeName],
                [t('Mix'), t(mixEnabled ? 'On' : 'Off')],
                [t('Fix volume'), t(volumeFix ? 'On' : 'Off')],
                [t('Find lyrics automatically'), t(automaticLyrics ? 'On' : 'Off')],
              ].map(([label, value]) => (
                <div className="welcome-preview-meta" key={label}>
                  <span>{label}</span>
                  <b>{value}</b>
                </div>
              ))}
            </>
          )}
        </motion.div>
      </AnimatePresence>
      <motion.div
        layout={animation.enabled}
        transition={animation.cinematic}
        className={`welcome-preview-player${view === 'lyrics' ? ' welcome-demo-player' : expanded ? ' is-expanded' : ''}`}
        aria-label={view === 'lyrics' ? t('Example player') : undefined}
      >
        {view === 'lyrics' && <p className="welcome-demo-example">{t('Example')}</p>}
        <motion.span layout={animation.enabled} className="welcome-preview-cover">
          {view !== 'lyrics' && featured[0] ? (
            <Artwork track={featured[0]} />
          ) : (
            <Music2 size={view === 'lyrics' ? 35 : 20} />
          )}
        </motion.span>
        <motion.span
          layout={animation.enabled}
          className="welcome-preview-track welcome-demo-title"
        >
          {view === 'lyrics' ? (
            <strong
              className="welcome-demo-rebuild"
              key={String(detailsEnabled)}
              aria-label={t(detailsEnabled ? 'Your music' : 'Unknown title')}
            >
              {Array.from(t(detailsEnabled ? 'Your music' : 'Unknown title')).map(
                (letter, index) => (
                  <span
                    aria-hidden="true"
                    style={{ '--letter-index': index } as CSSProperties}
                    key={index}
                  >
                    {letter === ' ' ? '\u00a0' : letter}
                  </span>
                ),
              )}
            </strong>
          ) : (
            <b>{featured[0]?.title ?? t('Your music')}</b>
          )}
          <small>
            {view === 'lyrics'
              ? t(detailsEnabled ? 'Wave' : 'Unknown artist')
              : (featured[0]?.artist ?? t('Wave'))}
          </small>
        </motion.span>
        {view === 'lyrics' && (
          <div
            className={`welcome-demo-words${automaticLyrics ? ' is-on' : ''}`}
            aria-hidden="true"
          >
            <span>{t('Your music')}</span>
            <span>{t('Your moment')}</span>
            <span>{t('Your Wave')}</span>
          </div>
        )}
        {view === 'lyrics' && (
          <div className="welcome-demo-progress">
            <span />
          </div>
        )}
        {view !== 'lyrics' && <Heart size={18} />}
        <PlayPauseGlyph playing={false} size={view === 'lyrics' ? 25 : 19} />
      </motion.div>
    </div>
  );
}
