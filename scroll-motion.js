// Scroll-linked motion (homepage, galleries, work page):
// - a thin progress line along the top of the window
// - the homepage intro (portrait + text) drifts away together and fades as you scroll past it
// Where the browser supports CSS scroll-driven animations (Chrome, Edge, recent Safari), the intro drift,
// the soft top/bottom edges and the background drift all run in CSS on the compositor, in lock-step with
// scrolling: no JavaScript per frame (see "SCROLL-DRIVEN" in style.css). Other browsers use the small
// JavaScript fallback below, which only moves the progress bar and the intro — nothing per-photo.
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

  // Fallback (browsers without scroll-driven CSS): progress bar + a gentle intro drift. The portrait and
  // intro text move together so nothing clashes; photos themselves stay still.
  const hero = document.querySelector('.homepage .hero');
  const heroParts = hero ? [
    [hero.querySelector('.portrait'), 0.15, 1.1],
    [hero.querySelector('.intro-text'), 0.15, 1.1],
    [hero.querySelector('.scroll-cue'), 0.3, 5]
  ].filter(([el]) => el) : [];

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
  }
  addEventListener('scroll', request, { passive: true });
  addEventListener('resize', request);
  request();
})();

// A real mouse is in use: turn on hover effects (touchscreen laptops tell CSS they can't hover).
addEventListener('pointermove', event => {
  if (event.pointerType === 'mouse' || event.pointerType === 'pen') document.documentElement.classList.add('has-mouse');
}, { passive: true });
