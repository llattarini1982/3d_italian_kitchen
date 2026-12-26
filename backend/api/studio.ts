import { json, overLimit, preflight, sql } from '../lib/http.js';
import { isAdmin, isOwnRecipe, isSlug, isUuid, LANGUAGES, ownRecipes, readEdits, readPhoto, readRecipe, removedScenes, signIn, sniffAudio, studioPassword, TYPES } from '../lib/studio.js';

/** Vercel refuses request bodies over 4.5 MB. 4 MB is about five minutes of speech from an iPhone. */
const MAX_BYTES = 4_000_000;
const MAX_SECONDS = 600;
const MAX_SCRIPT = 5000;
const MAX_TITLE = 80;
const MAX_INSTRUCTION = 2000;
const SIGN_INS_PER_MINUTE = 5;

type Sql = NonNullable<typeof sql>;
const fail = (error: string, status = 400) => json({ error }, status, { 'Cache-Control': 'no-store' });

/** Everything the studio shows. Small enough to send whole, so the page never has to guess what changed. */
async function overview(db: Sql) {
  const [recordings, scripts, titles, steps, storage, removed, own] = await db.transaction([
    db`select id, recipe_id as "recipeId", scene_id as "sceneId", language, title, script, storage_path as "path", mime_type as "mime",
         duration_seconds::float8 as "duration", file_size_bytes as "bytes", edits, version, status, is_active as "active",
         created_at as "createdAt", updated_at as "updatedAt", published_at as "publishedAt"
       from voice_recordings order by recipe_id, scene_id, language, version desc`,
    db`select recipe_id as "recipeId", scene_id as "sceneId", language, script from voice_scripts`,
    db`select recipe_id as "recipeId", scene_id as "sceneId", language, title from voice_titles`,
    db`select id, recipe_id as "recipeId", after_scene as "after", case when removed_at is null then title end as title, case when removed_at is null then instruction end as instruction
       from recipe_steps order by created_at, id`,
    db`select ((select coalesce(sum(size_bytes), 0) from voice_files) + (select coalesce(sum(octet_length(photo)), 0) from studio_recipes))::float8 as bytes`,
    removedScenes(db),
    ownRecipes(db, true),
  ]);
  return json({ recordings, scripts, titles, steps, removed, recipes: own.map((row) => row.data), storageBytes: storage[0].bytes }, 200, { 'Cache-Control': 'no-store' });
}

async function upload(db: Sql, request: Request): Promise<Response> {
  if (Number(request.headers.get('content-length')) > MAX_BYTES + 50_000) return fail('This recording is too large. Keep it under 4 MB.', 413);
  let meta: Record<string, unknown>;
  let file: unknown;
  try {
    const form = await request.formData();
    meta = JSON.parse(String(form.get('meta')));
    file = form.get('audio');
  } catch {
    return fail('The upload was incomplete. Try again.');
  }
  if (!(file instanceof Blob) || !file.size) return fail('No sound file was sent.');
  if (file.size > MAX_BYTES) return fail('This recording is too large. Keep it under 4 MB.', 413);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniffAudio(bytes);
  if (!kind) return fail('This is not a sound file the kitchen can play.', 415);

  const { recipeId, sceneId, language, type, title, script, duration, ingredientId, recipeStep, ready } = meta;
  if (!isSlug(recipeId) || !isSlug(sceneId) || !LANGUAGES.includes(language as string) || !TYPES.includes(type as string)) return fail('Unknown recipe, scene or language.');
  if (typeof title !== 'string' || !title || title.length > 200 || typeof script !== 'string' || script.length > MAX_SCRIPT) return fail('The title or script is missing or too long.');
  if (typeof duration !== 'number' || !(duration > 0 && duration <= MAX_SECONDS)) return fail('The recording has no valid length.');
  const edits = readEdits(meta.edits, duration);
  if (edits === undefined) return fail('The trim is outside the recording.');

  const folder = type === 'ingredient' ? `ingredients/${sceneId}` : sceneId;
  const stamp = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
  const path = `voice-recordings/${recipeId}/${language}/${folder}/${stamp}-${crypto.randomUUID().slice(0, 8)}.${kind.ext}`;
  await db.transaction([
    db`insert into voice_files (path, mime_type, size_bytes, bytes)
       values (${path}, ${kind.mime}, ${bytes.length}, decode(${Buffer.from(bytes).toString('base64')}, 'base64'))`,
    db`update voice_recordings set is_active = false where recipe_id = ${recipeId} and scene_id = ${sceneId} and language = ${language} and is_active`,
    db`insert into voice_recordings
         (recipe_id, scene_id, recipe_step_id, ingredient_id, recording_type, language, title, script, storage_path, mime_type, duration_seconds, file_size_bytes, edits, status, version)
       select ${recipeId}, ${sceneId}, ${Number.isInteger(recipeStep) ? recipeStep : null}::int, ${isSlug(ingredientId) ? ingredientId : null}, ${type}, ${language}, ${title}, ${script},
         ${path}, ${kind.mime}, ${duration}::numeric, ${bytes.length}::int, ${edits && JSON.stringify(edits)}::jsonb, ${ready === true ? 'ready' : 'draft'}, coalesce(max(version), 0) + 1
       from voice_recordings where recipe_id = ${recipeId} and scene_id = ${sceneId} and language = ${language}`,
  ]);
  return overview(db);
}

/** A tip or encouragement Luca added. It exists as long as it has a name in voice_titles. */
const isOwnTip = (value: unknown): value is string => isSlug(value) && /^(tip|encouragement)-own-/.test(value);

/** Everything stored about a step or tip of his own. */
const forget = (db: Sql, recipeId: string, sceneId: string) => [
  db`delete from voice_recordings where recipe_id = ${recipeId} and scene_id = ${sceneId}`,
  db`delete from voice_files f where path like ${`voice-recordings/${recipeId}/%`} and path like ${`%/${sceneId}/%`} and not exists (select 1 from voice_recordings r where r.storage_path = f.path)`,
  db`delete from voice_scripts where recipe_id = ${recipeId} and scene_id = ${sceneId}`,
  db`delete from voice_titles where recipe_id = ${recipeId} and scene_id = ${sceneId}`,
];

async function act(db: Sql, body: Record<string, unknown>): Promise<Response> {
  const { action, id } = body;
  if (action === 'script') {
    const { recipeId, sceneId, language, script } = body;
    if (!isSlug(recipeId) || !isSlug(sceneId) || !LANGUAGES.includes(language as string) || typeof script !== 'string' || script.length > MAX_SCRIPT) return fail('This script cannot be saved.');
    await db`insert into voice_scripts (recipe_id, scene_id, language, script) values (${recipeId}, ${sceneId}, ${language}, ${script})
      on conflict (recipe_id, scene_id, language) do update set script = excluded.script, updated_at = now()`;
    return overview(db);
  }

  if (action === 'title') {
    const { recipeId, sceneId, language } = body;
    const title = typeof body.title === 'string' ? body.title.trim() : null;
    if (!isSlug(recipeId) || !isSlug(sceneId) || !LANGUAGES.includes(language as string) || title === null) return fail('This name cannot be saved.');
    if (title.length > MAX_TITLE) return fail(`Keep the name under ${MAX_TITLE} letters.`);
    // An empty name brings back the one from the recipe.
    if (title) {
      await db`insert into voice_titles (recipe_id, scene_id, language, title) values (${recipeId}, ${sceneId}, ${language}, ${title})
        on conflict (recipe_id, scene_id, language) do update set title = excluded.title, updated_at = now()`;
    } else await db`delete from voice_titles where recipe_id = ${recipeId} and scene_id = ${sceneId} and language = ${language}`;
    return overview(db);
  }

  if (action === 'step-add' || action === 'step-edit') {
    const { recipeId, after } = body;
    const [title, instruction] = [body.title, body.instruction].map((text) => (typeof text === 'string' ? text.trim() : ''));
    if (!title || !instruction) return fail('Give the step a name and say what to do.');
    if (title.length > MAX_TITLE || instruction.length > MAX_INSTRUCTION) return fail(`Keep the name under ${MAX_TITLE} letters and the text under ${MAX_INSTRUCTION}.`);
    if (action === 'step-add') {
      if (!isSlug(recipeId) || !(after === '' || isSlug(after))) return fail('Unknown recipe or place.');
      await db`insert into recipe_steps (id, recipe_id, after_scene, title, instruction) values (${`step-${crypto.randomUUID().slice(0, 13)}`}, ${recipeId}, ${after}, ${title}, ${instruction})`;
    } else {
      if (!isSlug(id)) return fail('Unknown step.');
      const changed = await db`update recipe_steps set title = ${title}, instruction = ${instruction} where id = ${id} and removed_at is null returning id`;
      if (!changed.length) return fail('This step no longer exists.', 404);
    }
    return overview(db);
  }

  if (action === 'step-remove') {
    if (!isSlug(id)) return fail('Unknown step.');
    const [live] = await db`select 1 from voice_recordings where scene_id = ${id} and status = 'published' limit 1`;
    if (live) return fail('This step is live. Take its recording offline first.', 409);
    // Only a step from this table: the steps that come with a recipe, and their recordings, are out of reach here.
    const [step] = await db`update recipe_steps set removed_at = now() where id = ${id} and removed_at is null returning recipe_id`;
    if (!step) return fail('This step no longer exists.', 404);
    await db.transaction(forget(db, step.recipe_id, id));
    return overview(db);
  }

  if (action === 'scene-remove' || action === 'scene-restore') {
    const { recipeId, sceneId } = body;
    // The steps of a recipe written here are changed with the recipe, and a step he added has its own way out: both are really deleted.
    if (!isSlug(recipeId) || isOwnRecipe(recipeId) || !isSlug(sceneId) || sceneId.startsWith('step-')) return fail('Unknown step.');
    if (action === 'scene-remove') await db`insert into removed_scenes (recipe_id, scene_id) values (${recipeId}, ${sceneId}) on conflict do nothing`;
    else await db`delete from removed_scenes where recipe_id = ${recipeId} and scene_id = ${sceneId}`;
    return overview(db);
  }

  if (action === 'tip-add' || action === 'tip-edit') {
    const { recipeId, language, kind } = body;
    const [title, script] = [body.title, body.script].map((text) => (typeof text === 'string' ? text.trim() : ''));
    if (!title || !script) return fail('Give it a name and write what you say.');
    if (title.length > MAX_TITLE || script.length > MAX_SCRIPT) return fail(`Keep the name under ${MAX_TITLE} letters and the text under ${MAX_SCRIPT}.`);
    if (!isSlug(recipeId) || !LANGUAGES.includes(language as string)) return fail('Unknown recipe or language.');
    let sceneId = body.sceneId;
    if (action === 'tip-add') {
      if (kind !== 'tip' && kind !== 'encouragement') return fail('Choose a tip or an encouragement.');
      // The time comes first, so sorting by id is sorting by age.
      sceneId = `${kind}-own-${Date.now().toString(36)}${crypto.randomUUID().slice(0, 4)}`;
    } else {
      if (!isOwnTip(sceneId)) return fail('Unknown tip.');
      const [known] = await db`select 1 from voice_titles where recipe_id = ${recipeId} and scene_id = ${sceneId} limit 1`;
      if (!known) return fail('This tip no longer exists.', 404);
    }
    await db.transaction([
      db`insert into voice_titles (recipe_id, scene_id, language, title) values (${recipeId}, ${sceneId}, ${language}, ${title})
        on conflict (recipe_id, scene_id, language) do update set title = excluded.title, updated_at = now()`,
      db`insert into voice_scripts (recipe_id, scene_id, language, script) values (${recipeId}, ${sceneId}, ${language}, ${script})
        on conflict (recipe_id, scene_id, language) do update set script = excluded.script, updated_at = now()`,
    ]);
    return overview(db);
  }

  if (action === 'tip-remove') {
    const { recipeId, sceneId } = body;
    // The tips that come with a recipe, and their recordings, are out of reach here.
    if (!isSlug(recipeId) || !isOwnTip(sceneId)) return fail('Unknown tip.');
    const [live] = await db`select 1 from voice_recordings where recipe_id = ${recipeId} and scene_id = ${sceneId} and status = 'published' limit 1`;
    if (live) return fail('This one is live. Take its recording offline first.', 409);
    await db.transaction(forget(db, recipeId, sceneId));
    return overview(db);
  }

  if (action === 'recipe-save') {
    if (!isOwnRecipe(id)) return fail('Unknown recipe.');
    const recipe = readRecipe(body.recipe);
    if (typeof recipe === 'string') return fail(recipe);
    const photo = body.photo === undefined ? null : readPhoto(body.photo);
    if (body.photo !== undefined && !photo) return fail('This photo cannot be used. Try another one.');
    const [old] = await db`select data->'steps' as steps from studio_recipes where id = ${id}`;
    const gone = ((old?.steps ?? []) as { id: string }[]).filter((step) => !recipe.steps.some((kept) => kept.id === step.id));
    await db.transaction([
      db`insert into studio_recipes (id, data, photo_id, photo)
         values (${id}, ${JSON.stringify({ id, ...recipe })}::jsonb, ${photo && crypto.randomUUID()}::uuid, decode(${photo && photo.toString('base64')}::text, 'base64'))
         on conflict (id) do update set data = excluded.data, updated_at = now(),
           photo_id = coalesce(excluded.photo_id, studio_recipes.photo_id), photo = coalesce(excluded.photo, studio_recipes.photo)`,
      ...gone.flatMap((step) => forget(db, id, step.id)),
    ]);
    return overview(db);
  }

  if (action === 'recipe-publish' || action === 'recipe-remove') {
    const [recipe] = isOwnRecipe(id) ? await db`select published, photo_id from studio_recipes where id = ${id}` : [];
    if (!recipe) return fail('This recipe no longer exists.', 404);
    if (action === 'recipe-publish') {
      const published = body.published === true;
      if (published && !recipe.photo_id) return fail('Add a photo before you publish this recipe.', 409);
      await db`update studio_recipes set published = ${published}, updated_at = now() where id = ${id}`;
      return overview(db);
    }
    if (recipe.published) return fail('This recipe is in the app. Take it offline first.', 409);
    await db.transaction([
      db`delete from voice_recordings where recipe_id = ${id}`,
      db`delete from voice_files where path like ${`voice-recordings/${id}/%`}`,
      db`delete from voice_scripts where recipe_id = ${id}`,
      db`delete from voice_titles where recipe_id = ${id}`,
      db`delete from recipe_steps where recipe_id = ${id}`,
      db`delete from studio_recipes where id = ${id}`,
    ]);
    return overview(db);
  }

  if (action === 'publish') {
    const { ids } = body;
    if (!Array.isArray(ids) || !ids.length || ids.length > 200 || !ids.every(isUuid)) return fail('Nothing to publish.');
    // The version that was live steps down and the new one goes live together, or neither does.
    await db.transaction([
      db`update voice_recordings old set
           status = case when old.status = 'published' then 'archived' else old.status end, is_active = false, updated_at = now()
         from voice_recordings new
         where new.id = any(${ids}::uuid[]) and old.id <> new.id and (old.status = 'published' or old.is_active)
           and (old.recipe_id, old.scene_id, old.language) = (new.recipe_id, new.scene_id, new.language)`,
      db`update voice_recordings set status = 'published', is_active = true, published_at = now(), updated_at = now() where id = any(${ids}::uuid[])`,
    ]);
    return overview(db);
  }

  if (!isUuid(id)) return fail('Unknown recording.');
  const [row] = await db`select *, duration_seconds::float8 as seconds from voice_recordings where id = ${id}`;
  if (!row) return fail('This recording no longer exists.', 404);
  const slot = [row.recipe_id, row.scene_id, row.language] as const;
  const standDown = db`update voice_recordings set is_active = false where recipe_id = ${slot[0]} and scene_id = ${slot[1]} and language = ${slot[2]} and is_active`;

  switch (action) {
    case 'ready': {
      if (row.status !== 'draft' && row.status !== 'ready') return fail('Only a draft can be marked as ready.', 409);
      await db`update voice_recordings set status = ${body.ready === true ? 'ready' : 'draft'}, updated_at = now() where id = ${id}`;
      break;
    }
    case 'unpublish': {
      await db`update voice_recordings set status = 'ready', updated_at = now() where id = ${id} and status = 'published'`;
      break;
    }
    case 'restore': {
      await db.transaction([
        standDown,
        db`update voice_recordings set is_active = true, status = case when status = 'archived' then 'ready' else status end, updated_at = now() where id = ${id}`,
      ]);
      break;
    }
    case 'edit': {
      const edits = readEdits(body.edits, row.seconds);
      if (edits === undefined) return fail('The trim is outside the recording.');
      const value = edits && JSON.stringify(edits);
      if (row.status === 'draft' || row.status === 'ready') await db`update voice_recordings set edits = ${value}::jsonb, updated_at = now() where id = ${id}`;
      else {
        // What visitors hear only changes by publishing, so a live recording gets a new draft of the same file.
        await db.transaction([
          standDown,
          db`insert into voice_recordings
               (recipe_id, scene_id, recipe_step_id, ingredient_id, recording_type, language, title, script, storage_path, mime_type, duration_seconds, file_size_bytes, edits, version)
             select recipe_id, scene_id, recipe_step_id, ingredient_id, recording_type, language, title, script, storage_path, mime_type, duration_seconds, file_size_bytes, ${value}::jsonb,
               (select max(version) + 1 from voice_recordings where recipe_id = ${slot[0]} and scene_id = ${slot[1]} and language = ${slot[2]})
             from voice_recordings where id = ${id}`,
        ]);
      }
      break;
    }
    case 'delete': {
      if (row.status === 'published') return fail('This recording is live. Take it offline first.', 409);
      await db.transaction([
        db`delete from voice_recordings where id = ${id} and status <> 'published'`,
        db`delete from voice_files f where path = ${row.storage_path} and not exists (select 1 from voice_recordings r where r.storage_path = f.path)`,
        db`update voice_recordings set is_active = true where id = (
             select id from voice_recordings where recipe_id = ${slot[0]} and scene_id = ${slot[1]} and language = ${slot[2]} order by status = 'published' desc, version desc limit 1)
           and not exists (select 1 from voice_recordings where recipe_id = ${slot[0]} and scene_id = ${slot[1]} and language = ${slot[2]} and is_active)`,
      ]);
      break;
    }
    default:
      return fail('Unknown action.');
  }
  return overview(db);
}

export function OPTIONS() {
  return preflight();
}

async function guarded(run: (db: Sql) => Promise<Response>): Promise<Response> {
  if (!sql) return fail('DATABASE_URL is not configured on the server.', 503);
  try {
    return await run(sql);
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === '42P01') return fail('The voice tables do not exist yet. Run "npm run migrate" in backend/.', 503);
    if (code === '23505') return fail('Somebody saved this scene at the same moment. Try again.', 409);
    console.error(error);
    return fail('The server had a problem. Nothing was changed.', 500);
  }
}

export function GET(request: Request): Promise<Response> {
  return guarded(async (db) => (isAdmin(request) ? overview(db) : fail('Please sign in.', 401)));
}

/** JSON is an action, form data is a recording. Signing in is the only action open to everybody. */
export function POST(request: Request): Promise<Response> {
  return guarded(async (db) => {
    if (request.headers.get('content-type')?.startsWith('multipart/form-data')) {
      return isAdmin(request) ? upload(db, request) : fail('Please sign in.', 401);
    }
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') return fail('Body must be JSON.');
    if (body.action === 'login') {
      if (!studioPassword()) return fail('Set STUDIO_PASSWORD (12 characters or more) on the server first.', 503);
      if (await overLimit(request, SIGN_INS_PER_MINUTE, 'studio:')) return fail('Too many tries. Wait a minute.', 429);
      const token = signIn(body.password);
      return token ? json({ token }, 200, { 'Cache-Control': 'no-store' }) : fail('That password is not right.', 401);
    }
    return isAdmin(request) ? act(db, body) : fail('Please sign in.', 401);
  });
}
