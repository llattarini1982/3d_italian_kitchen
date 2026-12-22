// Self-check for where AR puts the ingredients. Run: node scripts/check-ar-layout.mjs
import assert from 'node:assert/strict';

import { facingAngle, spotPositions } from '../src/ar/layout.ts';

for (let count = 1; count <= 12; count++) {
  const spots = spotPositions(count);
  assert.equal(spots.length, count);
  // Centred on Luca, in front of him, and never overlapping.
  assert.ok(Math.abs(spots.reduce((sum, [x]) => sum + x, 0)) < 1e-9, `${count} spots are centred`);
  assert.ok(spots.every(([x, z]) => z > 0.1 && Math.abs(x) <= 0.3));
  spots.forEach(([x, z], i) =>
    spots.slice(i + 1).forEach(([x2, z2]) => assert.ok(Math.hypot(x - x2, z - z2) > 0.16, `${count}: spots overlap`)),
  );
}
assert.equal(facingAngle([0, 0, 0], [0, 1, 2]), 0);
assert.equal(facingAngle([1, 0, 0], [3, 1, 0]), 90);
assert.equal(facingAngle([0, 0, 0], [-2, 0, 0]), -90);
console.log('AR layout ok');
