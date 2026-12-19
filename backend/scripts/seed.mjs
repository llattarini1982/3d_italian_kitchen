// Creates the tables and upserts the app's bundled recipes into Neon.
// Run from backend/:  node --env-file=.env scripts/seed.mjs
import { readFileSync } from 'node:fs';

import { neon } from '@neondatabase/serverless';

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL is not set. Copy .env.example to .env and fill it in.');
  process.exit(1);
}
const sql = neon(process.env.DATABASE_URL);

const schema = readFileSync(new URL('../schema.sql', import.meta.url), 'utf8');
for (const statement of schema.split(';').map((s) => s.trim()).filter(Boolean)) {
  await sql.query(statement);
}

const recipes = JSON.parse(readFileSync(new URL('../../src/data/recipes.json', import.meta.url), 'utf8'));
for (const recipe of recipes) {
  await sql`
    insert into recipes (id, data) values (${recipe.id}, ${JSON.stringify(recipe)}::jsonb)
    on conflict (id) do update set data = excluded.data, updated_at = now()`;
}
// Old rate-limit windows are useless after a minute.
await sql`delete from rate_limits where window_start < ${Math.floor(Date.now() / 60_000) - 60}`;
console.log(`Seeded ${recipes.length} recipes.`);
