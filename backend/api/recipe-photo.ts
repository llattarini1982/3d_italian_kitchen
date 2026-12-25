import { cors, json, preflight, sql } from '../lib/http.js';
import { isUuid } from '../lib/studio.js';

export function OPTIONS() {
  return preflight();
}

/** GET /api/recipe-photo?id=<photo id>: the photo of a recipe from Chef Studio. Images cannot sign in, so a draft's photo is only protected by its random id. */
export async function GET(request: Request): Promise<Response> {
  const id = new URL(request.url).searchParams.get('id');
  const missing = () => json({ error: 'No such photo.' }, 404, { 'Cache-Control': 'no-store' });
  if (!isUuid(id)) return missing();
  if (!sql) return json({ error: 'DATABASE_URL is not configured.' }, 503);
  try {
    const [row] = await sql`select encode(photo, 'base64') as data from studio_recipes where photo_id = ${id}`;
    if (!row) return missing();
    return new Response(Buffer.from(row.data, 'base64'), {
      headers: { ...cors, 'Content-Type': 'image/jpeg', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'public, max-age=86400, s-maxage=86400' },
    });
  } catch (error) {
    console.error(error);
    return json({ error: 'Could not load the photo.' }, 500);
  }
}
