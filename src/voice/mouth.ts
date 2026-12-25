/**
 * What Luca's mouth does while he says a recording, worked out from the sound itself. Any recording works, in any
 * language, with nothing to prepare. Pure, so scripts/check-voice.mjs can test it.
 *
 * It hears vowels by their two lowest resonances: the first rises as the jaw drops ("ah"), the second falls as the
 * lips round ("oh", "oo") and rises as they spread ("ee"). Hisses, hums and silence close the mouth.
 */
export type Mouth = { open: number; round: number; wide: number };
export type MouthTrack = { open: Float32Array; round: Float32Array; wide: Float32Array };
/** The mouth now, how much of the recording has been said, 0 to 1, and the second of the recording being heard. */
export type VoiceNow = { mouth: Mouth; said: number; at: number };

/** Mouth positions per second. */
export const MOUTH_RATE = 60;
const ORDER = 12;
const LOW = 200;
const HIGH = 3400;
const STEP = 50;

const clamp = (value: number) => Math.min(1, Math.max(0, value));
/** 0 at `from`, 1 at `to`, whichever is larger. */
const ramp = (value: number, from: number, to: number) => clamp((value - from) / (to - from));

/** The two lowest resonances of a slice of sound, by linear prediction. */
function resonances(slice: Float32Array, rate: number): [number, number] | null {
  const r = new Float64Array(ORDER + 1);
  for (let lag = 0; lag <= ORDER; lag += 1) for (let i = lag; i < slice.length; i += 1) r[lag] += slice[i] * slice[i - lag];
  if (r[0] < 1e-9) return null;
  const a = new Float64Array(ORDER + 1);
  a[0] = 1;
  let error = r[0] * 1.0001;
  for (let i = 1; i <= ORDER; i += 1) {
    let sum = r[i];
    for (let j = 1; j < i; j += 1) sum += a[j] * r[i - j];
    const k = -sum / error;
    const last = a.slice();
    for (let j = 1; j < i; j += 1) a[j] = last[j] + k * last[i - j];
    a[i] = k;
    error *= 1 - k * k;
  }
  // The peaks of the envelope 1 / |A(f)|.
  const envelope: number[] = [];
  for (let hz = LOW; hz <= HIGH; hz += STEP) {
    const w = (2 * Math.PI * hz) / rate;
    let re = 0;
    let im = 0;
    for (let j = 0; j <= ORDER; j += 1) {
      re += a[j] * Math.cos(w * j);
      im -= a[j] * Math.sin(w * j);
    }
    envelope.push(-(re * re + im * im));
  }
  const peaks: number[] = [];
  for (let i = 1; i < envelope.length - 1; i += 1) if (envelope[i] > envelope[i - 1] && envelope[i] >= envelope[i + 1]) peaks.push(LOW + i * STEP);
  const first = peaks.find((hz) => hz < 1000);
  if (first === undefined) return null;
  return [first, peaks.find((hz) => hz > Math.max(first + 200, 600)) ?? 1500];
}

/** A moving average with the present in the middle, so the mouth is soft but never late. */
function soften(values: Float32Array, reach: number): Float32Array {
  return values.map((_, index) => {
    let sum = 0;
    let weight = 0;
    for (let d = -reach; d <= reach; d += 1) {
      const share = reach + 1 - Math.abs(d);
      sum += share * (values[index + d] ?? 0);
      weight += share;
    }
    return sum / weight;
  });
}

export function mouthTrack(samples: Float32Array, rate: number): MouthTrack {
  // Voices show their vowels below 5 kHz: average down to about 11 kHz.
  const factor = Math.max(1, Math.round(rate / 11025));
  const low = rate / factor;
  const count = Math.floor(samples.length / factor);
  const sound = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    let sum = 0;
    for (let j = 0; j < factor; j += 1) sum += samples[i * factor + j];
    sound[i] = sum / factor;
  }

  const size = Math.round(low * 0.028);
  const frames = Math.ceil((samples.length / rate) * MOUTH_RATE);
  const levels = new Float32Array(frames);
  const hiss = new Float32Array(frames);
  const slices: Float32Array[] = [];
  for (let frame = 0; frame < frames; frame += 1) {
    const from = Math.round((frame / MOUTH_RATE) * low - size / 2);
    const slice = new Float32Array(size);
    let energy = 0;
    let edge = 0;
    for (let i = 0; i < size; i += 1) {
      const now = sound[from + i] ?? 0;
      const step = now - (sound[from + i - 1] ?? 0);
      energy += now * now;
      edge += step * step;
      slice[i] = (now - 0.95 * (sound[from + i - 1] ?? 0)) * (0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (size - 1)));
    }
    levels[frame] = Math.sqrt(energy / size);
    // Near 0 for a hum or a vowel, 1 and more for "s", "sh" and "f".
    hiss[frame] = energy > 0 ? edge / energy : 0;
    slices.push(slice);
  }

  const sorted = levels.slice().sort();
  const at = (share: number) => sorted[Math.min(frames - 1, Math.floor(frames * share))] ?? 0;
  const loud = at(0.92);
  const quiet = Math.max(at(0.08) * 2, loud * 0.06);
  const open = new Float32Array(frames);
  const round = new Float32Array(frames);
  const wide = new Float32Array(frames);
  if (loud < 0.002) return { open, round, wide };

  for (let frame = 0; frame < frames; frame += 1) {
    const voice = Math.sqrt(ramp(levels[frame], quiet, loud));
    if (!voice) continue;
    if (hiss[frame] > 0.9) {
      // Teeth together: "s", "sh", "f", "t".
      open[frame] = 0.1;
      wide[frame] = 0.35;
      continue;
    }
    const found = resonances(slices[frame], low);
    if (!found) continue;
    const [first, second] = found;
    const drop = ramp(first, 260, 750);
    open[frame] = voice * (0.12 + 0.88 * drop);
    round[frame] = voice * ramp(second, 1250, 850) * (1 - 0.65 * ramp(first, 550, 800));
    wide[frame] = voice * ramp(second, 1600, 2150) * (1 - 0.5 * drop);
  }
  // "M", "b" and "p" are short: the opening is smoothed less than the shape of the lips.
  return { open: soften(open, 2), round: soften(round, 4), wide: soften(wide, 4) };
}

/** The mouth at a moment of the recording, in seconds. */
export function mouthAt(track: MouthTrack, seconds: number): Mouth {
  const place = Math.max(0, seconds * MOUTH_RATE);
  const index = Math.floor(place);
  const between = (values: Float32Array) => (values[index] ?? 0) + ((values[index + 1] ?? 0) - (values[index] ?? 0)) * (place - index);
  return { open: between(track.open), round: between(track.round), wide: between(track.wide) };
}

/** How much of what he says between two moments has been said by `seconds`, 0 to 1. Pauses do not count. */
export function saidBy(track: MouthTrack, start: number, end: number, seconds: number): number {
  let all = 0;
  let done = 0;
  for (let i = Math.floor(start * MOUTH_RATE); i < Math.min(track.open.length, end * MOUTH_RATE); i += 1) {
    if (track.open[i] < 0.06) continue;
    all += 1;
    if (i < seconds * MOUTH_RATE) done += 1;
  }
  return all ? done / all : 0;
}
