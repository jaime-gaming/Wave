import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import prettier from 'prettier';

const root = resolve(import.meta.dirname, '..');
const style = await prettier.resolveConfig(resolve(root, 'package.json'));
const check = process.argv.includes('--check');
const guides = JSON.parse(readFileSync(resolve(root, 'docs/user-guide.json'), 'utf8'));
const text = {
  en: {
    title: 'Documentation',
    skip: 'Skip to content',
    back: 'Back to Wave',
    language: 'Language',
    intro: 'Find answers and make the most of your music.',
    notice:
      'This documentation describes Wave 0.3.0, the release candidate planned for 28 December 2026, not released yet; this documentation was reviewed on 28 December 2026.',
    navigation: 'Documentation',
    guide: 'Wave guide',
    guideDescription: 'Learn how to add, play and look after your music.',
    sections: 'In the guide',
    sectionsDescription: 'Choose a topic to go straight to that part of the guide.',
    descriptions: [
      'Add music and get started',
      'Where Wave is available',
      'Play, search and organize',
      'Save and restore a copy',
      'Move music between browsers',
      'Keyboard and screen readers',
      'Things to check when you need help',
      'Choose what Wave uses locally',
    ],
    other: 'More information',
    privacy: 'Privacy & rights',
    privacyText: 'What stays on your device and when Wave connects.',
    downloads: 'Versions & downloads',
    downloadsText: 'Check the available versions before installing.',
    project: 'The project',
    projectText: 'Find out more about Wave and how to contribute.',
    guideUrl: 'docs/guide/',
    hubUrl: 'docs/',
  },
  es: {
    title: 'Documentación',
    skip: 'Saltar al contenido',
    back: 'Volver a Wave',
    language: 'Idioma',
    intro: 'Encuentra respuestas y disfruta de tu música a tu manera.',
    notice:
      'Esta documentación describe Wave 0.3.0, la candidata a publicación prevista para el 28 de diciembre de 2026, aún no publicada; esta documentación se revisó el 28 de diciembre de 2026.',
    navigation: 'Documentación',
    guide: 'Guía de Wave',
    guideDescription: 'Aprende a añadir, escuchar y cuidar tu música.',
    sections: 'En la guía',
    sectionsDescription: 'Elige un tema para ir directamente a ese apartado.',
    descriptions: [
      'Añadir música y empezar',
      'Dónde está disponible Wave',
      'Reproducir, buscar y organizar',
      'Guardar y recuperar una copia',
      'Pasar música entre navegadores',
      'Teclado y lectores de pantalla',
      'Qué comprobar si necesitas ayuda',
      'Elige qué usa Wave en este dispositivo',
    ],
    other: 'Más información',
    privacy: 'Privacidad y derechos',
    privacyText: 'Qué se queda en tu dispositivo y cuándo se conecta Wave. Disponible en inglés.',
    downloads: 'Versiones y descargas',
    downloadsText: 'Consulta las versiones disponibles antes de instalar.',
    project: 'El proyecto',
    projectText: 'Conoce Wave y descubre cómo colaborar.',
    guideUrl: 'docs/guia/',
    hubUrl: 'docs/es/',
  },
};
const esc = (s) =>
  s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const arrow =
  '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none"><path d="M5 12h14m-6-6 6 6-6 6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const book =
  '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none"><path d="M12 6.5c-2-1.5-5-2-8-1v13c3-1 6-.5 8 1m0-13c2-1.5 5-2 8-1v13c-3-1-6-.5-8 1m0-13v13" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
async function save(file, content) {
  const formatted = await prettier.format(content, { ...style, parser: 'html' });
  if (check) {
    if (readFileSync(resolve(root, file), 'utf8') !== formatted)
      throw new Error(`${file} is out of date; run npm run docs:hub`);
  } else writeFileSync(resolve(root, file), formatted);
}
for (const [lang, d] of Object.entries(text)) {
  const topics = guides[lang].sections
    .map(
      (section, index) =>
        `<a class="docs-topic" href="${d.guideUrl}#${esc(section.id)}"><span class="docs-topic-number">${String(index + 1).padStart(2, '0')}</span><span class="docs-topic-copy"><strong>${esc(section.title)}</strong><span>${esc(d.descriptions[index])}</span></span>${arrow}</a>`,
    )
    .join('\n');
  const links = [
    ['docs/privacy/', d.privacy, d.privacyText],
    ['https://github.com/jaime-gaming/Wave/releases', d.downloads, d.downloadsText],
    ['https://github.com/jaime-gaming/Wave/tree/main/docs', d.project, d.projectText],
  ]
    .map(
      ([href, title, description]) =>
        `<a class="docs-resource" href="${href}"><span><strong>${esc(title)}</strong><span>${esc(description)}</span></span>${arrow}</a>`,
    )
    .join('\n');
  await save(
    lang === 'en' ? 'public/docs/index.html' : 'public/docs/es/index.html',
    `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><base href="${lang === 'en' ? '../' : '../../'}"><title>${esc(d.title)} — Wave</title><meta name="description" content="${esc(d.intro)}"><meta name="robots" content="index, follow"><link rel="canonical" href="https://wave.jaime-gaming.com/${d.hubUrl}"><meta property="og:site_name" content="Wave"><meta property="og:type" content="website"><meta property="og:title" content="${esc(d.title)} — Wave"><meta property="og:description" content="${esc(d.intro)}"><meta property="og:url" content="https://wave.jaime-gaming.com/${d.hubUrl}"><meta property="og:image" content="https://wave.jaime-gaming.com/icons/og-image.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:locale" content="${lang === 'es' ? 'es_ES' : 'en_US'}"><meta name="twitter:card" content="summary_large_image"><link rel="stylesheet" href="privacy.css"><link rel="stylesheet" href="docs/docs.css"><script src="privacy-theme.js" defer></script><script src="docs/language.js" defer></script></head>
<body class="docs-body"><a class="guide-skip" href="${d.hubUrl}#content">${esc(d.skip)}</a>
<header class="docs-top"><a class="docs-brand" href="./" aria-label="Wave"><img src="wave-wordmark.svg" alt=""></a><span class="docs-top-title">${esc(d.title)}</span><nav class="docs-languages" aria-label="${esc(d.language)}"><a href="docs/" lang="en"${lang === 'en' ? ' aria-current="page"' : ''}>English</a><a href="docs/es/" lang="es"${lang === 'es' ? ' aria-current="page"' : ''}>Español</a></nav></header>
<div class="docs-layout"><aside class="docs-rail"><nav aria-label="${esc(d.navigation)}"><a class="docs-rail-current" href="${d.hubUrl}" aria-current="page">${book}<span>${esc(d.title)}</span></a><a href="${d.guideUrl}">${esc(d.guide)}</a><a href="docs/privacy/">${esc(d.privacy)}</a><a href="https://github.com/jaime-gaming/Wave/releases">${esc(d.downloads)}</a></nav><a class="docs-back" href="./">← ${esc(d.back)}</a></aside>
<main id="content" tabindex="-1"><header class="docs-heading"><p class="docs-label">WAVE</p><h1>${esc(d.title)}</h1><p>${esc(d.intro)}</p></header><p class="docs-notice">${esc(d.notice)}</p>
<a class="docs-guide" href="${d.guideUrl}"><span class="docs-guide-icon">${book}</span><span class="docs-guide-copy"><strong>${esc(d.guide)}</strong><span>${esc(d.guideDescription)}</span></span>${arrow}</a>
<section aria-labelledby="topics"><div class="docs-section-heading"><h2 id="topics">${esc(d.sections)}</h2><p>${esc(d.sectionsDescription)}</p></div><nav class="docs-topics" aria-label="${esc(d.sections)}">${topics}</nav></section>
<section aria-labelledby="more"><div class="docs-section-heading"><h2 id="more">${esc(d.other)}</h2></div><div class="docs-resources">${links}</div></section>
<footer class="docs-footer"><a href="./">← ${esc(d.back)}</a><span>Wave</span></footer></main></div></body></html>`,
  );
}

// Keep the original addresses working while providing simple, offline-friendly addresses.
const canonicals = {
  'public/docs/guide/index.html': 'https://wave.jaime-gaming.com/docs/guide/',
  'public/docs/guia/index.html': 'https://wave.jaime-gaming.com/docs/guia/',
  'public/docs/privacy/index.html': 'https://wave.jaime-gaming.com/docs/privacy/',
};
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
      'docs/es/': '../es/',
      'help.html': '../guia/',
      'help-en.html': '../guide/',
      'privacy.html': '../privacy/',
    };
    return `${attr}="${destinations[url] ?? '../../' + url}"`;
  });
  if (canonicals[target])
    content = content.replace(
      /<link rel="canonical" href="[^"]*">/,
      `<link rel="canonical" href="${canonicals[target]}">`,
    );
  await save(target, content);
}
