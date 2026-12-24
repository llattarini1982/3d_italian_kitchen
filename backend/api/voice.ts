import { json, preflight, sql } from '../lib/http.js';
import { isAdmin, isSlug } from '../lib/studio.js';

export function OPTIONS() {
  return preflight();
}

/**
 * GET /api/voice?recipe=<id>: which scenes of a recipe Luca has recorded. Visitors get published recordings.
 * With &preview=1 and a studio sign-in, the version being worked on in the studio, published or not.
 */
export async function GET(request: Request): Promise<Response> {
  const query = new URL(request.url).searchParams;
  const recipe = query.get('recipe');
  const preview = query.has('preview');
  if (!isSlug(recipe)) return json({ error: 'recipe is required.' }, 400);
  if (preview && !isAdmin(request)) return json({ error: 'Please sign in.' }, 401, { 'Cache-Control': 'no-store' });
  if (!sql) return json({ error: 'DATABASE_URL is not configured.' }, 503);
  try {
    const takes = await sql`select scene_id as "sceneId", language, storage_path as "path", duration_seconds::float8 as "duration", edits, script
      from voice_recordings where recipe_id = ${recipe} and case when ${preview}::boolean then is_active else status = 'published' end`;
    // Short: a newly published recording reaches everybody within about a minute.
    return json({ takes }, 200, { 'Cache-Control': preview ? 'private, no-store' : 'public, max-age=0, s-maxage=30, stale-while-revalidate=30' });
  } catch (error) {
    console.error(error);
    return json({ error: 'Could not load recordings.' }, 500);
  }
}
