import type { AddedStep, Recipe, RecipeStep, Station, StationAction, StationStep } from '../data/types';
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

/** A recipe step without the lines of its scenes that were taken out. With one scene left, it takes the name of that one. */
export function trimStep(recipeId: string, step: RecipeStep, place: number, removed: Set<string>): RecipeStep {
  const scenes = findStation(recipeId)?.steps.filter((scene) => scene.recipeStep === place) ?? [];
  const left = scenes.filter((scene) => !removed.has(scene.id));
  if (left.length === scenes.length) return step;
  const gone = scenes.flatMap(({ id, lines }) => (removed.has(id) && lines ? [lines] : []));
  const lines = step.instruction.split('\n');
  // A server copy of the recipe may be worded as one paragraph: that stays whole.
  const listed = gone.every(([, last]) => last < lines.length);
  const kept = lines.filter((_, at) => !gone.some(([first, last]) => at >= first && at <= last)).map((line, at) => line.replace(/^\d+\./, `${at + 1}.`));
  return { ...step, title: left.length === 1 ? left[0].title : step.title, instruction: listed && kept.length ? kept.join('\n') : step.instruction };
}

/** A recipe's station with the steps added in Chef Studio, and without the ones taken out there. For the same recipe always the same object. */
export function stationOf(recipe: Pick<Recipe, 'id' | 'steps' | 'added' | 'removed'>): Station | undefined {
  const station = findStation(recipe.id);
  if (!station || !(recipe.added?.length || recipe.removed?.length)) return station;
  const known = woven.get(recipe);
  if (known) return known;
  const removed = new Set(recipe.removed?.map(({ id }) => id));
  let camera = station.overview;
  let before: StationAction[][] = [];
  const made = (step: StationStep): StationStep[] => {
    const full = before.length ? { ...step, before } : step;
    before = [];
    return [full];
  };
  const steps = weave(station.steps, recipe.added ?? []).flatMap((step): StationStep[] => {
    if (!isAdded(step)) {
      if (removed.has(step.id)) {
        before.push(step.actions);
        return [];
      }
      camera = step.camera;
      // The lines of a scene that is gone are gone from the instruction too, so the later ones move up.
      const up = station.steps.reduce((sum, { id, recipeStep, lines }) => sum + (removed.has(id) && recipeStep === step.recipeStep && lines && step.lines && lines[0] < step.lines[0] ? lines[1] - lines[0] + 1 : 0), 0);
      return made({ ...step, recipeStep: recipe.steps.findIndex((item) => item.place === step.recipeStep), ...(step.lines && { lines: [step.lines[0] - up, step.lines[1] - up] as [number, number] }) });
    }
    const duration = Math.min(60, Math.max(8, Math.round(step.instruction!.split(/\s+/).length / 2.3)));
    return made({ id: step.id, title: step.title!, recipeStep: recipe.steps.findIndex((item) => item.id === step.id), duration, camera, added: true, actions: [{ do: 'chef', clip: 'talk', at: 0, for: duration }] });
  });
  const full = { ...station, steps };
  woven.set(recipe, full);
  return full;
}

/** The number, from 1, that a step's filmed clips are kept under. Added steps have none, and nobody else's number changes when steps come or go. */
export function filmedStep(recipe: Pick<Recipe, 'steps'>, index: number): number {
  const step = recipe.steps[index];
  return step?.added ? 99 : (step?.place ?? index) + 1;
}

/** The step number Ask Chef understands: the server only knows the recipe as it came. */
export function askedStep(recipe: Pick<Recipe, 'steps'>, index: number): number | undefined {
  return recipe.steps[index] && !recipe.steps[index].added ? filmedStep(recipe, index) : undefined;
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
