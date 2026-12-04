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
    for (const tile of document.querySelectorAll('figure.photo-tile')) {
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
        hero.querySelector('.portrait')?.style.setProperty('scale', (1 - p * 0.08).toFixed(4));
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
