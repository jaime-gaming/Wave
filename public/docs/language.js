/* global window, document, sessionStorage */
(() => {
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  const key = 'wave-docs-language-transition';
  try {
    if (sessionStorage.getItem(key) === 'yes' && !reduce.matches) {
      sessionStorage.removeItem(key);
      document.body.classList.add('docs-language-arriving');
      window.setTimeout(() => document.body.classList.remove('docs-language-arriving'), 1000);
    }
  } catch {}
  document.querySelectorAll('.docs-languages a:not([aria-current])').forEach((link) => {
    link.addEventListener('click', (event) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        reduce.matches
      )
        return;
      event.preventDefault();
      try {
        sessionStorage.setItem(key, 'yes');
      } catch {}
      document.body.classList.add('docs-language-leaving');
      window.setTimeout(() => window.location.assign(link.href), 510);
    });
  });
  window.addEventListener('pageshow', () =>
    document.body.classList.remove('docs-language-leaving'),
  );
})();
