export function setupModeration({ preview, chinese, element }) {
  const text = chinese ? {
    filter: '评论状态', guest: '访客', reply: '回复', loading: '正在加载…',
    empty: { waiting: '没有待审核的评论。', approved: '还没有通过审核的评论。', spam: '没有垃圾评论。' },
    waiting: '移回待审核', approved: '通过', spam: '标为垃圾评论', sample: '示例评论，刷新页面即可重置。',
    expired: '请刷新页面重新登录。', changed: '评论已更改，请刷新列表。', failed: '操作未确认，请刷新列表。'
  } : {
    filter: 'Comment status', guest: 'Guest', reply: 'Reply', loading: 'Loading…',
    empty: { waiting: 'No comments waiting for review.', approved: 'No approved comments yet.', spam: 'No comments marked as spam.' },
    waiting: 'Move to pending', approved: 'Approve', spam: 'Mark as spam', sample: 'Sample comments only. Reload to reset.',
    expired: 'Reload to sign in again.', changed: 'Comment changed. Refresh the list.', failed: 'Could not confirm. Refresh the list.'
  };
  const samples = [
    { id: 2, status: 'waiting', nick: '小林', comment: '谢谢分享！那张划痕的照片，后来派上用场了吗？', url: '/posts/au-bond-dispute-hearing/' },
    { id: 1, status: 'approved', nick: 'Sam', comment: 'I’m still thinking about that last paragraph.', url: '/posts/humanity-with-ai/' }
  ];
  const filter = element('filter');
  const queue = element('queue');
  const notice = element('notice');
  const empty = element('empty');
  const panel = element('moderation');
  const more = element('more');
  filter.setAttribute('aria-label', text.filter);
  let before;
  let busy = false;

  async function request(url, options) {
    const response = await fetch(url, { ...options, redirect: 'manual' });
    if (response.type === 'opaqueredirect' || [401, 403].includes(response.status)) throw new Error(text.expired);
    if (response.status === 409) throw new Error(text.changed);
    if (!response.ok) throw new Error(text.failed);
    return response;
  }

  function render(item) {
    const row = document.createElement('article');
    row.className = 'sheet';
    const meta = document.createElement('div');
    const author = document.createElement('strong');
    const body = document.createElement('p');
    const actions = document.createElement('div');
    actions.className = 'row';
    const details = [`#${item.id}`];
    if (Number(item.pid) > 0) details.push(`${text.reply} #${item.pid}`);
    if (item.insertedAt) details.push(new Date(item.insertedAt).toLocaleString(chinese ? 'zh-CN' : 'en-AU'));
    author.textContent = item.nick || text.guest;
    meta.append(author, ` · ${details.join(' · ')}`);
    body.textContent = item.comment;
    row.append(meta, body);
    if (/^\/(posts|notes)\/[^/\\?#]+\/$/.test(item.url)) {
      const link = document.createElement('a');
      link.href = `https://kiwihops.com${item.url}#feedback`;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = item.url;
      row.append(link);
    }
    for (const next of ['approved', 'waiting', 'spam']) {
      if (item.status === next) continue;
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = text[next];
      button.onclick = () => update({ item, next });
      actions.append(button);
    }
    row.append(actions);
    queue.append(row);
  }

  async function update({ item, next, append = false } = {}) {
    if (busy) return;
    busy = true;
    panel.inert = true;
    empty.hidden = true;
    notice.textContent = text.loading;
    if (!append && !item) queue.replaceChildren();
    try {
      if (item) {
        const { id, status, updatedAt } = item;
        if (preview) item.status = next;
        else await request('/api/comments', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id, status, updatedAt, next })
        });
        queue.replaceChildren();
      }
      const status = filter.querySelector(':checked').value;
      const params = new URLSearchParams({ status });
      if (append) params.set('before', before);
      const result = preview ? { items: samples.filter(sample => sample.status === status) }
        : await (await request(`/api/comments?${params}`)).json();
      result.items.forEach(render);
      before = result.items.at(-1)?.id;
      more.hidden = !result.more;
      notice.textContent = preview ? text.sample : '';
      empty.hidden = Boolean(queue.childElementCount);
      if (!empty.hidden) empty.querySelector('p').textContent = text.empty[status];
    } catch (error) {
      more.hidden = true;
      notice.textContent = [text.expired, text.changed].includes(error.message) ? error.message : text.failed;
    } finally {
      panel.inert = false;
      busy = false;
    }
  }

  function navigate() {
    const comments = location.hash === '#comments';
    element('editor').hidden = comments;
    panel.hidden = !comments;
    document.querySelectorAll('nav a').forEach(link => {
      if (link.hash === (comments ? '#comments' : '#write')) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
    if (comments) update();
  }
  filter.onchange = () => update();
  element('refresh').onclick = () => update();
  more.onclick = () => update({ append: true });
  window.addEventListener('hashchange', navigate);
  navigate();
}
