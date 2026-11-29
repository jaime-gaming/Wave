import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { LibraryContent } from './LibraryContent';
import { makeTrack } from '../test/fixtures';

it('marks YouTube tracks in the visible and accessible song name', () => {
  const tracks = [makeTrack({ source: 'youtube', videoId: 'dQw4w9WgXcQ' })];
  const { container } = render(
    <LibraryContent
      loading={false}
      tracks={tracks}
      total={1}
      view="songs"
      query=""
      group={null}
      onGroup={vi.fn()}
      onClearSearch={vi.fn()}
      onAdd={vi.fn()}
      busy={false}
      playing={false}
      onPlay={vi.fn()}
      onFavorite={vi.fn()}
      onMore={vi.fn()}
    />,
  );
  expect(
    screen.getByRole('button', { name: 'Play Signal by Wave Tests · YouTube' }),
  ).toBeInTheDocument();
  expect(container.querySelector('.youtube-track-mark svg')).toBeInTheDocument();
});

it('shows a collaborative track in both artist groups', () => {
  const tracks = [makeTrack({ artist: 'A feat. B' })];
  render(
    <LibraryContent
      loading={false}
      tracks={tracks}
      total={1}
      view="artists"
      query=""
      group={null}
      onGroup={vi.fn()}
      onClearSearch={vi.fn()}
      onAdd={vi.fn()}
      busy={false}
      playing={false}
      onPlay={vi.fn()}
      onFavorite={vi.fn()}
      onMore={vi.fn()}
    />,
  );
  expect(screen.getByRole('button', { name: 'A · 1 song' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'B · 1 song' })).toBeInTheDocument();
});
