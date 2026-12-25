// The whole backend on this computer: the real handlers in api/ over a real Postgres that runs inside Node (PGlite).
// No accounts, no cloud, and it never touches the database in .env. Run from backend/: npm run dev
import { createServer } from 'node:http';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { PGlite } from '@electric-sql/pglite';
import { neonConfig } from '@neondatabase/serverless';

import { statements } from './migrate.mjs';

// Vercel compiles .ts to .js. Node runs the .ts itself, so point the imports at it.
registerHooks({
  resolve: (specifier, context, next) =>
    next(specifier.startsWith('.') && specifier.endsWith('.js') && context.parentURL?.endsWith('.ts') ? specifier.replace(/\.js$/, '.ts') : specifier, context),
});

const asText = new Proxy({}, { get: () => (value) => value, has: () => true });

/** Speaks Neon's HTTP format, so @neondatabase/serverless works unchanged. */
async function useLocalPostgres(directory) {
  const db = await PGlite.create(directory);
  for (const statement of statements()) await db.query(statement);
  const run = async (on, { query, params }) => {
    const { fields, rows, affectedRows } = await on.query(query, params, { rowMode: 'array', parsers: asText, serializers: asText });
    return { fields, rows, rowCount: affectedRows ?? rows.length, command: '', rowAsArray: true };
  };
  neonConfig.fetchFunction = async (_url, init) => {
    const body = JSON.parse(init.body);
    try {
      const answer = body.queries
        ? { results: await db.transaction(async (tx) => { const out = []; for (const query of body.queries) out.push(await run(tx, query)); return out; }) }
        : await run(db, body);
      return Response.json(answer);
    } catch (error) {
      return Response.json({ message: error.message, code: error.code }, { status: 400 });
    }
  };
  process.env.DATABASE_URL = 'postgresql://local:local@localhost/local';
  return db;
}

export async function start({ port = 3001, directory, password = 'local-kitchen-only' } = {}) {
  process.env.STUDIO_PASSWORD = password;
  const db = await useLocalPostgres(directory);
  const handlers = {};
  for (const name of ['studio', 'voice', 'voice-audio', 'recipes', 'recipe-photo']) handlers[`/api/${name}`] = await import(`../api/${name}.ts`);
  const server = createServer(async (incoming, outgoing) => {
    const url = new URL(incoming.url, `http://${incoming.headers.host}`);
    const handler = handlers[url.pathname]?.[incoming.method];
    if (!handler) return outgoing.writeHead(404).end();
    const chunks = [];
    for await (const chunk of incoming) chunks.push(chunk);
    const body = chunks.length ? Buffer.concat(chunks) : undefined;
    const response = await handler(new Request(url, { method: incoming.method, headers: incoming.headers, body }));
    outgoing.writeHead(response.status, Object.fromEntries(response.headers)).end(Buffer.from(await response.arrayBuffer()));
  });
  await new Promise((resolve) => server.listen(port, resolve));
  return { url: `http://localhost:${server.address().port}`, db, close: () => new Promise((resolve) => server.close(() => db.close().then(resolve))) };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { url } = await start({ port: Number(process.env.PORT) || 3001, directory: fileURLToPath(new URL('../.local-db', import.meta.url)) });
  console.log(`Backend on ${url}\nStudio password on this computer: local-kitchen-only\nRecordings are kept in backend/.local-db (delete it to start again).`);
}
