import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { makeTrack } from '../test/fixtures';
import { collectAlbums } from '../domain/collections';
import { AlbumHeader } from './AlbumHeader';

const tracks = [
  makeTrack({
    id: 'a',
    title: 'One',
    album: 'Night drive',
    artist: 'M83',
    duration: 200,
    addedAt: 3,
  }),
  makeTrack({
    id: 'b',
    title: 'Two',
    album: 'Night drive',
    artist: 'M83',
    duration: 240,
    addedAt: 5,
  }),
];

function album() {
  const [group] = collectAlbums(tracks);
  return group;
}

describe('AlbumHeader', () => {
  it('introduces the album with its title, artist, song count and duration', () => {
    render(<AlbumHeader album={album()} onBack={vi.fn()} />);
    expect(screen.getByRole('heading', { name: 'Night drive' })).toBeInTheDocument();
    expect(screen.getByText('M83')).toBeInTheDocument();
    expect(screen.getByText(/Album/)).toBeInTheDocument();
    expect(screen.getByText(/2 songs/i)).toBeInTheDocument();
  });

  it('goes back to the albums grid', async () => {
    const user = userEvent.setup();
    const onBack = vi.fn();
    render(<AlbumHeader album={album()} onBack={onBack} />);
    await user.click(screen.getByRole('button', { name: /back to albums/i }));
    expect(onBack).toHaveBeenCalled();
  });
});
