// Colour-blotch ordering for the justified photo rows.
// 1. sampleColours(): reads a tiny thumbnail of each photo to get its colour (OKLab) and aspect ratio.
// 2. colourOrder(): lays out invisible "blotches" (warped, weighted Voronoi regions) over the 2D area
//    the rows will cover, gives each blotch a target colour, then fills the row slots one by one with
//    the unused photo that best matches its blotch and its neighbours to the left and above.
//    Every page load uses a new random seed, so the blotches (count, shape, placement, colours) change.

const thumbUrl = url => url.replace('/upload/', '/upload/w_64,q_50,f_jpg/');

function toOklab(r, g, b) {
  const lin = c => (c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  r = lin(r); g = lin(g); b = lin(b);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817104123 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s
  ];
}

function sampleOne(photo) {
  return new Promise(resolve => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => {
      try {
        const w = img.naturalWidth, h = img.naturalHeight;
        const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0);
        const data = ctx.getImageData(0, 0, w, h).data;
        // Lightness is a plain average; hue/chroma is weighted towards the more colourful pixels,
        // so a red car on a grey track still reads as "red".
        let L = 0, A = 0, B = 0, W = 0, n = 0;
        for (let i = 0; i < data.length; i += 4) {
          const [l, a, b] = toOklab(data[i], data[i + 1], data[i + 2]);
          const weight = 0.015 + Math.hypot(a, b);
          L += l; A += a * weight; B += b * weight; W += weight; n++;
        }
        resolve({ colour: [L / n, A / W, B / W], ratio: w / h });
      } catch { resolve(null); }
    };
    img.onerror = () => resolve(null);
    img.src = thumbUrl(photo.url);
  });
}

export async function sampleColours(photos, timeout = 6000) {
  const results = new Array(photos.length).fill(null);
  const all = Promise.all(photos.map((photo, i) => sampleOne(photo).then(r => { results[i] = r; })));
  await Promise.race([all, new Promise(r => setTimeout(r, timeout))]);
  return results;
}

// Small seeded RNG so a layout can be recomputed identically (e.g. after a resize).
function rng(seed) {
  return () => {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

function valueNoise(random) {
  const size = 64, table = Array.from({ length: size * size }, random);
  const at = (x, y) => table[((y % size + size) % size) * size + ((x % size + size) % size)];
  const smooth = t => t * t * (3 - 2 * t);
  const noise = (x, y) => {
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = smooth(x - x0), fy = smooth(y - y0);
    const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * fx;
    const bottom = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * fx;
    return (top + (bottom - top) * fy) * 2 - 1;
  };
  return (x, y) => noise(x, y) * 0.65 + noise(x * 2.1 + 17, y * 2.1 + 31) * 0.35;
}

const NEUTRAL = [0.5, 0, 0];
const colourDistance = (p, q) => Math.hypot((p[0] - q[0]) * 0.9, (p[1] - q[1]) * 2.6, (p[2] - q[2]) * 2.6);

export const newLayoutSeed = () => Math.floor(Math.random() * 2 ** 31);

// items: [{ colour: [L,a,b] | null, ratio }]
// Returns an array of indexes into items, in the order they should be placed into the rows.
export function colourOrder(items, { width, target, gap, maxRows = Infinity, seed }) {
  const n = items.length;
  if (n < 3 || !width) return items.map((_, i) => i);
  const random = rng(seed);
  const colours = items.map(item => item.colour || NEUTRAL);

  // Size of the area the rows will roughly cover.
  const meanRatio = items.reduce((sum, item) => sum + item.ratio, 0) / n;
  const totalRowWidth = items.reduce((sum, item) => sum + item.ratio * target + gap, 0);
  const rows = Math.max(1, Math.min(maxRows, Math.ceil(totalRowWidth / width)));
  const areaHeight = rows * (target + gap);
  const visible = Math.min(n, Math.round(rows * width / (meanRatio * target + gap)));

  // Number of blotches: on average 4-9 photos each, randomised per load.
  const perBlotch = 4 + random() * 5;
  const k = Math.max(2, Math.min(visible, 12, Math.round(visible / perBlotch)));

  // Blotch centres: spread out over the 2D area (best-candidate sampling), each with a random size weight.
  const seeds = [];
  while (seeds.length < k) {
    let best = null, bestDist = -1;
    for (let c = 0; c < 8; c++) {
      const candidate = { x: random() * width, y: random() * areaHeight };
      const dist = seeds.length ? Math.min(...seeds.map(s => Math.hypot(s.x - candidate.x, s.y - candidate.y))) : 0;
      if (dist > bestDist) { best = candidate; bestDist = dist; }
    }
    best.weight = 0.7 + random() * 0.7;
    seeds.push(best);
  }

  // Blotch colours: k-means++ style picks, so they tend to differ from each other.
  const anchors = [Math.floor(random() * n)];
  while (anchors.length < k) {
    const dists = colours.map(c => Math.min(...anchors.map(a => colourDistance(c, colours[a]))) ** 2);
    let roll = random() * dists.reduce((a, b) => a + b, 0), pick = 0;
    while (pick < n - 1 && (roll -= dists[pick]) > 0) pick++;
    if (anchors.includes(pick)) pick = Math.floor(random() * n);
    anchors.push(pick);
  }
  seeds.forEach((s, i) => { s.colour = colours[anchors[i]]; });

  // Warp the space with smooth noise so blotch edges are organic, not straight lines.
  const noise = valueNoise(random);
  const scale = Math.sqrt(width * areaHeight / k);
  const warpAmount = scale * 0.45;
  const regionAt = (x, y) => {
    const u = x / scale, v = y / scale;
    const wx = x + noise(u, v) * warpAmount, wy = y + noise(u + 40, v + 40) * warpAmount;
    let best = 0, bestDist = Infinity;
    seeds.forEach((s, i) => {
      const d = Math.hypot(s.x - wx, s.y - wy) / s.weight;
      if (d < bestDist) { bestDist = d; best = i; }
    });
    return best;
  };

  // Fill slots row by row, using the same row-break rule as photoRows().
  const used = new Uint8Array(n), order = [], slots = [];
  let rowIndex = 0, rowSum = 0, rowSlots = [], previousRow = [], x = 0;
  for (let step = 0; step < n; step++) {
    const y = Math.min(rowIndex, rows - 1) * (target + gap) + target / 2;
    // Estimate this slot's centre using a typical photo width.
    const region = regionAt(Math.min(width, x + meanRatio * target / 2), y);
    const left = rowSlots.length && rowSlots[rowSlots.length - 1].region === region ? rowSlots[rowSlots.length - 1] : null;
    const above = previousRow.filter(s => s.region === region && s.x1 > x && s.x0 < x + meanRatio * target);
    const neighbours = [left, ...above].filter(Boolean).map(s => s.colour);
    const neighbourMean = neighbours.length ? [0, 1, 2].map(j => neighbours.reduce((sum, c) => sum + c[j], 0) / neighbours.length) : null;

    let pick = -1, pickScore = Infinity;
    for (let i = 0; i < n; i++) {
      if (used[i]) continue;
      let score = colourDistance(colours[i], seeds[region].colour);
      if (neighbourMean) score += 0.7 * colourDistance(colours[i], neighbourMean);
      if (!items[i].colour) score += 0.15; // unknown colour: place late, wherever it fits
      if (score < pickScore) { pickScore = score; pick = i; }
    }
    used[pick] = 1; order.push(pick);

    const tileWidth = items[pick].ratio * target;
    const slot = { region, colour: colours[pick], x0: x, x1: x + tileWidth, row: rowIndex };
    rowSlots.push(slot); slots.push(slot);
    x += tileWidth + gap;
    rowSum += items[pick].ratio;
    const height = (width - gap * (rowSlots.length - 1)) / rowSum;
    if (height <= target) {
      // Row is full: it gets scaled down to fit, so scale the recorded positions to match.
      const shrink = height / target;
      for (const s of rowSlots) { s.x0 *= shrink; s.x1 *= shrink; }
      previousRow = rowSlots;
      rowSlots = []; rowSum = 0; x = 0; rowIndex++;
    }
  }

  smooth(order, slots, items, colours, { rows: maxRows, random });
  return order;
}

// Second pass: the greedy fill runs short of good matches towards the end, so try swapping
// photos of nearly the same shape (which keeps the rows intact) whenever that makes each one sit
// better in its blotch and closer in colour to its neighbours on all sides.
function smooth(order, slots, items, colours, { rows, random }) {
  const n = order.length;
  const neighbours = slots.map(() => []);
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const a = slots[i], b = slots[j];
    const sideBySide = a.row === b.row && j === i + 1;
    const stacked = Math.abs(a.row - b.row) === 1 && a.x1 > b.x0 && a.x0 < b.x1;
    if (sideBySide || stacked) { neighbours[i].push(j); neighbours[j].push(i); }
  }
  const visible = slots.map(s => s.row < rows);
  // Each blotch's colour = average of the photos it ended up with.
  const regionColour = new Map();
  slots.forEach((s, i) => {
    if (!visible[i]) return;
    const entry = regionColour.get(s.region) || [0, 0, 0, 0];
    colours[order[i]].forEach((v, j) => { entry[j] += v; }); entry[3]++;
    regionColour.set(s.region, entry);
  });
  for (const [key, e] of regionColour) regionColour.set(key, [e[0] / e[3], e[1] / e[3], e[2] / e[3]]);

  const slotCost = (slot, photo) => {
    if (!visible[slot]) return 0; // hidden overflow on the home page: anything can go there
    let cost = colourDistance(colours[photo], regionColour.get(slots[slot].region));
    for (const other of neighbours[slot]) {
      if (!visible[other]) continue;
      const weight = slots[other].region === slots[slot].region ? 0.5 : 0.15;
      cost += weight * colourDistance(colours[photo], colours[order[other]]);
    }
    return cost;
  };
  const similarShape = (p, q) => Math.abs(Math.log(items[p].ratio / items[q].ratio)) < 0.08;
  for (let attempt = 0; attempt < n * 120; attempt++) {
    const i = Math.floor(random() * n), j = Math.floor(random() * n);
    if (i === j || (!visible[i] && !visible[j]) || !similarShape(order[i], order[j])) continue;
    const before = slotCost(i, order[i]) + slotCost(j, order[j]);
    [order[i], order[j]] = [order[j], order[i]];
    const after = slotCost(i, order[i]) + slotCost(j, order[j]);
    if (after >= before - 1e-9) [order[i], order[j]] = [order[j], order[i]];
  }
}
