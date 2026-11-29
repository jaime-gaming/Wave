import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import prettier from 'prettier';

const root = resolve(import.meta.dirname, '..');
const style = await prettier.resolveConfig(resolve(root, 'package.json'));
const check = process.argv.includes('--check');
const text = {
  en: {
    title: 'Wave documentation',
    skip: 'Skip to content',
    back: 'Back to Wave',
    label: 'Documentation',
    eyebrow: 'A LITTLE HELP, WHEN YOU NEED IT',
    hero: 'Make yourself at home.',
    intro:
      'Everything you need to find your way around Wave, keep your music safe and make it your own.',
    note: 'This guide describes the version in development. The public website and downloads may be older.',
    featuredLabel: 'START HERE',
    guide: 'The Wave guide',
    guideText:
      'From adding your first songs to making a copy of your library. Take it at your own pace.',
    action: 'Explore the guide',
    topics: 'More to explore',
    privacy: 'Privacy & rights',
    privacyText: 'What stays on your device, when Wave connects and the choices you have.',
    releases: 'Versions & downloads',
    releasesText:
      'See what is available for your devices and check each release before installing.',
    project: 'The project',
    projectText: 'See what goes into Wave and how you can help it grow.',
    links: 'Documentation links',
    more: 'Open',
    footer: 'Your music, on your wavelength.',
    english: 'English',
    spanish: 'Español',
    langLabel: 'Language',
    guideUrl: 'docs/guide/',
  },
  es: {
    title: 'Documentación de Wave',
    skip: 'Saltar al contenido',
    back: 'Volver a Wave',
    label: 'Documentación',
    eyebrow: 'UNA AYUDA CUANDO LA NECESITES',
    hero: 'Como en casa.',
    intro: 'Todo lo que necesitas para conocer Wave, cuidar tu música y disfrutarla a tu manera.',
    note: 'Esta guía describe la versión en preparación. La web pública y las descargas pueden ser anteriores.',
    featuredLabel: 'EMPIEZA AQUÍ',
    guide: 'La guía de Wave',
    guideText:
      'Desde añadir tus primeras canciones hasta guardar una copia de tu biblioteca. A tu ritmo.',
    action: 'Explorar la guía',
    topics: 'Descubre más',
    privacy: 'Privacidad y derechos',
    privacyText:
      'Qué se queda en tu dispositivo, cuándo se conecta Wave y qué puedes elegir. Actualmente en inglés.',
    releases: 'Versiones y descargas',
    releasesText:
      'Descubre qué hay disponible para tus dispositivos y revisa cada versión antes de instalarla.',
    project: 'El proyecto',
    projectText: 'Conoce el proyecto y descubre cómo colaborar con Wave.',
    links: 'Enlaces de documentación',
    more: 'Abrir',
    footer: 'Tu música, a tu manera.',
    english: 'English',
    spanish: 'Español',
    langLabel: 'Idioma',
    guideUrl: 'docs/guia/',
  },
};
const esc = (s) =>
  s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const arrow =
  '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none"><path d="M5 12h14m-6-6 6 6-6 6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const icons = {
  privacy:
    '<path d="M12 3 5 6v5c0 4.6 2.8 7.8 7 10 4.2-2.2 7-5.4 7-10V6l-7-3Z"/><path d="M9 12.2 11 14l4-4"/>',
  releases: '<path d="M12 3v11m-4-4 4 4 4-4"/><path d="M5 16v4h14v-4"/>',
  project: '<path d="m8 8-4 4 4 4m8-8 4 4-4 4M14 5l-4 14"/>',
};
const icon = (key) =>
  `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${icons[key]}</svg>`;
async function save(file, content) {
  const formatted = await prettier.format(content, { ...style, parser: 'html' });
  if (check) {
    if (readFileSync(resolve(root, file), 'utf8') !== formatted)
      throw new Error(`${file} is out of date; run npm run docs:hub`);
  } else writeFileSync(resolve(root, file), formatted);
}
for (const [lang, d] of Object.entries(text)) {
  const cards = [
    ['privacy', 'docs/privacy/', d.privacy, d.privacyText],
    ['releases', 'https://github.com/jaime-gaming/Wave/releases', d.releases, d.releasesText],
    ['project', 'https://github.com/jaime-gaming/Wave/tree/main/docs', d.project, d.projectText],
  ];
  const cardMarkup = cards
    .map(
      ([id, url, title, description]) =>
        `<a class="docs-card" href="${url}"><span class="docs-card-icon">${icon(id)}</span><span class="docs-card-copy"><strong>${esc(title)}</strong><span>${esc(description)}</span></span><span class="docs-card-arrow">${arrow}</span></a>`,
    )
    .join('\n');
  const base = lang === 'en' ? '../' : '../../';
  await save(
    lang === 'en' ? 'public/docs/index.html' : 'public/docs/es/index.html',
    `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><base href="${base}"><title>${esc(d.title)} — Wave</title><link rel="stylesheet" href="privacy.css"><link rel="stylesheet" href="docs/docs.css"><script src="privacy-theme.js" defer></script></head>
<body class="docs-body">
<a class="guide-skip" href="${lang === 'en' ? 'docs/' : 'docs/es/'}#content">${esc(d.skip)}</a>
<header class="docs-top"><a class="docs-brand" href="./" aria-label="Wave"><img src="wave-wordmark.svg" alt=""></a><nav class="docs-languages" aria-label="${esc(d.langLabel)}"><a href="docs/" lang="en"${lang === 'en' ? ' aria-current="page"' : ''}>${esc(d.english)}</a><a href="docs/es/" lang="es"${lang === 'es' ? ' aria-current="page"' : ''}>${esc(d.spanish)}</a></nav></header>
<main id="content" tabindex="-1"><a class="docs-back" href="./">← ${esc(d.back)}</a><div class="docs-heading"><p class="docs-eyebrow">${esc(d.eyebrow)}</p><h1>${esc(d.hero)}</h1><p>${esc(d.intro)}</p></div>
<p class="docs-notice">${esc(d.note)}</p>
<nav aria-label="${esc(d.links)}"><a class="docs-feature" href="${d.guideUrl}"><span class="docs-feature-copy"><span class="docs-feature-label">${esc(d.featuredLabel)}</span><strong>${esc(d.guide)}</strong><span>${esc(d.guideText)}</span><span class="docs-feature-action">${esc(d.action)} ${arrow}</span></span><span class="docs-visual" aria-hidden="true"><span class="docs-visual-ring docs-visual-ring-one"></span><span class="docs-visual-ring docs-visual-ring-two"></span><img src="wave.svg" alt=""></span></a>
<h2>${esc(d.topics)}</h2><div class="docs-grid">${cardMarkup}</div></nav></main>
<footer class="docs-footer"><span>Wave</span><span>${esc(d.footer)}</span></footer></body></html>`,
  );
}

// Keep the original addresses working while providing simple, offline-friendly addresses.
for (const [source, target] of [
  ['public/help-en.html', 'public/docs/guide/index.html'],
  ['public/help.html', 'public/docs/guia/index.html'],
  ['public/privacy.html', 'public/docs/privacy/index.html'],
]) {
  let content = readFileSync(resolve(root, source), 'utf8');
  content = content.replace(/(href|src)="(?!#|https?:|mailto:)([^"]+)"/g, (_, attr, url) => {
    const destinations = {
      './': '../../',
      'docs/': '../',
      'help.html': '../guia/',
      'help-en.html': '../guide/',
      'privacy.html': '../privacy/',
    };
    return `${attr}="${destinations[url] ?? '../../' + url}"`;
  });
  await save(target, content);
}
