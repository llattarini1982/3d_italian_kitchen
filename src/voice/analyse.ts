import type { Edits } from './scenes';

/** What the studio can tell about a recording from its samples. Pure, so scripts/check-voice.mjs can test it. */
export type Analysis = {
  duration: number;
  /** Suggested trim, volume and clean-up. */
  edits: Edits;
  warnings: string[];
  /** Nothing at all: a blocked or muted microphone. Even an empty room is louder than this. */
  silent: boolean;
};

const FRAME = 0.02;
/** Loudness aimed for while speaking, and the highest peak allowed, both as amplitudes (-19 dB and -1 dB). */
const TARGET = 0.112;
const CEILING = 0.89;

export function analyse(samples: Float32Array, rate: number): Analysis {
  const size = Math.max(1, Math.round(rate * FRAME));
  const duration = samples.length / rate;
  const levels: number[] = [];
  let peak = 0;
  let clipped = 0;
  for (let from = 0; from < samples.length; from += size) {
    let sum = 0;
    const to = Math.min(samples.length, from + size);
    for (let i = from; i < to; i += 1) {
      const value = Math.abs(samples[i]);
      sum += value * value;
      if (value > peak) peak = value;
      if (value >= 0.985) clipped += 1;
    }
    levels.push(Math.sqrt(sum / (to - from)));
  }
  const sorted = [...levels].sort((a, b) => a - b);
  const at = (share: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))] ?? 0;
  const noise = at(0.1);
  const loud = at(0.95);
  const whole = { start: 0, end: duration, gain: 1, clean: true };
  const silent = peak < 0.0005;
  if (loud < 0.002) return { duration, silent, edits: whole, warnings: ['I hear almost nothing. Check the microphone and record again.'] };

  // Speech is what stands clearly above the room, but never less than 5% of the loudest speech.
  const threshold = Math.max(noise * 2.5, loud * 0.05);
  const isVoice = (index: number) => levels[index] > threshold && (levels[index + 1] > threshold || levels[index - 1] > threshold);
  let first = levels.findIndex((_, index) => isVoice(index));
  let last = levels.length - 1;
  while (last > 0 && !isVoice(last)) last -= 1;
  // A steady hum or a very noisy room has no clear start: keep everything.
  if (first < 0 || last <= first) [first, last] = [0, levels.length - 1];

  const spoken = levels.slice(first, last + 1).filter((level) => level > threshold);
  const voice = Math.sqrt(spoken.reduce((sum, level) => sum + level * level, 0) / Math.max(1, spoken.length)) || loud;
  // iPhones can record 20 dB too quietly. 8 is the most the server accepts.
  const gain = Math.min(8, Math.max(0.4, Math.min(TARGET / voice, CEILING / peak)));

  const warnings: string[] = [];
  if (clipped > rate * 0.002) warnings.push('Some words are too loud and sound distorted. Hold the phone a little further away.');
  if (voice < 0.018) warnings.push('Your voice is very quiet. Come closer to the microphone.');
  if (noise > 0.006 && voice / noise < 6) warnings.push('There is a lot of noise behind your voice. Try a quieter room.');
  return {
    duration,
    // A breath of room before the first word and a little more after the last.
    edits: { start: Math.max(0, first * FRAME - 0.12), end: Math.min(duration, (last + 1) * FRAME + 0.3), gain: Math.round(gain * 100) / 100, clean: true },
    warnings,
    silent,
  };
}

/** Highest sample in each of `count` equal slices, for drawing a waveform. */
export function peaks(samples: Float32Array, count: number): number[] {
  return Array.from({ length: count }, (_, index) => {
    let top = 0;
    for (let i = Math.floor((index * samples.length) / count); i < ((index + 1) * samples.length) / count; i += 1) top = Math.max(top, Math.abs(samples[i]));
    return top;
  });
}
