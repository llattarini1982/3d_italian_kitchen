import type { Recipe, Station, StationStep } from '../data/types';
import carbonara from './stations/spaghetti-alla-carbonara.json';

/** To add a recipe: write its station file, then list it here. No rendering code changes. */
export const STATIONS: Station[] = [carbonara as unknown as Station];

/** Accepts the recipe id or the short name used in links ("carbonara"). */
export function findStation(idOrSlug: string | undefined): Station | undefined {
  return STATIONS.find((station) => station.recipeId === idOrSlug || station.slug === idOrSlug);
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
