import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { makeTrack } from '../test/fixtures';
import { PlaylistDialog } from './PlaylistDialog';

const songs = [
  makeTrack({ id: 's1', title: 'First', artist: 'Alpha' }),
  makeTrack({ id: 's2', title: 'Second', artist: 'Beta' }),
];

it('makes Add songs a sub-step of creating a playlist', async () => {
  const user = userEvent.setup();
  const onSave = vi.fn().mockResolvedValue(true);
  render(<PlaylistDialog tracks={songs} onSave={onSave} onClose={vi.fn()} />);

  // Step 1: details. The song picker is not visible yet.
  expect(screen.getByRole('textbox', { name: /playlist name/i })).toBeInTheDocument();
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: /continue/i })).toBeDisabled();

  await user.type(screen.getByRole('textbox', { name: /playlist name/i }), 'Road trip');
  await user.click(screen.getByRole('button', { name: /continue/i }));

  // Step 2: the Add songs sub-step, where songs can be ticked.
  expect(screen.getByRole('checkbox', { name: /First Alpha/ })).toBeInTheDocument();
  expect(screen.queryByRole('textbox', { name: /playlist name/i })).not.toBeInTheDocument();
  await user.click(screen.getByRole('checkbox', { name: /Second Beta/ }));
  expect(screen.getByRole('button', { name: 'Create playlist' })).toBeEnabled();

  await user.click(screen.getByRole('button', { name: 'Create playlist' }));
  expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ name: 'Road trip' }), ['s2']);
});

it('keeps the typed details when going back from the songs step', async () => {
  const user = userEvent.setup();
  render(
    <PlaylistDialog tracks={songs} onSave={vi.fn().mockResolvedValue(true)} onClose={vi.fn()} />,
  );
  await user.type(screen.getByRole('textbox', { name: /playlist name/i }), 'Keep me');
  await user.click(screen.getByRole('button', { name: /continue/i }));
  await user.click(screen.getByRole('button', { name: /^back$/i }));
  expect(screen.getByRole('textbox', { name: /playlist name/i })).toHaveValue('Keep me');
});

it('still shows the Add songs step when the library is empty', async () => {
  const user = userEvent.setup();
  const onSave = vi.fn().mockResolvedValue(true);
  render(<PlaylistDialog tracks={[]} onSave={onSave} onClose={vi.fn()} />);
  // The step must not vanish just because there is nothing to pick yet.
  expect(screen.getByRole('button', { name: /continue/i })).toBeInTheDocument();
  await user.type(screen.getByRole('textbox', { name: /playlist name/i }), 'Empty drawer');
  await user.click(screen.getByRole('button', { name: /continue/i }));
  expect(screen.getByText(/import audio files into your library first/i)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Create playlist' })).toBeEnabled();
  await user.click(screen.getByRole('button', { name: 'Create playlist' }));
  expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ name: 'Empty drawer' }), []);
});

it('starts with the pending song already ticked', async () => {
  const user = userEvent.setup();
  render(
    <PlaylistDialog
      tracks={songs}
      preselectedIds={['s1']}
      onSave={vi.fn().mockResolvedValue(true)}
      onClose={vi.fn()}
    />,
  );
  await user.type(screen.getByRole('textbox', { name: /playlist name/i }), 'From track');
  await user.click(screen.getByRole('button', { name: /continue/i }));
  expect(screen.getByRole('checkbox', { name: /First Alpha/ })).toBeChecked();
});

it('advances to the songs sub-step when Enter is pressed in the name field', async () => {
  const user = userEvent.setup();
  const onSave = vi.fn().mockResolvedValue(true);
  render(<PlaylistDialog tracks={songs} onSave={onSave} onClose={vi.fn()} />);
  await user.type(screen.getByRole('textbox', { name: /playlist name/i }), 'Enter trip');
  await user.keyboard('{Enter}');
  expect(screen.getByRole('checkbox', { name: /First Alpha/ })).toBeInTheDocument();
  expect(onSave).not.toHaveBeenCalled();
});

it('never creates the playlist implicitly from the songs step with Enter', async () => {
  const user = userEvent.setup();
  const onSave = vi.fn().mockResolvedValue(true);
  render(<PlaylistDialog tracks={songs} onSave={onSave} onClose={vi.fn()} />);
  await user.type(screen.getByRole('textbox', { name: /playlist name/i }), 'Enter trip');
  await user.click(screen.getByRole('button', { name: /continue/i }));
  await user.click(screen.getByRole('checkbox', { name: /First Alpha/ }));
  await user.keyboard('{Enter}');
  await user.keyboard('{Enter}');
  expect(onSave).not.toHaveBeenCalled();
  expect(screen.getByRole('checkbox', { name: /First Alpha/ })).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Create playlist' }));
  expect(onSave).toHaveBeenCalledTimes(1);
});

it('advances to the songs step with Enter when the library is empty', async () => {
  const user = userEvent.setup();
  const onSave = vi.fn().mockResolvedValue(true);
  render(<PlaylistDialog tracks={[]} onSave={onSave} onClose={vi.fn()} />);
  await user.type(screen.getByRole('textbox', { name: /playlist name/i }), 'Solo {Enter}');
  expect(onSave).not.toHaveBeenCalled();
  expect(screen.getByText(/import audio files into your library first/i)).toBeInTheDocument();
});
