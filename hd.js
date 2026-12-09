// Standalone HD image page. The image details are written into the page by functions/[slug].js.
// Hovering the photo magnifies the part under the pointer, drawn straight from the original file at
// (at least) one photo pixel per screen pixel; moving the pointer pans around it.
(() => {
  const data = JSON.parse(document.getElementById('hd-data').textContent || 'null');
  const frame = document.getElementById('hd-frame');
  const image = document.getElementById('hd-image'), status = document.getElementById('hd-status');
  if (!data || !data.url) { status.textContent = 'This photograph could not be found.'; frame.hidden = true; return; }
  document.getElementById('hd-title').textContent = data.title;
  image.alt = data.title;
  // The exact uploaded file, untouched: no resized or re-compressed copies.
  document.documentElement.classList.add('is-loading');
  { const sp = document.createElement('span'); sp.className = 'spinner'; status.replaceChildren(sp, document.createTextNode(' Loading full-quality photo…')); }
  const stopLoading = () => { document.documentElement.classList.remove('is-loading'); document.documentElement.classList.add('load-complete'); setTimeout(() => document.documentElement.classList.remove('load-complete'), 600); };
  const original = new Promise(resolve => {
    image.addEventListener('load', () => { frame.classList.add('ready'); status.textContent = ''; stopLoading(); resolve(image); }, { once: true });
    image.addEventListener('error', () => { status.textContent = 'Could not load this photograph. Please refresh.'; document.documentElement.classList.remove('is-loading'); resolve(null); }, { once: true });
  });
  image.src = data.url;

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

  // ---- Hover magnifier ----
  const hint = document.getElementById('hd-hint-text');
  const lens = document.createElement('div');
  lens.className = 'hd-zoom'; lens.setAttribute('aria-hidden', 'true');
  lens.style.backgroundImage = `url("${data.url.split('"').join('%22')}")`;
  frame.append(lens);
  let usingMouse = false;
  let target = { x: .5, y: .5, z: 1 }, now = { x: .5, y: .5, z: 1 }, inside = false, frameId = 0, last = 0;
  const fullZoom = () => {
    // How much bigger than shown the photo is at one photo pixel per screen pixel (never less than 2x).
    const box = image.getBoundingClientRect();
    return Math.max(2, Math.min(12, image.naturalWidth / devicePixelRatio / box.width));
  };
  function draw() {
    const box = image.getBoundingClientRect();
    const w = box.width * now.z, h = box.height * now.z;
    // Keep the photo point under the pointer fixed while zoomed.
    const px = target.px ?? box.width / 2, py = target.py ?? box.height / 2;
    lens.style.backgroundSize = `${w.toFixed(1)}px ${h.toFixed(1)}px`;
    lens.style.backgroundPosition = `${(px - now.x * w).toFixed(1)}px ${(py - now.y * h).toFixed(1)}px`;
    lens.style.opacity = Math.min(1, (now.z - 1) * 2).toFixed(3);
  }
  function step(time) {
    const dt = Math.min(64, time - (last || time)); last = time;
    const k = 1 - Math.pow(1 - 0.22, dt / 16.67 || 1);
    now.x += (target.x - now.x) * k; now.y += (target.y - now.y) * k; now.z += (target.z - now.z) * k;
    draw();
    const settled = Math.abs(target.x - now.x) + Math.abs(target.y - now.y) < 0.0005 && Math.abs(target.z - now.z) < 0.002;
    if (settled) { now = { ...target }; draw(); frameId = 0; last = 0; frame.classList.toggle('magnifying', inside); }
    else frameId = requestAnimationFrame(step);
  }
  const kick = () => { if (!frameId) frameId = requestAnimationFrame(step); };
  function aim(event) {
    const box = image.getBoundingClientRect();
    const px = Math.max(0, Math.min(box.width, event.clientX - box.left)), py = Math.max(0, Math.min(box.height, event.clientY - box.top));
    target.px = px; target.py = py; target.x = px / box.width; target.y = py / box.height;
  }
  frame.addEventListener('pointerenter', event => {
    if (event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
    if (!frame.classList.contains('ready')) return;
    aim(event);
    if (!inside) { now.x = target.x; now.y = target.y; }
    inside = true; target.z = fullZoom(); frame.classList.add('magnifying'); kick();
  });
  frame.addEventListener('pointermove', event => {
    if (event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
    if (!usingMouse) { usingMouse = true; hint.textContent = 'Hover to zoom in'; }
    if (!frame.classList.contains('ready')) return;
    aim(event);
    if (!inside) { inside = true; now.x = target.x; now.y = target.y; target.z = fullZoom(); frame.classList.add('magnifying'); }
    kick();
  });
  frame.addEventListener('pointerleave', () => { inside = false; target.z = 1; kick(); });
  // Touch screens: no hover, so suggest pinch-zooming instead (until a mouse shows up).
  if (!matchMedia('(any-hover: hover)').matches) hint.textContent = 'Pinch to zoom in';
  addEventListener('pointermove', event => {
    if (!usingMouse && (event.pointerType === 'mouse' || event.pointerType === 'pen')) { usingMouse = true; hint.textContent = 'Hover to zoom in'; }
  }, { passive: true });
})();
