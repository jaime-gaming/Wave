import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { makeTrack } from '../test/fixtures';
import { TrackEditor } from './TrackEditor';

const api = vi.hoisted(() => ({ apple: vi.fn(), brainz: vi.fn(), deezer: vi.fn() }));
vi.mock('../services/catalogue', () => ({
  searchCatalogue: api.apple,
  preferredCountry: () => 'US',
  downloadCover: vi.fn(),
}));
vi.mock('../services/musicBrainz', () => ({
  searchMusicBrainz: api.brainz,
  searchDeezer: api.deezer,
}));

it('shows catalogue results as each provider responds and cancels the remainder', async () => {
  let finishApple!: (value: unknown[]) => void;
  let finishBrainz!: (value: unknown[]) => void;
  let finishDeezer!: (value: unknown[]) => void;
  api.apple.mockImplementation(
    () =>
      new Promise((resolve) => {
        finishApple = resolve;
      }),
  );
  api.brainz.mockImplementation(
    () =>
      new Promise((resolve) => {
        finishBrainz = resolve;
      }),
  );
  api.deezer.mockImplementation(
    () =>
      new Promise((resolve) => {
        finishDeezer = resolve;
      }),
  );
  const user = userEvent.setup();
  const view = render(
    <TrackEditor track={makeTrack()} onClose={vi.fn()} onSave={vi.fn()} onRestore={vi.fn()} />,
  );
  await user.click(screen.getByRole('button', { name: /Find song details/ }));
  const signal = api.apple.mock.calls[0][1].signal as AbortSignal;
  expect(api.brainz.mock.calls[0][1]).toBe(signal);
  finishApple([{ title: 'Signal', artist: 'Wave Tests', album: 'Example' }]);
  await screen.findByText(/Wave Tests · Apple Music · Example/);
  expect(screen.getByRole('button', { name: 'Cancel search' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Cancel search' }));
  expect(signal.aborted).toBe(true);
  expect(screen.getByText(/Results already found are kept/)).toBeVisible();
  finishBrainz([{ title: 'Stale result', artist: 'Artist', album: '' }]);
  finishDeezer([]);
  await waitFor(() => expect(screen.queryByText('Stale result')).not.toBeInTheDocument());
  expect(screen.getByText(/Wave Tests · Apple Music · Example/)).toBeVisible();
  view.unmount();
});
