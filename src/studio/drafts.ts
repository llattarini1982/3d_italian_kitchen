import type { Edits } from '@/voice/scenes';

/**
 * Recordings that are not on the server yet, kept in this browser (IndexedDB). A take is written here every second
 * while it is being made, so a phone call, a closed tab or a flat battery loses at most the last second.
 */
export type Draft = {
  /** recipe|scene|language */
  slot: string;
  audio: Blob;
  seconds: number;
  at: number;
  /** `undefined` until he has looked at it. */
  edits?: Edits | null;
};

const STORE = 'drafts';
let database: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  database ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('chef-studio', 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  database.catch(() => (database = null));
  return database;
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE, mode);
    const request = work(transaction.objectStore(STORE));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onerror = transaction.onabort = () => reject(transaction.error);
  });
}

/** A take still being recorded has its own place, so starting again never harms the finished one before it. */
const live = (slot: string) => `${slot}|live`;

export const keepLive = (draft: Draft) => run('readwrite', (store) => store.put(draft, live(draft.slot)));
export async function keepDraft(draft: Draft) {
  await run('readwrite', (store) => store.put(draft, draft.slot));
  await run('readwrite', (store) => store.delete(live(draft.slot)));
}
export async function dropDraft(slot: string) {
  await run('readwrite', (store) => store.delete(slot));
  await run('readwrite', (store) => store.delete(live(slot)));
}
/** The finished take, or what was saved of one that was cut off. */
export async function findDraft(slot: string): Promise<{ draft: Draft; cutOff: boolean } | null> {
  const [done, unfinished] = await Promise.all([slot, live(slot)].map((key) => run<Draft | undefined>('readonly', (store) => store.get(key))));
  if (unfinished && unfinished.at > (done?.at ?? 0)) return { draft: unfinished, cutOff: true };
  return done ? { draft: done, cutOff: false } : null;
}
export async function draftSlots(): Promise<Set<string>> {
  const keys = await run('readonly', (store) => store.getAllKeys());
  return new Set(keys.map((key) => String(key).replace(/\|live$/, '')));
}
