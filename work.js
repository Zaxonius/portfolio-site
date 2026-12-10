import './contact.js?v=11';

// ===== "My work" modules, built in the admin and served by GET /work-sections =====
// Each module has a title, optional tag, social links, embedded posts/videos and/or an image carousel.

// Simple single-colour platform glyphs (currentColor).
const ICONS = {
  youtube: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M23 7.5a3 3 0 0 0-2.1-2.1C19 5 12 5 12 5s-7 0-8.9.4A3 3 0 0 0 1 7.5 31 31 0 0 0 .6 12 31 31 0 0 0 1 16.5a3 3 0 0 0 2.1 2.1C5 19 12 19 12 19s7 0 8.9-.4a3 3 0 0 0 2.1-2.1A31 31 0 0 0 23.4 12 31 31 0 0 0 23 7.5zM9.75 15.25v-6.5L15.5 12z"/></svg>',
  instagram: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.9c3 0 3.3 0 4.5.1 1.1 0 1.7.2 2.1.4.5.2.9.5 1.3.9.4.4.7.8.9 1.3.2.4.3 1 .4 2.1.1 1.2.1 1.5.1 4.5s0 3.3-.1 4.5c0 1.1-.2 1.7-.4 2.1-.2.5-.5.9-.9 1.3-.4.4-.8.7-1.3.9-.4.2-1 .3-2.1.4-1.2.1-1.5.1-4.5.1s-3.3 0-4.5-.1c-1.1 0-1.7-.2-2.1-.4a3.5 3.5 0 0 1-1.3-.9 3.5 3.5 0 0 1-.9-1.3c-.2-.4-.3-1-.4-2.1C2.9 15.3 2.9 15 2.9 12s0-3.3.1-4.5c0-1.1.2-1.7.4-2.1.2-.5.5-.9.9-1.3.4-.4.8-.7 1.3-.9.4-.2 1-.3 2.1-.4C8.7 2.9 9 2.9 12 2.9zM12 1c-3 0-3.4 0-4.6.1-1.2 0-2 .2-2.8.5a4.7 4.7 0 0 0-2 1.3 4.7 4.7 0 0 0-1.3 2c-.3.7-.5 1.5-.5 2.8C.8 8.6.8 9 .8 12s0 3.4.1 4.6c0 1.2.2 2 .5 2.8.3.8.7 1.4 1.3 2 .6.6 1.2 1 2 1.3.7.3 1.5.5 2.8.5C8.6 23.2 9 23.2 12 23.2s3.4 0 4.6-.1c1.2 0 2-.2 2.8-.5a4.9 4.9 0 0 0 2-1.3 4.9 4.9 0 0 0 1.3-2c.3-.7.5-1.5.5-2.8.1-1.2.1-1.6.1-4.6s0-3.4-.1-4.6c0-1.2-.2-2-.5-2.8a4.7 4.7 0 0 0-1.3-2 4.7 4.7 0 0 0-2-1.3c-.7-.3-1.5-.5-2.8-.5C15.4 1 15 1 12 1zm0 5.4a5.6 5.6 0 1 0 0 11.2 5.6 5.6 0 0 0 0-11.2zm0 9.2a3.6 3.6 0 1 1 0-7.2 3.6 3.6 0 0 1 0 7.2zm5.8-9.4a1.3 1.3 0 1 0 0-2.6 1.3 1.3 0 0 0 0 2.6z"/></svg>',
  tiktok: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16.5 2h-3v13.3a2.6 2.6 0 1 1-2-2.5V9.7a5.8 5.8 0 1 0 5 5.7V8.6a7 7 0 0 0 4 1.3V6.6a3.9 3.9 0 0 1-2.9-1.3A4 4 0 0 1 16.5 2z"/></svg>',
  twitch: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 2 2.5 6v14h5v3h3l3-3H18l4-4V2zm16 11-3 3h-5l-3 3v-3H6V4h14zM15 7h-2v5h2zm-5 0H8v5h2z"/></svg>',
  x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18.9 2h3.3l-7.2 8.3L23.5 22h-6.6l-5.2-6.8L5.8 22H2.5l7.7-8.8L1.5 2h6.8l4.7 6.2zm-1.2 18h1.8L7.1 3.9H5.2z"/></svg>',
  facebook: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M24 12a12 12 0 1 0-13.9 11.9v-8.4H7V12h3.1V9.4c0-3 1.8-4.7 4.5-4.7 1.3 0 2.7.2 2.7.2v3h-1.5c-1.5 0-2 .9-2 1.9V12h3.4l-.5 3.5h-2.9v8.4A12 12 0 0 0 24 12z"/></svg>',
  website: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm6.9 6h-2.8a15.6 15.6 0 0 0-1.3-3.6A8 8 0 0 1 18.9 8zM12 4c.8 1.1 1.4 2.5 1.8 4h-3.6c.4-1.5 1-2.9 1.8-4zM4.3 14a8 8 0 0 1 0-4h3.2a16.6 16.6 0 0 0 0 4zm.8 2h2.8c.3 1.3.8 2.5 1.3 3.6A8 8 0 0 1 5.1 16zm2.8-8H5.1a8 8 0 0 1 4.1-3.6C8.7 5.5 8.2 6.7 7.9 8zM12 20c-.8-1.1-1.4-2.5-1.8-4h3.6c-.4 1.5-1 2.9-1.8 4zm2.2-6H9.8a14.4 14.4 0 0 1 0-4h4.4a14.4 14.4 0 0 1 0 4zm.7 5.6c.5-1.1 1-2.3 1.3-3.6h2.8a8 8 0 0 1-4.1 3.6zm1.6-5.6a16.6 16.6 0 0 0 0-4h3.2a8 8 0 0 1 0 4z"/></svg>'
};
const PLATFORM_NAME = { youtube: 'YouTube', instagram: 'Instagram', tiktok: 'TikTok', twitch: 'Twitch', x: 'X', facebook: 'Facebook', website: 'Website' };
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

function loadScript(src) {
  return new Promise((resolve, reject) => {
    if ([...document.scripts].some(s => s.src === src)) return resolve();
    const s = document.createElement('script'); s.src = src; s.async = true; s.onload = () => resolve(); s.onerror = () => reject(new Error('script failed')); document.head.append(s);
  });
}

// Arrows + keyboard + swipe for any horizontal track.
function wireCarousel(track, previous, next) {
  function updateControls() {
    previous.disabled = track.scrollLeft <= 1;
    next.disabled = track.scrollLeft >= track.scrollWidth - track.clientWidth - 2;
  }
  function move(direction) {
    const card = track.firstElementChild;
    if (!card) return;
    track.scrollBy({ left: direction * (card.getBoundingClientRect().width + parseFloat(getComputedStyle(track).gap || 0)), behavior: reduceMotion.matches ? 'instant' : 'smooth' });
  }
  previous.addEventListener('click', () => move(-1));
  next.addEventListener('click', () => move(1));
  track.addEventListener('scroll', updateControls, { passive: true });
  track.addEventListener('keydown', event => { if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') { event.preventDefault(); move(event.key === 'ArrowRight' ? 1 : -1); } });
  new ResizeObserver(updateControls).observe(track);
  updateControls();
}
// Ease each card up as it settles into view.
function observeStrip(strip) {
  if (reduceMotion.matches) { for (const child of strip.children) child.classList.add('in-view'); return; }
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) entry.target.classList.toggle('in-view', entry.intersectionRatio >= 0.55);
  }, { root: strip, threshold: [0, 0.55, 1] });
  for (const child of strip.children) observer.observe(child);
}

function linkButton(link) {
  const a = document.createElement('a'); a.className = 'work-link'; a.href = link.url; a.target = '_blank'; a.rel = 'noopener';
  a.innerHTML = ICONS[link.platform] || ICONS.website;
  const span = document.createElement('span'); span.textContent = link.label || PLATFORM_NAME[link.platform] || 'Link'; a.append(span);
  return a;
}

let needInstagram = false, needTiktok = false;
function embedCard(embed) {
  const card = document.createElement('div'); card.className = `embed-card embed-${embed.platform}`;
  if (embed.platform === 'youtube') {
    card.classList.add(embed.url.includes('/shorts/') ? 'embed-portrait' : 'embed-landscape');
    const frame = document.createElement('iframe');
    frame.src = `https://www.youtube-nocookie.com/embed/${embed.ref}`;
    frame.title = 'YouTube video'; frame.loading = 'lazy'; frame.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share'; frame.referrerPolicy = 'strict-origin-when-cross-origin'; frame.allowFullscreen = true;
    card.append(frame);
  } else if (embed.platform === 'twitch') {
    card.classList.add('embed-landscape');
    const [type, value] = embed.ref.split(':');
    const parent = location.hostname;
    const src = type === 'clip' ? `https://clips.twitch.tv/embed?clip=${encodeURIComponent(value)}&parent=${parent}`
      : type === 'video' ? `https://player.twitch.tv/?video=${encodeURIComponent(value)}&parent=${parent}&autoplay=false`
      : `https://player.twitch.tv/?channel=${encodeURIComponent(value)}&parent=${parent}&autoplay=false`;
    const frame = document.createElement('iframe'); frame.src = src; frame.title = 'Twitch'; frame.loading = 'lazy'; frame.allowFullscreen = true; frame.setAttribute('scrolling', 'no');
    card.append(frame);
  } else if (embed.platform === 'instagram') {
    card.classList.add('embed-native');
    const bq = document.createElement('blockquote'); bq.className = 'instagram-media'; bq.setAttribute('data-instgrm-permalink', embed.url); bq.setAttribute('data-instgrm-version', '14');
    const a = document.createElement('a'); a.href = embed.url; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'View on Instagram'; bq.append(a);
    card.append(bq); needInstagram = true;
  } else if (embed.platform === 'tiktok') {
    card.classList.add('embed-native');
    const bq = document.createElement('blockquote'); bq.className = 'tiktok-embed'; bq.setAttribute('cite', embed.url); bq.setAttribute('data-video-id', embed.ref);
    const inner = document.createElement('section'); const a = document.createElement('a'); a.href = embed.url; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'View on TikTok'; inner.append(a); bq.append(inner);
    card.append(bq); needTiktok = true;
  }
  return card;
}

function mediaRow(trackClass, cards) {
  const row = document.createElement('div'); row.className = 'work-media';
  let previous, next;
  if (cards.length > 1) {
    const controls = document.createElement('div'); controls.className = 'carousel-controls';
    previous = document.createElement('button'); previous.setAttribute('aria-label', 'Previous'); previous.innerHTML = '&#8592;';
    next = document.createElement('button'); next.setAttribute('aria-label', 'Next'); next.innerHTML = '&#8594;';
    controls.append(previous, next); row.append(controls);
  }
  const track = document.createElement('div'); track.className = trackClass; track.tabIndex = 0; track.setAttribute('role', 'region');
  for (const card of cards) track.append(card);
  row.append(track);
  if (cards.length > 1) wireCarousel(track, previous, next);
  observeStrip(track);
  return row;
}

function renderWorkSection(section) {
  const el = document.createElement('section'); el.className = 'work-section';
  const header = document.createElement('div'); header.className = 'work-section-header';
  const titles = document.createElement('div'); titles.className = 'work-section-titles';
  const h2 = document.createElement('h2'); h2.textContent = section.title; titles.append(h2);
  if (section.tag) { const tag = document.createElement('p'); tag.className = 'work-section-tag'; tag.textContent = section.tag; titles.append(tag); }
  header.append(titles); el.append(header);

  if (section.links?.length) {
    const row = document.createElement('div'); row.className = 'work-links-row';
    const links = document.createElement('div'); links.className = 'work-links';
    for (const link of section.links) links.append(linkButton(link));
    const stats = document.createElement('div'); stats.className = 'work-stats'; stats.dataset.statsFor = section.id;
    row.append(links, stats); el.append(row);
  }
  if (section.embeds?.length) el.append(mediaRow('work-embeds', section.embeds.map(embedCard)));
  if (section.photos?.length) {
    el.append(mediaRow('work-strip', section.photos.map(image => {
      const img = document.createElement('img'); img.src = image.url.replace('/upload/', '/upload/h_640,q_auto,f_auto/'); img.alt = ''; img.loading = 'lazy'; img.draggable = false; return img;
    })));
  }
  return el;
}

(async () => {
  const container = document.getElementById('work-sections');
  const api = window.PORTFOLIO_CONFIG?.apiUrl;
  if (!container || !api) return;
  document.documentElement.classList.add('is-loading');
  const loading = document.createElement('div'); loading.className = 'loading';
  const sp = document.createElement('span'); sp.className = 'spinner'; const lp = document.createElement('p'); lp.textContent = 'Loading…';
  loading.append(sp, lp); container.append(loading);
  const finish = () => { document.documentElement.classList.remove('is-loading'); document.documentElement.classList.add('load-complete'); setTimeout(() => document.documentElement.classList.remove('load-complete'), 600); };
  let sections;
  try {
    const response = await fetch(`${api}/work-sections`, { signal: AbortSignal.timeout(20000) });
    if (!response.ok) { loading.remove(); finish(); return; }
    sections = await response.json();
  } catch { loading.remove(); finish(); return; }
  loading.remove(); finish();
  if (!Array.isArray(sections)) return;
  const fragment = document.createDocumentFragment();
  for (const section of sections) fragment.append(renderWorkSection(section));
  container.append(fragment);
  // Load third-party embed scripts once, after the blockquotes are in the DOM.
  if (needInstagram) loadScript('https://www.instagram.com/embed.js').then(() => window.instgrm?.Embeds?.process()).catch(() => {});
  if (needTiktok) loadScript('https://www.tiktok.com/embed.js').catch(() => {});
  loadStats(api);
})();

// Live channel numbers (fetched and cached by the API), shown beside each section's buttons.
async function loadStats(api) {
  if (!document.querySelector('.work-stats')) return;
  let all;
  try {
    const response = await fetch(`${api}/work-stats`, { signal: AbortSignal.timeout(25000) });
    if (!response.ok) return;
    all = await response.json();
  } catch { return; }
  for (const box of document.querySelectorAll('.work-stats')) {
    const list = all?.[box.dataset.statsFor];
    if (!Array.isArray(list)) continue;
    list.slice(0, 3).forEach((stat, i) => {
      const item = document.createElement('div'); item.className = 'work-stat'; item.style.setProperty('--i', i);
      const value = document.createElement('span'); value.className = 'work-stat-value'; value.textContent = stat.display;
      const label = document.createElement('span'); label.className = 'work-stat-label'; label.textContent = stat.label;
      item.title = `${Number(stat.value).toLocaleString()} ${stat.label.toLowerCase()}`;
      item.append(value, label); box.append(item);
    });
  }
}
