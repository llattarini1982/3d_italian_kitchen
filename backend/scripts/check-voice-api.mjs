// Tests the Chef Studio API: the real handlers over a real, temporary Postgres. Run from backend/: npm test
import assert from 'node:assert/strict';

import { start } from './dev.mjs';

const { url, close, db } = await start({ port: 0, password: 'a-long-test-password' });
let token = '';
const call = async (path, { method = 'GET', body, as = token, headers = {} } = {}) => {
  const form = body instanceof FormData;
  const response = await fetch(url + path, {
    method,
    headers: { ...(as && { Authorization: `Bearer ${as}` }), ...(body && !form && { 'Content-Type': 'application/json' }), ...headers },
    body: form ? body : body && JSON.stringify(body),
  });
  return { status: response.status, headers: response.headers, json: response.headers.get('content-type')?.includes('json') ? await response.json() : null, response };
};
const act = (body, as) => call('/api/studio', { method: 'POST', body, as });
const m4a = (fill, size = 2000) => { const b = new Uint8Array(size).fill(fill); b.set([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70]); return b; };
const upload = (bytes, meta = {}, as) => {
  const form = new FormData();
  form.set('meta', JSON.stringify({ recipeId: 'spaghetti-alla-carbonara', sceneId: 'emulsify', language: 'en', type: 'cooking_step', title: 'Emulsify', script: 'Now comes the magic!', duration: 8, edits: null, ...meta }));
  form.set('audio', new Blob([bytes], { type: 'audio/mp4' }), 'take.m4a');
  return call('/api/studio', { method: 'POST', body: form, as });
};
const manifest = async (query = '', as = '') => (await call(`/api/voice?recipe=spaghetti-alla-carbonara${query}`, { as })).json;
const versions = (state, scene = 'emulsify', language = 'en') => state.recordings.filter((r) => r.sceneId === scene && r.language === language);

// --- signing in
assert.equal((await act({ action: 'login', password: 'wrong' }, '')).status, 401);
token = (await act({ action: 'login', password: 'a-long-test-password' }, '')).json.token;
assert.ok(token);

// --- nobody else gets in
const forged = `${Date.now() + 1e9}.${'A'.repeat(43)}`;
const expired = `1000.${token.split('.')[1]}`;
for (const bad of ['', forged, expired, token.slice(0, -2)]) {
  assert.equal((await call('/api/studio', { as: bad })).status, 401);
  assert.equal((await upload(m4a(1), {}, bad)).status, 401);
  for (const action of ['script', 'title', 'step-add', 'step-edit', 'step-remove', 'scene-remove', 'scene-restore', 'tip-add', 'tip-edit', 'tip-remove', 'recipe-save', 'recipe-publish', 'recipe-remove', 'publish', 'delete', 'restore', 'edit', 'ready', 'unpublish']) assert.equal((await act({ action, id: crypto.randomUUID(), ids: [] }, bad)).status, 401, action);
  assert.equal((await call('/api/voice?recipe=spaghetti-alla-carbonara&preview=1', { as: bad })).status, 401);
}

// --- what may be uploaded
assert.equal((await upload(new TextEncoder().encode('<script>alert(1)</script>'))).status, 415);
assert.equal((await upload(m4a(1, 4_010_000))).status, 413);
assert.equal((await upload(m4a(1), { recipeId: '../../etc' })).status, 400);
assert.equal((await upload(m4a(1), { language: 'xx' })).status, 400);
assert.equal((await upload(m4a(1), { edits: { start: 5, end: 2, gain: 1, clean: true } })).status, 400);
assert.equal((await call('/api/studio')).json.recordings.length, 0, 'a refused upload leaves nothing behind');
assert.equal((await db.query('select count(*)::int as n from voice_files')).rows[0].n, 0);

// --- a draft is private
let state = (await upload(m4a(1))).json;
const [first] = versions(state);
assert.equal(first.status, 'draft');
assert.equal(first.version, 1);
assert.match(first.path, /^voice-recordings\/spaghetti-alla-carbonara\/en\/emulsify\/\d{14}-[0-9a-f]{8}\.m4a$/);
const audio = (path, options) => call(`/api/voice-audio?path=${encodeURIComponent(path)}`, options);
assert.equal((await audio(first.path, { as: '' })).status, 404);
assert.match((await audio(first.path)).headers.get('cache-control'), /no-store/);
assert.deepEqual((await manifest()).takes, []);
assert.equal((await manifest('&preview=1', token)).takes.length, 1);

// --- publishing
state = (await act({ action: 'publish', ids: [first.id] })).json;
assert.equal(versions(state)[0].status, 'published');
assert.equal((await manifest()).takes[0].path, first.path);
const heard = await audio(first.path, { as: '' });
assert.equal(heard.headers.get('content-type'), 'audio/mp4');
assert.deepEqual(new Uint8Array(await heard.response.arrayBuffer()), m4a(1), 'the file comes back byte for byte');
const piece = await audio(first.path, { as: '', headers: { Range: 'bytes=10-19' } });
assert.equal(piece.status, 206);
assert.equal(piece.headers.get('content-range'), 'bytes 10-19/2000');
assert.equal((await piece.response.arrayBuffer()).byteLength, 10);

// --- a new draft never replaces the live one until it is published
state = (await upload(m4a(2), { ready: true })).json;
const [second] = versions(state);
assert.deepEqual([second.version, second.status, second.active], [2, 'ready', true]);
assert.equal((await manifest()).takes[0].path, first.path);
state = (await act({ action: 'publish', ids: [second.id] })).json;
assert.deepEqual(versions(state).map((r) => r.status), ['published', 'archived']);
assert.deepEqual((await manifest()).takes.map((t) => t.path), [second.path]);
assert.equal((await audio(first.path, { as: '' })).status, 404, 'an archived recording is private again');

// --- history and restore
state = (await act({ action: 'restore', id: first.id })).json;
assert.equal(versions(state).find((r) => r.active).id, first.id);
assert.equal((await manifest()).takes[0].path, second.path, 'restoring does not publish');
state = (await act({ action: 'publish', ids: [first.id] })).json;
assert.equal((await manifest()).takes[0].path, first.path);

// --- trimming a live recording makes a draft of the same file
const edits = { start: 0.4, end: 7.5, gain: 1.6, clean: true };
state = (await act({ action: 'edit', id: first.id, edits })).json;
const [third] = versions(state);
assert.deepEqual([third.version, third.status, third.path, third.edits], [3, 'draft', first.path, edits]);
assert.equal((await manifest()).takes[0].edits, null);

// --- deleting
assert.equal((await act({ action: 'delete', id: first.id })).status, 409, 'a live recording cannot be deleted');
state = (await act({ action: 'delete', id: third.id })).json;
assert.equal(versions(state).find((r) => r.active).id, first.id, 'the live version is worked on again');
assert.equal((await audio(first.path, { as: '' })).status, 200, 'the shared file stays');
state = (await act({ action: 'delete', id: second.id })).json;
assert.equal(state.storageBytes, 2000);
await act({ action: 'unpublish', id: first.id });
assert.deepEqual((await manifest()).takes, []);

// --- languages are separate, and several can be published at once
state = (await upload(m4a(3), { language: 'it' })).json;
state = (await upload(m4a(4), { sceneId: 'serve' })).json;
const all = state.recordings.filter((r) => r.active).map((r) => r.id);
assert.equal(all.length, 3);
await act({ action: 'publish', ids: all });
assert.deepEqual((await manifest()).takes.map((t) => `${t.sceneId}:${t.language}`).sort(), ['emulsify:en', 'emulsify:it', 'serve:en']);

// --- scripts
await act({ action: 'script', recipeId: 'tiramisu', sceneId: 'welcome', language: 'it', script: "L'uovo; è pronto" });
state = (await act({ action: 'script', recipeId: 'tiramisu', sceneId: 'welcome', language: 'it', script: "L'uovo; è freddo" })).json;
assert.deepEqual(state.scripts.map((s) => s.script), ["L'uovo; è freddo"]);

// --- renaming a step
const name = (title, extra) => act({ action: 'title', recipeId: 'tiramisu', sceneId: 'rest', language: 'en', title, ...extra });
await name('Rest');
assert.deepEqual((await name("  Let it rest; don't touch  ")).json.titles, [{ recipeId: 'tiramisu', sceneId: 'rest', language: 'en', title: "Let it rest; don't touch" }]);
assert.equal((await name('x'.repeat(81))).status, 400);
assert.equal((await name('Rest', { sceneId: '../x' })).status, 400);
assert.deepEqual((await name(' ')).json.titles, [], 'an empty name brings the old one back');

// --- steps of his own: hidden until a recording of them is live
const recipeSteps = async (query = '', as = '') => (await call(`/api/recipes${query}`, { as })).json.steps;
const own = { action: 'step-add', recipeId: 'spaghetti-alla-carbonara', after: 'mix-eggs', title: ' Toast the pepper ', instruction: "Warm it; don't burn it." };
const [toast] = (await act(own)).json.steps;
assert.deepEqual(toast, { id: toast.id, recipeId: own.recipeId, after: 'mix-eggs', title: 'Toast the pepper', instruction: "Warm it; don't burn it." });
assert.match(toast.id, /^step-[0-9a-f-]{13}$/);
assert.equal((await act({ ...own, instruction: ' ' })).status, 400);
assert.equal((await act({ ...own, after: '../x' })).status, 400);
await act({ ...own, after: toast.id, title: 'Smell it' });
assert.deepEqual((await recipeSteps()).map((s) => [s.after, s.title, s.instruction]), [['mix-eggs', null, null], [toast.id, null, null]], 'visitors only learn that a place is taken');
assert.equal((await call('/api/recipes?preview=1', { as: '' })).status, 401);
assert.deepEqual((await recipeSteps('?preview=1', token)).map((s) => s.title), ['Toast the pepper', 'Smell it']);
state = (await upload(m4a(7), { sceneId: toast.id })).json;
const [toastTake] = versions(state, toast.id);
await act({ action: 'publish', ids: [toastTake.id] });
await act({ action: 'step-edit', id: toast.id, title: 'Toast the black pepper', instruction: 'Warm it.' });
assert.deepEqual((await recipeSteps()).map((s) => s.title), ['Toast the black pepper', null]);
assert.equal((await act({ action: 'step-remove', id: toast.id })).status, 409, 'a live step cannot be deleted');
await act({ action: 'unpublish', id: toastTake.id });
assert.deepEqual((await recipeSteps()).map((s) => s.title), [null, null], 'offline hides it again');
const filesBefore = (await db.query('select count(*)::int as n from voice_files')).rows[0].n;
state = (await act({ action: 'step-remove', id: toast.id })).json;
assert.deepEqual(state.steps.map((s) => s.title), [null, 'Smell it'], 'its place stays for the step after it');
assert.equal(versions(state, toast.id).length, 0);
assert.equal((await db.query('select count(*)::int as n from voice_files')).rows[0].n, filesBefore - 1, 'only its own sound is deleted');
assert.equal((await act({ action: 'step-remove', id: 'serve' })).status, 409);
assert.equal((await act({ action: 'step-remove', id: 'welcome' })).status, 404, 'steps of the recipe itself cannot be deleted');
assert.equal((await act({ action: 'step-edit', id: toast.id, title: 'x', instruction: 'x' })).status, 404);

// --- steps that come with the recipe: taken out for everybody, recordings kept, and brought back
const scene = { recipeId: 'spaghetti-alla-carbonara', sceneId: 'mix-eggs' };
const takenOut = async () => (await call('/api/recipes', { as: '' })).json.removed;
const recordingsBefore = (await db.query('select count(*)::int as n from voice_recordings')).rows[0].n;
assert.deepEqual(await takenOut(), []);
assert.deepEqual((await act({ action: 'scene-remove', ...scene })).json.removed, [scene]);
assert.equal((await act({ action: 'scene-remove', ...scene })).json.removed.length, 1, 'twice is once');
assert.deepEqual(await takenOut(), [scene]);
assert.equal((await db.query('select count(*)::int as n from voice_recordings')).rows[0].n, recordingsBefore);
for (const bad of [{ sceneId: '../x' }, { recipeId: 'own-cake' }, { sceneId: toast.id }]) assert.equal((await act({ action: 'scene-remove', ...scene, ...bad })).status, 400, JSON.stringify(bad));
assert.deepEqual((await act({ action: 'scene-restore', ...scene })).json.removed, []);
assert.deepEqual(await takenOut(), []);

// --- tips and encouragements of his own
const R = 'spaghetti-alla-carbonara';
const tip = { action: 'tip-add', recipeId: R, kind: 'tip', language: 'en', title: ' Salt last ', script: "Taste first; don't rush." };
state = (await act(tip)).json;
const tipId = state.titles.find((t) => t.title === 'Salt last').sceneId;
assert.match(tipId, /^tip-own-[0-9a-z]{12}$/);
assert.equal(state.scripts.find((s) => s.sceneId === tipId).script, "Taste first; don't rush.");
for (const bad of [{ title: ' ' }, { script: '' }, { kind: 'welcome' }, { language: 'xx' }, { recipeId: '../x' }, { title: 'x'.repeat(81) }]) assert.equal((await act({ ...tip, ...bad })).status, 400, JSON.stringify(bad));
state = (await act({ ...tip, action: 'tip-edit', sceneId: tipId, language: 'it', title: 'Il sale alla fine', script: 'Assaggiate.' })).json;
assert.deepEqual(state.titles.filter((t) => t.sceneId === tipId).map((t) => t.title).sort(), ['Il sale alla fine', 'Salt last'], 'each language has its own name');
state = (await upload(m4a(8), { sceneId: tipId, type: 'cooking_tip', title: 'Old name' })).json;
const [tipTake] = versions(state, tipId);
const heardTip = async () => (await call(`/api/voice?recipe=${R}`, { as: '' })).json.takes.find((t) => t.sceneId === tipId);
assert.equal(await heardTip(), undefined, 'visitors do not get it before it is published');
await act({ action: 'publish', ids: [tipTake.id] });
assert.equal((await heardTip()).title, 'Salt last', 'with its name of today');
assert.equal((await act({ action: 'tip-remove', recipeId: R, sceneId: tipId })).status, 409, 'a live tip cannot be deleted');
await act({ action: 'unpublish', id: tipTake.id });
const others = state.recordings.length - 1;
const filesNow = (await db.query('select count(*)::int as n from voice_files')).rows[0].n;
state = (await act({ action: 'tip-remove', recipeId: R, sceneId: tipId })).json;
assert.ok(!JSON.stringify(state).includes(tipId), 'nothing of it is left');
assert.equal(state.recordings.length, others, 'and nothing else is gone');
assert.equal((await db.query('select count(*)::int as n from voice_files')).rows[0].n, filesNow - 1);
assert.equal((await act({ ...tip, action: 'tip-edit', sceneId: tipId })).status, 404, 'an old page cannot bring it back');
for (const sceneId of ['tip-1', 'encouragement-1', 'serve']) assert.equal((await act({ action: 'tip-remove', recipeId: R, sceneId })).status, 400, sceneId);

// --- recipes of his own: private until he publishes them
const listed = async (query = '', as = '') => (await call(`/api/recipes${query}`, { as })).json.recipes;
const cake = { name: " Nonna's cake; the good one ", description: 'Soft.', category: 'Dolci', difficulty: 'Easy', timeMinutes: 40, servings: 6, regionId: 'liguria', regionName: 'Liguria', ingredients: [{ name: 'Flour', amount: '300 g', chefTip: '' }], steps: [{ id: 'step-a', title: 'Mix', instruction: 'Mix it.' }, { id: 'step-b', title: 'Bake', instruction: 'Bake it.', timerMinutes: 30 }], notes: ['Let it cool.'], evil: 1 };
const cakeId = 'own-0a1b2c3d-4e5f';
const save = (change = {}, extra = {}) => act({ action: 'recipe-save', id: cakeId, recipe: { ...cake, ...change }, ...extra });
const jpeg = (fill) => { const b = Buffer.alloc(900, fill); b.set([0xff, 0xd8, 0xff]); return b; };
const dataUrl = (bytes) => `data:image/jpeg;base64,${bytes.toString('base64')}`;
for (const bad of [{ name: ' ' }, { name: 'x'.repeat(81) }, { category: 'Fish' }, { timeMinutes: 1.5 }, { servings: 0 }, { regionId: '../x' }, { ingredients: [] }, { ingredients: [{ name: 'Salt', amount: '' }] }, { ingredients: [{ name: 'Salt', amount: '1' }, { name: 'salt ', amount: '2' }] }, { steps: [] }, { steps: [{ ...cake.steps[0], timerMinutes: 0 }] }, { steps: [cake.steps[0], cake.steps[0]] }, { steps: [{ ...cake.steps[0], id: 'welcome' }] }, { notes: [''] }]) assert.equal((await save(bad)).status, 400, JSON.stringify(bad));
assert.equal((await save({}, { id: 'spaghetti-alla-carbonara' })).status, 400, 'the recipes of the app are out of reach');
assert.equal((await save({}, { photo: dataUrl(Buffer.from('<svg onload=alert(1)>')) })).status, 400);
assert.equal((await call('/api/studio')).json.recipes.length, 0, 'a refused recipe leaves nothing behind');
state = (await save()).json;
assert.deepEqual(state.recipes, [{ ...cake, evil: undefined, id: cakeId, name: "Nonna's cake; the good one", ingredients: [{ name: 'Flour', amount: '300 g' }], draft: true }].map(({ evil, ...rest }) => rest));
assert.deepEqual(await listed(), [], 'visitors do not get a draft');
assert.equal((await listed('?preview=1', token))[0].draft, true);
assert.equal((await act({ action: 'recipe-publish', id: cakeId, published: true })).status, 409, 'not without a photo');
const beforePhoto = state.storageBytes;
state = (await save({}, { photo: dataUrl(jpeg(1)) })).json;
assert.equal(state.storageBytes, beforePhoto + 900);
const [{ imageUrl }] = state.recipes;
const picture = await call(imageUrl, { as: '' });
assert.equal(picture.headers.get('content-type'), 'image/jpeg');
assert.deepEqual(Buffer.from(await picture.response.arrayBuffer()), jpeg(1));
assert.equal((await call(`/api/recipe-photo?id=${crypto.randomUUID()}`)).status, 404);
assert.equal((await call("/api/recipe-photo?id=x'")).status, 404);
await act({ action: 'recipe-publish', id: cakeId, published: true });
const [shown] = await listed();
assert.deepEqual([shown.id, shown.imageUrl, 'draft' in shown], [cakeId, imageUrl, false]);
assert.equal((await act({ action: 'recipe-remove', id: cakeId })).status, 409, 'a live recipe cannot be deleted');
await upload(m4a(9), { recipeId: cakeId, sceneId: 'step-a' });
await upload(m4a(9), { recipeId: cakeId, sceneId: 'step-b' });
state = (await save({ name: 'Cake', steps: [cake.steps[1]] })).json;
assert.deepEqual([state.recipes[0].name, state.recipes[0].imageUrl], ['Cake', imageUrl], 'a change without a photo keeps the photo');
assert.equal((await listed())[0].name, 'Cake', 'and is live at once');
assert.deepEqual(state.recordings.filter((r) => r.recipeId === cakeId).map((r) => r.sceneId), ['step-b'], 'a removed step takes its recording with it');
assert.notEqual((await save({}, { photo: dataUrl(jpeg(2)) })).json.recipes[0].imageUrl, imageUrl, 'a new photo has a new address');
await act({ action: 'recipe-publish', id: cakeId, published: false });
assert.deepEqual(await listed(), []);
const rest = state.recordings.length - 1;
state = (await act({ action: 'recipe-remove', id: cakeId })).json;
assert.ok(!JSON.stringify(state).includes(cakeId), 'nothing of it is left');
assert.equal(state.recordings.length, rest, 'and nothing else is gone');
assert.equal((await db.query("select count(*)::int as n from voice_files where path like '%own-%'")).rows[0].n, 0);
assert.equal((await act({ action: 'recipe-remove', id: 'spaghetti-alla-carbonara' })).status, 404);

// --- guessing the password is slow
let last = 0;
for (let i = 0; i < 6; i += 1) last = (await act({ action: 'login', password: 'guess' }, '')).status;
assert.equal(last, 429);

await close();
console.log('ok: sign-in, privacy, uploads, versions, publishing, trimming, deleting, languages, renaming, own steps, removed steps, own tips, own recipes');
