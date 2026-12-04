// Scroll-linked motion (homepage, galleries, work page):
// - a thin progress line along the top of the window
// - the homepage intro drifts away at different speeds and fades as you scroll past it
// - every photo drifts slightly inside its frame (parallax) as it moves through the screen
// Uses CSS individual transform properties (translate / scale), so it never fights the
// load-in and hover animations, which use `transform`.
(() => {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const root = document.documentElement;
  root.classList.add('scroll-motion');

  const bar = document.createElement('div');
  bar.className = 'scroll-progress';
  bar.setAttribute('aria-hidden', 'true');
  document.body.append(bar);

  const hero = document.querySelector('.homepage .hero');
  const heroParts = hero ? [
    [hero.querySelector('.portrait'), 0.18, 1.25],
    [hero.querySelector('.intro-text'), 0.38, 1.25],
    [hero.querySelector('.scroll-cue'), 0.3, 5]
  ].filter(([el]) => el) : [];

  // Only photos on screen are updated each frame.
  const visible = new Set();
  const watcher = 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
    for (const entry of entries) entry.isIntersecting ? visible.add(entry.target) : visible.delete(entry.target);
    request();
  }, { rootMargin: '15% 0px' }) : null;
  const watched = new WeakSet();
  const watchTiles = () => {
    if (!watcher) return;
    for (const tile of document.querySelectorAll('figure.photo-tile:not(.portrait)')) {
      if (watched.has(tile)) continue;
      watched.add(tile); watcher.observe(tile);
    }
    for (const tile of visible) if (!tile.isConnected) visible.delete(tile);
  };
  new MutationObserver(() => { watchTiles(); request(); }).observe(document.body, { childList: true, subtree: true });
  watchTiles();

  let queued = false;
  function request() { if (!queued) { queued = true; requestAnimationFrame(update); } }
  function update() {
    queued = false;
    const y = window.scrollY, vh = window.innerHeight;
    const max = root.scrollHeight - vh;
    bar.style.transform = `scaleX(${max > 4 ? Math.min(1, y / max) : 0})`;
    bar.classList.toggle('active', max > 4 && y > 8);

    if (hero) {
      const h = hero.offsetHeight || vh;
      const p = Math.min(1, Math.max(0, y / h));
      if (p < 1 || hero.dataset.out !== '1') {
        for (const [el, speed, fade] of heroParts) {
          el.style.translate = `0 ${(y * speed).toFixed(1)}px`;
          el.style.opacity = Math.max(0, 1 - p * fade).toFixed(3);
        }
        hero.dataset.out = p >= 1 ? '1' : '0';
      }
    }

    for (const tile of visible) {
      const img = tile.querySelector('img');
      if (!img) continue;
      const r = tile.getBoundingClientRect();
      // -1 when the photo enters at the bottom, +1 when it leaves at the top.
      const p = Math.max(-1, Math.min(1, ((vh / 2) - (r.top + r.height / 2)) / ((vh + r.height) / 2)));
      img.style.translate = `0 ${(p * r.height * 0.065).toFixed(1)}px`;
    }
  }
  addEventListener('scroll', request, { passive: true });
  addEventListener('resize', request);
  request();
})();

// Cursor light for the background (mouse / trackpad only).
(() => {
  const root = document.documentElement;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Business-card gradient stops, left to right.
  const stops = [[70, 110, 230], [90, 130, 255], [170, 130, 190], [255, 150, 90]];
  let tx = -999, ty = -999, x = -999, y = -999, frame = 0;
  const step = () => {
    // Ease towards the pointer so the light trails it smoothly.
    x += (tx - x) * 0.16; y += (ty - y) * 0.16;
    const t = Math.max(0, Math.min(0.999, x / innerWidth)) * (stops.length - 1), i = Math.floor(t), f = t - i;
    const c = stops[i].map((v, j) => Math.round(v + (stops[i + 1][j] - v) * f));
    root.style.setProperty('--mx', `${x.toFixed(1)}px`);
    root.style.setProperty('--my', `${y.toFixed(1)}px`);
    root.style.setProperty('--glow', `rgba(${c.join(',')}, .17)`);
    frame = Math.abs(tx - x) + Math.abs(ty - y) > 0.5 ? requestAnimationFrame(step) : 0;
  };
  addEventListener('pointermove', event => {
    if (event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
    // A real mouse is in use: turn on hover effects (whatever CSS thinks the device supports).
    root.classList.add('has-mouse');
    if (reduced) return;
    root.classList.add('pointer-fx');
    if (x === -999) { x = event.clientX; y = event.clientY; }
    tx = event.clientX; ty = event.clientY;
    root.classList.add('pointer-in');
    if (!frame) frame = requestAnimationFrame(step);
  }, { passive: true });
  document.addEventListener('mouseout', event => { if (!event.relatedTarget) root.classList.remove('pointer-in'); });
  addEventListener('blur', () => root.classList.remove('pointer-in'));
})();
