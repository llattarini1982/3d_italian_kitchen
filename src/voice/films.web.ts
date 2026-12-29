import { Asset } from 'expo-asset';

import { filmAt, type Times } from './fit';
import { hasBegun } from './follow';
import type { Take } from './scenes';

/** What is needed of a film made for a recording. */
type Film = { source: number | string; follow?: Times };

export const uriOf = (source: number | string) => (typeof source === 'number' ? Asset.fromModule(source).uri : source);

/** Films on their way, by address: loading ahead, or on screen and waiting for his voice. */
const coming = new Map<string, HTMLVideoElement>();
const onScreen = new WeakSet<HTMLVideoElement>();
/** The browser does not let these play (an iPhone saving power), so nobody waits for them. */
const refused = new WeakSet<HTMLVideoElement>();

/** Lets go of what the browser has loaded of a film. */
export function dropFilm(video: HTMLVideoElement) {
  for (const [uri, film] of coming) if (film === video) coming.delete(uri);
  video.pause();
  video.removeAttribute('src');
  video.load();
}

/** A film that has not been started by his voice yet: the one on its way, or a new one. */
function getFilm(uri: string, again = false) {
  const known = coming.get(uri);
  if (known && !hasBegun(known) && !known.error && !(again && onScreen.has(known))) return known;
  const video = document.createElement('video');
  video.crossOrigin = 'anonymous'; // Remote clips must be served with CORS headers to be read by WebGL.
  video.playsInline = true;
  video.muted = true;
  video.preload = 'auto';
  video.src = uri;
  // iPhones load a film only once it plays. followVoice() or this stops it at the beginning.
  video
    .play()
    .then(() => {
      if (!hasBegun(video)) video.pause();
    })
    .catch((error: Error) => {
      if (error.name === 'NotAllowedError') refused.add(video);
    });
  coming.set(uri, video);
  // A step that was skipped leaves its film behind.
  const unused = [...coming.values()].filter((film) => !onScreen.has(film));
  if (unused.length > 2) dropFilm(unused[0]);
  return video;
}

/** The film to show now. The same one is never on screen twice. */
export function takeFilm(uri: string) {
  const video = getFilm(uri, true);
  onScreen.add(video);
  return video;
}

export function preloadFilm(film: Film | undefined) {
  if (film?.follow) getFilm(uriOf(film.source));
}

/** On a slow line his voice does not wait longer than this. The film then catches up. */
const PATIENCE = 4000;

/** Waits until the film of a recording stands ready at the picture with which his voice begins. */
export async function filmReady(film: Film | undefined, take: Take) {
  if (!film?.follow) return;
  const uri = uriOf(film.source);
  getFilm(uri);
  const { at } = filmAt(film.follow, take.edits?.start ?? 0);
  const until = performance.now() + PATIENCE;
  while (performance.now() < until) {
    // Looked up again each time: the kitchen may have put a new one in its place.
    const video = coming.get(uri);
    if (video && (video.error || refused.has(video) || hasBegun(video))) return;
    if (video && video.readyState > 0 && !video.seeking) {
      if (Math.abs(video.currentTime - at) > 0.04) video.currentTime = at;
      else if (video.readyState > 3) return;
    }
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
}
