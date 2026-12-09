import { useSyncExternalStore } from 'react';

const query = '(hover: none) and (pointer: coarse)';
function subscribe(notify: () => void) {
  const media = window.matchMedia?.(query);
  media?.addEventListener('change', notify);
  return () => media?.removeEventListener('change', notify);
}
function snapshot() {
  return window.matchMedia?.(query).matches ?? false;
}
export function useMobileClipSharing() {
  return useSyncExternalStore(subscribe, snapshot, () => false);
}
