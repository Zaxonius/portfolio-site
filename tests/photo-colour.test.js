import test from 'node:test';
import assert from 'node:assert/strict';
import { colourOrder } from '../photo-colour.js';

const palette = [[0.75, -0.02, -0.12], [0.55, -0.1, 0.08], [0.6, 0.12, 0.1], [0.25, 0.01, -0.02]];
const makeItems = count => Array.from({ length: count }, (_, i) => ({
  ratio: i % 4 === 0 ? 2 / 3 : 1.5,
  colour: palette[i % palette.length].map(v => v + ((i * 37) % 11) / 400)
}));

test('colour order is a full permutation of the photos', () => {
  for (const count of [0, 1, 2, 5, 30, 78]) {
    const order = colourOrder(makeItems(count), { width: 1200, target: 210, gap: 18, maxRows: 8, seed: 7 });
    assert.equal(order.length, count);
    assert.equal(new Set(order).size, count);
  }
});

test('the same seed gives the same layout and different seeds vary it', () => {
  const items = makeItems(60), options = { width: 1200, target: 210, gap: 18, maxRows: 8 };
  assert.deepEqual(colourOrder(items, { ...options, seed: 3 }), colourOrder(items, { ...options, seed: 3 }));
  const layouts = new Set([1, 2, 3, 4, 5].map(seed => colourOrder(items, { ...options, seed }).join()));
  assert.ok(layouts.size > 1);
});

test('photos missing a colour are still placed', () => {
  const items = makeItems(20); items[3].colour = null; items[9].colour = null;
  const order = colourOrder(items, { width: 900, target: 250, gap: 18, seed: 11 });
  assert.equal(new Set(order).size, 20);
});
