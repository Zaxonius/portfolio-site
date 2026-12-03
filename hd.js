// Standalone HD image page. The image details are written into the page by functions/[slug].js.
(() => {
  const data = JSON.parse(document.getElementById('hd-data').textContent || 'null');
  const view = document.getElementById('hd-view'), frame = document.getElementById('hd-frame');
  const image = document.getElementById('hd-image'), status = document.getElementById('hd-status');
  if (!data || !data.url) { status.textContent = 'This photograph could not be found.'; frame.hidden = true; return; }
  document.getElementById('hd-title').textContent = data.title;
  image.alt = data.title;
  // Both views show the exact uploaded file, untouched: no resized or re-compressed copies, which can
  // look blotchy in smooth skies and gradients. The browser scales it to fit; zoom is instant.
  if (!matchMedia('(any-hover: hover)').matches) document.getElementById('hd-hint-text').textContent = 'Tap to view full resolution';
  status.textContent = 'Loading full-quality photo…';
  const original = new Promise(resolve => {
    image.addEventListener('load', () => { frame.classList.add('ready'); status.textContent = ''; resolve(image); }, { once: true });
    image.addEventListener('error', () => { status.textContent = 'Could not load this photograph. Please refresh.'; resolve(null); }, { once: true });
  });
  image.src = data.url;
  let zoomed = false;
  // Save image: download the exact original file under the photo's title.
  const save = document.getElementById('hd-save'), saveText = document.getElementById('hd-save-text');
  const fileName = (data.title.normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'photograph') + '.jpg';
  original.then(loaded => { if (loaded) save.hidden = false; });
  save.addEventListener('click', async () => {
    save.disabled = true; saveText.textContent = 'Saving…';
    try {
      const response = await fetch(data.url);
      if (!response.ok) throw new Error('download failed');
      const blobUrl = URL.createObjectURL(await response.blob());
      const link = Object.assign(document.createElement('a'), { href: blobUrl, download: fileName });
      document.body.append(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
    } catch {
      window.open(data.url, '_blank', 'noopener'); // fallback: open the original to save from there
    } finally { save.disabled = false; saveText.textContent = 'Save image'; }
  });
  const exit = document.getElementById('hd-exit');
  exit.addEventListener('click', () => { if (zoomed) zoomOut(); });
  const loadOriginal = () => original;
  async function zoomIn(event) {
    const box = image.getBoundingClientRect();
    const fx = (event.clientX - box.left) / box.width, fy = (event.clientY - box.top) / box.height;
    const full = await loadOriginal();
    if (!full) { status.textContent = 'Could not load the full-resolution photo.'; return; }
    zoomed = true;
    // One photo pixel per screen pixel: on a 125%/150%/200% display, divide by the pixel ratio so the
    // browser doesn't stretch it.
    const width = full.naturalWidth / devicePixelRatio, height = full.naturalHeight / devicePixelRatio;
    image.style.width = width + 'px'; image.style.height = height + 'px';
    view.classList.add('zoomed'); frame.setAttribute('aria-label', 'Fit photo to screen');
    document.documentElement.style.overflow = 'hidden'; document.body.classList.add('hd-zoomed');
    exit.hidden = false; exit.focus({ preventScroll: true });
    // Centre small results; otherwise keep the clicked point under the pointer.
    frame.style.margin = `${Math.max(0, (innerHeight - height) / 2)}px ${Math.max(0, (innerWidth - width) / 2)}px`;
    view.scrollLeft = fx * width - event.clientX;
    view.scrollTop = fy * height - event.clientY;
  }
  function zoomOut() {
    zoomed = false; view.classList.remove('zoomed');
    image.style.width = image.style.height = frame.style.margin = '';
    frame.setAttribute('aria-label', 'View at full resolution');
    document.documentElement.style.overflow = ''; document.body.classList.remove('hd-zoomed');
    exit.hidden = true; frame.focus({ preventScroll: true });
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
