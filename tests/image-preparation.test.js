import test from 'node:test';
import assert from 'node:assert/strict';
import { compressImage } from '../image-preparation.js';
function environment(width, height, sizes) {
  let closed = false, index = 0;
  const encodings = [];
  const canvas = { getContext: () => ({ fillRect() {}, drawImage() {} }), toBlob(callback, type, quality) { encodings.push({ width: canvas.width, height: canvas.height, type, quality }); callback(new Blob([new Uint8Array(sizes[Math.min(index++, sizes.length - 1)])], { type })); } };
  let first = true;
  const scratch = () => ({ getContext: () => ({ drawImage() {} }) });
  return { options: { decode: async () => ({ width, height, close() { closed = true; } }), makeCanvas: () => first ? (first = false, canvas) : scratch() }, encodings, closed: () => closed };
}
test('large originals produce only a small JPEG with preserved aspect ratio', async () => {
  const env = environment(8000, 6000, [150000]);
  const original = { size: 50 * 1024 * 1024 };
  const output = await compressImage(original, env.options);
  assert.notEqual(output, original); assert.equal(output.type, 'image/jpeg'); assert.ok(output.size <= 200 * 1024);
  assert.deepEqual(env.encodings[0], { width: 1000, height: 750, type: 'image/jpeg', quality: .8 }); assert.ok(env.closed());
});
test('portrait photos are limited on the long edge and small photos are not enlarged', async () => {
  for (const [width, height, expected] of [[6000, 9000, [667, 1000]], [300, 200, [300, 200]]]) {
    const env = environment(width, height, [10000]); await compressImage({}, env.options); assert.deepEqual([env.encodings[0].width, env.encodings[0].height], expected);
  }
});
test('complex photos reduce quality then dimensions until the size target is met', async () => {
  const env = environment(8000, 6000, [500000, 400000, 300000, 250000, 150000]);
  const output = await compressImage({}, env.options); assert.ok(output.size <= 200 * 1024); assert.equal(env.encodings[4].width, 800); assert.ok(env.closed());
});
test('compression failure never returns the original and releases image memory', async () => {
  const env = environment(8000, 6000, [300000]); await assert.rejects(compressImage({}, env.options), /Could not compress/); assert.ok(env.closed());
});

import { compressHdImage, hdSize, HD_MAX_PIXELS } from '../image-preparation.js';
const MB = 1024 * 1024;
// Fake encoder whose file size grows with pixels and quality, like a real JPEG.
function hdEnvironment(width, height, bytesPerPixelAtMax) {
  let closed = false, first = true;
  const encodings = [];
  const canvas = { getContext: () => ({ fillRect() {}, drawImage() {} }), toBlob(callback, type, quality) {
    const size = Math.round(canvas.width * canvas.height * bytesPerPixelAtMax * (0.1 + 0.9 * quality ** 8));
    encodings.push({ width: canvas.width, height: canvas.height, type, quality, size });
    callback({ size, type });
  } };
  const scratch = () => ({ getContext: () => ({ drawImage() {} }) });
  return { options: { decode: async () => ({ width, height, close() { closed = true; } }), makeCanvas: () => first ? (first = false, canvas) : scratch() }, encodings, closed: () => closed };
}
test('HD images are capped at 25 megapixels, keep their shape and are never enlarged', async () => {
  for (const [width, height] of [[8000, 6000], [6000, 9000], [20000, 3000], [12000, 2000], [3000, 2000], [6000, 5000]]) {
    const env = hdEnvironment(width, height, .1);
    const output = await compressHdImage({}, env.options);
    const { width: w, height: h } = env.encodings[0];
    assert.equal(output.type, 'image/jpeg'); assert.ok(env.closed());
    assert.ok(w * h <= HD_MAX_PIXELS, `${width}x${height} -> ${w}x${h} is over 25 MP`);
    assert.ok(w <= width && h <= height, 'never enlarged');
    if (width * height > HD_MAX_PIXELS) assert.ok(w * h > HD_MAX_PIXELS * .998, 'uses nearly all of the 25 MP');
    else assert.deepEqual([w, h], [width, height]);
    assert.ok(Math.abs(w / h - width / height) < .002, 'aspect ratio preserved');
  }
  assert.deepEqual(hdSize(20000, 3000), { width: 12910, height: 1936 });
});
test('HD quality: maximum when it fits in 5 MB, otherwise the highest quality landing in 3-5 MB', async () => {
  const small = hdEnvironment(4000, 1239, .5); // ~5 MP panorama: even maximum quality is under 5 MB
  const smallOut = await compressHdImage({}, small.options);
  assert.equal(small.encodings.length, 1); assert.equal(small.encodings[0].quality, 1); assert.ok(smallOut.size <= 5 * MB);
  const large = hdEnvironment(6000, 4000, .45); // 24 MP: maximum quality ~10 MB, quality 80 ~2.6 MB
  const out = await compressHdImage({}, large.options);
  assert.ok(out.size <= 5 * MB && out.size >= 3 * MB, `landed at ${(out.size / MB).toFixed(2)} MB`);
  assert.deepEqual([large.encodings.at(-1).width, large.encodings.at(-1).height], [6000, 4000], 'kept full size');
  const chosen = large.encodings.find(e => e.size === out.size);
  assert.ok(chosen.quality > .85, `quality ${chosen.quality.toFixed(3)} should stay high`);
  assert.ok(large.encodings.filter(e => e.size <= 5 * MB).every(e => e.quality <= chosen.quality), 'picked the highest quality under 5 MB');
});
test('very detailed HD images allow up to ~10 MB before shrinking, and never exceed it', async () => {
  const detailed = hdEnvironment(6000, 4000, 1.4); // quality 80 ~ 9 MB: keep full size
  const out = await compressHdImage({}, detailed.options);
  assert.ok(out.size > 5 * MB && out.size <= 9.5 * MB); assert.equal(detailed.encodings.at(-1).width, 6000);
  const extreme = hdEnvironment(6000, 4000, 3); // must shrink
  const shrunk = await compressHdImage({}, extreme.options);
  assert.ok(shrunk.size <= 9.5 * MB); assert.ok(extreme.encodings.at(-1).width < 6000);
  const hopeless = hdEnvironment(6000, 4000, 50);
  await assert.rejects(compressHdImage({}, hopeless.options), /under 10 MB/); assert.ok(hopeless.closed());
});
