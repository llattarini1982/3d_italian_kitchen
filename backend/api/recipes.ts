import { json, preflight, sql } from '../lib/http.js';

export function OPTIONS() {
  return preflight();
}

/** All recipes from Neon. The app caches this and falls back to its bundled recipes. */
export async function GET(): Promise<Response> {
  if (!sql) return json({ error: 'DATABASE_URL is not configured.' }, 503);
  try {
    const rows = await sql`select data from recipes order by id`;
    return json(
      { recipes: rows.map((row) => row.data) },
      200,
      // Let Vercel's edge cache absorb repeat app launches.
      { 'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=86400' },
    );
  } catch (error) {
    console.error(error);
    return json({ error: 'Could not load recipes.' }, 500);
  }
}
