import { WaveWordmark } from './WaveWordmark';
import { motion } from 'motion/react';
import { useState } from 'react';
import { W } from '../domain/waveWordmark';
import { useWaveMotion } from '../ui/motion';
import { Albums, Heart, Home, Library, ListMusic, Remix, Search, Settings, Users } from './Glyphs';
import type { LibraryView } from '../domain/types';
import { useT } from '../i18n';
export type Page = 'home' | 'search' | 'library' | 'remix' | 'settings';
export function Navigation({
  page,
  wideRail,
  onToggleRail,
  onPage,
  onSettings,
  view,
  onView,
  counts,
}: {
  page: Page;
  wideRail: boolean;
  onToggleRail: () => void;
  onPage: (page: Page) => void;
  onSettings: () => void;
  view: LibraryView;
  onView: (view: LibraryView) => void;
  counts: { albums: number; artists: number; playlists: number; favorites: number };
}) {
  const t = useT();
  const animation = useWaveMotion();
  const [logoHover, setLogoHover] = useState(false);
  return (
    <aside className="navigation-shell">
      <button
        className="navigation-edge"
        aria-label={t(wideRail ? 'Narrow sidebar' : 'Widen sidebar')}
        aria-pressed={wideRail}
        onClick={onToggleRail}
      />
      <a
        className="brand"
        href="#main"
        aria-label={t('Wave home')}
        onPointerEnter={() => {
          if (animation.hoverEnabled) setLogoHover(true);
        }}
        onPointerLeave={() => setLogoHover(false)}
        onPointerDown={() => setLogoHover(false)}
        onClick={() => {
          setLogoHover(false);
          onPage('home');
        }}
      >
        {}
        <WaveWordmark variant="full" className="wave-wordmark wave-wordmark-full" />
        <svg
          viewBox="1.5 4.6 37 21"
          className="wave-wordmark wave-wordmark-mark"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          strokeWidth={3.8}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <motion.path
            initial={false}
            animate={{
              d:
                animation.hoverEnabled && logoHover
                  ? 'M4 15C7 15 7 15 12 15C17 15 17 15 20 15C23 15 23 15 28 15C33 15 33 15 36 15'
                  : W,
            }}
            transition={animation.wobble}
          />
        </svg>
        <span className="sr-only">{t('Wave')}</span>
      </a>
      <nav className="app-navigation" aria-label={t('Main navigation')}>
        {(
          [
            { id: 'home', name: t('Home'), icon: Home },
            { id: 'search', name: t('Search'), icon: Search },
            { id: 'library', name: t('Library'), icon: Library },
            { id: 'remix', name: t('Remix'), icon: Remix },
          ] as const
        ).map(({ id, name, icon: Icon }) => (
          <motion.button
            key={id}
            layout={animation.enabled}
            whileTap={animation.enabled ? { scale: 0.94 } : undefined}
            whileHover={animation.hoverEnabled ? { y: -1 } : undefined}
            transition={animation.lateral}
            aria-current={page === id ? 'page' : undefined}
            className={page === id ? 'selected' : ''}
            onClick={() => onPage(id)}
          >
            {page === id && (
              <motion.span
                className="navigation-selection"
                layoutId="navigation-selection"
                transition={animation.lateral}
              />
            )}
            <span className="navigation-icon">
              <Icon size={23} />
            </span>
            <span className="navigation-label">{name}</span>
          </motion.button>
        ))}
      </nav>
      <div className="rail-collection" role="group" aria-label={t('Collection shortcuts')}>
        <p>{t('Collection')}</p>
        {(
          [
            { id: 'albums', label: t('Albums'), name: t('Browse albums'), icon: Albums },
            { id: 'artists', label: t('Artists'), name: t('Browse artists'), icon: Users },
            {
              id: 'playlists',
              label: t('Playlists'),
              name: t('Browse playlists'),
              icon: ListMusic,
            },
            {
              id: 'favorites',
              label: t('Favorites'),
              name: t('Browse favorite songs'),
              icon: Heart,
            },
          ] as const
        ).map(({ id, label, name, icon: Icon }) => (
          <button
            key={id}
            aria-label={name}
            aria-pressed={page === 'library' && view === id}
            onClick={() => onView(id)}
          >
            <Icon size={19} />
            <span>{label}</span>
            <small>{counts[id]}</small>
          </button>
        ))}
      </div>
      <button className="rail-settings" onClick={() => onSettings()} aria-label={t('Settings')}>
        <Settings size={21} />
        <span>{t('Settings')}</span>
      </button>
    </aside>
  );
}
