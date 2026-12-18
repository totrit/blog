const journalUI = (() => {
  const chinese = {
    journal: '日志', about: '关于', archive: '归档', browse: '浏览归档',
    categories: '分类', tags: '标签', preview: '本地预览',
    tagline: '关于技术与日常生活的观察。', by: '作者：',
    all: '全部', essays: '文章', notes: '短记', essay: '文章', note: '短记',
    read: '阅读全文', contents: '文章目录', top: '回到顶部',
    share: '分享', copy: '复制链接', send: '分享…', poster: '保存海报', manual: '请手动复制链接',
    like: '点赞', comment: '评论', postComment: '发表评论', reply: '回复', cancel: '取消',
    guest: '访客', loadMore: '更多评论', retry: '重试', loading: '正在加载评论…',
    likeFailed: '点赞状态未能更新，请重试。', loadFailed: '评论加载失败。',
    postFailed: '未能确认提交，请稍后查看评论再重试。', posted: '评论已发表。', pending: '评论已提交，等待审核。',
    greeting: '你好，我是 Alvin Ma。',
    notFound: '404：找不到页面', missingPage: '这个页面可能已移走，或者链接有误。'
  };
  const picker = document.querySelector('#language');
  let locale;

  function preferredLanguage() {
    const languages = navigator.languages?.length ? navigator.languages : [navigator.language];
    const supported = languages.find(language => /^(zh|en)(-|$)/i.test(language));
    return /^zh/i.test(supported) ? 'zh-Hans' : 'en';
  }

  function text(english, translation) {
    return locale === 'zh-Hans' ? translation : english;
  }

  function themeLabel(dark) {
    return dark ? text('Switch to light mode', '切换到浅色模式') : text('Switch to dark mode', '切换到深色模式');
  }

  function label(element, key, english) {
    element.dataset.ui = key;
    element.dataset.original = english;
    element.textContent = text(english, chinese[key] ?? english);
  }

  function translate(root = document) {
    for (const element of root.querySelectorAll('[data-ui]')) {
      label(element, element.dataset.ui, element.dataset.original ?? element.textContent);
    }
    for (const element of root.querySelectorAll('[data-locale]')) {
      element.hidden = element.dataset.locale !== locale;
    }
    for (const time of root.querySelectorAll('.meta time[datetime], .archive-row time[datetime]')) {
      const [year, month, day] = time.dateTime.slice(0, 10).split('-');
      const date = time.querySelector('.date');
      date.dataset.original ??= date.textContent;
      date.textContent = text(date.dataset.original, `${year}年${Number(month)}月${Number(day)}日`);
      const link = time.closest('.entry')?.querySelector('.permalink');
      if (link) {
        link.dataset.original ??= link.ariaLabel;
        link.ariaLabel = text(link.dataset.original, `查看 ${date.textContent} 的短记`);
      }
    }
    const search = root.querySelector('.search input');
    if (search) {
      search.placeholder = text('Search', '搜索');
      search.ariaLabel = text('Search entries', '搜索日志');
      root.querySelector('.toolbar [role="group"]').ariaLabel = text('Filter the journal', '筛选日志');
      root.querySelector('.intro img').alt = text('A pen sketch of a ferry crossing Sydney Harbour at sunset', '钢笔画：夕阳下，一艘渡轮驶过悉尼港');
    }
  }

  function apply() {
    locale = picker.value === 'auto' ? preferredLanguage() : picker.value;
    document.body.lang = locale;
    if (!document.querySelector('article.reading')) document.documentElement.lang = locale;
    picker.previousElementSibling.textContent = text('EN', '中文');
    picker.ariaLabel = text('Interface language', '界面语言');
    picker.title = picker.ariaLabel;
    picker.options[0].textContent = text('Automatic (browser)', '自动（跟随浏览器）');
    document.querySelector('.brand').ariaLabel = text('Kiwi Hops home', 'Kiwi Hops 首页');
    document.querySelector('.masthead nav').ariaLabel = text('Main', '主导航');
    const feed = document.querySelector('.masthead-tools a');
    feed.title = feed.ariaLabel = text('Subscribe via Atom', '订阅 Atom 源');
    document.querySelector('#theme').ariaLabel = themeLabel(document.documentElement.classList.contains('dark'));
    translate();
    const heading = document.querySelector('main h1[data-ui], main h1[data-locale]:not([hidden])');
    if (heading) {
      const title = document.querySelector('title');
      title.dataset.original ??= title.textContent;
      const label = heading.dataset.ui === 'greeting' ? chinese.about : heading.textContent;
      title.textContent = heading.dataset.locale ? `${label} — Kiwi Hops` : text(title.dataset.original, `${label} — Kiwi Hops`);
    }
    document.dispatchEvent(new Event('journal-language'));
  }

  // A shared ?lang= link shows that language for this visit without changing the saved choice.
  const requested = new URLSearchParams(location.search).get('lang');
  try {
    const saved = localStorage.getItem('journal-language');
    if (saved === 'en' || saved === 'zh-Hans') picker.value = saved;
  } catch {}
  if (requested === 'en' || requested === 'zh-Hans') picker.value = requested;
  picker.addEventListener('change', () => {
    try {
      if (picker.value === 'auto') localStorage.removeItem('journal-language');
      else localStorage.setItem('journal-language', picker.value);
    } catch {}
    apply();
  });
  window.addEventListener('languagechange', () => {
    if (picker.value === 'auto') apply();
  });
  apply();
  picker.parentElement.hidden = false;
  return { translate, text, themeLabel, label };
})();
