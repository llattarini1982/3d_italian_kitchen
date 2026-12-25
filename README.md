# Italian Kitchen 3D

Starter project for an iOS and Android app where a hologram chef shows how to make Italian recipes.

This is source code you can open and keep building. The hologram figures in the design mockups are generic placeholders, not Luca Lattarini's likeness.

## What you can run today

| Feature | Expo Go | Development build / EAS |
| --- | --- | --- |
| Home, recipes, favorites, search, step-by-step | Yes | Yes |
| 3D kitchen with hologram chef, or your GLB avatar | Yes | Yes |
| Video hologram mode (chroma-keyed on web, tinted overlay on phones) | Yes | Yes |
| Ask the Chef: AI answers with a backend, local answers without | Yes | Yes |
| Ask the Chef by voice | No | Yes |
| Step timers | Yes | Yes |
| Camera preview of the AR chef screen | Yes, after camera permission | Yes |
| True AR placement on a real counter (ViroReact) | No | Yes, on a physical phone |

Expo Go cannot load ViroReact. The AR screen stays usable in Expo Go by showing the camera and a hologram overlay. Counter tracking starts only after you install a development build.

iOS simulators are a poor test for this app. Use a physical iPhone with Expo Go, TestFlight, or a development build. Android emulators also cannot run AR.

## Windows setup

You do not need a Mac or Xcode. iOS builds run on Expo's servers with EAS Build.

1. Install [Node.js 22 LTS](https://nodejs.org/) (22.13 or newer).
2. Install the Expo Go app on your phone. It must support Expo SDK 58.
3. In PowerShell or Windows Terminal:

```powershell
cd italian-kitchen-3d
npm install
npx expo start
```

The start script opens the project for Expo Go. After you install a development build, use `npx expo start --dev-client` instead.

4. Scan the QR code with Expo Go (Android) or the Camera app (iPhone).
5. Keep the phone and the Windows PC on the same Wi-Fi network. If the QR code fails, press `s` in the terminal to switch the connection, or run `npx expo start --tunnel`.

Useful checks:

```powershell
npm run typecheck
npx expo-doctor
```

## EAS Build from Windows

Install the CLI and sign in with the Expo account that should own the project:

```powershell
npm install -g eas-cli
eas login
eas init
```

`eas init` writes the project id into the app config. Do this once before the first cloud build.

### Development build (needed for real AR)

```powershell
eas build --profile development --platform android
eas build --profile development --platform ios
```

Install the build on the phone, then start the dev server for that build:

```powershell
npx expo start --dev-client
```

AR needs a physical device. After the development build is installed, open a recipe and choose **Open AR Chef**.

### Preview and store builds

```powershell
eas build --profile preview --platform android
eas build --profile production --platform ios
eas build --profile production --platform android
```

Submit the iOS production build to TestFlight:

```powershell
eas submit --platform ios --profile production
```

Apple requires an Apple Developer account for TestFlight and App Store builds. EAS handles signing in the cloud. Change `ios.bundleIdentifier` and `android.package` in `app.json` before the first store build if you want your own identifiers.

Profiles live in `eas.json`:

- `development` — development client, internal distribution, Android APK
- `preview` — internal test build without the dev client
- `production` — store build, version auto-increment

## Project structure

```text
src/app/                 Expo Router screens
  (tabs)/index.tsx       Home
  (tabs)/recipes.tsx     Recipe list
  (tabs)/kitchen.tsx     3D Kitchen
  (tabs)/favorites.tsx   Favorites
  recipe/[id].tsx        Recipe detail
  steps/[id].tsx         Step-by-step
  ar/[id].tsx            AR Chef
  webar/                 Cook with Luca in the browser (web AR)
  studio/                Chef Studio: record Luca's voice (web only, password)
  ask-chef.tsx           Ask the Chef
src/data/recipes.json    Bundled recipe text (also seeds the database)
src/data/recipes.ts      Recipe data layer: bundled, cached, then fetched
src/three/               3D kitchen, GLB avatar loader, hologram shader, chroma-key video
src/studio/              Chef Studio's pages and recorder
src/voice/               Luca's recordings: scenes, texts, playback, moving mouth
src/webar/               Web AR kitchen: recipe stations, animation engine, page
public/webar-assets/     Its 3D models and phone AR files (made by scripts/blender/)
src/ar/                  Expo Go camera fallback and the ViroReact scene
src/hologram/config.ts   Where you plug in Luca's model and video clips
src/services/chefService.ts   The one call site for Ask the Chef
src/services/voice.ts    Speech-to-text (guarded)
src/state/timers.ts      Step timers
backend/                 Vercel functions + Neon Postgres (separate project)
assets/models/           Put chef/luca-speaking.glb here
assets/holograms/        Green-screen clips
eas.json
```

The app works with none of the optional pieces below. Each one replaces a placeholder when you add it.

## Cook with Luca in the browser

Open `/webar` on the web version. See [setup and deploy](docs/webar/README.md), [models](docs/webar/ASSETS.md) and the [testing report](docs/webar/TESTING.md).

## Record Luca's voice

Open `/studio` on the web version to add and publish recipes, and to record, preview and publish Luca's own voice for every recipe. Only the admin chef can sign in. See [Chef Studio](docs/studio/README.md).

## Plug in your assets

### 1. Luca's `.glb` avatar

The 3D Kitchen shows Luca's own films: "Hologram" draws them in the points of light of his welcome, "Natural" in his own colours. The rigged model from his phone scan is off (`LUCA_AVATAR.model` is `null`), because the scan deforms him. A better model gets its own "3D" tab: his lips form the sounds of a Chef Studio recording (`src/voice/mouth.ts`) and his hands follow its words (`src/voice/cues.ts`). To add one:

1. Export a rigged, animated model as a single binary glTF file and save it as `assets/models/chef/luca-speaking.glb`. Stand it upright, feet at the origin, about 1.8 m tall. Keep it small (aim under 10 MB) because it ships inside the app.
2. In `src/hologram/config.ts`, change `LUCA_AVATAR`:

   ```ts
   export const LUCA_AVATAR = {
     model: require('../../assets/models/chef/luca-speaking.glb') as number | string | null,
     scale: 1,       // raise or lower until he stands about 1.8 units tall
     rotationY: 0,   // radians; Math.PI turns him around
     arScale: 0.25,  // size on a real counter in AR
   };
   ```

   A remote `https://...glb` URL string works in place of `require(...)`.
3. Name the animation clips after the movements in `src/voice/cues.ts` (`talk`, `stir`, `mix`, `chop`, `pour`, `sprinkle`, `toss`, `lift`, `show`, `kiss`, `wave`, `point`) plus `idle`. A missing one falls back to `talk`, then `idle`. For lips that follow the sound, add the shapes `mouthOpen`, `mouthRound` and `mouthWide`. For tools in his hands on the web, add bones `grip.L` and `grip.R`.
4. AR keeps his filmed clips until you set `AR_AVATAR_MODEL` in the same file. ViroReact cannot check which clips a file contains, so it plays the clip named after the pose (`stir` or `pasta`). Include those two, or edit `arClipName()` in the same file.
5. Restart the dev server after adding the file (`npx expo start -c`). `metro.config.js` already bundles `.glb`, `.gltf`, `.hdr` and `.ktx2`.

The app keeps the model's own colours. A model without textures gets the blue hologram look (`HOLOGRAM_LOOK`). If it fails to load, the web shows his film and the phone apps show `src/three/PlaceholderChef.tsx`.

### 2. Green-screen video clips

1. Film Luca against an evenly lit, flat green screen, full body, vertical frame. Export H.264 `.mp4`.
2. Put clips in `assets/holograms/`, or host them at an `https://` URL.
3. Register them in `HOLOGRAM_CLIPS` in `src/hologram/config.ts`, per recipe and per step (steps are 1-based):

   ```ts
   export const HOLOGRAM_CLIPS: Record<string, { default?: HologramClip; steps?: Record<number, HologramClip> }> = {
     'tagliatelle-al-ragu': {
       default: { source: require('../../assets/holograms/ragu-intro.mp4') },
       steps: {
         3: { source: 'https://cdn.example.com/luca/ragu-soffritto.mp4' },
         4: { source: require('../../assets/holograms/ragu-brown.mp4'), key: { similarity: 0.45 } },
       },
     },
   };
   ```

   A step with no clip uses the recipe's `default`, then the placeholder clip.
4. Tune the key in `CHROMA_KEY` (or per clip with `key`): `color` is your screen's green, raise `similarity` if green remains, raise `smoothness` for softer edges, raise `spill` if Luca has a green fringe, and set `hologramTint` to 0 to keep natural colours.

On web the 3D Kitchen shows Luca with real cut-out masks from `assets/hologram-kitchen/` (his black cap stays solid). Rebuild them with `python scripts/make-kitchen-clips.py` after changing a clip, and list new ones in `PACKED` in the config. His welcome at the left of the counter is `greeting.mp4` and `greeting-idle.mp4` there: the hologram page's packed welcome and idle clips, drawn as points of light by the shader. The Carbonara has its own, `greeting-carbonara.mp4` (`GREETINGS` in the config): its sound is his Chef Studio recording "Recipe introduction" of 24 December 2026, so a new recording there needs a new film. The wall sign is drawn by `python scripts/make-sign.py`. `node scripts/check-kitchen-framing.mjs` checks that the camera keeps him clear of the header and the recipe card.

On web the green is removed inside the 3D scene by a WebGL shader. On iOS and Android, expo-gl cannot read video frames, so the clip plays as a tinted overlay and the green stays visible. For a keyed result on phones today, export the clips with the background already removed.

### 3. Backend: Vercel API URL and Neon connection string

`backend/` is its own small project. It holds the only API key in the system and serves two endpoints: `POST /api/ask-chef` (Claude answers as the chef, grounded in the recipe and the step you are on) and `GET /api/recipes`.

1. **Neon.** Create a project at [neon.com](https://neon.com). In the dashboard choose **Connect**, keep **Connection pooling** on, and copy the string that looks like `postgresql://user:password@ep-xxxx-pooler.region.aws.neon.tech/neondb?sslmode=require`.
2. **Local env and seed.** This creates the tables and loads the bundled recipes:

   ```powershell
   cd backend
   npm install
   copy .env.example .env
   notepad .env
   npm run seed
   ```

   Paste the Neon string as `DATABASE_URL` and your Claude API key (from [platform.claude.com](https://platform.claude.com)) as `ANTHROPIC_API_KEY`. `.env` is ignored by git. Run `npm run seed` again whenever you edit `src/data/recipes.json`.
3. **Deploy to Vercel**, still inside `backend/`:

   ```powershell
   npx vercel
   npx vercel env add ANTHROPIC_API_KEY production
   npx vercel env add DATABASE_URL production
   npx vercel --prod
   ```

   If you import the repository in the Vercel dashboard instead, set **Root Directory** to `backend` and add the two variables under Settings, Environment Variables.
4. **Point the app at it.** In the project root, copy `.env.example` to `.env.local` and set the production URL Vercel printed, with no trailing slash:

   ```text
   EXPO_PUBLIC_API_URL=https://your-project.vercel.app
   ```

   Restart the dev server. For EAS builds, `.env.local` is not uploaded, so add the same value to each profile in `eas.json`:

   ```json
   "production": { "autoIncrement": true, "env": { "EXPO_PUBLIC_API_URL": "https://your-project.vercel.app" } }
   ```

5. **Check it.** `https://your-project.vercel.app/api/recipes` should return JSON. In the app, ask the chef something that is not in the sample answers.

`EXPO_PUBLIC_API_URL` is a public address, not a secret. Never add an `EXPO_PUBLIC_` variable that holds a key.

Without the URL, or offline, or when the server errors or takes longer than 20 seconds, Ask the Chef answers from `src/data/chefKnowledge.ts` and recipes come from the device cache, then the bundled set. The endpoint limits each client to 10 questions a minute and caps question and history length.

To add or edit recipes without an app release, change rows in the Neon `recipes` table. `data` has the same shape as an entry in `src/data/recipes.json`, plus an optional `"imageUrl": "https://..."`. A recipe with no `imageUrl` uses the bundled photo with the same id, then a stock photo. A step can carry `"timerMinutes": 12` to set its timer.

## Voice, timers and what needs a development build

| Feature | Expo Go | Web preview | Development build / EAS |
| --- | --- | --- | --- |
| Voice questions (speech-to-text) | No, the mic asks a sample question | Chrome and Edge | Yes |
| Step timers with vibration alert | Yes | Yes (no vibration on desktop) | Yes |
| GLB avatar in the 3D kitchen | Yes | Yes | Yes |
| AR counter placement, pinch, drag, rotate | No, camera fallback | No, camera fallback | Yes, physical phone |

`expo-speech-recognition` was added in this version, so rebuild the development client once (`eas build --profile development --platform ios`) before voice questions work on a phone.

Timers appear on steps whose text mentions a time ("simmer for at least an hour", "2 to 3 minutes") or that set `timerMinutes`. A running timer keeps going while you move between steps and screens. It alerts only while the app is open; background alerts would need `expo-notifications`.

In AR: move the phone until a surface is highlighted, tap it to place the chef, drag to move, pinch to resize, twist with two fingers to turn. **Place** starts over.

## Checks

```powershell
npm run typecheck
npx expo lint
node scripts/check-step-duration.mjs
node scripts/check-webar.mjs
cd backend; npm run typecheck
```

## Notes

- Recipe photos were cropped from the design mockups so the starter looks like the intended screens. Replace them with final photography when you have it.
- Favorites and the recipe cache are stored on the device.
- No API keys are included. The only key lives in the backend's environment.
- Expo SDK 58 is pinned because `@reactvision/react-viro` 3.5 requires it and does not yet accept SDK 59.
