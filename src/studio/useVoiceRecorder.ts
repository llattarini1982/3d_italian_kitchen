import { useCallback, useEffect, useRef, useState } from 'react';

import { closeVoice } from '@/voice/player.web';

export type RecorderState = 'idle' | 'asking' | 'counting' | 'recording' | 'paused';

/** AAC in MP4 first: iPhones make it and every browser and phone plays it. WebM where a browser has nothing else. */
const FORMATS = ['audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg;codecs=opus'];
const BITS = 128_000;
/** Four minutes at 128 kbit/s stays under the server's 4 MB. */
export const MAX_SECONDS = 240;

export const canRecord = () => typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;

function reasonFor(error: unknown): string {
  switch ((error as DOMException)?.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'The microphone is off for this site. On iPhone: tap the page menu beside the address, Website Settings, Microphone, Allow. Then try again.';
    case 'NotFoundError':
      return 'No microphone was found. You can still upload a recording.';
    case 'NotReadableError':
      return 'Another app is using the microphone. Close it, or end your call, and try again.';
    default:
      return 'The microphone could not start. Try again, or upload a recording.';
  }
}

type Session = {
  stream: MediaStream;
  context: AudioContext;
  recorder: MediaRecorder | null;
  chunks: Blob[];
  /** Milliseconds recorded before the last pause, and when the current stretch began. */
  before: number;
  since: number;
};

/** Microphone to file. The microphone is only on between `start` and the end of the take. */
export function useVoiceRecorder({
  onTake,
  onProgress,
  onNotice,
}: {
  onTake: (audio: Blob, seconds: number) => void;
  /** Every second, with everything recorded so far. */
  onProgress: (audio: Blob, seconds: number) => void;
  onNotice: (message: string | null) => void;
}) {
  const [state, setState] = useState<RecorderState>('idle');
  const [count, setCount] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);
  const session = useRef<Session | null>(null);
  /** Goes up when a take is started or cancelled, so a late permission answer does not switch the microphone on. */
  const attempt = useRef(0);
  const awake = useRef<{ release: () => Promise<void> } | null>(null);
  const handlers = useRef({ onTake, onProgress, onNotice });
  useEffect(() => {
    handlers.current = { onTake, onProgress, onNotice };
  });

  const elapsed = () => {
    const now = session.current;
    return now ? (now.before + (now.since ? performance.now() - now.since : 0)) / 1000 : 0;
  };

  const release = useCallback(() => {
    const now = session.current;
    session.current = null;
    now?.stream.getTracks().forEach((track) => {
      track.onended = track.onmute = null;
      track.stop();
    });
    void now?.context.close().catch(() => undefined);
    void awake.current?.release().catch(() => undefined);
    awake.current = null;
    setAnalyser(null);
    setState('idle');
  }, []);

  const pause = useCallback((why: string | null = null) => {
    const now = session.current;
    if (now?.recorder?.state !== 'recording') return;
    now.before += performance.now() - now.since;
    now.since = 0;
    now.recorder.pause();
    setState('paused');
    if (why) handlers.current.onNotice(why);
  }, []);

  const resume = useCallback(() => {
    const now = session.current;
    if (now?.recorder?.state !== 'paused') return;
    void now.context.resume();
    now.recorder.resume();
    now.since = performance.now();
    setState('recording');
    handlers.current.onNotice(null);
  }, []);

  const stop = useCallback(() => {
    const recorder = session.current?.recorder;
    if (recorder && recorder.state !== 'inactive') recorder.stop();
  }, []);

  const cancel = useCallback(() => {
    attempt.current += 1;
    release();
  }, [release]);

  const start = useCallback(
    async ({ countdown, quietRoom }: { countdown: number; quietRoom: boolean }) => {
      const mine = (attempt.current += 1);
      const stale = () => mine !== attempt.current;
      handlers.current.onNotice(null);
      closeVoice();
      setState('asking');
      setSeconds(0);
      let stream: MediaStream;
      try {
        const audio = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
        if (audio) audio.type = 'play-and-record';
        stream = await navigator.mediaDevices.getUserMedia({
          // Echo cancelling is for calls: it thins the voice, and nothing is playing here. But Safari (the browser with
          // audioSession) only turns the microphone up together with it: without, an iPhone recorded him 20 dB too quietly.
          audio: { channelCount: 1, echoCancellation: quietRoom && 'audioSession' in navigator, noiseSuppression: quietRoom, autoGainControl: true },
        });
      } catch (error) {
        if (stale()) return;
        setState('idle');
        return handlers.current.onNotice(reasonFor(error));
      }
      if (stale()) return stream.getTracks().forEach((track) => track.stop());

      const context = new AudioContext();
      void context.resume();
      const meter = context.createAnalyser();
      meter.fftSize = 1024;
      context.createMediaStreamSource(stream).connect(meter);
      const now: Session = { stream, context, recorder: null, chunks: [], before: 0, since: 0 };
      session.current = now;
      setAnalyser(meter);
      navigator.wakeLock?.request('screen').then(
        (lock) => {
          if (session.current === now) awake.current = lock;
          else void lock.release();
        },
        () => undefined,
      );

      setState('counting');
      for (let left = countdown; left > 0; left -= 1) {
        setCount(left);
        await new Promise((resolve) => setTimeout(resolve, 1000));
        if (stale()) return;
      }
      setCount(0);

      try {
        const mimeType = FORMATS.find((format) => MediaRecorder.isTypeSupported(format));
        const recorder = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: BITS });
        const soFar = () => new Blob(now.chunks, { type: recorder.mimeType || mimeType });
        // Letting go of the microphone also stops the recorder: after a cancel that is not a take.
        const gone = () => session.current !== now;
        recorder.ondataavailable = ({ data }) => {
          if (gone() || !data.size) return;
          now.chunks.push(data);
          if (recorder.state !== 'inactive') handlers.current.onProgress(soFar(), elapsed());
        };
        recorder.onstop = () => {
          if (gone()) return;
          const length = elapsed();
          const audio = soFar();
          attempt.current += 1;
          release();
          if (audio.size) handlers.current.onTake(audio, length);
          else handlers.current.onNotice('Nothing was recorded. Try again.');
        };
        now.recorder = recorder;
        // A call, Siri or an unplugged headset. Whatever was said is kept.
        const [track] = stream.getAudioTracks();
        track.onmute = () => pause('Recording is paused because something else needed the microphone. Tap Resume to go on.');
        track.onended = () => {
          handlers.current.onNotice('The microphone was taken away, so the recording stopped. What you said is saved here.');
          recorder.stop();
        };
        recorder.start(1000);
        now.since = performance.now();
        setState('recording');
      } catch (error) {
        release();
        handlers.current.onNotice(reasonFor(error));
      }
    },
    [pause, release],
  );

  useEffect(() => {
    if (state !== 'recording') return;
    const timer = setInterval(() => {
      const now = elapsed();
      setSeconds(now);
      if (now < MAX_SECONDS) return;
      handlers.current.onNotice('Four minutes is the longest one recording can be, so it stopped here.');
      stop();
    }, 200);
    // iPhones cut the microphone when Safari is not in front: pause cleanly instead of recording silence.
    const hidden = () => document.hidden && pause('Recording is paused because you left the page. Tap Resume to go on.');
    document.addEventListener('visibilitychange', hidden);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', hidden);
    };
  }, [state, pause, stop]);

  useEffect(() => cancel, [cancel]);

  return { state, count, seconds, analyser, start, pause, resume, stop, cancel };
}
