import { Asset } from 'expo-asset';
import { useEffect, useRef, useState } from 'react';

/** Luca is seen first, then his hands. */
const WAIT = 900;
/** Seconds before its end at which the window fades, so it never stands still. */
const FADE = 0.4;

/** A small silent window with a close-up of the hands. It plays once and goes. */
export function CloseUp({ source, label, width }: { source: number; label: string; width: number }) {
  const video = useRef<HTMLVideoElement>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      // A phone that saves power may refuse: then there is only Luca, never an empty window.
      video.current?.play().then(() => setShown(true)).catch(() => undefined);
    }, WAIT);
    return () => clearTimeout(timer);
  }, []);

  return (
    <video
      ref={video}
      src={Asset.fromModule(source).uri}
      aria-label={label}
      muted
      playsInline
      preload="auto"
      onTimeUpdate={({ currentTarget: { currentTime, duration } }) => {
        if (currentTime > duration - FADE) setShown(false);
      }}
      style={{
        display: 'block',
        width,
        borderRadius: 16,
        border: '2px solid rgba(255, 239, 214, 0.85)',
        boxShadow: '0 8px 24px rgba(0, 0, 0, 0.35)',
        boxSizing: 'border-box',
        opacity: shown ? 1 : 0,
        transition: `opacity ${FADE}s ease`,
      }}
    />
  );
}
