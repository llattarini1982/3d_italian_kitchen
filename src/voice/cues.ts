/**
 * What Luca's hands do while he speaks, read from the words he recorded. A step added in Chef Studio gets its
 * movements the same way as the ones that came with the app. Pure, so scripts/check-voice.mjs can test it.
 * Names are the clips inside assets/models/chef/luca-speaking.glb.
 */
export type Move = 'talk' | 'wave' | 'point' | 'show' | 'kiss' | 'chop' | 'mix' | 'stir' | 'toss' | 'pour' | 'sprinkle' | 'lift';
/** `at` is how much of the text has been said by then, 0 to 1. */
export type Cue = { at: number; move: Move };

const LIQUID = '(water|wine|oil|cream|milk|stock|broth|mixture|sauce|acqua|vino|olio|panna|latte|brodo|crema|salsa)';
const FOOD = '(pasta|spaghetti|them|it|guanciale|li|lo|la)';
/** English and Italian. The first line that fits a phrase wins, so exact actions come before general ones. */
const MOVES: [Move, RegExp][] = [
  ['chop', /\b(cut|slic\w+|chop\w*|dic(e|ing)|minc\w+|tagli\w+|affett\w+|trit\w+)\b/],
  ['toss', /\b(toss\w*|mantec\w+|salta(te|re)?)\b/],
  ['mix', /\b(mix|mixing|whisk\w*|beat|knead\w*|mescol\w+|sbatt\w+|impast\w+)\b/],
  ['pour', new RegExp(`\\b(pour\\w*|versa\\w*)\\b|\\b(add|splash|aggiung\\w+)\\b.*\\b${LIQUID}\\b|\\b(un po'? di|a little) .*\\b(water|acqua)\\b`)],
  ['lift', new RegExp(`\\b(move|remove|drain|lift|take out|transfer|scol\\w+|togli\\w*|sposta\\w*)\\b.*\\b${FOOD}\\b|\\bdrain\\w*\\b|\\bscol\\w+\\b`)],
  ['stir', /\b(stir\w*|cook|fry\w*|crisp|saut[eé]\w*|simmer\w*|boil\w*|heat|pan|melt\w*|gira\w*|cuoc\w+|rosol\w+|soffrigg\w+|padella|boll\w+)\b/],
  ['sprinkle', /\b(add|sprinkle\w*|season|grate|grind|crumble|finish with|aggiung\w+|cosparg\w+|grattugia(te|re)?|finite con)\b/],
  ['point', /\b(remember|never|secret|please|do ?n[o']?t|no cream|suggestion|ricord\w+|mai|segreto|per favore|niente)\b/],
  ['show', /\b(ingredients|counter|look at|table|serve|plate|ingredienti|guard\w+|tavola|servite|piatto)\b/],
  ['kiss', /\b(mamma mia|perfetto|bravissim\w+|buon appetito|passion\w*|sound of love|suono dell'amore)\b/],
  ['wave', /\b(ciao|welcome|see you|benvenut\w+|a presto)\b/],
  ['talk', /\b(today|chef luca|i'm luca|sono luca|thank|oggi|grazie)\b/],
];
const GESTURES: readonly Move[] = ['talk', 'wave', 'point', 'show', 'kiss'];

export function cuesOf(script: string): Cue[] {
  const text = script.toLowerCase().replace(/[‘’]/g, "'");
  const cues: Cue[] = [];
  // A phrase ends at a stop, a comma, or before "and", so "add water and stir" is two movements.
  for (const { 0: phrase, index } of text.matchAll(/(?:(?!\s(?:and|then|e|poi)\s)[^.!?\n,;:])+/g)) {
    const move = MOVES.find(([, words]) => words.test(phrase))?.[0];
    // Words without an action of their own belong to the one before.
    if (move ? move !== cues.at(-1)?.move : !cues.length && phrase.trim()) cues.push({ at: index / text.length, move: move ?? 'talk' });
  }
  return cues;
}

/** The movement for this moment. `said` is null while he is silent: then he goes on with the step's last cooking movement. */
export function moveAt(cues: Cue[], said: number | null): Move | 'idle' {
  if (said === null) return cues.findLast(({ move }) => !GESTURES.includes(move))?.move ?? 'idle';
  return cues.findLast(({ at }) => at <= said)?.move ?? cues[0]?.move ?? 'talk';
}
