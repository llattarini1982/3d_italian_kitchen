import type { Recipe, Station } from '../data/types';
import { scaleAmount } from '../data/scaleAmount';
import { stepText } from './stations';

/**
 * Turns what the cook says into something the app does. Pure and offline: anything it does not
 * recognise returns null and goes to the existing Ask the Chef service instead.
 */
export type AssistantAction =
  | { type: 'step'; step: number }
  | { type: 'replay' }
  | { type: 'play' }
  | { type: 'pause' }
  | { type: 'timer'; minutes: number }
  | { type: 'cancelTimer' }
  | { type: 'servings'; servings: number }
  | { type: 'ingredients' }
  | { type: 'practice' }
  | { type: 'focus'; object: string };

export type AssistantContext = {
  recipe: Recipe;
  station: Station;
  step: number;
  servings: number;
  playing: boolean;
  /** e.g. "Crisp the guanciale, 6:12 left" */
  timers: string[];
};

export type AssistantReply = { reply: string; action?: AssistantAction };

export const MAX_SERVINGS = 12;

const NUMBERS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  fifteen: 15, twenty: 20, thirty: 30, half: 0.5,
};
const SYNONYMS: Record<string, string[]> = {
  cheese: ['pecorino'], parmesan: ['pecorino'], parmigiano: ['pecorino'], pasta: ['spaghetti'], bacon: ['guanciale'],
  pancetta: ['guanciale'], pork: ['guanciale'], meat: ['guanciale'], egg: ['egg', 'yolk'], yolk: ['yolk'],
  chop: ['cut'], slice: ['cut'], dice: ['cut'], fry: ['crisp'], brown: ['crisp'], render: ['crisp'], whisk: ['mix'],
  boil: ['cook'], plate: ['serve'], toss: ['emulsify'], sauce: ['emulsify'], creamy: ['emulsify'],
};
const STOP = new Set('a an the to of in on it is i me my you we do how show what can please luca chef and for with this that should'.split(' '));

/** "slicing", "sliced", "slices" and "slice" all become the same word. */
const stem = (word: string) => word.replace(/(ing|ed|es|s)$/, '').replace(/e$/, '').replace(/(.)\1$/, '$1');
const words = (text: string) => (text.toLowerCase().match(/[a-zà-ù]+/g) ?? []).filter((word) => !STOP.has(word));

function terms(text: string): Set<string> {
  const out = new Set<string>();
  for (const word of words(text)) {
    out.add(stem(word));
    for (const [key, others] of Object.entries(SYNONYMS)) if (stem(key) === stem(word)) others.forEach((other) => out.add(stem(other)));
  }
  return out;
}

function numberIn(text: string): number | null {
  const digits = /\d+(?:\.\d+)?/.exec(text);
  if (digits) return Number(digits[0]);
  const word = text.split(/[^a-z]+/).find((item) => item in NUMBERS);
  return word ? NUMBERS[word] : null;
}

function findIngredients(recipe: Recipe, text: string) {
  const asked = terms(text);
  const hits = recipe.ingredients.filter((item) => words(item.name).some((word) => asked.has(stem(word))));
  // "yolks" should not also bring back the whole egg.
  return /yolk/.test(text) ? hits.filter((item) => /yolk/i.test(item.name)) : hits;
}

function findStep(context: AssistantContext, text: string): number {
  const asked = terms(text);
  let best = -1;
  let bestScore = 0;
  context.station.steps.forEach((step, index) => {
    const title = words(step.title).map(stem);
    const body = words(stepText(context.recipe, step)).map(stem);
    const score = [...asked].reduce((sum, word) => sum + (title.includes(word) ? 3 : body.includes(word) ? 1 : 0), 0);
    if (score > bestScore) [best, bestScore] = [index, score];
  });
  return best;
}

const people = (count: number) => `${count} ${count === 1 ? 'person' : 'people'}`;

export function interpret(input: string, context: AssistantContext): AssistantReply | null {
  const text = input.toLowerCase().replace(/[’']/g, "'").replace(/^\s*(hey |ciao |ok )?(luca|chef)[,!. ]*/, '').trim();
  const { recipe, station, step, servings } = context;
  const steps = station.steps;
  const amountOf = (item: Recipe['ingredients'][number]) => scaleAmount(item.amount, recipe.servings, servings);
  const goTo = (index: number, lead: string): AssistantReply => ({
    reply: `${lead} ${stepText(recipe, steps[index]).replace(/\n/g, ' ')}`,
    action: { type: 'step', step: index },
  });

  if (/\btimer/.test(text)) {
    if (/\b(stop|cancel|clear|remove)\b/.test(text)) return { reply: 'Timer stopped.', action: { type: 'cancelTimer' } };
    const amount = numberIn(text);
    if (/\b(how long|how much|left|remaining|check)\b/.test(text)) {
      return { reply: context.timers.length ? context.timers.join('. ') : 'No timer is running.' };
    }
    if (amount === null || amount <= 0) return { reply: 'For how many minutes?' };
    const minutes = /\bhour/.test(text) ? amount * 60 : /\bsecond/.test(text) ? amount / 60 : amount;
    if (minutes > 24 * 60) return { reply: 'That is too long for me. Try something under a day.' };
    return { reply: `Timer set for ${amount} ${/\bhour/.test(text) ? 'hour' : /\bsecond/.test(text) ? 'second' : 'minute'}${amount === 1 ? '' : 's'}.`, action: { type: 'timer', minutes } };
  }
  if (/\b(servings?|portions?|cook(ing)? for|people)\b/.test(text) && numberIn(text) !== null) {
    const wanted = Math.round(numberIn(text)!);
    if (wanted < 1 || wanted > MAX_SERVINGS) return { reply: `I can cook this for 1 to ${MAX_SERVINGS} people.` };
    return { reply: `Now cooking for ${people(wanted)}. I changed every amount.`, action: { type: 'servings', servings: wanted } };
  }
  if (/\bhow many (people|servings|portions)\b/.test(text)) return { reply: `We are cooking for ${people(servings)}.` };

  if (/\b(replace|substitute|swap|instead of|without|alternative)\b/.test(text)) {
    const [item] = findIngredients(recipe, text);
    if (item?.chefTip) return { reply: item.chefTip };
    return null;
  }
  if (/\b(how (much|many)|amount|quantity)\b/.test(text)) {
    const items = findIngredients(recipe, text);
    if (items.length) {
      const object = station.objects.find((candidate) => candidate.ingredient === items[0].name);
      return {
        reply: `For ${people(servings)}: ${items.map((item) => `${item.name}, ${amountOf(item)}`).join('; ')}.`,
        ...(object ? { action: { type: 'focus' as const, object: object.id } } : null),
      };
    }
  }
  if (/\bingredients?\b/.test(text)) {
    return {
      reply: `For ${people(servings)} you need ${recipe.ingredients.map((item) => `${item.name}, ${amountOf(item)}`).join('; ')}.`,
      action: { type: 'ingredients' },
    };
  }
  if (/\b(practi[cs]e|quiz|test me)\b/.test(text)) return { reply: 'Va bene, your turn. Show me what you learned!', action: { type: 'practice' } };
  if (/\b(what step|which step|where are we)\b/.test(text)) return { reply: `Step ${step + 1} of ${steps.length}: ${steps[step].title}.` };
  if (/\b(repeat|again|replay|say that|last instruction)\b/.test(text)) {
    return { reply: stepText(recipe, steps[step]).replace(/\n/g, ' '), action: { type: 'replay' } };
  }
  if (/\b(next|continue|go on|done|finished)\b/.test(text) && !/\bnot\b/.test(text)) {
    return step < steps.length - 1 ? goTo(step + 1, `${steps[step + 1].title}.`) : { reply: 'That was the last step. Buon appetito!' };
  }
  if (/\b(previous|go back|back|before)\b/.test(text)) {
    return step > 0 ? goTo(step - 1, `Back to: ${steps[step - 1].title}.`) : { reply: 'We are at the first step.' };
  }
  const numbered = /\bstep (\w+)/.exec(text);
  if (numbered) {
    const index = (numberIn(numbered[1]) ?? 0) - 1;
    if (index >= 0 && index < steps.length) return goTo(index, `${steps[index].title}.`);
  }
  if (/^(pause|stop|wait|hold on)\b/.test(text)) return { reply: 'I will wait.', action: { type: 'pause' } };
  if (/^(play|start|resume|go)\b/.test(text)) return { reply: 'Andiamo!', action: { type: 'play' } };
  if (/\b(show|demonstrate|how (do|to|should))\b/.test(text)) {
    const index = findStep(context, text);
    if (index >= 0) return goTo(index, 'Watch.');
  }
  return null;
}
