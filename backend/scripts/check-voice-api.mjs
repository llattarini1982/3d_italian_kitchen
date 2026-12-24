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
  for (const action of ['script', 'title', 'publish', 'delete', 'restore', 'edit', 'ready', 'unpublish']) assert.equal((await act({ action, id: crypto.randomUUID(), ids: [] }, bad)).status, 401, action);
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

// --- guessing the password is slow
let last = 0;
for (let i = 0; i < 6; i += 1) last = (await act({ action: 'login', password: 'guess' }, '')).status;
assert.equal(last, 429);

await close();
console.log('ok: sign-in, privacy, uploads, versions, publishing, trimming, deleting, languages, renaming');
