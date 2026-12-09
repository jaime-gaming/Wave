import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { AddSongsDialog } from './PlaylistDialog';
import { ReorderSongs } from './ReorderSongs';
import { makeTrack } from '../test/fixtures';

it('selects a song when clicking its artist text', async () => {
  render(
    <AddSongsDialog tracks={[makeTrack({ artist: 'A, B' })]} onAdd={vi.fn()} onClose={vi.fn()} />,
  );
  await userEvent.click(screen.getByText(/A, B/));
  expect(screen.getByRole('checkbox')).toBeChecked();
});

it('opens an artist from the order dialog without changing the order', async () => {
  const onArtist = vi.fn();
  render(
    <ReorderSongs
      name="List"
      tracks={[makeTrack({ artist: 'A, B' })]}
      onSave={vi.fn()}
      onClose={vi.fn()}
      onArtist={onArtist}
    />,
  );
  await userEvent.click(screen.getByRole('button', { name: 'Open artist B' }));
  expect(onArtist).toHaveBeenCalledWith('B');
});
