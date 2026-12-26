import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

import { API_URL } from '@/runtime/environment';
import { withAddedSteps } from '@/voice/scenes';
import { studioToken } from '@/voice/session';

import data from './recipes.json';
import type { AddedStep, Recipe, RemovedStep } from './types';

/**
 * Recipe data layer.
 * 1. Bundled recipes (recipes.json + photos) render at once and work offline.
 * 2. The last server response, cached on the device, replaces them at launch.
 * 3. With EXPO_PUBLIC_API_URL set, GET /api/recipes refreshes the list and the cache.
 * Recipe text lives in recipes.json so the backend seed script shares it.
 */
export type RecipeData = Omit<Recipe, 'image'> & { imageUrl?: string };

const images: Record<string, number> = {
  'tagliatelle-al-ragu': require('../../assets/images/recipes/tagliatelle-al-ragu.jpg'),
  'spaghetti-alla-carbonara': require('../../assets/images/recipes/spaghetti-alla-carbonara.jpg'),
  'lasagne-alla-bolognese': require('../../assets/images/recipes/lasagne-alla-bolognese.jpg'),
  'pappa-al-pomodoro': require('../../assets/images/recipes/pappa-al-pomodoro.jpg'),
  'fresh-pasta': require('../../assets/images/recipes/fresh-pasta.jpg'),
  'pizza-margherita': require('../../assets/images/recipes/pizza-margherita.jpg'),
  tiramisu: require('../../assets/images/recipes/tiramisu.jpg'),
};

/** A recipe Luca wrote in Chef Studio. The server only accepts ids like this for them: see backend/lib/studio.ts. */
export const isOwnRecipe = (id: string) => id.startsWith('own-');

/** Remote URL if the backend sent one (its own photos come without its address), else the bundled photo for that id, else a stock photo. */
function withImage({ imageUrl, ...recipe }: RecipeData): Recipe {
  const remote = imageUrl?.startsWith('/') ? `${API_URL}${imageUrl}` : imageUrl;
  // Only a draft of his has no photo yet. Another dish would look like a mistake.
  const stock: number = isOwnRecipe(recipe.id) ? require('../../assets/images/kitchen/luca-portrait.jpg') : images['tagliatelle-al-ragu'];
  return { ...recipe, image: remote ?? images[recipe.id] ?? stock };
}

const isText = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';
const isCount = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value > 0;

/** Server data is untrusted input: one malformed recipe must not crash a screen. */
function isRecipeData(value: any): value is RecipeData {
  return (
    !!value &&
    [value.id, value.name, value.description, value.regionId, value.regionName].every(isText) &&
    ['Pasta', 'Sauce', 'Pizza', 'Dolci'].includes(value.category) &&
    ['Easy', 'Medium', 'Hard'].includes(value.difficulty) &&
    isCount(value.timeMinutes) &&
    isCount(value.servings) &&
    Array.isArray(value.ingredients) &&
    value.ingredients.every((item: any) => isText(item?.name) && isText(item?.amount)) &&
    Array.isArray(value.steps) &&
    value.steps.length > 0 &&
    value.steps.every(
      (step: any) =>
        isText(step?.title) &&
        isText(step?.instruction) &&
        (step.timerMinutes === undefined || isCount(step.timerMinutes)),
    ) &&
    Array.isArray(value.notes) &&
    value.notes.every(isText) &&
    (value.imageUrl === undefined || (isText(value.imageUrl) && /^(https:\/\/|\/api\/)/.test(value.imageUrl)))
  );
}

const usable = (payload: unknown): Recipe[] => (Array.isArray(payload) ? payload.filter(isRecipeData).map(withImage) : []);

/** Valid recipes from a payload, or null when it is no list. A server that only has recipes from the studio adds them to the bundled ones. */
function parse(payload: unknown): Recipe[] | null {
  if (!Array.isArray(payload)) return null;
  const valid = usable(payload);
  return valid.some((recipe) => !isOwnRecipe(recipe.id)) ? valid : [...bundledRecipes, ...valid];
}

const isAddedStep = (value: any): value is AddedStep =>
  !!value && isText(value.id) && isText(value.recipeId) && typeof value.after === 'string' && [value.title, value.instruction].every((text) => text === null || isText(text));
const isRemovedStep = (value: any): value is RemovedStep => !!value && isText(value.recipeId) && isText(value.sceneId);
const parseRemoved = (payload: unknown): RemovedStep[] => (Array.isArray(payload) ? payload.filter(isRemovedStep) : []);
const parseSteps = (payload: unknown): AddedStep[] => (Array.isArray(payload) ? payload.filter(isAddedStep) : []);

export const bundledRecipes: Recipe[] = (data as RecipeData[]).map(withImage);

const CACHE_KEY = 'italian-kitchen-3d.recipes.v1';
const STEPS_KEY = 'italian-kitchen-3d.added-steps.v1';
const REMOVED_KEY = 'italian-kitchen-3d.removed-steps.v1';
let plain = bundledRecipes;
let current = bundledRecipes;
/** Without the drafts. */
let visible = bundledRecipes;
/** The studio has shown its own steps, public or not: what visitors get may no longer replace them. */
let inStudio = false;
const listeners = new Set<() => void>();

function publish(next: Recipe[], steps: AddedStep[], removed: RemovedStep[]) {
  plain = next;
  current = next.map((recipe) => withAddedSteps(recipe, steps, removed));
  visible = current.filter((recipe) => !recipe.draft);
  listeners.forEach((listener) => listener());
}

/** For Chef Studio: shows everything Luca added or took out on this device, also what visitors cannot see yet. */
export function showStudio(steps: AddedStep[], own: unknown, removed: unknown) {
  inStudio = true;
  publish([...plain.filter((recipe) => !isOwnRecipe(recipe.id)), ...usable(own)], steps, parseRemoved(removed));
}

/** A studio preview that is opened or refreshed by its address needs the unpublished steps too. */
async function download(): Promise<{ payload: any; preview: boolean } | null> {
  const token = typeof location !== 'undefined' && /[?&]preview=1/.test(location.search ?? '') ? studioToken() : null;
  if (token) {
    const response = await fetch(`${API_URL}/api/recipes?preview=1`, { headers: { Authorization: `Bearer ${token}` } });
    if (response.ok) return { payload: await response.json(), preview: true };
  }
  const response = await fetch(`${API_URL}/api/recipes`);
  return response.ok ? { payload: await response.json(), preview: false } : null;
}

async function refresh() {
  try {
    const [cached, steps, removed] = (await Promise.all([CACHE_KEY, STEPS_KEY, REMOVED_KEY].map((key) => AsyncStorage.getItem(key)))).map((text) => JSON.parse(text ?? 'null'));
    if (!inStudio && (cached || steps || removed)) publish(parse(cached) ?? plain, parseSteps(steps), parseRemoved(removed));
  } catch {
    // Unreadable cache: keep the bundled recipes.
  }
  if (!API_URL) return;
  try {
    const answer = await download();
    if (!answer || inStudio) return;
    const { recipes, steps, removed } = answer.payload ?? {};
    const fresh = parse(recipes);
    publish(fresh ?? plain, parseSteps(steps), parseRemoved(removed));
    if (answer.preview) return;
    if (fresh) await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(recipes));
    await AsyncStorage.setItem(STEPS_KEY, JSON.stringify(steps ?? []));
    await AsyncStorage.setItem(REMOVED_KEY, JSON.stringify(removed ?? []));
  } catch {
    // Offline or server down: keep what we have.
  }
}

void refresh();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Every recipe, for the lists. Only the studio asks for the drafts too. */
export function useRecipes(drafts = false): Recipe[] {
  return useSyncExternalStore(
    subscribe,
    () => (drafts ? current : visible),
    () => bundledRecipes,
  );
}

/** One recipe by id. With `fallbackId`, always returns a recipe (that one, else the first). */
export function useRecipe(id: string | undefined, fallbackId: string): Recipe;
export function useRecipe(id: string | undefined): Recipe | undefined;
export function useRecipe(id: string | undefined, fallbackId?: string): Recipe | undefined {
  const recipes = useRecipes(true);
  const found = recipes.find((recipe) => recipe.id === id);
  if (found || !fallbackId) return found;
  return recipes.find((recipe) => recipe.id === fallbackId) ?? recipes[0];
}
