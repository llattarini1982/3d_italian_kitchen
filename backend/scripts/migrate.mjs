// Creates or updates the tables without touching recipes. Run from backend/: npm run migrate
import { readdirSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

import { neon } from '@neondatabase/serverless';

const strip = (text) => text.replace(/^\s*--.*$/gm, '');

/** Every statement of schema.sql, then of migrations/ in name order. All are safe to repeat. */
export function statements() {
  const root = new URL('../', import.meta.url);
  const files = ['schema.sql', ...readdirSync(new URL('migrations/', root)).filter((name) => name.endsWith('.sql')).sort().map((name) => `migrations/${name}`)];
  return files.flatMap((file) => strip(readFileSync(new URL(file, root), 'utf8')).split(';')).map((part) => part.trim()).filter(Boolean);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL is not set. Copy .env.example to .env and fill it in.');
    process.exit(1);
  }
  const sql = neon(process.env.DATABASE_URL);
  for (const statement of statements()) await sql.query(statement);
  console.log('Database is up to date.');
}
