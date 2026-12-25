import { useEffect, useRef, useState, type FormEvent } from 'react';

import type { Recipe } from '@/data/types';
import { slug } from '@/voice/scenes';

import { act } from './api';
import { Icon, photoOf, useAction } from './Studio.web';

const CATEGORIES = ['Pasta', 'Sauce', 'Pizza', 'Dolci'];
const DIFFICULTIES = ['Easy', 'Medium', 'Hard'];
const REGIONS = ['Abruzzo', 'Aosta Valley', 'Apulia', 'Basilicata', 'Calabria', 'Campania', 'Emilia-Romagna', 'Friuli-Venezia Giulia', 'Lazio', 'Liguria', 'Lombardy', 'Marche', 'Molise', 'Piedmont', 'Sardinia', 'Sicily', 'Trentino-Alto Adige', 'Tuscany', 'Umbria', 'Veneto'];
const PHOTO_SIDE = 1400;

const shortId = () => crypto.randomUUID().slice(0, 13);

/** What is in the fields: numbers as they are typed, tips one per line. */
type Fields = {
  /** Fixed from the first letter, so saving twice after a lost connection never makes two recipes. */
  id: string;
  name: string;
  description: string;
  category: string;
  difficulty: string;
  regionName: string;
  timeMinutes: string;
  servings: string;
  ingredients: { name: string; amount: string; chefTip: string }[];
  steps: { id: string; title: string; instruction: string; timer: string }[];
  notes: string;
  /** Only a newly chosen one. */
  photo?: string;
};
const noIngredient = { name: '', amount: '', chefTip: '' };
const newStep = () => ({ id: `step-${shortId()}`, title: '', instruction: '', timer: '' });

function fieldsOf(recipe?: Recipe): Fields {
  if (!recipe) return { id: `own-${shortId()}`, name: '', description: '', category: 'Pasta', difficulty: 'Easy', regionName: '', timeMinutes: '', servings: '4', ingredients: [noIngredient], steps: [newStep()], notes: '' };
  return {
    id: recipe.id,
    name: recipe.name,
    description: recipe.description,
    category: recipe.category,
    difficulty: recipe.difficulty,
    regionName: recipe.regionName,
    timeMinutes: String(recipe.timeMinutes),
    servings: String(recipe.servings),
    ingredients: recipe.ingredients.map(({ name, amount, chefTip = '' }) => ({ name, amount, chefTip })),
    steps: recipe.steps.map(({ id, title, instruction, timerMinutes }) => ({ id: id!, title, instruction, timer: timerMinutes ? String(timerMinutes) : '' })),
    notes: recipe.notes.join('\n'),
  };
}

const lines = (text: string) => text.split('\n').map((line) => line.trim()).filter(Boolean);
const toRecipe = ({ id: _id, photo: _photo, ...fields }: Fields) => ({
  ...fields,
  regionId: slug(fields.regionName),
  timeMinutes: Number(fields.timeMinutes),
  servings: Number(fields.servings),
  steps: fields.steps.map(({ timer, ...step }) => ({ ...step, ...(timer && { timerMinutes: Number(timer) }) })),
  notes: lines(fields.notes),
});

/** Any photo the browser can open, made small enough for a phone's connection. */
async function shrink(file: File): Promise<string> {
  const picture = await createImageBitmap(file).catch(() => null);
  if (!picture) throw new Error('This photo cannot be opened here. Try a JPEG or PNG.');
  const scale = Math.min(1, PHOTO_SIDE / Math.max(picture.width, picture.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(picture.width * scale);
  canvas.height = Math.round(picture.height * scale);
  const pen = canvas.getContext('2d')!;
  pen.fillStyle = '#fff';
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.82);
}

function kept(key: string): Fields | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}
function keep(key: string, fields: Fields | null) {
  try {
    if (fields) localStorage.setItem(key, JSON.stringify(fields));
    else localStorage.removeItem(key);
  } catch {
    // Private browsing or no room: the words are still on the screen.
  }
}

/** Writes a new recipe, or changes one that was written here. `onClose` gets the id of what was saved. */
export default function RecipeForm({ recipe, onClose }: { recipe?: Recipe; onClose: (saved?: string) => void }) {
  const key = `chef-studio.recipe.${recipe?.id ?? 'new'}`;
  const [found] = useState(() => kept(key));
  const [start] = useState(() => found ?? fieldsOf(recipe));
  const [fields, setFields] = useState(start);
  const { busy, problem, run } = useAction();
  const changed = !!found || fields !== start;
  // A long recipe on a phone: what is typed survives a closed page.
  useEffect(() => {
    if (fields !== start) keep(key, fields);
  }, [fields, start, key]);

  // The form takes the place of the page: both begin at the top, where the page has its Publish button.
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const page = form.current?.closest('.studio');
    page?.scrollTo(0, 0);
    return () => page?.scrollTo(0, 0);
  }, []);

  const set = (next: Partial<Fields>) => setFields((now) => ({ ...now, ...next }));
  const setIngredient = (index: number, next: Partial<Fields['ingredients'][number]>) => set({ ingredients: fields.ingredients.map((item, at) => (at === index ? { ...item, ...next } : item)) });
  const setStep = (index: number, next: Partial<Fields['steps'][number]>) => set({ steps: fields.steps.map((item, at) => (at === index ? { ...item, ...next } : item)) });
  const stepUp = (index: number) => {
    const steps = [...fields.steps];
    steps.splice(index - 1, 0, ...steps.splice(index, 1));
    set({ steps });
  };
  const removeStep = (index: number) => {
    const step = fields.steps[index];
    if (recipe?.steps.some(({ id }) => id === step.id) && !confirm(`Remove the step “${step.title}”? When you save, its recordings are deleted too.`)) return;
    set({ steps: fields.steps.filter((_, at) => at !== index) });
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!(await run(() => act({ action: 'recipe-save', id: fields.id, recipe: toRecipe(fields), ...(fields.photo && { photo: fields.photo }) })))) return;
    keep(key, null);
    onClose(fields.id);
  };
  const cancel = () => {
    if (changed && !confirm('Leave without saving? What you typed is lost.')) return;
    keep(key, null);
    onClose();
  };
  const photo = fields.photo ?? (typeof recipe?.image === 'string' ? photoOf(recipe) : undefined);
  const live = !!recipe && !recipe.draft;

  return (
    <form ref={form} className="studio-form is-recipe" aria-label={recipe ? 'Edit recipe' : 'New recipe'} onSubmit={save}>
      {found ? <p className="studio-note" role="status">What you typed last time is back. It is not saved yet.</p> : null}
      <label htmlFor="recipe-name">Name of the recipe</label>
      <input id="recipe-name" value={fields.name} maxLength={80} required onChange={(event) => set({ name: event.target.value })} />
      <label htmlFor="recipe-description">Description</label>
      <textarea id="recipe-description" value={fields.description} maxLength={400} rows={3} required onChange={(event) => set({ description: event.target.value })} />
      <label htmlFor="recipe-photo">Photo</label>
      {photo ? <img className="studio-photo" src={photo} alt="The photo of this recipe" /> : <p className="studio-quiet">You can add it later, but a recipe needs one to be published.</p>}
      <input
        id="recipe-photo"
        type="file"
        accept="image/*"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void run(async () => set({ photo: await shrink(file) }));
        }}
      />
      <div className="studio-pair">
        <div>
          <label htmlFor="recipe-category">Category</label>
          <select id="recipe-category" value={fields.category} onChange={(event) => set({ category: event.target.value })}>{CATEGORIES.map((item) => <option key={item}>{item}</option>)}</select>
        </div>
        <div>
          <label htmlFor="recipe-difficulty">Difficulty</label>
          <select id="recipe-difficulty" value={fields.difficulty} onChange={(event) => set({ difficulty: event.target.value })}>{DIFFICULTIES.map((item) => <option key={item}>{item}</option>)}</select>
        </div>
        <div>
          <label htmlFor="recipe-time">Minutes</label>
          <input id="recipe-time" type="number" min={1} max={2880} value={fields.timeMinutes} required onChange={(event) => set({ timeMinutes: event.target.value })} />
        </div>
        <div>
          <label htmlFor="recipe-people">People</label>
          <input id="recipe-people" type="number" min={1} max={50} value={fields.servings} required onChange={(event) => set({ servings: event.target.value })} />
        </div>
      </div>
      <label htmlFor="recipe-region">Region</label>
      <select id="recipe-region" value={fields.regionName} required onChange={(event) => set({ regionName: event.target.value })}>
        <option value="">Choose a region</option>
        {REGIONS.map((item) => <option key={item}>{item}</option>)}
      </select>

      <h2>Ingredients</h2>
      {fields.ingredients.map((item, index) => (
        <fieldset key={index}>
          <legend>Ingredient {index + 1}</legend>
          <div className="studio-pair">
            <input aria-label={`Ingredient ${index + 1}`} placeholder="Flour" value={item.name} maxLength={60} required onChange={(event) => setIngredient(index, { name: event.target.value })} />
            <input aria-label={`Amount ${index + 1}`} placeholder="400 g" value={item.amount} maxLength={40} required onChange={(event) => setIngredient(index, { amount: event.target.value })} />
          </div>
          <input aria-label={`Your tip for ingredient ${index + 1}`} placeholder="Your tip about it (optional)" value={item.chefTip} maxLength={500} onChange={(event) => setIngredient(index, { chefTip: event.target.value })} />
          {fields.ingredients.length > 1 ? (
            <button type="button" className="studio-text is-danger" aria-label={`Remove ingredient ${index + 1}`} onClick={() => set({ ingredients: fields.ingredients.filter((_, at) => at !== index) })}><Icon name="trash-outline" size={18} /> Remove</button>
          ) : null}
        </fieldset>
      ))}
      <button type="button" className="studio-text" disabled={fields.ingredients.length >= 40} onClick={() => set({ ingredients: [...fields.ingredients, noIngredient] })}><Icon name="add" size={20} /> Add an ingredient</button>

      <h2>Steps</h2>
      {fields.steps.map((step, index) => (
        <fieldset key={step.id}>
          <legend>Step {index + 1}</legend>
          <input aria-label={`Name of step ${index + 1}`} placeholder="Name of the step" value={step.title} maxLength={80} required onChange={(event) => setStep(index, { title: event.target.value })} />
          <textarea aria-label={`What to do in step ${index + 1}`} placeholder="What to do" value={step.instruction} maxLength={2000} rows={3} required onChange={(event) => setStep(index, { instruction: event.target.value })} />
          <input aria-label={`Timer for step ${index + 1}, in minutes`} type="number" min={1} max={2880} placeholder="Timer in minutes (optional)" value={step.timer} onChange={(event) => setStep(index, { timer: event.target.value })} />
          <div className="studio-row">
            {index ? <button type="button" className="studio-text" aria-label={`Move step ${index + 1} up`} onClick={() => stepUp(index)}><Icon name="arrow-up" size={18} /> Move up</button> : null}
            {fields.steps.length > 1 ? <button type="button" className="studio-text is-danger" aria-label={`Remove step ${index + 1}`} onClick={() => removeStep(index)}><Icon name="trash-outline" size={18} /> Remove</button> : null}
          </div>
        </fieldset>
      ))}
      <button type="button" className="studio-text" disabled={fields.steps.length >= 40} onClick={() => set({ steps: [...fields.steps, newStep()] })}><Icon name="add" size={20} /> Add a step</button>

      <h2>Tips</h2>
      <label htmlFor="recipe-notes">Your cooking tips, one on each line (optional)</label>
      <textarea id="recipe-notes" value={fields.notes} rows={4} onChange={(event) => set({ notes: event.target.value })} />

      <p className="studio-quiet">{live ? 'This recipe is in the app. Your changes are live within about a minute.' : 'Only you can see it until you publish it.'}</p>
      {problem ? <p className="studio-problem" role="alert">{problem}</p> : null}
      <div className="studio-row">
        <button type="submit" className="studio-main" disabled={busy}>{live ? 'Save and update the app' : 'Save recipe'}</button>
        <button type="button" className="studio-second" disabled={busy} onClick={cancel}>Cancel</button>
      </div>
    </form>
  );
}
