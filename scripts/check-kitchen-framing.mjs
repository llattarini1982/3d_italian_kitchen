// Self-check: Luca's cap clears the header and the ingredients clear the recipe card. Run: node scripts/check-kitchen-framing.mjs
import assert from 'node:assert/strict';

import { EYE, FOV, frameChef, frameGreeting, greeterX } from '../src/three/framing.ts';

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
// The welcome hologram in front of the counter: from his cap to the ring under his feet, above Start cooking.
for (const [width, height, top, bottom] of [
  [320, 508, 66, 386], // smallest phone
  [390, 784, 70, 662], // iPhone
  [844, 330, 10, 264], // phone on its side
  [820, 1120, 70, 998], // tablet
  [1440, 840, 70, 718], // computer
]) {
  const { distance, horizon } = frameGreeting(width, height, top, bottom);
  const focal = height / 2 / Math.tan((FOV * Math.PI) / 360);
  const row = (y, z = 0) => horizon + (focal * (EYE - y)) / (distance - z);
  const name = `welcome ${width}x${height}`;
  assert.ok(row(1.82) >= top, `${name}: cap is under the header`);
  assert.ok(row(0, 0.52) <= bottom + 1, `${name}: the ring is behind Start cooking`);
  const x = greeterX(width, height);
  assert.ok(x <= -0.3, `${name}: he is not at the left`);
  assert.ok((width * distance) / focal / 2 + x >= 0.52, `${name}: his ring is cut off`);
  assert.ok(row(0) - row(1.82) > (bottom - top) * 0.6, `${name}: he looks miniature`);
}
// Zooming in keeps his cap at the same row.
const near = frameChef(390, 796, 118, 560, 0.75);
const focal = 398 / Math.tan((FOV * Math.PI) / 360);
assert.ok(near.horizon - (focal * 0.17) / near.distance >= 117);
console.log('Kitchen framing ok');
