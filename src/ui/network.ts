import { useSyncExternalStore } from 'react';

export const OFFLINE_TEXT = 'Offline';
export const ONLINE_FEATURES_KEY = 'wave-automatic-online';
const CHANGE = 'wave-online-features-change';
let fallbackEnabled = true;
const activeRequests = new Set<AbortController>();

/** A separate choice from browser connectivity; saved individual options are never changed. */
export function onlineFeaturesEnabled(): boolean {
  try {
    const saved = localStorage.getItem(ONLINE_FEATURES_KEY);
    return saved === null ? fallbackEnabled : saved !== 'false';
  } catch {
    return fallbackEnabled;
  }
}

export function setOnlineFeatures(enabled: boolean) {
  fallbackEnabled = enabled;
  try {
    localStorage.setItem(ONLINE_FEATURES_KEY, String(enabled));
  } catch {
    // The current tab still respects the choice when storage is unavailable.
  }
  if (!enabled) for (const request of activeRequests) request.abort();
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(CHANGE));
}

export function subscribeOnlineFeatures(listener: () => void) {
  const changed = (event: StorageEvent) => {
    if (event.key !== ONLINE_FEATURES_KEY && event.key !== null) return;
    if (!onlineFeaturesEnabled()) for (const request of activeRequests) request.abort();
    listener();
  };
  window.addEventListener(CHANGE, listener);
  window.addEventListener('storage', changed);
  return () => {
    window.removeEventListener(CHANGE, listener);
    window.removeEventListener('storage', changed);
  };
}

export function useOnlineFeatures(): boolean {
  return useSyncExternalStore(subscribeOnlineFeatures, onlineFeaturesEnabled, () => true);
}

const subscribe = (listener: () => void) => {
  window.addEventListener('online', listener);
  window.addEventListener('offline', listener);
  const unsubscribe = subscribeOnlineFeatures(listener);
  return () => {
    window.removeEventListener('online', listener);
    window.removeEventListener('offline', listener);
    unsubscribe();
  };
};

const snapshot = () =>
  onlineFeaturesEnabled() && (typeof navigator === 'undefined' || navigator.onLine !== false);

export function useOnline(): boolean {
  return useSyncExternalStore(subscribe, snapshot, () => true);
}

/** Requests to optional services are stopped when the listener switches online features off. */
export async function onlineFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  if (!onlineFeaturesEnabled()) throw new DOMException('Online features are off', 'AbortError');
  const controller = new AbortController();
  activeRequests.add(controller);
  const signal = init?.signal ?? (input instanceof Request ? input.signal : undefined);
  const abort = () => controller.abort();
  signal?.addEventListener('abort', abort, { once: true });
  if (signal?.aborted) controller.abort();
  // Keep the controller briefly after headers, while response bodies are being read.
  const release = () => {
    activeRequests.delete(controller);
    signal?.removeEventListener('abort', abort);
  };
  try {
    const response = await fetch(input, { ...init, signal: controller.signal });
    setTimeout(release, 30_000);
    return response;
  } catch (error) {
    release();
    throw error;
  }
}

/** Remote pictures are optional; local data and blob URLs remain usable. */
export function availableArtwork(url: string | undefined, online: boolean): string | undefined {
  if (!url) return undefined;
  return online || /^(?:data:|blob:)/iu.test(url) ? url : undefined;
}

export function networkLabel(online: boolean, label: string): string {
  return online ? label : OFFLINE_TEXT;
}

export function networkAriaLabel(online: boolean, label: string): string | undefined {
  return online ? undefined : `${label}: ${OFFLINE_TEXT.toLowerCase()}`;
}
