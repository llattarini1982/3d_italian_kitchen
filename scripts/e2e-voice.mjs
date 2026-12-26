// Chef Studio and Luca's recordings in a real Chrome, with Chrome's pretend microphone (it beeps) and a real, temporary database.
// Needs Google Chrome and a build that talks to the local backend:
//   EXPO_PUBLIC_API_URL=http://localhost:3001 npx expo export --platform web --output-dir .webar-build/studio-dist
// When something else uses port 3001, build for another port and folder, and set API_PORT and DIST to them.
//   node scripts/e2e-voice.mjs            (add test names, e.g. "record webar", to run only those)
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';

import { chromium } from 'playwright-core';

import { start } from '../backend/scripts/dev.mjs';

const DIST = process.env.DIST ?? '.webar-build/studio-dist';
const SHOTS = '.webar-build/studio-shots';
const PASSWORD = 'a-long-test-password';
const RECIPE = 'spaghetti-alla-carbonara';
const STEPS = ['prepare', 'cut-guanciale', 'crisp-guanciale', 'mix-eggs', 'cook-pasta', 'emulsify', 'serve'];
mkdirSync(SHOTS, { recursive: true });

// ---------------------------------------------------------------- servers
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.glb': 'model/gltf-binary', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.mp4': 'video/mp4', '.ttf': 'font/ttf' };
const site = createServer((request, response) => {
  let path = join(DIST, decodeURIComponent(new URL(request.url, 'http://x').pathname));
  if (!existsSync(path) || statSync(path).isDirectory()) path = join(DIST, 'index.html');
  const { size } = statSync(path);
  const type = TYPES[extname(path)] ?? 'application/octet-stream';
  const range = /bytes=(\d+)-(\d*)/.exec(request.headers.range ?? '');
  const from = range ? Number(range[1]) : 0;
  const to = range?.[2] ? Number(range[2]) : size - 1;
  response.writeHead(range ? 206 : 200, { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Length': to - from + 1, ...(range && { 'Content-Range': `bytes ${from}-${to}/${size}` }) });
  createReadStream(path, { start: from, end: to }).pipe(response);
});
await new Promise((resolve) => site.listen(0, resolve));
const WEB = `http://localhost:${site.address().port}`;
const backend = await start({ port: Number(process.env.API_PORT) || 3001, password: PASSWORD });
const API = `${backend.url}/api/studio`;
const post = async (body) => {
  const form = body instanceof FormData;
  const answer = await fetch(API, { method: 'POST', headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(!form && { 'Content-Type': 'application/json' }) }, body: form ? body : JSON.stringify(body) });
  if (!answer.ok) throw new Error(`${answer.status} ${await answer.text()}`);
  return answer.json();
};
let token = '';
token = (await post({ action: 'login', password: PASSWORD })).token;

/** A tone of an exact length: the length tells the tests which recording is being played. */
function tone(seconds) {
  const rate = 8000;
  const count = Math.round(seconds * rate);
  const file = Buffer.alloc(44 + count * 2);
  file.write('RIFF', 0); file.writeUInt32LE(36 + count * 2, 4); file.write('WAVEfmt ', 8);
  file.writeUInt32LE(16, 16); file.writeUInt16LE(1, 20); file.writeUInt16LE(1, 22); file.writeUInt32LE(rate, 24);
  file.writeUInt32LE(rate * 2, 28); file.writeUInt16LE(2, 32); file.writeUInt16LE(16, 34); file.write('data', 36); file.writeUInt32LE(count * 2, 40);
  for (let i = 0; i < count; i += 1) file.writeInt16LE(Math.sin((i * 440 * 2 * Math.PI) / rate) * 9000, 44 + i * 2);
  return file;
}
async function put(sceneId, seconds, { language = 'en', recipeId = RECIPE, publish = true, type = 'cooking_step' } = {}) {
  const form = new FormData();
  form.set('meta', JSON.stringify({ recipeId, sceneId, language, type, title: sceneId, script: 'Test', duration: seconds, edits: null, ready: true }));
  form.set('audio', new Blob([tone(seconds)]), 'tone.wav');
  const state = await post(form);
  const { id } = state.recordings.find((item) => item.recipeId === recipeId && item.sceneId === sceneId && item.language === language && item.active);
  if (publish) await post({ action: 'publish', ids: [id] });
  return id;
}
const stored = async (sceneId, language = 'en', recipeId = RECIPE) =>
  (await (await fetch(API, { headers: { Authorization: `Bearer ${token}` } })).json()).recordings.filter((item) => item.recipeId === recipeId && item.sceneId === sceneId && item.language === language);

// ---------------------------------------------------------------- browser
const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--mute-audio'],
});
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, locale: 'en-US' };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Writes down everything that makes a sound, and whether two things ever did at once. */
function listen() {
  const heard = (window.heard = { starts: [], twice: [], speech: 0, video: () => [...videos].filter((item) => !item.paused && !item.muted && item.volume > 0).length, now: () => active.size });
  const active = new Map();
  const videos = new Set();
  const { play } = HTMLMediaElement.prototype;
  HTMLMediaElement.prototype.play = function () {
    videos.add(this);
    return play.call(this);
  };
  setInterval(() => active.size && heard.video() && heard.twice.push(['filmed sound', ...active.values()]), 50);
  const { start: go, stop } = AudioBufferSourceNode.prototype;
  AudioBufferSourceNode.prototype.start = function (...args) {
    const length = +this.buffer.duration.toFixed(1);
    heard.starts.push(length);
    if (active.size) heard.twice.push([...active.values(), length]);
    if (window.speaking) heard.twice.push(['speech', length]);
    active.set(this, length);
    this.addEventListener('ended', () => active.delete(this));
    return go.apply(this, args);
  };
  AudioBufferSourceNode.prototype.stop = function (...args) {
    active.delete(this);
    return stop.apply(this, args);
  };
  speechSynthesis.speak = (line) => {
    heard.speech += 1;
    window.speaking = true;
    if (active.size) heard.twice.push(['speech over', ...active.values()]);
    setTimeout(() => line.onstart?.(new Event('start')), 20);
  };
  speechSynthesis.cancel = () => (window.speaking = false);
}

let failed = 0;
const ok = (value, message) => {
  console.log(value ? 'PASS' : 'FAIL', message);
  if (!value) failed += 1;
};
async function open({ signedIn = true, language = 'en', init, context: options } = {}) {
  const context = await browser.newContext({ ...PHONE, permissions: ['microphone'], ...options });
  await context.addInitScript(([key, lang]) => {
    if (key && !localStorage.getItem('chef-studio.token')) localStorage.setItem('chef-studio.token', key);
    if (!localStorage.getItem('the-sound-of-love.voice-language')) localStorage.setItem('the-sound-of-love.voice-language', lang);
  }, [signedIn ? token : '', language]);
  await context.addInitScript(listen);
  if (init) await context.addInitScript(init);
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  // A film the browser will not start before a tap, or that leaves the page while starting, harms nothing.
  page.on('pageerror', (error) => /play\(\) (failed because the user didn't interact|request was interrupted)/.test(error.message) || ok(false, `page error: ${error.message.slice(0, 200)}`));
  /** What confirm() is answered, and what it asked. */
  page.answer = true;
  page.asked = [];
  page.on('dialog', (dialog) => {
    page.asked.push(dialog.message());
    return page.answer ? dialog.accept() : dialog.dismiss();
  });
  return page;
}
const button = (page, name, exact = false) => page.getByRole('button', { name, exact });
const booth = (scene, recipe = RECIPE) => `${WEB}/studio/voice/${recipe}/${scene}`;
const shot = (page, name) => page.screenshot({ path: `${SHOTS}/${name}.png` });
async function recordFor(page, ms) {
  await button(page, 'Record', true).click();
  await button(page, 'Stop recording').waitFor();
  await sleep(ms);
  await button(page, 'Stop recording').click();
  await button(page, 'Save draft').waitFor();
}
const cooking = (page) => page.waitForFunction(() => globalThis.__WEBAR__?.loaded >= 28, null, { timeout: 40000 });
const starts = (page) => page.evaluate(() => heard.starts);
const until = async (check, message, ms = 9000) => {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) if (await check()) return ok(true, message);
  ok(false, message);
};

const TESTS = {
  async signin() {
    const page = await open({ signedIn: false });
    await page.goto(`${WEB}/studio/voice/${RECIPE}`);
    await page.getByLabel('Password').fill('not-the-password');
    await shot(page, 'signin');
    await button(page, 'Open the studio').click();
    await page.getByRole('alert').waitFor();
    ok(!(await page.getByText('Cooking steps').count()), `wrong password stays outside: ${await page.getByRole('alert').innerText()}`);
    await page.getByLabel('Password').fill(PASSWORD);
    await button(page, 'Open the studio').click();
    await page.getByRole('heading', { name: 'Cooking steps' }).waitFor();
    ok(true, 'the right password opens the page that was asked for');
    await page.goto(`${WEB}/studio`);
    await button(page, 'Sign out').click();
    await page.getByLabel('Password').waitFor();
    ok(!(await page.evaluate(() => localStorage.getItem('chef-studio.token'))), 'signing out forgets the key');
  },
  async refused() {
    const page = await open({ init: () => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('no', 'NotAllowedError'); }; } });
    await page.goto(booth('welcome'));
    await button(page, 'Record', true).click();
    await page.getByText('The microphone is off for this site').waitFor();
    ok(await button(page, 'Record', true).isEnabled(), 'microphone refused: explained, and he can try again');
    await shot(page, 'refused');
  },
  async silent() {
    // What Windows gives an app whose microphone it blocks: a stream that works, with nothing in it.
    const page = await open({ init: () => { navigator.mediaDevices.getUserMedia = async () => { const audio = new AudioContext(); await audio.resume(); const out = audio.createMediaStreamDestination(); const zeros = new ConstantSourceNode(audio, { offset: 0 }); zeros.connect(out); zeros.start(); return out.stream; }; } });
    await page.goto(booth('crisp-guanciale'));
    await button(page, 'Record', true).click();
    await page.getByText('No sound! Your microphone is muted or blocked.').waitFor();
    ok(true, 'a silent microphone: he is told while it happens');
    await button(page, 'Stop recording').waitFor();
    await sleep(1500);
    await shot(page, 'silent');
    await button(page, 'Stop recording').click();
    await page.getByText('There is no sound in this recording').waitFor();
    ok(!(await page.getByRole('button', { name: /^Save/ }).count()), 'and silence cannot be saved');
    await page.reload();
    await button(page, 'Record', true).waitFor();
    await sleep(500);
    ok(!(await page.getByText('Not saved yet').count()) && !(await stored('crisp-guanciale')).length, 'and leaves nothing behind');
  },
  async record() {
    const page = await open();
    await page.goto(booth('prepare'));
    await button(page, 'Record', true).waitFor();
    await shot(page, 'booth');
    await button(page, 'Record', true).click();
    await page.getByText('Get ready').waitFor();
    ok(true, 'counts down first');
    await button(page, 'Stop recording').waitFor();
    await sleep(2200);
    await shot(page, 'recording');
    await button(page, 'Pause').click();
    const paused = await page.getByRole('timer').innerText();
    await sleep(1500);
    ok(paused === (await page.getByRole('timer').innerText()), `pausing stops the clock: ${paused}`);
    await button(page, 'Resume').click();
    await sleep(1500);
    await button(page, 'Stop recording').click();
    await button(page, 'Save draft').waitFor();
    ok(!(await page.evaluate(() => heard.starts.length)), 'nothing plays by itself after recording');
    await shot(page, 'review');
    await button(page, 'Play the recording').click();
    await until(() => page.evaluate(() => heard.now() === 1), 'the new recording plays');
    const [length] = await starts(page);
    ok(length > 3 && length < 5, `the pause is not in the recording: ${length} s`);
    await button(page, 'Original', true).click();
    ok(!(await page.getByLabel('Start').count()), 'original and enhanced can be compared');
    await button(page, 'Enhanced', true).click();

    page.answer = false;
    await button(page, 'Re-record').click();
    ok(/replaced/.test(page.asked.at(-1)) && (await button(page, 'Save draft').count()), 're-recording asks first');
    page.answer = true;
    await button(page, 'Re-record').click();
    await button(page, 'Stop recording').waitFor();
    await sleep(1200);
    await button(page, 'Stop recording').click();
    await button(page, 'Save draft').waitFor();

    await page.goto(booth('prepare'));
    await page.getByText('not saved to the studio yet').waitFor();
    ok(await button(page, 'Save draft').count(), 'a finished recording survives a refresh');
    await button(page, 'Save draft').click();
    await page.getByText('Only you can hear it').waitFor();
    const [saved] = await stored('prepare');
    ok(saved.status === 'draft' && saved.bytes > 1000 && /mp4|webm/.test(saved.mime), `saved as a draft: ${saved.mime}, ${saved.bytes} bytes, ${saved.duration} s`);
    await shot(page, 'saved');
    await page.goto(`${WEB}/webar?mode=cook&step=1`);
    await sleep(2500);
    ok(!(await starts(page)).length, 'visitors do not get the draft');

    await page.goto(booth('prepare'));
    page.answer = false;
    await button(page, 'Publish').click();
    ok(/Everybody/.test(page.asked.at(-1)) && (await stored('prepare'))[0].status === 'draft', 'publishing asks first, and No means no');
    page.answer = true;
    await button(page, 'Publish').click();
    await page.getByText('Visitors hear this one').waitFor();
    ok((await stored('prepare'))[0].status === 'published', 'published');

    // A new version leaves the live one alone until it is published too.
    await recordFor(page, 1500);
    await button(page, 'Save as ready, next scene').click();
    await page.waitForURL(/cut-guanciale/);
    const versions = await stored('prepare');
    ok(versions.length === 2 && versions[0].status === 'ready' && versions[1].status === 'published', 'the new version waits, the old one stays live, and the next scene opens');
    await page.goto(`${WEB}/studio/voice/${RECIPE}`);
    await button(page, 'Publish 1 ready').waitFor();
    await shot(page, 'recipe');
    await button(page, 'Publish 1 ready').click();
    await button(page, 'Nothing ready to publish').waitFor();
    ok((await stored('prepare'))[0].status === 'published', 'publishing everything that is ready');
    await page.goto(booth('prepare'));
    await page.getByText('Earlier versions').click();
    await button(page, 'Use this one').click();
    await page.getByText('Visitors hear version 2').waitFor();
    ok((await stored('prepare')).filter((item) => item.status === 'published').length === 1, 'an earlier version can be brought back as a draft');
    await button(page, 'Delete this version').click();
    await until(async () => /for good/.test(page.asked.at(-1)) && (await stored('prepare')).every((item) => item.status !== 'draft'), 'deleting asks first, then deletes');
  },
  async interrupted() {
    const page = await open({ init: () => {
      const ask = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = async (what) => {
        window.asked = what;
        const stream = await ask(what);
        [window.track] = stream.getTracks();
        return stream;
      };
    } });
    await page.goto(booth('conclusion'));
    await button(page, 'Reading settings').click();
    await page.getByLabel(/Move the text/).check();
    await page.getByLabel(/Reduce background noise/).uncheck();
    await page.getByLabel(/Only the text/).check();
    await page.getByLabel(/Count down/).uncheck();
    await shot(page, 'settings');
    await button(page, 'Record', true).click();
    await button(page, 'Stop recording').waitFor();
    ok(!(await page.locator('.booth-top').isVisible()), 'only the text while recording');
    await shot(page, 'focus');
    ok((await page.evaluate(() => asked.audio.noiseSuppression)) === false && (await page.evaluate(() => asked.audio.channelCount)) === 1, 'one channel, and his choice about background noise');
    await sleep(700);
    await page.evaluate(() => track.onmute());
    await page.getByRole('timer').getByText('Paused').waitFor();
    ok(true, 'a phone call pauses the recording');
    await button(page, 'Resume').click();
    await button(page, 'Show all').or(button(page, 'Only text')).first().click();
    page.answer = false;
    await button(page, 'Back to the recipe').click();
    ok(/still recording/.test(page.asked.at(-1)) && /conclusion/.test(page.url()), 'leaving while recording asks first');
    await sleep(700);
    await page.evaluate(() => track.onended());
    await button(page, 'Save draft').waitFor();
    ok((await page.evaluate(() => track.readyState)) === 'ended', 'losing the microphone keeps what was said, and the microphone is let go');
    await button(page, 'Back to the recipe').click();
    ok(/not saved/.test(page.asked.at(-1)) && /conclusion/.test(page.url()), 'leaving with an unsaved recording asks first');
    page.answer = true;
    await button(page, 'Delete this recording').click();
    await button(page, 'Record', true).waitFor();
    await button(page, 'Record', true).click();
    await button(page, 'Stop recording').waitFor();
    await sleep(500);
    await button(page, 'Back to the recipe').click();
    await page.getByRole('heading', { name: 'Cooking steps' }).waitFor();
    ok((await page.evaluate(() => track.readyState)) === 'ended', 'leaving switches the microphone off');
  },
  async cutoff() {
    const page = await open();
    await page.goto(booth('tip-1'));
    await button(page, 'Record', true).click();
    await button(page, 'Stop recording').waitFor();
    await sleep(3300);
    await page.reload();
    await page.getByText('cut off').waitFor();
    ok(await button(page, 'Save draft').count(), 'closing the page while recording loses at most a second');
    await page.goto(`${WEB}/studio`);
    await page.getByText('waiting on this device').waitFor();
    ok(true, 'the overview says that a recording is waiting');
  },
  async upload() {
    const page = await open();
    await page.goto(booth('serve'));
    await page.locator('input[type=file]').setInputFiles({ name: 'voice.wav', mimeType: 'audio/wav', buffer: tone(2.5) });
    await button(page, 'Save draft').waitFor();
    let tries = 0;
    await page.route('**/api/studio', (route) => (route.request().method() === 'POST' && ++tries < 5 ? route.abort() : route.continue()));
    await button(page, 'Save draft').click();
    await page.getByText('Your recording is safe on this device').waitFor({ timeout: 20000 });
    ok(tries === 3 && !(await stored('serve')).length, 'no connection: three tries, then an explanation');
    await shot(page, 'offline');
    await page.unroute('**/api/studio');
    await button(page, 'Try again').click();
    await page.getByText('Only you can hear it').waitFor();
    ok((await stored('serve'))[0].duration === 2.5, 'trying again saves the uploaded file');
    await page.locator('input[type=file]').setInputFiles({ name: 'notes.mp3', mimeType: 'audio/mpeg', buffer: Buffer.from('these are only words') });
    await page.getByText('cannot be played here').waitFor();
    ok(true, 'a file that is not sound is refused');
    await button(page, 'Trim or adjust the sound').click();
    await page.getByLabel('End').fill('1.5');
    await button(page, 'Save the changes').click();
    await until(async () => (await stored('serve'))[0].edits?.end === 1.5 && (await stored('serve'))[0].duration === 2.5, 'trimming is remembered and the file stays whole');
    await post({ action: 'delete', id: (await stored('serve'))[0].id });
  },
  async rename() {
    const page = await open();
    page.removeAllListeners('dialog');
    await page.goto(`${WEB}/studio/voice/${RECIPE}`);
    const names = page.locator('.studio-group', { hasText: 'Cooking steps' }).locator('.studio-scene b');
    const original = await names.first().innerText();
    const rename = async (answer) => {
      page.once('dialog', (dialog) => (answer === null ? dialog.dismiss() : dialog.accept(answer)));
      await button(page, 'Rename').first().click();
    };
    await rename('Whip the cream; gently, with love');
    await until(async () => (await names.first().innerText()) === '1. Whip the cream; gently, with love', 'a step gets a new name');
    await page.screenshot({ path: `${SHOTS}/rename.png`, fullPage: true });
    ok(await page.evaluate(() => document.querySelector('.studio').scrollWidth <= innerWidth), 'the pencil fits a phone');
    await rename(null);
    await page.reload();
    await names.first().waitFor();
    ok((await names.first().innerText()) === '1. Whip the cream; gently, with love', 'cancel changes nothing, and the name is stored');
    await names.first().click();
    await page.getByRole('heading', { name: '1. Whip the cream; gently, with love' }).waitFor();
    ok(true, 'the recording page shows it too');
    await page.goto(`${WEB}/studio/voice/${RECIPE}`);
    await button(page, 'Italiano').click();
    await rename('Montare la panna');
    await until(async () => (await names.first().innerText()) === '1. Montare la panna', 'Italian has its own name');
    await button(page, 'English').click();
    await until(async () => (await names.first().innerText()).includes('Whip the cream'), 'and English keeps its own');
    await rename('');
    await until(async () => (await names.first().innerText()) === original, 'an empty name brings the original back');
  },
  async ownrecipe() {
    const visitor = await open({ signedIn: false });
    const start = () => button(visitor, 'Skip the introduction').click();
    await visitor.goto(`${WEB}/recipes`);
    await start();
    await visitor.getByRole('tab', { name: 'Recipes' }).waitFor();
    ok(!(await visitor.getByRole('tab', { name: 'Studio' }).count()), 'visitors see no Studio tab');
    await visitor.goto(`${WEB}/studio`);
    await visitor.getByLabel('Password').waitFor();
    ok(!(await visitor.getByText('Add a recipe').count()), 'and its address only shows them the password');

    const page = await open();
    await page.goto(`${WEB}/studio`);
    await page.getByRole('tab', { name: 'Studio' }).waitFor();
    ok(true, 'the chef has the tab');
    await button(page, 'Add a recipe').click();
    await page.getByLabel('Name of the recipe').fill('Focaccia genovese');
    await page.getByLabel('Description').fill('Crisp outside, soft inside.');
    await page.getByLabel('Minutes', { exact: true }).fill('90');
    await page.getByLabel('Region').selectOption('Liguria');
    await page.getByLabel('Ingredient 1', { exact: true }).fill('Strong flour');
    await page.getByLabel('Amount 1').fill('500 g');
    await page.reload();
    await button(page, 'Add a recipe').click();
    ok((await page.getByLabel('Amount 1').inputValue()) === '500 g', 'a recipe being written survives a refresh');
    await page.getByLabel('Name of step 1').fill('Make the dough');
    await page.getByLabel('What to do in step 1').fill('Mix flour and water.');
    await button(page, 'Add a step').click();
    await page.getByLabel('Name of step 2').fill('Rest');
    await page.getByLabel('What to do in step 2').fill('Let it rise.');
    await page.getByLabel('Timer for step 2').fill('60');
    await page.screenshot({ path: `${SHOTS}/own-recipe-form.png`, fullPage: true });
    ok(await page.evaluate(() => document.querySelector('.studio').scrollWidth <= innerWidth), 'the form fits a phone');
    await button(page, 'Save recipe').click();
    await page.getByText('Only you can see this recipe').waitFor();
    ok(await button(page, 'Publish recipe').isDisabled(), 'saved as a draft, and without a photo it cannot be published');
    const publishInView = () => button(page, 'Publish recipe').evaluate((item) => item.getBoundingClientRect().top < innerHeight && item.getBoundingClientRect().top > 0);
    const id = page.url().split('/').at(-1);

    await button(page, 'Edit recipe').click();
    await page.getByLabel('Photo').setInputFiles('assets/images/recipes/pizza-margherita.jpg');
    await page.getByAltText('The photo of this recipe').waitFor();
    await button(page, 'Save recipe').click();
    await button(page, 'Publish recipe').waitFor();
    await until(publishInView, 'after saving, the button to publish is on the screen');
    await shot(page, 'own-recipe-draft');
    const inList = async () => {
      await visitor.goto(`${WEB}/recipes`);
      await start();
      await visitor.getByText('Tiramis').first().waitFor();
      await sleep(1000);
      return visitor.getByText('Focaccia genovese').count();
    };
    ok(!(await inList()), 'visitors do not see the draft');
    await button(page, 'Publish recipe').click();
    await page.getByText('in the app for everybody').waitFor();
    ok(/Everybody/.test(page.asked.at(-1)), 'publishing asks first');
    // Browsers may show the last list once more, for up to half a minute.
    await until(inList, 'then visitors have it, next to the recipes of the app', 40000);
    await shot(visitor, 'own-recipe-listed');
    await visitor.getByText('Focaccia genovese').first().click();
    await visitor.waitForURL(new RegExp(id));
    await visitor.getByText('Strong flour').first().waitFor();
    ok(true, 'and it opens: not coming soon, not locked');
    await sleep(800);
    await shot(visitor, 'own-recipe-page');
    await visitor.goto(`${WEB}/kitchen?recipeId=${id}`);
    await until(() => visitor.getByText('Hear Luca').count(), 'the 3D Kitchen opens');
    await button(visitor, 'Start cooking with Chef Luca').click();
    await until(() => visitor.getByText(/Let it rise|Make the dough/).count(), 'and shows its steps');
    await sleep(1500);
    await shot(visitor, 'own-recipe-kitchen');

    await button(page, 'Take it out of the app').click();
    await page.getByText('Only you can see this recipe').waitFor();
    // Browsers may show the last list once more, for up to half a minute.
    await until(async () => !(await inList()), 'taken offline, it is gone for visitors', 40000);
    await button(page, 'Delete this recipe').click();
    await page.waitForURL(/studio$/);
    await until(async () => !(await page.getByText('Focaccia genovese').count()), 'and it can be deleted');
  },
  async script() {
    const page = await open({ context: { ...PHONE, viewport: { width: 1280, height: 860 }, isMobile: false } });
    await page.goto(booth('mix-eggs'));
    await button(page, 'Edit', true).click();
    await page.getByLabel('Script').fill('First my own words.\nThen some more.');
    await page.reload();
    await page.getByText('First my own words.').waitFor();
    ok(true, 'words being written survive a refresh');
    await button(page, 'Edit', true).click();
    await button(page, 'Done').click();
    await until(() => page.evaluate(() => !localStorage.getItem('chef-studio.script.spaghetti-alla-carbonara|mix-eggs|en')), 'then they are saved in the studio');
    await button(page, 'Italiano').click();
    await until(async () => /uova|tuorli/i.test(await page.locator('.booth-prompter').innerText()), 'Italian has its own words');
    await shot(page, 'booth-desktop');
    await button(page, 'English').click();
    await page.getByText('First my own words.').waitFor();
    ok(true, 'and English is still there');
    await page.goto(`${WEB}/studio/voice/tiramisu`);
    await page.getByRole('heading', { name: 'No such recipe' }).waitFor();
    ok(true, 'the other recipes of the app are not in the studio');
    await page.goto(`${WEB}/studio`);
    await page.getByLabel('Find a recipe').fill('tira');
    await page.getByText('No recipe matches').waitFor();
    await page.getByLabel('Find a recipe').fill('');
    // The tests run side by side: the recipe of `ownrecipe` may be there too.
    await until(async () => (await page.locator('.studio-card', { hasNotText: 'Focaccia genovese' }).count()) === 1, 'search, and only the Carbonara is listed');
    await button(page, 'Completed', true).click();
    await page.getByText('No recipe matches').waitFor();
    ok(true, 'filters');
    await button(page, 'All recipes', true).click();
    await shot(page, 'dashboard-desktop');
    await page.setViewportSize({ width: 390, height: 844 });
    await shot(page, 'dashboard');
    ok(await page.evaluate(() => document.querySelector('.studio').scrollWidth <= innerWidth), 'fits a phone without scrolling sideways');
  },
};

// These need known recordings, and run after the ones above.
const PLAYBACK = {
  async webar() {
    const page = await open({ signedIn: false });
    await page.goto(`${WEB}/webar`);
    await cooking(page);
    await button(page, 'Start Cooking').click();
    await until(async () => (await starts(page)).at(-1) === 6.1, 'step 1 plays its own recording by itself');
    ok(!(await page.evaluate(() => heard.video() + heard.speech)), 'the filmed sound and the browser voice stay silent');
    await until(() => page.evaluate(() => globalThis.__WEBAR__.fps > 0), 'the 3D kitchen is running');
    await button(page, 'Pause', true).click();
    await until(() => page.evaluate(() => heard.now() === 1), 'pause holds the recording instead of ending it');
    await button(page, 'Play', true).click();
    for (let i = 1; i < 6; i += 1) await page.locator('.is-next').click({ noWaitAfter: true });
    await until(async () => (await starts(page)).at(-1) === 6.6, 'five quick taps on Next end on step 6');
    await button(page, 'Previous step').click();
    await button(page, 'Previous step').click();
    await until(async () => (await starts(page)).at(-1) === 6.4, 'and two back on step 4');
    ok((await page.evaluate(() => heard.now())) === 1, 'one voice');
    await button(page, 'Go to step 5').click();
    await sleep(1500);
    ok((await page.evaluate(() => heard.now())) === 0, 'step 5 has no recording: his stops');
    ok((await page.evaluate(() => heard.speech + heard.video())) >= 1, 'and another voice takes over');
    await button(page, 'Settings').click();
    await page.getByLabel(/^Voice/).click();
    await button(page, 'Settings').click();
    const before = (await starts(page)).length;
    await button(page, 'Go to step 6').click();
    await sleep(1200);
    ok((await starts(page)).length === before && !(await page.evaluate(() => heard.video() || window.speaking)), 'voice switched off: silence');
    await button(page, 'Settings').click();
    await page.getByLabel(/^Voice/).click();
    await until(async () => (await starts(page)).at(-1) === 6.6, 'switched on again: he speaks');
    await page.getByLabel(/Luca speaks/).selectOption('it');
    await until(async () => (await starts(page)).at(-1) === 9.6, 'Italian plays the Italian recording');
    await button(page, 'Settings').click();
    await button(page, 'Go to step 1').click();
    await until(async () => (await starts(page)).at(-1) === 6.1, 'no Italian there: the English one');
    await shot(page, 'webar');
    await button(page, 'Back to the recipe').click();
    await sleep(500);
    ok(!(await page.evaluate(() => heard.now())), 'leaving stops him');
    const twice = await page.evaluate(() => heard.twice);
    ok(!twice.length, `never two voices at once ${JSON.stringify(twice)}`);
  },
  async preview() {
    const guest = await open({ signedIn: false });
    await guest.goto(`${WEB}/webar?mode=cook&step=7&preview=1`);
    await cooking(guest);
    await sleep(1500);
    ok(!(await guest.getByText('Studio preview').count()) && !(await starts(guest)).length, 'a stranger with the preview link gets nothing extra');
    const page = await open();
    await page.goto(booth('serve'));
    await button(page, 'See with Luca').click();
    await page.getByText('Studio preview').waitFor();
    await until(async () => (await starts(page)).at(-1) === 6.7, 'Luca hears the unpublished recording in the kitchen');
    await shot(page, 'preview');
  },
  async standin() {
    const page = await open({ signedIn: false });
    await page.goto(`${WEB}/webar`);
    await cooking(page);
    await button(page, 'Start Cooking').click();
    await button(page, 'Settings').click();
    await page.getByLabel(/Generic 3D chef/).click();
    await button(page, 'Settings').click();
    await sleep(2500);
    await button(page, 'Replay this step').click();
    await until(() => page.evaluate(() => heard.now() === 1), 'the 3D chef uses his recording too');
    await sleep(900);
    await shot(page, 'standin');
  },
  async kitchen() {
    const page = await open({ signedIn: false });
    await page.goto(`${WEB}/kitchen?recipeId=${RECIPE}&step=2`);
    await sleep(2500);
    ok(!(await page.getByText('Skip intro').count()), 'one welcome: no app intro in front of the kitchen');
    await button(page, 'Replay Chef Luca').click();
    await until(() => page.evaluate(() => heard.video() === 1), 'Hear Luca plays the welcome hologram in its own voice');
    ok(!(await starts(page)).length, 'without a recording on top');
    await button(page, 'Start cooking with Chef Luca').click();
    await until(async () => (await starts(page)).length > 0, 'the step on screen plays');
    ok(!(await page.evaluate(() => heard.video() + heard.speech)), 'without the sound of a film');
    const first = (await starts(page)).at(-1);
    await button(page, 'Next recipe step').click();
    await until(async () => (await starts(page)).at(-1) > first, 'the next step plays the next recording');
    await shot(page, 'kitchen');
    for (let i = 0; i < 3; i += 1) await button(page, 'Previous recipe step').click({ force: true, timeout: 1500 }).catch(() => undefined);
    await sleep(800);
    await button(page, 'Go back').click();
    await sleep(600);
    ok(!(await page.evaluate(() => heard.now())), 'leaving the kitchen stops him');
    ok(!(await page.evaluate(() => heard.twice.length)), `never two voices in the kitchen ${await page.evaluate(() => JSON.stringify(heard.twice.slice(0, 3)))}`);
  },
  async hologram() {
    const page = await open({ signedIn: false });
    const complaints = [];
    const models = [];
    page.on('console', (message) => /WebGL.*error|shader/i.test(message.text()) && complaints.push(message.text()));
    page.on('request', (request) => /\.glb/.test(request.url()) && models.push(request.url()));
    await page.route('**/api/voice**', (route) => route.abort());
    await page.goto(`${WEB}/kitchen?recipeId=${RECIPE}&step=2`);
    await button(page, 'Replay Chef Luca').click();
    await until(() => page.evaluate(() => heard.video() === 1), 'his hologram welcomes in his own voice');
    await sleep(1500);
    await shot(page, 'hologram-welcome');
    await button(page, 'Start cooking with Chef Luca').click();
    await sleep(2500);
    await shot(page, 'hologram-step2');
    ok(!(await page.getByRole('tab', { name: '3D', exact: true }).count()), 'there is no 3D tab');
    await page.getByRole('tab', { name: 'Natural' }).click();
    await sleep(1200);
    await shot(page, 'natural-step2');
    ok(!models.length, 'his 3D scan is not downloaded');
    ok(!complaints.length, `no drawing errors ${complaints.slice(0, 2)}`);
  },
  async steps() {
    const title = 'Toast the pepper';
    const studio = await open();
    await studio.goto(`${WEB}/studio/voice/${RECIPE}`);
    await button(studio, 'Add a step').click();
    await studio.getByLabel('Name of the step').fill(title);
    await studio.getByLabel('What to do').fill('Warm the black pepper in a dry pan.');
    await studio.getByLabel('Where').selectOption('mix-eggs');
    await studio.locator('.studio-form').scrollIntoViewIfNeeded();
    await shot(studio, 'step-form');
    await button(studio, 'Add step', true).click();
    const names = studio.locator('.studio-group', { hasText: 'Cooking steps' }).locator('.studio-scene b');
    await until(async () => (await names.nth(4).innerText()) === `5. ${title}`, 'a new step stands where he put it');
    ok((await names.nth(5).innerText()).startsWith('6. Cook'), 'and the others move down');
    await names.nth(4).scrollIntoViewIfNeeded();
    await shot(studio, 'step-added');
    await names.nth(4).click();
    await studio.getByText('Warm the black pepper in a dry pan.').waitFor();
    ok(true, 'it can be recorded, with its text to read');
    const id = studio.url().split('/').at(-1);

    // Recorded but not published: only the studio's preview has it.
    const recording = await put(id, 5.7, { publish: false });
    let visitor;
    // Somebody new each time: a browser may show its last answer again for half a minute.
    const seesIt = async () => {
      visitor = await open({ signedIn: false });
      const answer = visitor.waitForResponse(/\/api\/recipes/);
      await visitor.goto(`${WEB}/recipe/${RECIPE}`);
      await visitor.getByText('Skip intro').click();
      await visitor.getByText('Steps', { exact: true }).first().click();
      await answer;
      await sleep(500);
      await visitor.getByText('Emulsify', { exact: true }).first().waitFor();
      return (await visitor.getByText(title).count()) > 0;
    };
    ok(!(await seesIt()), 'visitors do not see it yet');
    await studio.reload();
    await button(studio, 'See with Luca').click();
    await studio.locator('.webar-card', { hasText: title }).waitFor();
    await cooking(studio);
    await until(async () => (await starts(studio)).at(-1) === 5.7, 'See with Luca plays it in the AR kitchen');
    await shot(studio, 'step-ar');
    await studio.reload();
    await studio.locator('.webar-card', { hasText: title }).waitFor();
    ok(true, 'also after a refresh');

    await post({ action: 'publish', ids: [recording] });
    ok(await seesIt(), 'published: it is on the recipe page');
    await visitor.getByText(title).first().scrollIntoViewIfNeeded();
    await shot(visitor, 'step-recipe');
    await visitor.goto(`${WEB}/kitchen?recipeId=${RECIPE}&step=4`);
    await button(visitor, 'Start cooking with Chef Luca').click();
    await visitor.getByText(title).locator('visible=true').first().waitFor();
    await until(async () => (await starts(visitor)).at(-1) === 5.7, 'and he says it in the 3D Kitchen');
    ok(!(await visitor.evaluate(() => heard.twice.length)), 'never two voices');

    await studio.goto(`${WEB}/studio/voice/${RECIPE}`);
    await button(studio, `Edit ${title}`).click();
    await button(studio, 'Delete this step').click();
    await studio.getByText('This step is live').waitFor();
    ok(true, 'a live step cannot be deleted by accident');
    await post({ action: 'unpublish', id: recording });
    await button(studio, 'Delete this step').click();
    await until(async () => (await names.nth(4).innerText()).startsWith('5. Cook'), 'offline, it can be deleted');
    ok(!(await seesIt()), 'and it is gone for visitors');

    // A step that comes with the recipe.
    await button(studio, 'Remove Mix the eggs').click();
    await button(studio, 'Bring back Mix the eggs').waitFor();
    ok((await names.nth(3).innerText()).startsWith('4. Cook'), 'a step of the recipe can be removed');
    await button(studio, 'Bring back Mix the eggs').scrollIntoViewIfNeeded();
    await shot(studio, 'step-removed');
    await seesIt();
    ok(!(await visitor.getByText('Mix the eggs').count()), 'visitors do not see it');
    await visitor.goto(`${WEB}/kitchen?recipeId=${RECIPE}&step=3`);
    await button(visitor, 'Start cooking with Chef Luca').click();
    await visitor.getByText('Step 3 of 5').locator('visible=true').first().waitFor();
    await visitor.getByText('Cook the spaghetti').locator('visible=true').first().waitFor();
    ok(true, 'the 3D Kitchen goes on without it');
    await shot(visitor, 'step-removed-kitchen');
    await visitor.goto(`${WEB}/webar/recipe/${RECIPE}?mode=cook&step=4`);
    await visitor.locator('.webar-card', { hasText: 'Cook the spaghetti' }).waitFor();
    ok(await visitor.getByText('4/6').count(), 'and so does the AR kitchen');
    await sleep(2500);
    await shot(visitor, 'step-removed-ar');
    await button(studio, 'Bring back Mix the eggs').click();
    await until(async () => (await names.nth(3).innerText()).startsWith('4. Mix'), 'and it can be brought back');
    await seesIt();
    ok(await visitor.getByText('Mix the eggs').count(), 'for visitors too');
  },
  async tips() {
    const studio = await open();
    await studio.goto(`${WEB}/studio/voice/${RECIPE}`);
    const group = studio.locator('.studio-group', { hasText: 'Tips and encouragement' });
    const add = async (kind, title, words) => {
      await button(studio, 'Add a tip or encouragement').click();
      await studio.getByLabel('What is it?').selectOption(kind);
      await studio.getByLabel('Name', { exact: true }).fill(title);
      await studio.getByLabel('What you say').fill(words);
      await studio.locator('.studio-form').scrollIntoViewIfNeeded();
      await shot(studio, `tip-form-${kind}`);
      await button(studio, 'Add', true).click();
      await group.locator('.studio-scene b', { hasText: title }).waitFor();
    };
    await add('tip', 'Save the fat', 'Keep the fat of the guanciale.');
    await add('encouragement', 'Grande', 'Grande! Your nonna would be proud.');
    ok(true, 'a tip and an encouragement can be added');
    await group.locator('.studio-scene b', { hasText: 'Grande' }).scrollIntoViewIfNeeded();
    await shot(studio, 'tips-added');
    const idOf = async (title) => {
      await group.locator('.studio-scene b', { hasText: title }).click();
      await studio.waitForURL(/-own-/);
      const id = studio.url().split('/').at(-1);
      return id;
    };
    const tip = await idOf('Save the fat');
    await studio.getByText('Keep the fat of the guanciale.').waitFor();
    ok(true, 'his own words are there to read');
    await studio.goto(`${WEB}/studio/voice/${RECIPE}`);
    const cheer = await idOf('Grande');
    const drafts = [await put(tip, 5.2, { publish: false, type: 'cooking_tip' }), await put(cheer, 5.4, { publish: false, type: 'encouragement' })];

    const visit = async () => {
      const page = await open({ signedIn: false });
      const answer = page.waitForResponse(/\/api\/voice/);
      await page.goto(`${WEB}/webar?mode=explore`);
      await answer;
      await cooking(page);
      await page.locator('.webar-card, section').getByText('Guanciale', { exact: true }).locator('visible=true').first().waitFor();
      await sleep(500);
      return page;
    };
    ok(!(await button(await visit(), 'Save the fat').count()), 'visitors do not get the tip yet');
    await post({ action: 'publish', ids: drafts });
    const visitor = await visit();
    await button(visitor, 'Save the fat').scrollIntoViewIfNeeded();
    await shot(visitor, 'tip-visitor');
    await button(visitor, 'Save the fat').click();
    await until(async () => (await starts(visitor)).at(-1) === 5.2, 'published: visitors tap it and hear it');

    await import('./node-metro.mjs');
    const { STATIONS } = await import('../src/webar/stations.ts');
    const { tasks } = STATIONS.find((station) => station.recipeId === RECIPE).practice;
    const player = await open({ signedIn: false });
    await player.goto(`${WEB}/webar?mode=practice`);
    await cooking(player);
    const labels = Object.fromEntries(STATIONS[0].objects.map((object) => [object.id, object.id === 'egg-1' ? 'Eggs' : (object.ingredient ?? object.label)]));
    for (const task of tasks.slice(0, 4)) {
      await player.locator('.webar-card button', { hasText: labels[task.item] }).first().click();
      await player.locator('.webar-card button', { hasText: STATIONS[0].objects.find((object) => object.id === task.target).label }).first().click();
      await sleep(700);
    }
    await until(async () => (await starts(player)).includes(5.4), 'and his encouragement after the fourth right answer in Practice');

    await studio.goto(`${WEB}/studio/voice/${RECIPE}`);
    await button(studio, 'Edit Save the fat').click();
    ok((await studio.getByLabel('What you say').inputValue()) === 'Keep the fat of the guanciale.', 'the pencil opens it with its text');
    await studio.getByLabel('Name', { exact: true }).fill('Keep the fat');
    await button(studio, 'Save', true).click();
    await group.locator('.studio-scene b', { hasText: 'Keep the fat' }).waitFor();
    ok(true, 'and changes its name');
    await button(studio, 'Edit Keep the fat').click();
    await button(studio, 'Delete it').click();
    await studio.getByText('This one is live').waitFor();
    ok(true, 'a live tip cannot be deleted by accident');
    await post({ action: 'unpublish', id: drafts[0] });
    await button(studio, 'Delete it').click();
    await until(async () => !(await group.locator('.studio-scene b', { hasText: 'Keep the fat' }).count()), 'offline, it can be deleted');
    ok(await group.locator('.studio-scene b', { hasText: 'Grande' }).count(), 'and the other one stays');
  },
  async recipe() {
    const film = (page) => page.evaluate(() => heard.video());
    const path = `/recipe/${RECIPE}`;
    // Nothing recorded yet: the film's own sound, as before.
    const before = await open({ signedIn: false });
    await before.goto(WEB + path);
    await before.getByText('Skip intro').click();
    await button(before, 'Hear the introduction again').click();
    await until(async () => (await film(before)) === 1, 'recipe page, nothing recorded: the film speaks');
    ok(!(await starts(before)).length, 'and nobody else');
    ok(await before.getByRole('button', { name: 'Step-by-Step' }).isDisabled(), 'Step-by-Step is switched off');
    await shot(before, 'recipe-buttons');

    // Recorded but not published: only the studio's preview has it.
    const id = await put('recipe-page', 5.3, { type: 'welcome', publish: false });
    const studio = await open();
    await studio.goto(`${WEB}/studio/voice/${RECIPE}`);
    await studio.getByText('Recipe page introduction').waitFor();
    await studio.screenshot({ path: `${SHOTS}/recipe-page-studio.png` });
    await studio.goto(booth('recipe-page'));
    await button(studio, 'See with Luca').click();
    await until(async () => (await starts(studio)).at(-1) === 5.3, 'See with Luca plays it on the recipe page by itself');
    ok(!(await studio.getByText('Skip intro').count()), 'without the app intro in front');
    ok(!(await film(studio)), 'without the sound of the film');
    await before.reload();
    await before.getByText('Skip intro').click();
    await button(before, 'Hear the introduction again').click();
    await until(async () => (await film(before)) === 1, 'visitors do not hear the unpublished one');

    await post({ action: 'publish', ids: [id] });
    const page = await open({ signedIn: false });
    await page.goto(`${WEB}/recipes`);
    await page.getByText('Skip intro').click();
    await page.getByText('Spaghetti alla Carbonara').first().click();
    await until(async () => (await starts(page)).at(-1) === 5.3, 'published: a visitor hears it on opening the recipe');
    ok(!(await film(page)), 'and not the film');
    // His lips: 9.5 filmed seconds of talking, fitted to a 5.3 s recording (limited to 1.4), and closed when it ends.
    const lips = () => page.evaluate(() => [...document.querySelectorAll('video')].filter((item) => getComputedStyle(item).opacity !== '0' && +getComputedStyle(item.parentElement).opacity !== 0).map((item) => ({ clip: /welcome/.test(item.src) ? 'talking' : 'idle', rate: +item.playbackRate.toFixed(2), playing: !item.paused, at: item.currentTime })));
    const speaking = await lips();
    ok(speaking.length === 1 && speaking[0].clip === 'talking' && speaking[0].playing && speaking[0].rate === 1.4 && speaking[0].at < 2, `his lips start with the recording and keep its pace ${JSON.stringify(speaking)}`);
    await shot(page, 'recipe-page');
    await until(async () => (await lips())[0]?.clip === 'idle' && !(await page.evaluate(() => heard.now())), 'his mouth closes when the recording ends');
    await button(page, 'Hear the introduction again').click();
    await until(() => page.evaluate(() => heard.now() === 1), 'and he can say it again');
    await page.getByRole('switch', { name: 'Turn Chef Luca voice off' }).click();
    await sleep(300);
    ok(!(await page.evaluate(() => heard.now() + heard.video())), 'Voice off: silence');
    await button(page, 'Hear the introduction again').click();
    await until(() => page.evaluate(() => heard.now() === 1), 'Introduction plays it again');
    await page.getByRole('button', { name: /Hear Chef Luca explain Spaghetti/ }).click();
    await sleep(400);
    ok(!(await page.evaluate(() => heard.now() + heard.video())), 'tapping an ingredient stops it');
    ok(!(await page.evaluate(() => heard.twice.length)), 'never two voices on the recipe page');
  },
  async offline() {
    const page = await open({ signedIn: false });
    await page.route('**/api/voice**', (route) => route.abort());
    await page.goto(`${WEB}/webar`);
    await cooking(page);
    await button(page, 'Start Cooking').click();
    await until(() => page.evaluate(() => heard.speech + heard.video() > 0), 'server away: the kitchen still talks');
    ok(!(await starts(page)).length, 'with its older voices');
  },
};

const only = process.argv.slice(2);
const run = (tests) =>
  Promise.all(Object.entries(tests).filter(([name]) => !only.length || only.includes(name)).map(async ([name, test]) => {
    try {
      await test();
    } catch (error) {
      ok(false, `${name}: ${error.message.split('\n').slice(0, 3).join(' ')}`);
    }
  }));
await run(TESTS);
await Promise.all(browser.contexts().map((context) => context.close()));
if (!only.length || only.some((name) => PLAYBACK[name])) {
  for (const [index, scene] of STEPS.entries()) if (scene !== 'cook-pasta' && scene !== 'serve') await put(scene, 6.1 + index / 10);
  await put('serve', 6.7, { publish: false });
  await put('emulsify', 9.6, { language: 'it' });
  await put('welcome', 7.5, { type: 'welcome' });
  // Two at a time: more 3D kitchens at once starve each other and fail at random. `steps` and `tips` change the recipe, so they go alone.
  const { steps, tips, ...others } = PLAYBACK;
  const list = Object.entries(others).filter(([name]) => !only.length || only.includes(name));
  for (let i = 0; i < list.length; i += 2) {
    await run(Object.fromEntries(list.slice(i, i + 2)));
    await Promise.all(browser.contexts().map((context) => context.close()));
  }
  await run({ steps });
  await run({ tips });
}
await browser.close();
site.close();
await backend.close();
console.log(failed ? `${failed} FAILED` : 'ALL PASS');
process.exit(failed ? 1 : 0);
