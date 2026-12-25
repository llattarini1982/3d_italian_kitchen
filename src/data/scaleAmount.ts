import type { Ingredient, Recipe } from './types';

/** Units that are written differently for one and for several. Others (g, ml, tbsp) never change. */
const PLURALS: Record<string, string> = { clove: 'cloves', ball: 'balls', handful: 'handfuls', pinch: 'pinches', leaf: 'leaves' };
const SINGULARS = Object.fromEntries(Object.entries(PLURALS).map(([one, many]) => [many, one]));

/**
 * Rewrites a recipe amount for a different number of people: ('400 g', 4, 6) gives '600 g'.
 * Weights and volumes round to the nearest 5, everything else to the nearest half.
 * Amounts that do not start with a plain number ('to taste', '1/2 cup', '2-3') are returned as written.
 */
export function scaleAmount(amount: string, fromPeople: number, toPeople: number): string {
  const match = /^(\d+(?:\.\d+)?)(?:\s*([a-z].*))?$/i.exec(amount.trim());
  if (!match || fromPeople === toPeople || !(fromPeople > 0)) return amount;
  const exact = (Number(match[1]) * toPeople) / fromPeople;
  const unit = match[2] ?? '';
  if (unit === 'g' || unit === 'ml') return `${Math.max(5, Math.round(exact / 5) * 5)} ${unit}`;

  const value = Math.max(0.5, Math.round(exact * 2) / 2);
  const whole = Math.floor(value);
  const text = `${whole || ''}${value > whole ? '½' : ''}`;
  const label = value > 1 ? (PLURALS[unit] ?? unit) : (SINGULARS[unit] ?? unit);
  return label ? `${text} ${label}` : text;
}

/**
 * How much of an ingredient for this many people.
 * Eggs in Luca's Carbonara follow his own rule: 2 people take 1 whole egg and 1 yolk, and each person more takes 1 more whole egg.
 */
export function ingredientAmount(recipe: Pick<Recipe, 'id' | 'servings'>, { name, amount }: Pick<Ingredient, 'name' | 'amount'>, people: number): string {
  if (recipe.id === 'spaghetti-alla-carbonara') {
    // His rule starts at two. One person gets just the whole egg.
    if (name === 'Egg yolks') return people > 1 ? '1' : 'none';
    if (name === 'Whole egg') return String(Math.max(1, people - 1));
  }
  return scaleAmount(amount, recipe.servings, people);
}
