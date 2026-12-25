import type { Object3D } from 'three';

import type { Move } from '@/voice/cues';

export type Cookware = (move: Move | 'idle') => void;

/** The apps have no cookware files (they live on the website), so there his hands stay empty. See Cookware.web.ts. */
export function createCookware(_avatar: Object3D, _words: string): Cookware {
  return () => undefined;
}
