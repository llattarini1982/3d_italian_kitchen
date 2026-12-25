-- Recipes Luca writes in Chef Studio. They live apart from `recipes`, which the seed script fills from the app.
create table if not exists studio_recipes (
  id text primary key,
  -- Same shape as the entries of src/data/recipes.json.
  data jsonb not null,
  -- Visitors only get a recipe while this is true.
  published boolean not null default false,
  -- A new photo gets a new id, so caches never show the old one.
  photo_id uuid unique,
  photo bytea,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
