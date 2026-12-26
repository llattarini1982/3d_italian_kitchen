import { Ionicons } from '@expo/vector-icons';
import { Asset } from 'expo-asset';
import { router, type Href } from 'expo-router';
import { useEffect, useMemo, useState, useSyncExternalStore, type ComponentProps, type FormEvent, type ReactNode } from 'react';

import { isOwnRecipe, useRecipes } from '@/data/recipes';
import type { Recipe } from '@/data/types';
import { API_URL } from '@/runtime/environment';
import { isComingSoon } from '@/state/proAccess';
import { playTake, stopVoice, unlockVoice } from '@/voice/player.web';
import { LANGUAGES, type Language, type VoiceScene } from '@/voice/scenes';
import { findStation } from '@/webar/stations';
import { getLanguage, onLanguage, setLanguage } from '@/voice/session';

import { act, refresh, signIn, signOut, useStudio, type Recording, type StudioData } from './api';
import Booth from './Booth.web';
import { draftSlots } from './drafts';
import { clock, day, heardSeconds, previewPath, progressOf, size, slotOf, takesOf, writtenScript, type Progress } from './progress';
import RecipeForm from './RecipeForm.web';
import './studio.css';

export type IconName = ComponentProps<typeof Ionicons>['name'];
export function Icon({ name, size: px = 20 }: { name: IconName; size?: number }) {
  return <Ionicons name={name} size={px} color="currentColor" aria-hidden />;
}

export const photoOf = (recipe: Recipe) => (typeof recipe.image === 'number' ? Asset.fromModule(recipe.image).uri : recipe.image);
const PORTRAIT = Asset.fromModule(require('../../assets/images/kitchen/luca-portrait.jpg')).uri;
const LETTERING = Asset.fromModule(require('../../assets/images/kitchen/sign-letters.png')).uri;

export const useStudioLanguage = () => useSyncExternalStore(onLanguage, getLanguage, getLanguage);

export function LanguageTabs({ disabled }: { disabled?: boolean }) {
  const language = useStudioLanguage();
  return (
    <div className="studio-tabs" role="group" aria-label="Recording language">
      {LANGUAGES.map((item) => (
        <button key={item.id} type="button" aria-pressed={item.id === language} disabled={disabled} onClick={() => setLanguage(item.id)}>
          {item.name}
        </button>
      ))}
    </div>
  );
}

/** Opens the kitchen as visitors will see it, with the unpublished recordings. The tap also lets the sound start. */
export function openPreview(recipe: Recipe, scene?: VoiceScene) {
  unlockVoice();
  router.push(previewPath(recipe, scene) as Href);
}

export function StatusChip({ active, live, waiting }: { active?: Recording; live?: Recording; waiting?: boolean }) {
  if (waiting) return <span className="studio-chip is-waiting">Not saved yet</span>;
  if (!active) return <span className="studio-chip">Missing</span>;
  if (active.status === 'published') return <span className="studio-chip is-live">Live</span>;
  const name = active.status === 'ready' ? 'Ready' : 'Draft';
  return <span className={`studio-chip is-${active.status}`}>{live ? `${name}, older one live` : name}</span>;
}

/** Runs a studio action and shows what went wrong in plain words. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setProblem(null);
    try {
      await work();
      return true;
    } catch (error) {
      setProblem((error as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, problem, run };
}

export default function Studio({ recipeId, sceneId }: { recipeId?: string; sceneId?: string }) {
  const { signedIn, data, problem } = useStudio();
  const everything = useRecipes(true);
  // Only the Carbonara and what Luca writes here: the "Coming soon" recipes are not in the studio.
  const recipes = useMemo(() => everything.filter((recipe) => !isComingSoon(recipe.id)), [everything]);
  useEffect(() => {
    if (signedIn) void refresh();
  }, [signedIn]);

  if (!API_URL) {
    return (
      <Page>
        <section className="studio-gate">
          <h1>Chef Studio needs its kitchen</h1>
          <p>The website does not know the address of your server yet. Set EXPO_PUBLIC_API_URL, as explained in docs/studio/README.md.</p>
        </section>
      </Page>
    );
  }
  if (!signedIn) return <Page><SignIn /></Page>;
  if (!data) {
    return (
      <Page>
        <section className="studio-gate" role="status">
          <h1>{problem ? 'The studio could not open' : 'Un momento…'}</h1>
          {problem ? <p>{problem}</p> : null}
          {problem ? <button type="button" className="studio-main" onClick={() => void refresh()}>Try again</button> : null}
        </section>
      </Page>
    );
  }
  const recipe = recipes.find((item) => item.id === recipeId);
  if (recipeId && !recipe) return <Page><section className="studio-gate"><h1>No such recipe</h1><button type="button" className="studio-main" onClick={() => router.replace('/studio' as Href)}>All recipes</button></section></Page>;
  if (recipe && sceneId) return <Page plain><Booth recipe={recipe} sceneId={sceneId} data={data} /></Page>;
  return <Page>{recipe ? <RecipePage recipe={recipe} data={data} /> : <Dashboard recipes={recipes} data={data} />}</Page>;
}

function Page({ children, plain }: { children: ReactNode; plain?: boolean }) {
  return <main className={`studio ${plain ? 'is-booth' : ''}`}>{children}</main>;
}

function SignIn() {
  const [password, setPassword] = useState('');
  const { busy, problem, run } = useAction();
  return (
    <section className="studio-gate">
      <span className="studio-lettering" style={{ maskImage: `url(${LETTERING})`, WebkitMaskImage: `url(${LETTERING})` }} role="img" aria-label="The Sound of Love, cooking with Luca" />
      <img className="studio-portrait" src={PORTRAIT} alt="Luca" />
      <h1>Chef Studio</h1>
      <p>Your voice, for every recipe.</p>
      <form
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          void run(() => signIn(password));
        }}>
        {/* Lets password managers file it under a name. */}
        <input type="text" name="username" autoComplete="username" value="chef" readOnly hidden />
        <label htmlFor="studio-password">Password</label>
        <input id="studio-password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
        {problem ? <p className="studio-problem" role="alert">{problem}</p> : null}
        <button type="submit" className="studio-main" disabled={busy || !password}>{busy ? 'Opening…' : 'Open the studio'}</button>
      </form>
    </section>
  );
}

// ---------------------------------------------------------------- all recipes
const FILTERS = {
  all: ['All recipes', () => true],
  new: ['Not started', (p) => p.recorded === 0],
  going: ['In progress', (p) => p.recorded > 0 && p.missing.length > 0],
  complete: ['Completed', (p) => !p.missing.length],
  live: ['Published', (p) => p.live === p.core.length],
  missing: ['Missing recordings', (p) => p.missing.length > 0],
} satisfies Record<string, [string, (progress: Progress) => boolean]>;

function useWaiting(data: StudioData) {
  const [waiting, setWaiting] = useState<Set<string>>(new Set());
  useEffect(() => {
    draftSlots().then(setWaiting, () => undefined);
  }, [data]);
  return waiting;
}

function Dashboard({ recipes, data }: { recipes: Recipe[]; data: StudioData }) {
  const language = useStudioLanguage();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<keyof typeof FILTERS>('all');
  const [adding, setAdding] = useState(false);
  const waiting = useWaiting(data);
  const all = useMemo(() => recipes.map((recipe) => ({ recipe, progress: progressOf(recipe, language, data) })), [recipes, language, data]);
  const shown = all.filter(({ recipe, progress }) => FILTERS[filter][1](progress) && recipe.name.toLowerCase().includes(search.trim().toLowerCase()));
  const total = (pick: (progress: Progress) => number) => all.reduce((sum, { progress }) => sum + pick(progress), 0);
  const facts: [string, string | number][] = [
    ['Recipes', recipes.length],
    ['Recordings', total((p) => p.recorded + p.extrasRecorded)],
    ['Missing', total((p) => p.missing.length)],
    ['Completed recipes', total((p) => (p.missing.length ? 0 : 1))],
    ['Recorded time', clock(total((p) => p.seconds))],
    ['Storage, all languages', size(data.storageBytes)],
  ];
  if (adding) {
    return (
      <>
        <header className="studio-head">
          <div>
            <p>Chef Studio</p>
            <h1>New recipe</h1>
          </div>
        </header>
        <RecipeForm
          onClose={(saved) => {
            setAdding(false);
            if (saved) router.push(`/studio/voice/${saved}` as Href);
          }}
        />
      </>
    );
  }
  return (
    <>
      <header className="studio-head">
        <img className="studio-portrait is-small" src={PORTRAIT} alt="" />
        <div>
          <p>The Sound of Love</p>
          <h1>Chef Studio</h1>
        </div>
        <button type="button" className="studio-round" aria-label="Sign out" onClick={signOut}><Icon name="log-out-outline" /></button>
      </header>
      <button type="button" className="studio-main" onClick={() => setAdding(true)}><Icon name="add" size={20} /> Add a recipe</button>
      <LanguageTabs />
      <dl className="studio-facts">
        {facts.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <div className="studio-find">
        <input type="search" placeholder="Find a recipe" aria-label="Find a recipe" value={search} onChange={(event) => setSearch(event.target.value)} />
        <div className="studio-filters" role="group" aria-label="Show">
          {(Object.keys(FILTERS) as (keyof typeof FILTERS)[]).map((key) => (
            <button key={key} type="button" aria-pressed={key === filter} onClick={() => setFilter(key)}>{FILTERS[key][0]}</button>
          ))}
        </div>
      </div>
      {shown.length ? null : <p className="studio-empty">No recipe matches. Change the search or choose All recipes.</p>}
      <ul className="studio-cards">
        {shown.map(({ recipe, progress }) => {
          const next = progress.missing[0];
          const unsaved = [...waiting].filter((slot) => slot.startsWith(`${recipe.id}|`)).length;
          const status = progress.live === progress.core.length ? 'Published' : progress.live ? `${progress.live} of ${progress.core.length} published` : progress.recorded ? 'Draft' : 'Not started';
          return (
            <li key={recipe.id} className="studio-card">
              <button type="button" className="studio-cover" onClick={() => router.push(`/studio/voice/${recipe.id}` as Href)}>
                <img src={photoOf(recipe)} alt="" loading="lazy" />
                <h2>{recipe.name}</h2>
                <span className={`studio-chip ${progress.live === progress.core.length ? 'is-live' : progress.recorded ? 'is-draft' : ''}`}>{status}</span>
              </button>
              {recipe.draft ? <p className="studio-note">Not in the app yet. Open it to publish the recipe.</p> : null}
              <Bar percent={progress.percent} />
              <p>
                {progress.recorded} of {progress.core.length} recorded{progress.missing.length ? `, ${progress.missing.length} missing` : ''}. {progress.cooking} cooking scenes.
              </p>
              <p className="studio-quiet">
                {progress.languages.length ? `In ${progress.languages.map((item) => item.name).join(' and ')}. ` : ''}
                {progress.updated ? `Updated ${day(progress.updated)}.` : 'Nothing recorded yet.'}
              </p>
              {unsaved ? <p className="studio-note">{unsaved === 1 ? 'One recording is' : `${unsaved} recordings are`} waiting on this device, not saved yet.</p> : null}
              <div className="studio-row">
                <button type="button" className="studio-main" onClick={() => router.push((next ? `/studio/voice/${recipe.id}/${next.id}` : `/studio/voice/${recipe.id}`) as Href)}>
                  <Icon name="mic" size={18} /> {next ? (progress.recorded ? 'Continue recording' : 'Start recording') : 'See recordings'}
                </button>
                <button type="button" className="studio-second" onClick={() => openPreview(recipe)}><Icon name="eye-outline" size={18} /> Preview</button>
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function Bar({ percent }: { percent: number }) {
  return (
    <div className="studio-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-label="Recorded">
      <span style={{ width: `${percent}%` }} />
      <b>{percent}%</b>
    </div>
  );
}

// ---------------------------------------------------------------- one recipe
function RecipePage({ recipe, data }: { recipe: Recipe; data: StudioData }) {
  const language = useStudioLanguage();
  const progress = progressOf(recipe, language, data);
  const waiting = useWaiting(data);
  const { busy, problem, run } = useAction();
  const [playing, setPlaying] = useState<string | null>(null);
  /** The step being written: a new one, or one that was added before. */
  const [writing, setWriting] = useState<VoiceScene | 'new' | null>(null);
  /** The same for a tip or an encouragement. */
  const [tipping, setTipping] = useState<VoiceScene | 'new' | null>(null);
  /** A recipe written here is changed as a whole, its steps too. */
  const own = isOwnRecipe(recipe.id);
  const [editing, setEditing] = useState(false);
  useEffect(() => stopVoice, []);

  const play = (take: Recording) => {
    if (playing === take.id) {
      stopVoice();
      return setPlaying(null);
    }
    unlockVoice();
    setPlaying(take.id);
    const over = () => setPlaying((now) => (now === take.id ? null : now));
    playTake({ ...take, preview: true }, { onEnd: over, onError: over });
  };
  const { ready } = progress;
  const rename = (scene: VoiceScene) => {
    if (own && scene.type === 'cooking_step') return setEditing(true);
    if (scene.added) return scene.type === 'cooking_step' ? setWriting(scene) : setTipping(scene);
    const title = prompt('New name for this step. Leave it empty to go back to the original name.', scene.title);
    if (title === null || title.trim() === scene.title) return;
    void run(() => act({ action: 'title', recipeId: recipe.id, sceneId: scene.id, language, title }));
  };
  const remove = (scene: VoiceScene) => {
    if (scene.added) return void deleteStep(run, scene);
    if (!confirm(`Remove “${scene.title}” from ${recipe.name}?\n\nWithin about a minute, visitors no longer see or hear this step. Your recordings are kept, and you can bring the step back.`)) return;
    void run(() => act({ action: 'scene-remove', recipeId: recipe.id, sceneId: scene.id }));
  };
  const nameOf = (item: Recording) => [...progress.core, ...progress.extras].find((scene) => scene.id === item.sceneId)?.title ?? item.title;
  const publishAll = () => {
    if (!confirm(`Publish ${ready.length} ${ready.length === 1 ? 'recording' : 'recordings'} of ${recipe.name}?\n\n${ready.map(nameOf).join('\n')}\n\nEverybody who cooks this recipe will hear them.`)) return;
    void run(() => act({ action: 'publish', ids: ready.map((item) => item.id) }));
  };

  if (editing) {
    return (
      <>
        <header className="studio-head">
          <div>
            <p>Chef Studio</p>
            <h1>{recipe.name}</h1>
          </div>
        </header>
        <RecipeForm recipe={recipe} onClose={() => setEditing(false)} />
      </>
    );
  }
  const groups: [string, VoiceScene[]][] = [
    ['Welcome', [...progress.core.slice(0, 1), ...progress.extras.filter((scene) => scene.type === 'welcome')]],
    ['Cooking steps', progress.core.slice(1, -1)],
    ['Goodbye', progress.core.slice(-1)],
    ['Ingredients', progress.extras.filter((scene) => scene.type === 'ingredient')],
    ['Tips and encouragement', progress.extras.filter((scene) => scene.type !== 'ingredient' && scene.type !== 'welcome')],
  ];
  return (
    <>
      <header className="studio-head">
        <button type="button" className="studio-round" aria-label="All recipes" onClick={() => router.dismissTo('/studio' as Href)}><Icon name="chevron-back" size={22} /></button>
        <div>
          <p>Chef Studio</p>
          <h1>{recipe.name}</h1>
        </div>
      </header>
      {own ? <RecipeStatus recipe={recipe} onEdit={() => setEditing(true)} /> : null}
      <LanguageTabs />
      <Bar percent={progress.percent} />
      <div className="studio-row">
        <button type="button" className="studio-main" disabled={busy || !ready.length} onClick={publishAll}>
          <Icon name="cloud-upload-outline" size={18} /> {ready.length ? `Publish ${ready.length} ready` : 'Nothing ready to publish'}
        </button>
        <button type="button" className="studio-second" onClick={() => openPreview(recipe)}><Icon name="eye-outline" size={18} /> Preview</button>
      </div>
      {problem ? <p className="studio-problem" role="alert">{problem}</p> : null}
      {groups.map(([name, scenes]) => (
        <section key={name} className="studio-group">
          <h2>{name}</h2>
          <ul>
            {scenes.map((scene) => {
              const { active, live } = takesOf(data, recipe.id, scene.id, language);
              const unsaved = waiting.has(slotOf(recipe.id, scene.id, language));
              return (
                <li key={scene.id}>
                  {active ? (
                    <button type="button" className="studio-round" aria-label={`${playing === active.id ? 'Stop' : 'Play'} ${scene.title}`} onClick={() => play(active)}>
                      <Icon name={playing === active.id ? 'stop' : 'play'} size={18} />
                    </button>
                  ) : (
                    <span className="studio-number" aria-hidden><Icon name="mic-outline" /></span>
                  )}
                  <button type="button" className="studio-scene" onClick={() => router.push(`/studio/voice/${recipe.id}/${scene.id}` as Href)}>
                    <b>{scene.number ? `${scene.number}. ` : ''}{scene.title}</b>
                    <span>{active ? `${clock(heardSeconds(active))}, ${day(active.createdAt)}` : 'Tap to record'}</span>
                  </button>
                  {scene.type === 'cooking_step' || scene.added ? (
                    <button type="button" className="studio-text" aria-label={`${scene.added ? 'Edit' : 'Rename'} ${scene.title}`} disabled={busy} onClick={() => rename(scene)}>
                      <Icon name="pencil-outline" size={18} />
                    </button>
                  ) : null}
                  {/* The last step stays: a recipe without steps cannot be cooked. */}
                  {scene.type === 'cooking_step' && !own && scenes.length > 1 ? (
                    <button type="button" className="studio-text is-danger" aria-label={`Remove ${scene.title}`} disabled={busy} onClick={() => remove(scene)}>
                      <Icon name="trash-outline" size={18} />
                    </button>
                  ) : null}
                  <StatusChip active={active} live={live} waiting={unsaved} />
                </li>
              );
            })}
          </ul>
          {name === 'Cooking steps' && recipe.removed?.length ? (
            <section className="studio-form" aria-label="Removed steps">
              <p className="studio-quiet">Removed. Visitors do not see these steps.</p>
              <ul>
                {recipe.removed.map(({ id, title }) => (
                  <li key={id}>
                    <b>{title}</b>
                    <button type="button" className="studio-text" aria-label={`Bring back ${title}`} disabled={busy} onClick={() => void run(() => act({ action: 'scene-restore', recipeId: recipe.id, sceneId: id }))}>
                      <Icon name="arrow-undo-outline" size={18} /> Bring back
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {own || name !== 'Cooking steps' ? null : writing ? (
            <StepForm key={writing === 'new' ? 'new' : writing.id} recipe={recipe} scenes={scenes} scene={writing === 'new' ? undefined : writing} onClose={() => setWriting(null)} />
          ) : (
            <button type="button" className="studio-text" onClick={() => setWriting('new')}><Icon name="add" size={20} /> Add a step</button>
          )}
          {name !== 'Tips and encouragement' ? null : tipping ? (
            <TipForm key={tipping === 'new' ? 'new' : slotOf(recipe.id, tipping.id, language)} recipe={recipe} data={data} language={language} scene={tipping === 'new' ? undefined : (scenes.find((item) => item.id === tipping.id) ?? tipping)} onClose={() => setTipping(null)} />
          ) : (
            <button type="button" className="studio-text" onClick={() => setTipping('new')}><Icon name="add" size={20} /> Add a tip or encouragement</button>
          )}
        </section>
      ))}
    </>
  );
}

/** Whether visitors have a recipe that was written here, and everything that changes that. */
function RecipeStatus({ recipe, onEdit }: { recipe: Recipe; onEdit: () => void }) {
  const { busy, problem, run } = useAction();
  const publish = (published: boolean) => {
    const question = published ? `Publish ${recipe.name}? Everybody will find it in the app.` : `Take ${recipe.name} out of the app? You keep it here, with its recordings.`;
    if (confirm(question)) void run(() => act({ action: 'recipe-publish', id: recipe.id, published }));
  };
  const remove = async () => {
    if (!confirm(`Delete ${recipe.name} and all its recordings? This cannot be undone.`)) return;
    if (await run(() => act({ action: 'recipe-remove', id: recipe.id }))) router.replace('/studio' as Href);
  };
  const photo = typeof recipe.image === 'string';
  return (
    <section className="studio-form" aria-label="This recipe">
      <p>{recipe.draft ? `Only you can see this recipe.${photo ? '' : ' Add a photo with Edit recipe, then you can publish it.'}` : 'This recipe is in the app for everybody.'}</p>
      {problem ? <p className="studio-problem" role="alert">{problem}</p> : null}
      <div className="studio-row">
        {recipe.draft ? <button type="button" className="studio-main" disabled={busy || !photo} onClick={() => publish(true)}><Icon name="cloud-upload-outline" size={18} /> Publish recipe</button> : null}
        <button type="button" className="studio-second" disabled={busy} onClick={onEdit}><Icon name="pencil-outline" size={18} /> Edit recipe</button>
        <button type="button" className="studio-second" onClick={() => router.push(`/recipe/${recipe.id}?preview=1` as Href)}><Icon name="eye-outline" size={18} /> See its page</button>
      </div>
      {recipe.draft ? (
        <button type="button" className="studio-text is-danger" disabled={busy} onClick={() => void remove()}><Icon name="trash-outline" size={18} /> Delete this recipe</button>
      ) : (
        <button type="button" className="studio-text is-danger" disabled={busy} onClick={() => publish(false)}><Icon name="cloud-offline-outline" size={18} /> Take it out of the app</button>
      )}
    </section>
  );
}

/** Deletes a step of Luca's own for good. Answers whether it is gone. */
const deleteStep = async (run: ReturnType<typeof useAction>['run'], scene: VoiceScene) =>
  confirm(`Delete the step “${scene.title}” and its recordings? This cannot be undone.`) && run(() => act({ action: 'step-remove', id: scene.id }));

/** Writes a step of Luca's own, or changes one. Steps that come with the recipe are only renamed or taken out. */
function StepForm({ recipe, scenes, scene, onClose }: { recipe: Recipe; scenes: VoiceScene[]; scene?: VoiceScene; onClose: () => void }) {
  const [title, setTitle] = useState(scene ? (recipe.steps[scene.recipeStep!]?.title ?? '') : '');
  const [instruction, setInstruction] = useState(scene ? (recipe.steps[scene.recipeStep!]?.instruction ?? '') : '');
  const [after, setAfter] = useState(scenes.at(-1)?.id ?? '');
  const { busy, problem, run } = useAction();
  const send = async (work: () => Promise<unknown>) => {
    if (await run(work)) onClose();
  };
  const save = (event: FormEvent) => {
    event.preventDefault();
    void send(() => act(scene ? { action: 'step-edit', id: scene.id, title, instruction } : { action: 'step-add', recipeId: recipe.id, after, title, instruction }));
  };
  const remove = async () => {
    if (scene && (await deleteStep(run, scene))) onClose();
  };
  return (
    <form className="studio-form" aria-label={scene ? 'Edit step' : 'New step'} onSubmit={save}>
      <label htmlFor="step-title">Name of the step</label>
      <input id="step-title" value={title} maxLength={80} required autoFocus onChange={(event) => setTitle(event.target.value)} />
      <label htmlFor="step-text">What to do</label>
      <textarea id="step-text" value={instruction} maxLength={2000} rows={4} required onChange={(event) => setInstruction(event.target.value)} />
      {scene ? null : (
        <>
          <label htmlFor="step-after">Where</label>
          <select id="step-after" value={after} onChange={(event) => setAfter(event.target.value)}>
            <option value="">At the beginning</option>
            {scenes.map((item) => <option key={item.id} value={item.id}>After {item.number}. {item.title}</option>)}
          </select>
        </>
      )}
      <p className="studio-quiet">Visitors see this step once you publish a recording of it.{scene ? ' If it is already live, your changes are live within about a minute.' : ''}</p>
      {problem ? <p className="studio-problem" role="alert">{problem}</p> : null}
      <div className="studio-row">
        <button type="submit" className="studio-main" disabled={busy || !title.trim() || !instruction.trim()}>{scene ? 'Save step' : 'Add step'}</button>
        <button type="button" className="studio-second" disabled={busy} onClick={onClose}>Cancel</button>
      </div>
      {scene ? <button type="button" className="studio-text is-danger" disabled={busy} onClick={() => void remove()}><Icon name="trash-outline" size={18} /> Delete this step</button> : null}
    </form>
  );
}

/** Writes a tip or encouragement of Luca's own, or changes one. */
function TipForm({ recipe, data, language, scene, onClose }: { recipe: Recipe; data: StudioData; language: Language; scene?: VoiceScene; onClose: () => void }) {
  const [kind, setKind] = useState<'tip' | 'encouragement'>(scene?.type === 'encouragement' ? 'encouragement' : 'tip');
  const [title, setTitle] = useState(scene?.title ?? '');
  const [script, setScript] = useState(() => {
    const { saved, other } = scene ? writtenScript(data, recipe.id, scene, language) : {};
    return saved ?? other ?? '';
  });
  const { busy, problem, run } = useAction();
  const send = async (work: () => Promise<unknown>) => {
    if (await run(work)) onClose();
  };
  const save = (event: FormEvent) => {
    event.preventDefault();
    const words = { recipeId: recipe.id, language, title, script };
    void send(() => act(scene ? { action: 'tip-edit', sceneId: scene.id, ...words } : { action: 'tip-add', kind, ...words }));
  };
  const remove = () => {
    if (scene && confirm(`Delete “${scene.title}” and its recordings, in every language? This cannot be undone.`)) void send(() => act({ action: 'tip-remove', recipeId: recipe.id, sceneId: scene.id }));
  };
  const place = kind === 'tip' ? 'under Ingredients in the AR kitchen' : 'in Practice, when they get something right';
  return (
    <form className="studio-form" aria-label={scene ? 'Edit tip or encouragement' : 'New tip or encouragement'} onSubmit={save}>
      {scene ? null : (
        <>
          <label htmlFor="tip-kind">What is it?</label>
          <select id="tip-kind" value={kind} onChange={(event) => setKind(event.target.value as typeof kind)}>
            <option value="tip">Cooking tip</option>
            <option value="encouragement">Encouragement</option>
          </select>
        </>
      )}
      <label htmlFor="tip-title">Name</label>
      <input id="tip-title" value={title} maxLength={80} required autoFocus onChange={(event) => setTitle(event.target.value)} />
      <label htmlFor="tip-text">What you say</label>
      <textarea id="tip-text" value={script} maxLength={5000} rows={4} required onChange={(event) => setScript(event.target.value)} />
      <p className="studio-quiet">
        {findStation(recipe.id) ? `Visitors hear it ${place}, once you publish a recording of it.` : 'This recipe has no AR kitchen yet, so visitors cannot hear its tips and encouragement for now.'}
      </p>
      {problem ? <p className="studio-problem" role="alert">{problem}</p> : null}
      <div className="studio-row">
        <button type="submit" className="studio-main" disabled={busy || !title.trim() || !script.trim()}>{scene ? 'Save' : 'Add'}</button>
        <button type="button" className="studio-second" disabled={busy} onClick={onClose}>Cancel</button>
      </div>
      {scene ? <button type="button" className="studio-text is-danger" disabled={busy} onClick={remove}><Icon name="trash-outline" size={18} /> Delete it</button> : null}
    </form>
  );
}
