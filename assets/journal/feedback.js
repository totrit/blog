(() => {
  const server = document.currentScript.dataset.server.replace(/\/+$/, '');
  const { text, label } = journalUI;

  async function request(resource, params, body) {
    const query = new URLSearchParams({ ...params, lang: text('en', 'zh-CN') });
    const response = await fetch(`${server}/api/${resource}?${query}`, {
      signal: AbortSignal.timeout(15000),
      method: body ? 'POST' : 'GET',
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: JSON.stringify(body)
    });
    const result = await response.json();
    if (!response.ok || result.errno !== 0) throw new Error('Waline request failed');
    return result.data;
  }

  function plainText(html) {
    const template = document.createElement('template');
    template.innerHTML = html;
    for (const block of template.content.querySelectorAll('br, p, li')) block.after('\n');
    return template.content.textContent.trim().replace(/\n{3,}/g, '\n\n');
  }

  function setup(root) {
    const path = root.dataset.path;
    const key = `kiwi-like:${server}:${path}`;
    const like = root.querySelector('.like');
    const likeStatus = root.querySelector('.like-status');
    const discuss = root.querySelector('.discuss');
    const thread = root.querySelector('.thread');
    const form = thread.querySelector('form');
    const { message, nick } = form.elements;
    const replying = form.querySelector('.replying');
    const submit = form.querySelector('[type="submit"]');
    const messages = thread.querySelector('.messages');
    const more = thread.querySelector('.load-more');
    const loadStatus = thread.querySelector('.load-status');
    const postStatus = thread.querySelector('.post-status');
    let parent = null;
    let nextPage = 1;
    let loadId = 0;
    let likeChanged = false;
    let liked = false;
    try { liked = localStorage.getItem(key) === '1'; } catch {}
    like.setAttribute('aria-pressed', liked);
    like.hidden = discuss.hidden = false;

    function translate() {
      nick.placeholder = nick.ariaLabel = text('Name (optional)', '昵称（选填）');
      message.placeholder = message.ariaLabel = text('Leave a comment…', '写下你的想法…');
      if (parent) replying.firstElementChild.textContent = text(`Replying to ${parent.nick || 'Guest'}`, `回复 ${parent.nick || '访客'}`);
    }
    document.addEventListener('journal-language', translate);
    translate();

    function setCount(button, count) {
      button.querySelector('.count').textContent = count > 0 ? count : '';
    }

    like.addEventListener('click', async () => {
      like.disabled = true;
      label(likeStatus, '', '');
      try {
        const [counter] = await request('article', {}, { path, type: 'reaction0', action: liked ? 'desc' : 'inc' });
        likeChanged = true;
        liked = !liked;
        like.setAttribute('aria-pressed', liked);
        setCount(like, counter.reaction0);
        try { localStorage.setItem(key, liked ? '1' : '0'); } catch {}
      } catch {
        label(likeStatus, 'likeFailed', 'Couldn’t update your like. Try again.');
      } finally {
        like.disabled = false;
      }
    });

    function replyTo(comment) {
      parent = comment;
      replying.hidden = !parent;
      translate();
      message.focus();
    }
    replying.querySelector('button').addEventListener('click', () => replyTo(null));

    function render(comment) {
      const item = document.createElement('div');
      item.className = comment.rid ? 'message child' : 'message';
      const author = document.createElement('strong');
      author.textContent = comment.nick;
      if (!comment.nick) label(author, 'guest', 'Guest');
      if (comment.reply_user?.nick) author.append(` → ${comment.reply_user.nick}`);
      const content = document.createElement('div');
      content.dir = 'auto';
      content.textContent = plainText(comment.comment);
      const reply = document.createElement('button');
      reply.type = 'button';
      label(reply, 'reply', 'Reply');
      reply.addEventListener('click', () => replyTo(comment));
      item.append(author, reply, content);
      messages.append(item);
    }

    async function load(page) {
      const currentLoad = ++loadId;
      more.hidden = true;
      label(loadStatus, 'loading', 'Loading comments…');
      try {
        const result = await request('comment', { path, page, pageSize: 10, sortBy: 'insertedAt_desc' });
        if (currentLoad !== loadId) return;
        if (page === 1) messages.replaceChildren();
        for (const comment of result.data) {
          render(comment);
          for (const child of comment.children || []) render(child);
        }
        setCount(discuss, result.count);
        label(loadStatus, '', '');
        label(more, 'loadMore', 'More comments');
        nextPage = page + 1;
        more.hidden = page >= result.totalPages;
      } catch {
        if (currentLoad !== loadId) return;
        label(loadStatus, 'loadFailed', 'Couldn’t load comments.');
        label(more, 'retry', 'Retry');
        nextPage = page;
        more.hidden = false;
      }
    }

    more.addEventListener('click', () => load(nextPage));
    discuss.addEventListener('click', () => {
      thread.hidden = !thread.hidden;
      discuss.setAttribute('aria-expanded', !thread.hidden);
      if (!thread.hidden && !loadId) load(1);
    });

    form.addEventListener('submit', async event => {
      event.preventDefault();
      const comment = message.value.trim();
      if (!comment || submit.disabled) return;
      submit.disabled = message.readOnly = nick.readOnly = true;
      label(postStatus, '', '');
      try {
        const saved = await request('comment', {}, {
          url: path, comment, nick: nick.value.trim() || text('Guest', '访客'), mail: '', link: '', ua: '',
          ...(parent && { pid: parent.objectId, rid: parent.rid || parent.objectId })
        });
        message.value = '';
        replyTo(null);
        if (saved.status === 'approved') {
          label(postStatus, 'posted', 'Comment posted.');
          await load(1);
        } else {
          label(postStatus, 'pending', 'Comment submitted for review.');
        }
      } catch {
        label(postStatus, 'postFailed', 'Couldn’t confirm submission. Check the thread before trying again.');
      } finally {
        submit.disabled = message.readOnly = nick.readOnly = false;
      }
    });

    return {
      path,
      counts(counter, count) {
        if (!likeChanged) setCount(like, counter.reaction0);
        if (!loadId) setCount(discuss, count);
      }
    };
  }

  const entries = Array.from(document.querySelectorAll('.feedback'), setup);
  while (entries.length) {
    const batch = entries.splice(0, 20);
    const paths = batch.map(entry => entry.path).join(',');
    Promise.all([
      request('article', { path: paths, type: 'reaction0' }),
      request('comment', { type: 'count', url: paths })
    ]).then(([likes, counts]) => {
      batch.forEach((entry, index) => entry.counts(likes[index], counts[index]));
    }).catch(() => {});
  }
})();
