import type { Recipe } from '@/data/types';
import { cookingScenes, coreScenes, extraScenes, FALLBACK_LANGUAGE, LANGUAGES, ownTips, RECIPE_PAGE, type Language, type VoiceScene } from '@/voice/scenes';
import { findStation } from '@/webar/stations';

import type { Recording, StudioData } from './api';

export const slotOf = (recipeId: string, sceneId: string, language: string) => `${recipeId}|${sceneId}|${language}`;

/** The recordings of one scene in one language, newest first. */
export function takesOf(data: StudioData, recipeId: string, sceneId: string, language: string) {
  const versions = data.recordings.filter((item) => item.recipeId === recipeId && item.sceneId === sceneId && item.language === language);
  return { versions, active: versions.find((item) => item.active), live: versions.find((item) => item.status === 'published') };
}

/** What he reads for a scene, if it was written in the studio. A tip of his own has no other text, so it shows the one from the other language. */
export function writtenScript(data: StudioData, recipeId: string, scene: VoiceScene, language: string) {
  const all = data.scripts.filter((item) => item.recipeId === recipeId && item.sceneId === scene.id);
  const saved = all.find((item) => item.language === language)?.script;
  return { saved, other: scene.added && scene.type !== 'cooking_step' ? all[0]?.script : undefined };
}

/** How far a recipe is, counted from what is really stored. Complete means welcome, every cooking scene and goodbye. */
export function progressOf(recipe: Recipe, language: Language, data: StudioData) {
  const renamed = (scene: VoiceScene, wanted: string | null) => data.titles.find((item) => item.recipeId === recipe.id && item.sceneId === scene.id && item.language === wanted)?.title;
  const core = coreScenes(recipe).map((scene) => ({ ...scene, title: renamed(scene, language) ?? renamed(scene, FALLBACK_LANGUAGE) ?? scene.title }));
  const rank = (item: { language: string }) => (item.language === language ? 0 : item.language === FALLBACK_LANGUAGE ? 1 : 2);
  const extras = [...extraScenes(recipe), ...ownTips(data.titles.filter((item) => item.recipeId === recipe.id).sort((a, b) => rank(a) - rank(b)))];
  const has = (scene: VoiceScene, wanted: string = language) => takesOf(data, recipe.id, scene.id, wanted).active;
  const missing = core.filter((scene) => !has(scene));
  const own = data.recordings.filter((item) => item.recipeId === recipe.id && item.language === language);
  const recorded = core.length - missing.length;
  const live = core.filter((scene) => takesOf(data, recipe.id, scene.id, language).live).length;
  return {
    core,
    extras,
    missing,
    recorded,
    live,
    cooking: cookingScenes(recipe).length,
    percent: Math.round((100 * recorded) / core.length),
    extrasRecorded: extras.filter((scene) => has(scene)).length,
    seconds: own.filter((item) => item.active).reduce((sum, item) => sum + heardSeconds(item), 0),
    updated: own.map((item) => item.updatedAt).sort().at(-1),
    // A step that was taken out keeps its recordings, but they are not published with the rest.
    ready: own.filter((item) => item.active && item.status === 'ready' && !recipe.removed?.some(({ id }) => id === item.sceneId)),
    languages: LANGUAGES.filter(({ id }) => core.some((scene) => has(scene, id))),
  };
}
export type Progress = ReturnType<typeof progressOf>;

export const heardSeconds = ({ duration, edits }: Pick<Recording, 'duration' | 'edits'>) => (edits ? edits.end - edits.start : duration);

/** Where a recipe, or one of its scenes, can be seen with unpublished recordings. */
export function previewPath(recipe: Recipe, scene?: VoiceScene): string {
  if (scene?.id === RECIPE_PAGE) return `/recipe/${recipe.id}?preview=1`;
  const step = scene?.type === 'cooking_step' || scene?.type === 'conclusion';
  if (findStation(recipe.id)) {
    const number = scene?.number ?? cookingScenes(recipe).length;
    return `/webar/recipe/${recipe.id}?preview=1${step ? `&mode=cook&step=${number}` : ''}`;
  }
  return `/kitchen?recipeId=${recipe.id}&preview=1${step ? `&step=${(scene.recipeStep ?? recipe.steps.length - 1) + 1}` : ''}`;
}

export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
export const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
export const size = (bytes: number) => (bytes < 1e6 ? `${Math.round(bytes / 1e3)} KB` : `${(bytes / 1e6).toFixed(1)} MB`);
