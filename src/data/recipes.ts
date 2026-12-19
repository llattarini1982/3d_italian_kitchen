import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

import { API_URL } from '@/runtime/environment';

import data from './recipes.json';
import type { Recipe } from './types';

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

/** Remote URL if the backend sent one, else the bundled photo for that id, else a stock photo. */
function withImage({ imageUrl, ...recipe }: RecipeData): Recipe {
  return { ...recipe, image: imageUrl ?? images[recipe.id] ?? images['tagliatelle-al-ragu'] };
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
    (value.imageUrl === undefined || (isText(value.imageUrl) && value.imageUrl.startsWith('https://')))
  );
}

/** Valid recipes from a payload, or null when there is nothing usable. */
function parse(payload: unknown): Recipe[] | null {
  if (!Array.isArray(payload)) return null;
  const valid = payload.filter(isRecipeData).map(withImage);
  return valid.length ? valid : null;
}

export const bundledRecipes: Recipe[] = (data as RecipeData[]).map(withImage);

const CACHE_KEY = 'italian-kitchen-3d.recipes.v1';
let current = bundledRecipes;
const listeners = new Set<() => void>();

function publish(next: Recipe[]) {
  current = next;
  listeners.forEach((listener) => listener());
}

async function refresh() {
  try {
    const cached = parse(JSON.parse((await AsyncStorage.getItem(CACHE_KEY)) ?? 'null'));
    if (cached) publish(cached);
  } catch {
    // Unreadable cache: keep the bundled recipes.
  }
  if (!API_URL) return;
  try {
    const response = await fetch(`${API_URL}/api/recipes`);
    if (!response.ok) return;
    const payload = (await response.json())?.recipes;
    const fresh = parse(payload);
    if (!fresh) return;
    publish(fresh);
    await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(payload));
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

export function useRecipes(): Recipe[] {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => bundledRecipes,
  );
}

/** One recipe by id. With `fallbackId`, always returns a recipe (that one, else the first). */
export function useRecipe(id: string | undefined, fallbackId: string): Recipe;
export function useRecipe(id: string | undefined): Recipe | undefined;
export function useRecipe(id: string | undefined, fallbackId?: string): Recipe | undefined {
  const recipes = useRecipes();
  const found = recipes.find((recipe) => recipe.id === id);
  if (found || !fallbackId) return found;
  return recipes.find((recipe) => recipe.id === fallbackId) ?? recipes[0];
}
