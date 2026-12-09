import { useEffect, useRef } from 'react';

const KEY = 'wave-playing-tab-v1';
type Claim = { id: string; time: number };
function parse(value: unknown): Claim | null {
  if (!value || typeof value !== 'object') return null;
  const claim = value as Partial<Claim>;
  return typeof claim.id === 'string' &&
    claim.id.length > 0 &&
    claim.id.length <= 100 &&
    typeof claim.time === 'number' &&
    Number.isSafeInteger(claim.time) &&
    claim.time > 0
    ? { id: claim.id, time: claim.time }
    : null;
}
function newer(a: Claim, b: Claim) {
  return a.time > b.time || (a.time === b.time && a.id > b.id);
}

/** Only a tab that starts playback claims ownership; pausing never starts another tab. */
export function usePlaybackExclusivity(playing: boolean, interrupted: () => void) {
  const id = useRef('');
  const claim = useRef<Claim | null>(null);
  const callback = useRef(interrupted);
  const channel = useRef<BroadcastChannel | null>(null);
  useEffect(() => {
    callback.current = interrupted;
  }, [interrupted]);
  useEffect(() => {
    if (!id.current)
      id.current = `tab-${Math.random().toString(36).slice(2)}-${Date.now().toString(36)}`;
    const publish = (value: Claim) => {
      try {
        channel.current?.postMessage(value);
      } catch {
        /* Storage is the fallback. */
      }
      try {
        localStorage.setItem(KEY, JSON.stringify(value));
      } catch {
        /* BroadcastChannel is the fallback. */
      }
    };
    const receive = (value: unknown) => {
      const other = parse(value),
        ours = claim.current;
      if (!other || !ours || other.id === ours.id) return;
      if (newer(other, ours)) {
        claim.current = null;
        callback.current();
      } else if (newer(ours, other)) publish(ours);
    };
    try {
      channel.current = new BroadcastChannel(KEY);
      channel.current.onmessage = (event) => receive(event.data);
    } catch {
      channel.current = null;
    }
    const storage = (event: StorageEvent) => {
      if (event.key !== KEY || !event.newValue) return;
      try {
        receive(JSON.parse(event.newValue));
      } catch {
        /* Ignore malformed messages. */
      }
    };
    window.addEventListener('storage', storage);
    return () => {
      window.removeEventListener('storage', storage);
      channel.current?.close();
      channel.current = null;
      claim.current = null;
    };
  }, []);
  useEffect(() => {
    if (!playing) {
      claim.current = null;
      return;
    }
    let previous: Claim | null = null;
    try {
      previous = parse(JSON.parse(localStorage.getItem(KEY) ?? 'null'));
    } catch {
      /* Optional storage. */
    }
    const value = { id: id.current, time: Math.max(Date.now(), (previous?.time ?? 0) + 1) };
    claim.current = value;
    try {
      channel.current?.postMessage(value);
    } catch {
      /* Storage is the fallback. */
    }
    try {
      localStorage.setItem(KEY, JSON.stringify(value));
    } catch {
      /* BroadcastChannel is the fallback. */
    }
  }, [playing]);
}
