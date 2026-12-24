-- Steps Luca adds to a recipe in Chef Studio. Visitors see one as soon as a recording of it is published.
create table if not exists recipe_steps (
  -- Also the scene id of its recordings.
  id text primary key,
  recipe_id text not null,
  -- The cooking scene it was put after, or an empty text for the beginning.
  after_scene text not null,
  title text not null,
  instruction text not null,
  created_at timestamptz not null default clock_timestamp(),
  -- A removed step keeps its row, because later steps may have been put after it.
  removed_at timestamptz
);
