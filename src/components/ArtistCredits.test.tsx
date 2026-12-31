import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ArtistCredits } from './ArtistCredits';
import { AlbumCard } from './CollectionCard';
import { collectAlbums } from '../domain/collections';
import { makeTrack } from '../test/fixtures';

describe('artist credits', () => {
  it('opens each artist separately and leaves the comma outside both controls', async () => {
    const onArtist = vi.fn();
    const { container } = render(<ArtistCredits artist="A, B" onArtist={onArtist} />);
    const credits = container.querySelector('.artist-credits')!;
    expect(credits.textContent).toBe('A, B');
    const buttons = within(credits as HTMLElement).getAllByRole('button');
    expect(buttons.map((button) => button.textContent)).toEqual(['A', 'B']);
    await userEvent.click(buttons[1]);
    expect(onArtist).toHaveBeenCalledWith('B');
    expect(credits.childNodes[1].textContent).toBe(', ');
  });
  it('keeps comma-containing artist names together as a destination', async () => {
    const onArtist = vi.fn();
    const { container } = render(
      <ArtistCredits artist="Tyler, the Creator, B" onArtist={onArtist} />,
    );
    expect(container.textContent).toBe('Tyler, the Creator, B');
    const creator = screen.getByRole('button', { name: 'Open artist Tyler, the Creator' });
    expect(creator).toHaveTextContent('Tyler, the Creator');
    await userEvent.click(creator.querySelector('[data-artist-comma]')!);
    expect(onArtist).not.toHaveBeenCalled();
    await userEvent.click(creator);
    expect(onArtist).toHaveBeenCalledWith('Tyler, the Creator');
    expect(screen.getByRole('button', { name: 'Open artist B' })).toBeInTheDocument();
  });
  it('separates album and artist actions', async () => {
    const album = collectAlbums([makeTrack({ artist: 'A, B', album: 'Together' })])[0];
    const onOpen = vi.fn();
    const onArtist = vi.fn();
    const { container } = render(<AlbumCard album={album} onOpen={onOpen} onArtist={onArtist} />);
    await userEvent.click(screen.getByRole('button', { name: 'Open artist B' }));
    expect(onArtist).toHaveBeenCalledWith('B');
    expect(onOpen).not.toHaveBeenCalled();
    expect(container.querySelector('.artist-credits')?.textContent).toBe('A, B');
    await userEvent.click(screen.getByRole('button', { name: 'Together · A, B · 1 song' }));
    expect(onOpen).toHaveBeenCalledWith(album.id);
  });
});
