// Self-check for the step timer parser. Run: node scripts/check-step-duration.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { stepMinutes } from '../src/data/stepDuration.ts';

assert.equal(stepMinutes('Add milk, then broth, and simmer gently for at least an hour.'), 60);
assert.equal(stepMinutes('Bake until bubbling and golden on top, about 30 minutes.'), 30);
assert.equal(stepMinutes('Boil fresh pasta for 2 to 3 minutes, until it floats.'), 3);
assert.equal(stepMinutes('Layer biscuits and cream and chill at least 4 hours.'), 240);
assert.equal(stepMinutes('Rest for one and a half hours.'), 90);
assert.equal(stepMinutes('Roll into a thin sheet, about 1–2 mm thick.'), null);
assert.equal(stepMinutes('Whisk yolks, egg, pecorino, and plenty of black pepper.'), null);

const recipes = JSON.parse(readFileSync(new URL('../src/data/recipes.json', import.meta.url), 'utf8'));
const timed = recipes.flatMap((r) => r.steps.filter((s) => stepMinutes(s.instruction)).map((s) => `${r.id}: ${s.title}`));
console.log(`ok. ${timed.length} bundled steps get a timer:\n  ${timed.join('\n  ')}`);
