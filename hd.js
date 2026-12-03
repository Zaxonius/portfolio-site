// Standalone HD image page. The image details are written into the page by functions/[slug].js.
(() => {
  const data = JSON.parse(document.getElementById('hd-data').textContent || 'null');
  const view = document.getElementById('hd-view'), frame = document.getElementById('hd-frame');
  const image = document.getElementById('hd-image'), status = document.getElementById('hd-status');
  if (!data || !data.url) { status.textContent = 'This photograph could not be found.'; frame.hidden = true; return; }
  document.getElementById('hd-title').textContent = data.title;
  image.alt = data.title;
  // Fitted view: the browser picks the copy that matches the screen's real pixel density, up to the
  // copy that covers it, so it is never stretched. Smaller copies only for smaller screens.
  const sized = width => data.url.replace('/upload/', `/upload/w_${width},c_limit,q_92/`);
  // Originals can be up to 30 MP (e.g. 14000px wide for a panorama); c_limit never enlarges.
  const fittedSrcset = [1280, 2048, 3000, 4500, 6000].map(w => `${sized(w)} ${w}w`).join(', ');
  // Ask for ~1.5x the displayed size: a larger copy scaled down by the browser looks crisper.
  const fittedSizes = '(max-width: 600px) 144vw, min(144vw, 4500px)';
  image.sizes = fittedSizes; image.srcset = fittedSrcset; image.src = sized(2048);
  if (!matchMedia('(any-hover: hover)').matches) document.getElementById('hd-hint-text').textContent = 'Tap to view full resolution';
  image.addEventListener('load', () => frame.classList.add('ready'), { once: true });
  let original = null, zoomed = false;
  const loadOriginal = () => original ??= new Promise(resolve => { const full = new Image(); full.onload = () => resolve(full); full.onerror = () => resolve(null); full.src = data.url; });
  image.addEventListener('load', () => { if (!zoomed) setTimeout(loadOriginal, 1200); }, { once: true });
  async function zoomIn(event) {
    const box = image.getBoundingClientRect();
    const fx = (event.clientX - box.left) / box.width, fy = (event.clientY - box.top) / box.height;
    status.textContent = 'Loading full resolution…';
    const full = await loadOriginal();
    status.textContent = '';
    if (!full) { status.textContent = 'Could not load the full-resolution photo.'; return; }
    zoomed = true; image.removeAttribute('srcset'); image.removeAttribute('sizes'); image.src = data.url;
    // One photo pixel per screen pixel: on a 125%/150%/200% display, divide by the pixel ratio so the
    // browser doesn't stretch it.
    const width = full.naturalWidth / devicePixelRatio, height = full.naturalHeight / devicePixelRatio;
    image.style.width = width + 'px'; image.style.height = height + 'px';
    view.classList.add('zoomed'); frame.setAttribute('aria-label', 'Fit photo to screen');
    document.documentElement.style.overflow = 'hidden'; document.body.classList.add('hd-zoomed');
    // Centre small results; otherwise keep the clicked point under the pointer.
    frame.style.margin = `${Math.max(0, (innerHeight - height) / 2)}px ${Math.max(0, (innerWidth - width) / 2)}px`;
    view.scrollLeft = fx * width - event.clientX;
    view.scrollTop = fy * height - event.clientY;
  }
  function zoomOut() {
    zoomed = false; view.classList.remove('zoomed');
    image.style.width = image.style.height = frame.style.margin = '';
    image.sizes = fittedSizes; image.srcset = fittedSrcset; frame.setAttribute('aria-label', 'View at full resolution');
    document.documentElement.style.overflow = ''; document.body.classList.remove('hd-zoomed');
  }
  // Drag to pan while zoomed; a click without dragging zooms out.
  let drag = null;
  view.addEventListener('pointerdown', event => { if (zoomed && event.button === 0) drag = { x: event.clientX, y: event.clientY, left: view.scrollLeft, top: view.scrollTop, moved: false }; });
  view.addEventListener('pointermove', event => {
    if (!drag) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) { drag.moved = true; view.classList.add('dragging'); }
    view.scrollLeft = drag.left - dx; view.scrollTop = drag.top - dy;
  });
  const endDrag = () => { view.classList.remove('dragging'); setTimeout(() => { drag = null; }); };
  view.addEventListener('pointerup', endDrag); view.addEventListener('pointercancel', endDrag);
  frame.addEventListener('click', event => {
    if (drag?.moved) return;
    if (zoomed) zoomOut();
    else if (event.detail === 0) zoomIn({ clientX: innerWidth / 2, clientY: innerHeight / 2 }); // keyboard
    else zoomIn(event);
  });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && zoomed) zoomOut(); });
})();
