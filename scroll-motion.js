// Scroll-linked motion (homepage, galleries, work page):
// - a thin progress line along the top of the window
// - the homepage intro drifts away at different speeds and fades as you scroll past it
// - every photo drifts slightly inside its frame (parallax) as it moves through the screen
// Where the browser supports CSS scroll-driven animations (Chrome, Edge, Safari), all of this runs
// in CSS on the compositor, in lock-step with scrolling: no JavaScript per frame, no lag, no jitter
// (see "SCROLL-DRIVEN" in style.css). Other browsers use the JavaScript fallback below.
(() => {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const root = document.documentElement;
  root.classList.add('scroll-motion');

  const bar = document.createElement('div');
  bar.className = 'scroll-progress';
  bar.setAttribute('aria-hidden', 'true');
  document.body.append(bar);

  if (window.CSS && CSS.supports('animation-timeline: scroll()')) {
    root.classList.add('scroll-css');
    return;
  }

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
    bar.style.opacity = max > 4 && y > 8 ? '.85' : '0';

    if (hero) {
      const h = hero.offsetHeight || vh;
      const p = Math.min(1, Math.max(0, y / h));
      if (p < 1 || hero.dataset.out !== '1') {
        for (const [el, speed, fade] of heroParts) {
          el.style.translate = `0 ${(y * speed).toFixed(2)}px`;
          el.style.opacity = Math.max(0, 1 - p * fade).toFixed(3);
        }
        hero.dataset.out = p >= 1 ? '1' : '0';
      }
    }

    // Read every position first, then write, so the browser lays out once per frame.
    const moves = [];
    for (const tile of visible) {
      const img = tile.querySelector('img');
      if (!img) continue;
      const r = tile.getBoundingClientRect();
      // -1 when the photo enters at the bottom, +1 when it leaves at the top.
      const p = Math.max(-1, Math.min(1, ((vh / 2) - (r.top + r.height / 2)) / ((vh + r.height) / 2)));
      moves.push([img, p * 6.5]);
    }
    for (const [img, percent] of moves) img.style.translate = `0 ${percent.toFixed(3)}%`;
  }
  addEventListener('scroll', request, { passive: true });
  addEventListener('resize', request);
  request();
})();

// Cursor light for the background (mouse / trackpad only).
// A circular "window" follows the pointer; inside it sits a full-size copy of the background moved the
// opposite way, so the copy stays lined up with the real background. Both only change `transform`,
// which the graphics card handles without re-styling or re-painting the page.
(() => {
  const root = document.documentElement;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const RADIUS = 260;
  let light, inner;
  let tx = 0, ty = 0, x = 0, y = 0, frame = 0, started = false, last = 0;
  const place = () => {
    light.style.transform = `translate3d(${(x - RADIUS).toFixed(2)}px, ${(y - RADIUS).toFixed(2)}px, 0)`;
    inner.style.transform = `translate3d(${(RADIUS - x).toFixed(2)}px, ${(RADIUS - y).toFixed(2)}px, 0)`;
  };
  const step = now => {
    // Frame-rate independent easing, so it trails the pointer the same on 60 Hz and 144 Hz screens.
    const dt = Math.min(64, now - (last || now)); last = now;
    const k = 1 - Math.pow(1 - 0.16, dt / 16.67 || 1);
    x += (tx - x) * k; y += (ty - y) * k;
    place();
    if (Math.abs(tx - x) + Math.abs(ty - y) > 0.1) frame = requestAnimationFrame(step);
    else { frame = 0; last = 0; }
  };
  addEventListener('pointermove', event => {
    if (event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
    // A real mouse is in use: turn on hover effects (whatever CSS thinks the device supports).
    root.classList.add('has-mouse');
    if (reduced) return;
    if (!light) {
      light = document.createElement('div'); light.className = 'cursor-light'; light.setAttribute('aria-hidden', 'true');
      inner = document.createElement('div'); inner.className = 'cursor-light-bg';
      light.append(inner); document.body.prepend(light);
    }
    tx = event.clientX; ty = event.clientY;
    if (!started) { x = tx; y = ty; started = true; place(); }
    root.classList.add('pointer-in');
    if (!frame) frame = requestAnimationFrame(step);
  }, { passive: true });
  document.addEventListener('mouseout', event => { if (!event.relatedTarget) root.classList.remove('pointer-in'); });
  addEventListener('blur', () => root.classList.remove('pointer-in'));
})();
