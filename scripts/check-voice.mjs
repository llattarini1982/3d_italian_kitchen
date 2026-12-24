// Self-check for Chef Studio's scene mapping, scripts, voice priority and sound analysis. Run: node scripts/check-voice.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import './node-metro.mjs';

const voice = await import('../src/voice/scenes.ts');
const { analyse } = await import('../src/voice/analyse.ts');
const { CARBONARA } = await import('../src/voice/scripts.ts');
const { STATIONS } = await import('../src/webar/stations.ts');
const recipes = JSON.parse(readFileSync(new URL('../src/data/recipes.json', import.meta.url), 'utf8'));
const carbonara = recipes.find((recipe) => recipe.id === 'spaghetti-alla-carbonara');

// --- every scene of every recipe has a safe, unique, stable id
for (const recipe of recipes) {
  const scenes = [...voice.coreScenes(recipe), ...voice.extraScenes(recipe)];
  assert.equal(new Set(scenes.map((scene) => scene.id)).size, scenes.length, recipe.id);
  for (const scene of scenes) assert.match(scene.id, /^[a-z0-9][a-z0-9-]{0,79}$/);
  // Each recipe step is heard somewhere, and each cooking scene belongs to a step.
  recipe.steps.forEach((_, index) => assert.ok(voice.scenesOfStep(recipe, index).length, `${recipe.id} step ${index + 1}`));
  for (const scene of voice.coreScenes(recipe)) for (const { id } of voice.LANGUAGES) assert.ok(voice.starterScript(recipe, scene, id).text, `${recipe.id} ${scene.id} ${id}`);
}
assert.equal(voice.slug('Make the ragù'), 'make-the-ragu');

// --- seven scenes, six recipe steps
const cooking = voice.cookingScenes(carbonara);
assert.deepEqual(cooking.map((scene) => scene.id), ['prepare', 'cut-guanciale', 'crisp-guanciale', 'mix-eggs', 'cook-pasta', 'emulsify', 'serve']);
assert.deepEqual(voice.scenesOfStep(carbonara, 1), ['cut-guanciale', 'crisp-guanciale']);
assert.deepEqual(voice.scenesOfStep(carbonara, 5), ['serve', 'conclusion']);
const known = new Set([...voice.coreScenes(carbonara), ...voice.extraScenes(carbonara)].map((scene) => scene.id));
for (const id of known) if (!id.startsWith('encouragement')) assert.ok(CARBONARA[id]?.en && CARBONARA[id]?.it, `no script for ${id}`);
for (const id of Object.keys(CARBONARA)) assert.ok(known.has(id), `script for unknown scene ${id}`);
// The filmed clips name scenes that exist.
const config = readFileSync(new URL('../src/hologram/config.ts', import.meta.url), 'utf8');
for (const [, recipeId, list] of config.match(/FILMED_SCENES[^{]*{([^}]*)}/)[1].matchAll(/'([\w-]+)': \[([^\]]*)\]/g)) {
  const ids = STATIONS.find((station) => station.recipeId === recipeId).steps.map((step) => step.id);
  for (const [, id] of list.matchAll(/'([\w-]+)'/g)) assert.ok(ids.includes(id), id);
}

// --- the recipe page: every recipe can have its own introduction, in the words the page shows, and it is optional
for (const recipe of recipes) {
  assert.ok(voice.extraScenes(recipe).some((scene) => scene.id === voice.RECIPE_PAGE), recipe.id);
  assert.ok(voice.starterScript(recipe, { id: voice.RECIPE_PAGE, type: 'welcome' }, 'en').text.startsWith('Ciao! I am Chef Luca'), recipe.id);
}
assert.ok(config.includes(JSON.stringify(CARBONARA[voice.RECIPE_PAGE].en)), 'the Carbonara words match its filmed welcome');

// --- inserting a recipe step does not move anybody's recording
const longer = { ...recipes[0], steps: [{ title: 'Wash your hands', instruction: 'x' }, ...recipes[0].steps] };
assert.deepEqual(voice.cookingScenes(longer).slice(1).map((scene) => scene.id), voice.cookingScenes(recipes[0]).map((scene) => scene.id));

// --- language and priority
const takes = [{ sceneId: 'serve', language: 'en' }, { sceneId: 'serve', language: 'it' }, { sceneId: 'emulsify', language: 'en' }];
assert.equal(voice.pickTake(takes, 'serve', 'it').language, 'it');
assert.equal(voice.pickTake(takes, 'emulsify', 'it').language, 'en');
assert.equal(voice.pickTake(takes, 'emulsify', 'it', null), undefined);
assert.equal(voice.pickTake(takes, 'prepare', 'en'), undefined);
const source = (extra) => voice.voiceSource({ loading: false, takes: 1, failed: false, recorded: true, ...extra });
assert.equal(source({ loading: true }), 'wait');
assert.equal(source({}), 'mine');
assert.equal(source({ failed: true }), 'clip');
assert.equal(source({ takes: 0 }), 'clip');
assert.equal(source({ takes: 0, recorded: false }), 'speech');

// --- sound: 1 s of room, 3 s of voice-like tone, 1 s of room
const rate = 16000;
const make = (level, room = 0.0005) => Float32Array.from({ length: rate * 5 }, (_, i) => {
  const t = i / rate;
  const talking = t > 1 && t < 4 ? level * Math.sin(2 * Math.PI * 180 * t) * (0.6 + 0.4 * Math.sin(2 * Math.PI * 3 * t)) : 0;
  return Math.max(-1, Math.min(1, talking + room * (Math.sin(i * 12.9898) * 43758.5453 % 1)));
});
const good = analyse(make(0.3), rate);
assert.ok(good.edits.start > 0.75 && good.edits.start < 1 && good.edits.end > 4 && good.edits.end < 4.4, JSON.stringify(good));
assert.deepEqual(good.warnings, []);
const quiet = analyse(make(0.02), rate);
assert.match(quiet.warnings.join(), /quiet/);
assert.ok(quiet.edits.gain > 2);
assert.match(analyse(make(1.8), rate).warnings.join(), /distorted/);
assert.match(analyse(make(0.1, 0.06), rate).warnings.join(), /noise/);
assert.match(analyse(new Float32Array(rate), rate).warnings.join(), /almost nothing/);
assert.ok(analyse(new Float32Array(rate), rate).silent, 'a blocked microphone');
assert.ok(!quiet.silent && !analyse(make(0, 0.001), rate).silent, 'a whisper or an empty room is not a blocked microphone');

console.log(`ok: ${recipes.length} recipes, ${recipes.reduce((sum, recipe) => sum + voice.coreScenes(recipe).length, 0)} scenes to record, scripts, priority, sound analysis`);
