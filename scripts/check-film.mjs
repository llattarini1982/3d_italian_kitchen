// Checks how a step film is ordered, cut out and matched to a recording. Run: node scripts/check-film.mjs
import assert from 'node:assert/strict';

await import('./node-metro.mjs');
const { fitFilm, phrasesOf, filmAt, shareWords } = await import('../src/voice/fit.ts');
const { autoOf, cutOf, filmPrompt, filmSeconds, place, shapeOf, wav } = await import('../src/studio/film.ts');

// A made-up voice: every "word" has its own pitches, with silence between phrases.
const RATE = 16000;
const speak = (phrases, seconds) => {
  const out = new Float32Array(RATE * seconds);
  for (const [at, words] of phrases) words.forEach((word, index) => {
    for (let i = 0; i < RATE * 0.3; i += 1) {
      const time = i / RATE;
      out[Math.round((at + index * 0.3) * RATE) + i] = 0.2 * Math.sin((Math.PI * i) / (RATE * 0.3)) * (Math.sin(2 * Math.PI * word * 170 * time) + Math.sin(2 * Math.PI * word * 410 * time));
    }
  });
  return out.map((value, i) => value + 0.0005 * Math.sin(i * 1.7));
};
const said = speak([[0.2, [1, 3, 2]], [2.3, [4, 1, 5]], [5, [2, 5, 3, 1]]], 8);
const shown = speak([[0.4, [1, 3, 2]], [2.9, [4, 1, 5]], [5.9, [2, 5, 3, 1]]], 9);
const phrases = phrasesOf(said, RATE);
assert.equal(phrases.length, 3);
const { times } = fitFilm(said, RATE, shown, RATE);
for (const [heard, seen] of [[0.6, 0.8], [2.8, 3.4], [5.3, 6.2], [5.9, 6.8]]) assert.ok(Math.abs(filmAt(times, heard).at - seen) < 0.05, `${heard}: ${filmAt(times, heard).at}, not ${seen}`);
assert.ok(times.every(([heard, seen], i) => !i || (heard > times[i - 1][0] && seen >= times[i - 1][1])), 'time never runs back');
assert.equal(fitFilm(new Float32Array(RATE), RATE, shown, RATE).times.length, 2, 'silence does not break it');

assert.deepEqual(shareWords('Cut it smaller. Stripes. Remember, guanciale, not bacon!', [{ from: 0, to: 1.12 }, { from: 2.3, to: 3.1 }, { from: 5.14, to: 7.48 }]), ['Cut it smaller.', 'Stripes.', 'Remember, guanciale, not bacon!']);
assert.deepEqual([filmSeconds(2), filmSeconds(7.8), filmSeconds(29.4)], [4, 9, 30]);
const prompt = filmPrompt({ phrases, lines: ['One.', 'Two "2".', 'Three.'], hands: 'cuts', video: true, seconds: 9 });
assert.ok(prompt.includes('says "Two 2."\n') && prompt.includes('Video 2: cuts') && prompt.includes('#FF00FF') && prompt.length < 5000);

// A figure from row 20 to 80 and column 30 to 70 of a magenta picture.
const picture = (top, bottom) => Uint8ClampedArray.from({ length: 100 * 100 * 4 }, (_, i) => {
  const [x, y] = [(i >> 2) % 100, Math.floor((i >> 2) / 100)];
  return (x >= 30 && x < 70 && y >= top && y < bottom ? [180, 120, 90, 255] : [240, 20, 235, 255])[i % 4];
});
const shape = shapeOf(picture(20, 80), 100, 100);
assert.deepEqual([shape.top, shape.bottom, shape.left, shape.right], [20, 80, 30, 70]);
assert.equal(shapeOf(picture(0, 0), 100, 100), null, 'nobody');
assert.equal(shapeOf(new Uint8ClampedArray(40000).fill(120), 100, 100), null, 'no magenta');
const cut = cutOf([shape, shape, shape]);
// Row of the kitchen's 624-row frame where a row of the film ends up.
const rowOf = ([, bottom, , height], y) => 624 * (1 - (1 - y - bottom) / height);
assert.ok(Math.abs(rowOf(cut, 0.2) - 95) < 0.5 && Math.abs(rowOf(cut, 0.8) - 460) < 0.5, 'cap and worktop are where the kitchen has them');
assert.ok(Math.abs(cut[0] + cut[2] / 2 - 0.5) < 1e-6, 'centred');
const larger = place(cut, 1.2, 0);
assert.ok(rowOf(larger, 0.2) < 95 && Math.abs(rowOf(larger, 0.8) - 460) < 0.5, 'larger grows up from the worktop');
assert.ok(rowOf(place(cut, 1, 0.1), 0.2) < rowOf(cut, 0.2), 'higher is higher');
autoOf(place(cut, 1.3, -0.1), 1.3, -0.1).forEach((value, i) => assert.ok(Math.abs(value - cut[i]) < 1e-9));

const sound = new DataView(await wav(said, RATE, 9).arrayBuffer());
assert.deepEqual([sound.byteLength, sound.getUint32(24, true), sound.getUint32(40, true)], [44 + 9 * RATE * 2, RATE, 9 * RATE * 2]);
console.log('ok: lip matching, words per phrase, prompt, cut-out, placing, sound file');
