// Plays a whole station through the app's own animation engine and writes it down frame by frame, together
// with still pictures of the real Luca, for scripts/blender/build_station.py. Needs ffmpeg.
// Run: node scripts/export-timeline.mjs [slug]
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';

import './node-metro.mjs';

const FPS = 10;
const { sampleStation } = await import('../src/webar/engine.ts');
const { ASSETS } = await import('../src/webar/assets.ts');
const { findStation } = await import('../src/webar/stations.ts');
const station = findStation(process.argv[2] ?? 'carbonara');

/** Luca's own cut-out footage (LUCA clips in src/hologram/config.ts): file, then the two seconds to freeze. */
const LUCA = {
  prepare: ['carbonara-step1', 1.5, 4],
  'cut-guanciale': ['carbonara-step2', 0.2, 5.4],
  'crisp-guanciale': ['carbonara-step2', 7.5, 10],
  'mix-eggs': ['carbonara-step3', 1.5, 4],
  'cook-pasta': ['carbonara-step4', 1.5, 4],
  emulsify: ['carbonara-step5', 1.5, 4],
  serve: ['idle', 0.5, 2],
};
const out = '.webar-build/station';
mkdirSync(out, { recursive: true });

const frames = [];
const steps = [];
const stills = [];
station.steps.forEach((step, index) => {
  steps.push({ id: step.id, frame: frames.length });
  const count = Math.round(step.duration * FPS);
  for (let i = 0; i < count; i += 1) {
    const { objects } = sampleStation(station, index, i / FPS);
    frames.push(
      Object.fromEntries(
        Object.entries(objects).map(([id, { position, rotation, scale, presence, style }]) => {
          // Viewers cannot dissolve: such objects switch at half way, the others grow as in the app.
          const size = style === 'fade' ? Number(presence > 0.5) : presence;
          return [id, [...position, ...rotation, ...scale.map((n) => n * size)].map((n) => +n.toFixed(4))];
        }),
      ),
    );
  }
  const [clip, ...times] = LUCA[step.id];
  times.forEach((at) => {
    const file = `${out}/luca-${stills.length}.png`;
    // The same cyan key as the app; his picture itself is not changed.
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', String(at), '-i', `assets/hologram-ar/${clip}.mp4`, '-frames:v', '1', '-vf', 'colorkey=0x00ffff:0.30:0.08,despill=type=blue:mix=0.4:expand=0,format=rgba', file]);
    stills.push({ file, step: index });
  });
});

writeFileSync(
  `${out}/timeline.json`,
  JSON.stringify({ slug: station.slug, fps: FPS, arScale: station.arScale, chef: station.chef, assets: Object.fromEntries(station.objects.map((o) => [o.id, ASSETS[o.asset].glb.replace('/webar-assets/', '')])), steps, stills, frames }),
);
console.log(`${station.slug}: ${frames.length} frames, ${station.objects.length} objects, ${stills.length} pictures of Luca`);
