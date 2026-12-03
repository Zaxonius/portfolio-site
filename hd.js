// Standalone HD image page. The image details are written into the page by functions/[slug].js.
(() => {
  const data = JSON.parse(document.getElementById('hd-data').textContent || 'null');
  const view = document.getElementById('hd-view'), frame = document.getElementById('hd-frame');
  const image = document.getElementById('hd-image'), status = document.getElementById('hd-status');
  if (!data || !data.url) { status.textContent = 'This photograph could not be found.'; frame.hidden = true; return; }
  document.getElementById('hd-title').textContent = data.title;
  image.alt = data.title;
  // Screen-sized version first for a fast load; the untouched 4000px original loads for full-resolution view.
  const screenUrl = data.url.replace('/upload/', '/upload/w_2560,c_limit,q_auto:best,f_auto/');
  image.src = screenUrl;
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
    zoomed = true; image.src = data.url; view.classList.add('zoomed'); frame.setAttribute('aria-label', 'Fit photo to screen');
    document.documentElement.style.overflow = 'hidden';
    // Keep the clicked point under the pointer.
    view.scrollLeft = fx * full.naturalWidth - event.clientX;
    view.scrollTop = fy * full.naturalHeight - event.clientY;
  }
  function zoomOut() {
    zoomed = false; view.classList.remove('zoomed'); frame.setAttribute('aria-label', 'View at full resolution');
    document.documentElement.style.overflow = '';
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
