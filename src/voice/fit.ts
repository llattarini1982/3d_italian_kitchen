/**
 * Fits a film of Luca speaking to his own recording. Speech keeps its speed; only the pauses in between are
 * hurried or slowed. Pure, so scripts/check-film.mjs can test it.
 */

/** [second of the recording, second of the film], both rising, straight lines in between. */
export type Times = [number, number][];
/** A stretch of speech, in seconds. */
export type Phrase = { from: number; to: number };

const HOP = 0.02;
const RATE = 8000;
const WINDOW = 256;
/** Quiet before and after a phrase that has to fit too: where it begins and ends says the most. 0.2 seconds. */
const AROUND = 10;
/** Edges of the sound bands, as steps of RATE / WINDOW: about 100 Hz to 3.5 kHz. */
const BANDS = [3, 6, 9, 13, 18, 24, 31, 40, 52, 68, 88, 112];

const QUIET = new Float32Array(BANDS.length - 1);

function slower(samples: Float32Array, rate: number): Float32Array {
  const step = rate / RATE;
  return Float32Array.from({ length: Math.floor(samples.length / step) }, (_, index) => {
    const [from, to] = [Math.floor(index * step), Math.max(Math.floor(index * step) + 1, Math.floor((index + 1) * step))];
    let sum = 0;
    for (let i = from; i < to; i += 1) sum += samples[i];
    return sum / (to - from);
  });
}

/** How loud each band is in every 20 ms, evened out per band so two microphones compare. */
function sounds(samples: Float32Array, rate: number): Float32Array[] {
  const low = slower(samples, rate);
  const count = Math.max(0, Math.floor((low.length - WINDOW) / (HOP * RATE)) + 1);
  const waves = Array.from({ length: BANDS.at(-1)! }, (_, k) =>
    [Math.cos, Math.sin].map((wave) => Float32Array.from({ length: WINDOW }, (__, n) => wave((2 * Math.PI * k * n) / WINDOW) * (0.5 - 0.5 * Math.cos((2 * Math.PI * n) / WINDOW)))),
  );
  const rows = Array.from({ length: count }, (_, frame) => {
    const at = Math.round(frame * HOP * RATE);
    const row = new Float32Array(BANDS.length - 1);
    for (let band = 0; band < row.length; band += 1) {
      for (let k = BANDS[band]; k < BANDS[band + 1]; k += 1) {
        let [real, other] = [0, 0];
        for (let n = 0; n < WINDOW; n += 1) {
          real += low[at + n] * waves[k][0][n];
          other += low[at + n] * waves[k][1][n];
        }
        row[band] += real * real + other * other;
      }
    }
    return row;
  });
  for (let band = 0; band < BANDS.length - 1; band += 1) {
    // Anything 35 dB below the loudest is silence, whatever the room sounds like.
    const top = rows.reduce((most, row) => Math.max(most, row[band]), 1e-9);
    rows.forEach((row) => (row[band] = Math.max(0, 1 + Math.log10(row[band] / top + 1e-9) / 3.5)));
  }
  return rows;
}

/** Where he speaks: stretches of sound with at least `pause` seconds of quiet between them. */
export function phrasesOf(samples: Float32Array, rate: number, pause = 0.35): Phrase[] {
  const size = Math.round(rate * HOP);
  const levels = Array.from({ length: Math.floor(samples.length / size) }, (_, index) => {
    let sum = 0;
    for (let i = index * size; i < (index + 1) * size; i += 1) sum += samples[i] * samples[i];
    return Math.sqrt(sum / size);
  });
  const sorted = [...levels].sort((a, b) => a - b);
  const share = (part: number) => sorted[Math.floor((sorted.length - 1) * part)] ?? 0;
  const threshold = Math.max(share(0.1) * 2.5, share(0.95) * 0.08);
  const found: Phrase[] = [];
  levels.forEach((level, index) => {
    if (level <= threshold) return;
    const last = found.at(-1);
    if (last && index * HOP - last.to < pause) last.to = (index + 1) * HOP;
    else found.push({ from: index * HOP, to: (index + 1) * HOP });
  });
  // A click or a breath is not a phrase.
  return found.filter(({ from, to }) => to - from >= 0.12);
}

/** Long phrases in pieces of up to three seconds, cut where he is quietest, so a film that drifts is caught. */
function pieces(phrases: Phrase[], rows: Float32Array[]): Phrase[] {
  const loud = (at: number) => rows[Math.min(rows.length - 1, Math.round(at / HOP))]?.reduce((sum, value) => sum + value, 0) ?? 0;
  const cut = ({ from, to }: Phrase): Phrase[] => {
    if (to - from <= 3) return [{ from, to }];
    let best = (from + to) / 2;
    for (let at = from + (to - from) * 0.3; at < from + (to - from) * 0.7; at += HOP) if (loud(at) < loud(best)) best = at;
    return [...cut({ from, to: best }), ...cut({ from: best, to })];
  };
  return phrases.flatMap(cut);
}

/** How alike two stretches sound: 1 the same, 0 nothing in common. */
function alike(a: Float32Array[], from: number, b: Float32Array[], start: number, length: number): number {
  let [ab, aa, bb, sa, sb, n] = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i < length; i += 1) {
    // Before the beginning and after the end there is silence.
    const [x, y] = [a[from + i] ?? QUIET, b[start + i] ?? QUIET];
    for (let band = 0; band < x.length; band += 1) {
      ab += x[band] * y[band];
      aa += x[band] * x[band];
      bb += y[band] * y[band];
      sa += x[band];
      sb += y[band];
      n += 1;
    }
  }
  return (ab - (sa * sb) / n) / (Math.sqrt((aa - (sa * sa) / n) * (bb - (sb * sb) / n)) || 1);
}

export type Fit = {
  times: Times;
  /** How alike they sound, 0 to 1. Too rough to tell wrong words from right ones: somebody has to watch the film. */
  match: number;
};

/** Finds every phrase of the recording in the film's own sound. */
export function fitFilm(recording: Float32Array, recordingRate: number, film: Float32Array, filmRate: number): Fit {
  const [said, shown] = [sounds(recording, recordingRate), sounds(film, filmRate)];
  // Small breaths count too, but a single short word is too little to recognise: it stays with its neighbour.
  const parts = pieces(phrasesOf(recording, recordingRate, 0.12), said).reduce<Phrase[]>((all, part) => {
    const last = all.at(-1);
    if (last && part.from - last.to < 0.35 && Math.min(last.to - last.from, part.to - part.from) < 0.5) last.to = part.to;
    else all.push({ ...part });
    return all;
  }, []);
  const end = shown.length * HOP;
  if (!parts.length || !shown.length) return { times: [[0, 0], [1, 1]], match: 0 };

  // For each part, every place it could start; then the best order-keeping choice for all of them together.
  const best: { score: number; from: number }[][] = [];
  const scores = parts.map(({ from, to }) => {
    const [first, length] = [Math.round(from / HOP), Math.max(4, Math.round((to - from) / HOP))];
    return shown.map((_, start) => (start + length > shown.length + 4 ? -1 : alike(said, first - AROUND, shown, start - AROUND, length + 2 * AROUND)));
  });
  parts.forEach((part, index) => {
    const length = part.to - part.from;
    const before = parts[index - 1];
    best.push(
      scores[index].map((score, start) => {
        // Far from where it was asked to be is less likely, never impossible.
        const worth = (score - 0.04 * Math.abs(start * HOP - part.from)) * Math.min(3, Math.max(0.6, length));
        if (!before) return { score: worth, from: -1 };
        const gap = part.from - before.to;
        const latest = Math.round((start * HOP - (before.to - before.from) - gap * 0.35 + 0.12) / HOP);
        const earliest = Math.max(0, Math.round((start * HOP - (before.to - before.from) - gap * 3 - 0.25) / HOP));
        let choice = { score: -Infinity, from: -1 };
        for (let at = earliest; at <= latest && at < best[index - 1].length; at += 1) if (best[index - 1][at].score > choice.score) choice = { score: best[index - 1][at].score, from: at };
        return { score: worth + choice.score, from: choice.from };
      }),
    );
  });
  let at = best.at(-1)!.reduce((top, item, index, all) => (item.score > all[top].score ? index : top), 0);
  const starts: number[] = [];
  for (let index = parts.length - 1; index >= 0; index -= 1) {
    starts.unshift(Math.max(0, at) * HOP);
    at = best[index][Math.max(0, at)].from;
  }

  const times: Times = [];
  const add = (heard: number, seen: number) => {
    const last = times.at(-1);
    if (!last || (heard > last[0] + 0.01 && seen >= last[1])) times.push([Math.round(heard * 1000) / 1000, Math.round(seen * 1000) / 1000]);
  };
  // Before his first word and after his last one the film runs at its own speed.
  const lead = Math.min(parts[0].from, starts[0]);
  if (lead > 0.05) add(parts[0].from - lead, starts[0] - lead);
  parts.forEach(({ from, to }, index) => {
    const edge = Math.min(0.06, (to - from) / 4);
    add(from + edge, starts[index] + edge);
    add(to - edge, Math.min(end, starts[index] + to - from - edge));
  });
  const [heard, seen] = times.at(-1)!;
  if (end > seen + 0.05) add(heard + end - seen, end);
  const spoken = parts.reduce((sum, { from, to }) => sum + to - from, 0);
  const match = parts.reduce((sum, { from, to }, index) => sum + (scores[index][Math.round(starts[index] / HOP)] ?? 0) * (to - from), 0) / spoken;
  return { times, match: Math.max(0, match) };
}

/** Where the film should be at a moment of the recording, and how fast it runs there. */
export function filmAt(times: Times, heard: number): { at: number; speed: number } {
  const after = times.findIndex(([time]) => time > heard);
  if (after === 0) return { at: times[0][1], speed: 0 };
  if (after < 0) return { at: times.at(-1)![1], speed: 0 };
  const [[t0, f0], [t1, f1]] = [times[after - 1], times[after]];
  const speed = (f1 - f0) / (t1 - t0);
  return { at: f0 + (heard - t0) * speed, speed };
}

/** One line of words for every phrase, shared out by how long each one lasts. A cut after a comma or full stop is preferred. */
export function shareWords(text: string, phrases: Phrase[]): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (phrases.length < 2 || words.length < phrases.length) return [words.join(' ')];
  const lengths = phrases.map(({ from, to }) => to - from);
  const total = lengths.reduce((sum, length) => sum + length, 0);
  const upTo = [0];
  for (const word of words) upTo.push(upTo.at(-1)! + word.length + 1);
  const all = upTo.at(-1)!;
  let from = 0;
  let spent = 0;
  return phrases.map((_, index) => {
    spent += lengths[index] / total;
    let to = words.length;
    if (index < phrases.length - 1) {
      let cost = Infinity;
      for (let cut = from + 1; cut <= words.length - (phrases.length - 1 - index); cut += 1) {
        const off = Math.abs(upTo[cut] / all - spent) - (/[.!?…]$/.test(words[cut - 1]) ? 0.12 : /[,;:]$/.test(words[cut - 1]) ? 0.05 : 0);
        if (off < cost) [cost, to] = [off, cut];
      }
    }
    const line = words.slice(from, to).join(' ');
    from = to;
    return line;
  });
}
