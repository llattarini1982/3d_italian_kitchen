-- Steps that come with a recipe and that Luca took out in Chef Studio. Deleting the row brings the step back, with its recordings.
create table if not exists removed_scenes (
  recipe_id text not null,
  scene_id text not null,
  removed_at timestamptz not null default now(),
  primary key (recipe_id, scene_id)
);
