import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { LocalMetadataReview } from './LocalMetadataReview';
import { makeTrack } from '../test/fixtures';

it('lets the listener resolve an ambiguous filename in either direction without network consent', async () => {
  const resolve = vi.fn().mockResolvedValue(true);
  render(
    <LocalMetadataReview
      tracks={[
        makeTrack({ title: 'Nils Frahm', artist: 'Says', fileName: 'Nils Frahm - Says.mp3' }),
      ]}
      enabled={false}
      onResolveRoles={resolve}
    />,
  );
  await userEvent.click(screen.getByText('Review your library'));
  await userEvent.click(screen.getByRole('button', { name: 'Swap title and artist' }));
  expect(resolve).toHaveBeenCalledWith('signal', 'swap');
  await userEvent.click(screen.getByRole('button', { name: 'These details are correct' }));
  expect(resolve).toHaveBeenCalledWith('signal', 'keep');
});

it('shows a disabled search while sources are taking a break', () => {
  render(
    <LocalMetadataReview
      tracks={[makeTrack({ artwork: undefined })]}
      enabled
      onLookUp={vi.fn()}
      takingBreak
    />,
  );
  expect(screen.getByRole('button', { name: /Taking a break/ })).toBeDisabled();
});

it('keeps advanced options closed until Find details is enabled', async () => {
  const user = userEvent.setup();
  const view = render(
    <LocalMetadataReview tracks={[]} enabled={false} advanced={<button>More choices</button>} />,
  );
  const summary = screen.getByText('Advanced options');
  await user.click(summary);
  expect(summary.closest('details')).not.toHaveAttribute('open');
  view.rerender(
    <LocalMetadataReview tracks={[]} enabled advanced={<button>More choices</button>} />,
  );
  await user.click(summary);
  expect(summary.closest('details')).toHaveAttribute('open');
  view.rerender(
    <LocalMetadataReview tracks={[]} enabled={false} advanced={<button>More choices</button>} />,
  );
  expect(summary.closest('details')).not.toHaveAttribute('open');
});
