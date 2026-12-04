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
const gallery = document.getElementById('photo-gallery');
const portrait = document.getElementById('portrait');
if (portrait) {
  const shown = () => portrait.closest('figure').classList.add('loaded');
  portrait.complete ? shown() : portrait.addEventListener('load', shown, { once: true });
}
const galleryStatus = document.getElementById('gallery-status');
const viewer = document.getElementById('photoViewer');
const viewerImage = document.getElementById('viewer-image');
const viewerCaption = document.getElementById('viewer-caption');
const previousPhoto = document.getElementById('previousPhoto');
const nextPhoto = document.getElementById('nextPhoto');
const closePhotoButton = document.getElementById('closePhotoViewer');
let viewerCards = [], viewerIndex = 0, viewerBusy = false, viewerClosing = false;
let viewerTransition = Promise.resolve(), imageVersion = 0;
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const viewerControls = [viewerCaption, closePhotoButton, previousPhoto, nextPhoto];
function updateViewerPhoto() {
  const card = viewerCards[viewerIndex];
  const version = ++imageVersion;
  viewerImage.src = card.image.currentSrc || card.image.src;
  viewerImage.alt = card.photo.description || 'Photograph by Keyte Hipkins';
  viewerCaption.textContent = card.photo.description || '';
  viewerCaption.hidden = !card.photo.description;
  previousPhoto.disabled = viewerIndex === 0;
  nextPhoto.disabled = viewerIndex === viewerCards.length - 1;
  const fullImage = new Image();
  fullImage.onload = () => {
    if (viewer.open && version === imageVersion && !viewerClosing) viewerImage.src = card.photo.url;
  };
  fullImage.src = card.photo.url;
}
// Keyframe that makes the viewer image sit exactly over what the tile shows right now: the tile's
// image is zoomed and shifted inside its frame (parallax), maybe lifted and brightened (hover), so
// match its real on-screen box and clip the viewer image to the tile's visible frame.
function tileFrame(card) {
  const shown = card.image.getBoundingClientRect();
  const frame = card.figure.getBoundingClientRect();
  const box = viewerImage.getBoundingClientRect();
  const ratio = card.image.naturalWidth / card.image.naturalHeight || card.ratio;
  const fittedWidth = Math.min(box.width, box.height * ratio), fittedHeight = fittedWidth / ratio;
  const scale = shown.width / fittedWidth;
  const cx = shown.left + shown.width / 2, cy = shown.top + shown.height / 2;
  // Frame edges in the viewer image's own (untransformed) coordinates.
  const localX = x => (x - cx) / scale + box.width / 2, localY = y => (y - cy) / scale + box.height / 2;
  const clip = [Math.max(0, localY(frame.top)), Math.max(0, box.width - localX(frame.right)), Math.max(0, box.height - localY(frame.bottom)), Math.max(0, localX(frame.left))];
  const filter = getComputedStyle(card.image).filter;
  return {
    transform: `translate(${cx - (box.left + box.width / 2)}px, ${cy - (box.top + box.height / 2)}px) scale(${scale})`,
    clipPath: `inset(${clip.map(v => v.toFixed(2) + 'px').join(' ')})`,
    filter: filter === 'none' ? 'brightness(1)' : filter
  };
}
const fullFrame = { transform: 'none', clipPath: 'inset(0px 0px 0px 0px)', filter: 'brightness(1)' };
function openPhoto(photo, trigger) {
  viewerCards = photoCards.filter(card => card.figure.isConnected);
  viewerIndex = viewerCards.findIndex(card => card.open === trigger);
  if (viewerIndex < 0) return;
  viewerClosing = false;
  updateViewerPhoto(); viewer.showModal();
  document.documentElement.classList.add('photo-viewer-open');
  if (!reducedMotion()) {
    viewerBusy = true;
    const card = viewerCards[viewerIndex];
    const animation = viewerImage.animate([tileFrame(card), fullFrame], { duration: 460, easing: 'cubic-bezier(.22, 1, .36, 1)' });
    viewer.animate([{ backgroundColor: 'transparent' }, { backgroundColor: '#000' }], { duration: 300 });
    for (const element of viewerControls) element.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, delay: 180, fill: 'backwards' });
    viewerTransition = animation.finished.catch(() => {}).finally(() => { viewerBusy = false; });
  }
}
async function navigatePhoto(direction) {
  const index = viewerIndex + direction;
  if (viewerBusy || viewerClosing || index < 0 || index >= viewerCards.length) return;
  viewerBusy = true;
  const outgoing = viewerImage.cloneNode();
  outgoing.removeAttribute('id'); outgoing.alt = ''; outgoing.setAttribute('aria-hidden', 'true');
  const rect = viewerImage.getBoundingClientRect();
  Object.assign(outgoing.style, { position: 'fixed', left: rect.left + 'px', top: rect.top + 'px', width: rect.width + 'px', height: rect.height + 'px', objectFit: 'contain', pointerEvents: 'none' });
  viewerIndex = index; updateViewerPhoto();
  if (!reducedMotion()) {
    viewer.append(outgoing);
    const duration = 340, easing = 'cubic-bezier(.22, 1, .36, 1)';
    const oldAnimation = outgoing.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateX(' + (-direction * 55) + '%)', opacity: 0 }], { duration, easing });
    const newAnimation = viewerImage.animate([{ transform: 'translateX(' + (direction * 55) + '%)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration, easing });
    viewerCaption.animate([{ opacity: 0 }, { opacity: 1 }], { duration, easing });
    viewerTransition = Promise.allSettled([oldAnimation.finished, newAnimation.finished]);
    await viewerTransition;
  }
  outgoing.remove(); viewerBusy = false;
}
async function closePhoto() {
  if (!viewer.open || viewerClosing) return;
  viewerClosing = true; ++imageVersion;
  await viewerTransition;
  const card = viewerCards[viewerIndex];
  // Reveal the CURRENT photo behind the viewer before scaling back to its tile.
  const rect = card.image.getBoundingClientRect();
  if (rect.top < 0 || rect.bottom > window.innerHeight) {
    card.open.scrollIntoView({ block: 'center', behavior: 'instant' });
    // Let the scroll effects (parallax) settle so the photo lands exactly where the tile shows it.
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  }
  if (!reducedMotion()) {
    card.image.style.visibility = 'hidden';
    viewer.classList.add('is-closing');
    const animation = viewerImage.animate([fullFrame, tileFrame(card)], { duration: 400, easing: 'cubic-bezier(.4, 0, .2, 1)', fill: 'forwards' });
    viewer.animate([{ backgroundColor: '#000' }, { backgroundColor: 'transparent' }], { duration: 360, fill: 'forwards' });
    for (const element of viewerControls) element.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 140, fill: 'forwards' });
    await animation.finished.catch(() => {});
    card.image.style.visibility = '';
  }
  viewer.close();
}
previousPhoto.addEventListener('click', () => navigatePhoto(-1));
nextPhoto.addEventListener('click', () => navigatePhoto(1));
closePhotoButton.addEventListener('click', closePhoto);
viewer.addEventListener('cancel', event => { event.preventDefault(); closePhoto(); });
viewer.addEventListener('keydown', event => {
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); navigatePhoto(event.key === 'ArrowLeft' ? -1 : 1); }
  if (event.key.toLowerCase() === 'x') { event.preventDefault(); closePhoto(); }
});
viewer.addEventListener('click', event => {
  if (event.target === viewer || event.target.classList.contains('viewer-content')) closePhoto();
});
viewer.addEventListener('close', () => {
  for (const element of [viewer, viewerImage, ...viewerControls]) element.getAnimations().forEach(animation => animation.cancel());
  viewer.classList.remove('is-closing');
  document.documentElement.classList.remove('photo-viewer-open');
  viewerImage.removeAttribute('src');
  viewerCards[viewerIndex]?.open.focus({ preventScroll: true });
  viewerClosing = false; viewerBusy = false; scheduleLayout();
});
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
async function loadPhotos() {
  galleryStatus.textContent = 'Loading photographs...';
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
      open.addEventListener('click', () => openPhoto(photo, open));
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
  } catch {
    galleryStatus.textContent = 'Could not load the photographs. ';
    const retry = document.createElement('button'); retry.className = 'text-button'; retry.textContent = 'Retry'; retry.addEventListener('click', loadPhotos); galleryStatus.append(retry);
  }
}
let layoutFrame;
function scheduleLayout() { cancelAnimationFrame(layoutFrame); layoutFrame = requestAnimationFrame(layoutPhotos); }
new ResizeObserver(scheduleLayout).observe(gallery);
loadPhotos();
