// Live YouTube channel stats for "My work" sections (GET /work-stats, public).
// Uses the YouTube Data API v3 with a server-side key (env.YOUTUBE_API_KEY, a Worker secret, never sent
// to browsers). Results are cached in D1 for a few hours so the page stays fast and the API quota is
// barely touched. Each section with a YouTube link gets its 3 biggest numbers.
export const CACHE_TTL = 6 * 3600; // seconds

export function parseYouTubeChannel(url) {
  let u; try { u = new URL(url); } catch { return null; }
  const host = u.hostname.toLowerCase().replace(/^(www|m)\./, '');
  if (host !== 'youtube.com') return null;
  const parts = u.pathname.split('/').filter(Boolean);
  if (parts[0]?.startsWith('@') && parts[0].length > 1) return { type: 'handle', value: decodeURIComponent(parts[0].slice(1)) };
  if (parts[0] === 'channel' && /^UC[\w-]{10,}$/.test(parts[1] || '')) return { type: 'id', value: parts[1] };
  if ((parts[0] === 'c' || parts[0] === 'user') && parts[1]) return { type: 'name', value: decodeURIComponent(parts[1]) };
  return null;
}

export function formatCount(n) {
  n = Number(n);
  if (!Number.isFinite(n) || n < 0) return null;
  const trim = s => s.replace(/\.0$/, '');
  if (n >= 1e9) return trim((n / 1e9).toFixed(1)) + 'B';
  if (n >= 1e6) return trim((n / 1e6).toFixed(n >= 1e8 ? 0 : 1)) + 'M';
  if (n >= 1e3) return trim((n / 1e3).toFixed(n >= 1e5 ? 0 : 1)) + 'K';
  return String(Math.round(n));
}

// "Best" = the biggest numbers available, so the section shows off its strongest stats.
export function pickTopStats(candidates, n = 3) {
  return candidates
    .filter(s => s && Number.isFinite(s.value) && s.value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, n)
    .map(s => ({ label: s.label, value: s.value, display: formatCount(s.value) }));
}

async function yt(path, params, env, signal) {
  const url = new URL(`https://www.googleapis.com/youtube/v3/${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  url.searchParams.set('key', env.YOUTUBE_API_KEY);
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`YouTube ${path} ${response.status}`);
  return response.json();
}

export async function fetchChannelStats(env, channel) {
  const signal = AbortSignal.timeout(8000);
  const part = 'statistics';
  const lookup = channel.type === 'id' ? { id: channel.value } : channel.type === 'handle' ? { forHandle: channel.value } : { forUsername: channel.value };
  let item = (await yt('channels', { part, ...lookup }, env, signal)).items?.[0];
  if (!item && channel.type === 'name') { // old /c/ custom URLs: fall back to a channel search
    const found = (await yt('search', { part: 'snippet', type: 'channel', q: channel.value, maxResults: '1' }, env, signal)).items?.[0]?.id?.channelId;
    if (found) item = (await yt('channels', { part, id: found }, env, signal)).items?.[0];
  }
  if (!item) return null;
  const st = item.statistics || {};
  const candidates = [];
  if (!st.hiddenSubscriberCount) candidates.push({ label: 'Subscribers', value: Number(st.subscriberCount) });
  candidates.push({ label: 'Total views', value: Number(st.viewCount) });
  candidates.push({ label: 'Videos', value: Number(st.videoCount) });
  try { // the channel's most-viewed video, best effort
    const videoId = (await yt('search', { part: 'id', channelId: item.id, type: 'video', order: 'viewCount', maxResults: '1' }, env, signal)).items?.[0]?.id?.videoId;
    if (videoId) candidates.push({ label: 'Most viewed', value: Number((await yt('videos', { part, id: videoId }, env, signal)).items?.[0]?.statistics?.viewCount) });
  } catch { /* skip it */ }
  return pickTopStats(candidates, 3);
}

export async function workStatsRoute({ env, reply }) {
  if (!env.YOUTUBE_API_KEY) return reply({});
  const { results: links } = await env.DB.prepare("SELECT section_id, url FROM work_section_links WHERE platform = 'youtube' ORDER BY created_at ASC, rowid ASC").all();
  const out = {}, seen = new Map(), now = Math.floor(Date.now() / 1000);
  for (const link of links) {
    if (out[link.section_id]) continue; // first YouTube link per section
    const channel = parseYouTubeChannel(link.url);
    if (!channel) continue;
    const key = `${channel.type}:${channel.value.toLowerCase()}`;
    if (!seen.has(key)) {
      const row = await env.DB.prepare('SELECT data, fetched_at FROM work_stats_cache WHERE channel_key = ?').bind(key).first();
      const cached = row ? (() => { try { return JSON.parse(row.data); } catch { return null; } })() : null;
      let stats = cached && now - row.fetched_at < CACHE_TTL ? cached : null;
      if (!stats) {
        try { stats = await fetchChannelStats(env, channel); } catch { stats = null; }
        if (stats?.length) await env.DB.prepare('INSERT INTO work_stats_cache(channel_key, data, fetched_at) VALUES (?, ?, ?) ON CONFLICT(channel_key) DO UPDATE SET data = excluded.data, fetched_at = excluded.fetched_at').bind(key, JSON.stringify(stats), now).run();
        else stats = cached; // YouTube unreachable: keep showing the last good numbers
      }
      seen.set(key, stats || []);
    }
    if (seen.get(key).length) out[link.section_id] = seen.get(key);
  }
  return reply(out);
}
