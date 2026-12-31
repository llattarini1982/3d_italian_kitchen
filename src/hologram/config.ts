import { Platform } from 'react-native';

import { API_URL } from '@/runtime/environment';

/**
 * Hologram integration points.
 *
 * Replace these placeholders as Luca's assets become available.
 * The figures in the design mockups are generic stand-ins, not Luca's likeness.
 */

/**
 * Luca's rigged avatar for the 3D Kitchen's "3D" tab. `null` hides that tab. His phone scan
 * (`require('../../assets/models/chef/luca-speaking.glb')`) is off since 2026-12-25: it deforms him, and the
 * hologram is made from his films. A remote `https://...glb` URL string also works.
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

/**
 * The avatar in AR (/webar and the phone app). `null` keeps Luca's filmed cooking and voice there, because the avatar
 * cannot do most of the movements yet. Set it to `LUCA_AVATAR.model` once the file also has the clips
 * wave, point, pasta, chop, pour, mix, serve and celebrate (/webar plays "idle" for a missing one; ViroReact cannot).
 */
export const AR_AVATAR_MODEL = null as number | string | null;

export type ChefPose = 'pasta' | 'stir' | 'talk' | 'idle';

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
  /** Picture on top, cut-out mask below (scripts/make-kitchen-clips.py). Web kitchen only. */
  packed?: boolean;
  /** Packed clips: what Luca does between takes. Without `repeat` he stays with it after one take. */
  rest?: number;
  repeat?: boolean;
  /** The film shows a pan that stays in one place (PAN in VideoHologram.web.tsx): it stands on the lit burner beside the pot. */
  pan?: boolean;
  /** What the way on says once he has finished and only repeats himself. */
  then?: string;
  /** The film's bowl stays in one place (BOWL in VideoHologram.web.tsx): it stands on the worktop. */
  bowl?: boolean;
  /** Beside the bowl, his tongs lie in front of it: the film shows more of the worktop. Web kitchen only. */
  tongs?: boolean;
  /** The film is 640 columns wide instead of 496, to the right: it reaches over the kitchen's own pot. Web kitchen only. */
  wide?: boolean;
  /** Second of the recording at which he switches off the burner under his pan. Web kitchen only. */
  flameOut?: number;
  /** Second of the recording at which he turns that burner low; negative when it is low from the start. Web kitchen only. */
  flameLow?: number;
  /** Second of the recording from which steam rises from his pan; negative for from the start. Web kitchen only. */
  steam?: number;
  /** He works at the left of the burner, where the guanciale fries in the kitchen's own pan meanwhile. Web kitchen only. */
  aside?: boolean;
  /** Metres to raise Luca during this take, so a pan he holds low still clears the worktop. */
  lift?: number;
  /** Made to fit one Chef Studio recording: the picture waits for that voice and keeps to it. Web kitchen only. */
  follow?: [number, number][];
  /** A film on flat magenta, straight from Chef Studio: the part of it that fills the packed frame. */
  cut?: [number, number, number, number];
  /** Luca from head to feet, drawn in points of light on the floor in front of the counter. Web kitchen only. */
  front?: boolean;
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
 * The 3D Kitchen's "Natural" tab: the same take in Luca's own colours.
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
 * Where Luca stands in the 3D Kitchen, in metres: behind the island (its top ends at z -1.22),
 * a little right of centre. `drop` seats the pans he holds just above the worktop's back edge.
 */
export const KITCHEN_CHEF = { x: 0.12, z: -1.42, height: 1.82, drop: 0.07 };

/** The burner in front of him, in metres, on the same hob as the pot. `top` is where a pan stands. */
export const KITCHEN_BURNER = { x: KITCHEN_CHEF.x, z: -1.05, top: 1.04 };

/** Where he stands while the guanciale fries beside him, and how far the camera goes along so that a phone shows both. */
export const KITCHEN_ASIDE = { x: -0.42, camera: -0.17 };

/** How far the camera goes along on a phone, in metres, when he works at the pot beside him. */
export const KITCHEN_POT_CAMERA = 0.34;

/** How far back on the worktop the front of his bowl stands, in metres. */
export const KITCHEN_BOWL = { z: -0.96 };

/** Where his welcome hologram stands, in metres: on the floor between the visitor and the island (its front is at z -0.16). How far to the left: greeterX in framing.ts. */
export const KITCHEN_GREETER = { z: 0.45 };

/** Size of a clip's frame and how far its top edge is above the floor, with Luca at his real height. */
export const KITCHEN_FRAME = {
  /** scripts/make-kitchen-clips.py: 496x624, he is 729 px tall with his cap at row 100. */
  packed: { width: (KITCHEN_CHEF.height * 496) / 729, height: (KITCHEN_CHEF.height * 624) / 729, top: (KITCHEN_CHEF.height * 829) / 729 },
  /** The welcome hologram: 360x640, he is 485 px tall with his feet at row 575. */
  front: { width: (KITCHEN_CHEF.height * 360) / 485, height: (KITCHEN_CHEF.height * 640) / 485, top: (KITCHEN_CHEF.height * 575) / 485 },
  /** The full-body 9:16 clips: he fills 76% of the frame, with 10% of it below his feet. */
  full: { width: (KITCHEN_CHEF.height * 9) / 16 / 0.76, height: KITCHEN_CHEF.height / 0.76, top: (KITCHEN_CHEF.height * 0.9) / 0.76 },
};

// Metro only bundles the branch for the platform it builds, so native apps do not carry these.
const PACKED =
  Platform.OS === 'web'
    ? {
        idle: require('../../assets/hologram-kitchen/idle.mp4') as number,
        welcome: require('../../assets/hologram-kitchen/welcome.mp4') as number,
        recipes: {
          // Index 0 is the welcome, then one clip per step.
          'spaghetti-alla-carbonara': [
            require('../../assets/hologram-kitchen/carbonara-welcome.mp4'),
            require('../../assets/hologram-kitchen/carbonara-step1.mp4'),
            require('../../assets/hologram-kitchen/carbonara-step2.mp4'),
            require('../../assets/hologram-kitchen/carbonara-step3-table.mp4'),
            require('../../assets/hologram-kitchen/carbonara-step4.mp4'),
            require('../../assets/hologram-kitchen/carbonara-step5.mp4'),
          ],
        } as Record<string, number[]>,
        /** Films with a pan on the burner, and what follows them: he goes on stirring, so the pan never disappears. */
        pans: { 'spaghetti-alla-carbonara': { 2: require('../../assets/hologram-kitchen/carbonara-step2-stir.mp4') } } as Record<string, Record<number, number>>,
        /** Steps in which he works beside the guanciale in the pan, with his bowl on the worktop, and what follows them: he goes on whisking. */
        aside: { 'spaghetti-alla-carbonara': { 3: require('../../assets/hologram-kitchen/carbonara-step3-whisk.mp4') } } as Record<string, Record<number, number>>,
        lifts: { 'spaghetti-alla-carbonara': { 5: 0.06 } } as Record<string, Record<number, number>>,
      }
    : null;

const GREETING: HologramClip | null =
  Platform.OS === 'web'
    ? {
        source: require('../../assets/hologram-kitchen/greeting.mp4'),
        rest: require('../../assets/hologram-kitchen/greeting-idle.mp4'),
        packed: true,
        front: true,
      }
    : null;

/**
 * Welcomes made for one recipe. The Carbonara's says his Chef Studio "Recipe introduction" of 24 December 2026: that
 * recording is the film's own sound, so his lips always fit. A new recording there needs a new film.
 */
const GREETINGS: Record<string, number> =
  Platform.OS === 'web' ? { 'spaghetti-alla-carbonara': require('../../assets/hologram-kitchen/greeting-carbonara.mp4') } : {};

/** His hologram welcome, in his own voice: the recipe's, or the film of WelcomeIntro without its background. */
export const getGreeting = (recipeId: string): HologramClip | null => GREETING && { ...GREETING, source: GREETINGS[recipeId] ?? GREETING.source };

/**
 * Films whose lips fit one Chef Studio recording, by that recording's path. "times" and "cut" are what the studio
 * worked out for the film (see StepHologram). A new recording has a new path, so his lips never say something else.
 */
type VoiceFilm = { times: [number, number][]; cut: [number, number, number, number] };
const VOICE_FILMS: Record<string, Pick<HologramClip, 'cut' | 'rest' | 'aside' | 'bowl' | 'tongs' | 'wide' | 'pan' | 'flameOut' | 'flameLow' | 'steam' | 'then'> & { times: [number, number][]; source: number }> =
  Platform.OS === 'web'
    ? {
        'voice-recordings/spaghetti-alla-carbonara/en/cut-guanciale/20261224151207-829f906b.m4a': {
          source: require('../../assets/hologram-kitchen/carbonara-cut-guanciale.mp4'),
          times: [[0.06, 0.16], [1.06, 1.16], [2.36, 3.14], [3.04, 3.82], [5.2, 6.5], [5.74, 7.04], [6.04, 7.1], [7.42, 8.48], [9.58, 9.04]],
          cut: [-0.4443, -0.2762, 1.9553, 1.3837],
        },
        // His own "Put guanciale into the pan", made for this recording and already in its time: second 0 is 1.0 in the recording.
        'voice-recordings/spaghetti-alla-carbonara/en/step-1f7877c9-353e/20261227123032-7f4c653e.m4a': {
          source: require('../../assets/hologram-kitchen/carbonara-guanciale-pan-talk.mp4'),
          times: [[1, 0], [26, 25]],
          rest: require('../../assets/hologram-kitchen/carbonara-guanciale-pan-talk-rest.mp4'),
          pan: true,
        },
        // Two films made for this recording, joined and already in its time: second 0 is his first word. He goes on whisking in the same bowl.
        'voice-recordings/spaghetti-alla-carbonara/en/mix-eggs/20261224151345-3835c1b5.m4a': {
          source: require('../../assets/hologram-kitchen/carbonara-mix-eggs.mp4'),
          times: [[1.24, 0], [56.2, 54.96]],
          rest: require('../../assets/hologram-kitchen/carbonara-mix-eggs-rest.mp4'),
          aside: true,
          bowl: true,
          then: 'Time to add some black pepper',
        },
        // Three films made for this recording, joined and already in its time: second 0 is 1.2 in the recording. One bowl in all three.
        // At "Look at that... che meraviglia!" he stops whisking, opens his hand and stands ready.
        'voice-recordings/spaghetti-alla-carbonara/en/mix-eggs/20261229064617-3bbb0fde.m4a': {
          source: require('../../assets/hologram-kitchen/carbonara-mix-eggs-3.mp4'),
          times: [[1.2, 0], [65.2, 64]],
          rest: require('../../assets/hologram-kitchen/carbonara-mix-eggs-3-rest.mp4'),
          aside: true,
          bowl: true,
          then: 'Time to add some black pepper',
        },
        // Made for this recording and already in its time: second 0 is 1.0 in the recording. He grinds the pepper with both hands.
        'voice-recordings/spaghetti-alla-carbonara/en/step-ed71c016-7680/20261229061058-7d7c23a7.m4a': {
          source: require('../../assets/hologram-kitchen/carbonara-add-pepper.mp4'),
          times: [[1, 0], [10.08, 9.08]],
          rest: require('../../assets/hologram-kitchen/carbonara-add-pepper-rest.mp4'),
          aside: true,
          bowl: true,
          then: 'Time to remove the guanciale',
        },
        // Made for this recording and already in its time: second 0 is 0.6 in the recording. He switches off the fire and lifts the guanciale into a bowl with his black tongs.
        // After his last word the film goes on: he lays the tongs on the worktop.
        'voice-recordings/spaghetti-alla-carbonara/en/cook-pasta/20261229090506-617e9151.m4a': {
          source: require('../../assets/hologram-kitchen/carbonara-remove-guanciale.mp4'),
          times: [[0.6, 0], [16.7, 16.1]],
          rest: require('../../assets/hologram-kitchen/carbonara-remove-guanciale-rest.mp4'),
          pan: true,
          bowl: true,
          tongs: true,
          flameOut: 12.2,
          then: 'Time to add some white wine',
        },
        // Made for this recording and already in its time: second 0 is 0.6 in the recording. He pours the wine into the fat, turns the fire low and smells it, puts the bottle away behind the counter and smiles; the guanciale waits in its bowl and the tongs lie beside it.
        'voice-recordings/spaghetti-alla-carbonara/en/emulsify/20261224151616-aa66faeb.m4a': {
          source: require('../../assets/hologram-kitchen/carbonara-white-wine.mp4'),
          times: [[0.6, 0], [16.5, 15.9]],
          rest: require('../../assets/hologram-kitchen/carbonara-white-wine-rest.mp4'),
          pan: true,
          bowl: true,
          tongs: true,
          flameLow: 14.8,
          steam: 11,
          then: 'Time for the spaghetti',
        },
        // Made for this recording and already in its time: second 0 is 0.8 in the recording. He takes the spaghetti from behind the counter, shows it and drops it into the kitchen's own pot; pan, bowl and tongs stay as step 7 leaves them.
        'voice-recordings/spaghetti-alla-carbonara/en/step-da7084cf-116e/20261230125520-ae17e3ac.m4a': {
          source: require('../../assets/hologram-kitchen/carbonara-choose-pasta.mp4'),
          times: [[0.8, 0], [26.7, 25.9]],
          rest: require('../../assets/hologram-kitchen/carbonara-choose-pasta-rest.mp4'),
          pan: true,
          bowl: true,
          tongs: true,
          wide: true,
          flameLow: -1,
          steam: -1,
          then: 'Time to move the spaghetti',
        },
        // Made for this recording and already in its time: second 0 is 0.6 in the recording. He takes the tongs from the table, lifts the spaghetti out of the kitchen's own pot into the pan and stirs; only the bowl stays on the table.
        'voice-recordings/spaghetti-alla-carbonara/en/serve/20261224160442-a5461d8b.m4a': {
          source: require('../../assets/hologram-kitchen/carbonara-move-pasta.mp4'),
          times: [[0.6, 0], [13.9, 13.3]],
          rest: require('../../assets/hologram-kitchen/carbonara-move-pasta-rest.mp4'),
          pan: true,
          bowl: true,
          tongs: true,
          wide: true,
          flameLow: -1,
          steam: -1,
          then: 'Time to add the pasta water',
        },
        // Made for this recording and already in its time: second 0 is 0.2 in the recording. He pours pasta water into the pan, stirs clockwise and tastes; then he goes on stirring.
        'voice-recordings/spaghetti-alla-carbonara/en/step-d48c4af0-e5f4/20261224160726-79401b3f.m4a': {
          source: require('../../assets/hologram-kitchen/carbonara-pasta-water.mp4'),
          times: [[0.2, 0], [12.4, 12.2]],
          rest: require('../../assets/hologram-kitchen/carbonara-pasta-water-rest.mp4'),
          pan: true,
          bowl: true,
          tongs: true,
          wide: true,
          flameLow: -1,
          steam: -1,
          then: 'Time to add some guanciale',
        },
      }
    : {};

/** The film made for a recording, if there is one: first one from Chef Studio, then one that comes with the app. */
export function getVoiceFilm(path: string | undefined, natural: boolean, studio?: VoiceFilm & { url: string }): HologramClip | undefined {
  const film = path ? VOICE_FILMS[path] : undefined;
  const source = studio ? `${API_URL}${studio.url}` : film?.source;
  if (!PACKED || source === undefined) return undefined;
  const { times, ...look } = studio ? { times: studio.times, cut: studio.cut } : film!;
  return { rest: PACKED.idle, ...look, source, packed: true, follow: times, key: { hologramTint: natural ? 0 : CHROMA_KEY.hologramTint } };
}

/**
 * What Luca does in the 3D Kitchen. Step 0 is his welcome. On web he cooks the step, rests, and cooks it
 * again without sound; a step with no clip of its own shows him waiting at the counter.
 */
export function getKitchenClip(recipeId: string | undefined, stepNumber: number, natural: boolean): HologramClip {
  const own = recipeId ? HOLOGRAM_CLIPS[recipeId]?.steps?.[stepNumber] : undefined;
  // A green-screen clip added to HOLOGRAM_CLIPS (no black key) still wins over the built-in ones.
  if (!PACKED || (own && !own.key?.blackKey)) return (natural ? getNaturalClip : getHologramClip)(recipeId, stepNumber || 1);
  const key = { hologramTint: natural ? 0 : CHROMA_KEY.hologramTint };
  const take = (recipeId ? PACKED.recipes[recipeId]?.[stepNumber] : undefined) ?? (stepNumber === 0 ? PACKED.welcome : null);
  if (take === null) return { source: PACKED.idle, packed: true, key };
  const stir = PACKED.pans[recipeId ?? '']?.[stepNumber];
  if (stir !== undefined) return { source: take, packed: true, key, rest: stir, pan: true };
  const whisk = PACKED.aside[recipeId ?? '']?.[stepNumber];
  if (whisk !== undefined) return { source: take, packed: true, key, rest: whisk, repeat: true, aside: true, bowl: true };
  return { source: take, packed: true, key, rest: PACKED.idle, repeat: stepNumber > 0, lift: PACKED.lifts[recipeId ?? '']?.[stepNumber] };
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

/**
 * WebAR scenes in which Luca's filmed clip is heard. A clip covers a whole recipe step, so of two scenes that share
 * one step only the scene named here plays its sound. Keys are scene ids from src/webar/stations/.
 */
const FILMED_SCENES: Record<string, readonly string[]> = {
  'spaghetti-alla-carbonara': ['prepare', 'cut-guanciale', 'mix-eggs', 'cook-pasta', 'emulsify'],
};

export function hasFilmedVoice(recipeId: string, sceneId: string): boolean {
  return FILMED_SCENES[recipeId]?.includes(sceneId) ?? false;
}

/** `at` is the second of the recording at which the window opens; without it, right after he begins. */
type CloseUpFilm = { source: number; label: string; at?: number };
/** Real food in a small window of the 3D Kitchen while he says a scene, by recipe and scene. Web only. */
const CLOSE_UPS: Record<string, Record<string, CloseUpFilm[]>> =
  Platform.OS === 'web'
    ? {
        'spaghetti-alla-carbonara': {
          'step-1f7877c9-353e': [{ source: require('../../assets/hologram-kitchen/carbonara-guanciale-frying.mp4'), label: 'Close-up: the guanciale frying in the pan' }],
          // At "add our beautiful Pecorino Romano" and from "Now keep mixing" on, ending on the finished cream.
          'mix-eggs': [
            { source: require('../../assets/hologram-kitchen/carbonara-mix-eggs-pecorino.mp4'), label: 'Close-up: grated pecorino going into the eggs', at: 24.2 },
            { source: require('../../assets/hologram-kitchen/carbonara-mix-eggs-inside.mp4'), label: 'Close-up: the eggs and pecorino mixed together', at: 48.8 },
          ],
        },
      }
    : {};

/** The close-ups for the recording that is playing: "voice-recordings/<recipe>/<language>/<scene>/<file>". */
export function getCloseUps(path: string | undefined) {
  const [, recipeId, , sceneId] = path?.split('/') ?? [];
  return CLOSE_UPS[recipeId]?.[sceneId];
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

/** When Luca's lips start and stop moving in EXPLAINER_CLIPS.talking, in seconds. */
export const TALKING_SPEECH: [number, number] = [1.01, 10.69];

/**
 * Recipe-specific welcome takes for the ingredient explainer: Luca's clip (with his voice) and the
 * words he says, shown in the speech bubble. Recipes without one use EXPLAINER_CLIPS.talking.
 */
export const EXPLAINER_WELCOMES: Record<string, { clip: number | string; line: string; speech: [number, number] }> = {
  'spaghetti-alla-carbonara': {
    clip: require('../../assets/hologram/welcome-spaghetti-alla-carbonara.mp4'),
    line: "Ciao! I am Chef Luca. Today we make Spaghetti alla Carbonara. Let's start cooking by putting all our ingredients on the counter. Let's go!",
    // When his lips start and stop moving, in seconds: a Chef Studio recording is fitted to it.
    speech: [0.33, 9.87],
  },
};

/** Still used for the Expo Go AR preview and Ask the Chef header. */
export const HOLOGRAM_STILL = require('../../assets/images/kitchen/hologram-chef.jpg');

export const KITCHEN_HERO = require('../../assets/images/kitchen/hero.jpg');

/** His welcome in front of the counter, shown until the 3D scene has loaded: a picture of that scene. */
export const GREETING_STILL = require('../../assets/images/kitchen/welcome.jpg');

export const ASK_CHEF_HERO = require('../../assets/images/kitchen/ask-chef.jpg');
