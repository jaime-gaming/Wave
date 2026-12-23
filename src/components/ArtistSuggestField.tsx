import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Plus } from './Glyphs';
import { useT } from '../i18n';
import type { AlbumArtistSuggestion } from './AlbumArtistsField';

/**
 * Single-line artist editor with the same typeahead the album artist field
 * uses. Suggestions are the artists known to the library; the suggestion
 * applies to the trailing credit ("A; B" credits keep their earlier parts).
 * When the typed credit matches nothing known, a "Create new artist profile"
 * option appears and creates a local profile for that name.
 */
export function ArtistSuggestField({
  id,
  value,
  suggestions,
  disabled = false,
  labelledBy,
  onChange,
  onCreateArtist,
}: {
  id: string;
  value: string;
  suggestions: AlbumArtistSuggestion[];
  disabled?: boolean;
  labelledBy?: string;
  onChange: (value: string) => void;
  /** Creates a local profile for a name the library does not know yet. */
  onCreateArtist?: (name: string) => void | Promise<void>;
}) {
  const t = useT();
  const listId = `${useId()}-suggestions`;
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  // "A; B" — the dropdown autocompletes the trailing credit only.
  const { prefix, segment } = useMemo(() => {
    const cut = Math.max(value.lastIndexOf(';'), value.lastIndexOf(','));
    if (cut < 0) return { prefix: '', segment: value };
    return {
      prefix: value.slice(0, cut + 1),
      segment: value.slice(cut + 1).replace(/^\s+/u, ''),
    };
  }, [value]);

  const filtered = useMemo(() => {
    const needle = segment.trim().toLocaleLowerCase();
    const byName = new Map<string, AlbumArtistSuggestion>();
    for (const artist of suggestions) {
      const key = artist.name.toLocaleLowerCase();
      if (!byName.has(key)) byName.set(key, artist);
    }
    const rank = (name: string) => (name.toLocaleLowerCase().startsWith(needle) ? 0 : 1);
    return [...byName.values()]
      .filter((artist) => !needle || artist.name.toLocaleLowerCase().includes(needle))
      .sort((a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name))
      .slice(0, 8);
  }, [suggestions, segment]);

  const trimmed = segment.trim();
  const exact = filtered.some(
    (artist) => artist.name.toLocaleLowerCase() === trimmed.toLocaleLowerCase(),
  );
  const canCreate = !!onCreateArtist && !!trimmed && !exact;
  const optionCount = filtered.length + (canCreate ? 1 : 0);
  const highlighted = optionCount ? Math.min(active, optionCount - 1) : 0;
  const showList = open && optionCount > 0;

  const pick = (name: string) => {
    const base = prefix ? `${prefix.replace(/[;,]\s*$/u, '').replace(/\s+$/u, '')}; ` : '';
    onChange(base + name);
    setActive(0);
  };
  const create = () => {
    if (!trimmed) return;
    pick(trimmed);
    void onCreateArtist?.(trimmed);
  };
  const confirmAt = (index: number) => {
    if (index < filtered.length) pick(filtered[index].name);
    else create();
    setActive(0);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!optionCount) return;
      event.preventDefault();
      setOpen(true);
      setActive(
        (current) => (current + (event.key === 'ArrowDown' ? 1 : -1) + optionCount) % optionCount,
      );
      return;
    }
    if (event.key === 'Enter') {
      if (showList) {
        event.preventDefault();
        confirmAt(highlighted);
      }
      return;
    }
    if (event.key === 'Escape') setOpen(false);
  };

  return (
    <div className="artist-suggest-field">
      <input
        id={id}
        ref={inputRef}
        role="combobox"
        autoComplete="off"
        aria-expanded={showList}
        aria-autocomplete="list"
        aria-controls={listId}
        aria-activedescendant={showList ? `${listId}-${highlighted}` : undefined}
        aria-labelledby={labelledBy}
        value={value}
        disabled={disabled}
        onChange={(event) => {
          onChange(event.target.value);
          setOpen(true);
          setActive(0);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => window.setTimeout(() => setOpen(false), 150)}
        onKeyDown={onKeyDown}
      />
      {showList && (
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
              onClick={() => pick(artist.name)}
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
          {canCreate && (
            <button
              type="button"
              id={`${listId}-${filtered.length}`}
              role="option"
              aria-selected={filtered.length === highlighted}
              className={`album-artist-suggestion artist-suggest-create${
                filtered.length === highlighted ? ' active' : ''
              }`}
              onMouseDown={(event) => event.preventDefault()}
              onClick={create}
            >
              <span
                className="album-artist-suggestion-letter artist-suggest-create-mark"
                aria-hidden="true"
              >
                <Plus size={15} />
              </span>
              <span className="album-artist-suggestion-name">{t('Create new artist profile')}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
