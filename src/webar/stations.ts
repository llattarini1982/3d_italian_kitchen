import type { AddedStep, Recipe, Station, StationStep } from '../data/types';
import carbonara from './stations/spaghetti-alla-carbonara.json';

/** To add a recipe: write its station file, then list it here. No rendering code changes. */
export const STATIONS: Station[] = [carbonara as unknown as Station];

/** Accepts the recipe id or the short name used in links ("carbonara"). */
export function findStation(idOrSlug: string | undefined): Station | undefined {
  return STATIONS.find((station) => station.recipeId === idOrSlug || station.slug === idOrSlug);
}

/** Puts each added step right behind the scene it belongs to, oldest first, then leaves out the hidden ones. */
export function weave<T extends { id: string }>(scenes: T[], added: AddedStep[]): (T | AddedStep)[] {
  const out: (T | AddedStep)[] = [...scenes];
  for (const step of added) {
    const place = step.after ? out.findIndex((item) => item.id === step.after) : -1;
    // The scene it followed is gone from the recipe: better at the end than lost.
    out.splice(step.after && place < 0 ? out.length : place + 1, 0, step);
  }
  return out.filter((item) => !isAdded(item) || (!!item.title && !!item.instruction));
}
export const isAdded = (item: object): item is AddedStep => 'after' in item;

const woven = new WeakMap<object, Station>();

/** A recipe's station with the steps added in Chef Studio. For the same recipe always the same object. */
export function stationOf(recipe: Pick<Recipe, 'id' | 'steps' | 'added'>): Station | undefined {
  const station = findStation(recipe.id);
  if (!station || !recipe.added?.length) return station;
  const known = woven.get(recipe);
  if (known) return known;
  // The station counts the recipe's own steps only.
  const own = recipe.steps.flatMap((step, index) => (step.added ? [] : [index]));
  let camera = station.overview;
  const steps = weave(station.steps, recipe.added).map((step): StationStep => {
    if (!isAdded(step)) {
      camera = step.camera;
      return { ...step, recipeStep: own[step.recipeStep] };
    }
    const duration = Math.min(60, Math.max(8, Math.round(step.instruction!.split(/\s+/).length / 2.3)));
    return { id: step.id, title: step.title!, recipeStep: recipe.steps.findIndex((item) => item.id === step.id), duration, camera, added: true, actions: [{ do: 'chef', clip: 'talk', at: 0, for: duration }] };
  });
  const full = { ...station, steps };
  woven.set(recipe, full);
  return full;
}

/** The number, from 1, that a step's filmed clips are kept under. Added steps have none and do not count. */
export function filmedStep(recipe: Pick<Recipe, 'steps'>, index: number): number {
  return recipe.steps[index]?.added ? 99 : recipe.steps.slice(0, index + 1).filter((step) => !step.added).length;
}

/** The recipe's own words for a scene: its instruction, or the lines of it this scene shows. */
export function stepText(recipe: Recipe, step: StationStep): string {
  const text = recipe.steps[step.recipeStep]?.instruction ?? '';
  if (!step.lines) return text;
  const lines = text.split('\n');
  // A server copy of the recipe may be worded as one paragraph: then show all of it.
  if (lines.length <= step.lines[0]) return text;
  return lines
    .slice(step.lines[0], step.lines[1] + 1)
    .map((line) => line.replace(/^\d+\.\s*/, ''))
    .join('\n');
}
