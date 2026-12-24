import { neon } from '@neondatabase/serverless';

/** Neon query function, or null when DATABASE_URL is not set (endpoints then degrade, not crash). */
export const sql = process.env.DATABASE_URL ? neon(process.env.DATABASE_URL) : null;

// The app's web preview calls from another origin. No cookies or credentials are involved.
export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, Range',
  'Access-Control-Max-Age': '86400',
};

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return Response.json(body, { status, headers: { ...cors, ...headers } });
}

export function preflight(): Response {
  return new Response(null, { status: 204, headers: cors });
}

const memoryHits = new Map<string, number>();

/**
 * Fixed-window rate limit per client IP. Returns true when the caller is over the limit.
 * `bucket` counts one kind of request apart from the others.
 * Uses Neon so the count is shared across serverless instances.
 * ponytail: without DATABASE_URL it counts in memory, which is per instance only.
 */
export async function overLimit(request: Request, perMinute: number, bucket = ''): Promise<boolean> {
  const ip = bucket + (request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown');
  const windowStart = Math.floor(Date.now() / 60_000);
  if (!sql) {
    const key = `${ip}:${windowStart}`;
    if (memoryHits.size > 5000) memoryHits.clear();
    const hits = (memoryHits.get(key) ?? 0) + 1;
    memoryHits.set(key, hits);
    return hits > perMinute;
  }
  const rows = await sql`
    insert into rate_limits (ip, window_start, hits) values (${ip}, ${windowStart}, 1)
    on conflict (ip, window_start) do update set hits = rate_limits.hits + 1
    returning hits`;
  return Number(rows[0]?.hits ?? 0) > perMinute;
}
