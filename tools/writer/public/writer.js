import { setupModeration } from './comments.js';

const preview = location.origin !== 'https://admin.kiwihops.com';
const chinese = (navigator.languages.find(language => /^(en|zh)\b/i.test(language)) || 'en').startsWith('zh');
const labels = chinese ? {
  title: '写随记', discard: '丢弃', add: '照片', limit: '最多4张照片。', publish: '发布', logout: '退出', link: '随记链接',
  write: '写作', comments: '评论', waiting: '待审核', approved: '已通过', spam: '垃圾评论', refresh: '刷新', more: '加载更多',
  privacy: '草稿仅保存在此设备上。发布后所有人可见。', mode: '管理', preview: '本地预览',
  prompt: '此刻在想什么？', description: '添加描述', describe: '照片描述', language: '随记语言', auto: '自动',
  saved: '草稿已保存在此设备上。', unsaved: '无法保存草稿，请先复制文字。', confirm: '丢弃这篇草稿和照片？', removePhoto: '移除照片',
  processing: '正在压缩照片…', failed: '无法处理照片，请试试其他图片。', publishing: '正在提交…',
  success: '已提交，网站正在构建中。', setup: '尚未开启发布功能。', github: '未能确认提交结果，请重试。',
  expired: '请刷新页面重新登录。', invalid: '请检查随记和照片。', local: '仅供预览，不会发布。'
} : {
  mode: 'Admin', preview: 'Local preview', limit: 'Up to 4 photos.', removePhoto: 'Remove photo', prompt: 'What’s on your mind?', description: 'Add a description', describe: 'Description for photo',
  language: 'Note language', auto: 'Auto', saved: 'Draft saved on this device.', unsaved: 'Draft not saved. Copy your text before leaving.',
  confirm: 'Discard this draft and its photos?', processing: 'Compressing photo…', failed: 'Could not process this photo. Try another image.',
  publishing: 'Sending to GitHub…', success: 'Committed. The site takes a moment to rebuild.', setup: 'Publishing is not enabled yet.',
  github: 'Could not confirm the commit. Retry this draft.', expired: 'Reload to sign in again.', invalid: 'Check the note and photos.',
  local: 'Preview only. Nothing will be published.'
};

const element = id => document.getElementById(id);
const form = document.querySelector('form');
const fields = form.querySelector('fieldset');
const note = element('note');
const language = element('language');
const file = element('file');
const status = element('status');
const draftKey = 'kiwi-hops-draft';
let id;
const maxPhotos = 4;
const photoLimit = 600000;
let photos = [];

if (chinese) {
  document.documentElement.lang = 'zh-Hans';
  document.querySelectorAll('[data-label]').forEach(item => { item.textContent = labels[item.dataset.label]; });
}
element('mode').textContent = preview ? labels.preview : labels.mode;
element('logout').hidden = preview;
note.placeholder = labels.prompt;
language.setAttribute('aria-label', labels.language);
setupModeration({ preview, chinese, element });

function detectedLanguage() {
  return /\p{Script=Han}/u.test(note.value) ? 'zh-Hans' : 'en';
}

function render() {
  language.options[0].textContent = note.value.trim() ? `${labels.auto} · ${detectedLanguage() === 'en' ? 'EN' : '中文'}` : labels.auto;
  element('publish').disabled = preview || !note.value.trim();
  element('clear').hidden = !note.value && !photos.length;
  element('attach').hidden = photos.length >= maxPhotos;
  const list = element('attachments');
  list.hidden = !photos.length;
  list.replaceChildren(...photos.map((photo, index) => {
    const item = document.createElement('div');
    item.className = 'attachment';
    const image = document.createElement('img');
    image.src = photo.src;
    image.alt = '';
    const description = document.createElement('input');
    Object.assign(description, { type: 'text', maxLength: 200, dir: 'auto', value: photo.alt, placeholder: labels.description });
    description.setAttribute('aria-label', `${labels.describe} ${index + 1}`);
    description.addEventListener('input', () => { photo.alt = description.value; save(false); });
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
    remove.setAttribute('aria-label', `${labels.removePhoto} ${index + 1}`);
    remove.onclick = () => { photos.splice(index, 1); save(); };
    item.append(image, description, remove);
    return item;
  }));
}

function draft() {
  return { id, text: note.value, language: language.value, photos };
}

// Typing a photo description keeps its input in place, so only redraw the photos when they change.
function save(redraw = true) {
  id = crypto.randomUUID().replaceAll('-', '');
  element('result').hidden = true;
  if (redraw) render();
  try {
    if (note.value || photos.length) localStorage.setItem(draftKey, JSON.stringify(draft()));
    else localStorage.removeItem(draftKey);
    status.textContent = preview ? labels.local : note.value || photos.length ? labels.saved : '';
  } catch {
    status.textContent = labels.unsaved;
  }
}

try {
  const saved = JSON.parse(localStorage.getItem(draftKey));
  if (saved) {
    id = saved.id;
    note.value = saved.text;
    language.value = saved.language;
    // Drafts saved before notes could hold several photos kept a single photo and description.
    photos = saved.photos ?? (saved.photo ? [{ src: saved.photo, alt: saved.alt ?? '' }] : []);
    status.textContent = labels.saved;
  }
  if (preview) status.textContent = labels.local;
} catch {
  status.textContent = labels.unsaved;
}
render();

for (const input of [note, language]) input.addEventListener('input', () => save());
function clearDraft() {
  form.reset();
  photos = [];
  save();
}
element('clear').onclick = () => { if (confirm(labels.confirm)) clearDraft(); };
element('attach').onclick = () => file.click();

// Scale to at most 1600px and lower the quality until each photo fits its share of the draft and the upload.
async function compress(file) {
  const bitmap = await createImageBitmap(file);
  try {
    for (const edge of [1600, 1280]) {
      const scale = Math.min(1, edge / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext('2d');
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      for (const quality of [.82, .72, .62]) {
        const compressed = canvas.toDataURL('image/jpeg', quality);
        if (!compressed.startsWith('data:image/jpeg;base64,')) throw new Error();
        if (compressed.length <= photoLimit) return compressed;
      }
    }
    throw new Error();
  } finally {
    bitmap.close();
  }
}

file.onchange = async () => {
  const chosen = [...file.files];
  if (!chosen.length) return;
  const room = maxPhotos - photos.length;
  fields.disabled = true;
  status.textContent = labels.processing;
  let failed = false;
  for (const image of chosen.slice(0, room)) {
    try {
      photos.push({ src: await compress(image), alt: '' });
    } catch {
      failed = true;
    }
  }
  file.value = '';
  fields.disabled = false;
  save();
  if (failed) status.textContent = labels.failed;
  else if (chosen.length > room) status.textContent = labels.limit;
};

form.onsubmit = async event => {
  event.preventDefault();
  if (preview || fields.disabled || !note.value.trim()) return;
  fields.disabled = true;
  status.textContent = labels.publishing;
  const entry = draft();
  if (entry.language === 'auto') entry.language = detectedLanguage();
  try {
    const response = await fetch('/api/notes', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, redirect: 'manual', body: JSON.stringify(entry)
    });
    if (response.type === 'opaqueredirect' || [401, 403].includes(response.status)) {
      status.textContent = labels.expired;
      return;
    }
    const result = await response.json();
    if (!response.ok || !result.url) {
      status.textContent = labels[result.error] || labels.github;
      return;
    }
    clearDraft();
    status.textContent = labels.success;
    element('result').href = result.url;
    element('result').hidden = false;
  } catch {
    status.textContent = labels.github;
  } finally {
    fields.disabled = false;
  }
};
