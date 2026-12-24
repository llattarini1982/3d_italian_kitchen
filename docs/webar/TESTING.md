# Testing report

22 December 2026, Windows 11. **No physical phone has been used yet.** What was run where is kept apart below.

## 1. Automated checks

| Check | Result |
| --- | --- |
| `npx tsc --noEmit`, `npx expo lint` | Clean |
| `npm run build` | Builds |
| `node scripts/check-webar.mjs` | 35 models, 7 steps, 9 practice tasks, AR files within Scene Viewer's limits |
| `check-ar-layout`, `check-scale-amount`, `check-step-duration` (already in the project) | Pass |
| glTF validator on `ar/carbonara.glb` | No errors. Warnings about tangents, which viewers work out themselves |
| `ar/carbonara.usdz` opened again in Blender | All seven steps and Luca in place |

## 2. In a browser (Chrome on this computer, production build)

| Tested | Result |
| --- | --- |
| Landing, 7 steps, Explore and Practice to the badge at phone size | Pass, looked at by eye |
| Main screens at tablet, desktop and sideways phone size | Pass, looked at by eye |
| Servings change every amount | Pass |
| Ask Luca: next, repeat, pause, timer, amounts, replacements, change servings, show ingredients | Pass, typed. The microphone was not tested |
| Two models missing; all models missing | Simple shapes instead, cooking goes on |
| No 3D graphics | Written steps still work |
| Camera refused, on `/webar` and on the AR Chef screen | Explained, recipe still usable |
| No AR on the device | QR code |
| iPhone and Android links (browser pretending to be the phone) | Right file and type; the Quick Look button returns to the guided recipe |
| WebXR in a **simulator** (IWER, with a made-up table) | Place, drag, pinch, reset and leave all work |
| Unknown recipe | Explained |
| AR Chef screen, web version | New layout, steps, settings and Ask Luca work |

### Measured

| | |
| --- | --- |
| Downloaded before cooking can start | 5.7 MB (goal: under 10 MB). Fonts 1.8, code 1.3, models 2.0, video 0.4, pictures 0.2 |
| Frames per second, phone-size page | 96 to 100 in every step, also with the processor slowed 4 times |
| Memory after entering and leaving three times | 17.3, 18.1, 18.6 MB; the number of shapes and textures stays the same |
| Drawn per frame | 42 to 56 draw calls, 47,000 to 94,000 triangles |

The frame rate is for **this computer's AMD graphics chip**, at the page's lowest quality level. It does not show that a phone reaches 30.

## 3. On real phones: still to do

You need an `https://` address, such as a Vercel preview. Note the phone model and anything odd.
Frame rate on Android: plug in, open `chrome://inspect` on the computer, and type `__WEBAR__.fps` in the console.

**iPhone (Safari)**

1. Open `/webar`. Nothing hides under the Dynamic Island or the home bar.
2. Start Cooking. Luca moves and speaks; the background behind him is see-through.
3. Go through all seven steps. Start a timer.
4. Ask Luca: type a question. Then try the microphone.
5. View in AR. Point at a table; the kitchen appears, Luca about 40 cm tall, and the recipe plays in a loop.
6. Pinch, twist and drag it. Tap **Start cooking** at the bottom: the page comes back at the recipe.
7. Explore, choose the pan, **On my table**.

**Android (Chrome)**

1. Steps 1 to 4 as above.
2. View in AR. Allow the camera, move slowly, tap to place.
3. Walk around: it stays put. Pinch, twist, drag. Place, **Choose another spot**.
4. Go through the steps and drag food in Practice while in AR. Leave AR.
5. Refuse the camera once (site settings): the 3D version opens with an explanation.
6. On a phone without ARCore, View in AR opens Scene Viewer.

**The phone app (iPhone or Android build)**

The AR Chef screen has a new layout and the Viro scene was not changed, but this build has not been run on a phone.
Check: place Luca, tap ingredient spots, next and previous, **Place** starts again, the hint is below the title and fades.

## Known limits

- In the original `carbonara-step2` video, the cut-out has a hole in the pan during seconds 1 to 4. It needs a new cut-out to fix.
- Luca's published recordings from [Chef Studio](../studio/README.md) come first. Without one, the filmed voice plays for the first scene of each recipe step and the browser's own voice reads the others.
- Quick Look and Scene Viewer show the whole recipe in a loop, without steam or sound.
