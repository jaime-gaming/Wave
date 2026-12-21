import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { AddSongsDialog } from './PlaylistDialog';
import { PlaylistSongs } from './PlaylistSongs';
import { makeTrack } from '../test/fixtures';

it('selects a song when clicking its artist text', async () => {
  render(
    <AddSongsDialog tracks={[makeTrack({ artist: 'A, B' })]} onAdd={vi.fn()} onClose={vi.fn()} />,
  );
  await userEvent.click(screen.getByText(/A, B/));
  expect(screen.getByRole('checkbox')).toBeChecked();
});

it('opens an artist from a reorderable song list without changing the order', async () => {
  const onArtist = vi.fn();
  render(
    <PlaylistSongs
      tracks={[makeTrack({ artist: 'A, B' })]}
      playing={false}
      onPlay={vi.fn()}
      onFavorite={vi.fn()}
      onMore={vi.fn()}
      onArtist={onArtist}
      onSave={vi.fn()}
    />,
  );
  await userEvent.click(screen.getByRole('button', { name: 'Open artist B' }));
  expect(onArtist).toHaveBeenCalledWith('B');
});
