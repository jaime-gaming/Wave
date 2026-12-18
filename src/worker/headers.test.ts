import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CONTENT_SECURITY_POLICY, JSON_LD_SCRIPT_SHA256, SECURITY_HEADERS } from './security';

const root = process.cwd();
const read = (path: string) => readFileSync(join(root, path), 'utf8');

/** Extract the header block that `_headers` serves for `/*`. */
function starBlock(headers: string): string {
  const match = /(^|\n)\/\*\n((?: {2}.*\n)+)/u.exec(headers);
  if (!match) throw new Error('public/_headers has no /* block');
  return match[2];
}

describe('the static-asset hardening headers', () => {
  const headers = read('public/_headers');
  const block = starBlock(headers);

  it('serves the same Content-Security-Policy as the worker fallback', () => {
    const served = /Content-Security-Policy: (.+)$/mu.exec(block)?.[1]?.trim();
    expect(served).toBe(CONTENT_SECURITY_POLICY);
  });

  it('keeps the other baseline headers identical in both layers', () => {
    // Compare case-insensitively: _headers writes title-case names, Headers
    // lowercases them at runtime.
    const haystack = block.toLowerCase();
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
      if (name === 'content-security-policy') continue;
      expect(haystack).toContain(`${name}: ${value}`.toLowerCase());
    }
  });

  it('hashes the one inline script index.html ships', () => {
    const html = read('index.html');
    const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gu)];
    expect(inline).toHaveLength(1);
    const digest = createHash('sha256').update(inline[0][1]).digest('base64');
    expect(`sha256-${digest}`).toBe(JSON_LD_SCRIPT_SHA256);
    expect(CONTENT_SECURITY_POLICY).toContain(JSON_LD_SCRIPT_SHA256);
  });

  it('ships no other inline scripts or inline event handlers', () => {
    const html = read('index.html');
    const withoutSources = [
      ...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*type="(?!application\/ld\+json)/gu),
    ];
    expect(withoutSources).toHaveLength(0);
    const pages: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir)) {
        const path = join(dir, entry);
        if (statSync(path).isDirectory()) walk(path);
        else if (entry.endsWith('.html')) pages.push(path);
      }
    };
    walk(join(root, 'public'));
    for (const file of pages) {
      const page = readFileSync(file, 'utf8');
      expect(page, `${file} has an inline event handler`).not.toMatch(/\son[a-z]+\s*=/iu);
      const scripts = [...page.matchAll(/<script(?![^>]*\bsrc=)[^>]*>/gu)];
      expect(scripts, `${file} has an inline script`).toHaveLength(0);
    }
  });
});
