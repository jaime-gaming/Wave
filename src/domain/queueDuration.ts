import { formatTime } from './types';

export function formatQueueDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return formatTime(0);
  if (seconds < 3600) return formatTime(seconds);
  const minutes = Math.floor(seconds / 60);
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}
