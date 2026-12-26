import { useSyncExternalStore } from 'react';

import { showStudio } from '@/data/recipes';
import type { AddedStep, RemovedStep } from '@/data/types';
import { API_URL } from '@/runtime/environment';
import type { Edits, Language, VoiceScene } from '@/voice/scenes';
import { setStudioToken, studioToken } from '@/voice/session';

export type Status = 'draft' | 'ready' | 'published' | 'archived';
export type Recording = {
  id: string;
  recipeId: string;
  sceneId: string;
  language: string;
  title: string;
  script: string;
  path: string;
  mime: string;
  duration: number;
  bytes: number;
  edits: Edits | null;
  version: number;
  status: Status;
  /** The version the studio is working on. What visitors hear is the one that is `published`. */
  active: boolean;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
};
export type StudioData = {
  recordings: Recording[];
  scripts: { recipeId: string; sceneId: string; language: string; script: string }[];
  /** Steps renamed in the studio, and the names of the tips added there. */
  titles: { recipeId: string; sceneId: string; language: string; title: string }[];
  /** Steps added to a recipe, oldest first. */
  steps: AddedStep[];
  /** Steps taken out of a recipe that comes with the app. The pages read them through useRecipes too. */
  removed: RemovedStep[];
  /** Recipes written in the studio, drafts too. The pages read them through useRecipes, which checks them. */
  recipes: unknown[];
  storageBytes: number;
};

type State = { signedIn: boolean; data: StudioData | null; problem: string | null };
let state: State = { signedIn: !!studioToken(), data: null, problem: null };
const listeners = new Set<() => void>();
function set(next: Partial<State>) {
  if (next.data) showStudio(next.data.steps, next.data.recipes, next.data.removed);
  state = { ...state, ...next };
  listeners.forEach((listener) => listener());
}
export function useStudio(): State {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    () => state,
    () => state,
  );
}

export function signOut() {
  setStudioToken(null);
  set({ signedIn: false, data: null });
}

const OFFLINE = 'No connection to the kitchen’s server. Your recording is safe on this device.';

function problemOf(status: number, body: { error?: string } | null) {
  // The sign-in ran out or the password was changed.
  if (status === 401 && studioToken()) signOut();
  return new Error(body?.error ?? `The server answered ${status}. Try again.`);
}

async function call(body?: object): Promise<StudioData & { token?: string }> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}/api/studio`, {
      method: body ? 'POST' : 'GET',
      headers: { ...(body && { 'Content-Type': 'application/json' }), ...(studioToken() && { Authorization: `Bearer ${studioToken()}` }) },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new Error('No connection to the kitchen’s server. Try again in a moment.');
  }
  const answer = await response.json().catch(() => null);
  if (!response.ok || !answer) throw problemOf(response.status, answer);
  return answer;
}

export async function refresh() {
  try {
    set({ data: await call(), problem: null });
  } catch (error) {
    set({ problem: (error as Error).message });
  }
}

export async function signIn(password: string) {
  const { token } = await call({ action: 'login', password });
  setStudioToken(token!);
  set({ signedIn: true });
  await refresh();
}

type Action =
  | { action: 'script'; recipeId: string; sceneId: string; language: string; script: string }
  | { action: 'title'; recipeId: string; sceneId: string; language: string; title: string }
  | { action: 'step-add'; recipeId: string; after: string; title: string; instruction: string }
  | { action: 'step-edit'; id: string; title: string; instruction: string }
  | { action: 'step-remove'; id: string }
  | { action: 'scene-remove' | 'scene-restore'; recipeId: string; sceneId: string }
  | { action: 'tip-add'; recipeId: string; kind: 'tip' | 'encouragement'; language: string; title: string; script: string }
  | { action: 'tip-edit'; recipeId: string; sceneId: string; language: string; title: string; script: string }
  | { action: 'tip-remove'; recipeId: string; sceneId: string }
  | { action: 'recipe-save'; id: string; recipe: object; photo?: string }
  | { action: 'recipe-publish'; id: string; published: boolean }
  | { action: 'recipe-remove'; id: string }
  | { action: 'publish'; ids: string[] }
  | { action: 'ready'; id: string; ready: boolean }
  | { action: 'edit'; id: string; edits: Edits | null }
  | { action: 'unpublish' | 'restore' | 'delete'; id: string };

/** Every action answers with the whole studio, so the page always shows what the server really has. */
export async function act(action: Action) {
  set({ data: await call(action), problem: null });
}

export type NewRecording = {
  recipeId: string;
  scene: VoiceScene;
  language: Language;
  script: string;
  duration: number;
  edits: Edits | null;
  ready: boolean;
};

/** XMLHttpRequest because fetch cannot report upload progress. Tries twice more when the connection drops. */
export async function upload(audio: Blob, { recipeId, scene, language, ...rest }: NewRecording, onProgress: (share: number) => void) {
  const form = new FormData();
  form.set('meta', JSON.stringify({ ...rest, recipeId, language, sceneId: scene.id, type: scene.type, title: scene.title, recipeStep: scene.recipeStep, ingredientId: scene.ingredient && scene.id.replace(/^ingredient-/, '') }));
  form.set('audio', audio, 'recording');
  const attempt = () =>
    new Promise<StudioData>((resolve, reject) => {
      const request = new XMLHttpRequest();
      request.open('POST', `${API_URL}/api/studio`);
      request.setRequestHeader('Authorization', `Bearer ${studioToken()}`);
      request.responseType = 'json';
      request.timeout = 90_000;
      request.upload.onprogress = (event) => event.lengthComputable && onProgress(event.loaded / event.total);
      request.onload = () => (request.status === 200 && request.response ? resolve(request.response) : reject(problemOf(request.status, request.response)));
      request.onerror = request.ontimeout = () => reject(new TypeError(OFFLINE));
      request.send(form);
    });
  for (let tries = 1; ; tries += 1) {
    try {
      set({ data: await attempt(), problem: null });
      return;
    } catch (error) {
      // Only a dropped connection is worth repeating: a refusal stays a refusal.
      if (!(error instanceof TypeError) || tries === 3) throw error;
      await new Promise((resolve) => setTimeout(resolve, tries * 1500));
    }
  }
}
