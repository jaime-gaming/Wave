import { useCallback, useEffect, useRef, useState } from 'react';
import {
  bestRelease,
  confirmedRoleRelease,
  catalogueFallbackQueries,
  catalogueQuery,
  detailsPatch,
  needsDetails,
  type CatalogueRelease,
} from '../domain/catalogue';
import { downloadCover, preferredCountry, searchCatalogue } from '../services/catalogue';
import { readArtwork } from '../data/artwork';
import { searchDeezer, searchMusicBrainz } from '../services/musicBrainz';
import { markDetailsChecked } from '../data/library';
import type { Track } from '../domain/types';
import { rolesReviewKey } from '../domain/metadata';

export const DETAILS_FLAG = 'wave-complete-details';

export const DETAILS_RETRY_MS = 7 * 24 * 60 * 60_000;

export const DETAILS_BATCH = 12;

export const DETAILS_GAP_MS = 700;
export const DETAILS_BREAK_MS = 20_000;

export function detailsEnabled(): boolean {
  try {
    return localStorage.getItem(DETAILS_FLAG) === 'on';
  } catch {
    return false;
  }
}

export function setDetailsEnabled(enabled: boolean) {
  try {
    localStorage.setItem(DETAILS_FLAG, enabled ? 'on' : 'off');
  } catch {}
}

export function detailsQueue(
  tracks: Track[],
  now = Date.now(),
  excluded: ReadonlySet<string> = new Set(),
  verifyRoles = false,
  ignoreChecked = false,
): Track[] {
  const worth = tracks.filter((track) => {
    const verifyComplete =
      verifyRoles &&
      !track.editedAt &&
      track.source !== 'youtube' &&
      track.rolesReviewed !== rolesReviewKey(track) &&
      track.duration > 0 &&
      !!track.title.trim() &&
      !!track.artist.trim();
    if (excluded.has(track.id) || (!needsDetails(track) && !verifyComplete)) return false;
    if (!ignoreChecked && track.detailsCheckedAt && now - track.detailsCheckedAt < DETAILS_RETRY_MS)
      return false;
    return true;
  });
  const missing = (track: Track) => (track.artwork ? 0 : 2) + (track.year ? 0 : 1);
  return worth.sort((left, right) => missing(right) - missing(left)).slice(0, DETAILS_BATCH);
}

/** Only compare candidates already matched to this recording; absent data is not disagreement. */
export function catalogueDisagreements(matches: CatalogueRelease[]) {
  const normalized = (value: string) =>
    value
      .normalize('NFKC')
      .toLocaleLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim();
  const different = (values: (string | undefined)[]) => {
    const present = values
      .filter((value): value is string => !!value?.trim())
      .map(normalized)
      .filter(Boolean);
    return new Set(present).size > 1;
  };
  return {
    album: different(matches.map((match) => match.album)),
    year: new Set(matches.flatMap((match) => (match.year ? [match.year] : []))).size > 1,
    genre: different(matches.map((match) => match.genre)),
  };
}

export function useCatalogueDetails({
  tracks,
  onUpdate,
  enabled = detailsEnabled(),
  online = true,
  automaticEnabled = true,
  verifyRoles = false,
  contrastCatalogues = false,
}: {
  tracks: Track[];

  onUpdate: (id: string, patch: Record<string, unknown>, expected: Track) => Promise<Track | null>;
  enabled?: boolean;
  online?: boolean;
  automaticEnabled?: boolean;
  verifyRoles?: boolean;
  contrastCatalogues?: boolean;
}) {
  const [filling, setFilling] = useState(0);
  const [completed, setCompleted] = useState(0);
  const [breakUntil, setBreakUntil] = useState(0);
  const asked = useRef(new Set<string>());
  const running = useRef(false);
  const active = useRef<AbortController | null>(null);
  const activeAutomatic = useRef(false);
  useEffect(() => {
    if (!enabled || !online) active.current?.abort();
    return () => active.current?.abort();
  }, [enabled, online, contrastCatalogues]);

  useEffect(() => {
    if (!automaticEnabled && activeAutomatic.current) active.current?.abort();
  }, [automaticEnabled]);

  const run = useCallback(
    async (manual = false) => {
      if (
        !enabled ||
        !online ||
        (!manual && !automaticEnabled) ||
        running.current ||
        Date.now() < breakUntil
      )
        return;
      const queue = detailsQueue(tracks, Date.now(), asked.current, verifyRoles, manual);
      if (!queue.length) return;
      running.current = true;
      const controller = new AbortController();
      active.current = controller;
      activeAutomatic.current = !manual;
      const signal = controller.signal;
      setFilling(queue.length);
      const country = preferredCountry();
      try {
        for (const track of queue) {
          if (signal.aborted) break;
          asked.current.add(track.id);
          const query = catalogueQuery(track);
          if (!query) {
            await markDetailsChecked(track.id);
            continue;
          }
          let attempts = 0;
          let failures = 0;
          let providerDelay = 0;
          const unavailable = (retryAfterMs?: number) => {
            failures++;
            providerDelay = Math.max(providerDelay, retryAfterMs ?? 0);
          };
          attempts++;
          let releases = await searchCatalogue(query, {
            country,
            signal,
            onUnavailable: unavailable,
          });
          let apple = [...releases];
          let deezer: CatalogueRelease[] = [];
          let musicBrainz: CatalogueRelease[] = [];
          let release: CatalogueRelease | undefined =
            confirmedRoleRelease(track, releases) ?? bestRelease(track, releases);
          if (!release && !signal.aborted && failures === 0) {
            for (const fallback of catalogueFallbackQueries(track)) {
              attempts++;
              const results = await searchCatalogue(fallback, {
                country,
                signal,
                onUnavailable: unavailable,
              });
              apple = [...apple, ...results];
              releases = [...releases, ...results];
              release = confirmedRoleRelease(track, releases) ?? bestRelease(track, releases);
              if (release || signal.aborted || failures > 0) break;
            }
          }
          if ((!release || contrastCatalogues) && !signal.aborted) {
            attempts++;
            const beforeDeezer = failures;
            deezer = await searchDeezer(query, signal, unavailable);
            if (!release && !deezer.length && !signal.aborted && failures === beforeDeezer) {
              const fallback = catalogueFallbackQueries(track)[0];
              if (fallback) {
                attempts++;
                deezer = await searchDeezer(fallback, signal, unavailable);
              }
            }
            releases = [...releases, ...deezer];
            release = confirmedRoleRelease(track, releases) ?? bestRelease(track, releases);
          }
          if (contrastCatalogues && !signal.aborted) {
            musicBrainz = await searchMusicBrainz(query, signal);
            releases = [...releases, ...musicBrainz];
            // Check all candidates together, so an original-orientation match from one
            // provider prevents an unsafe role swap suggested by another.
            release = confirmedRoleRelease(track, releases) ?? bestRelease(track, releases);
          }
          if (signal.aborted) break;
          // Do not apply a conflicting role swap even if it scored well in isolation.
          if (
            release &&
            confirmedRoleRelease(track, [release]) &&
            !confirmedRoleRelease(track, releases)
          ) {
            release = undefined;
          }
          if (!release) {
            if (attempts > 0 && failures > 0) {
              asked.current.delete(track.id);
              setBreakUntil(Date.now() + Math.max(DETAILS_BREAK_MS, providerDelay));
              break;
            }
            await markDetailsChecked(track.id);
            await new Promise((resolve) => setTimeout(resolve, DETAILS_GAP_MS));
            continue;
          }
          const { patch, filled } = detailsPatch(track, release);
          const candidates = contrastCatalogues
            ? [apple, deezer, musicBrainz].flatMap((source) => {
                const match = confirmedRoleRelease(track, source) ?? bestRelease(track, source);
                return match ? [match] : [];
              })
            : [];
          const disagreement = catalogueDisagreements(candidates);
          const remove = (field: keyof typeof patch, label: string) => {
            delete patch[field];
            const index = filled.indexOf(label);
            if (index >= 0) filled.splice(index, 1);
          };
          if (disagreement.album) {
            remove('album', 'album');
            remove('trackNumber', 'order');
            delete patch.discNumber;
          }
          if (disagreement.year) remove('year', 'year');
          if (disagreement.genre) {
            delete patch.genres;
            for (const label of ['genre', 'genres']) {
              const index = filled.indexOf(label);
              if (index >= 0) filled.splice(index, 1);
            }
          }

          if (!disagreement.album && !track.artwork && release.artworkUrl) {
            const file = await downloadCover(release.artworkUrl, signal);
            if (file) {
              try {
                patch.artwork = await readArtwork(file);
                filled.push('cover');
              } catch {}
            }
          }
          if (signal.aborted) break;
          const updated = filled.length ? await onUpdate(track.id, patch, track) : null;
          if (!updated) await markDetailsChecked(track.id);
          if (updated && filled.length) setCompleted((count) => count + 1);
          await new Promise((resolve) => setTimeout(resolve, DETAILS_GAP_MS));
        }
      } catch {
        if (!signal.aborted) setBreakUntil(Date.now() + DETAILS_BREAK_MS);
      } finally {
        running.current = false;
        if (active.current === controller) {
          active.current = null;
          activeAutomatic.current = false;
        }
        if (signal.aborted) asked.current.clear();
        setFilling(0);
      }
    },
    [
      enabled,
      online,
      automaticEnabled,
      onUpdate,
      tracks,
      verifyRoles,
      contrastCatalogues,
      breakUntil,
    ],
  );

  useEffect(() => {
    if (!enabled || !online || !automaticEnabled || filling || breakUntil > Date.now()) return;

    const timer = setTimeout(() => void run(), 1_500);
    return () => clearTimeout(timer);
  }, [enabled, online, automaticEnabled, run, filling, breakUntil]);

  useEffect(() => {
    if (!breakUntil) return;
    const timer = setTimeout(
      () => {
        asked.current.clear();
        setBreakUntil(0);
      },
      Math.max(0, breakUntil - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [breakUntil]);

  const lookUp = useCallback(() => {
    asked.current.clear();
    return run(true);
  }, [run]);

  return { filling, completed, lookUp, takingBreak: breakUntil !== 0, online };
}

export function detailsSummary(tracks: Track[]): { incomplete: number; complete: number } {
  let incomplete = 0;
  for (const track of tracks) if (needsDetails(track)) incomplete++;
  return { incomplete, complete: tracks.length - incomplete };
}
