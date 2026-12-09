document.body.classList.add('fade-in');
window.addEventListener('pageshow', () => { document.body.classList.remove('fade-out'); document.body.classList.add('fade-in'); });
document.querySelectorAll('.transition-link').forEach(link => {
  link.addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault(); document.body.classList.remove('fade-in'); document.body.classList.add('fade-out'); document.documentElement.classList.add('is-loading');
    setTimeout(() => { window.location.href = link.href; }, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 240);
  });
});
async function loadGallery() {
  const container = document.getElementById('gallery-container');
  if (!container) return;
  const category = new URLSearchParams(window.location.search).get('category');
  const slug = window.location.pathname.replace(/^\/|\/$/g, '');
  const custom = slug !== 'gallery' && slug !== 'gallery.html';
  if (!custom) { window.location.replace('/#galleries'); return; }
  const names = { wildlife: 'Wildlife and Animals', sport: 'Sport', motorsport: 'Motorsport', other: 'Other Photos' };
  const status = document.createElement('p'); status.className = 'gallery-status'; status.setAttribute('role', 'status'); container.replaceChildren(status);
  if (!custom && !Object.hasOwn(names, category)) { status.textContent = 'Choose a gallery from the home page.'; return; }
  if (!custom) document.getElementById('category-title').textContent = names[category];
  document.documentElement.classList.add('is-loading');
  { const sp = document.createElement('span'); sp.className = 'spinner'; status.replaceChildren(sp, document.createTextNode(' Loading photographs…')); }
  try {
    const config = window.PORTFOLIO_CONFIG;
    const url = custom ? `${config.apiUrl}/galleries/${encodeURIComponent(slug)}` : `${config.apiUrl}/photos?gallery=${encodeURIComponent(category)}`;
    const response = await fetch(url, { signal: AbortSignal.timeout(20000) });
    if (!response.ok) throw new Error('Gallery request failed');
    const data = await response.json();
    if (custom) { document.getElementById('category-title').textContent = data.gallery.name; document.title = `${data.gallery.name} | Keyte Hipkins Photography`; }
    const photos = custom ? data.photos : data; if (!Array.isArray(photos)) throw new Error('Invalid gallery response');
    if (!photos.length) { status.textContent = 'New photographs are coming soon.'; document.documentElement.classList.remove('is-loading'); return; }
    await renderGalleryRows(container, photos, custom ? data.gallery.name : names[category]);
    document.documentElement.classList.remove('is-loading'); document.documentElement.classList.add('load-complete'); setTimeout(() => document.documentElement.classList.remove('load-complete'), 600);
  } catch {
    document.documentElement.classList.remove('is-loading');
    status.textContent = 'We couldn’t load the photographs. Please try again. ';
    const retry = document.createElement('button'); retry.textContent = 'Retry'; retry.addEventListener('click', loadGallery); status.append(retry);
  }
}
// Same justified, colour-blotched rows as the home page. Row height scales with the number of photos:
// small galleries get big photos, large galleries get smaller ones.
async function renderGalleryRows(container, photos, fallbackAlt) {
  const [{ photoRows }, { sampleColours, colourOrder, newLayoutSeed }, { createPhotoViewer }] = await Promise.all([
    import('/photo-layout.js?v=10'), import('/photo-colour.js?v=1'), import('/photo-viewer.js?v=1')
  ]);
  const photoViewer = createPhotoViewer({ getCards: () => cards, onClose: () => schedule() });
  const samples = await sampleColours(photos);
  const seed = newLayoutSeed(), gap = 18;
  let cards = photos.map((photo, index) => {
    const figure = document.createElement('figure'); figure.className = 'photo-tile';
    const image = document.createElement('img'); image.alt = photo.description || fallbackAlt; image.loading = 'lazy'; image.decoding = 'async';
    const open = document.createElement('button'); open.type = 'button'; open.className = 'photo-open';
    open.setAttribute('aria-label', photo.description ? 'Enlarge photograph: ' + photo.description : 'Enlarge photograph');
    open.setAttribute('aria-haspopup', 'dialog'); open.setAttribute('aria-controls', 'photoViewer');
    open.append(image); figure.append(open);
    open.addEventListener('click', () => photoViewer.open(open));
    const card = { figure, image, open, photo, ratio: samples[index]?.ratio || 1.5, colour: samples[index]?.colour || null };
    image.addEventListener('load', () => { const ratio = image.naturalWidth / image.naturalHeight; figure.classList.add('loaded'); if (Math.abs(ratio - card.ratio) / card.ratio > 0.01) { card.ratio = ratio; schedule(); } });
    image.src = photo.url.replace('/upload/', '/upload/w_1200,q_auto,f_auto/');
    return card;
  });
  const targetHeight = width => {
    const base = width < 600 ? 150 : 250;
    const scale = Math.min(2, Math.max(0.7, (24 / cards.length) ** 0.4));
    return Math.round(Math.min(base * scale, window.innerHeight * 0.75));
  };
  container.classList.add('photo-rows');
  container.replaceChildren();
  const observer = 'IntersectionObserver' in window && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ? new IntersectionObserver(entries => { for (const entry of entries) if (entry.isIntersecting) { entry.target.classList.remove('reveal-pending'); observer.unobserve(entry.target); } }, { threshold: .05 }) : null;
  if (observer) for (const card of cards) { card.figure.classList.add('reveal-pending'); observer.observe(card.figure); }
  let orderedWidth = 0, frame;
  function layout() {
    if (photoViewer.isOpen()) return; // keep tiles still while a photo is open, so it can close back into place
    const width = container.clientWidth;
    if (!width) return;
    const target = targetHeight(width);
    if (!orderedWidth || Math.abs(width - orderedWidth) / orderedWidth > 0.15) {
      cards = colourOrder(cards, { width, target, gap, seed }).map(i => cards[i]);
      orderedWidth = width;
    }
    const fragment = document.createDocumentFragment();
    let index = 0;
    for (const row of photoRows(cards.map(card => card.ratio), width, target, gap)) {
      const element = document.createElement('div'); element.className = 'photo-row';
      for (const ratio of row.ratios) {
        const card = cards[index++];
        card.figure.style.width = `${ratio * row.height}px`;
        card.image.style.height = `${row.height}px`;
        card.figure.style.setProperty('--d', `${element.childElementCount * 70}ms`); // ripple across the row
        element.append(card.figure);
      }
      fragment.append(element);
    }
    container.replaceChildren(fragment);
  }
  function schedule() { cancelAnimationFrame(frame); frame = requestAnimationFrame(layout); }
  new ResizeObserver(schedule).observe(container);
  layout();
}
loadGallery();
