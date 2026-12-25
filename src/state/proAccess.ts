import { router } from 'expo-router';

import { isOwnRecipe } from '@/data/recipes';

/** Recipes that are ready to cook today, next to the ones published in Chef Studio. Every other recipe shows "Coming soon" and cannot be opened. */
export const OPEN_RECIPE_IDS = ['spaghetti-alla-carbonara'] as const;

export function isComingSoon(id: string): boolean {
  return !isOwnRecipe(id) && !(OPEN_RECIPE_IDS as readonly string[]).includes(id);
}

/** Opens a recipe from a list: nothing for coming-soon recipes, the paywall for locked Pro ones. */
export function openRecipe(id: string, isPro: boolean) {
  if (isComingSoon(id)) return;
  router.push(isRecipeLocked(id, isPro) ? '/paywall' : `/recipe/${id}`);
}

/** Recipes that stay free for everyone, like the ones published in Chef Studio. Every other recipe is part of Italian Kitchen Pro. */
export const FREE_RECIPE_IDS = ['tagliatelle-al-ragu', 'spaghetti-alla-carbonara'] as const;

/** Ask the Chef questions a free user can ask per app session. */
export const FREE_ASK_CHEF_QUESTIONS = 2;

export function isFreeRecipe(id: string): boolean {
  return isOwnRecipe(id) || (FREE_RECIPE_IDS as readonly string[]).includes(id);
}

/** True when this recipe needs Italian Kitchen Pro and the user doesn't have it. */
export function isRecipeLocked(id: string, isPro: boolean): boolean {
  return !isPro && !isFreeRecipe(id);
}

let askedThisSession = 0;

/** Ask the Chef questions asked so far in this app session. */
export function getAskedThisSession() {
  return askedThisSession;
}

export function recordAskChefQuestion() {
  askedThisSession += 1;
}

/** True when a free user has used up the free Ask the Chef questions for this session. */
export function isAskChefLimitReached(isPro: boolean) {
  return !isPro && askedThisSession >= FREE_ASK_CHEF_QUESTIONS;
}
