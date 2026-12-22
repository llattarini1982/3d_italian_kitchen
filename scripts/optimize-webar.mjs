// Compresses the Blender exports for the web: meshopt geometry and WebP textures.
// Run: node scripts/optimize-webar.mjs [id...]   (downloads @gltf-transform/cli through npx on first use)
import { execFile } from 'node:child_process';
import { mkdirSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const from = '.webar-build/models';
const to = 'public/webar-assets/models';
const only = process.argv.slice(2);

const files = readdirSync(from, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && entry.name.endsWith('.glb'))
  .map((entry) => relative(from, join(entry.parentPath, entry.name)))
  .filter((file) => !only.length || only.some((id) => file.endsWith(`${id}.glb`)));

let before = 0;
let after = 0;
async function optimize(file) {
  const out = join(to, file);
  mkdirSync(dirname(out), { recursive: true });
  const hero = /temporary-chef|counter-top/.test(file);
  // Names and hierarchy stay intact: clips and morphs are looked up by name at run time.
  await run(
    `npx -y @gltf-transform/cli@4.5.1 optimize "${join(from, file)}" "${out}" --compress meshopt --texture-compress webp --texture-size ${hero ? 2048 : 1024} --flatten false --join false --instance false --palette false --simplify false`,
    { shell: true },
  );
  before += statSync(join(from, file)).size;
  after += statSync(out).size;
  console.log(`${file} ${Math.round(statSync(out).size / 1024)} kB`);
}

const queue = [...files];
// First run alone so npx installs once, then a few at a time.
if (queue.length) await optimize(queue.shift());
await Promise.all(
  Array.from({ length: 4 }, async () => {
    while (queue.length) await optimize(queue.shift());
  }),
);
console.log(`${files.length} files, ${(before / 1e6).toFixed(1)} MB -> ${(after / 1e6).toFixed(1)} MB`);
