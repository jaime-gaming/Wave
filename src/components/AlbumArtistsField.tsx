import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { X } from './Glyphs';
import { artistCredits } from '../domain/collections';
import { useT } from '../i18n';

/**
 * Multi-artist editor for the album artist field. Artists are stored exactly
 * like track artist credits ("A; B"), so every surface that already understands
 * credits keeps working. Suggestions are the artists credited on the songs of
 * the same album, so a compilation album can be assigned its real owners
 * without retyping them.
 */
export interface AlbumArtistSuggestion {
  name: string;
  /** A locally known profile photo for the artist, when there is one. */
  photo?: string;
}

export function AlbumArtistsField({
  id,
  value,
  suggestions,
  disabled = false,
  onChange,
}: {
  id: string;
  value: string;
  suggestions: AlbumArtistSuggestion[];
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  const t = useT();
  const listId = `${useId()}-suggestions`;
  const inputRef = useRef<HTMLInputElement>(null);
  const chips = useMemo(() => artistCredits(value).filter((name) => name !== ''), [value]);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const filtered = useMemo(() => {
    const chosen = new Set(chips.map((name) => name.toLocaleLowerCase()));
    const needle = query.trim().toLocaleLowerCase();
    return suggestions
      .filter((artist) => !chosen.has(artist.name.toLocaleLowerCase()))
      .filter((artist) => !needle || artist.name.toLocaleLowerCase().includes(needle))
      .slice(0, 8);
  }, [suggestions, chips, query]);
  // The highlighted index is clamped at read time so a shrinking suggestion
  // list never points outside it.
  const highlighted = filtered.length ? Math.min(active, filtered.length - 1) : 0;
  const commit = (name: string) => {
    const trimmed = name
      .trim()
      .replace(/[;,]+$/u, '')
      .trim();
    if (!trimmed) return;
    if (chips.some((chip) => chip.toLocaleLowerCase() === trimmed.toLocaleLowerCase())) {
      setQuery('');
      return;
    }
    onChange([...chips, trimmed].join('; '));
    setQuery('');
    setActive(0);
  };
  const removeAt = (index: number) =>
    onChange(chips.filter((_, position) => position !== index).join('; '));
  const move = (delta: number) => {
    if (!filtered.length) return;
    setActive((current) => (current + delta + filtered.length) % filtered.length);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setOpen(true);
      move(1);
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setOpen(true);
      move(-1);
      return;
    }
    if (event.key === 'Enter') {
      if (open && filtered[highlighted]) {
        event.preventDefault();
        commit(filtered[highlighted].name);
      } else if (open && query.trim()) {
        event.preventDefault();
        commit(query);
      }
      // An empty query with a closed picker lets the form submit as usual.
      return;
    }
    if (event.key === 'Escape') {
      if (open) {
        event.stopPropagation();
        setOpen(false);
      }
      return;
    }
    if (event.key === 'Backspace' && !query && chips.length) removeAt(chips.length - 1);
    if (event.key === ',' || event.key === ';') {
      event.preventDefault();
      commit(query);
    }
  };
  const showSuggestions = open && filtered.length > 0;
  return (
    <div
      className="album-artists-field"
      onClick={() => inputRef.current?.focus()}
      data-disabled={disabled || undefined}
    >
      {chips.map((chip, index) => (
        <span className="album-artist-chip" key={`${chip}-${index}`}>
          <span>{chip}</span>
          <button
            type="button"
            className="icon-button"
            disabled={disabled}
            aria-label={t('Remove {name}', { name: chip })}
            onClick={() => removeAt(index)}
          >
            <X size={14} />
          </button>
        </span>
      ))}
      <input
        id={id}
        ref={inputRef}
        role="combobox"
        aria-expanded={showSuggestions}
        aria-autocomplete="list"
        aria-controls={listId}
        aria-activedescendant={showSuggestions ? `${listId}-${highlighted}` : undefined}
        aria-labelledby={`${id}-label`}
        autoComplete="off"
        value={query}
        disabled={disabled}
        placeholder={chips.length ? '' : t('Search or add an artist')}
        onChange={(event) => {
          setQuery(event.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => window.setTimeout(() => setOpen(false), 150)}
        onKeyDown={onKeyDown}
      />
      {showSuggestions && (
        <div className="album-artists-suggestions" role="listbox" id={listId}>
          {filtered.map((artist, index) => (
            <button
              key={artist.name}
              type="button"
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === highlighted}
              className={`album-artist-suggestion${index === highlighted ? ' active' : ''}`}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => commit(artist.name)}
            >
              {artist.photo ? (
                <img className="album-artist-suggestion-photo" src={artist.photo} alt="" />
              ) : (
                <span className="album-artist-suggestion-letter" aria-hidden="true">
                  {(Array.from(artist.name.trim())[0] ?? '?').toLocaleUpperCase()}
                </span>
              )}
              <span className="album-artist-suggestion-name">{artist.name}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
