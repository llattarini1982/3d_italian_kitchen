import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';

import { API_URL } from '@/runtime/environment';

import { filmReady, preloadFilm } from './films';
import { pauseVoice, playTake, preloadTake, resumeVoice, stopVoice } from './player';
import { ownTips, pickTake, type Take, type VoiceScene } from './scenes';
import { getLanguage, onLanguage, studioToken } from './session';

/** Longer than this and the kitchen goes on with its other voices. */
const PATIENCE = 4000;

async function fetchTakes(recipeId: string, preview: boolean): Promise<Take[]> {
  const giveUp = new AbortController();
  const timer = setTimeout(() => giveUp.abort(), PATIENCE);
  try {
    const response = await fetch(`${API_URL}/api/voice?recipe=${encodeURIComponent(recipeId)}${preview ? '&preview=1' : ''}`, {
      headers: preview ? { Authorization: `Bearer ${studioToken()}` } : undefined,
      signal: giveUp.signal,
    });
    if (!response.ok) throw new Error(String(response.status));
    const { takes } = (await response.json()) as { takes: Take[] };
    return preview ? takes.map((take) => ({ ...take, preview })) : takes;
  } finally {
    clearTimeout(timer);
  }
}

export type Recordings = {
  loading: boolean;
  /** Showing unpublished recordings. Only ever true after the server has accepted the studio sign-in. */
  preview: boolean;
  find: (sceneId: string) => Take | undefined;
  /** Tips and encouragements added in the studio that can be heard in the visitor's language. */
  own: VoiceScene[];
};

/** Which scenes of a recipe Luca has recorded, in the visitor's language. Empty when offline or not set up. */
export function useRecordings(recipeId: string | undefined, wantPreview = false): Recordings {
  const language = useSyncExternalStore(onLanguage, getLanguage, getLanguage);
  const [answer, setAnswer] = useState<{ key: string; takes: Take[]; preview: boolean } | null>(null);
  const asking = wantPreview && !!studioToken();
  const key = `${recipeId}:${asking}`;

  useEffect(() => {
    if (!API_URL || !recipeId) return;
    let alive = true;
    const done = (takes: Take[], preview: boolean) => alive && setAnswer({ key, takes, preview });
    fetchTakes(recipeId, asking)
      .then((takes) => done(takes, asking))
      // A studio sign-in that has run out still gets what everybody gets.
      .catch(() => (asking ? fetchTakes(recipeId, false).then((takes) => done(takes, false)) : Promise.reject()))
      .catch(() => done([], false));
    return () => {
      alive = false;
    };
  }, [recipeId, asking, key]);

  const known = answer?.key === key ? answer : null;
  return useMemo(() => {
    const takes = known?.takes ?? [];
    const find = (sceneId: string) => pickTake(takes, sceneId, language);
    return {
      loading: !!API_URL && !!recipeId && !known,
      preview: known?.preview ?? false,
      find,
      own: ownTips(takes.flatMap(({ sceneId }) => find(sceneId) ?? []).map(({ sceneId, title = '' }) => ({ sceneId, title }))),
    };
  }, [known, language, recipeId]);
}

/**
 * Says the given scenes in Luca's recorded voice, one after the other, while `on`.
 * `take` changes to say them again. Changing scenes, turning it off or leaving stops him at once.
 */
export function useNarration({
  recordings,
  scenes,
  next,
  on,
  take,
  paused = false,
  filmOf,
  onSpeaking,
}: {
  recordings: Recordings;
  scenes: string[];
  /** Scene to get ready while this one plays. */
  next?: string;
  on: boolean;
  take: number;
  paused?: boolean;
  /** The film made for a recording: he starts to speak when it is ready. */
  filmOf?: (take: Take) => Parameters<typeof preloadFilm>[0];
  onSpeaking?: (speaking: boolean) => void;
}) {
  const wanted = scenes.join();
  const queue = useMemo(() => (wanted ? wanted.split(',') : []).flatMap((id) => recordings.find(id) ?? []), [wanted, recordings]);
  const key = `${take}:${queue.map((item) => item.path).join()}`;
  const [ended, setEnded] = useState<{ key: string; failed: boolean } | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [heard, setHeard] = useState<Take | null>(null);
  const tell = useRef(onSpeaking);
  const film = useRef(filmOf);
  useEffect(() => {
    tell.current = onSpeaking;
    film.current = filmOf;
  }, [onSpeaking, filmOf]);
  const say = useCallback((value: boolean) => {
    setSpeaking(value);
    tell.current?.(value);
  }, []);
  const following = next ? recordings.find(next) : undefined;

  useEffect(() => {
    if (!on || !queue.length) return;
    let started = false;
    const play = (index: number) => {
      if (index === queue.length) {
        say(false);
        // Not earlier: this film may still be loading.
        if (following) preloadFilm(film.current?.(following));
        return setEnded({ key, failed: false });
      }
      playTake(queue[index], {
        ready: () => filmReady(film.current?.(queue[index]), queue[index]),
        onStart: () => {
          started = true;
          setHeard(queue[index]);
          say(true);
          preloadTake(queue[index + 1] ?? following);
        },
        onEnd: () => play(index + 1),
        onError: () => {
          say(false);
          // Only when nothing was heard may another voice take over: never half of one and then the other.
          setEnded({ key, failed: !started });
        },
      });
    };
    play(0);
    return () => {
      stopVoice();
      say(false);
    };
  }, [on, queue, key, following, say]);

  useEffect(() => {
    if (!on) return;
    if (paused) pauseVoice();
    else resumeVoice();
  }, [on, paused]);

  /** The recording playing now, or the one that is about to. */
  const current = heard && queue.includes(heard) ? heard : queue[0];
  const over = ended?.key === key ? ended : null;
  return { takes: queue.length, failed: over?.failed ?? false, finished: !!over && !over.failed && !speaking, speaking, script: current?.script, path: current?.path, film: current?.film };
}
