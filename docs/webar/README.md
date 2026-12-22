# Cook with Luca: the web AR kitchen

Spaghetti alla Carbonara on a counter, in the browser. Luca is his own filmed footage, cut out and standing in the 3D scene.

| Address | What it opens |
| --- | --- |
| `/webar`, `/webar/carbonara` | Carbonara |
| `/webar/recipe/<id>` | Any recipe that has a station file |

Useful extras in the address: `?mode=explore`, `cook` or `practice`, `&step=3`, `&people=2`.
In the phone app these addresses open the existing AR Chef screen instead.

## What each device gets

| Device | "View in AR" opens | Notes |
| --- | --- | --- |
| Android Chrome with ARCore | AR inside the page (WebXR) | Tap to place, pinch, twist, drag, all steps and Ask Luca |
| Other Android phones | Google Scene Viewer | The whole recipe as one looping animation |
| iPhone, iPad | Apple Quick Look | The same, with a "Start cooking" button back to the page |
| Computer | A QR code for the phone | Everything else works in 3D |
| No 3D graphics | The written steps, timers and Ask Luca | |

The page checks what the browser can do; it never assumes. Apple and Google draw their own viewers, so our buttons, sound, steam and
timers cannot appear in them. There Luca is still pictures of himself, two for each step.

## Run it

```powershell
npx expo start --web
```

Then open `http://localhost:8081/webar`. AR on a phone needs an `https://` address, so use a deployed preview for that
(see [TESTING.md](TESTING.md)).

## Put it online

`npm run build` writes everything to `dist/`, and `vercel.json` already describes it. No new server, key or paid service is needed.
Files must be served as `model/vnd.usdz+zip` (`.usdz`) and `model/gltf-binary` (`.glb`); check this once after the first deploy:

```powershell
curl.exe -sI https://YOUR-SITE/webar-assets/ar/carbonara.usdz
```

Keep the folder name `webar-assets`. A public folder called `webar` would shadow the `/webar` page.

## How it is put together

| File | Job |
| --- | --- |
| `src/webar/stations/*.json` | One recipe: objects, places, steps, movement, practice tasks |
| `src/webar/engine.ts` | Turns station + step + seconds into where everything is. Playback, practice, tests and the AR files all use it |
| `src/webar/Stage.tsx`, `Chef.tsx`, `Effects.tsx`, `models.ts` | Draw it, handle touch and WebXR |
| `src/webar/WebAR.web.tsx`, `webar.css` | The page: landing, cards, navigation |
| `src/webar/assistant.ts` | Understands questions and commands, using the recipe itself. No AI service, no key |
| `src/webar/assets.ts`, `manifest.json` | The list of all models |

The recipe's words come from the existing recipe, so changing the recipe changes the page.

### Add another recipe

1. Copy `src/webar/stations/spaghetti-alla-carbonara.json` and change it. `src/data/types.ts` (`Station`) explains each field.
2. List it in `src/webar/stations.ts`.
3. Build any missing models ([ASSETS.md](ASSETS.md)), then run `node scripts/check-webar.mjs`.

## Left out on purpose

- Drei, model-viewer and MindAR: the installed Three.js already does what this page needs.
- Matching the room's light in WebXR: soft fixed kitchen light is used.
- Several detail levels per model: the page lowers resolution, shadows and effects by itself when frames get slow.
