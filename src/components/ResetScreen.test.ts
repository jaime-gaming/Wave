import { afterEach, expect, it, vi } from 'vitest';
import { startReset } from './ResetScreen';
import { clearWaveData } from '../data/reset';
import { W } from '../domain/waveWordmark';

vi.mock('../data/reset', () => ({ clearWaveData: vi.fn(), RESET_MARKER: 'reset-test' }));
afterEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
});
it('uses the Wave mark during reset and respects the animation preference', () => {
  vi.mocked(clearWaveData).mockReturnValue(new Promise(() => {}));
  localStorage.setItem('wave-animations-enabled', 'false');
  const root = document.createElement('div');
  startReset(root);
  expect(root.querySelector('.reset-screen')).toHaveClass('no-motion');
  expect(root.querySelector('.reset-indicator path')).toHaveAttribute('d', W);
  expect(root.querySelector('[role=status]')).toHaveTextContent('One moment');
});
it('keeps the recovery choices available if reset fails', async () => {
  vi.mocked(clearWaveData).mockRejectedValue(new Error('blocked'));
  const root = document.createElement('div');
  startReset(root);
  await vi.waitFor(() =>
    expect(root.querySelector('[role=alert]')).toHaveTextContent('Reset could not finish'),
  );
  expect(root.querySelectorAll('button')).toHaveLength(2);
  expect(root.querySelector<SVGElement>('.reset-indicator')?.style.display).toBe('none');
});
