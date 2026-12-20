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
  title: string;
  instruction: string;
  /** Timer length. When absent, the app reads a duration from the instruction text. */
  timerMinutes?: number;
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
  notes: string[];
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
