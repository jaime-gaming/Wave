import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { WelcomeSetup } from './WelcomeSetup';

const props = () => ({
  animations: false,
  onAnimations: vi.fn(),
  largeText: false,
  onLargeText: vi.fn(),
  theme: 'system' as const,
  onTheme: vi.fn(),
  progress: null,
  error: '',
  message: '',
  onAdd: vi.fn(),
  onFinish: vi.fn(),
});

it('offers immediate choices, library import and optional downloads without finishing automatically', async () => {
  const options = props();
  const user = userEvent.setup();
  render(<WelcomeSetup {...options} />);
  expect(screen.getByRole('combobox', { name: 'Language' })).toBeInTheDocument();
  expect(screen.getByText('Step 1 of 5')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Get started' }));
  expect(await screen.findByRole('heading', { name: 'Your library' })).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Add my music' }));
  expect(options.onAdd).toHaveBeenCalledOnce();
  expect(options.onFinish).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Continue' }));
  expect(
    await screen.findByRole('radiogroup', { name: 'Which look do you prefer?' }),
  ).toBeInTheDocument();
  await user.click(
    within(screen.getByRole('radiogroup', { name: 'Would you like larger text?' })).getByRole(
      'radio',
      { name: 'Yes' },
    ),
  );
  expect(options.onLargeText).toHaveBeenCalledWith(true);
  expect(screen.queryByRole('switch', { name: 'Mix' })).not.toBeInTheDocument();
  expect(
    screen.queryByRole('switch', { name: 'Find lyrics automatically' }),
  ).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Continue' }));
  expect(await screen.findByRole('heading', { name: 'Song details & lyrics' })).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Continue' }));
  expect(await screen.findByRole('heading', { name: 'Wave on your devices' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: /Wave for Android/ })).toHaveAttribute(
    'href',
    '/api/download/android',
  );
  expect(screen.getByRole('link', { name: /Wave for Windows/ })).toHaveAttribute(
    'href',
    '/api/download/windows',
  );
  expect(screen.getByText(/iPhone and iPad app is not ready/)).toBeInTheDocument();
  expect(screen.getByText(/Each app keeps its own library/)).toBeInTheDocument();
  expect(screen.getByText(/Windows download may be older and unsigned/)).toBeInTheDocument();
  expect(options.onFinish).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'Explore Wave' }));
  expect(options.onFinish).toHaveBeenCalledOnce();
});

it('shows progress and does not permit finishing while files are being imported', () => {
  render(<WelcomeSetup {...props()} progress={{ done: 2, total: 8 }} />);
  expect(screen.getByRole('progressbar', { name: 'Adding music' })).toHaveValue(2);
  expect(screen.getByRole('status')).toHaveTextContent('2 of 8 files');
  expect(screen.queryByRole('button', { name: 'Explore Wave' })).not.toBeInTheDocument();
});

it('offers a compact cancel while the import runs', async () => {
  const options = props();
  const onCancelImport = vi.fn();
  render(
    <WelcomeSetup {...options} progress={{ done: 2, total: 8 }} onCancelImport={onCancelImport} />,
  );
  await userEvent.click(screen.getByRole('button', { name: 'Cancel import' }));
  expect(onCancelImport).toHaveBeenCalledOnce();
});

it('can go back or skip without changing unrelated settings', async () => {
  const options = props();
  const user = userEvent.setup();
  render(<WelcomeSetup {...options} />);
  await user.click(screen.getByRole('button', { name: 'Get started' }));
  await screen.findByRole('heading', { name: 'Your library' });
  await user.click(screen.getByRole('button', { name: 'Back' }));
  expect(await screen.findByRole('heading', { name: 'Welcome to Wave' })).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Explore Wave' }));
  expect(options.onFinish).toHaveBeenCalledOnce();
  expect(options.onTheme).not.toHaveBeenCalled();
});

it('shows imported songs in the library without a playback button', async () => {
  const { makeTrack } = await import('../test/fixtures');
  const options = props();
  const user = userEvent.setup();
  const view = render(<WelcomeSetup {...options} />);
  await user.click(screen.getByRole('button', { name: 'Get started' }));
  view.rerender(
    <WelcomeSetup {...options} tracks={[makeTrack({ title: 'Signal', artist: 'Artist' })]} />,
  );
  expect(await screen.findByRole('button', { name: 'Add more music' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Play preview' })).not.toBeInTheDocument();
  await waitFor(() =>
    expect(view.container.querySelector('.welcome-preview')).toHaveTextContent('Signal'),
  );
});

it('updates the preview and explains privacy', () => {
  const options = props();
  const view = render(<WelcomeSetup {...options} theme="light" largeText />);
  expect(view.container.querySelector('.welcome-preview')).toHaveClass(
    'welcome-preview--light',
    'is-large-text',
  );
  expect(screen.getByRole('link', { name: 'Privacy & rights' })).toHaveAttribute(
    'href',
    '/docs/privacy/',
  );
  view.rerender(<WelcomeSetup {...options} theme="dark" />);
  expect(view.container.querySelector('.welcome-preview')).toHaveClass('welcome-preview--dark');
});

it('cycles through imported songs in the library preview and cleans up the timer', async () => {
  const { WelcomePreview } = await import('./WelcomePreview');
  const { makeTrack } = await import('../test/fixtures');
  vi.useFakeTimers();
  try {
    const view = render(
      <WelcomePreview
        step={4}
        name=""
        theme="system"
        largeText={false}
        volumeFix={false}
        automaticLyrics={false}
        detailsEnabled={false}
        tracks={[
          makeTrack({ id: 'a', title: 'One' }),
          makeTrack({ id: 'b', title: 'Two' }),
          makeTrack({ id: 'c', title: 'Three' }),
          makeTrack({ id: 'd', title: 'Four' }),
        ]}
      />,
    );
    expect(view.container.querySelector('.welcome-preview-track b')).toHaveTextContent('One');
    act(() => vi.advanceTimersByTime(4000));
    expect(view.container.querySelector('.welcome-preview-track b')).toHaveTextContent('Two');
    expect(view.container.querySelector('.welcome-preview-library')).toHaveTextContent('Four');
    view.unmount();
  } finally {
    vi.useRealTimers();
  }
});

it('reflects the Mix setting in the sound preview', async () => {
  const { WelcomePreview } = await import('./WelcomePreview');
  const previewProps = {
    step: 2,
    name: '',
    theme: 'system' as const,
    largeText: false,
    volumeFix: false,
    automaticLyrics: false,
    detailsEnabled: false,
  };
  const view = render(<WelcomePreview {...previewProps} mixEnabled={false} />);
  expect(view.container.querySelector('.welcome-preview-mix')).not.toHaveClass(
    'is-demonstrating',
    'is-preview',
  );
  view.rerender(<WelcomePreview {...previewProps} mixEnabled />);
  expect(view.container.querySelector('.welcome-preview-mix')?.className).toMatch(
    /is-(demonstrating|preview)/,
  );
});

it('fuses the import status to the option that produced it', async () => {
  const options = { ...props(), onFolderFiles: vi.fn(), onYouTube: vi.fn() };
  render(<WelcomeSetup {...options} message="1 track added" />);
  await userEvent.click(screen.getByRole('button', { name: 'Get started' }));
  const status = await screen.findByRole('status');
  expect(status).toHaveClass('welcome-import-status', 'welcome-choice-status');
  expect(status.tagName).toBe('P');
  const group = status.closest('.welcome-library-choice-group');
  expect(group).toHaveClass('has-status');
  expect(
    within(group as HTMLElement).getByRole('button', { name: 'Add my music' }),
  ).toBeInTheDocument();
  // The other options stay plain while the files option carries the status.
  const folders = screen
    .getByRole('button', { name: 'Add a folder' })
    .closest('.welcome-library-choice-group');
  expect(folders).not.toHaveClass('has-status');
  expect(within(folders as HTMLElement).queryByRole('status')).not.toBeInTheDocument();
});

it('fuses the import status to the folder option when folder import produced it', async () => {
  const options = { ...props(), onFolderFiles: vi.fn() };
  render(<WelcomeSetup {...options} message="12 tracks added" messageSource="folder" />);
  await userEvent.click(screen.getByRole('button', { name: 'Get started' }));
  const status = await screen.findByRole('status');
  const group = status.closest('.welcome-library-choice-group');
  expect(
    within(group as HTMLElement).getByRole('button', { name: 'Add a folder' }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: 'Add my music' }).closest('.welcome-library-choice-group'),
  ).not.toHaveClass('has-status');
});

it('fuses the import status to the YouTube option when YouTube produced it', async () => {
  const options = { ...props(), onYouTube: vi.fn() };
  render(<WelcomeSetup {...options} message="Playlist added" messageSource="youtube" />);
  await userEvent.click(screen.getByRole('button', { name: 'Get started' }));
  const status = await screen.findByRole('status');
  const group = status.closest('.welcome-library-choice-group');
  expect(within(group as HTMLElement).getByRole('button', { name: 'YouTube' })).toBeInTheDocument();
});

it('previews the player and its example words as online choices change', async () => {
  const { WelcomePreview } = await import('./WelcomePreview');
  const previewProps = {
    step: 3,
    name: '',
    theme: 'system' as const,
    largeText: false,
    volumeFix: false,
    automaticLyrics: false,
    detailsEnabled: false,
  };
  const view = render(<WelcomePreview {...previewProps} />);
  expect(screen.getByLabelText('Example player')).toBeInTheDocument();
  expect(screen.getByLabelText('Unknown title')).toBeInTheDocument();
  expect(screen.queryByText('Try more lyrics sources')).not.toBeInTheDocument();
  expect(view.container.querySelector('.welcome-demo-words')).not.toHaveClass('is-on');
  view.rerender(<WelcomePreview {...previewProps} automaticLyrics detailsEnabled />);
  expect(view.container.querySelector('.welcome-demo-words')).toHaveClass('is-on');
  expect(view.container.querySelector('.welcome-demo-title strong')).toHaveTextContent(
    'Your music',
  );
});

it('advances to the next step with the Enter key and finishes on the last one', async () => {
  const options = props();
  const user = userEvent.setup();
  render(<WelcomeSetup {...options} />);
  expect(screen.getByRole('heading', { name: 'Welcome to Wave' })).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(await screen.findByRole('heading', { name: 'Your library' })).toBeInTheDocument();
  await user.keyboard('{Enter}');
  expect(await screen.findByRole('heading', { name: 'Make it yours' })).toBeInTheDocument();
  await user.keyboard('{Enter}');
  expect(await screen.findByRole('heading', { name: 'Song details & lyrics' })).toBeInTheDocument();
  await user.keyboard('{Enter}');
  expect(await screen.findByRole('heading', { name: 'Wave on your devices' })).toBeInTheDocument();
  await user.keyboard('{Enter}');
  expect(options.onFinish).toHaveBeenCalledOnce();
});

it('advances with Enter while the name field is focused', async () => {
  const options = { ...props(), name: 'Jaime', onName: vi.fn() };
  const user = userEvent.setup();
  render(<WelcomeSetup {...options} />);
  const field = screen.getByPlaceholderText('What should we call you?');
  await user.click(field);
  await user.keyboard('{Enter}');
  expect(await screen.findByRole('heading', { name: 'Your library' })).toBeInTheDocument();
});

it('greets you by name once you give it', async () => {
  const options = { ...props(), name: 'Jaime', onName: vi.fn() };
  render(<WelcomeSetup {...options} />);
  expect(screen.getByRole('status')).toHaveTextContent('Nice to meet you, Jaime.');
});
