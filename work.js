import './contact.js?v=11';
import { workVideos } from './work-videos.js?v=7';
import { workProfile } from './work-profile.js?v=11';

// ===== ZaxTech: the YouTube shorts carousel =====
const track = document.getElementById('video-carousel');
const videos = workVideos.filter(video => /^[A-Za-z0-9_-]{11}$/.test(video.id));
for (let i = videos.length - 1; i > 0; i--) {
  const j = Math.floor(Math.random() * (i + 1));
  [videos[i], videos[j]] = [videos[j], videos[i]];
}
for (const video of videos.slice(0, 8)) {
  const card = document.createElement('figure'); card.className = 'video-card';
  const frame = document.createElement('iframe'); frame.src = `https://www.youtube-nocookie.com/embed/${video.id}`;
  frame.title = video.title; frame.loading = 'lazy'; frame.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share'; frame.referrerPolicy = 'strict-origin-when-cross-origin'; frame.allowFullscreen = true;
  const caption = document.createElement('figcaption'); caption.textContent = video.title;
  card.append(frame, caption); track.append(card);
}

// Arrows + keyboard for any horizontal carousel track.
function wireCarousel(track, previous, next) {
  function updateControls() {
    previous.disabled = track.scrollLeft <= 1;
    next.disabled = track.scrollLeft >= track.scrollWidth - track.clientWidth - 2;
  }
  function move(direction) {
    const card = track.firstElementChild;
    if (!card) return;
    track.scrollBy({ left: direction * (card.getBoundingClientRect().width + parseFloat(getComputedStyle(track).gap || 0)), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }
  previous.addEventListener('click', () => move(-1));
  next.addEventListener('click', () => move(1));
  track.addEventListener('scroll', updateControls, { passive: true });
  track.addEventListener('keydown', event => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') { event.preventDefault(); move(event.key === 'ArrowRight' ? 1 : -1); }
  });
  new ResizeObserver(updateControls).observe(track);
  updateControls();
}
wireCarousel(track, document.getElementById('previous-video'), document.getElementById('next-video'));

// Optional channel figures and social links.
const stats = document.getElementById('channel-stats');
for (const stat of workProfile.stats) {
  const item = document.createElement('div'); const number = document.createElement('dd'); number.textContent = stat.value;
  const label = document.createElement('dt'); label.textContent = stat.label; item.append(label, number); stats.append(item);
}
stats.hidden = !workProfile.stats.length;
for (const social of workProfile.socials) {
  const link = document.createElement('a'); link.href = social.url; link.textContent = social.label; link.className = 'link-button'; link.target = '_blank'; link.rel = 'noopener'; document.getElementById('work-socials').append(link);
}

// ===== Admin-built image sections, each a single-row carousel =====
// As you flick through, images ease up to full size/opacity when they settle into view.
function observeStrip(strip) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { for (const img of strip.children) img.classList.add('in-view'); return; }
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) entry.target.classList.toggle('in-view', entry.intersectionRatio >= 0.55);
  }, { root: strip, threshold: [0, 0.55, 1] });
  for (const img of strip.children) observer.observe(img);
}
function renderWorkSection(section) {
  if (!section.photos.length) return null;
  const el = document.createElement('section'); el.className = 'work-section image-section';
  const header = document.createElement('div'); header.className = 'work-section-header';
  const text = document.createElement('div'); text.className = 'work-section-titles';
  const h2 = document.createElement('h2'); h2.textContent = section.title; text.append(h2);
  if (section.tag) { const tag = document.createElement('p'); tag.className = 'work-section-tag'; tag.textContent = section.tag; text.append(tag); }
  header.append(text);
  const controls = document.createElement('div'); controls.className = 'carousel-controls';
  const previous = document.createElement('button'); previous.setAttribute('aria-label', 'Previous'); previous.innerHTML = '&#8592;';
  const next = document.createElement('button'); next.setAttribute('aria-label', 'Next'); next.innerHTML = '&#8594;';
  controls.append(previous, next); header.append(controls); el.append(header);
  const strip = document.createElement('div'); strip.className = 'work-strip'; strip.tabIndex = 0; strip.setAttribute('role', 'region'); strip.setAttribute('aria-label', section.title);
  for (const image of section.photos) {
    const img = document.createElement('img'); img.src = image.url.replace('/upload/', '/upload/h_640,q_auto,f_auto/'); img.alt = ''; img.loading = 'lazy'; img.draggable = false;
    strip.append(img);
  }
  el.append(strip);
  wireCarousel(strip, previous, next);
  observeStrip(strip);
  return el;
}
(async () => {
  const container = document.getElementById('work-sections');
  const api = window.PORTFOLIO_CONFIG?.apiUrl;
  if (!container || !api) return;
  let sections;
  try {
    const response = await fetch(`${api}/work-sections`, { signal: AbortSignal.timeout(20000) });
    if (!response.ok) return;
    sections = await response.json();
  } catch { return; }
  if (!Array.isArray(sections)) return;
  const fragment = document.createDocumentFragment();
  for (const section of sections) { const el = renderWorkSection(section); if (el) fragment.append(el); }
  container.append(fragment);
})();
