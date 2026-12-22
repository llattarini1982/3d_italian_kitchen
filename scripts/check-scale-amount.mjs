// Self-check for the "how many people" amounts. Run: node scripts/check-scale-amount.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { scaleAmount } from '../src/data/scaleAmount.ts';

assert.equal(scaleAmount('400 g', 4, 6), '600 g');
assert.equal(scaleAmount('150 g', 4, 1), '40 g');
assert.equal(scaleAmount('4', 4, 2), '2');
assert.equal(scaleAmount('1', 4, 2), '½');
assert.equal(scaleAmount('3', 4, 2), '1½');
assert.equal(scaleAmount('2 cloves', 4, 2), '1 clove');
assert.equal(scaleAmount('1 pinch', 4, 8), '2 pinches');
assert.equal(scaleAmount('2 tbsp', 4, 5), '2½ tbsp');
for (const asWritten of ['to taste', 'to serve', '1/2 cup', '2-3']) assert.equal(scaleAmount(asWritten, 4, 8), asWritten);

const recipes = JSON.parse(readFileSync(new URL('../src/data/recipes.json', import.meta.url), 'utf8'));
for (const recipe of recipes) {
  for (const { name, amount } of recipe.ingredients) {
    assert.equal(scaleAmount(amount, recipe.servings, recipe.servings), amount);
    for (let people = 1; people <= 12; people++) {
      assert.doesNotMatch(scaleAmount(amount, recipe.servings, people), /^0|NaN|undefined/, `${recipe.id}: ${name}`);
    }
  }
}
const carbonara = recipes.find((r) => r.id === 'spaghetti-alla-carbonara');
for (const people of [1, 2, 4, 6, 12]) {
  console.log(people, carbonara.ingredients.map((i) => `${i.name} ${scaleAmount(i.amount, carbonara.servings, people)}`).join(', '));
}
