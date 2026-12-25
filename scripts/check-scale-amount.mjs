// Self-check for the "how many people" amounts. Run: node scripts/check-scale-amount.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { ingredientAmount, scaleAmount } from '../src/data/scaleAmount.ts';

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
  for (const item of recipe.ingredients) {
    const { name, amount } = item;
    assert.equal(ingredientAmount(recipe, item, recipe.servings), amount);
    for (let people = 1; people <= 12; people++) {
      assert.doesNotMatch(ingredientAmount(recipe, item, people), /^0|NaN|undefined/, `${recipe.id}: ${name}`);
    }
  }
}
const carbonara = recipes.find((r) => r.id === 'spaghetti-alla-carbonara');
// Luca's rule: [people, whole eggs, yolks]
for (const [people, whole, yolks] of [[1, '1', 'none'], [2, '1', '1'], [3, '2', '1'], [4, '3', '1'], [12, '11', '1']]) {
  const of = (name) => ingredientAmount(carbonara, carbonara.ingredients.find((i) => i.name === name), people);
  assert.deepEqual([of('Whole egg'), of('Egg yolks')], [whole, yolks], `${people} people`);
  assert.equal(of('White wine'), 'to serve');
}
for (const people of [1, 2, 3, 4, 6, 12]) {
  console.log(people, carbonara.ingredients.map((i) => `${i.name} ${ingredientAmount(carbonara, i, people)}`).join(', '));
}
