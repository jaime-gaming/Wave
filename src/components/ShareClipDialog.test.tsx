import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { ShareClipDialog } from './ShareClipDialog';
import { makeTrack } from '../test/fixtures';
import { renderShareClip } from '../services/shareClip';

vi.mock('../services/shareClip', () => ({
  renderShareClip: vi.fn(),
  renderShareClipPreview: vi.fn().mockResolvedValue(undefined),
}));
it('prepares a clip and makes a downloadable file available', async () => {
  vi.mocked(renderShareClip).mockResolvedValue(
    new File(['video'], 'wave-clip.mp4', { type: 'video/mp4' }),
  );
  const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:clip');
  const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  const view = render(<ShareClipDialog track={makeTrack()} onClose={vi.fn()} />);
  await userEvent.click(screen.getByRole('button', { name: 'Create clip' }));
  expect(await screen.findByRole('link', { name: 'Download clip' })).toHaveAttribute(
    'download',
    'wave-clip.mp4',
  );
  expect(screen.getByLabelText('Clip preview')).toHaveAttribute('src', 'blob:clip');
  view.unmount();
  expect(revoke).toHaveBeenCalledWith('blob:clip');
  create.mockRestore();
  revoke.mockRestore();
});
it('cancels a pending recording on close', async () => {
  let signal: AbortSignal | undefined;
  vi.mocked(renderShareClip).mockImplementation((_track, s) => {
    signal = s;
    return new Promise(() => {});
  });
  const close = vi.fn();
  render(<ShareClipDialog track={makeTrack()} onClose={close} />);
  await userEvent.click(screen.getByRole('button', { name: 'Create clip' }));
  expect(screen.getByRole('status')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Close dialog' }));
  expect(signal?.aborted).toBe(true);
  expect(close).toHaveBeenCalled();
});
