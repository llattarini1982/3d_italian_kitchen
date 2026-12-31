import type { AddedStep, Recipe, RecipeStep, RemovedStep } from '../data/types';
import { findStation, isAdded, stationOf, trimStep, weave } from '../webar/stations';

import { CARBONARA, CHEERS } from './scripts';

/**
 * What Luca can record for a recipe. A recording belongs to a scene id, never to a position in a list:
 * the Carbonara has seven WebAR scenes but six recipe steps, and either can change without moving his voice.
 */
export type RecordingType = 'welcome' | 'cooking_step' | 'ingredient' | 'cooking_tip' | 'substitution' | 'encouragement' | 'conclusion';

export type VoiceScene = {
  id: string;
  type: RecordingType;
  title: string;
  /** Cooking scenes: place in the running order, from 1. */
  number?: number;
  /** Cooking scenes: the recipe step they belong to, from 0. */
  recipeStep?: number;
  /** Ingredient scenes: the ingredient's name in the recipe. */
  ingredient?: string;
  /** A step or tip added in the studio: visitors get it only while a recording of it is live. */
  added?: boolean;
};

export const LANGUAGES = [
  { id: 'en', name: 'English' },
  { id: 'it', name: 'Italiano' },
] as const;
// To add Spanish, French, German or Portuguese, add a line above. The database already accepts es, fr, de and pt.
export type Language = (typeof LANGUAGES)[number]['id'];

/** Played when a scene has no recording in the visitor's language. `null` turns this off. */
export const FALLBACK_LANGUAGE: Language | null = 'en';

type RecipeText = Pick<Recipe, 'id' | 'added' | 'removed' | 'name' | 'description' | 'steps' | 'ingredients' | 'notes'>;

export const slug = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);

/** The recipe's cooking scenes: its WebAR scenes when it has them, otherwise its steps. */
export function cookingScenes(recipe: Pick<Recipe, 'id' | 'steps' | 'added' | 'removed'>): VoiceScene[] {
  const station = stationOf(recipe);
  const scenes = station
    ? station.steps.map(({ id, title, recipeStep, added }) => ({ id, title, recipeStep, added }))
    : recipe.steps.map(({ id, title, added }, recipeStep) => ({ id: id ?? slug(title), title, recipeStep, added }));
  const seen = new Map<string, number>();
  return scenes.map((scene, index) => {
    // Two steps called "Rest" stay apart: rest, rest-2.
    const count = (seen.get(scene.id) ?? 0) + 1;
    seen.set(scene.id, count);
    return { ...scene, id: count > 1 ? `${scene.id}-${count}` : scene.id, type: 'cooking_step', number: index + 1 };
  });
}

/** The recipe with the steps Luca added, each in its place among the cooking scenes, and without the ones he took out. */
export function withAddedSteps<R extends Pick<Recipe, 'id' | 'steps' | 'added' | 'removed'>>(recipe: R, all: AddedStep[], gone: RemovedStep[] = []): R {
  const added = all.filter((step) => step.recipeId === recipe.id);
  const away = new Set(gone.filter((step) => step.recipeId === recipe.id).map((step) => step.sceneId));
  if (!added.length && !away.size) return recipe;
  const scenes = cookingScenes(recipe);
  const woven = weave(scenes, added);
  // A recipe without a single step cannot be cooked: then nothing is taken out.
  if (woven.every((item) => away.has(item.id))) away.clear();
  const steps = new Map<string | number, RecipeStep>();
  const keep = (place: number, id?: string) => {
    if (recipe.steps[place] && !steps.has(place)) steps.set(place, { ...trimStep(recipe.id, recipe.steps[place], place, away), place, ...(id && { id }) });
  };
  for (const item of woven) {
    if (away.has(item.id)) continue;
    if (isAdded(item)) steps.set(item.id, { id: item.id, title: item.title!, instruction: item.instruction!, added: true });
    // One recipe step can hold several scenes: it counts from the first. Without a station the scene id is written down,
    // because of two steps with the same name the second would inherit the recordings of the first.
    else keep(item.recipeStep!, findStation(recipe.id) ? undefined : item.id);
  }
  recipe.steps.forEach((_, place) => scenes.some((scene) => scene.recipeStep === place) || keep(place));
  return { ...recipe, steps: [...steps.values()], added, removed: scenes.filter((scene) => away.has(scene.id)).map(({ id, title }) => ({ id, title })) };
}

/** What makes a recipe complete: the welcome, every cooking scene and the goodbye. */
export function coreScenes(recipe: Pick<Recipe, 'id' | 'steps' | 'added' | 'removed'>): VoiceScene[] {
  return [
    { id: 'welcome', type: 'welcome', title: 'Recipe introduction' },
    ...cookingScenes(recipe),
    { id: 'conclusion', type: 'conclusion', title: 'Recipe conclusion' },
  ];
}

/** Said on the recipe page, above the ingredients. The kitchen's own greeting is `welcome`. */
export const RECIPE_PAGE = 'recipe-page';
export const recipePageLine = (recipeName: string) =>
  `Ciao! I am Chef Luca. Tap an ingredient and I will tell you about it, or let me walk you through all of them for ${recipeName}.`;

export const ingredientScene = (name: string) => `ingredient-${slug(name)}`;

export function extraScenes(recipe: Pick<Recipe, 'ingredients' | 'notes'>): VoiceScene[] {
  return [
    { id: RECIPE_PAGE, type: 'welcome', title: 'Recipe page introduction' },
    ...recipe.ingredients.map(({ name }): VoiceScene => ({ id: ingredientScene(name), type: 'ingredient', title: name, ingredient: name })),
    ...recipe.notes.map((_, index): VoiceScene => ({ id: `tip-${index + 1}`, type: 'cooking_tip', title: `Cooking tip ${index + 1}` })),
    { id: 'common-mistakes', type: 'cooking_tip', title: 'Common mistakes' },
    { id: 'substitutions', type: 'substitution', title: 'Ingredient substitutions' },
    ...CHEERS.map((_, index): VoiceScene => ({ id: `encouragement-${index + 1}`, type: 'encouragement', title: `Encouragement ${index + 1}` })),
  ];
}

/** The tips and encouragements Luca added, oldest first: their ids begin with the time. The first name given for one counts. */
export function ownTips(named: { sceneId: string; title: string }[]): VoiceScene[] {
  const names = new Map<string, string>();
  for (const { sceneId, title } of named) if (/^(tip|encouragement)-own-/.test(sceneId) && !names.has(sceneId)) names.set(sceneId, title);
  const age = (id: string) => id.split('-own-')[1];
  return [...names]
    .map(([id, title]): VoiceScene => ({ id, type: id.startsWith('tip') ? 'cooking_tip' : 'encouragement', title, added: true }))
    .sort((a, b) => (age(a.id) < age(b.id) ? -1 : 1));
}

/** What he says after a right answer in Practice, counted from 0: the three that come with the app, then his own, then again. */
export function cheerAt(count: number, own: VoiceScene[]): string {
  const ids = [...CHEERS.map((_, index) => `encouragement-${index + 1}`), ...own.filter((scene) => scene.type === 'encouragement').map((scene) => scene.id)];
  return ids[count % ids.length];
}

/** The 3D Kitchen shows recipe steps. One step can hold several scenes: they are heard one after the other. */
export function scenesOfStep(recipe: Pick<Recipe, 'id' | 'steps' | 'added' | 'removed'>, recipeStep: number): string[] {
  const own = cookingScenes(recipe).filter((scene) => scene.recipeStep === recipeStep).map((scene) => scene.id);
  return recipeStep === recipe.steps.length - 1 ? [...own, 'conclusion'] : own;
}

/** What he says in a recording, where the text saved with it is not word for word. A new recording has a new path and brings its own text. */
const SPOKEN: Record<string, string> = {
  'voice-recordings/spaghetti-alla-carbonara/en/step-ed71c016-7680/20261229061058-7d7c23a7.m4a': "Now, let's add the black pepper. We need a lot, a lot, a lot!",
  'voice-recordings/spaghetti-alla-carbonara/en/cook-pasta/20261229090506-617e9151.m4a':
    "Now, let's keep an eye on the guanciale. And once it is crispy, I can see the oil fat running through the pan. Switch off the fire and remove the guanciale.",
  'voice-recordings/spaghetti-alla-carbonara/en/emulsify/20261224151616-aa66faeb.m4a':
    "Now, after we removed the guanciale (okay, we will use it later), let's add some white wine to the pan and leave the fire very low.",
  'voice-recordings/spaghetti-alla-carbonara/en/step-da7084cf-116e/20261230125520-ae17e3ac.m4a':
    "Now, let's choose our pasta! Today, I've decided to go with spaghetti. But you? You can choose paccheri, bucatini, rigatoni… whatever makes your heart happy! Even some beautiful homemade fresh egg pasta. Remember: in my kitchen, we cook with love.",
};

/** Scenes whose card shows his recording. The other steps still show the recipe's own text. */
const SPOKEN_CARDS = ['mix-eggs', 'step-ed71c016-7680', 'cook-pasta', 'emulsify', 'step-da7084cf-116e', 'serve', 'step-d48c4af0-e5f4'];

/** What the 3D Kitchen's card shows for a step: the name and the words of Luca's recording, so people read what they hear. */
export function cardOfStep(recipe: Pick<Recipe, 'id' | 'steps' | 'added' | 'removed'>, recipeStep: number, find: (sceneId: string) => (Pick<Take, 'title' | 'script'> & { path?: string }) | undefined): { title: string; words: string } {
  const step = recipe.steps[recipeStep];
  const scenes = cookingScenes(recipe).filter((scene) => scene.recipeStep === recipeStep);
  const take = scenes.length === 1 && SPOKEN_CARDS.includes(scenes[0].id) ? find(scenes[0].id) : undefined;
  const words = (SPOKEN[take?.path ?? ''] ?? take?.script)?.trim().replace(/\s*\n\s*/g, '\n');
  if (!words) return { title: step.title, words: step.instruction.trim() };
  // The kitchen counts the steps itself: a number typed in front of the name goes.
  return { title: (!step.added && take?.title?.trim().replace(/^\d+\s*[.)]\s*(?=\S)/, '')) || step.title, words };
}

/** The words that ship with the app. `translate` is true when only English exists so far. */
export function starterScript(recipe: RecipeText, scene: VoiceScene, language: Language): { text: string; translate: boolean } {
  if (scene.type === 'encouragement') return { text: CHEERS[Number(scene.id.split('-')[1]) - 1]?.[language] ?? '', translate: false };
  const written = recipe.id === 'spaghetti-alla-carbonara' ? CARBONARA[scene.id]?.[language] : undefined;
  if (written) return { text: written, translate: false };
  const english = fromRecipe(recipe, scene);
  return { text: english, translate: language !== 'en' && !!english };
}

function fromRecipe(recipe: RecipeText, scene: VoiceScene): string {
  switch (scene.type) {
    case 'welcome':
      if (scene.id === RECIPE_PAGE) return recipePageLine(recipe.name);
      return `Ciao, bella gente! Welcome to The Sound of Love. I'm Luca, and today we're going to prepare ${recipe.name}.\n${recipe.description}\nAre you ready? Andiamo!`;
    case 'cooking_step':
      return (recipe.steps[scene.recipeStep ?? -1]?.instruction ?? '').replace(/^\d+\.\s*/gm, '').trim();
    case 'conclusion':
      return `And that's our ${recipe.name}. Made with passion, served with love.\nBuon appetito!`;
    case 'ingredient':
      return recipe.ingredients.find((item) => item.name === scene.ingredient)?.chefTip ?? '';
    case 'cooking_tip':
      return recipe.notes[Number(scene.id.match(/^tip-(\d+)$/)?.[1]) - 1] ?? '';
    default:
      return '';
  }
}

/** Trim in seconds, volume, and `clean` for the low-rumble filter. Applied while playing: the file never changes. */
export type Edits = { start: number; end: number; gain: number; clean: boolean };

export type Take = {
  sceneId: string;
  title?: string;
  language: string;
  path: string;
  duration: number;
  edits: Edits | null;
  /** The words he reads. */
  script?: string;
  /** An unpublished recording, which needs the studio sign-in to load. */
  preview?: boolean;
  /** A film made in the studio for this very recording. */
  film?: VoiceFilm;
};

/** `times` pairs seconds of the recording with seconds of the film. `cut` is the part of the film to show (src/studio/film.ts). */
export type VoiceFilm = { url: string; times: [number, number][]; cut: [number, number, number, number] };

export function pickTake(takes: Take[], sceneId: string, language: string, fallback: string | null = FALLBACK_LANGUAGE): Take | undefined {
  const of = (wanted: string | null) => takes.find((take) => take.sceneId === sceneId && take.language === wanted);
  return of(language) ?? of(fallback);
}

/** Whose voice a scene uses. `wait` is silence while we still find out, so nobody starts talking and is cut off. */
export function voiceSource({ loading, takes, failed, recorded }: { loading: boolean; takes: number; failed: boolean; recorded: boolean }): 'wait' | 'mine' | 'clip' | 'speech' {
  if (loading) return 'wait';
  if (takes > 0 && !failed) return 'mine';
  return recorded ? 'clip' : 'speech';
}
