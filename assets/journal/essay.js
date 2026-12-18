(() => {
  const wide = window.matchMedia('(min-width: 961px)');
  let headings = [];
  let links = [];
  let active;

  function markSection() {
    if (!links.length) return;
    const bottom = window.scrollY > 0 && window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1;
    const index = bottom ? headings.length - 1 : headings.findLastIndex(heading => heading.getBoundingClientRect().top <= 64);
    const current = links[Math.max(0, index)];
    if (active === current) return;
    active?.removeAttribute('aria-current');
    current.setAttribute('aria-current', 'location');
    active = current;
  }

  function prepareFigures() {
    for (const paragraph of document.querySelectorAll('.essay .prose > p')) {
      const media = paragraph.lastElementChild;
      if (!media || media !== paragraph.lastChild) continue;
      const image = media.matches('a') ? media.querySelector(':scope > img:only-child') : media;
      if (!image?.matches('img:not(.emoji, .icon)') || media.textContent.trim()) continue;
      if (media.previousSibling && !/\n\s*$/.test(media.previousSibling.textContent)) continue;

      const figure = document.createElement('figure');
      paragraph.after(figure);
      figure.append(media);
      if (!paragraph.hasChildNodes()) paragraph.remove();

      const label = image.title || image.alt;
      if (!label) continue;
      const caption = document.createElement('figcaption');
      caption.textContent = label;
      if (label === image.alt) caption.setAttribute('aria-hidden', 'true');
      figure.append(caption);
    }
  }

  function prepareEssay() {
    prepareFigures();
    const contents = document.querySelector('.essay .contents');
    if (contents && !contents.hidden) return;
    const prose = document.querySelector('.essay .prose:not([hidden])');
    headings = [...prose.querySelectorAll(':scope > h2[id]')];
    links = [];
    active = null;
    if (!contents || headings.length < 2) return;

    const list = contents.querySelector('ol');
    list.lang = prose.lang;
    links = headings.map(heading => {
      const item = document.createElement('li');
      const link = document.createElement('a');
      link.href = `#${heading.id}`;
      link.textContent = heading.textContent;
      item.append(link);
      list.append(item);
      return link;
    });
    contents.open = wide.matches;
    contents.hidden = false;
    markSection();
  }

  wide.addEventListener('change', () => {
    const contents = document.querySelector('.essay .contents');
    if (contents) contents.open = wide.matches;
  });
  window.addEventListener('scroll', markSection, { passive: true });
  window.addEventListener('hashchange', prepareEssay);
  document.addEventListener('journal-language', () => {
    const contents = document.querySelector('.essay .contents');
    if (!contents) return;
    contents.hidden = true;
    contents.querySelector('ol').replaceChildren();
    prepareEssay();
  });
  prepareEssay();
})();
