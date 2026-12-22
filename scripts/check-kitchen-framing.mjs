// Self-check: Luca's cap clears the header and the ingredients clear the recipe card. Run: node scripts/check-kitchen-framing.mjs
import assert from 'node:assert/strict';

import { EYE, FOV, frameChef } from '../src/three/framing.ts';

for (const [width, height, top, bottom] of [
  [390, 796, 118, 560], // iPhone, welcome card
  [390, 796, 118, 500], // iPhone, tall step card
  [360, 740, 118, 480], // small Android
  [430, 880, 165, 620], // big phone with a notch
  [820, 1130, 118, 860], // tablet
  [1280, 720, 118, 480], // laptop
]) {
  const { distance, horizon } = frameChef(width, height, top, bottom);
  const focal = height / 2 / Math.tan((FOV * Math.PI) / 360);
  const row = (y, z) => horizon + (focal * (EYE - y)) / (distance - z);
  const name = `${width}x${height}`;
  assert.ok(row(1.77, 0) >= top - 1, `${name}: cap is under the header`);
  assert.ok(row(0.98, 1.24) <= bottom + 1, `${name}: ingredients are behind the card`);
  assert.ok((width * distance) / focal >= 1.15, `${name}: his gestures are cut off`);
  assert.ok((focal * 0.8) / distance > height * 0.2, `${name}: he looks miniature`);
}
// Zooming in keeps his cap at the same row.
const near = frameChef(390, 796, 118, 560, 0.75);
const focal = 398 / Math.tan((FOV * Math.PI) / 360);
assert.ok(near.horizon - (focal * 0.17) / near.distance >= 117);
console.log('Kitchen framing ok');
