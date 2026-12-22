import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import prettier from 'prettier';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const guides = JSON.parse(readFileSync(path.join(root, 'docs/user-guide.json'), 'utf8'));
const html = (s) =>
  s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const style = await prettier.resolveConfig(path.join(root, 'package.json'));
const check = process.argv.includes('--check');
function save(name, content) {
  const file = path.join(root, name);
  if (check) {
    if (readFileSync(file, 'utf8') !== content)
      throw new Error(`${name} is out of date; run npm run docs:guide`);
  } else writeFileSync(file, content);
}
for (const [lang, guide] of Object.entries(guides)) {
  const other = lang === 'es' ? 'help-en.html' : 'help.html';
  const sections = guide.sections
    .map(
      (item) =>
        `<section class="guide-section" aria-labelledby="${item.id}">\n<h2 id="${item.id}">${html(item.title)}</h2>\n${item.paragraphs.map((p) => `<p>${html(p)}</p>`).join('\n')}\n</section>`,
    )
    .join('\n');
  const contents = guide.sections
    .map((item) => `<li><a href="#${item.id}">${html(item.title)}</a></li>`)
    .join('\n');
  const canonical = `https://wave.jaime-gaming.com/${lang === 'es' ? 'docs/guia/' : 'docs/guide/'}`;
  const page = `<!doctype html>\n<html lang="${lang}">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${html(guide.title)} — Wave</title>\n<meta name="description" content="${html(guide.subtitle)}">\n<meta name="robots" content="index, follow">\n<link rel="canonical" href="${canonical}">\n<meta property="og:site_name" content="Wave">\n<meta property="og:type" content="article">\n<meta property="og:title" content="${html(guide.title)} — Wave">\n<meta property="og:description" content="${html(guide.subtitle)}">\n<meta property="og:url" content="${canonical}">\n<meta property="og:image" content="https://wave.jaime-gaming.com/icons/og-image.png">\n<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">\n<meta property="og:locale" content="${lang === 'es' ? 'es_ES' : 'en_US'}">\n<meta name="twitter:card" content="summary_large_image">\n<link rel="stylesheet" href="privacy.css">\n<link rel="stylesheet" href="help.css">\n<script src="privacy-theme.js" defer></script>\n</head>\n<body>\n<a class="guide-skip" href="#guide-main">${html(guide.skip)}</a>\n<header class="privacy-nav"><div class="docs-return-links"><a class="back-link" href="./">← ${html(guide.back)}</a><a class="back-link" href="${lang === 'es' ? 'docs/es/' : 'docs/'}">← ${lang === 'es' ? 'Volver a la documentación' : 'Back to documentation'}</a></div><a href="${other}" lang="${lang === 'es' ? 'en' : 'es'}">${html(guide.language)}</a></header>\n<main id="guide-main" tabindex="-1">\n<header class="privacy-hero"><h1>${html(guide.title)}</h1><p class="intro">${html(guide.subtitle)}</p></header>\n<p class="notice">${html(guide.notice)}</p>\n<nav class="guide-contents" aria-label="${html(guide.contents)}"><h2>${html(guide.contents)}</h2><ul>\n${contents}\n</ul></nav>\n${sections}\n</main>\n<footer class="privacy-footer"><a href="${lang === 'es' ? 'docs/es/' : 'docs/'}">${lang === 'es' ? 'Documentación' : 'Documentation'}</a><a href="privacy.html">${html(guide.privacy)}</a><a href="https://github.com/jaime-gaming/Wave/releases">${html(guide.source)}</a></footer>\n</body>\n</html>\n`;
  const md = `<!-- Generated from docs/user-guide.json; run npm run docs:guide after editing the source. -->\n# ${guide.title}\n\n${guide.subtitle}\n\n> ${guide.notice}\n\n${guide.sections.map((item) => `## ${item.title}\n\n${item.paragraphs.join('\n\n')}\n`).join('\n')}\n[${guide.privacy}](../PRIVACY.md) · [${guide.source}](https://github.com/jaime-gaming/Wave/releases)\n`;
  save(
    `public/${lang === 'es' ? 'help.html' : 'help-en.html'}`,
    await prettier.format(page, { ...style, parser: 'html' }),
  );
  save(
    `docs/${lang === 'es' ? 'USER_GUIDE.es.md' : 'USER_GUIDE.md'}`,
    await prettier.format(md, { ...style, parser: 'markdown' }),
  );
}
