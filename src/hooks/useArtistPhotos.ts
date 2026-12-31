import { useCallback, useEffect, useRef, useState } from 'react';
import { artistCaseKey, artistCredits } from '../domain/collections';
import { canonical, mainArtist } from '../domain/lyricsMatch';
import { downloadArtistPhoto } from '../services/artistPhoto';
import { searchWikipediaArtistImage } from '../services/artistImages';
import { searchDeezer } from '../services/musicBrainz';
import { readArtwork } from '../data/artwork';
import type { ArtistProfile, Track } from '../domain/types';

export function useArtistPhotos(
  tracks: Track[],
  profiles: ArtistProfile[],
  save: (name: string, artwork: string) => Promise<boolean>,
) {
  const [progress, setProgress] = useState<{ done: number; total: number; found: number } | null>(
    null,
  );
  const controller = useRef<AbortController | null>(null);
  const attempted = useRef(new Set<string>());
  const automatic = useRef(false);
  const [searching, setSearching] = useState(false);
  useEffect(() => () => controller.current?.abort(), []);
  const cancel = useCallback(() => controller.current?.abort(), []);
  const cancelAutomatic = useCallback(() => {
    if (automatic.current) controller.current?.abort();
  }, []);
  const find = useCallback(
    async (onlyNew = false) => {
      if (controller.current) return;
      const known = new Set(
        profiles.filter((item) => item.artwork).map((item) => artistCaseKey(item.name)),
      );
      const names = new Map<string, string>();
      for (const track of tracks) {
        for (const name of artistCredits(track.artist)) {
          const key = artistCaseKey(name);
          if (
            key &&
            key !== 'unknown artist' &&
            !known.has(key) &&
            (!onlyNew || !attempted.current.has(key))
          )
            names.set(key, name);
        }
      }
      const all = [...names.values()];
      if (!all.length) return;
      const abort = new AbortController();
      controller.current = abort;
      automatic.current = onlyNew;
      setSearching(true);
      let done = 0,
        found = 0;
      setProgress({ done, total: all.length, found });
      try {
        const trySave = async (artist: string, url: string): Promise<boolean> => {
          const image = await downloadArtistPhoto(url, abort.signal);
          if (!image || abort.signal.aborted) return false;
          try {
            const artwork = await readArtwork(image);
            return !abort.signal.aborted && (await save(artist, artwork));
          } catch {
            return false;
          }
        };
        for (const name of all) {
          if (abort.signal.aborted) break;
          const key = artistCaseKey(name);
          attempted.current.add(key);
          const tried = new Set<string>();
          const nameKey = canonical(mainArtist(name));
          let saved = false;
          for (const artistsOnly of [true, false]) {
            const results = await searchDeezer(name, abort.signal, undefined, artistsOnly);
            for (const item of results) {
              const url = item.artistArtworkUrl;
              const itemKey = canonical(mainArtist(item.artist));
              if (
                abort.signal.aborted ||
                !url ||
                tried.has(url) ||
                (itemKey !== nameKey && artistCaseKey(item.artist) !== key)
              )
                continue;
              tried.add(url);
              if (await trySave(name, url)) {
                found++;
                saved = true;
                break;
              }
            }
            if (saved || abort.signal.aborted) break;
          }
          // Deezer has no picture for this artist; try Wikipedia's lead image.
          if (!saved && !abort.signal.aborted) {
            for (const item of await searchWikipediaArtistImage(name, abort.signal)) {
              if (abort.signal.aborted) break;
              if (tried.has(item.imageUrl)) continue;
              tried.add(item.imageUrl);
              if (await trySave(name, item.imageUrl)) {
                found++;
                saved = true;
                break;
              }
            }
          }
          if (abort.signal.aborted) {
            attempted.current.delete(key);
            break;
          }
          setProgress({ done: ++done, total: all.length, found });
          await new Promise((resolve) => setTimeout(resolve, 350));
        }
      } finally {
        controller.current = null;
        automatic.current = false;
        if (abort.signal.aborted) setProgress(null);
        setSearching(false);
      }
    },
    [tracks, profiles, save],
  );
  return { find, cancel, cancelAutomatic, progress, searching };
}
