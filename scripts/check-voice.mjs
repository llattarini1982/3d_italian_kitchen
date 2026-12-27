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

// --- steps added in the studio: in their place everywhere, and nothing else moves
const { askedStep, filmedStep, stationOf, stepText } = await import('../src/webar/stations.ts');
const engine = await import('../src/webar/engine.ts');
const extra = (id, after, title = id) => ({ id, recipeId: carbonara.id, after, title, instruction: title && `Do ${id}.` });
const fuller = voice.withAddedSteps(carbonara, [
  extra('step-a', 'cut-guanciale'), extra('step-hidden', 'mix-eggs', null), extra('step-b', 'step-hidden'), extra('step-c', 'mix-eggs'),
  extra('step-first', ''), extra('step-last', 'serve'), extra('step-lost', 'no-such-scene'), { ...extra('step-other', ''), recipeId: 'tiramisu' },
]);
assert.deepEqual(voice.cookingScenes(fuller).map((scene) => scene.id),
  ['step-first', 'prepare', 'cut-guanciale', 'step-a', 'crisp-guanciale', 'mix-eggs', 'step-c', 'step-b', 'cook-pasta', 'emulsify', 'serve', 'step-last', 'step-lost']);
assert.deepEqual(fuller.steps.map((step) => step.id ?? step.title),
  ['step-first', 'Boil the water', 'Crisp the guanciale', 'step-a', 'Mix the eggs', 'step-c', 'step-b', 'Cook the spaghetti', 'Emulsify', 'Serve immediately', 'step-last', 'step-lost']);
const full = stationOf(fuller);
assert.equal(stationOf(fuller), full, 'the same object every time');
for (const step of full.steps) {
  const before = STATIONS[0].steps.find((item) => item.id === step.id);
  assert.equal(stepText(fuller, step), before ? stepText(carbonara, before) : `Do ${step.id}.`, step.id);
  if (before) assert.equal(filmedStep(fuller, step.recipeStep), before.recipeStep + 1, `${step.id} keeps its film`);
  else assert.equal(filmedStep(fuller, step.recipeStep), 99);
}
assert.equal(engine.stepStart(full, full.steps.length).objects.carbonara.presence, 1, 'the dish is still served');
assert.deepEqual(engine.exploreState(full).objects, engine.exploreState(STATIONS[0]).objects);
assert.deepEqual(voice.scenesOfStep(fuller, 11), ['step-lost', 'conclusion'], 'the goodbye stays last');
const plainer = voice.withAddedSteps(recipes[0], [{ ...extra('step-x', voice.cookingScenes(recipes[0])[0].id), recipeId: recipes[0].id }]);
assert.equal(plainer.steps[1].id, 'step-x');
assert.equal(voice.withAddedSteps(carbonara, []), carbonara);

// --- steps taken out in the studio: gone everywhere, and nobody else's film, words or recording changes
const without = (recipe, ids, added = []) => voice.withAddedSteps(recipe, added, ids.map((sceneId) => ({ recipeId: recipe.id, sceneId })));
const noEggs = without(carbonara, ['mix-eggs', 'cut-guanciale', 'no-such-scene'], [extra('step-a', 'mix-eggs')]);
assert.deepEqual(voice.cookingScenes(noEggs).map((scene) => scene.id), ['prepare', 'crisp-guanciale', 'step-a', 'cook-pasta', 'emulsify', 'serve']);
assert.deepEqual(noEggs.steps.map((step) => step.title), ['Boil the water', 'Crisp the guanciale', 'step-a', 'Cook the spaghetti', 'Emulsify', 'Serve immediately']);
assert.deepEqual(noEggs.steps.map((_, index) => filmedStep(noEggs, index)), [1, 2, 99, 4, 5, 6], 'every step keeps its film');
assert.deepEqual(noEggs.steps.map((_, index) => askedStep(noEggs, index)), [1, 2, undefined, 4, 5, 6], 'Ask Chef is asked about the right step');
assert.deepEqual(noEggs.removed.map((scene) => scene.id), ['cut-guanciale', 'mix-eggs']);
assert.match(noEggs.steps[1].instruction, /^1\. Drop them into the pan.*\n2\. Cook slowly/, 'the lines of the cutting are gone');
const lean = stationOf(noEggs);
for (const step of lean.steps.filter((item) => !item.added)) assert.equal(stepText(noEggs, step), stepText(carbonara, STATIONS[0].steps.find((item) => item.id === step.id)), step.id);
assert.deepEqual(engine.stepStart(lean, lean.steps.length).objects, engine.stepStart(STATIONS[0], STATIONS[0].steps.length).objects, 'the counter ends the same');
assert.deepEqual(engine.sampleStation(lean, 1, 0).objects, engine.sampleStation(STATIONS[0], 2, 0).objects, 'the guanciale is cut when he crisps it');
assert.deepEqual(engine.exploreState(stationOf(without(carbonara, ['prepare', 'cut-guanciale']))).objects, engine.exploreState(STATIONS[0]).objects);
const onlyCut = without(carbonara, ['crisp-guanciale']);
assert.equal(onlyCut.steps[1].title, 'Cut the guanciale');
assert.equal(onlyCut.steps[1].instruction.split('\n').length, 3);
assert.deepEqual(voice.scenesOfStep(without(carbonara, ['serve']), 4), ['emulsify', 'conclusion'], 'the goodbye moves to the new last step');
const paragraph = { ...carbonara, steps: carbonara.steps.map((step) => ({ ...step, instruction: step.instruction.replaceAll('\n', ' ') })) };
assert.equal(without(paragraph, ['cut-guanciale']).steps[1].instruction, paragraph.steps[1].instruction, 'one paragraph stays whole');
assert.equal(without(carbonara, cooking.map((scene) => scene.id)).steps.length, carbonara.steps.length, 'never a recipe without steps');
const twice = { ...recipes[0], id: 'twice', steps: ['Rest', 'Knead', 'Rest'].map((title) => ({ title, instruction: title })) };
assert.deepEqual(voice.cookingScenes(without(twice, ['rest'])).map((scene) => scene.id), ['knead', 'rest-2'], 'the second rest keeps its own recording');

// --- tips and encouragements added in the studio
const tips = voice.ownTips([
  { sceneId: 'encouragement-own-b', title: 'Forza' }, { sceneId: 'tip-1', title: 'not his own' }, { sceneId: 'tip-own-c', title: 'Second' },
  { sceneId: 'tip-own-a', title: 'First' }, { sceneId: 'tip-own-a', title: 'another language' },
]);
assert.deepEqual(tips.map(({ id, type, title }) => [id, type, title]), [['tip-own-a', 'cooking_tip', 'First'], ['encouragement-own-b', 'encouragement', 'Forza'], ['tip-own-c', 'cooking_tip', 'Second']]);
assert.deepEqual([0, 1, 2, 3, 4].map((count) => voice.cheerAt(count, tips)), ['encouragement-1', 'encouragement-2', 'encouragement-3', 'encouragement-own-b', 'encouragement-1']);
assert.equal(voice.cheerAt(3, []), 'encouragement-1', 'without his own, as before');
for (const scene of tips) assert.equal(voice.starterScript(carbonara, scene, 'it').text, '');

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
assert.equal(analyse(make(0.01), rate).edits.gain, 8, 'an iPhone that records far too quietly is turned up as far as the server allows');
assert.match(analyse(make(1.8), rate).warnings.join(), /distorted/);
assert.match(analyse(make(0.1, 0.06), rate).warnings.join(), /noise/);
assert.match(analyse(new Float32Array(rate), rate).warnings.join(), /almost nothing/);
assert.ok(analyse(new Float32Array(rate), rate).silent, 'a blocked microphone');
assert.ok(!quiet.silent && !analyse(make(0, 0.001), rate).silent, 'a whisper or an empty room is not a blocked microphone');

// --- lips: a buzz shaped like each vowel gives that vowel's mouth, and hiss or silence closes it
const { mouthTrack, mouthAt, saidBy } = await import('../src/voice/mouth.ts');
const vowel = (...peaks) => {
  let sound = Float32Array.from({ length: rate }, (_, i) => (i % Math.round(rate / 120) === 0 ? 1 : 0));
  for (const hz of peaks) {
    const pull = Math.exp((-Math.PI * 90) / rate);
    const turn = 2 * pull * Math.cos((2 * Math.PI * hz) / rate);
    let [one, two] = [0, 0];
    sound = sound.map((value) => {
      const next = value + turn * one - pull * pull * two;
      [two, one] = [one, next];
      return next;
    });
  }
  const top = sound.reduce((most, value) => Math.max(most, Math.abs(value)), 0);
  return sound.map((value) => (value / top) * 0.4);
};
const middle = (sound) => mouthAt(mouthTrack(sound, rate), 0.5);
const [ah, oh, ee] = [middle(vowel(750, 1250, 2600)), middle(vowel(420, 800, 2500)), middle(vowel(300, 2250, 2950))];
assert.ok(ah.open > 0.7 && ah.open > oh.open && ah.open > ee.open, JSON.stringify({ ah, oh, ee }));
assert.ok(oh.round > 0.5 && ah.round < 0.2 && ee.round < 0.1, JSON.stringify({ ah, oh, ee }));
assert.ok(ee.wide > 0.5 && ah.wide < 0.2 && oh.wide < 0.1, JSON.stringify({ ah, oh, ee }));
const hiss = middle(Float32Array.from({ length: rate }, (_, i) => (i % 2 ? 0.2 : -0.2)));
assert.ok(hiss.open < 0.2, 'teeth together on "s"');
assert.deepEqual(middle(new Float32Array(rate)), { open: 0, round: 0, wide: 0 });
// A pause does not move his hands on: 1 s of voice, 2 s of nothing, 1 s of voice.
const paused = mouthTrack(Float32Array.from([...vowel(750, 1250), ...new Float32Array(rate * 2), ...vowel(750, 1250)]), rate);
assert.ok(Math.abs(saidBy(paused, 0, 4, 1.2) - 0.5) < 0.05 && Math.abs(saidBy(paused, 0, 4, 2.9) - 0.5) < 0.05);

// --- hands: they follow the words, in the order he says them
const { cuesOf, moveAt } = await import('../src/voice/cues.ts');
const moves = (text) => cuesOf(text).map((cue) => cue.move);
assert.deepEqual(moves('Now cut the guanciale into strips, and cook it in the pan.'), ['chop', 'stir']);
assert.deepEqual(moves('Mix the eggs. Add the pecorino and a little pasta water, and toss.'), ['mix', 'sprinkle', 'pour', 'toss']);
assert.deepEqual(moves('Taglia il guanciale. Mescola le uova, poi aggiungi il pecorino.'), ['chop', 'mix', 'sprinkle']);
assert.deepEqual(moves(''), []);
const steps = cuesOf('Cut the guanciale. Cook it in the pan. Mamma mia!');
assert.deepEqual([moveAt(steps, 0), moveAt(steps, 0.5), moveAt(steps, 1), moveAt(steps, null), moveAt([], null), moveAt([], 0)], ['chop', 'stir', 'kiss', 'stir', 'idle', 'talk']);
// Every movement a script can ask for is in his 3D file.
const glb = readFileSync(new URL('../assets/models/chef/luca-speaking.glb', import.meta.url));
const clips = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString()).animations.map((clip) => clip.name);
for (const lines of Object.values(CARBONARA)) for (const move of [...moves(lines.en), ...moves(lines.it), 'idle']) assert.ok(clips.includes(move), move);

console.log(`ok: ${recipes.length} recipes, ${recipes.reduce((sum, recipe) => sum + voice.coreScenes(recipe).length, 0)} scenes to record, scripts, priority, sound analysis, lips, movements`);
