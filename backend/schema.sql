-- Run once against your Neon database (npm run seed does this for you).

create table if not exists recipes (
  id text primary key,
  -- Same shape as src/data/recipes.json entries, plus optional "imageUrl" (https).
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists rate_limits (
  ip text not null,
  window_start bigint not null, -- minutes since epoch
  hits integer not null,
  primary key (ip, window_start)
);
