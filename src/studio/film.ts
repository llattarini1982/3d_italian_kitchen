import type { Phrase } from '@/voice/fit';

/** What a film of a step is asked to be, and how it is cut out and placed. Pure, so scripts/check-film.mjs can test it. */

/** Higgsfield makes 4 to 30 seconds. A little room after the last word, so he does not freeze on it. */
export const MAX_HEARD = 29.5;
export const filmSeconds = (heard: number) => Math.min(30, Math.max(4, Math.ceil(heard + 0.5)));
/** All videos sent along may last 30 seconds together, and his look (LOOK in StepHologram.web.tsx) takes 6. */
export const MAX_HANDS = 23.5;

const at = (seconds: number) => seconds.toFixed(1);

/** `lines` are his words, one line per phrase. */
export function filmPrompt({ phrases, lines, hands, video, seconds }: { phrases: Phrase[]; lines: string[]; hands: string; video: boolean; seconds: number }): string {
  const task = hands.replace(/\s+/g, ' ').trim().replace(/\.$/, '');
  const moments: string[] = [];
  let quiet = 0;
  const silence = (from: number, to: number) => to - from > 0.3 && moments.push(`${at(from)} to ${at(to)} seconds: silent, lips closed, he looks down and works.`);
  phrases.forEach(({ from, to }, index) => {
    silence(quiet, from);
    moments.push(`${at(from)} to ${at(to)} seconds: he looks at the camera and says "${(lines[index] ?? '').replace(/"/g, '')}"`);
    quiet = to;
  });
  silence(quiet, seconds);
  return [
    'The same man as in Video 1, with exactly the same face, black cap with orange leather patch, tattoos, striped Italian apron and black watch. Video 1 shows only how he looks, first whole and then his face: his place, pose and background there do not matter. His face is the face of Video 1: the same smooth, rested skin, the same full cheeks and the same open, rested eyes, in soft, even light from the front. The apron is plain stripes with no writing.',
    'Behind him is nothing but one flat, evenly lit, pure magenta colour (#FF00FF), without shadows. The worktop he stands behind is covered in the same flat magenta, so only he, the food and the tools can be seen. Nothing on him or the food is magenta, and no pink light falls on him.',
    'One continuous shot, static camera, no cuts, no zoom. Framed from above his cap down to the worktop, centred, with both elbows, all food and all tools inside the frame and empty space at both sides.',
    video
      ? `He does what the hands do in Video 2${task ? `: ${task}` : ''}. Copy only the hands, tools, food and movement from Video 2, not its kitchen, person or camera movement.`
      : `While he talks he does this with his hands: ${task}`,
    `He speaks Audio 1 word for word, with lips, jaw and cheeks precisely matching every word and closed in the silences. Exactly the timing and pauses of Audio 1:\n${moments.join('\n')}`,
    'Boards and bowls, and a pan if his hands use one, stand flat on the worktop at the bottom of the picture, side by side, and never in the air: he never lifts, holds or carries a board. Whatever he cuts lies on a wooden chopping board on the worktop, with nothing in front of it, and he reaches down to it.',
    'Natural relaxed movement, blinking and breathing. Natural bare hands with five fingers, no gloves. Realistic food, realistic colours, soft front light. No music, no text, nothing else in frame.',
  ].join('\n\n');
}

/** Share of a pixel that is the magenta background, as in VideoHologram's shader: red and blue both above green. */
export const isBackground = (r: number, g: number, b: number) => Math.min(r, b) - g > 70;

/**
 * The kitchen's frame for him, in pixels (KITCHEN_FRAME.packed): the row of his cap, the row where the worktop begins,
 * and the row on the worktop where the front of his board rests.
 */
export const FRAME = { width: 496, height: 624, cap: 95, counter: 422, front: 460 };
/** The part of the film that fills the kitchen's frame, as [left, bottom, width, height] in shares of the film. */
export type Cut = [number, number, number, number];
export type Shape = { width: number; height: number; top: number; bottom: number; left: number; right: number };

/** What is not background in one small picture of the film, or null when there is nobody or no background. */
export function shapeOf(pixels: Uint8ClampedArray, width: number, height: number): Shape | null {
  const rows = new Uint32Array(height);
  const columns = new Uint32Array(width);
  let solid = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      if (isBackground(pixels[i], pixels[i + 1], pixels[i + 2])) continue;
      rows[y] += 1;
      columns[x] += 1;
      solid += 1;
    }
  }
  const share = solid / (width * height);
  // Specks do not count.
  const [row, column] = [Math.max(2, width * 0.03), Math.max(2, height * 0.03)];
  const [top, left] = [rows.findIndex((count) => count > row), columns.findIndex((count) => count > column)];
  if (share < 0.08 || share > 0.85 || top < 0 || left < 0) return null;
  const last = (counts: Uint32Array, least: number) => counts.length - [...counts].reverse().findIndex((count) => count > least);
  return { width, height, top, bottom: last(rows, row), left, right: last(columns, column) };
}

/** Puts his cap at its usual height and the front of his work on the worktop. */
export function cutOf(shapes: Shape[]): Cut {
  const { width, height } = shapes[0];
  const middle = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
  // The highest his cap comes and the lowest his work goes, but not one stray picture.
  const top = [...shapes.map((shape) => shape.top)].sort((a, b) => a - b)[Math.floor(shapes.length * 0.2)];
  const bottom = middle(shapes.map((shape) => shape.bottom));
  const centre = middle(shapes.map((shape) => (shape.left + shape.right) / 2));
  const scale = (FRAME.front - FRAME.cap) / Math.max(1, bottom - top);
  const [across, down] = [FRAME.width / scale, FRAME.height / scale];
  return [(centre - across / 2) / width, 1 - (bottom + (FRAME.height - FRAME.front) / scale) / height, across / width, down / height];
}

/** Larger or smaller, with his work staying on the worktop. */
export function resize([left, bottom, width, height]: Cut, factor: number): Cut {
  const front = 1 - FRAME.front / FRAME.height;
  return [left + (width - width / factor) / 2, bottom + front * (height - height / factor), width / factor, height / factor];
}

/** His size and height as set in the studio, on top of the automatic place, and the way back. */
export function place(auto: Cut, size: number, shift: number): Cut {
  const [left, bottom, width, height] = resize(auto, size);
  return [left, bottom - shift * height, width, height];
}
export const autoOf = ([left, bottom, width, height]: Cut, size: number, shift: number): Cut => resize([left, bottom + shift * height, width, height], 1 / size);

/** 16-bit mono WAV, the one sound format Higgsfield takes from a page. Silence fills it up to `seconds`. */
export function wav(samples: Float32Array, rate: number, seconds: number, gain = 1): Blob {
  const count = Math.round(rate * seconds);
  const view = new DataView(new ArrayBuffer(44 + count * 2));
  const text = (offset: number, value: string) => [...value].forEach((letter, index) => view.setUint8(offset + index, letter.charCodeAt(0)));
  text(0, 'RIFF');
  view.setUint32(4, 36 + count * 2, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, count * 2, true);
  for (let i = 0; i < Math.min(count, samples.length); i += 1) view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i] * gain)) * 32767, true);
  return new Blob([view], { type: 'audio/wav' });
}
