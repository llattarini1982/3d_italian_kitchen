// Self-check for the WebAR station, animation engine and voice commands. Run: node scripts/check-webar.mjs
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';

import './node-metro.mjs';

const { ASSETS, ASSET_STATES } = await import('../src/webar/assets.ts');
const engine = await import('../src/webar/engine.ts');
const { interpret } = await import('../src/webar/assistant.ts');
const { STATIONS, findStation, stepText } = await import('../src/webar/stations.ts');
const recipes = JSON.parse(readFileSync(new URL('../src/data/recipes.json', import.meta.url), 'utf8'));

// --- files behind the registry
let bytes = 0;
for (const asset of Object.values(ASSETS)) {
  const file = `public${asset.glb}`;
  assert.ok(existsSync(file), `missing ${file}`);
  assert.equal(readFileSync(file).toString('latin1', 0, 4), 'glTF', `${file} is not a GLB`);
  assert.ok(existsSync(`public${asset.thumbnail}`), `missing thumbnail of ${asset.id}`);
  assert.ok(asset.size.every((n) => n > 0 && n < 2), `${asset.id} has an implausible size ${asset.size}`);
  bytes += statSync(file).size;
}
for (const states of Object.values(ASSET_STATES)) for (const id of states) assert.ok(ASSETS[id], id);

// --- stations
for (const station of STATIONS) {
  const recipe = recipes.find((item) => item.id === station.recipeId);
  assert.deepEqual(engine.stationProblems(station, new Set(Object.keys(ASSETS)), 
    // What is only served beside the dish, like the wine, needs no 3D model.
    recipe.ingredients.filter((i) => i.amount !== 'to serve').map((i) => i.name), recipe.steps.length), []);

  // Every step begins exactly where the one before it ended: no jumps when pressing Next.
  station.steps.forEach((step, index) => {
    const end = engine.sampleStation(station, index, step.duration + 1);
    const next = engine.stepStart(station, index + 1).objects;
    for (const id of Object.keys(next)) {
      for (const key of ['position', 'rotation', 'scale']) {
        next[id][key].forEach((value, axis) => assert.ok(Math.abs(value - end.objects[id][key][axis]) < 1e-6, `${step.id}: ${id} ${key} jumps`));
      }
      assert.ok(Math.abs(next[id].presence - end.objects[id].presence) < 1e-6, `${step.id}: ${id} presence jumps`);
    }
    // Nothing flies off, sinks through the counter or teleports inside a step.
    let before = engine.sampleStation(station, index, 0);
    for (let t = 1 / 30; t <= step.duration; t += 1 / 30) {
      const now = engine.sampleStation(station, index, t);
      for (const [id, object] of Object.entries(now.objects)) {
        assert.ok(object.position.every(Number.isFinite) && object.presence >= 0 && object.presence <= 1, `${step.id}: ${id} at ${t}`);
        if (object.presence < 0.05 || before.objects[id].presence < 0.05) continue;
        const moved = Math.hypot(...object.position.map((v, axis) => v - before.objects[id].position[axis]));
        assert.ok(moved < 0.075, `${step.id}: ${id} moves ${moved.toFixed(3)} m in one frame at ${t.toFixed(2)}s`);
        assert.ok(object.position[1] > -0.001 && object.position[1] < 0.6, `${step.id}: ${id} height ${object.position[1]}`);
      }
      before = now;
    }
  });
  const served = engine.stepStart(station, station.steps.length).objects;
  assert.equal(served.carbonara.presence, 1);
  for (const gone of ['pasta', 'egg-mix', 'guanciale-crispy', 'guanciale', 'spaghetti']) assert.equal(served[gone].presence, 0, `${gone} is left over`);

  const { tasks } = station.practice;
  tasks.forEach((task, index) => {
    const ready = engine.samplePractice(station, index, Infinity).objects;
    assert.ok(ready[task.item].presence > 0.9, `practice: ${task.item} is not on the counter for "${task.prompt}"`);
    assert.ok(ready[task.target].presence > 0.9, `practice: ${task.target} is missing`);
  });
  assert.equal(engine.samplePractice(station, tasks.length, Infinity).objects.carbonara.presence, 1);
}

// --- voice commands, using the exact phrases from the brief
const station = findStation('carbonara');
const recipe = recipes.find((item) => item.id === station.recipeId);
const context = { recipe, station, step: 1, servings: 4, playing: true, timers: [] };
const ask = (text, extra) => interpret(text, { ...context, ...extra });
assert.deepEqual(ask('Luca, what is the next step?').action, { type: 'step', step: 2 });
assert.deepEqual(ask('Show me how to cut guanciale.').action, { type: 'step', step: 1 });
assert.deepEqual(ask('Repeat the last instruction.').action, { type: 'replay' });
assert.match(ask('How much cheese do I need?').reply, /Pecorino Romano, 80 g/);
assert.match(ask('How much cheese do I need?', { servings: 2 }).reply, /for 2 people.*40 g/i);
assert.match(ask('Can I replace guanciale?').reply, /pancetta/i);
assert.deepEqual(ask('Show me the ingredients.').action, { type: 'ingredients' });
assert.deepEqual(ask('Start a timer for 8 minutes.').action, { type: 'timer', minutes: 8 });
assert.deepEqual(ask('Set a timer for ten minutes').action, { type: 'timer', minutes: 10 });
assert.deepEqual(ask('Change servings to four.').action, { type: 'servings', servings: 4 });
assert.deepEqual(ask('cook for 6 people').action, { type: 'servings', servings: 6 });
assert.equal(ask('change servings to 90').action, undefined);
assert.deepEqual(ask('Show me how to emulsify the sauce.').action, { type: 'step', step: 5 });
assert.deepEqual(ask('how do I whisk the eggs').action, { type: 'step', step: 3 });
assert.match(ask('How many eggs?').reply, /Egg yolks, 1; Whole egg, 3/);
assert.match(ask('How many eggs?', { servings: 2 }).reply, /Egg yolks, 1; Whole egg, 1/);
assert.match(ask('next', { step: 6 }).reply, /last step/i);
assert.equal(ask('When is the pasta al dente?'), null); // goes to Ask the Chef
assert.equal(stepText(recipe, station.steps[1]).split('\n').length, 3);
assert.match(stepText(recipe, station.steps[2]), /^Drop them into the pan/);

// --- what a phone downloads
const first = engine.firstSteps(station);
const sizeOf = (step) => {
  const ids = new Set(station.objects.filter((o) => first[o.id] <= step).map((o) => o.asset));
  ids.add('counter-top');
  return [...ids].reduce((sum, id) => sum + statSync(`public${ASSETS[id].glb}`).size, 0);
};
const initial = sizeOf(0);
assert.ok(initial < 10e6, 'first step downloads more than 10 MB of models');
// --- files for the phones' own AR viewers (limits: developers.google.com/ar/develop/scene-viewer)
for (const asset of Object.values(ASSETS)) assert.ok(existsSync(`public${asset.usdz}`), `missing USDZ of ${asset.id}`);
for (const station of STATIONS) {
  const usdz = readFileSync(`public/webar-assets/ar/${station.slug}.usdz`);
  // Quick Look reads the zip in place, so nothing in it may be compressed and the scene must come first.
  assert.equal(usdz.readUInt16LE(8), 0, 'USDZ must be stored, not compressed');
  assert.match(usdz.subarray(30, 30 + usdz.readUInt16LE(26)).toString(), /\.usdc$/);
  const glb = readFileSync(`public/webar-assets/ar/${station.slug}.glb`);
  const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString());
  const seconds = station.steps.reduce((sum, step) => sum + step.duration, 0);
  const triangles = json.nodes.reduce((sum, node) => sum + (json.meshes[node.mesh]?.primitives ?? []).reduce((n, p) => n + json.accessors[p.indices].count / 3, 0), 0);
  assert.ok(glb.length < 10e6 && usdz.length < 10e6, 'AR files stay under 10 MB');
  assert.ok(triangles < 100000, `${triangles} triangles`);
  assert.ok(json.materials.length <= 10, `${json.materials.length} materials`);
  assert.equal(json.animations.length, 1);
  const end = Math.max(...json.animations[0].samplers.map((sampler) => json.accessors[sampler.input].max[0]));
  assert.ok(Math.abs(end - seconds) < 0.5, `the AR animation lasts ${end} s, the recipe ${seconds} s: run export-timeline and build_station again`);
  const used = (json.extensionsRequired ?? []).join();
  assert.equal(used, '', `Scene Viewer cannot read ${used}`);
  assert.ok(!json.meshes.some((mesh) => mesh.primitives.some((p) => p.targets || p.attributes.COLOR_0)));
}

console.log(`ok: ${Object.keys(ASSETS).length} assets (${(bytes / 1e6).toFixed(2)} MB), ${station.steps.length} steps, ${station.practice.tasks.length} practice tasks`);
console.log(`models downloaded to begin: ${(initial / 1e6).toFixed(2)} MB; whole recipe: ${(sizeOf(99) / 1e6).toFixed(2)} MB; files on disk: ${readdirSync('public/webar-assets', { recursive: true }).length}`);
