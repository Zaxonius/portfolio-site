// Full-screen photo viewer shared by the home page and private galleries.
// Cards: { figure, image, open (the tile's button), photo: { url, description }, ratio }.
// Opening grows the photo out of its tile; closing shrinks it back into the tile it belongs to.
const MARKUP = `<button id="closePhotoViewer" class="dialog-close viewer-close" aria-label="Close photograph" autofocus><svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="m3 3 10 10M13 3 3 13" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></button><button id="previousPhoto" class="dialog-close viewer-arrow viewer-previous" aria-label="Previous photograph" aria-controls="viewer-image">&#8592;</button><button id="nextPhoto" class="dialog-close viewer-arrow viewer-next" aria-label="Next photograph" aria-controls="viewer-image">&#8594;</button><figure class="viewer-content"><img id="viewer-image" alt=""><figcaption id="viewer-caption"></figcaption></figure>`;

export function createPhotoViewer({ getCards, onClose }) {
  let viewer = document.getElementById('photoViewer');
  if (!viewer) {
    viewer = document.createElement('dialog');
    viewer.id = 'photoViewer'; viewer.className = 'photo-viewer';
    viewer.setAttribute('aria-label', 'Enlarged photograph'); viewer.setAttribute('aria-describedby', 'viewer-caption');
    viewer.innerHTML = MARKUP;
    document.body.append(viewer);
  }
  const viewerImage = viewer.querySelector('#viewer-image');
  const viewerCaption = viewer.querySelector('#viewer-caption');
  const previousPhoto = viewer.querySelector('#previousPhoto');
  const nextPhoto = viewer.querySelector('#nextPhoto');
  const closePhotoButton = viewer.querySelector('#closePhotoViewer');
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
  function openPhoto(trigger) {
    viewerCards = getCards().filter(card => card.figure.isConnected);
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
    viewerClosing = false; viewerBusy = false; onClose?.();
  });
  return { dialog: viewer, open: openPhoto, isOpen: () => viewer.open };
}
