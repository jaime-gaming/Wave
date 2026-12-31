import { albumDisplay } from './domain/albumNames';
import technicalVersions from '../platform-versions.json';
import { captureRailParts, type RailBoxes } from './ui/railMorph';
import { ArtistCredits } from './components/ArtistCredits';
import { useLibraryClips } from './hooks/useLibraryClips';
import { ShareClipDialog } from './components/ShareClipDialog';
import { useMobileClipSharing } from './ui/clipPlatform';
import { WaveSelect } from './components/WaveSelect';
import { dailyMixPlaylistName } from './domain/dailyMixes';
import { remixPlaylistName } from './domain/remixPlaylist';
import { greetingFor, greetingGroup } from './domain/greetings';
import { inferListeningMood } from './domain/mood';
import { cachedAnalysis } from './audio/mixAnalysis';
import { useArtistPhotos } from './hooks/useArtistPhotos';
import { SurfaceLoading } from './components/SurfaceLoading';
import { VolumeSettings } from './components/VolumeSettings';
import { MaterialSwitch } from './components/MaterialSwitch';
import { useVolumeFix } from './hooks/useVolumeFix';
import { LocalFeedback } from './components/LocalFeedback';
import { FEEDBACK_KEY } from './ui/localFeedback';
import { PlatformLinks } from './components/PlatformLinks';
import { formatAppRoute, parseAppRoute, usePageRoute } from './hooks/usePageRoute';
import { useWakeLock } from './hooks/useWakeLock';
import { DailyMixPage, type MixSelection } from './components/DailyMixPage';
import { SettingsPage, type SettingsSection } from './components/SettingsPage';
import { ImportReportDialog } from './components/ImportReportDialog';
import { LocalMetadataReview } from './components/LocalMetadataReview';
import { useOnline, useOnlineFeatures, setOnlineFeatures } from './ui/network';
import { headingAtDock } from './ui/scrollHeading';
import {
  detailsEnabled,
  setDetailsEnabled,
  useCatalogueDetails,
} from './hooks/useCatalogueDetails';
import { ContextMenu, type ContextAction } from './components/ContextMenu';
import { MusicLighting } from './components/MusicLighting';
import { QueuePanel } from './components/QueuePanel';
import { useInteractionRipples } from './hooks/useInteractionRipples';
import { StartupAnimation } from './components/StartupAnimation';
import { WelcomeSetup } from './components/WelcomeSetup';
import { useMusicEnergy } from './hooks/useMusicEnergy';
import { SearchPage } from './components/SearchPage';
import { useListeningHistory } from './hooks/useListeningHistory';
import { LibraryMaintenance } from './components/LibraryMaintenance';
import { useAutomaticLyrics } from './hooks/useAutomaticLyrics';
import { StorageSettings } from './components/StorageSettings';
import { useCustomizations } from './hooks/useCustomizations';
import { ArtistEditor } from './components/ArtistEditor';
import { orderedTracks } from './domain/order';
import type { ArtistProfile } from './domain/types';
import { LibrarySurface } from './components/LibrarySurface';
import { HomePage } from './components/HomePage';
import { HomeGreeting } from './components/HomeGreeting';
import { Artists, ArtistHeader } from './components/Artists';
import {
  albumKey,
  artistCredits,
  artistCaseKey,
  collectAlbums,
  collectArtists,
  primaryArtist,
} from './domain/collections';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { MotionPreference, useWaveMotion } from './ui/motion';
import { useI18n } from './i18n';
import { languages } from './i18n/dictionary';
import { usePlaylists } from './hooks/usePlaylists';
import { PlaylistCollection, PlaylistHeader } from './components/PlaylistCollection';
import { PlaylistDialog, AddSongsDialog, AddToPlaylistDialog } from './components/PlaylistDialog';
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Music2,
  Albums,
  ListPlus,
  Users,
  ArrowLeft,
  ArrowUpRight,
  Check,
  FolderOpen,
  ListMusic,
  Heart,
  Pencil,
  ArrowUp,
  ArrowDown,
  Film,
  Scissors,
  Trash2,
  Play,
  Pause,
  SkipForward,
  Plus,
  Settings,
  Shuffle,
  SlidersHorizontal,
  ShieldCheck,
  WifiOff,
  X,
} from './components/Glyphs';
import { useLibrary } from './hooks/useLibrary';
import { useAppPalette } from './hooks/useAppPalette';
import { useArtworkColor } from './hooks/useArtworkColor';
import { usePlaylistVisual } from './hooks/usePlaylistVisual';
import { isYouTubeTrack } from './domain/youtubeTrack';
import { PlaylistSongs } from './components/PlaylistSongs';
import { AlbumHeader } from './components/AlbumHeader';
import { usePlayer } from './hooks/usePlayer';

const DevicesPage = lazy(() =>
  import('./components/DevicesPage').then((module) => ({ default: module.DevicesPage })),
);
const RemixPage = lazy(() =>
  import('./components/RemixPage').then((module) => ({ default: module.RemixPage })),
);
const MigrationSheet = lazy(() =>
  import('./components/MigrationSheet').then((module) => ({ default: module.MigrationSheet })),
);
const LyricsEditor = lazy(() =>
  import('./components/LyricsEditor').then((module) => ({ default: module.LyricsEditor })),
);
const TrackEditor = lazy(() =>
  import('./components/TrackEditor').then((module) => ({ default: module.TrackEditor })),
);
import { Artwork } from './components/Artwork';
import { LibraryContent } from './components/LibraryContent';
import { Navigation, type Page } from './components/Navigation';
import { Modal } from './components/Modal';
import { PlayerBar } from './components/PlayerBar';
import { getClip, loadClips, removeClip } from './domain/videoClips';
import { AddMusicDialog } from './components/AddMusicDialog';
import { AddMusicMenu } from './components/AddMusicMenu';
import { extendedLyricsEnabled, setExtendedLyrics } from './services/lyricsExtra';
import { AUDIO_ACCEPT } from './data/import';
import { shuffleQueue } from './domain/player';
import { filterTracks, type LibraryView, type Track } from './domain/types';

type Theme = 'dark' | 'light' | 'system';
function readFlag(key: string, fallback = false): boolean {
  try {
    const value = localStorage.getItem(key);
    return value === null ? fallback : value === 'true';
  } catch {
    return fallback;
  }
}
function readTheme(): Theme {
  try {
    const saved = localStorage.getItem('wave-theme');
    return saved === 'light' || saved === 'system' ? saved : 'dark';
  } catch {
    return 'dark';
  }
}

export default function App() {
  const [animations, setAnimations] = useState(() => readFlag('wave-animations-enabled', true));
  return (
    <MotionConfig reducedMotion={animations ? 'user' : 'always'}>
      <MotionPreference.Provider value={animations}>
        <WaveApp animations={animations} onAnimations={setAnimations} />
      </MotionPreference.Provider>
    </MotionConfig>
  );
}

function WaveApp({
  animations,
  onAnimations,
}: {
  animations: boolean;
  onAnimations: (value: boolean) => void;
}) {
  const { t, choice: languageChoice, setChoice: setLanguageChoice } = useI18n();
  const [greetingSeed] = useState(Math.random);
  const [greetingNow, setGreetingNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setGreetingNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const library = useLibrary();
  const [automaticLyrics, setAutomaticLyrics] = useState(
    () => readFlag('wave-lyrics-consent-v1') && readFlag('wave-auto-lyrics'),
  );
  const [artworkColors, setArtworkColors] = useState(() => readFlag('wave-artwork-colors', true));
  useEffect(() => {
    try {
      localStorage.setItem('wave-artwork-colors', String(artworkColors));
    } catch {}
  }, [artworkColors]);
  const [volumeFixEnabled, setVolumeFixEnabled] = useState(() => readFlag('wave-fix-volume'));
  useEffect(() => {
    try {
      localStorage.setItem('wave-fix-volume', String(volumeFixEnabled));
    } catch {}
  }, [volumeFixEnabled]);
  const [videoClip, setVideoClip] = useState(() => readFlag('wave-video-clip'));
  const [importReportShown, setImportReportShown] = useState(() =>
    readFlag('wave-import-report', true),
  );
  useEffect(() => {
    try {
      localStorage.setItem('wave-import-report', String(importReportShown));
    } catch {}
  }, [importReportShown]);
  const [wordSources, setWordSources] = useState(() => automaticLyrics && extendedLyricsEnabled());
  const changeAutomaticLyrics = useCallback((next: boolean) => {
    setAutomaticLyrics(next);
    if (!next) {
      setWordSources(false);
      setExtendedLyrics(false);
    } else {
      try {
        localStorage.setItem('wave-lyrics-consent-v1', 'true');
      } catch {}
    }
  }, []);
  useEffect(() => {
    if (!automaticLyrics) setExtendedLyrics(false);
  }, [automaticLyrics]);
  useEffect(() => {
    try {
      localStorage.setItem('wave-video-clip', String(videoClip));
    } catch {}
  }, [videoClip]);
  useEffect(() => {
    try {
      localStorage.setItem('wave-auto-lyrics', String(automaticLyrics));
    } catch {}
  }, [automaticLyrics]);
  const collections = usePlaylists();
  const customizations = useCustomizations();
  const artistPhotos = useMemo(() => {
    const photos = new Map<string, string | undefined>();
    for (const profile of customizations.artists) {
      const key = artistCaseKey(profile.name);
      if (!photos.get(key) && profile.artwork) photos.set(key, profile.artwork);
    }
    for (const artist of collectArtists(library.tracks)) {
      photos.set(artist.name, photos.get(artistCaseKey(artist.name)));
    }
    return photos;
  }, [customizations.artists, library.tracks]);
  const [editingArtist, setEditingArtist] = useState<ArtistProfile | null>(null);
  const [editingLyrics, setEditingLyrics] = useState<Track | null>(null);
  const [addingQueue, setAddingQueue] = useState(false);
  const animation = useWaveMotion();
  useInteractionRipples();

  const silenceAction = library.silence;
  const silenceStore = useMemo(
    () => ({
      record: (id: string, bounds: { start: number; end: number }) =>
        void silenceAction(id, 'record', bounds),
      trim: (id: string, bounds: { start: number; end: number }) =>
        void silenceAction(id, 'trim', bounds),
      keep: (id: string) => void silenceAction(id, 'keep'),
    }),
    [silenceAction],
  );
  const automaticOnline = useOnlineFeatures();
  const changeAutomaticOnline = setOnlineFeatures;
  const [moodEnabled, setMoodEnabled] = useState(() => readFlag('wave-mood-enabled', true));
  const [feedbackEnabled, setFeedbackEnabled] = useState(() => {
    try {
      return !JSON.parse(localStorage.getItem(FEEDBACK_KEY) ?? 'null')?.disabled;
    } catch {
      return true;
    }
  });
  const changeMood = (enabled: boolean) => {
    setMoodEnabled(enabled);
    try {
      localStorage.setItem('wave-mood-enabled', String(enabled));
    } catch {}
  };
  const changeFeedback = (enabled: boolean) => {
    setFeedbackEnabled(enabled);
    try {
      const now = Date.now();
      const saved = JSON.parse(localStorage.getItem(FEEDBACK_KEY) ?? 'null') ?? {
        firstSeen: now,
        nextAt: now + 3 * 86400000,
        uses: 0,
        ratings: [],
      };
      localStorage.setItem(FEEDBACK_KEY, JSON.stringify({ ...saved, disabled: !enabled }));
    } catch {}
  };
  const player = usePlayer(
    library.tracks,
    !library.loading,
    silenceStore,
    volumeFixEnabled,
    moodEnabled,
  );
  const volumeStatus = useVolumeFix(
    library.tracks,
    volumeFixEnabled,
    library.loading || !!library.progress,
    library.applyVolumeFix,
    player.current?.id,
  );
  useAppPalette(
    player.state.playing ? player.current?.artwork : undefined,
    player.state.playing ? player.blend : null,
    !player.state.playing,
    artworkColors,
  );
  useMusicEnergy(player);
  const lookup = useAutomaticLyrics(
    library.tracks,
    automaticLyrics && automaticOnline,
    library.loading || !!library.progress || !!editingLyrics,
    library.acceptLyrics,
    player.current?.id,
    wordSources,
  );
  const acceptDuration = library.acceptDuration;
  const decodedDuration = player.duration,
    currentDuration = player.current?.duration,
    currentId = player.current?.id;
  useEffect(() => {
    if (
      currentId &&
      player.durationTrackId === currentId &&
      Number.isFinite(decodedDuration) &&
      decodedDuration > 0 &&
      Math.abs((currentDuration ?? 0) - decodedDuration) > 0.25
    )
      void acceptDuration(currentId, decodedDuration);
  }, [decodedDuration, currentDuration, currentId, player.durationTrackId, acceptDuration]);
  const { dispatch } = player;

  useWakeLock(player.state.playing && !!player.current);

  const [pairLink] = useState(() =>
    /(?:#|&|\?)wave-pair(?:-code)?=/u.test(location.hash + location.search),
  );
  const [initialRoute] = useState(() => parseAppRoute(location.pathname, location.search));
  const [page, setPage, pageDirection] = usePageRoute(pairLink);
  const [dailySelection, setDailySelection] = useState<MixSelection | null>(null);
  const [view, setView] = useState<LibraryView>(() => initialRoute.view ?? 'songs');
  const [query, setQuery] = useState(() => initialRoute.query ?? '');
  const [sort, setSort] = useState(() =>
    initialRoute.playlistId
      ? 'playlist'
      : initialRoute.view === 'albums' && initialRoute.group
        ? 'album'
        : 'recent',
  );
  const [group, setGroup] = useState<string | null>(() => initialRoute.group ?? null);
  const [queueOpen, setQueueOpen] = useState(() => initialRoute.overlay === 'queue');

  const listening = useListeningHistory({
    track: player.current,
    playing: player.state.playing && !player.buffering,
    duration: player.duration,
    readTime: player.readTime,
    tracks: library.tracks,
    repeatSerial: player.repeatSerial,
  });
  const greetingTrack = player.current;
  const greetingPlaying = player.state.playing;
  const greeting = useMemo(() => {
    const recent = listening.moodSignals.filter(
      (signal) =>
        signal.at !== undefined &&
        signal.at <= greetingNow &&
        greetingNow - signal.at <= 90 * 60_000,
    );
    const mood =
      moodEnabled && greetingPlaying && recent.some((signal) => signal.seconds >= 25)
        ? inferListeningMood(
            library.tracks,
            [],
            greetingTrack,
            (track) => cachedAnalysis(track.blob),
            recent,
            greetingNow,
          )
        : undefined;
    return greetingFor(
      greetingGroup({
        now: greetingNow,
        signals: moodEnabled ? listening.moodSignals : [],
        mood,
        playing: greetingPlaying,
      }),
      greetingSeed,
    );
  }, [
    moodEnabled,
    greetingNow,
    greetingSeed,
    library.tracks,
    listening.moodSignals,
    greetingTrack,
    greetingPlaying,
  ]);
  const setPlayerMoodSignals = player.setMoodSignals;
  useEffect(() => {
    setPlayerMoodSignals(moodEnabled ? listening.moodSignals : []);
  }, [setPlayerMoodSignals, listening.moodSignals, moodEnabled]);
  const [playerOpen, setPlayerOpen] = useState(() => initialRoute.overlay === 'current');
  const playerOpener = useRef<HTMLElement | null>(null);
  const settingsPrevious = useRef<Page>('home');
  const [settingsSection, setSettingsSection] = useState<SettingsSection | null>(
    () => initialRoute.settingsSection ?? (pairLink ? 'devices' : null),
  );
  const [wideRail, setWideRail] = useState(false);
  const railPlayerFrom = useRef<RailBoxes | null>(null);
  const takeRailPlayerFrom = useCallback(() => {
    const from = railPlayerFrom.current;
    railPlayerFrom.current = null;
    return from;
  }, []);
  const closeWideRail = () => {
    if (wideRail) railPlayerFrom.current = captureRailParts();
    setWideRail(false);
  };
  const [compactRailViewport, setCompactRailViewport] = useState(
    () => window.matchMedia('(min-width: 701px) and (max-width: 1099px)').matches,
  );
  useEffect(() => {
    const media = window.matchMedia('(min-width: 701px) and (max-width: 1099px)');
    const update = () => setCompactRailViewport(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  const settingsOpener = useRef<HTMLElement | null>(null);
  const openSettings = (section?: SettingsSection | null) => {
    const nextSection = typeof section === 'string' ? section : null;
    if (page !== 'settings') settingsPrevious.current = page;
    settingsOpener.current = document.activeElement as HTMLElement;
    setSettingsSection(nextSection);
    setPage('settings');
  };
  const closeSettings = () => {
    setPage(settingsPrevious.current);

    setSettingsSection(null);
    // Focus can only land once the exiting settings view stops marking the
    // surrounding chrome inert. Re-assert for a few frames instead of focusing
    // a single time and leaving focus on <body>.
    const restore = (): HTMLElement | null => {
      const original = settingsOpener.current;
      if (original?.isConnected && !original.closest('[inert], [aria-hidden="true"]')) {
        original.focus({ preventScroll: true });
        return original;
      }
      const fallback = [
        ...document.querySelectorAll<HTMLButtonElement>(
          '.section-scroll-dock__actions button, .header-actions .settings-button',
        ),
      ].find(
        (button) =>
          button.getAttribute('aria-label') === t('Open settings') &&
          !button.closest('[inert], [aria-hidden="true"]') &&
          button.getClientRects().length,
      );
      if (fallback) {
        fallback.focus({ preventScroll: true });
        return fallback;
      }
      return null;
    };
    const isSettingsOpener = (active: Element | null) =>
      active != null &&
      active.getAttribute('aria-label') === t('Open settings') &&
      active.closest('.header-actions, .section-scroll-dock__actions') != null &&
      !active.closest('[inert], [aria-hidden="true"]');
    restore();
    // The settings exit can turn the header inert for a moment, and browsers
    // drop focus to <body> when that happens. Keep re-asserting for a short
    // window until the transition settles with focus on the opener again.
    const deadline = performance.now() + 700;
    const tick = () => {
      if (performance.now() > deadline) return;
      if (!isSettingsOpener(document.activeElement)) restore();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };
  const [removeTarget, setRemoveTarget] = useState<Track | null>(null);
  const [removing, setRemoving] = useState(false);
  const [context, setContext] = useState<{
    x: number;
    y: number;
    trackId?: string;
    playlistId?: string;
    albumId?: string;
    artistName?: string;
    inQueue?: boolean;
    inPlaylist?: boolean;
    opener?: HTMLElement;
  } | null>(null);
  const [trackOptions, setTrackOptions] = useState<Track | null>(null);
  const mobileClipSharing = useMobileClipSharing();
  const [shareClipTrack, setShareClipTrack] = useState<Track | null>(null);
  const clipsForOptions = useMemo(() => (trackOptions ? loadClips() : {}), [trackOptions]);
  const [editorEnabled, setEditorEnabled] = useState(() => readFlag('wave-editor-enabled'));

  const [detailsOn, setDetailsOn] = useState(() => detailsEnabled());
  const [libraryClips, setLibraryClips] = useState(() => readFlag('wave-library-clips-consent-v1'));
  const [contrastCatalogues, setContrastCatalogues] = useState(() =>
    readFlag('wave-catalogue-contrast-consent-v1'),
  );
  useEffect(() => {
    try {
      localStorage.setItem('wave-catalogue-contrast-consent-v1', String(contrastCatalogues));
    } catch {}
  }, [contrastCatalogues]);
  const [verifyLibraryRoles, setVerifyLibraryRoles] = useState(() =>
    readFlag('wave-library-role-check-consent-v1'),
  );
  useEffect(() => {
    try {
      localStorage.setItem('wave-library-role-check-consent-v1', String(verifyLibraryRoles));
    } catch {}
  }, [verifyLibraryRoles]);
  useEffect(() => {
    try {
      localStorage.setItem('wave-library-clips-consent-v1', String(libraryClips));
    } catch {}
  }, [libraryClips]);
  const toggleDetails = useCallback((next: boolean) => {
    setDetailsEnabled(next);
    setDetailsOn(next);
  }, []);
  const online = useOnline();
  useLibraryClips(library.tracks, detailsOn && libraryClips && automaticOnline, online);
  const artistPhotoSearch = useArtistPhotos(
    library.tracks,
    customizations.artists,
    customizations.fillArtistPhoto,
  );
  const {
    find: findArtistPhotos,
    cancelAutomatic: cancelArtistPhotos,
    searching: searchingArtistPhotos,
  } = artistPhotoSearch;
  useEffect(() => {
    if (!detailsOn || !online || !automaticOnline) {
      cancelArtistPhotos();
      return;
    }
    if (searchingArtistPhotos) return;
    const timer = window.setTimeout(() => void findArtistPhotos(true), 1200);
    return () => window.clearTimeout(timer);
  }, [
    detailsOn,
    online,
    automaticOnline,
    cancelArtistPhotos,
    findArtistPhotos,
    searchingArtistPhotos,
  ]);
  const catalogue = useCatalogueDetails({
    tracks: library.tracks,
    onUpdate: library.applyDetails,
    enabled: detailsOn,
    automaticEnabled: automaticOnline,
    online,
    verifyRoles: verifyLibraryRoles,
    contrastCatalogues,
  });
  const [editingTrack, setEditingTrack] = useState<Track | null>(null);
  const [playlistId, setPlaylistId] = useState<string | null>(
    () => initialRoute.playlistId ?? null,
  );

  useEffect(() => {
    const onPopState = () => {
      const parsed = parseAppRoute(location.pathname, location.search);
      setPlayerOpen(parsed.overlay === 'current');
      setQueueOpen(parsed.overlay === 'queue');
      if (parsed.page === 'library') {
        setView(parsed.view ?? 'songs');
        setGroup(parsed.group ?? null);
        setPlaylistId(parsed.playlistId ?? null);
      } else if (parsed.page === 'settings') {
        setSettingsSection(parsed.settingsSection ?? null);
      } else if (parsed.page === 'search') {
        setQuery(parsed.query ?? '');
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
  const [playlistForm, setPlaylistForm] = useState<'new' | 'edit' | null>(null);
  const [addingSongs, setAddingSongs] = useState(false);
  const [addingTrack, setAddingTrack] = useState<Track | null>(null);
  const [pendingPlaylistTrack, setPendingPlaylistTrack] = useState<Track | null>(null);
  const [deletingPlaylist, setDeletingPlaylist] = useState(false);
  const [migrationOpen, setMigrationOpen] = useState(false);
  const selectedPlaylist = collections.playlists.find((playlist) => playlist.id === playlistId);
  const [activePlaylistId, setActivePlaylistId] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem('wave-playing-playlist');
    } catch {
      return null;
    }
  });
  const setPlaybackSource = useCallback((id: string | null) => {
    setActivePlaylistId(id);
    try {
      if (id) sessionStorage.setItem('wave-playing-playlist', id);
      else sessionStorage.removeItem('wave-playing-playlist');
    } catch {}
  }, []);
  const playTrack = player.play;
  const playFrom = useCallback(
    (tracks: Track[], id: string, playlist?: string) => {
      const track = tracks.find((item) => item.id === id);
      if (track && (online || !isYouTubeTrack(track))) setPlaybackSource(playlist ?? null);
      playTrack(tracks, id);
    },
    [online, playTrack, setPlaybackSource],
  );
  const playGeneral = useCallback(
    (tracks: Track[], id: string) => playFrom(tracks, id),
    [playFrom],
  );
  const playingPlaylistId =
    player.current &&
    collections.playlists
      .find((list) => list.id === activePlaylistId)
      ?.trackIds.includes(player.current.id)
      ? activePlaylistId
      : null;
  const selectedPlaylistVisual = usePlaylistVisual(selectedPlaylist, library.tracks);
  const selectedCustomPalette = useArtworkColor(selectedPlaylist?.artwork);
  const playlistPalette = selectedPlaylist?.artwork
    ? selectedCustomPalette
    : (selectedPlaylistVisual.palette ?? {});
  const [largeText, setLargeText] = useState(() => readFlag('wave-large-text'));
  useEffect(() => {
    document.documentElement.dataset.textSize = largeText ? 'large' : 'standard';
    try {
      localStorage.setItem('wave-large-text', String(largeText));
    } catch {}
  }, [largeText]);
  const [theme, setTheme] = useState<Theme>(readTheme);
  const [listenerName, setListenerName] = useState(() => {
    try {
      return (localStorage.getItem('wave-listener-name') ?? '').slice(0, 40);
    } catch {
      return '';
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem('wave-listener-name', listenerName.trim());
    } catch {}
  }, [listenerName]);
  const [startupDone, setStartupDone] = useState(false);
  const [setupActive, setSetupActive] = useState(false);
  const routeSyncReady = useRef(false);
  useEffect(() => {
    if (pairLink && page === 'settings') return;
    const overlay = playerOpen ? 'current' : queueOpen ? 'queue' : undefined;
    const nextUrl = formatAppRoute({
      page,
      overlay,
      view,
      group,
      playlistId,
      settingsSection,
      query,
    });
    const currentUrl = location.pathname + location.search;
    if (!routeSyncReady.current) {
      routeSyncReady.current = true;
      if (currentUrl !== nextUrl) {
        history.replaceState(null, '', nextUrl + location.hash);
      }
      return;
    }
    if (currentUrl !== nextUrl) {
      const isOverlayToggle =
        nextUrl.endsWith('/Current') ||
        nextUrl.endsWith('/Queue') ||
        location.pathname.endsWith('/Current') ||
        location.pathname.endsWith('/Queue');
      if (isOverlayToggle) {
        history.pushState(null, '', nextUrl + location.hash);
      } else {
        history.replaceState(null, '', nextUrl + location.hash);
      }
    }
  }, [page, view, group, playlistId, settingsSection, query, playerOpen, queueOpen, pairLink]);
  const [setupLeaving, setSetupLeaving] = useState(false);
  // Which onboarding option produced the library message, so the status can
  // render fused to that option instead of as a separate surface.
  const [setupMessageSource, setSetupMessageSource] = useState<
    'files' | 'folder' | 'youtube' | null
  >(null);
  const setupFocusPending = useRef(false);
  const [setupChecked, setSetupChecked] = useState(false);
  useEffect(() => {
    if (!startupDone || library.loading || setupChecked) return;
    const timer = window.setTimeout(() => {
      setSetupChecked(true);
      if (
        !library.error &&
        !readFlag('wave-welcome-done') &&
        (!library.tracks.length || readFlag('wave-welcome-started'))
      ) {
        try {
          localStorage.setItem('wave-welcome-started', 'true');
        } catch {}
        setSetupActive(true);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [startupDone, library.loading, library.error, library.tracks.length, setupChecked]);
  const finishSetup = () => {
    try {
      localStorage.setItem('wave-welcome-done', 'true');
      localStorage.removeItem('wave-welcome-started');
      localStorage.removeItem('wave-welcome-step');
    } catch {}
    setupFocusPending.current = true;
    if (!animation.enabled) {
      setSetupActive(false);
      return;
    }
    setSetupLeaving(true);
  };

  const [dragging, setDragging] = useState(false);
  const [noticeVisible, setNoticeVisible] = useState(true);
  const input = useRef<HTMLInputElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const categoryStrip = useRef<HTMLDivElement>(null);
  const workspaceRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (setupActive || !setupFocusPending.current) return;
    setupFocusPending.current = false;
    const timer = window.setTimeout(() => workspaceRef.current?.focus({ preventScroll: true }), 0);
    return () => window.clearTimeout(timer);
  }, [setupActive]);
  const headerRef = useRef<HTMLElement>(null);
  const dragDepth = useRef(0);
  const [bannerCovered, setBannerCovered] = useState(false);
  const [scrolledHeading, setScrolledHeading] = useState('');

  useEffect(() => {
    const workspace = workspaceRef.current;
    if (!workspace) return;
    let raf = 0;
    const apply = () => {
      raf = 0;
      const bannerHeight = Math.max(88, headerRef.current?.offsetHeight ?? 124);
      const surface = workspace.querySelector<HTMLElement>(':scope > .library-surface');
      const surfaceTop = surface?.getBoundingClientRect().top;
      const visibleBannerPx =
        surfaceTop !== undefined
          ? Math.max(0, surfaceTop)
          : Math.max(0, bannerHeight - window.scrollY);
      const progress = Math.max(0, Math.min(1, 1 - visibleBannerPx / bannerHeight));

      const covered = visibleBannerPx <= 0;
      workspace.style.setProperty('--banner-cover', progress.toFixed(3));
      workspace.dataset.bannerCovered = covered ? 'true' : 'false';
      setBannerCovered((prev) => (prev === covered ? prev : covered));

      const headings = Array.from(
        workspace.querySelectorAll<HTMLElement>(
          '.library-surface section > .section-heading h2, .library-surface .remix-head h2, .library-surface .remix-section h3, .library-surface .settings-page > h2',
        ),
      ).filter((el) => el.offsetParent !== null && Boolean(el.textContent?.trim()));

      const dock = workspace.querySelector<HTMLElement>('.section-scroll-dock__bar');
      const threshold = (dock?.offsetHeight ?? 64) - 6;
      const activeText = headingAtDock(
        headings
          .filter((heading) => !heading.closest('[inert], [aria-hidden="true"]'))
          .map((heading) => ({
            top: heading.getBoundingClientRect().top,
            text:
              Array.from(heading.childNodes)
                .filter((node) => node.nodeType === Node.TEXT_NODE)
                .map((node) => node.textContent ?? '')
                .join('')
                .trim() ||
              heading.textContent ||
              '',
          })),
        threshold,
      );
      setScrolledHeading((prev) => (prev === activeText ? prev : activeText));
    };
    const onScroll = () => {
      if (!raf) raf = window.requestAnimationFrame(apply);
    };
    const observer = new MutationObserver(onScroll);
    observer.observe(workspace, { childList: true, subtree: true });
    apply();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      observer.disconnect();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [
    page,
    view,
    group,
    playlistId,
    dailySelection,
    settingsSection,
    setupActive,
    setupChecked,
    startupDone,
    library.loading,
  ]);

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: light)');
    const update = () => {
      document.documentElement.dataset.theme =
        theme === 'system' ? (media.matches ? 'light' : 'dark') : theme;
    };
    update();
    media.addEventListener('change', update);
    try {
      localStorage.setItem('wave-theme', theme);
    } catch {}
    return () => media.removeEventListener('change', update);
  }, [theme]);

  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return;
      if ((event.ctrlKey || event.metaKey) && event.key === 'k') {
        event.preventDefault();
        setPage('search');
        setPlaylistId(null);
        setView('songs');
        setGroup(null);
        searchInput.current?.focus();
        return;
      }
      const target = event.target as HTMLElement;
      if (
        ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(target.tagName) ||
        target.isContentEditable
      )
        return;
      if (event.code === 'Space') {
        event.preventDefault();
        dispatch({ type: 'toggle' });
      }
    };
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }, [dispatch, setPage]);

  useEffect(() => {
    if (page === 'search') searchInput.current?.focus();
  }, [page]);

  useEffect(() => {
    const centerSelection = () => {
      const strip = categoryStrip.current;
      const selected = strip?.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
      if (!strip || !selected || strip.scrollWidth <= strip.clientWidth) return;
      const left =
        strip.scrollLeft +
        selected.getBoundingClientRect().left -
        strip.getBoundingClientRect().left;
      strip.scrollTo({
        left: left - (strip.clientWidth - selected.offsetWidth) / 2,
        behavior: animation.enabled ? 'smooth' : 'auto',
      });
    };
    centerSelection();
    window.addEventListener('resize', centerSelection);
    return () => window.removeEventListener('resize', centerSelection);
  }, [view, page, animation.enabled]);

  useEffect(() => {
    document.documentElement.dataset.motion = animations ? 'full' : 'reduced';
    try {
      localStorage.setItem('wave-editor-enabled', String(editorEnabled));
      localStorage.setItem('wave-animations-enabled', String(animations));
    } catch {}
  }, [editorEnabled, animations]);

  const visible = useMemo(() => {
    const byId = selectedPlaylist
      ? new Map(library.tracks.map((track) => [track.id, track]))
      : null;
    const ordered = selectedPlaylist
      ? selectedPlaylist.trackIds.flatMap((id) => byId?.get(id) ?? [])
      : library.tracks;
    let tracks = filterTracks(ordered, query);
    if (view === 'favorites') tracks = tracks.filter((track) => track.favorite);
    if (group)
      tracks = tracks.filter((track) =>
        view === 'artists'
          ? artistCredits(track.artist).some((name) => artistCaseKey(name) === artistCaseKey(group))
          : albumKey(track) === group,
      );
    if (selectedPlaylist && sort === 'playlist') return tracks;
    if (view === 'albums' && group && sort === 'album')
      return orderedTracks(
        tracks,
        customizations.albums.find((order) => order.id === group)?.trackIds,
      );
    return [...tracks].sort((a, b) =>
      sort === 'title'
        ? a.title.localeCompare(b.title)
        : sort === 'artist'
          ? a.artist.localeCompare(b.artist) || a.title.localeCompare(b.title)
          : b.addedAt - a.addedAt,
    );
  }, [library.tracks, query, view, group, sort, selectedPlaylist, customizations.albums]);
  const albums = useMemo(() => collectAlbums(library.tracks), [library.tracks]);
  const artists = useMemo(() => collectArtists(library.tracks), [library.tracks]);
  const selectedArtist =
    group && view === 'artists'
      ? (artists.find((artist) => artistCaseKey(artist.name) === artistCaseKey(group)) ?? {
          name: group,
          tracks: [],
          albums: [],
          duration: 0,
        })
      : undefined;
  const favoriteCount = library.tracks.filter((track) => track.favorite).length;
  // Albums reorder in place, exactly like playlists and the queue: drag the
  // rows themselves once the album order is selected, no separate editor.
  const albumReorderGroup =
    !selectedPlaylist && view === 'albums' && group && sort === 'album' && !query && visible.length
      ? group
      : null;

  const settingsSectionLabels: Record<SettingsSection, string> = {
    appearance: t('Appearance'),
    playback: t('Playback'),
    lyrics: t('Lyrics'),
    library: t('Library'),
    devices: t('Devices'),
    privacy: t('Privacy'),
    storage: t('Storage'),
    about: t('About'),
  };
  const libraryViewLabels: Record<LibraryView, string> = {
    songs: t('Songs'),
    albums: t('Albums'),
    artists: t('Artists'),
    playlists: t('Playlists'),
    favorites: t('Favorites'),
  };
  const activeAlbum = group && view === 'albums' ? albums.find((a) => a.id === group) : undefined;
  // The album page is coloured by its cover, the same way a playlist is.
  const activeAlbumPalette = useArtworkColor(activeAlbum?.cover?.artwork);
  const activeAlbumArtist = activeAlbum ? primaryArtist(activeAlbum.artist) : undefined;
  const activeAlbumPhoto = activeAlbumArtist
    ? (artistPhotos.get(artistCaseKey(activeAlbumArtist)) ?? artistPhotos.get(activeAlbumArtist))
    : undefined;
  const dockSectionTitle =
    page === 'home'
      ? dailySelection
        ? `${t('Daily mix {number}', { number: dailySelection.number })} · ${t(dailySelection.mix.label)}`
        : t('Home')
      : page === 'search'
        ? t('Search')
        : page === 'remix'
          ? t('Remix')
          : page === 'settings'
            ? settingsSection
              ? settingsSectionLabels[settingsSection]
              : t('Settings')
            : selectedPlaylist
              ? selectedPlaylist.name
              : activeAlbum
                ? albumDisplay(activeAlbum.name).name
                : selectedArtist
                  ? selectedArtist.name
                  : libraryViewLabels[view];

  const dockCount =
    page === 'library' && !selectedPlaylist && !activeAlbum && !selectedArtist && !group
      ? {
          songs: library.tracks.length,
          albums: albums.length,
          artists: artists.length,
          playlists: collections.playlists.length,
          favorites: favoriteCount,
        }[view]
      : undefined;

  const pageSummary =
    page === 'search'
      ? t('Songs, albums and artists on this device')
      : page === 'settings'
        ? t('Playback, appearance, lyrics and storage')
        : page === 'remix'
          ? t('The songs you played this week')
          : page === 'library' && view !== 'songs'
            ? t(
                library.tracks.length === 1
                  ? '{count} song in your library'
                  : '{count} songs in your library',
                { count: library.tracks.length },
              )
            : `${t(library.tracks.length === 1 ? '{count} song' : '{count} songs', { count: library.tracks.length })} · ${t(albums.length === 1 ? '{count} album' : '{count} albums', { count: albums.length })}`;
  const busy = library.loading || !!library.progress;
  const chooseFiles = useCallback(() => input.current?.click(), []);
  const [addOpen, setAddOpen] = useState(false);
  const [addInitialMode, setAddInitialMode] = useState<'choose' | 'youtube'>('choose');

  const openAddMusic = useCallback(() => {
    setAddInitialMode('choose');
    setAddOpen(true);
  }, []);
  const [addBusy, setAddBusy] = useState(false);

  const addFromYouTube = useCallback(
    async (
      link: string,
      prefilled?: { title?: string; artist?: string; duration?: number; thumbnail?: string },
    ) => {
      if (!automaticOnline) return { ok: false, error: 'Online features are off in Privacy.' };
      setAddBusy(true);
      try {
        return await library.addYouTube(link, prefilled);
      } finally {
        setAddBusy(false);
      }
    },
    [library, automaticOnline],
  );
  const playAdded = useCallback(
    (track: Track) => {
      playGeneral([...library.tracks.filter((item) => item.id !== track.id), track], track.id);
    },
    [library.tracks, playGeneral],
  );
  const clearSearch = useCallback(() => setQuery(''), []);
  const toggleFavorite = library.toggleFavorite;
  const favoriteTrack = useCallback(
    (track: Track) => {
      void toggleFavorite(track);
      window.dispatchEvent(new CustomEvent('wave:feature-used', { detail: 'Library' }));
    },
    [toggleFavorite],
  );
  const importFiles = (files: File[]) => {
    setNoticeVisible(true);
    void library.importFiles(files);
  };
  const error = library.error || collections.error || customizations.error || player.error;
  const changeView = useCallback((next: LibraryView) => {
    setView(next);
    setGroup(null);
    setPlaylistId(null);
    setSort((current) => (current === 'playlist' || current === 'album' ? 'recent' : current));
  }, []);
  const openPlaylist = useCallback(
    (id: string) => {
      setPage('library');
      setView('playlists');
      setPlaylistId(id);
      setGroup(null);
      setQuery('');
      setSort('playlist');
    },
    [setPage],
  );
  const changePage = (next: Page) => {
    setDailySelection(null);
    setPage(next);
    setPlaylistId(null);
    setGroup(null);
    setQuery('');
    setView('songs');
    if (next === 'home') setSort('recent');
  };
  const browse = useCallback(
    (next: LibraryView) => {
      setPage('library');
      setQuery('');
      changeView(next);
    },
    [changeView, setPage],
  );
  const openAlbum = useCallback(
    (id: string) => {
      browse('albums');
      setGroup(id);
      setSort('album');
    },
    [browse],
  );
  const chooseGroup = useCallback(
    (id: string | null) => {
      setGroup(id);
      if (view === 'albums') setSort(id ? 'album' : 'recent');
    },
    [view],
  );
  const openArtist = useCallback(
    (name: string) => {
      browse('artists');
      setGroup(primaryArtist(name));
    },
    [browse],
  );
  const openPlayer = useCallback((opener: HTMLButtonElement) => {
    playerOpener.current = opener;
    setPlayerOpen(true);
  }, []);
  const shuffleCollection = useCallback(
    (tracks: Track[], playlist?: string) => {
      if (!tracks.length) return;
      const first = tracks[Math.floor(Math.random() * tracks.length)].id;
      if (!online && isYouTubeTrack(tracks.find((track) => track.id === first))) {
        playFrom(tracks, first, playlist);
        return;
      }
      const queue = shuffleQueue(
        tracks.map((track) => track.id),
        first,
      );
      playFrom(tracks, first, playlist);
      dispatch({ type: 'shuffle', queue });
    },
    [dispatch, online, playFrom],
  );
  const playAlbumTrack = useCallback((track: Track) => openAlbum(albumKey(track)), [openAlbum]);
  const createPlaylist = useCallback(() => setPlaylistForm('new'), []);
  const saveMigrated = useCallback(
    async (name: string, trackIds: string[]) => {
      const saved = await collections.create(
        {
          name,
          description: t('Brought over from another app.'),
        },
        trackIds,
      );
      if (!saved) return false;
      setView('playlists');
      setPlaylistId(saved.id);
      return true;
    },
    [collections, t],
  );
  const playShuffle = () => shuffleCollection(visible, selectedPlaylist?.id);

  const contextTrack = context?.trackId
    ? library.tracks.find((track) => track.id === context.trackId)
    : undefined;
  const contextPlaylist = context?.playlistId
    ? collections.playlists.find((list) => list.id === context.playlistId)
    : undefined;
  const contextAlbum = context?.albumId
    ? albums.find((album) => album.id === context.albumId)
    : undefined;
  const contextArtist = context?.artistName
    ? artists.find((artist) => artistCaseKey(artist.name) === artistCaseKey(context.artistName!))
    : undefined;
  const contextPlaylistTracks =
    contextPlaylist?.trackIds.flatMap(
      (id) => library.tracks.find((track) => track.id === id) ?? [],
    ) ?? [];
  const contextActions: ContextAction[] = contextTrack
    ? [
        {
          label: t('Play song'),
          icon: <Play size={18} />,
          run: () =>
            playFrom(
              player.state.queue.includes(contextTrack.id)
                ? player.state.queue
                    .map((id) => library.tracks.find((t) => t.id === id))
                    .filter((t): t is Track => !!t)
                : visible.some((t) => t.id === contextTrack.id)
                  ? visible
                  : [contextTrack],
              contextTrack.id,
              context?.inPlaylist && selectedPlaylist?.trackIds.includes(contextTrack.id)
                ? selectedPlaylist.id
                : undefined,
            ),
        },
        {
          label: player.state.queue.includes(contextTrack.id)
            ? t('Already in queue')
            : t('Add to queue'),
          icon: <Plus size={18} />,
          disabled: player.state.queue.includes(contextTrack.id),
          run: () => player.enqueue([contextTrack.id]),
        },
        {
          label: contextTrack.favorite ? t('Remove from favorites') : t('Add to favorites'),
          icon: <Heart size={18} />,
          run: () => void library.toggleFavorite(contextTrack),
        },
        {
          label: t('Add to playlist'),
          icon: <ListPlus size={18} />,
          run: () => setAddingTrack(contextTrack),
        },
        {
          label: t('Go to artist'),
          icon: <Users size={18} />,
          run: () => openArtist(contextTrack.artist),
        },
        {
          label: t('Go to album'),
          icon: <Albums size={18} />,
          run: () => openAlbum(albumKey(contextTrack)),
        },
        {
          label: t('Edit lyrics'),
          icon: <Pencil size={18} />,
          run: () => setEditingLyrics(contextTrack),
        },
        ...(context?.inQueue
          ? [
              {
                label: t('Remove from queue'),
                icon: <Trash2 size={18} />,
                run: () => dispatch({ type: 'remove' as const, id: contextTrack.id }),
              },
            ]
          : []),
        ...(context?.inPlaylist && selectedPlaylist
          ? [
              {
                label: t('Remove from playlist'),
                icon: <Trash2 size={18} />,
                run: () =>
                  void collections.update(selectedPlaylist.id, {
                    type: 'remove',
                    id: contextTrack.id,
                  }),
              },
            ]
          : []),
        {
          label: t('Song options'),
          icon: <SlidersHorizontal size={18} />,
          run: () => setTrackOptions(contextTrack),
        },
      ]
    : contextPlaylist
      ? [
          {
            label: t('Open playlist'),
            icon: <ListMusic size={18} />,
            run: () => openPlaylist(contextPlaylist.id),
          },
          {
            label: t('Play playlist'),
            icon: <Play size={18} />,
            disabled: !contextPlaylistTracks.length,
            run: () =>
              playFrom(contextPlaylistTracks, contextPlaylistTracks[0].id, contextPlaylist.id),
          },
          {
            label: t('Shuffle playlist'),
            icon: <Shuffle size={18} />,
            disabled: !contextPlaylistTracks.length,
            run: () => shuffleCollection(contextPlaylistTracks, contextPlaylist.id),
          },
          {
            label: t('Add to queue'),
            icon: <Plus size={18} />,
            disabled: !contextPlaylistTracks.some(
              (track) => !player.state.queue.includes(track.id),
            ),
            run: () => player.enqueue(contextPlaylistTracks.map((track) => track.id)),
          },
        ]
      : contextAlbum
        ? [
            {
              label: t('Open album'),
              icon: <Albums size={18} />,
              run: () => openAlbum(contextAlbum.id),
            },
            {
              label: t('Play album'),
              icon: <Play size={18} />,
              disabled: !contextAlbum.tracks.length,
              run: () => playGeneral(contextAlbum.tracks, contextAlbum.tracks[0].id),
            },
            {
              label: t('Go to artist'),
              icon: <Users size={18} />,
              run: () => openArtist(contextAlbum.artist),
            },
          ]
        : contextArtist
          ? [
              {
                label: t('Go to artist'),
                icon: <Users size={18} />,
                run: () => openArtist(contextArtist.name),
              },
              {
                label: t('Play artist'),
                icon: <Play size={18} />,
                disabled: !contextArtist.tracks.length,
                run: () => playGeneral(contextArtist.tracks, contextArtist.tracks[0].id),
              },
              {
                label: t('Shuffle artist'),
                icon: <Shuffle size={18} />,
                disabled: !contextArtist.tracks.length,
                run: () => shuffleCollection(contextArtist.tracks),
              },
            ]
          : [
              {
                label: player.state.playing ? t('Pause') : t('Play'),
                icon: player.state.playing ? <Pause size={18} /> : <Play size={18} />,
                disabled: !player.current,
                run: () => dispatch({ type: 'toggle' }),
              },
              {
                label: t('Next song'),
                icon: <SkipForward size={18} />,
                disabled: !player.current,
                run: () => dispatch({ type: 'next' }),
              },
              {
                label: t('Playback queue'),
                icon: <ListMusic size={18} />,
                run: () => setQueueOpen(true),
              },
              {
                label: t('Import music'),
                icon: <Plus size={18} />,
                disabled: busy,
                run: chooseFiles,
              },
              { label: t('Settings'), icon: <Settings size={18} />, run: () => openSettings() },
            ];

  const setupRequired =
    (setupActive && !setupLeaving) ||
    (!library.loading &&
      !library.error &&
      (!library.tracks.length || readFlag('wave-welcome-started')) &&
      !setupChecked &&
      !readFlag('wave-welcome-done'));
  useEffect(() => {
    if (setupRequired || page !== 'search' || query.trim().length < 2) return;
    const timer = window.setTimeout(
      () => window.dispatchEvent(new CustomEvent('wave:feature-used', { detail: 'Search' })),
      1200,
    );
    return () => window.clearTimeout(timer);
  }, [query, page, setupRequired]);
  const feedbackPlayback = useRef<string | null>(null);
  const feedbackPlaying = player.state.playing;
  const feedbackTrack = player.current?.id;
  useEffect(() => {
    const playingId = feedbackPlaying ? (feedbackTrack ?? null) : null;
    if (playingId && playingId !== feedbackPlayback.current && !setupRequired)
      window.dispatchEvent(new CustomEvent('wave:feature-used', { detail: 'Now playing' }));
    feedbackPlayback.current = playingId;
  }, [feedbackTrack, feedbackPlaying, setupRequired]);
  const mixWasBlending = useRef(false);
  useEffect(() => {
    const blending = !!player.blend;
    if (blending && !mixWasBlending.current && !setupRequired)
      window.dispatchEvent(new CustomEvent('wave:feature-used', { detail: 'Mix' }));
    mixWasBlending.current = blending;
  }, [player.blend, setupRequired]);
  return (
    <div
      data-technical-version={technicalVersions.web}
      className={`app-shell ${player.current ? 'has-current-track' : 'without-track'}${wideRail ? ' has-wide-rail' : ''}`}
      onContextMenu={(event) => {
        const target = event.target;
        if (
          (event.shiftKey && event.button === 2) ||
          !(target instanceof Element) ||
          target.closest(
            'input,textarea,select,[contenteditable]:not([contenteditable="false"]),a[href],.context-menu',
          ) ||
          window.getSelection()?.toString()
        )
          return;
        const dialog = target.closest('dialog');
        if (dialog && !dialog.matches('.player-modal,.queue-sheet')) return;
        event.preventDefault();
        let x = event.clientX,
          y = event.clientY;
        if (!x && !y) {
          const box = target.getBoundingClientRect();
          x = box.left + box.width / 2;
          y = box.bottom;
        }
        const item = target.closest<HTMLElement>(
          '[data-track-id], [data-playlist-id], [data-album-id], [data-artist-name]',
        );
        setContext({
          x,
          y,
          trackId: item?.dataset.trackId,
          playlistId: item?.dataset.playlistId,
          albumId: item?.dataset.albumId,
          artistName: item?.dataset.artistName,
          inQueue: !!target.closest('.queue-sheet, .listening-queue'),
          inPlaylist: !!target.closest('.playlist-song-list'),
          opener:
            target.closest<HTMLElement>('button,[tabindex]') ??
            target.closest('[data-track-id]')?.querySelector<HTMLButtonElement>('button') ??
            (document.activeElement instanceof HTMLElement ? document.activeElement : undefined),
        });
      }}
      onDragEnter={(event) => {
        if (event.dataTransfer.types.includes('Files')) {
          event.preventDefault();
          dragDepth.current++;
          setDragging(true);
        }
      }}
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes('Files')) {
          event.preventDefault();
          event.dataTransfer.dropEffect = busy ? 'none' : 'copy';
        }
      }}
      onDragLeave={() => {
        dragDepth.current = Math.max(0, dragDepth.current - 1);
        if (!dragDepth.current) setDragging(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        dragDepth.current = 0;
        setDragging(false);
        importFiles([...event.dataTransfer.files]);
      }}
    >
      {!setupRequired && feedbackEnabled && (
        <LocalFeedback onDisabled={() => setFeedbackEnabled(false)} />
      )}
      <div className="sr-only" aria-live="polite" aria-atomic="true" data-page-announcement>
        {t(
          page === 'home'
            ? 'Home'
            : page === 'search'
              ? 'Search'
              : page === 'library'
                ? 'Library'
                : page === 'remix'
                  ? 'Remix'
                  : 'Settings',
        )}
      </div>
      {!setupRequired && (
        <a className="skip-link" href="#main">
          {t('Skip to library')}
        </a>
      )}
      <input
        ref={input}
        className="file-input"
        aria-label={t('Import audio files')}
        type="file"
        accept={AUDIO_ACCEPT}
        multiple
        disabled={busy}
        onChange={(event) => {
          importFiles([...(event.target.files ?? [])]);
          event.target.value = '';
        }}
      />
      {context && (
        <ContextMenu
          x={context.x}
          y={context.y}
          title={
            contextTrack?.title ??
            contextPlaylist?.name ??
            contextAlbum?.name ??
            contextArtist?.name ??
            'Wave'
          }
          actions={contextActions}
          returnFocus={context.opener}
          onClose={() => setContext(null)}
        />
      )}
      <StartupAnimation
        loading={library.loading}
        welcoming={setupRequired}
        onFinished={() => setStartupDone(true)}
      />
      {!setupRequired && (
        <>
          <MusicLighting className="music-backdrop" />
          <Navigation
            wideRail={wideRail}
            onToggleRail={() => {
              railPlayerFrom.current = captureRailParts();
              setWideRail((wide) => !wide);
            }}
            page={page}
            onPage={(next) => {
              closeWideRail();
              changePage(next);
            }}
            onSettings={() => {
              closeWideRail();
              openSettings();
            }}
            view={view}
            onView={(next) => {
              closeWideRail();
              browse(next);
            }}
            counts={{
              albums: albums.length,
              artists: artists.length,
              playlists: collections.playlists.length,
              favorites: favoriteCount,
            }}
          />
          <main
            ref={workspaceRef}
            id="main"
            tabIndex={-1}
            inert={wideRail && compactRailViewport}
            className={`workspace ${page}-page`}
          >
            <header ref={headerRef} className="library-header">
              {}
              <div className="title-row">
                <div>
                  <h1>
                    {page === 'home' ? (
                      dailySelection ? (
                        t('Daily mixes')
                      ) : listenerName.trim() ? (
                        <HomeGreeting
                          key={`${listenerName.trim()}:${greetingPlaying}`}
                          active={startupDone && !library.loading}
                          home={t('Home')}
                          greeting={t(greeting, { name: listenerName.trim() })}
                        />
                      ) : (
                        t('Home')
                      )
                    ) : page === 'search' ? (
                      t('Search')
                    ) : page === 'settings' ? (
                      t('Settings')
                    ) : page === 'remix' ? (
                      listenerName.trim() ? (
                        <HomeGreeting
                          key={`remix:${listenerName.trim()}`}
                          active={startupDone && !library.loading}
                          home={t('Remix')}
                          greeting={t('Your Remix, {name}', { name: listenerName.trim() })}
                        />
                      ) : (
                        t('Remix')
                      )
                    ) : (
                      t('Library')
                    )}
                  </h1>
                  <p className="library-summary">{pageSummary}</p>
                </div>
                <div
                  className="header-actions"
                  aria-hidden={bannerCovered || undefined}
                  inert={bannerCovered || undefined}
                >
                  <AddMusicMenu
                    busy={busy || addBusy}
                    onLocal={chooseFiles}
                    onFolderFiles={importFiles}
                    onYouTube={addFromYouTube}
                    onAdded={playAdded}
                    onYouTubeChoice={() => {
                      setAddInitialMode('youtube');
                      setAddOpen(true);
                    }}
                  />
                  <button
                    className="icon-button settings-button"
                    aria-label={t('Open settings')}
                    onClick={() => openSettings()}
                  >
                    <Settings size={24} />
                  </button>
                </div>
              </div>
              {page === 'library' && (
                <div ref={categoryStrip} className="library-tabs" aria-label={t('Browse library')}>
                  {(
                    [
                      {
                        id: 'songs',
                        label: t('Songs'),
                        icon: Music2,
                        count: library.tracks.length,
                      },
                      { id: 'albums', label: t('Albums'), icon: Albums, count: albums.length },
                      { id: 'artists', label: t('Artists'), icon: Users, count: artists.length },
                      {
                        id: 'playlists',
                        label: t('Playlists'),
                        icon: ListMusic,
                        count: collections.playlists.length,
                      },
                      { id: 'favorites', label: t('Favorites'), icon: Heart, count: favoriteCount },
                    ] as const
                  ).map((tab) => (
                    <motion.button
                      whileTap={animation.enabled ? { scale: 0.95 } : undefined}
                      key={tab.id}
                      aria-pressed={view === tab.id}
                      aria-description={`${tab.count} items`}
                      className={view === tab.id ? 'active' : ''}
                      onClick={() => changeView(tab.id)}
                    >
                      {view === tab.id && (
                        <motion.span
                          className="category-selection"
                          layoutId="library-category"
                          transition={animation.fast}
                        />
                      )}
                      <tab.icon size={19} aria-hidden="true" />
                      <span className="category-name">{tab.label}</span>
                      <span className="category-count" aria-hidden="true">
                        {tab.count}
                      </span>
                    </motion.button>
                  ))}
                </div>
              )}
            </header>
            <div className="section-scroll-dock">
              <div
                className="section-scroll-dock__bar"
                aria-hidden={!bannerCovered || undefined}
                inert={!bannerCovered || undefined}
              >
                {(page === 'settings' ||
                  (page === 'home' && dailySelection) ||
                  (page === 'library' && (group || selectedPlaylist))) && (
                  <button
                    type="button"
                    className="icon-button section-scroll-dock__back"
                    aria-label={t('Back')}
                    onClick={() => {
                      if (page === 'settings')
                        workspaceRef.current
                          ?.querySelector<HTMLButtonElement>('.settings-back')
                          ?.click();
                      else if (page === 'home') setDailySelection(null);
                      else {
                        setGroup(null);
                        setPlaylistId(null);
                        setQuery('');
                        if (view === 'albums') setSort('recent');
                      }
                    }}
                  >
                    <ArrowLeft size={20} aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  className="section-scroll-dock__heading"
                  tabIndex={bannerCovered ? 0 : -1}
                  aria-hidden={!bannerCovered || undefined}
                  onClick={() =>
                    window.scrollTo({ top: 0, behavior: animation.enabled ? 'smooth' : 'instant' })
                  }
                >
                  <span
                    key={scrolledHeading || dockSectionTitle}
                    className="section-scroll-dock__title"
                  >
                    {scrolledHeading || dockSectionTitle}
                  </span>
                  {dockCount !== undefined &&
                    (!scrolledHeading || scrolledHeading === dockSectionTitle) && (
                      <span className="section-scroll-dock__count">{dockCount}</span>
                    )}
                </button>
                <div className="section-scroll-dock__actions">
                  <AddMusicMenu
                    busy={busy || addBusy}
                    onLocal={chooseFiles}
                    onFolderFiles={importFiles}
                    onYouTube={addFromYouTube}
                    onAdded={playAdded}
                    onYouTubeChoice={() => {
                      setAddInitialMode('youtube');
                      setAddOpen(true);
                    }}
                  />
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={t('Open settings')}
                    onClick={() => openSettings()}
                  >
                    <Settings size={20} />
                  </button>
                </div>
              </div>
            </div>
            <AnimatePresence mode="wait" initial={false} custom={pageDirection}>
              <LibrarySurface
                home={page === 'home'}
                coverStyle={
                  page === 'library'
                    ? selectedPlaylist
                      ? playlistPalette
                      : view === 'albums' && group && activeAlbum
                        ? activeAlbumPalette
                        : undefined
                    : undefined
                }
                key={`${page}:${dailySelection?.mix.id ?? ''}:${view}:${group ?? ''}:${playlistId ?? ''}`}
              >
                {page === 'settings' ? (
                  <Suspense fallback={<SurfaceLoading />}>
                    <SettingsPage
                      initialSection={settingsSection}
                      onSectionChange={setSettingsSection}
                      onBack={closeSettings}
                      appearance={
                        <>
                          <label className="settings-label" htmlFor="listener-name">
                            {t('Your name')}
                          </label>
                          <input
                            id="listener-name"
                            className="listener-name-input"
                            value={listenerName}
                            maxLength={40}
                            autoComplete="off"
                            onChange={(event) => setListenerName(event.target.value)}
                          />
                          <p className="settings-row-note">
                            {t(
                              'Optional. Your name stays on this device and you can change it later.',
                            )}
                          </p>
                          <div className="settings-label">{t('Theme')}</div>
                          <div className="theme-options">
                            {(['dark', 'light', 'system'] as const).map((option) => (
                              <button
                                key={option}
                                className={theme === option ? 'chosen' : ''}
                                aria-pressed={theme === option}
                                onClick={() => setTheme(option)}
                              >
                                {t(option[0].toUpperCase() + option.slice(1))}
                                {theme === option && <Check size={18} />}
                              </button>
                            ))}
                          </div>
                          {}
                          <div className="settings-label">{t('Language')}</div>
                          <div className="theme-options">
                            {languages.map((option) => (
                              <button
                                key={option.id}
                                className={languageChoice === option.id ? 'chosen' : ''}
                                aria-pressed={languageChoice === option.id}
                                onClick={() => setLanguageChoice(option.id)}
                              >
                                {option.id === 'system' ? t('System') : option.label}
                                {languageChoice === option.id && <Check size={18} />}
                              </button>
                            ))}
                          </div>
                          <div className="settings-switch-row">
                            <div>
                              <strong>{t('Colors from album artwork')}</strong>
                            </div>
                            <MaterialSwitch
                              label={t('Colors from album artwork')}
                              checked={artworkColors}
                              onChange={setArtworkColors}
                            />
                          </div>
                          <div className="settings-switch-row">
                            <div>
                              <strong>{t('Larger text')}</strong>
                            </div>
                            <MaterialSwitch
                              label={t('Larger text')}
                              checked={largeText}
                              onChange={setLargeText}
                            />
                          </div>
                          <div className="settings-switch-row">
                            <div>
                              <strong>{t('Animations')}</strong>
                            </div>
                            <MaterialSwitch
                              label={t('Animations')}
                              checked={animations}
                              onChange={onAnimations}
                            />
                          </div>
                        </>
                      }
                      playback={
                        <>
                          {!automaticOnline && (
                            <p className="settings-note">
                              {t('Online features are off in Privacy.')}
                            </p>
                          )}
                          <VolumeSettings
                            enabled={volumeFixEnabled}
                            status={volumeStatus}
                            onChange={(enabled) => {
                              if (enabled)
                                void player
                                  .prepareVolumeFix()
                                  .then(() => setVolumeFixEnabled(true))
                                  .catch((error: unknown) =>
                                    library.setError(
                                      error instanceof Error
                                        ? error.message
                                        : t('Volume could not be adjusted.'),
                                    ),
                                  );
                              else setVolumeFixEnabled(false);
                            }}
                          />
                          <div className="settings-switch-row">
                            <div>
                              <strong>{t('Mix')}</strong>
                              <p>
                                {t(
                                  'Mix blends local songs together. YouTube songs play normally without Mix.',
                                )}
                              </p>
                            </div>
                            <MaterialSwitch
                              label={t('Mix')}
                              checked={player.mixEnabled}
                              onChange={(next) => {
                                player.setMixEnabled(next);
                              }}
                            />
                          </div>
                          <div className="settings-switch-row">
                            <div>
                              <strong>{t('Video clip')}</strong>
                            </div>
                            <MaterialSwitch
                              label={t('Video clip')}
                              checked={automaticOnline && videoClip}
                              disabled={!automaticOnline}
                              onChange={setVideoClip}
                            />
                          </div>
                          <div className="settings-switch-row">
                            <div>
                              <strong>{t('Autoplay')}</strong>
                            </div>
                            <MaterialSwitch
                              label={t('Autoplay')}
                              checked={player.autoplay}
                              onChange={player.setAutoplay}
                            />
                          </div>
                          <div className="settings-switch-row">
                            <div>
                              <strong>{t('Resume playback on reload')}</strong>
                              <p className="settings-note">
                                {t('Continue playing where you left off when reopening Wave.')}
                              </p>
                            </div>
                            <MaterialSwitch
                              label={t('Resume playback on reload')}
                              checked={player.resumeOnReload}
                              onChange={player.setResumeOnReload}
                            />
                          </div>
                        </>
                      }
                      lyrics={
                        <>
                          {!automaticOnline && (
                            <p className="settings-note">
                              {t('Online features are off in Privacy.')}
                            </p>
                          )}
                          <div className="settings-switch-row">
                            <div>
                              <strong>{t('Automatic lyrics')}</strong>
                            </div>
                            <MaterialSwitch
                              label={t('Automatic lyrics')}
                              checked={automaticOnline && automaticLyrics}
                              disabled={!automaticOnline}
                              onChange={changeAutomaticLyrics}
                            />
                          </div>
                          <div className="settings-switch-row settings-suboption">
                            <div>
                              <strong>{t('Try more lyrics sources')}</strong>
                              <p className="settings-warning">
                                {t('Unofficial sources. Only the title and artist are sent.')}
                              </p>
                            </div>
                            <MaterialSwitch
                              label={t('Try more lyrics sources')}
                              checked={automaticOnline && automaticLyrics && wordSources}
                              disabled={!automaticOnline || !automaticLyrics}
                              onChange={(next) => {
                                setWordSources(next);
                                setExtendedLyrics(next);
                              }}
                            />
                          </div>
                        </>
                      }
                      library={
                        <>
                          {!automaticOnline && (
                            <p className="settings-note">
                              {t('Online features are off in Privacy.')}
                            </p>
                          )}{' '}
                          <div className="settings-switch-row">
                            <div>
                              <strong>{t('Library editing')}</strong>
                            </div>
                            <MaterialSwitch
                              label={t('Library editing')}
                              checked={editorEnabled}
                              onChange={setEditorEnabled}
                            />
                          </div>
                          <LocalMetadataReview
                            advanced={
                              <>
                                <div className="settings-switch-row">
                                  <div>
                                    <strong>{t('Check more music services')}</strong>
                                    <p className="settings-note">
                                      {t(
                                        'Check Deezer and MusicBrainz too. Song titles and artists are shared with them. Your own edits stay as they are.',
                                      )}
                                    </p>
                                  </div>
                                  <MaterialSwitch
                                    label={t('Check more music services')}
                                    disabled={!automaticOnline || !detailsOn}
                                    checked={automaticOnline && contrastCatalogues}
                                    onChange={setContrastCatalogues}
                                  />
                                </div>
                                <div className="settings-switch-row">
                                  <div>
                                    <strong>
                                      {t('Verify artist and title across the library')}
                                    </strong>
                                    <p className="settings-note">
                                      {t(
                                        'Check songs with Apple and Deezer for swapped titles and artists. Song names are shared with them. Your edits and decisions are kept.',
                                      )}
                                    </p>
                                  </div>
                                  <MaterialSwitch
                                    label={t('Verify artist and title across the library')}
                                    disabled={!automaticOnline || !detailsOn}
                                    checked={automaticOnline && verifyLibraryRoles}
                                    onChange={setVerifyLibraryRoles}
                                  />
                                </div>
                                <div className="settings-switch-row">
                                  <div>
                                    <strong>{t('Find clips across the library')}</strong>
                                    <p className="settings-note">
                                      {t(
                                        'Find missing videos with public Piped and Invidious services. Song titles and artists are shared with them. Existing clips are kept.',
                                      )}
                                    </p>
                                  </div>
                                  <MaterialSwitch
                                    label={t('Find clips across the library')}
                                    disabled={!automaticOnline || !detailsOn}
                                    checked={automaticOnline && libraryClips}
                                    onChange={setLibraryClips}
                                  />
                                </div>
                                <p className="settings-note">
                                  {t(
                                    'Automatic lyrics can be enabled separately in Lyrics settings.',
                                  )}
                                </p>
                              </>
                            }
                            tracks={library.tracks}
                            onResolveRoles={library.resolveRoles}
                            enabled={automaticOnline && detailsOn}
                            featuresEnabled={automaticOnline}
                            onToggle={toggleDetails}
                            onLookUp={() => void catalogue.lookUp()}
                            filling={catalogue.filling}
                            takingBreak={catalogue.takingBreak}
                            online={online}
                            completed={catalogue.completed}
                            onFindArtistPhotos={() => void artistPhotoSearch.find()}
                            artistPhotoProgress={artistPhotoSearch.progress}
                          />
                        </>
                      }
                      devices={
                        <DevicesPage
                          tracks={library.tracks}
                          onSynced={async () => {
                            await library.reload();
                            await collections.reload();
                            await customizations.reload();
                          }}
                          onAddLoaned={async (blob, name) => {
                            setNoticeVisible(true);
                            const result = await library.importFiles([
                              new File([blob], name, { type: blob.type }),
                            ]);
                            if (!result || (!result.added && !result.duplicates)) {
                              throw new Error('The song could not be added.');
                            }
                          }}
                        />
                      }
                      privacy={
                        <div className="privacy-settings">
                          <div className="privacy-intro">
                            <span className="privacy-intro-icon">
                              <ShieldCheck size={22} />
                            </span>
                            <div>
                              <strong>{t('Your choices, your music')}</strong>
                              <p>
                                {t(
                                  'Choose what Wave can do here. You can change these choices whenever you like.',
                                )}
                              </p>
                            </div>
                          </div>
                          <section className="privacy-section" aria-label={t('Online')}>
                            <div className="privacy-section-heading">
                              <h3>{t('Online')}</h3>
                              <span className="privacy-status">
                                {t(automaticOnline ? 'Available' : 'Off')}
                              </span>
                            </div>
                            <div className="privacy-card">
                              <div className="settings-switch-row">
                                <div>
                                  <strong>{t('Online features')}</strong>
                                  <p className="settings-note">
                                    {t(
                                      'Turn off online searches, YouTube, videos and device connections in Wave.',
                                    )}
                                  </p>
                                </div>
                                <MaterialSwitch
                                  label={t('Online features')}
                                  checked={automaticOnline}
                                  onChange={changeAutomaticOnline}
                                />
                              </div>
                              <p className="privacy-card-note">
                                <WifiOff size={17} />
                                {t(
                                  'Your previous choices return when you turn this back on. Your local music stays available.',
                                )}
                              </p>
                            </div>
                            <p className="privacy-caption">
                              {t(
                                'This controls Wave, not other apps or your browser. Links you open can still use the internet.',
                              )}
                            </p>
                          </section>
                          <section className="privacy-section" aria-label={t('On this device')}>
                            <div className="privacy-section-heading">
                              <h3>{t('On this device')}</h3>
                            </div>
                            <div className="privacy-card privacy-card--group">
                              <div className="settings-switch-row">
                                <div>
                                  <strong>{t('Mood Engine')}</strong>
                                  <p className="settings-note">
                                    {t(
                                      'Adapts suggestions on this device. Your listening history stays saved.',
                                    )}
                                  </p>
                                </div>
                                <MaterialSwitch
                                  label={t('Mood Engine')}
                                  checked={moodEnabled}
                                  onChange={changeMood}
                                />
                              </div>
                              <div className="settings-switch-row">
                                <div>
                                  <strong>{t('Feedback questions')}</strong>
                                  <p className="settings-note">
                                    {t('Occasional questions; answers stay on this device.')}
                                  </p>
                                </div>
                                <MaterialSwitch
                                  label={t('Feedback questions')}
                                  checked={feedbackEnabled}
                                  onChange={changeFeedback}
                                />
                              </div>
                            </div>
                          </section>
                          <a
                            className="settings-source settings-documentation privacy-documentation"
                            href={`${import.meta.env.BASE_URL}docs/`}
                          >
                            {t('Documentation')} <ArrowUpRight size={16} />
                          </a>
                        </div>
                      }
                      storage={
                        <>
                          <LibraryMaintenance
                            tracks={library.tracks}
                            currentId={player.current?.id}
                            onMerged={async () => {
                              await library.reload();
                              await collections.reload();
                              await customizations.reload();
                            }}
                          />
                          <StorageSettings tracks={library.tracks} importing={busy || addBusy} />
                          <div className="settings-switch-row">
                            <div>
                              <strong>{t('Import report')}</strong>
                              <p className="settings-note">
                                {t('Show a summary of what was added after each import.')}
                              </p>
                            </div>
                            <MaterialSwitch
                              label={t('Import report')}
                              checked={importReportShown}
                              onChange={setImportReportShown}
                            />
                          </div>
                        </>
                      }
                      about={
                        <>
                          <PlatformLinks onDevices={() => openSettings('devices')} />
                          <a
                            className="settings-source settings-documentation"
                            href={`${import.meta.env.BASE_URL}docs/`}
                          >
                            {t('Documentation')}
                            <ArrowUpRight size={16} />
                          </a>
                          <a
                            className="settings-source"
                            href="https://github.com/jaime-gaming/Wave/blob/main/CHANGELOG.md"
                            target="_blank"
                            rel="noreferrer"
                          >
                            {t("What's new")}
                            <ArrowUpRight size={16} />
                          </a>
                          <a
                            className="settings-source"
                            href="https://github.com/jaime-gaming/Wave"
                            target="_blank"
                            rel="noreferrer"
                          >
                            Wave {__WAVE_VERSION__} · {t('Source code')}
                            <ArrowUpRight size={16} />
                          </a>
                        </>
                      }
                    />
                  </Suspense>
                ) : page === 'search' ? (
                  <SearchPage
                    tracks={library.tracks}
                    playlists={collections.playlists}
                    activePlaylistId={playingPlaylistId ?? undefined}
                    query={query}
                    onQuery={(value) => {
                      setQuery(value);
                    }}
                    inputRef={searchInput}
                    onCreatePlaylist={createPlaylist}
                    photos={artistPhotos}
                    loading={library.loading}
                    busy={busy}
                    currentId={player.current?.id}
                    playing={player.state.playing}
                    onPlay={playGeneral}
                    onFavorite={favoriteTrack}
                    onMore={setTrackOptions}
                    onArtist={openArtist}
                    onAlbum={openAlbum}
                    onPlaylist={openPlaylist}
                    onBrowse={browse}
                    onAdd={openAddMusic}
                  />
                ) : page === 'remix' ? (
                  <Suspense fallback={<SurfaceLoading />}>
                    <RemixPage
                      summary={listening.summary}
                      recap={listening.recap}
                      listenerName={listenerName.trim()}
                      artists={artists}
                      artistPhotos={artistPhotos}
                      history={listening.history}
                      monthlyHistory={listening.monthlyHistory}
                      yearlyHistory={listening.yearlyHistory}
                      loaded={listening.loaded}
                      currentId={player.current?.id}
                      playing={player.state.playing}
                      onPlay={playGeneral}
                      onArtist={openArtist}
                      onAdd={openAddMusic}
                      onManageHistory={() => openSettings('storage')}
                      onSave={async (songs, periodRecap) => {
                        const label =
                          periodRecap.label ??
                          new Date(periodRecap.end).toLocaleDateString(undefined, {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                          });
                        const saved = await collections.create(
                          {
                            name: remixPlaylistName(
                              label,
                              collections.playlists.map((playlist) => playlist.name),
                            ),
                            source: 'remix',
                            description: t('Saved from Remix for {date}.', {
                              date: label,
                            }),
                          },
                          songs.map((track) => track.id),
                        );
                        if (!saved) return false;
                        openPlaylist(saved.id);
                        return true;
                      }}
                      onClear={listening.forget}
                    />
                  </Suspense>
                ) : page === 'home' && dailySelection ? (
                  <Suspense fallback={<SurfaceLoading />}>
                    <DailyMixPage
                      selection={dailySelection}
                      tracks={library.tracks}
                      currentId={player.current?.id}
                      playing={player.state.playing}
                      onBack={() => setDailySelection(null)}
                      onPlay={playGeneral}
                      onShuffle={shuffleCollection}
                      onFavorite={favoriteTrack}
                      onMore={setTrackOptions}
                      onArtist={openArtist}
                      onAlbum={(track) => openAlbum(albumKey(track))}
                      onSave={async (songs) => {
                        const saved = await collections.create(
                          {
                            name: dailyMixPlaylistName(
                              new Date(),
                              collections.playlists.map((playlist) => playlist.name),
                            ),
                            source: 'daily',
                            description: `Saved from your local ${dailySelection.mix.basis}-based daily mix.`,
                          },
                          songs.map((t) => t.id),
                        );
                        if (!saved) return false;
                        openPlaylist(saved.id);
                        return true;
                      }}
                    />
                  </Suspense>
                ) : page === 'home' ? (
                  <HomePage
                    tracks={library.tracks}
                    listening={listening.summary}
                    moodSignals={moodEnabled ? listening.moodSignals : undefined}
                    moodEnabled={moodEnabled}
                    playlists={collections.playlists}
                    activePlaylistId={playingPlaylistId ?? undefined}
                    current={player.current}
                    playing={player.state.playing}
                    loading={library.loading}
                    busy={busy}
                    onAdd={openAddMusic}
                    addAction={
                      <AddMusicMenu
                        label
                        busy={busy || addBusy}
                        onLocal={chooseFiles}
                        onFolderFiles={importFiles}
                        onYouTube={addFromYouTube}
                        onAdded={playAdded}
                        onYouTubeChoice={() => {
                          setAddInitialMode('youtube');
                          setAddOpen(true);
                        }}
                      />
                    }
                    onView={browse}
                    onAlbum={openAlbum}
                    onArtist={openArtist}
                    onPlaylist={openPlaylist}
                    onPlay={playGeneral}
                    onFavorite={favoriteTrack}
                    onMore={setTrackOptions}
                    artistPhotos={artistPhotos}
                    onDevices={() => openSettings('devices')}
                    onMix={(mix, number) => {
                      setDailySelection({ mix, number });
                      window.dispatchEvent(
                        new CustomEvent('wave:feature-used', { detail: 'Remix' }),
                      );
                    }}
                  />
                ) : view === 'artists' && !group ? (
                  <Artists
                    tracks={library.tracks}
                    query={query}
                    onOpen={openArtist}
                    photos={artistPhotos}
                    loading={library.loading}
                  />
                ) : view === 'playlists' && !selectedPlaylist ? (
                  collections.loading ? (
                    <div className="empty-state">
                      <h2>{t('Loading playlists')}</h2>
                    </div>
                  ) : (
                    <PlaylistCollection
                      playlists={collections.playlists}
                      tracks={library.tracks}
                      activePlaylistId={playingPlaylistId ?? undefined}
                      playing={player.state.playing}
                      query={query}
                      onOpen={openPlaylist}
                      onCreate={() => setPlaylistForm('new')}
                      onImport={() => setMigrationOpen(true)}
                    />
                  )
                ) : (
                  <>
                    {selectedArtist && (
                      <ArtistHeader
                        artist={selectedArtist}
                        onArtist={openArtist}
                        photo={artistPhotos.get(selectedArtist.name)}
                        onEditPhoto={() =>
                          setEditingArtist({
                            name:
                              customizations.artists.find(
                                (profile) =>
                                  artistCaseKey(profile.name) ===
                                    artistCaseKey(selectedArtist.name) && profile.artwork,
                              )?.name ?? selectedArtist.name,
                            artwork: artistPhotos.get(selectedArtist.name),
                          })
                        }
                        onPlay={() => {
                          if (selectedArtist.tracks.length)
                            playGeneral(selectedArtist.tracks, selectedArtist.tracks[0].id);
                        }}
                        onShuffle={() => shuffleCollection(selectedArtist.tracks)}
                        onBack={() => {
                          setGroup(null);
                          setQuery('');
                        }}
                        onAlbum={openAlbum}
                      />
                    )}
                    {view === 'albums' && group && activeAlbum && (
                      <AlbumHeader
                        album={activeAlbum}
                        photo={activeAlbumPhoto}
                        onArtist={openArtist}
                        onBack={() => chooseGroup(null)}
                      />
                    )}
                    {selectedPlaylist && (
                      <PlaylistHeader
                        playlist={selectedPlaylist}
                        tracks={library.tracks}
                        onBack={() => {
                          setPlaylistId(null);
                          setQuery('');
                        }}
                        key={`header:${selectedPlaylist.id}`}
                        onSave={(details) =>
                          collections.update(selectedPlaylist.id, { type: 'details', details })
                        }
                        onAdd={() => setAddingSongs(true)}
                        onDelete={() => setDeletingPlaylist(true)}
                      />
                    )}
                    {!group && !selectedPlaylist && (view === 'songs' || view === 'favorites') && (
                      <div className="library-list-title">
                        <h2>{view === 'favorites' ? t('Favorite songs') : t('All songs')}</h2>
                      </div>
                    )}
                    <div className="library-toolbar">
                      <div className="library-play-actions">
                        {selectedPlaylist ? (
                          <>
                            <button
                              className="filled-button playlist-play-all"
                              aria-label={t(
                                playingPlaylistId === selectedPlaylist.id && player.state.playing
                                  ? 'Pause playlist'
                                  : 'Play all songs',
                              )}
                              disabled={!visible.length}
                              onClick={() =>
                                playingPlaylistId === selectedPlaylist.id
                                  ? dispatch({ type: 'toggle' })
                                  : playFrom(visible, visible[0].id, selectedPlaylist.id)
                              }
                            >
                              {playingPlaylistId === selectedPlaylist.id && player.state.playing ? (
                                <Pause size={21} />
                              ) : (
                                <Play size={21} />
                              )}
                              {t(
                                playingPlaylistId === selectedPlaylist.id && player.state.playing
                                  ? 'Pause'
                                  : 'Play',
                              )}
                            </button>
                            <button
                              className="icon-button playlist-shuffle"
                              aria-label={t('Shuffle all songs')}
                              title={t('Shuffle')}
                              disabled={!visible.length}
                              onClick={playShuffle}
                            >
                              <Shuffle size={20} />
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              className="tonal-button shuffle-all"
                              aria-label={t('Shuffle all songs')}
                              disabled={!visible.length}
                              onClick={playShuffle}
                            >
                              <Shuffle size={20} />
                              {t('Shuffle')}
                            </button>
                            <button
                              className="icon-button play-all"
                              aria-label={t('Play all songs')}
                              disabled={!visible.length}
                              onClick={() => playGeneral(visible, visible[0].id)}
                            >
                              <Play size={21} />
                            </button>
                          </>
                        )}
                        {!(view === 'albums' && group) && (
                          <span className="result-count">
                            {query
                              ? `${visible.length} results`
                              : view === 'favorites'
                                ? `${favoriteCount} favorites`
                                : `${visible.length} ${visible.length === 1 ? 'song' : 'songs'}`}
                          </span>
                        )}
                      </div>
                      <div className="sort-control">
                        <SlidersHorizontal size={20} />
                        <WaveSelect
                          label={t('Sort tracks')}
                          value={sort}
                          onChange={setSort}
                          options={[
                            ...(selectedPlaylist
                              ? [{ value: 'playlist', label: t('Playlist order') }]
                              : []),
                            ...(view === 'albums' && group
                              ? [{ value: 'album', label: t('Album order') }]
                              : []),
                            { value: 'recent', label: t('Recently added') },
                            { value: 'title', label: t('Title A–Z') },
                            { value: 'artist', label: t('Artist A–Z') },
                          ]}
                        />
                      </div>
                    </div>
                    {selectedPlaylist && visible.length > 0 && (sort !== 'playlist' || query) && (
                      <p className="playlist-order-hint">
                        {t('To move songs, choose Playlist order and clear the search.')}
                      </p>
                    )}
                    {!selectedPlaylist &&
                      view === 'albums' &&
                      group &&
                      visible.length > 0 &&
                      (sort !== 'album' || query) && (
                        <p className="playlist-order-hint">
                          {t('To move songs, choose Album order and clear the search.')}
                        </p>
                      )}
                    {albumReorderGroup ? (
                      <PlaylistSongs
                        key={`album:${albumReorderGroup}`}
                        tracks={visible}
                        currentId={player.current?.id}
                        playing={player.state.playing}
                        onPlay={(tracks, id) => playGeneral(tracks, id)}
                        onFavorite={favoriteTrack}
                        onMore={setTrackOptions}
                        onArtist={openArtist}
                        onSave={(ids) => customizations.saveOrder(albumReorderGroup, ids)}
                        onAlbum={playAlbumTrack}
                      />
                    ) : selectedPlaylist && sort === 'playlist' && !query && visible.length ? (
                      <PlaylistSongs
                        key={`songs:${selectedPlaylist.id}`}
                        tracks={visible}
                        currentId={player.current?.id}
                        playing={player.state.playing}
                        onPlay={(tracks, id) => playFrom(tracks, id, selectedPlaylist.id)}
                        onFavorite={favoriteTrack}
                        onMore={setTrackOptions}
                        onArtist={openArtist}
                        onAlbum={playAlbumTrack}
                        onSave={(ids) => {
                          const present = new Set(ids);
                          let index = 0;
                          const completeOrder = selectedPlaylist.trackIds.map((id) =>
                            present.has(id) ? ids[index++] : id,
                          );
                          return collections.update(selectedPlaylist.id, {
                            type: 'reorder',
                            ids: completeOrder,
                          });
                        }}
                      />
                    ) : (
                      <LibraryContent
                        loading={library.loading}
                        tracks={visible}
                        total={library.tracks.length}
                        view={view}
                        query={query}
                        group={group}
                        hideGroupHeader={view === 'artists'}
                        onGroup={chooseGroup}
                        onClearSearch={clearSearch}
                        onAdd={openAddMusic}
                        busy={busy}
                        currentId={player.current?.id}
                        playing={player.state.playing}
                        onPlay={(tracks, id) => playFrom(tracks, id, selectedPlaylist?.id)}
                        onFavorite={favoriteTrack}
                        onMore={setTrackOptions}
                        onArtist={openArtist}
                        onAlbum={playAlbumTrack}
                      />
                    )}
                  </>
                )}
              </LibrarySurface>
            </AnimatePresence>
          </main>
          <PlayerBar
            wideRail={wideRail}
            takeRailPlayerFrom={takeRailPlayerFrom}
            artworkColors={artworkColors}
            player={player}
            expanded={playerOpen}
            onArtist={(name) => {
              setPlayerOpen(false);
              openArtist(name);
            }}
            onAlbum={(track) => {
              setPlayerOpen(false);
              openAlbum(albumKey(track));
            }}
            onExpanded={setPlayerOpen}
            onOpen={openPlayer}
            returnFocusRef={playerOpener}
            onFavorite={favoriteTrack}
            onLyrics={setEditingLyrics}
            onSaveLyrics={library.saveLyrics}
            automaticLyrics={automaticLyrics}
            lyricsLoading={lookup.loading === player.current?.id}
            onRetryLyrics={lookup.retryTrack}
            queueOpen={queueOpen}
            onQueue={() => setQueueOpen(!queueOpen)}
            videoClip={automaticOnline && videoClip}
            onToggleVideoClip={() => {
              if (automaticOnline) setVideoClip(!videoClip);
            }}
          />
        </>
      )}
      {setupActive && (
        <WelcomeSetup
          animations={animations}
          onAnimations={onAnimations}
          largeText={largeText}
          onLargeText={setLargeText}
          theme={theme}
          onTheme={setTheme}
          progress={library.progress}
          message={library.message}
          tracks={library.tracks}
          error={library.error}
          onAdd={() => {
            setSetupMessageSource('files');
            chooseFiles();
          }}
          onFolderFiles={(files) => {
            setSetupMessageSource('folder');
            importFiles(files);
          }}
          messageSource={setupMessageSource}
          onCancelImport={library.cancelImport}
          name={listenerName}
          onName={setListenerName}
          detailsEnabled={detailsOn}
          onDetailsEnabled={toggleDetails}
          automaticLyrics={automaticLyrics}
          onAutomaticLyrics={changeAutomaticLyrics}
          onYouTube={() => {
            setSetupMessageSource('youtube');
            setAddInitialMode('youtube');
            setAddOpen(true);
          }}
          leaving={setupLeaving}
          onLeaveComplete={() => {
            setSetupActive(false);
            setSetupLeaving(false);
          }}
          onFinish={finishSetup}
        />
      )}
      <AnimatePresence>
        {addOpen && (
          <AddMusicDialog
            setup={setupActive}
            initialMode={addInitialMode}
            key="add-music"
            onClose={() => setAddOpen(false)}
            onLocal={chooseFiles}
            onFolderFiles={importFiles}
            onYouTube={addFromYouTube}
            onAdded={setupActive ? () => {} : playAdded}
            busy={busy || addBusy}
          />
        )}
        {migrationOpen && (
          <Suspense key="migration" fallback={null}>
            <MigrationSheet
              tracks={library.tracks}
              onAddVideo={library.addPlaylistVideo}
              onSave={saveMigrated}
              onClose={() => setMigrationOpen(false)}
            />
          </Suspense>
        )}
        {queueOpen && (
          <Modal
            key="queue"
            title={t('Queue')}
            className="queue-sheet"
            placement="side"
            onClose={() => setQueueOpen(false)}
          >
            <QueuePanel
              player={player}
              tracks={library.tracks}
              onAdd={() => setAddingQueue(true)}
              onArtist={(name) => {
                setQueueOpen(false);
                setPlayerOpen(false);
                openArtist(name);
              }}
            />
          </Modal>
        )}

        {shareClipTrack && (
          <ShareClipDialog
            track={shareClipTrack}
            mobileSharing={mobileClipSharing}
            onPreviewStart={player.pauseForPreview}
            onClose={() => setShareClipTrack(null)}
          />
        )}

        {trackOptions && (
          <Modal
            key="song-options"
            title={t('Song options')}
            className="song-options-modal"
            onClose={() => setTrackOptions(null)}
          >
            <div className="options-track">
              <Artwork track={trackOptions} />
              <div className="track-info">
                <strong>{trackOptions.title}</strong>
                <ArtistCredits
                  artist={trackOptions.artist}
                  onArtist={(name) => {
                    setTrackOptions(null);
                    openArtist(name);
                  }}
                />
              </div>
            </div>
            <button
              className="options-action"
              onClick={() => {
                void library.toggleFavorite(trackOptions);
                setTrackOptions(null);
              }}
            >
              <Heart size={22} />
              {trackOptions.favorite ? t('Remove from favorites') : t('Add to favorites')}
            </button>
            <button
              className="options-action"
              onClick={() => {
                setAddingTrack(trackOptions);
                setTrackOptions(null);
              }}
            >
              <ListPlus size={22} />
              {t('Add to playlist')}
            </button>
            <button
              className="options-action"
              disabled={player.state.queue.includes(trackOptions.id)}
              onClick={() => {
                player.enqueue([trackOptions.id]);
                setTrackOptions(null);
              }}
            >
              <Plus size={22} />
              {player.state.queue.includes(trackOptions.id)
                ? t('Already in queue')
                : t('Add to queue')}
            </button>
            <button
              className="options-action"
              onClick={() => {
                setEditingLyrics(trackOptions);
                setTrackOptions(null);
              }}
            >
              {' '}
              <Pencil size={22} />
              {t('Edit lyrics')}
            </button>
            {trackOptions.blob && (
              <button
                className="options-action"
                onClick={() => {
                  setShareClipTrack(trackOptions);
                  setTrackOptions(null);
                }}
              >
                <Scissors size={22} />
                {t(mobileClipSharing ? 'Share a clip' : 'Download a clip')}
              </button>
            )}
            {trackOptions.videoId && (
              <a
                className="options-action"
                href={`https://www.youtube.com/watch?v=${trackOptions.videoId}`}
                target="_blank"
                rel="noreferrer noopener"
              >
                <ArrowUpRight size={22} />
                {t('Open on YouTube')}
              </a>
            )}
            {!!getClip(trackOptions.id, clipsForOptions) && (
              <button
                className="options-action"
                onClick={() => {
                  removeClip(trackOptions.id);
                  setTrackOptions(null);
                }}
              >
                <Film size={22} />
                {t('Remove video clip')}
              </button>
            )}
            {volumeFixEnabled && trackOptions.blob && (
              <button
                className="options-action"
                disabled={!volumeStatus.supported}
                onClick={() => {
                  volumeStatus.requestTrack(trackOptions.id);
                  setTrackOptions(null);
                }}
              >
                <SlidersHorizontal size={22} />
                {trackOptions.volumeFix ? t('Reanalyze this song') : t('Balance this song')}
              </button>
            )}
            {editorEnabled && (
              <button
                className="options-action"
                onClick={() => {
                  setEditingTrack(trackOptions);
                  setTrackOptions(null);
                }}
              >
                <Pencil size={22} />
                {t('Edit song')}
              </button>
            )}
            {selectedPlaylist && (
              <>
                <button
                  className="options-action"
                  disabled={selectedPlaylist.trackIds.indexOf(trackOptions.id) <= 0}
                  onClick={async () => {
                    await collections.update(selectedPlaylist.id, {
                      type: 'move',
                      id: trackOptions.id,
                      direction: -1,
                    });
                    setTrackOptions(null);
                  }}
                >
                  <ArrowUp size={22} />
                  {t('Move up in playlist')}
                </button>
                <button
                  className="options-action"
                  disabled={
                    selectedPlaylist.trackIds.indexOf(trackOptions.id) >=
                    selectedPlaylist.trackIds.length - 1
                  }
                  onClick={async () => {
                    await collections.update(selectedPlaylist.id, {
                      type: 'move',
                      id: trackOptions.id,
                      direction: 1,
                    });
                    setTrackOptions(null);
                  }}
                >
                  <ArrowDown size={22} />
                  {t('Move down in playlist')}
                </button>
                <button
                  className="options-action"
                  onClick={async () => {
                    await collections.update(selectedPlaylist.id, {
                      type: 'remove',
                      id: trackOptions.id,
                    });
                    setTrackOptions(null);
                  }}
                >
                  <X size={22} />
                  {t('Remove from playlist')}
                </button>
              </>
            )}
            <button
              className="options-action"
              onClick={() => {
                setRemoveTarget(trackOptions);
                setTrackOptions(null);
              }}
            >
              <Trash2 size={22} />
              {t('Remove from library')}
            </button>
          </Modal>
        )}
        {removeTarget && (
          <Modal
            key="remove-track"
            title={t('Remove this track?')}
            onClose={() => {
              if (!removing) setRemoveTarget(null);
            }}
          >
            <p className="modal-description">
              {t(
                'Remove “{title}” from your library and queue? The original file on your device won’t be changed.',
                { title: removeTarget.title },
              )}
            </p>
            <div className="modal-actions">
              <button
                className="tonal-button"
                disabled={removing}
                onClick={() => setRemoveTarget(null)}
              >
                {t('Keep track')}
              </button>
              <button
                className="danger-button"
                disabled={removing}
                onClick={async () => {
                  setRemoving(true);
                  if (await library.remove(removeTarget.id)) {
                    dispatch({ type: 'remove', id: removeTarget.id });
                    collections.pruneTrack(removeTarget.id);
                    setRemoveTarget(null);
                  }
                  setRemoving(false);
                }}
              >
                {t('Remove track')}
              </button>
            </div>
          </Modal>
        )}
        {editingArtist && (
          <ArtistEditor
            key={`artist-${editingArtist.name}`}
            profile={editingArtist}
            onSave={customizations.saveArtist}
            onClose={() => setEditingArtist(null)}
          />
        )}
        {editingLyrics && (
          <Suspense key={`lyrics-${editingLyrics.id}`} fallback={null}>
            <LyricsEditor
              track={editingLyrics}
              retryAt={library.tracks.reduce(
                (max, t) => Math.max(max, t.lyricsLookup?.retryAt ?? 0),
                0,
              )}
              onSave={library.saveLyrics}
              onClose={() => setEditingLyrics(null)}
            />
          </Suspense>
        )}
        {addingQueue && (
          <AddSongsDialog
            key="add-queue"
            title="Add songs to queue"
            destination="the queue"
            existingIds={player.state.queue}
            tracks={library.tracks}
            onAdd={async (ids) => {
              player.enqueue(ids);
              return true;
            }}
            onClose={() => setAddingQueue(false)}
          />
        )}
        {editingTrack && editorEnabled && (
          <Suspense key={`edit-${editingTrack.id}`} fallback={null}>
            <TrackEditor
              track={editingTrack}
              tracks={library.tracks}
              artistPhotos={artistPhotos}
              onClose={() => setEditingTrack(null)}
              onSave={library.editMetadata}
              onRestore={library.restoreMetadata}
              onRestoreSilence={(id) => library.silence(id, 'restore')}
              onTrim={(bounds) => library.silence(editingTrack.id, 'trim', bounds)}
              onPreview={player.pauseForPreview}
              previewVolume={player.volume}
              onBalance={
                volumeFixEnabled && editingTrack.blob
                  ? () => volumeStatus.requestTrack(editingTrack.id)
                  : undefined
              }
              balanceSupported={volumeStatus.supported}
              onCreateArtist={async (name) => {
                await customizations.saveArtist({ name });
              }}
            />
          </Suspense>
        )}
        {playlistForm && (
          <PlaylistDialog
            key="playlist-form"
            playlist={playlistForm === 'edit' ? selectedPlaylist : undefined}
            tracks={library.tracks}
            preselectedIds={
              playlistForm === 'new' && pendingPlaylistTrack ? [pendingPlaylistTrack.id] : undefined
            }
            onClose={() => {
              setPlaylistForm(null);
              setPendingPlaylistTrack(null);
            }}
            onSave={async (details, trackIds) => {
              if (playlistForm === 'edit' && selectedPlaylist)
                return collections.update(selectedPlaylist.id, { type: 'details', details });
              const saved = await collections.create(details, trackIds);
              if (!saved) return false;
              setPendingPlaylistTrack(null);
              openPlaylist(saved.id);
              return true;
            }}
          />
        )}
        {addingSongs && selectedPlaylist && (
          <AddSongsDialog
            key="add-songs"
            playlist={selectedPlaylist}
            tracks={library.tracks}
            onClose={() => setAddingSongs(false)}
            onAdd={(ids) => collections.update(selectedPlaylist.id, { type: 'add', ids })}
          />
        )}
        {addingTrack && (
          <AddToPlaylistDialog
            key="add-to-playlist"
            track={addingTrack}
            playlists={collections.playlists}
            tracks={library.tracks}
            onClose={() => setAddingTrack(null)}
            onAdd={(id) => collections.update(id, { type: 'add', ids: [addingTrack.id] })}
            onCreate={() => {
              setPendingPlaylistTrack(addingTrack);
              setAddingTrack(null);
              setPlaylistForm('new');
            }}
          />
        )}
        {deletingPlaylist && selectedPlaylist && (
          <Modal
            key="delete-playlist"
            title={t('Delete playlist?')}
            onClose={() => {
              if (!removing) setDeletingPlaylist(false);
            }}
          >
            <p className="modal-description">
              {t('Delete “{name}”? Your songs will stay in the library.', {
                name: selectedPlaylist.name,
              })}
            </p>
            <div className="modal-actions">
              <button
                className="tonal-button"
                disabled={removing}
                onClick={() => setDeletingPlaylist(false)}
              >
                {t('Keep playlist')}
              </button>
              <button
                className="danger-button"
                disabled={removing}
                onClick={async () => {
                  setRemoving(true);
                  if (await collections.remove(selectedPlaylist.id)) {
                    setDeletingPlaylist(false);
                    setPlaylistId(null);
                  }
                  setRemoving(false);
                }}
              >
                {t('Delete playlist')}
              </button>
            </div>
          </Modal>
        )}
      </AnimatePresence>
      {!setupRequired && (error || (library.message && noticeVisible) || library.progress) && (
        <div
          className={`toast ${library.progress ? 'library-update-toast' : ''} ${error ? 'error-toast' : ''}`}
          role={error ? 'alert' : 'status'}
        >
          <div className="toast-main">
            <span>
              {(error ? t(error) : '') ||
                (library.progress
                  ? t('Importing {done} of {total} files…', {
                      done: library.progress.done,
                      total: library.progress.total,
                    })
                  : library.message)}
            </span>
            {library.progress && (
              <button type="button" className="cancel-import-button" onClick={library.cancelImport}>
                <X size={14} aria-hidden="true" />
                {t('Cancel import')}
              </button>
            )}
            {library.progress && (
              <div className="library-update-status">
                <div
                  className="library-update-track"
                  role="progressbar"
                  aria-label="Updating your library"
                  aria-valuemin={0}
                  aria-valuemax={library.progress.total}
                  aria-valuenow={library.progress.done}
                >
                  <motion.span
                    animate={{
                      scaleX: library.progress.total
                        ? library.progress.done / library.progress.total
                        : 0,
                    }}
                    transition={animation.fast}
                  />
                </div>
              </div>
            )}
            {!library.progress && (
              <button
                className="icon-button"
                aria-label={t('Dismiss notification')}
                onClick={() => {
                  library.setError('');
                  collections.setError('');
                  customizations.setError('');
                  player.setError('');
                  setNoticeVisible(false);
                }}
              >
                <X size={20} />
              </button>
            )}
          </div>
        </div>
      )}
      {library.importReport && importReportShown && !setupActive && (
        <ImportReportDialog
          report={library.importReport}
          tracks={library.tracks}
          onClose={library.dismissImportReport}
          onRetryFailed={library.retryFailedImport}
          onOpenStorage={() => {
            library.dismissImportReport();
            openSettings('storage');
          }}
        />
      )}
      {dragging && (
        <div className="drop-overlay">
          <FolderOpen size={48} />
          <h2>{busy ? t('Import in progress') : t('Add music')}</h2>
          <p>{busy ? t('Wait for this import to finish.') : t('Drop your audio files here.')}</p>
        </div>
      )}
    </div>
  );
}
