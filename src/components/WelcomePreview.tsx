import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { Captions, Check, Heart, Music2, PlayPauseGlyph, SlidersHorizontal } from './Glyphs';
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
  wordSources,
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
  wordSources: boolean;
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
              <p>{t('Make it yours')}</p>
              <strong>{t('Appearance')}</strong>
              <div className="welcome-theme-samples">
                <span />
                <span />
                <span />
              </div>
              <div className="welcome-preview-meta">
                <span>{t('Theme')}</span>
                <b>{themeName}</b>
              </div>
              <div className="welcome-preview-row">
                <span>{t('Larger text')}</span>
                <i className={largeText ? 'is-on' : ''} />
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
          {view === 'lyrics' && (
            <>
              <p>
                <Captions size={16} /> {t('Lyrics')}
              </p>
              <strong>{t('Follow every word')}</strong>
              <div
                className={`welcome-preview-lyrics${automaticLyrics ? ' is-on' : ''}${wordSources ? ' is-expanded' : ''}`}
              >
                <span />
                <span />
                <span />
              </div>
              <div className="welcome-preview-row">
                <span>{t('Find lyrics automatically')}</span>
                <i className={automaticLyrics ? 'is-on' : ''} />
              </div>
              <div className="welcome-preview-row">
                <span>{t('Try more lyrics sources')}</span>
                <i className={wordSources ? 'is-on' : ''} />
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
        transition={{ duration: animation.enabled ? 0.48 : 0 }}
        className={`welcome-preview-player${expanded ? ' is-expanded' : ''}`}
      >
        <motion.span layout={animation.enabled} className="welcome-preview-cover">
          {featured[0] ? <Artwork track={featured[0]} /> : <Music2 size={20} />}
        </motion.span>
        <span className="welcome-preview-track">
          <b>{featured[0]?.title ?? t('Your music')}</b>
          <small>{featured[0]?.artist ?? t('Wave')}</small>
        </span>
        <Heart size={18} />
        <PlayPauseGlyph playing={false} size={19} />
      </motion.div>
    </div>
  );
}
