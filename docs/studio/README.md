# Chef Studio

Record Luca's own voice for the Carbonara and for recipes written in the studio, on a phone, in the browser. Published recordings play by themselves in the 3D Kitchen and the web AR kitchen. No new build, no code, no paid audio service.

Open `/studio` on the website and sign in. Only the admin chef gets in: the server refuses everything in the studio without the password. After you sign in, a **Studio** tab appears at the bottom on that device. Visitors never see the tab. The iOS and Android apps have no studio.

The studio lists only the Carbonara and the recipes you add there. The "Coming soon" recipes of the app are not in the studio. One appears when its id is added to `OPEN_RECIPE_IDS` in `src/state/proAccess.ts`, which also opens it for visitors.

## Add a recipe

1. On the first page, **Add a recipe**. Fill in the name, description, photo, ingredients, steps and tips. What you type stays on the device until you save it.
2. **Save recipe**. It is a draft: only you can see it. **See its page** shows it as visitors will.
3. **Publish recipe**. It needs a photo. Visitors find it under Recipes within about a minute, open and free for everybody. You can record your voice for it before or after.
4. **Edit recipe** changes it. If it is already in the app, your changes are live at once. Removing a step also deletes its recordings.
5. **Take it out of the app** hides it again and keeps everything. Then you can also delete it.

This is for recipes written in the studio. The ones that come with the app are still changed in `src/data/recipes.json`, and "Coming soon" in `src/state/proAccess.ts`.

## Record a recipe

1. Choose the language, then **Start recording** (or **Continue recording**: it opens the first missing scene).
2. Read the text. Tap a paragraph to mark where you are, or let the text move by itself (**Aa** at the top). **Edit** changes the words.
3. Tap the red button. It counts 3, 2, 1. You can pause. Tap again to stop.
4. Listen. **Enhanced** cuts the silence at both ends, evens out the volume and removes low rumble. **Original** is exactly what the microphone heard. The original file is always kept.
5. **Save as ready, next scene** goes on to the next one. **Save draft** keeps it for later.
6. **See with Luca** opens the kitchen with the unpublished recording. Only you can see this.
7. On the recipe page, **Publish … ready** puts everything marked ready live. Visitors hear it within about a minute.

A recipe is complete with its welcome, every cooking scene and its goodbye. The recipe page introduction, ingredients, tips and encouragement are extra.

**Recipe page introduction** is what Luca says on the recipe page, above the ingredients. **Recipe introduction** is his greeting in the kitchen. Without a recording, the recipe page keeps the sound of the filmed clip.

**Rename a cooking step** with the pencil beside it. English and Italian have their own names; Italian shows the English one until you give it its own. An empty name brings the original back. New names show in the studio only: the kitchen and the recipe page keep the names from the recipe.

**Add a step** under the cooking steps puts a step of your own anywhere in the recipe. Write its name and what to do, then record it like the others. Visitors see it, on the recipe page and in the kitchens, once a recording of it is published; taking that recording offline hides it again. The pencil changes or deletes it. Its name and text are the same in every language, while the text you read aloud has its own version per language. Luca talks during such a step, and nothing on the counter moves. The ready-made AR scene that phones open in their own viewer does not include it. It cannot be moved later: delete it and add it again.

**Remove a step** with the bin beside it. Visitors no longer see or hear it, within about a minute: not on the recipe page and not in the kitchens. A step that comes with the recipe moves to **Removed**, under the steps, with its recordings; **Bring back** puts it where it was. The AR counter then looks as if the step had been cooked. A step of your own is deleted for good, and only after you take its recording offline. The last step cannot be removed. The ready-made AR scene that phones open in their own viewer, the ingredients and what Ask Chef knows do not change.

**Add a tip or encouragement** at the bottom of the recipe adds one of your own. Give it a name and write what you say, then record and publish it like the others. In the AR kitchen, visitors find tips under **Ingredients**, by name, and hear encouragements in **Practice**, in turn with the three that come with the app. The pencil changes or deletes it. Each language has its own name and text. Recipes without an AR kitchen can store them, but visitors cannot hear them there yet.

To replace a live recording, record it again. Visitors keep hearing the old one until you publish the new one. **Earlier versions** brings an old one back.

**A new recipe** from the code appears in the studio as soon as it is in the app's recipe list, with its steps as the starting text. Texts are written for Carbonara in English and Italian. Other recipes show the English text in Italian until you translate it with **Edit**.

If you rename a cooking step of a recipe without a station in `src/webar/stations/`, give the step an `id` first: recordings belong to a step's `id`, or to its title when it has none.

### Good sound

A small room with curtains or a sofa, the phone a hand's length away, a little to the side of your mouth. The page says when you are too quiet or too loud.

## What the kitchen plays

1. Luca's published recording, in the visitor's language, then in English.
2. The sound of the filmed clip, if there is one.
3. The browser's reading voice.
4. The written text, which is always there.

Only one of them is ever heard. The film's sound is off while a recording plays. His filmed lips do not match a new recording: that needs new film.

## Set it up once

You need the `backend/` project on Vercel and its Neon database.

1. In `backend/.env`, check that `DATABASE_URL` is your Neon address. Add the new tables. It changes nothing that exists:

   ```powershell
   cd backend
   npm install
   npm run migrate
   ```

2. In the backend's Vercel project, set `STUDIO_PASSWORD` (12 characters or more) and check `DATABASE_URL`. Deploy the backend.
3. In the website's Vercel project, set `EXPO_PUBLIC_API_URL` to the backend's address. Deploy the website.

The password and the database address exist only on the server. The website only knows the server's address. Changing the password signs every device out.

The microphone needs `https`. Vercel gives you that, also for preview deployments.

## On your computer

This uses a real database that runs inside Node, kept in `backend/.local-db`. It never touches Neon.

1. Put `EXPO_PUBLIC_API_URL=http://localhost:3001` in `.env.local`.
2. In one terminal:

   ```powershell
   cd backend
   npm run dev
   ```

3. In another terminal:

   ```powershell
   npm run web
   ```

4. Open `http://localhost:8081/studio`. The password here is `local-kitchen-only`.

A phone cannot use this address for recording, because it is not `https`. Test on the phone with a preview deployment.

## Tests

| Command | Checks |
| --- | --- |
| `cd backend`, then `npm test` | Sign-in, strangers kept out, file checks, versions, publishing, deleting, recipes of your own |
| `node scripts/check-voice.mjs` | Every scene has text and an id that matches the kitchen |
| `node scripts/e2e-voice.mjs` | The whole studio and playback in Chrome. The build it needs is described at the top of the file |

Chrome's test microphone beeps. These tests do not show how a voice sounds, or how an iPhone behaves.

## Check on a real iPhone

Nothing here has been checked on a phone yet. In Safari, on the `https` address:

- [ ] Sign in. Close Safari, open it again: you are still signed in.
- [ ] First recording: Safari asks for the microphone. **Allow** starts the countdown.
- [ ] **Don't allow**: the page explains how to switch it on.
- [ ] The wave moves with your voice. The screen stays on during a long recording.
- [ ] Pause, resume, stop. Play it: the pause is not in it, and it comes from the loudspeaker, not the earpiece.
- [ ] Record, then get a phone call. Afterwards it says paused. **Resume** works, or the part before the call is kept.
- [ ] Record, then go to another app and back.
- [ ] Record, then close the tab. Open the scene again: the recording is there.
- [ ] AirPods: record and listen.
- [ ] Aeroplane mode, **Save draft**: it explains, and works again when you are back online.
- [ ] Upload a file from Voice Memos (share it to Files first).
- [ ] Publish. Open `/webar` in a private tab, **Start Cooking**: you hear yourself. Also with the ring switch on silent.
- [ ] Tap Next five times quickly: one voice, the last scene.
- [ ] Lock the phone while you speak in the kitchen, then unlock.
- [ ] The red button and the bottom bar clear the home indicator. Try the phone on its side.
- [ ] Android Chrome: record, play and publish once.
- [ ] The iOS and Android apps: a published recording plays in the 3D Kitchen, with the film's sound off.

## Limits

- One recording: 4 minutes, 4 MB. The server cannot take more in one request.
- Files are stored as they were recorded: AAC on iPhones and current Chrome, WebM in some other browsers. iPhones older than iOS 18.4 cannot play WebM and fall back to the next voice. Record on an iPhone and everybody can play it.
- There is one account, for Luca.
- Audio is stored in the Postgres database, so it counts towards Neon's storage limit. A minute is about 1 MB. The overview shows how much is used.

**Why not Supabase:** this app already had a Postgres database and an API. A second one would mean a second account and a second bill to watch. Browsers never talk to the database, so the rules about who may read and write are in the API (`backend/api/`) instead of row-level security.

## Another language

1. Add it to `LANGUAGES` in `src/voice/scenes.ts`. The server already accepts Spanish, French, German and Portuguese; others also go in `backend/lib/studio.ts`.
2. Add its texts in `src/voice/scripts.ts`, or write them in the studio.

`FALLBACK_LANGUAGE` in `src/voice/scenes.ts` is what visitors hear when theirs is missing.

## A talking 3D Luca

There is no 3D model of Luca yet. When there is, his head and mouth move with the loudness of the recording. This is **not lip sync**: the mouth opens and closes, it does not form sounds.

In Blender the model needs:

- a head bone whose name ends in `head`;
- a mouth: a shape key called `jawOpen`, `mouthOpen` or `viseme_aa`, or a bone whose name ends in `jaw`. Without either, only his head and hands move;
- for blinking, a shape key with `blink` in its name;
- actions called `idle` and `talk`, and one for each kind of work (see `src/hologram/config.ts`). `talk` plays when his hands are free, so cooking movements are not interrupted.

Export it as a `.glb` **without** meshopt or Draco compression: the 3D Kitchen cannot open those.

Real lip sync would need the ARKit or Oculus set of mouth shapes, and timing for every sound of every recording.
