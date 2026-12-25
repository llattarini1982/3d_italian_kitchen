# Models: make, change, replace

All models come from the Python scripts in `scripts/blender/`. Nothing is downloaded and no paid service is used.
You need Blender 5.2, and ffmpeg for the AR files.

```powershell
$blender = "C:\Program Files\Blender Foundation\Blender 5.2\blender.exe"
```

## Rebuild

1. Models (add names to build only some, for example `-- frying-pan`):

```powershell
& $blender -b --factory-startup -P scripts/blender/build_library.py
```

2. Shrink them for the web:

```powershell
node scripts/optimize-webar.mjs
```

3. Play the recipe into a timeline for the phone viewers:

```powershell
node scripts/export-timeline.mjs
```

4. Make the Quick Look and Scene Viewer files:

```powershell
& $blender -b -P scripts/blender/build_station.py -- station
```

5. Single models for "On my table":

```powershell
& $blender -b -P scripts/blender/build_station.py -- assets
```

6. Check everything:

```powershell
node scripts/check-webar.mjs
```

Do steps 3 and 4 again whenever the station file or a model changes, or the phone viewers will show the old version.

## Replace one model with your own

Units are metres, it stands on the ground (y = 0) with its centre in the middle. Export it as GLB over
`.webar-build/models/<folder>/<id>.glb`, then run steps 2 to 6. Update its size and triangles in `src/webar/manifest.json`,
because that file is measured by step 1. A model that is missing or broken is replaced on the page by a simple shape, so cooking goes on.

## Luca

| Where | What is shown |
| --- | --- |
| Web page and WebXR | His cut-out videos (`src/hologram/config.ts`), the same ones the app uses |
| Quick Look, Scene Viewer | Still pictures from those videos |
| Settings, "Generic 3D chef" | A generic figure, marked as temporary. He is nobody's likeness |

### Use a rigged 3D Luca later

1. His avatar is `assets/models/chef/luca-speaking.glb`, made from a phone scan and switched off in the 3D Kitchen because it deforms him. Its clips are named in `src/voice/cues.ts`.
2. In `src/hologram/config.ts` set `LUCA_AVATAR.model` to the file and `AR_AVATAR_MODEL = LUCA_AVATAR.model`.
3. Name its animations `idle`, `talk`, `wave`, `point`, `stir`, `pasta`, `chop`, `pour`, `mix`, `serve`, `celebrate`.
   Missing ones fall back to `idle`.
4. Face shapes are optional. Blink and mouth names from ARKit and Ready Player Me are recognised.

This setting also changes the phone app's AR Chef. The Quick Look and Scene Viewer files keep the pictures.
