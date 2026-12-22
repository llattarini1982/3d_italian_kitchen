import { Platform } from 'react-native';

/**
 * Hologram integration points.
 *
 * Replace these placeholders as Luca's assets become available.
 * The figures in the design mockups are generic stand-ins, not Luca's likeness.
 */

/**
 * Luca's rigged avatar. `null` shows the procedural hologram chef.
 *
 * To enable: put the file at `assets/models/chef/luca.glb` and set
 *   model: require('../../assets/models/chef/luca.glb'),
 * The older place, `assets/models/luca.glb`, and a remote `https://...glb` URL string also work.
 *
 * The web AR kitchen (/webar) plays these clips when the file has them, and "idle" otherwise:
 * idle, talk, wave, point, stir, pasta, chop, pour, mix, serve, celebrate.
 */
export const LUCA_AVATAR = {
  model: null as number | string | null,
  /** Uniform scale so the avatar stands about 1.8 units (metres) tall. */
  scale: 1,
  /** Turn the model to face the camera, in radians. */
  rotationY: 0,
  /** Extra scale in AR so a life-size avatar stands about 45 cm tall on a real counter. */
  arScale: 0.25,
};

/** Kept for existing imports. */
export const LUCA_AVATAR_MODEL = LUCA_AVATAR.model;

export type ChefPose = 'pasta' | 'stir' | 'talk';

/**
 * Animation clip names tried in order for a recipe step. The first one that
 * exists in the GLB plays, so one avatar file can carry per-step, per-pose and idle clips.
 * Example for step 3 of the ragu: "tagliatelle-al-ragu:step-3", "step-3", "stir", "idle".
 */
export function avatarClipNames(recipeId: string | undefined, stepNumber: number, pose: ChefPose): string[] {
  return [`${recipeId}:step-${stepNumber}`, `step-${stepNumber}`, pose, 'idle'];
}

/**
 * The one clip AR plays for a step. ViroReact cannot check which clips a model contains,
 * so unlike the 3D kitchen there is no fallback chain: name clips after the poses
 * ("stir", "pasta", "talk"), or change this to return e.g. `step-${stepNumber}`.
 */
export function arClipName(_recipeId: string | undefined, _stepNumber: number, pose: ChefPose): string {
  return pose;
}

/** Hologram look, shared by the avatar, the procedural chef and the video hologram. */
export const HOLOGRAM_LOOK = {
  color: '#2fb4ee',
  rim: '#d7f6ff',
  /** Body opacity before the edge glow is added. */
  opacity: 0.5,
  /** Scanlines per world unit (metre). */
  scanlineDensity: 90,
  scanlineSpeed: 2.5,
};

/** Chroma-key settings. Tune these to your studio green, or override them per clip. */
export const CHROMA_KEY = {
  /** The screen colour to remove. */
  color: '#00ff00',
  /** How far from the key colour still counts as background (0 to 1). Raise if green remains. */
  similarity: 0.4,
  /** Width of the soft edge between background and subject (0 to 1). */
  smoothness: 0.08,
  /** How strongly green reflected onto the subject is neutralised (0 to 1). */
  spill: 0.6,
  /** 0 keeps the clip's own colours, 1 is a fully blue hologram. */
  hologramTint: 0.75,
  /** 1 for black-background clips: black turns see-through instead of the key colour (web only; native always does this). */
  blackKey: 0,
};

export type HologramClip = {
  /** A bundled file (`require('...mp4')`) or a remote `https://` URL. */
  source: number | string;
  /** Per-clip overrides of CHROMA_KEY. */
  key?: Partial<typeof CHROMA_KEY>;
};

/**
 * Played when a recipe or step has no clip of its own: Luca's own talking take.
 * Web keys the green copy inside the 3D scene; iOS and Android cannot, so they play a
 * blue-on-black copy as a screen-blended overlay placed behind the counter (see HologramVideo).
 */
const DEFAULT_CLIP: HologramClip = {
  source:
    Platform.OS === 'web'
      ? require('../../assets/holograms/luca-talking-green.mp4')
      : require('../../assets/hologram/chef-talking-blue.mp4'),
};

/**
 * The 3D Kitchen's "3D avatar" tab while LUCA_AVATAR.model is null: the same take in Luca's own colours.
 * Web keys the green copy with no blue tint; native plays the plain black-background copy.
 */
export const AVATAR_CLIP: HologramClip =
  Platform.OS === 'web'
    ? { source: require('../../assets/holograms/luca-talking-green.mp4'), key: { hologramTint: 0 } }
    : { source: require('../../assets/hologram/chef-talking.mp4') };

/**
 * Green-screen clips per recipe and per step (1-based). Example:
 *
 *   'tagliatelle-al-ragu': {
 *     default: { source: require('../../assets/holograms/ragu-intro.mp4') },
 *     steps: {
 *       3: { source: 'https://cdn.example.com/luca/ragu-soffritto.mp4' },
 *       4: { source: require('../../assets/holograms/ragu-brown.mp4'), key: { similarity: 0.45 } },
 *     },
 *   },
 */
export const HOLOGRAM_CLIPS: Record<string, { default?: HologramClip; steps?: Record<number, HologramClip> }> = {
  'spaghetti-alla-carbonara': {
    // Luca cooking each step, in his own recorded voice. Blue on black, for web and native.
    steps: Object.fromEntries(
      [
        require('../../assets/hologram/carbonara-step1-blue.mp4'), // Boil the water: presents the ingredients
        require('../../assets/hologram/carbonara-step2-blue.mp4'), // Crisp the guanciale: "no bacon!"
        require('../../assets/hologram/carbonara-step3-blue.mp4'), // Mix the eggs: yolks, pecorino, pepe
        require('../../assets/hologram/carbonara-step4-blue.mp4'), // Cook the spaghetti
        require('../../assets/hologram/carbonara-step5-blue.mp4'), // Emulsify: cream in, toss, "sound of love"
      ].map((source, index) => [index + 1, { source, key: { blackKey: 1, hologramTint: 0 } }]),
    ),
  },
};

/** Most specific clip available: the step's, then the recipe's, then the default. */
export function getHologramClip(recipeId: string | undefined, stepNumber: number): HologramClip {
  const recipe = recipeId ? HOLOGRAM_CLIPS[recipeId] : undefined;
  return recipe?.steps?.[stepNumber] ?? recipe?.default ?? DEFAULT_CLIP;
}

/** The same step clips in Luca's own colours, for the 3D Kitchen's "Natural colour" tab (1-based steps). */
const NATURAL_CLIPS: Record<string, Record<number, HologramClip>> = {
  'spaghetti-alla-carbonara': Object.fromEntries(
    [
      require('../../assets/hologram/carbonara-step1.mp4'),
      require('../../assets/hologram/carbonara-step2.mp4'),
      require('../../assets/hologram/carbonara-step3.mp4'),
      require('../../assets/hologram/carbonara-step4.mp4'),
      require('../../assets/hologram/carbonara-step5.mp4'),
    ].map((source, index) => [index + 1, { source, key: { blackKey: 1, hologramTint: 0 } }]),
  ),
};

/** Natural-colour clip for a step, falling back to Luca's welcome take. */
export function getNaturalClip(recipeId: string | undefined, stepNumber: number): HologramClip {
  return (recipeId ? NATURAL_CLIPS[recipeId]?.[stepNumber] : undefined) ?? AVATAR_CLIP;
}

/**
 * Luca cut out on one key colour for ViroReact, made by scripts/make-ar-clips.py. Native AR only.
 * Size in metres: he stands 45 cm tall in a 496x688 frame, feet on its bottom edge.
 */
export const AR_CLIP = { keyColor: '#00ffff', width: 0.342, height: 0.475 };

const AR_IDLE: number = require('../../assets/hologram-ar/idle.mp4');

/** Index 0 is setting out the ingredients, then one clip per step. */
const AR_CLIPS: Record<string, number[]> = {
  'spaghetti-alla-carbonara': [
    require('../../assets/hologram-ar/carbonara-welcome.mp4'),
    require('../../assets/hologram-ar/carbonara-step1.mp4'),
    require('../../assets/hologram-ar/carbonara-step2.mp4'),
    require('../../assets/hologram-ar/carbonara-step3.mp4'),
    require('../../assets/hologram-ar/carbonara-step4.mp4'),
    require('../../assets/hologram-ar/carbonara-step5.mp4'),
  ],
};

/** AR clip for a step (0 = setting out the ingredients). Steps without one show Luca waiting, silently. */
export function getARClip(recipeId: string | undefined, stepNumber: number): number {
  return (recipeId ? AR_CLIPS[recipeId]?.[stepNumber] : undefined) ?? AR_IDLE;
}

/** Close-up how-to videos for the Step-by-Step page (1-based steps), square. Not holograms: they play in a normal player. */
export const STEP_VIDEOS: Record<string, Record<number, { source: number; label: string }>> = {
  'spaghetti-alla-carbonara': {
    2: {
      source: require('../../assets/hologram/carbonara-step2-cutting.mp4'),
      label: 'Video: Chef Luca slices the guanciale and chops it into strips',
    },
  },
};

/** Luca's recording of "Perfetto! You selected all our ingredients. Let's start!" */
export const READY_VOICE: number = require('../../assets/hologram/all-ingredients-ready.m4a');

/**
 * Ingredient explainer clips (black-background, already keyed). `null` shows HOLOGRAM_STILL.
 * Metro resolves require() at bundle time, so a missing file breaks the build: drop the file
 * into assets/hologram/ first, then uncomment its line. A remote https URL string also works.
 */
export const EXPLAINER_CLIPS: { idle: number | string | null; talking: number | string | null } = {
  idle: require('../../assets/hologram/chef-idle.mp4'),
  talking: require('../../assets/hologram/chef-talking.mp4'),
};

/**
 * Recipe-specific welcome takes for the ingredient explainer: Luca's clip (with his voice) and the
 * words he says, shown in the speech bubble. Recipes without one use EXPLAINER_CLIPS.talking.
 */
export const EXPLAINER_WELCOMES: Record<string, { clip: number | string; line: string }> = {
  'spaghetti-alla-carbonara': {
    clip: require('../../assets/hologram/welcome-spaghetti-alla-carbonara.mp4'),
    line: "Ciao! I am Chef Luca. Today we make Spaghetti alla Carbonara. Let's start cooking by putting all our ingredients on the counter. Let's go!",
  },
};

/** Still used for the Expo Go AR preview and Ask the Chef header. */
export const HOLOGRAM_STILL = require('../../assets/images/kitchen/hologram-chef.jpg');

export const KITCHEN_HERO = require('../../assets/images/kitchen/hero.jpg');

export const ASK_CHEF_HERO = require('../../assets/images/kitchen/ask-chef.jpg');
