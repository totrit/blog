import { setupModeration } from './comments.js';

const preview = location.origin !== 'https://admin.kiwihops.com';
const chinese = (navigator.languages.find(language => /^(en|zh)\b/i.test(language)) || 'en').startsWith('zh');
const labels = chinese ? {
  title: '写随记', discard: '丢弃', remove: '移除', add: '照片', publish: '发布', logout: '退出', link: '随记链接',
  write: '写作', comments: '评论', waiting: '待审核', approved: '已通过', spam: '垃圾评论', refresh: '刷新', more: '加载更多',
  privacy: '草稿仅保存在此设备上。发布后所有人可见。', mode: '管理', preview: '本地预览',
  prompt: '此刻在想什么？', description: '描述这张照片（可选）', language: '随记语言', auto: '自动',
  saved: '草稿已保存在此设备上。', unsaved: '无法保存草稿，请先复制文字。', confirm: '丢弃这篇草稿和照片？',
  processing: '正在压缩照片…', failed: '无法处理照片，请试试其他图片。', publishing: '正在提交…',
  success: '已提交，网站正在构建中。', setup: '尚未开启发布功能。', github: '未能确认提交结果，请重试。',
  expired: '请刷新页面重新登录。', invalid: '请检查随记和照片。', local: '仅供预览，不会发布。'
} : {
  mode: 'Admin', preview: 'Local preview', prompt: 'What’s on your mind?', description: 'Describe the photo (optional)',
  language: 'Note language', auto: 'Auto', saved: 'Draft saved on this device.', unsaved: 'Draft not saved. Copy your text before leaving.',
  confirm: 'Discard this draft and its photo?', processing: 'Compressing photo…', failed: 'Could not process this photo. Try another image.',
  publishing: 'Sending to GitHub…', success: 'Committed. The site takes a moment to rebuild.', setup: 'Publishing is not enabled yet.',
  github: 'Could not confirm the commit. Retry this draft.', expired: 'Reload to sign in again.', invalid: 'Check the note and photo.',
  local: 'Preview only. Nothing will be published.'
};

const element = id => document.getElementById(id);
const form = document.querySelector('form');
const fields = form.querySelector('fieldset');
const note = element('note');
const language = element('language');
const alt = element('alt');
const file = element('file');
const status = element('status');
const draftKey = 'kiwi-hops-draft';
let id;
let photo = null;

if (chinese) {
  document.documentElement.lang = 'zh-Hans';
  document.querySelectorAll('[data-label]').forEach(item => { item.textContent = labels[item.dataset.label]; });
}
element('mode').textContent = preview ? labels.preview : labels.mode;
element('logout').hidden = preview;
note.placeholder = labels.prompt;
alt.placeholder = labels.description;
alt.setAttribute('aria-label', labels.description);
language.setAttribute('aria-label', labels.language);
setupModeration({ preview, chinese, element });

function detectedLanguage() {
  return /\p{Script=Han}/u.test(note.value) ? 'zh-Hans' : 'en';
}

function render() {
  language.options[0].textContent = note.value.trim() ? `${labels.auto} · ${detectedLanguage() === 'en' ? 'EN' : '中文'}` : labels.auto;
  element('publish').disabled = preview || !note.value.trim();
  element('clear').hidden = !note.value && !photo;
  element('attachment').hidden = Boolean(!photo);
  element('attach').hidden = Boolean(photo);
  if (photo) element('photo').src = photo;
  else element('photo').removeAttribute('src');
}

function draft() {
  return { id, text: note.value, language: language.value, photo, alt: alt.value };
}

function save() {
  id = crypto.randomUUID().replaceAll('-', '');
  element('result').hidden = true;
  render();
  try {
    if (note.value || photo) localStorage.setItem(draftKey, JSON.stringify(draft()));
    else localStorage.removeItem(draftKey);
    status.textContent = preview ? labels.local : note.value || photo ? labels.saved : '';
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
    photo = saved.photo;
    alt.value = saved.alt;
    status.textContent = labels.saved;
  }
  if (preview) status.textContent = labels.local;
} catch {
  status.textContent = labels.unsaved;
}
render();

for (const input of [note, language, alt]) input.addEventListener('input', save);
function clearDraft() {
  form.reset();
  photo = null;
  save();
}
element('clear').onclick = () => { if (confirm(labels.confirm)) clearDraft(); };
element('attach').onclick = () => file.click();
element('remove').onclick = () => {
  photo = null;
  alt.value = '';
  save();
};

file.onchange = async () => {
  const [image] = file.files;
  if (!image) return;
  fields.disabled = true;
  status.textContent = labels.processing;
  try {
    const bitmap = await createImageBitmap(image);
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    let compressed = canvas.toDataURL('image/jpeg', .82);
    if (compressed.length > 1800000) compressed = canvas.toDataURL('image/jpeg', .6);
    if (compressed.length > 1800000 || !compressed.startsWith('data:image/jpeg;base64,')) throw new Error();
    photo = compressed;
    save();
  } catch {
    status.textContent = labels.failed;
  } finally {
    file.value = '';
    fields.disabled = false;
  }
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
