import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { makeTrack } from '../test/fixtures';
import { PlaylistSongs } from './PlaylistSongs';

const a = makeTrack({ id: 'a', title: 'A', artist: 'Artist' });
const b = makeTrack({ id: 'b', title: 'B', artist: 'Artist' });
const c = makeTrack({ id: 'c', title: 'C', artist: 'Artist' });
const props = () => ({
  tracks: [a, b, c],
  playing: false,
  onPlay: vi.fn(),
  onFavorite: vi.fn(),
  onMore: vi.fn(),
  onSave: vi.fn().mockResolvedValue(true),
});
const titles = (container: HTMLElement) =>
  [...container.querySelectorAll('.playlist-song-info strong')].map((node) => node.textContent);

it('moves a song with the keyboard and saves its order', async () => {
  const options = props();
  const { container } = render(<PlaylistSongs {...options} />);
  fireEvent.keyDown(screen.getByRole('button', { name: 'Play A by Artist' }), {
    key: 'ArrowDown',
    altKey: true,
  });
  await waitFor(() => expect(options.onSave).toHaveBeenCalledWith(['b', 'a', 'c']));
  expect(titles(container)).toEqual(['B', 'A', 'C']);
  expect(screen.getByText('A, position 2 of 3', { selector: '[aria-live]' })).toBeInTheDocument();
});

it('renders the album song rows in the library song-row style with drag reorder', () => {
  const options = props();
  const { container } = render(<PlaylistSongs {...options} songRow />);
  expect(container.querySelectorAll('.song-row')).toHaveLength(3);
  expect(container.querySelectorAll('.song-title-button')).toHaveLength(3);
  expect(container.querySelectorAll('.row-play')).toHaveLength(3);
  expect(container.querySelectorAll('[data-track-id]')).toHaveLength(3);
});

it('restores the previous order if saving fails', async () => {
  const options = props();
  options.onSave.mockResolvedValue(false);
  const { container } = render(<PlaylistSongs {...options} />);
  fireEvent.keyDown(screen.getByRole('button', { name: 'Play A by Artist' }), {
    key: 'ArrowDown',
    altKey: true,
  });
  expect(await screen.findByRole('alert')).toHaveTextContent('Order could not be saved');
  expect(titles(container)).toEqual(['A', 'B', 'C']);
});
