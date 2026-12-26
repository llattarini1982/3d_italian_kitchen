import { json, preflight, sql } from '../lib/http.js';
import { isAdmin, ownRecipes, removedScenes } from '../lib/studio.js';

export function OPTIONS() {
  return preflight();
}

/**
 * All recipes from Neon, the ones Luca published in the studio, and the steps he added or took out. The app caches this and falls back to its bundled recipes.
 * With ?preview=1 and a studio sign-in, also his draft recipes and the added steps that have no published recording yet.
 */
export async function GET(request: Request): Promise<Response> {
  const preview = new URL(request.url).searchParams.has('preview');
  if (preview && !isAdmin(request)) return json({ error: 'Please sign in.' }, 401, { 'Cache-Control': 'no-store' });
  if (!sql) return json({ error: 'DATABASE_URL is not configured.' }, 503);
  try {
    const [rows, steps, removed, own] = await sql.transaction([
      sql`select data from recipes order by id`,
      // A hidden step is sent without its words: the ones put after it still need to find their place.
      sql`select id, recipe_id as "recipeId", after_scene as "after", case when shown then title end as title, case when shown then instruction end as instruction
        from (select *, removed_at is null and (${preview}::boolean or exists (
            select 1 from voice_recordings r where r.recipe_id = s.recipe_id and r.scene_id = s.id and r.status = 'published')) as shown
          from recipe_steps s) s order by created_at, id`,
      removedScenes(sql),
      ownRecipes(sql, preview),
    ]);
    return json(
      { recipes: [...rows, ...own].map((row) => row.data), steps, removed },
      200,
      // Vercel's edge cache absorbs repeat app launches. Short, so a new step arrives together with its recording.
      { 'Cache-Control': preview ? 'private, no-store' : 'public, max-age=0, s-maxage=30, stale-while-revalidate=30' },
    );
  } catch (error) {
    console.error(error);
    return json({ error: 'Could not load recipes.' }, 500);
  }
}
