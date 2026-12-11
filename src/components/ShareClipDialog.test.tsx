import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { ShareClipDialog } from './ShareClipDialog';
import { makeTrack } from '../test/fixtures';
import { renderShareClip, renderShareClipPreview } from '../services/shareClip';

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

it('downloads on desktop without presenting WhatsApp sharing', async () => {
  vi.mocked(renderShareClip).mockResolvedValue(
    new File(['video'], 'wave-clip.mp4', { type: 'video/mp4' }),
  );
  const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:desktop-clip');
  const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  const view = render(<ShareClipDialog track={makeTrack()} onClose={vi.fn()} />);
  expect(screen.getByRole('dialog', { name: 'Download a clip' })).toBeInTheDocument();
  expect(screen.queryByText(/WhatsApp/)).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Create clip' }));
  expect(await screen.findByRole('link', { name: 'Download clip' })).toBeInTheDocument();
  expect(click).toHaveBeenCalledOnce();
  expect(screen.queryByRole('button', { name: 'Share clip' })).not.toBeInTheDocument();
  view.unmount();
  click.mockRestore();
  create.mockRestore();
  revoke.mockRestore();
});

it('shows progress and immediately plays the completed clip', async () => {
  const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  let update: ((value: number) => void) | undefined;
  let finish: ((file: File) => void) | undefined;
  vi.mocked(renderShareClip).mockImplementation((_track, _signal, onProgress) => {
    update = onProgress;
    return new Promise((resolve) => {
      finish = resolve;
    });
  });
  const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:clip');
  const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  const view = render(<ShareClipDialog track={makeTrack()} onClose={vi.fn()} mobileSharing />);
  await userEvent.click(screen.getByRole('button', { name: 'Create clip' }));
  act(() => update?.(0.45));
  expect(screen.getByRole('progressbar', { name: 'Clip progress' })).toHaveValue(0.45);
  act(() => finish?.(new File(['video'], 'clip.webm', { type: 'video/webm' })));
  expect(await screen.findByRole('link', { name: 'Download clip' })).toBeInTheDocument();
  expect(screen.getByLabelText('Clip preview')).toHaveAttribute('autoplay');
  // The autoplay call happens in an effect after the completed clip is shown;
  // wait for it rather than racing the commit.
  await waitFor(() => expect(play).toHaveBeenCalled());
  expect(screen.getByRole('button', { name: 'Play clip' })).toBeInTheDocument();
  view.unmount();
  play.mockRestore();
  create.mockRestore();
  revoke.mockRestore();
});

it('shows the design and explains it before creating a video', () => {
  vi.mocked(renderShareClip).mockClear();
  const track = makeTrack();
  render(<ShareClipDialog track={track} onClose={vi.fn()} />);
  expect(screen.getByRole('img', { name: 'Clip design preview' })).toBeInTheDocument();
  expect(screen.getByText('Made with Wave')).toBeInTheDocument();
  expect(screen.getByText(/25-second clip with your cover/)).toBeInTheDocument();
  expect(renderShareClipPreview).toHaveBeenCalledWith(expect.any(HTMLCanvasElement), track, 'glow');
  expect(renderShareClip).not.toHaveBeenCalled();
});

it('offers a play button when automatic playback is blocked', async () => {
  vi.mocked(renderShareClip).mockResolvedValue(
    new File(['video'], 'clip.webm', { type: 'video/webm' }),
  );
  const play = vi
    .spyOn(HTMLMediaElement.prototype, 'play')
    .mockRejectedValue(new DOMException('Blocked', 'NotAllowedError'));
  const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:clip');
  const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  const view = render(<ShareClipDialog track={makeTrack()} onClose={vi.fn()} mobileSharing />);
  await userEvent.click(screen.getByRole('button', { name: 'Create clip' }));
  expect(await screen.findByText('Press play to watch your clip.')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Play clip' })).toBeEnabled();
  view.unmount();
  play.mockRestore();
  create.mockRestore();
  revoke.mockRestore();
});

it('scrubs without blaring audio; only Listen and the end of a drag play it', async () => {
  const track = makeTrack({ duration: 90 });
  const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  vi.mocked(renderShareClip).mockClear();
  render(<ShareClipDialog track={track} onClose={vi.fn()} />);
  await userEvent.click(screen.getByRole('button', { name: 'Choose myself' }));
  fireEvent.change(screen.getByRole('slider', { name: /Start at/ }), { target: { value: '30' } });
  expect(play).not.toHaveBeenCalled();
  const timeline = document.querySelector('.clip-timeline') as HTMLElement;
  fireEvent.pointerDown(timeline, { clientX: 40, pointerId: 1 });
  fireEvent.pointerMove(timeline, { clientX: 80, pointerId: 1 });
  expect(play).not.toHaveBeenCalled();
  fireEvent.pointerUp(timeline, { clientX: 80, pointerId: 1 });
  expect(play).toHaveBeenCalledTimes(1);
  play.mockRestore();
});

it('uses the chosen look and moment when making a clip', async () => {
  const track = makeTrack({ duration: 90 });
  vi.mocked(renderShareClip).mockImplementation(() => new Promise(() => {}));
  const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:source');
  const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  const view = render(<ShareClipDialog track={track} onClose={vi.fn()} />);
  await userEvent.click(screen.getByRole('button', { name: /Soft/ }));
  expect(screen.getByRole('button', { name: /Soft/ })).toHaveAttribute('aria-pressed', 'true');
  expect(renderShareClipPreview).toHaveBeenLastCalledWith(
    expect.any(HTMLCanvasElement),
    track,
    'soft',
  );
  await userEvent.click(screen.getByRole('button', { name: 'Choose myself' }));
  fireEvent.change(screen.getByRole('slider', { name: /Start at/ }), { target: { value: '40' } });
  expect(screen.getAllByText('0:40')).toHaveLength(2);
  expect(screen.getByText('1:05')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Move back 5 seconds' })).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Create clip' }));
  expect(renderShareClip).toHaveBeenLastCalledWith(
    track,
    expect.any(AbortSignal),
    expect.any(Function),
    { look: 'soft', startAt: 40 },
  );
  view.unmount();
  create.mockRestore();
  revoke.mockRestore();
});
