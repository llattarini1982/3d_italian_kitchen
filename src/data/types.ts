export type RecipeCategory = 'Pasta' | 'Sauce' | 'Pizza' | 'Dolci';

export type Ingredient = {
  name: string;
  amount: string;
  /** Short Chef Luca explanation and swap tip, shown and spoken by the hologram explainer. */
  chefTip?: string;
  /** Optional pre-generated voice clip (https URL or bundled asset) of Chef Luca explaining this ingredient. */
  audioUrl?: string;
  /** Optional second in a hero ingredient video where Chef Luca explains this ingredient. */
  videoTimestampSec?: number;
};

export type RecipeStep = {
  /** Optional fixed name for Luca's recording of this step. Without one it is made from the title, so set it before renaming a recorded step. */
  id?: string;
  title: string;
  instruction: string;
  /** Timer length. When absent, the app reads a duration from the instruction text. */
  timerMinutes?: number;
  /** Added in Chef Studio. It has no filmed clip and no scene of its own. */
  added?: boolean;
  /** Set once Chef Studio changed the recipe: where the step stood before, from 0. Its films are kept under this place. */
  place?: number;
};

/** A cooking scene that comes with the recipe and that Luca took out in Chef Studio. */
export type RemovedStep = { recipeId: string; sceneId: string };

/** A step Luca added in Chef Studio, in the order he added them. */
export type AddedStep = {
  id: string;
  recipeId: string;
  /** The cooking scene it comes after, or '' for the beginning. */
  after: string;
  /** No words: not public, or removed. It only holds the place for the steps put after it. */
  title: string | null;
  instruction: string | null;
};

export type Recipe = {
  id: string;
  name: string;
  description: string;
  category: RecipeCategory;
  timeMinutes: number;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  servings: number;
  regionId: string;
  regionName: string;
  /** Bundled asset id, or a remote URL when the recipe came from the backend. */
  image: number | string;
  ingredients: Ingredient[];
  steps: RecipeStep[];
  /** Already part of `steps`. The cooking station needs them to find each one's place among its scenes. */
  added?: AddedStep[];
  /** Cooking scenes that are no longer in `steps`. The studio can bring them back. */
  removed?: { id: string; title: string }[];
  notes: string[];
  /** Written in Chef Studio and not published: only the studio and its previews show it. */
  draft?: boolean;
  chefsPick?: boolean;
  popular?: boolean;
};

export type Region = {
  id: string;
  name: string;
  blurb: string;
  image: number;
};

export type HologramMode = 'avatar' | 'video' | 'ar' | 'ask';

// ---------------------------------------------------------------- Cooking station (WebAR)
// A station is plain JSON kept beside the recipe, in src/webar/stations/<recipe id>.json. Recipe text
// stays in recipes.json (or on the server): a station only points at its steps and ingredients.

/** Metres, y up, +z towards the cook. */
export type Vec3 = [number, number, number];

export type StationClip =
  | 'idle' | 'talk' | 'wave' | 'point' | 'stir' | 'pasta' | 'chop' | 'pour' | 'mix' | 'serve' | 'celebrate';

export type StationEffect = 'steam' | 'sizzle' | 'bubbles' | 'salt' | 'pepper' | 'cheese' | 'pour';

export type StationObject = {
  id: string;
  /** Id in src/webar/assets.ts. */
  asset: string;
  position: Vec3;
  /** Degrees: [pitch, yaw, roll], yaw applied last. */
  rotation?: Vec3;
  scale?: number | Vec3;
  /** Not on the counter until an action shows it. */
  hidden?: boolean;
  /** Name of the recipe ingredient this object is, for its amount, tip and label. */
  ingredient?: string;
  /** Label for things that are not recipe ingredients. */
  label?: string;
};

type Timed = {
  /** Seconds into the step. */
  at: number;
  /** Seconds it takes. */
  for: number;
};

export type StationAction = Timed &
  (
    | { do: 'move'; id: string; to?: Vec3; rotate?: Vec3; scale?: number | Vec3; arc?: number; carry?: string[] }
    | { do: 'show' | 'hide'; id: string; style?: 'pop' | 'fade' }
    /** Cross-fades one state of an ingredient into the next: diced to crispy. */
    | { do: 'swap'; id: string; with: string }
    | { do: 'motion'; id: string; motion: 'chop' | 'stir' | 'shake' | 'grate' | 'toss'; size?: number; speed?: number; carry?: string[] }
    | { do: 'tint'; id: string; color: string }
    | { do: 'highlight'; id: string }
    | { do: 'effect'; effect: StationEffect; position: Vec3; size?: number }
    | { do: 'chef'; clip: StationClip }
  );

export type StationCamera = {
  target: Vec3;
  /** Metres that must fit across the screen, so phones and desktops frame the same things. */
  width: number;
  /** Degrees round the station (0 is the cook's side) and above the counter. */
  azimuth?: number;
  elevation?: number;
};

export type StationStep = {
  id: string;
  title: string;
  /** 0-based index of the recipe step this scene shows. Its instruction is the text on screen. */
  recipeStep: number;
  /** Use only these lines of the instruction, 0-based [first, last], when one recipe step takes two scenes. */
  lines?: [number, number];
  /** Said before the instruction. */
  intro?: string;
  duration: number;
  /** Suggested timer. The recipe's own `timerMinutes` wins. */
  timerMinutes?: number;
  camera: StationCamera;
  actions: StationAction[];
  /** What the scenes taken out right before this one would have done: the counter looks as if they were cooked. */
  before?: StationAction[][];
  /** Added in Chef Studio: Luca talks, and nothing on the counter changes. */
  added?: boolean;
};

/** One drag in Practice mode. Its actions play when the right thing lands in the right place. */
export type PracticeTask = {
  prompt: string;
  hint: string;
  item: string;
  target: string;
  praise: string;
  duration: number;
  actions: StationAction[];
};

export type Station = {
  recipeId: string;
  slug: string;
  objects: StationObject[];
  /** Where the chef stands, and his height in station metres (the station is shown at `arScale`). */
  chef: { position: Vec3; height: number };
  /** Station size on a real counter. 0.4 makes a 1 m chef 40 cm tall. */
  arScale: number;
  overview: StationCamera;
  steps: StationStep[];
  practice: { setup: StationAction[]; tasks: PracticeTask[] };
};
