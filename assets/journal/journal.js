const theme = document.querySelector('#theme');
function setTheme(dark) {
  document.documentElement.classList.toggle('dark', dark);
  theme.setAttribute('aria-label', journalUI.themeLabel(dark));
}

theme.hidden = false;
theme.addEventListener('click', () => {
  const dark = !document.documentElement.classList.contains('dark');
  setTheme(dark);
  try { localStorage.setItem('journal-theme', dark ? 'dark' : 'light'); } catch {}
});
try { setTheme(localStorage.getItem('journal-theme') === 'dark'); } catch {}

const share = document.querySelector('details.share');
if (share) {
  const summary = share.querySelector('summary');
  const copy = share.querySelector('.copy-link');
  const native = share.querySelector('.native-share');
  const manual = share.querySelector('label');
  const input = manual.querySelector('input');
  const status = share.querySelector('[role="status"]');
  const original = { title: document.querySelector('meta[property="og:title"]').content, url: input.value };
  const data = {};

  // Share the version on screen: a translation gets its own title and a ?lang= link.
  function describe() {
    const translated = input.dataset.translationLang === document.body.lang;
    data.title = document.querySelector('main h1[data-locale]:not([hidden])')?.textContent ?? original.title;
    data.url = input.value = translated ? input.dataset.translationUrl : original.url;
  }
  describe();

  function selectLink() {
    manual.hidden = false;
    input.focus();
    input.select();
  }

  manual.hidden = true;
  copy.hidden = false;
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(data.url);
      status.textContent = journalUI.text('Link copied', '链接已复制');
    } catch {
      selectLink();
    }
  });
  native.hidden = !navigator.share || (navigator.canShare && !navigator.canShare(data));
  native.addEventListener('click', async () => {
    try {
      await navigator.share(data);
      share.open = false;
      summary.focus();
    } catch (error) {
      if (error.name !== 'AbortError') selectLink();
    }
  });
  share.querySelectorAll('a').forEach(link => link.addEventListener('click', () => { share.open = false; }));
  share.addEventListener('toggle', () => {
    if (share.open) return;
    manual.hidden = true;
    status.textContent = '';
  });
  share.addEventListener('keydown', event => {
    if (event.key === 'Escape' && share.open) {
      share.open = false;
      summary.focus();
    }
  });
  document.addEventListener('click', event => {
    if (!share.contains(event.target)) share.open = false;
  });
  document.addEventListener('journal-language', () => {
    share.open = false;
    describe();
  });
}

// Readers in English see only entries they can read; readers in Chinese see everything.
function readable(element) {
  return document.body.lang !== 'en' || element.dataset.languages.split(' ').includes('en');
}

// Archive and topic lists keep everything when none of it is in English, rather than showing an empty page.
function filterArchive() {
  const rows = [...document.querySelectorAll('.archive-row[data-languages]')];
  const filtering = rows.some(readable);
  for (const row of rows) row.hidden = filtering && !readable(row);
  for (const year of document.querySelectorAll('.inner > h2')) {
    let row = year.nextElementSibling;
    let visible = false;
    for (; row?.matches('.archive-row'); row = row.nextElementSibling) visible ||= !row.hidden;
    year.hidden = !visible;
  }
  for (const topic of document.querySelectorAll('.topics li[data-english]')) {
    const count = topic.querySelector('span');
    count.dataset.original ??= count.textContent;
    const english = document.body.lang === 'en';
    count.textContent = english ? topic.dataset.english : count.dataset.original;
    topic.hidden = english && topic.dataset.english === '0';
  }
}
filterArchive();
document.addEventListener('journal-language', filterArchive);

const toolbar = document.querySelector('.toolbar');
if (toolbar) {
  const buttons = toolbar.querySelectorAll('[data-filter]');
  const search = toolbar.querySelector('input');
  const empty = document.querySelector('.empty');
  const entries = [...document.querySelectorAll('.entry')].map(element => {
    const summaries = [...element.querySelectorAll('.summary p')].map(summary => ({ summary, opening: summary.textContent }));
    const text = [...element.querySelectorAll('h2, .thought, .summary p')].map(item => item.textContent).join(' ');
    return {
      element, summaries, url: element.querySelector('h2 a, .permalink').getAttribute('href'),
      preview: text.toLowerCase(), content: '', metadata: ''
    };
  });
  let filter = 'all';
  let indexState = 'idle';

  async function loadIndex() {
    if (indexState !== 'idle') return;
    indexState = 'loading';
    try {
      const response = await fetch(search.dataset.index);
      if (!response.ok) throw new Error('Search index unavailable');
      const records = await response.json();
      const index = new Map(records.map(record => [record.url, record]));
      for (const entry of entries) {
        const record = index.get(entry.url);
        if (!record) continue;
        entry.content = record.content;
        entry.metadata = `${record.title} ${record.categories} ${record.tags}`.toLowerCase();
      }
      indexState = 'ready';
    } catch {
      indexState = 'offline';
    }
    update();
  }

  function excerpt(text, position, length) {
    const start = Math.max(0, position - 36);
    const end = position + length + 64;
    return (start ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : '');
  }

  function update() {
    const query = search.value.trim().toLowerCase();
    if (query) loadIndex();
    for (const { element, preview, summaries, content, metadata } of entries) {
      const match = preview.includes(query);
      const position = match ? -1 : content.toLowerCase().indexOf(query);
      element.hidden = !readable(element) || (filter !== 'all' && element.dataset.kind !== filter) ||
        (!match && position < 0 && !metadata.includes(query));
      for (const { summary, opening } of summaries) {
        summary.textContent = position < 0 ? opening : excerpt(content, position, query.length);
      }
    }
    empty.hidden = entries.some(({ element }) => !element.hidden);
    const untranslated = entries.some(({ element }) => !readable(element) && (filter === 'all' || element.dataset.kind === filter));
    if (!query && untranslated) empty.textContent = 'Nothing in English here yet. Choose 中文 above to see entries in Chinese.';
    else if (filter === 'notes' && !query) empty.textContent = journalUI.text('No notes yet.', '还没有短记。');
    else if (indexState === 'loading') empty.textContent = journalUI.text('Searching full entries…', '正在搜索全文…');
    else if (indexState === 'offline') empty.textContent = journalUI.text('No matches in titles, previews or notes. Full-text search is unavailable.', '标题、摘要和短记中没有匹配结果。暂时无法搜索全文。');
    else empty.textContent = journalUI.text('No matching entries. Try another search or filter.', '没有找到匹配的日志，试试其他关键词或筛选条件。');
  }

  for (const button of buttons) {
    button.addEventListener('click', () => {
      filter = button.dataset.filter;
      buttons.forEach(item => item.setAttribute('aria-pressed', item === button));
      update();
    });
  }
  search.addEventListener('input', update);
  document.addEventListener('journal-language', update);
  search.addEventListener('focus', () => {
    if (indexState === 'offline') indexState = 'idle';
    loadIndex();
  });
  toolbar.hidden = false;
  update();
}
