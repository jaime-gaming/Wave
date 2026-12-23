import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { expect, it, vi } from 'vitest';
import { ArtistSuggestField } from './ArtistSuggestField';

const suggestions = [
  { name: 'M83' },
  { name: 'Milo j' },
  { name: 'Miles Davis' },
  { name: 'Sigur Rós' },
];

function Harness({
  value: initial = '',
  ...rest
}: {
  value?: string;
  onCreateArtist?: (name: string) => void;
}) {
  const [value, setValue] = useState(initial);
  return (
    <ArtistSuggestField
      id="artist"
      value={value}
      suggestions={suggestions}
      onChange={setValue}
      {...rest}
    />
  );
}

it('filters the library artists as you type', () => {
  const { container } = render(<Harness />);
  const input = screen.getByRole('combobox');
  fireEvent.focus(input);
  expect(container.querySelectorAll('.album-artist-suggestion')).toHaveLength(4);
  fireEvent.change(input, { target: { value: 'mil' } });
  expect(screen.getByRole('listbox')).toBeInTheDocument();
  const names = [...container.querySelectorAll('.album-artist-suggestion-name')].map(
    (node) => node.textContent,
  );
  expect(names).toEqual(['Miles Davis', 'Milo j']);
});

it('picking a suggestion commits the credit, keeping earlier credits', () => {
  render(<Harness value="Beyoncé; mil" />);
  fireEvent.focus(screen.getByRole('combobox'));
  fireEvent.click(screen.getByRole('option', { name: /Milo j/ }));
  expect(screen.getByRole('combobox')).toHaveValue('Beyoncé; Milo j');
});

it('offers Create new artist profile only for a new name and creates it', () => {
  const onCreateArtist = vi.fn();
  render(<Harness value="Brandnew Band" onCreateArtist={onCreateArtist} />);
  fireEvent.focus(screen.getByRole('combobox'));
  const create = screen.getByRole('option', { name: /create new artist profile/i });
  expect(create).toBeInTheDocument();
  fireEvent.click(create);
  expect(onCreateArtist).toHaveBeenCalledWith('Brandnew Band');
});

it('offers no create option for a known artist', () => {
  render(<Harness value="M83" onCreateArtist={vi.fn()} />);
  fireEvent.focus(screen.getByRole('combobox'));
  expect(screen.queryByRole('option', { name: /create new artist profile/i })).toBeNull();
});

it('keyboard path: ArrowDown/Enter picks the first suggestion', () => {
  render(<Harness />);
  const input = screen.getByRole('combobox');
  fireEvent.focus(input);
  fireEvent.keyDown(input, { key: 'ArrowDown' });
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(input).toHaveValue('Miles Davis');
});
