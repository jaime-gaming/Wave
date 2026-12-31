import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import React from 'react';
import { makeTrack } from '../test/fixtures';
import { AlbumArtistsField } from './AlbumArtistsField';
import { TrackEditor } from './TrackEditor';

it('adds the highlighted suggestion with the keyboard', async () => {
  const user = userEvent.setup();
  const changes: string[] = [];
  render(
    <AlbumArtistsField
      id="album-artist"
      value=""
      suggestions={[{ name: 'Alpha' }, { name: 'Beta' }]}
      onChange={(value) => changes.push(value)}
    />,
  );
  const input = screen.getByRole('combobox');
  await user.type(input, 'alp');
  expect(screen.getByRole('option', { name: 'Alpha' })).toBeVisible();
  await user.keyboard('{Enter}');
  expect(changes).toEqual(['Alpha']);
});

it('shows the artist photo next to the suggestion name when one is known', async () => {
  const user = userEvent.setup();
  render(
    <AlbumArtistsField
      id="album-artist"
      value=""
      suggestions={[
        {
          name: 'Alpha',
          photo: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg"/>',
        },
        { name: 'Beta' },
      ]}
      onChange={vi.fn()}
    />,
  );
  await user.click(screen.getByRole('combobox'));
  const alpha = screen.getByRole('option', { name: 'Alpha' });
  expect(alpha.querySelector('img.album-artist-suggestion-photo')).not.toBeNull();
  const beta = screen.getByRole('option', { name: 'Beta' });
  expect(beta.querySelector('.album-artist-suggestion-letter')).not.toBeNull();
});

it('adds several artists as separate chips', async () => {
  const user = userEvent.setup();
  const changes: string[] = [];
  render(
    <AlbumArtistsField
      id="album-artist"
      value="Alpha"
      suggestions={[{ name: 'Alpha' }, { name: 'Beta' }]}
      onChange={(value) => changes.push(value)}
    />,
  );
  const input = screen.getByRole('combobox');
  await user.click(input);
  await user.click(screen.getByRole('option', { name: 'Beta' }));
  expect(changes).toEqual(['Alpha; Beta']);
});

it('adds free text with ; and removes chips', async () => {
  const user = userEvent.setup();
  function Harness() {
    const [value, setValue] = React.useState('Alpha; Beta');
    return (
      <AlbumArtistsField id="album-artist" value={value} suggestions={[]} onChange={setValue} />
    );
  }
  render(<Harness />);
  expect(screen.getByText('Alpha')).toBeVisible();
  expect(screen.getByText('Beta')).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'Remove Alpha' }));
  expect(screen.queryByText('Alpha')).not.toBeInTheDocument();
  await user.type(screen.getByRole('combobox'), 'Gamma;');
  expect(screen.getByText('Gamma')).toBeVisible();
  expect(screen.getByText('Beta')).toBeVisible();
});

it('offers the artists of the same album in the song editor and saves them together', async () => {
  const user = userEvent.setup();
  const onSave = vi.fn().mockResolvedValue(true);
  const edited = makeTrack({ id: 'x', title: 'Edited', album: 'Compilation', artist: 'Solo' });
  const tracks = [
    edited,
    makeTrack({ id: 'a', title: 'A', album: 'Compilation', artist: 'Alpha; Beta' }),
    makeTrack({ id: 'b', title: 'B', album: 'Compilation', artist: 'Gamma' }),
    makeTrack({ id: 'c', title: 'C', album: 'Elsewhere', artist: 'Delta' }),
  ];
  render(
    <TrackEditor
      track={edited}
      tracks={tracks}
      artistPhotos={
        new Map([['alpha', 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg"/>']])
      }
      onClose={vi.fn()}
      onSave={onSave}
      onRestore={vi.fn()}
    />,
  );
  const albumArtistCombo = screen.getByRole('combobox', {
    name: 'Album artist (optional)',
  });
  await user.click(albumArtistCombo);
  for (const name of ['Alpha', 'Beta', 'Gamma']) {
    expect(screen.getByRole('option', { name })).toBeVisible();
  }
  expect(
    screen
      .getByRole('option', { name: 'Alpha' })
      .querySelector('img.album-artist-suggestion-photo'),
  ).not.toBeNull();
  expect(screen.queryByRole('option', { name: 'Delta' })).not.toBeInTheDocument();
  await user.click(screen.getByRole('option', { name: 'Alpha' }));
  await user.click(screen.getByRole('option', { name: 'Beta' }));
  await user.click(screen.getByRole('button', { name: /Save changes/ }));
  expect(onSave).toHaveBeenCalledWith('x', expect.objectContaining({ albumArtist: 'Alpha; Beta' }));
});
