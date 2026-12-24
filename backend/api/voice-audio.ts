import { cors, json, preflight, sql } from '../lib/http.js';
import { isAdmin } from '../lib/studio.js';

export function OPTIONS() {
  return preflight();
}

/** GET /api/voice-audio?path=<storage path>: one sound file. Anything not published needs a studio sign-in. */
export async function GET(request: Request): Promise<Response> {
  const path = new URL(request.url).searchParams.get('path') ?? '';
  const missing = () => json({ error: 'No such recording.' }, 404, { 'Cache-Control': 'no-store' });
  if (!/^voice-recordings\/[a-z0-9/-]+\.[a-z0-9]+$/.test(path)) return missing();
  if (!sql) return json({ error: 'DATABASE_URL is not configured.' }, 503);
  try {
    const admin = isAdmin(request);
    const [file] = await sql`select mime_type, encode(bytes, 'base64') as data from voice_files f
      where path = ${path} and (${admin}::boolean or exists (select 1 from voice_recordings r where r.storage_path = f.path and r.status = 'published'))`;
    if (!file) return missing();
    const bytes = Buffer.from(file.data, 'base64');
    const headers: Record<string, string> = {
      ...cors,
      'Content-Type': file.mime_type,
      'Accept-Ranges': 'bytes',
      'X-Content-Type-Options': 'nosniff',
      // A path never gets new contents. One day, so a recording taken offline also leaves the caches.
      'Cache-Control': admin ? 'private, no-store' : 'public, max-age=86400, s-maxage=86400',
    };
    // iPhone apps ask for sound in pieces.
    const range = request.headers.get('range')?.match(/^bytes=(\d+)-(\d*)$/);
    if (range) {
      const from = Number(range[1]);
      const to = Math.min(range[2] ? Number(range[2]) : Infinity, bytes.length - 1);
      if (from > to) return new Response(null, { status: 416, headers: { ...cors, 'Content-Range': `bytes */${bytes.length}` } });
      return new Response(bytes.subarray(from, to + 1), { status: 206, headers: { ...headers, 'Content-Range': `bytes ${from}-${to}/${bytes.length}` } });
    }
    return new Response(bytes, { headers });
  } catch (error) {
    console.error(error);
    return json({ error: 'Could not load the recording.' }, 500);
  }
}
