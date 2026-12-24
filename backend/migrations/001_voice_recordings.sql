-- Chef Studio: Luca's own voice, per recipe, scene and language.
-- Run with "npm run migrate". Safe to run again. One statement per semicolon, none inside comments.

-- The sound files. Browsers never reach this table: api/voice-audio.ts decides who may hear what.
create table if not exists voice_files (
  -- voice-recordings/<recipe>/<language>/<scene>/<time>-<random>.<ext>, never reused, so caches are never stale
  path text primary key,
  mime_type text not null,
  size_bytes integer not null check (size_bytes > 0),
  bytes bytea not null,
  created_at timestamptz not null default now()
);

create table if not exists voice_recordings (
  id uuid primary key default gen_random_uuid(),
  recipe_id text not null,
  scene_id text not null,
  recipe_step_id integer,
  ingredient_id text,
  recording_type text not null check (recording_type in ('welcome', 'cooking_step', 'ingredient', 'cooking_tip', 'substitution', 'encouragement', 'conclusion')),
  language text not null check (language in ('en', 'it', 'es', 'fr', 'de', 'pt')),
  title text not null,
  script text not null default '',
  storage_path text not null references voice_files (path),
  mime_type text not null,
  duration_seconds numeric(8, 2) not null check (duration_seconds > 0),
  file_size_bytes integer not null,
  -- Trim, volume and clean-up, applied while playing. The recorded file itself is never changed.
  edits jsonb,
  version integer not null,
  status text not null default 'draft' check (status in ('draft', 'ready', 'published', 'archived')),
  -- The version the studio is working on. Visitors only ever hear status = published.
  is_active boolean not null default true,
  created_by text not null default 'admin',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz,
  unique (recipe_id, scene_id, language, version)
);

create unique index if not exists voice_one_live on voice_recordings (recipe_id, scene_id, language) where status = 'published';
create unique index if not exists voice_one_active on voice_recordings (recipe_id, scene_id, language) where is_active;
create index if not exists voice_by_path on voice_recordings (storage_path);

-- Edited teleprompter text. A scene without a row uses the text that ships with the app.
create table if not exists voice_scripts (
  recipe_id text not null,
  scene_id text not null,
  language text not null,
  script text not null,
  updated_at timestamptz not null default now(),
  primary key (recipe_id, scene_id, language)
);
