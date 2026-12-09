import './contact.js?v=11';
if ('IntersectionObserver' in window && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      }
    }
  }, { threshold: 0.08 });
  document.querySelectorAll('.home-section > h2, .home-contact p, .simple-links').forEach(element => {
    element.classList.add('scroll-reveal');
    observer.observe(element);
  });
}
import { photoRows } from './photo-layout.js?v=10';
import { sampleColours, colourOrder, newLayoutSeed } from './photo-colour.js?v=1';
import { createPhotoViewer } from './photo-viewer.js?v=1';
const gallery = document.getElementById('photo-gallery');
const portrait = document.getElementById('portrait');
if (portrait) {
  const shown = () => portrait.closest('figure').classList.add('loaded');
  portrait.complete ? shown() : portrait.addEventListener('load', shown, { once: true });
}
const galleryStatus = document.getElementById('gallery-status');
const photoViewer = createPhotoViewer({ getCards: () => photoCards, onClose: () => scheduleLayout() });
const viewer = photoViewer.dialog;
const revealTiles = 'IntersectionObserver' in window && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  ? new IntersectionObserver(entries => { for (const entry of entries) if (entry.isIntersecting) { entry.target.classList.remove('reveal-pending'); revealTiles.unobserve(entry.target); } }, { threshold: .08 }) : null;
let photoCards = [], layoutSeed = newLayoutSeed(), orderedWidth = 0, expanded = false;
// The home page shows a few rows first; "See more" shows the rest. Photos outside the
// shown rows are never downloaded until they are needed.
const previewRows = () => gallery.clientWidth < 600 ? 5 : 4;
const seeMore = document.createElement('button');
seeMore.type = 'button'; seeMore.className = 'link-button gallery-more'; seeMore.hidden = true;
seeMore.addEventListener('click', () => {
  expanded = true; seeMore.hidden = true;
  layoutPhotos();
  photoCards.find(card => card.figure.isConnected && !card.shownBefore)?.open.focus({ preventScroll: true });
});
galleryStatus.before(seeMore);
function layoutPhotos() {
  if (viewer.open) return;
  const width = gallery.clientWidth;
  if (!width || !photoCards.length) return;
  const target = width < 600 ? 145 : 210;
  // Arrange by colour for this width; only redo it if the width changes a lot (e.g. rotating a phone).
  if (!orderedWidth || Math.abs(width - orderedWidth) / orderedWidth > 0.15) {
    // Order the whole set (not just the preview), so "See more" continues the same blotches below.
    const order = colourOrder(photoCards, { width, target, gap: 18, seed: layoutSeed });
    photoCards = order.map(i => photoCards[i]);
    orderedWidth = width;
  }
  const rows = photoRows(photoCards.map(card => card.ratio), width, target);
  const fragment = document.createDocumentFragment();
  let index = 0;
  const focused = gallery.contains(document.activeElement) ? document.activeElement : null; // moving tiles drops focus
  const shownRows = expanded ? rows : rows.slice(0, previewRows());
  for (const card of photoCards) card.shownBefore = card.figure.isConnected;
  for (const row of shownRows) {
    const element = document.createElement('div'); element.className = 'photo-row';
    for (const ratio of row.ratios) {
      const card = photoCards[index++];
      card.figure.style.width = `${ratio * row.height}px`;
      card.image.style.height = `${row.height}px`;
      card.figure.style.setProperty('--d', `${element.childElementCount * 70}ms`); // ripple across the row
      if (!card.image.getAttribute('src')) card.image.src = card.src; // download only once it is shown
      element.append(card.figure);
    }
    fragment.append(element);
  }
  gallery.replaceChildren(fragment);
  if (focused?.isConnected) focused.focus({ preventScroll: true }); // re-laying out must not drop keyboard focus
  const hidden = photoCards.length - index;
  seeMore.hidden = expanded || hidden <= 0;
  seeMore.textContent = `See more photos (${hidden})`;
}
const spinnerSpan = () => { const s = document.createElement('span'); s.className = 'spinner'; return s; };
async function loadPhotos() {
  document.documentElement.classList.add('is-loading');
  galleryStatus.replaceChildren(spinnerSpan(), document.createTextNode(' Loading photographs…'));
  try {
    const response = await fetch(`${window.PORTFOLIO_CONFIG.apiUrl}/photos`, { signal: AbortSignal.timeout(20000) });
    if (!response.ok) throw new Error('Photo request failed');
    const photos = await response.json();
    if (!Array.isArray(photos)) throw new Error('Invalid photo response');
    const samples = await sampleColours(photos);
    layoutSeed = newLayoutSeed(); orderedWidth = 0; expanded = false;
    photoCards = photos.map((photo, index) => {
      const figure = document.createElement('figure'); figure.className = 'photo-tile';
      const image = document.createElement('img'); image.alt = photo.description || 'Photograph by Keyte Hipkins'; image.loading = 'lazy'; image.decoding = 'async';
      const open = document.createElement('button'); open.type = 'button'; open.className = 'photo-open';
      open.setAttribute('aria-label', photo.description ? 'Enlarge photograph: ' + photo.description : 'Enlarge photograph');
      open.setAttribute('aria-haspopup', 'dialog'); open.setAttribute('aria-controls', 'photoViewer');
      open.append(image); figure.append(open);
      open.addEventListener('click', () => photoViewer.open(open));
      const card = { figure, image, open, photo, src: photo.url.replace('/upload/', '/upload/w_800,q_auto,f_auto/'), ratio: samples[index]?.ratio || 1.5, colour: samples[index]?.colour || null };
      image.addEventListener('load', () => {
        const ratio = image.naturalWidth / image.naturalHeight;
        figure.classList.add('loaded');
        // Re-arrange only if the real shape differs from the estimate, so tiles never shuffle mid-scroll.
        if (Math.abs(ratio - card.ratio) / card.ratio > 0.01) { card.ratio = ratio; scheduleLayout(); }
      });
      if (revealTiles) { figure.classList.add('reveal-pending'); revealTiles.observe(figure); }
      return card;
    });
    layoutPhotos(); galleryStatus.textContent = photos.length ? '' : 'New photographs are coming soon.';
    document.documentElement.classList.remove('is-loading'); document.documentElement.classList.add('load-complete'); setTimeout(() => document.documentElement.classList.remove('load-complete'), 600);
  } catch {
    document.documentElement.classList.remove('is-loading');
    galleryStatus.textContent = 'Could not load the photographs. ';
    const retry = document.createElement('button'); retry.className = 'text-button'; retry.textContent = 'Retry'; retry.addEventListener('click', loadPhotos); galleryStatus.append(retry);
  }
}
let layoutFrame;
function scheduleLayout() { cancelAnimationFrame(layoutFrame); layoutFrame = requestAnimationFrame(layoutPhotos); }
new ResizeObserver(scheduleLayout).observe(gallery);
loadPhotos();
