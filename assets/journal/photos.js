// Open a note's photos full size. Arrow keys or a swipe move between them; Escape, a tap outside or a swipe down closes.
(() => {
  if (!document.querySelector('.photos')) return;
  const icon = path => `<svg class="icon" aria-hidden="true" viewBox="0 0 24 24"><path d="${path}"/></svg>`;
  const viewer = document.createElement('dialog');
  viewer.className = 'viewer';
  viewer.innerHTML = `<figure><img alt=""><figcaption></figcaption></figure><p class="count" aria-live="polite"></p>
    <button type="button" class="close">${icon('M6 6l12 12M18 6 6 18')}</button>
    <button type="button" class="previous">${icon('M15 5l-7 7 7 7')}</button>
    <button type="button" class="next">${icon('M9 5l7 7-7 7')}</button>`;
  document.body.append(viewer);
  const image = viewer.querySelector('img');
  const caption = viewer.querySelector('figcaption');
  const count = viewer.querySelector('.count');
  const [close, previous, next] = viewer.querySelectorAll('button');
  let photos = [];
  let index = 0;
  let opener;

  function show(position) {
    index = Math.max(0, Math.min(photos.length - 1, position));
    const thumbnail = photos[index].querySelector('img');
    image.src = photos[index].href;
    image.alt = thumbnail.alt;
    caption.textContent = thumbnail.alt;
    caption.hidden = !thumbnail.alt;
    count.textContent = photos.length > 1 ? `${index + 1} / ${photos.length}` : '';
    previous.hidden = next.hidden = photos.length < 2;
    previous.disabled = index === 0;
    next.disabled = index === photos.length - 1;
    for (const neighbour of [photos[index - 1], photos[index + 1]]) if (neighbour) new Image().src = neighbour.href;
  }

  document.addEventListener('click', event => {
    const photo = event.target.closest('.photos .photo');
    if (!photo || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    opener = photo;
    photos = [...photo.closest('.photos').querySelectorAll('.photo')];
    close.ariaLabel = journalUI.text('Close', '关闭');
    previous.ariaLabel = journalUI.text('Previous photo', '上一张');
    next.ariaLabel = journalUI.text('Next photo', '下一张');
    show(photos.indexOf(photo));
    viewer.showModal();
    close.focus();
  });
  viewer.addEventListener('close', () => {
    image.removeAttribute('src');
    opener?.focus();
  });
  close.addEventListener('click', () => viewer.close());
  previous.addEventListener('click', () => show(index - 1));
  next.addEventListener('click', () => show(index + 1));
  viewer.addEventListener('click', event => {
    if (event.target === viewer || event.target.matches('figure')) viewer.close();
  });
  viewer.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft') show(index - 1);
    else if (event.key === 'ArrowRight') show(index + 1);
  });

  // Touch: swipe sideways to move, down to close. Ignored while the page is pinch-zoomed, so zoomed photos can be panned.
  let start;
  viewer.addEventListener('touchstart', event => {
    start = event.touches.length === 1 && (window.visualViewport?.scale ?? 1) <= 1.01 ? event.touches[0] : null;
  }, { passive: true });
  viewer.addEventListener('touchend', event => {
    if (!start) return;
    const end = event.changedTouches[0];
    const dx = end.clientX - start.clientX;
    const dy = end.clientY - start.clientY;
    start = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) show(index + (dx < 0 ? 1 : -1));
    else if (dy > 90 && dy > Math.abs(dx) * 1.5) viewer.close();
  });
})();
