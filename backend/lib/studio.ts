import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

import type { sql } from './http.js';

/**
 * One administrator, one password (STUDIO_PASSWORD). Signing in returns a token signed with a key made from
 * that password, so changing the password signs every device out.
 * ponytail: single admin; add a users table if somebody besides Luca records.
 */
const MIN_PASSWORD = 12;
const TOKEN_DAYS = 30;

const digest = (text: string) => createHash('sha256').update(text).digest();
const same = (a: string, b: string) => timingSafeEqual(digest(a), digest(b));

export function studioPassword(): string | null {
  const password = process.env.STUDIO_PASSWORD ?? '';
  return password.length >= MIN_PASSWORD ? password : null;
}

function sign(expires: string, password: string) {
  return createHmac('sha256', digest(`chef-studio:${password}`)).update(expires).digest('base64url');
}

export function signIn(attempt: unknown): string | null {
  const password = studioPassword();
  if (!password || typeof attempt !== 'string' || !same(attempt, password)) return null;
  const expires = String(Date.now() + TOKEN_DAYS * 86_400_000);
  return `${expires}.${sign(expires, password)}`;
}

export function isAdmin(request: Request): boolean {
  const password = studioPassword();
  const [expires, signature] = request.headers.get('authorization')?.match(/^Bearer (\d+)\.([\w-]+)$/)?.slice(1) ?? [];
  return !!password && !!expires && !!signature && same(signature, sign(expires, password)) && Number(expires) > Date.now();
}

export const TYPES = ['welcome', 'cooking_step', 'ingredient', 'cooking_tip', 'substitution', 'encouragement', 'conclusion'];
export const LANGUAGES = ['en', 'it', 'es', 'fr', 'de', 'pt'];
export const isSlug = (value: unknown): value is string => typeof value === 'string' && /^[a-z0-9][a-z0-9-]{0,79}$/.test(value);
export const isUuid = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value);

/** What the file really is, from its first bytes. The name and type a browser sends are only claims. */
export function sniffAudio(bytes: Uint8Array): { mime: string; ext: string } | null {
  const text = (from: number, to: number) => Buffer.from(bytes.subarray(from, to)).toString('latin1');
  if (text(4, 8) === 'ftyp') return { mime: 'audio/mp4', ext: 'm4a' };
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return { mime: 'audio/webm', ext: 'webm' };
  if (text(0, 4) === 'OggS') return { mime: 'audio/ogg', ext: 'ogg' };
  if (text(0, 4) === 'RIFF' && text(8, 12) === 'WAVE') return { mime: 'audio/wav', ext: 'wav' };
  if (bytes[0] === 0xff && (bytes[1] & 0xf6) === 0xf0) return { mime: 'audio/aac', ext: 'aac' };
  if (text(0, 3) === 'ID3' || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)) return { mime: 'audio/mpeg', ext: 'mp3' };
  return null;
}

export type Edits = { start: number; end: number; gain: number; clean: boolean };

/** `undefined` means invalid. `null` means play the recording exactly as it was made. */
export function readEdits(value: unknown, duration: number): Edits | null | undefined {
  if (value === null || value === undefined) return null;
  const { start, end, gain, clean } = value as Edits;
  const fine = [start, end, gain].every(Number.isFinite) && start >= 0 && end > start && end <= duration + 0.5 && gain > 0 && gain <= 8;
  return fine ? { start, end, gain, clean: clean === true } : undefined;
}

// ---------------------------------------------------------------- recipes written in the studio
/** The prefix keeps them apart from the recipes that come with the app, which the studio must never change. */
export const isOwnRecipe = (value: unknown): value is string => isSlug(value) && value.startsWith('own-');

/** As the app reads them. A draft says so, and only goes to somebody who has signed in. */
export const ownRecipes = (db: NonNullable<typeof sql>, drafts: boolean) =>
  db`select data || jsonb_strip_nulls(jsonb_build_object('imageUrl', '/api/recipe-photo?id=' || photo_id, 'draft', case when not published then true end)) as data
     from studio_recipes where published or ${drafts}::boolean order by created_at, id`;

/** The steps that come with a recipe and that he took out of it. */
export const removedScenes = (db: NonNullable<typeof sql>) => db`select recipe_id as "recipeId", scene_id as "sceneId" from removed_scenes order by removed_at, scene_id`;

const MAX_PHOTO_BYTES = 1_500_000;

/** The studio page turns every photo into a JPEG first. Null when this is not one. */
export function readPhoto(value: unknown): Buffer | null {
  const encoded = typeof value === 'string' ? value.match(/^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/)?.[1] : undefined;
  const bytes = Buffer.from(encoded ?? '', 'base64');
  return bytes.length <= MAX_PHOTO_BYTES && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff ? bytes : null;
}

export type OwnRecipe = { steps: { id: string }[]; [field: string]: unknown };

/** The recipe with nothing in it that does not belong, or what is wrong with it. The app drops a recipe that misses any of this. */
export function readRecipe(input: any): OwnRecipe | string {
  /** Trimmed, or '' when it is missing or too long. */
  const text = (value: unknown, max: number) => (typeof value === 'string' && value.trim().length <= max ? value.trim() : '');
  const count = (value: unknown, max: number): value is number => Number.isInteger(value) && (value as number) >= 1 && (value as number) <= max;
  const list = (value: unknown, max: number): any[] | null => (Array.isArray(value) && value.length <= max ? value : null);

  const [name, description] = [text(input?.name, 80), text(input?.description, 400)];
  if (!name || !description) return 'Give the recipe a name (up to 80 letters) and a description (up to 400).';
  const { category, difficulty, timeMinutes, servings, regionId } = input;
  if (!['Pasta', 'Sauce', 'Pizza', 'Dolci'].includes(category) || !['Easy', 'Medium', 'Hard'].includes(difficulty)) return 'Choose a category and a difficulty.';
  if (!count(timeMinutes, 2880) || !count(servings, 50)) return 'Give the time in minutes and the number of people, in whole numbers.';
  const regionName = text(input.regionName, 40);
  if (!regionName || !isSlug(regionId)) return 'Choose a region.';

  const ingredients = list(input.ingredients, 40)?.map((item) => ({ name: text(item?.name, 60), amount: text(item?.amount, 40), ...(item?.chefTip && { chefTip: text(item.chefTip, 500) }) }));
  if (!ingredients?.length || ingredients.some((item) => Object.values(item).includes(''))) return 'Every ingredient needs a name (up to 60 letters) and an amount (up to 40). Tips can have 500.';
  // A recording belongs to an ingredient by its name.
  const names = ingredients.map((item) => item.name.normalize('NFD').toLowerCase().replace(/[^a-z0-9]+/g, '') || item.name);
  if (new Set(names).size < names.length) return 'Two ingredients have the same name. Put them together, or name them apart.';

  const steps = list(input.steps, 40)?.map((step) => ({ id: step?.id, title: text(step?.title, 80), instruction: text(step?.instruction, 2000), ...(step?.timerMinutes !== undefined && { timerMinutes: step.timerMinutes }) }));
  if (!steps?.length || steps.some((step) => !step.title || !step.instruction)) return 'Every step needs a name (up to 80 letters) and what to do (up to 2000).';
  if (steps.some((step) => step.timerMinutes !== undefined && !count(step.timerMinutes, 2880))) return 'A timer is a whole number of minutes.';
  // A recording belongs to a step by its id.
  if (steps.some((step) => !isSlug(step.id) || !step.id.startsWith('step-')) || new Set(steps.map((step) => step.id)).size < steps.length) return 'Unknown step.';

  const notes = list(input.notes, 20)?.map((note) => text(note, 500));
  if (!notes || notes.includes('')) return 'Up to 20 tips, each up to 500 letters.';
  return { name, description, category, timeMinutes, difficulty, servings, regionId, regionName, ingredients, steps, notes };
}
