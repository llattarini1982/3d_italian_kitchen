import { useSyncExternalStore } from 'react';
import { Vibration } from 'react-native';

import { speak } from '@/services/voice';

export type Timer = {
  durationMs: number;
  /** Clock time the timer finishes at, or null while paused or finished. */
  endsAt: number | null;
  leftMs: number;
  done: boolean;
  label: string;
};

/**
 * Timers live outside React so one keeps running (and alerts) after you move to
 * another step or screen. Keyed by recipe and step.
 * ponytail: in-memory and foreground only. A timer does not fire while the app is
 * suspended; add expo-notifications scheduled alerts if that is needed.
 */
const timers = new Map<string, Timer>();
const listeners = new Set<() => void>();
let interval: ReturnType<typeof setInterval> | null = null;

const emit = () => listeners.forEach((listener) => listener());

function tick() {
  const now = Date.now();
  let running = false;
  timers.forEach((timer, key) => {
    if (timer.endsAt === null) return;
    const leftMs = Math.max(0, timer.endsAt - now);
    if (leftMs > 0) {
      running = true;
      timers.set(key, { ...timer, leftMs });
      return;
    }
    timers.set(key, { ...timer, endsAt: null, leftMs: 0, done: true });
    Vibration.vibrate([0, 500, 250, 500]);
    speak(`Timer done. ${timer.label}`);
  });
  if (!running && interval) {
    clearInterval(interval);
    interval = null;
  }
  emit();
}

export const timerKey = (recipeId: string, stepIndex: number) => `${recipeId}:${stepIndex}`;

/** Start, or resume a paused timer. */
export function startTimer(key: string, durationMs: number, label: string) {
  const paused = timers.get(key);
  const leftMs = paused && !paused.done && paused.leftMs > 0 ? paused.leftMs : durationMs;
  timers.set(key, { durationMs, label, leftMs, endsAt: Date.now() + leftMs, done: false });
  interval ??= setInterval(tick, 500);
  emit();
}

export function pauseTimer(key: string) {
  const timer = timers.get(key);
  if (!timer || timer.endsAt === null) return;
  timers.set(key, { ...timer, endsAt: null, leftMs: Math.max(0, timer.endsAt - Date.now()) });
  emit();
}

export function resetTimer(key: string) {
  timers.delete(key);
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useTimer(key: string): Timer | undefined {
  return useSyncExternalStore(
    subscribe,
    () => timers.get(key),
    () => undefined,
  );
}
