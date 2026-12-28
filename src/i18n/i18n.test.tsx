import { render, screen, act } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import spanish from '../../i18n/es.json';
import { I18nProvider, useI18n } from './index';
import { STORAGE_KEY, resolveLanguage, systemLanguage, translate } from './dictionary';

function Probe() {
  const { t, language, setChoice } = useI18n();
  return (
    <div>
      <span data-testid="language">{language}</span>
      <span data-testid="text">{t('Add music')}</span>
      <span data-testid="unknown">{t('A sentence nobody translated')}</span>
      <span data-testid="filled">{t('{count} songs', { count: 3 })}</span>
      <button onClick={() => setChoice('en')}>english</button>
      <button onClick={() => setChoice('es')}>spanish</button>
    </div>
  );
}

describe('the language the app speaks', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.lang = '';
  });

  it('takes Spanish from the device and English from anything else', () => {
    expect(systemLanguage(['es-ES', 'en-GB'])).toBe('es');
    expect(systemLanguage(['en-US'])).toBe('en');
    expect(systemLanguage(['fr-FR', 'de'])).toBe('en');
    expect(systemLanguage(['fr-FR', 'es-AR'])).toBe('es');
    expect(systemLanguage([])).toBe('en');
  });

  it('lets a pinned language win over the device', () => {
    expect(resolveLanguage('en', ['es-ES'])).toBe('en');
    expect(resolveLanguage('es', ['en-US'])).toBe('es');
    expect(resolveLanguage('system', ['es-MX'])).toBe('es');
  });

  it('falls back to the English sentence when the dictionary has no entry', () => {
    expect(translate('en', 'Add music')).toBe('Add music');
    expect(translate('es', 'Add music')).toBe('Añadir música');
    expect(translate('es', 'A sentence nobody translated')).toBe('A sentence nobody translated');
    expect(translate('es', '{count} unlisted things', { count: 3 })).toBe('3 unlisted things');
    expect(translate('es', '{count} songs', { count: 3 })).toBe('3 canciones');
  });

  it('opens in the device language and remembers a choice without announcing it', () => {
    render(
      <I18nProvider>
        <Probe />
      </I18nProvider>,
    );
    expect(screen.getByTestId('language').textContent).toBe('en');
    act(() => screen.getByText('spanish').click());
    expect(screen.getByTestId('language').textContent).toBe('es');
    expect(screen.getByTestId('text').textContent).toBe('Añadir música');
    expect(localStorage.getItem(STORAGE_KEY)).toBe('es');
    expect(document.documentElement.lang).toBe('es');
    act(() => screen.getByText('english').click());
    expect(screen.getByTestId('text').textContent).toBe('Add music');
  });
});

// Every sentence the app passes to t() must exist in the Spanish dictionary:
// a missing key silently falls back to English, which would leave untranslated
// text in front of Spanish speakers without anyone noticing.

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry.startsWith('.')) continue;
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) out.push(...sourceFiles(path));
    else if (/\.tsx?$/.test(entry) && !/\.test\.(ts|tsx)$/.test(entry)) out.push(path);
  }
  return out;
}

it('translates every sentence the app asks for into Spanish', () => {
  const missing = new Map<string, string[]>();
  // Single-quoted, double-quoted and backtick keys without interpolation are
  // all matched; interpolated keys (with `${…}`) cannot be checked statically
  // and are skipped.
  const pattern = /\bt\(\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"|`((?:[^`$\\]|\\.)*)`)/g;
  for (const file of sourceFiles(join(process.cwd(), 'src'))) {
    const text = readFileSync(file, 'utf8');
    for (const match of text.matchAll(pattern)) {
      const key = (match[1] ?? match[2] ?? match[3])
        .replace(/\\'/g, "'")
        .replace(/\\"/g, '"')
        .replace(/\\`/g, '`');
      if (!(key in spanish)) {
        if (!missing.has(key)) missing.set(key, []);
        missing.get(key)!.push(file);
      }
    }
  }
  expect([...missing].map(([key, uses]) => `${key} (${uses.join(', ')})`)).toEqual([]);
});
