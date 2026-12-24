-- Step names given in Chef Studio. A step without a row keeps the name from the recipe.
create table if not exists voice_titles (
  recipe_id text not null,
  scene_id text not null,
  language text not null,
  title text not null,
  updated_at timestamptz not null default now(),
  primary key (recipe_id, scene_id, language)
);
