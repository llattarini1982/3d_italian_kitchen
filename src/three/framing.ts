/** Camera framing for the 3D Kitchen: fits Luca and the worktop between the header and the recipe card. */

/** Vertical field of view, in degrees. */
export const FOV = 40;
/** Eye height of a guest standing across the counter from Luca. */
export const EYE = 1.6;
/** Everything that must stay in view, in metres: his cap, and the front row of ingredients. */
const CAP = 1.77;
const WORKTOP = 0.98;
/** From Luca to the front row of the worktop. */
const REACH = 1.24;
/** Width around Luca that his gestures need. */
const ELBOW_ROOM = 1.16;
const NEAREST = 2.5;
const FARTHEST = 5.2;
/** How far to step back from the closest fit, so the room shows and the ingredients do not crowd the picture. */
const STEP_BACK = 1.2;

/** What must stay in view of his welcome hologram, in metres: a little air above his cap, and the ring under his feet, which reaches towards the camera. */
const GREETING = { top: 1.9, bottom: -0.28, reach: 0.6 };

/** His welcome hologram stands at the left of the counter, in metres from its middle: as far as the screen has room. */
export const greeterX = (width: number, height: number) => -Math.min(1.15, Math.max(0.3, (1.3 * width) / height - 0.6));

/** How far that is on the screen, in pixels, so that Start cooking (`button` wide) stays below him without leaving the screen. */
export const greeterShift = (width: number, height: number, button: number) => -Math.min(-greeterX(width, height) * height * 0.35, Math.max(0, (width - button) / 2 - 14));

/** Like frameChef, for the hologram that stands in front of the counter: all of him fits, from cap to feet. */
export function frameGreeting(width: number, height: number, top: number, bottom: number, zoom = 1) {
  const focal = height / 2 / Math.tan((FOV * Math.PI) / 360);
  const tall = (GREETING.top - GREETING.bottom) * focal;
  // The back of the room ends 5.4 m behind the camera's furthest place.
  const distance = Math.min(5.2, Math.max(tall / (bottom - top), (2 * (GREETING.reach - greeterX(width, height)) * focal) / width) * zoom);
  return { distance, horizon: bottom - ((EYE - GREETING.bottom) * focal) / distance };
}

/**
 * `top` and `bottom` are the free part of the screen in pixels. Returns the camera's distance from Luca and
 * the screen row of its horizon. The picture is shifted, not tilted, so walls stay upright like in a TV studio.
 */
export function frameChef(width: number, height: number, top: number, bottom: number, zoom = 1) {
  const focal = height / 2 / Math.tan((FOV * Math.PI) / 360);
  const spread = (distance: number) => focal * ((CAP - EYE) / distance + (EYE - WORKTOP) / (distance - REACH));
  let distance = Math.max(NEAREST, (ELBOW_ROOM * focal) / width);
  while (distance < FARTHEST && spread(distance) > bottom - top) distance += 0.02;
  distance = Math.min(distance * STEP_BACK, FARTHEST);
  // Spare height goes above and below him, never over the ingredients.
  const spare = Math.max(0, bottom - top - spread(distance));
  distance *= zoom;
  // Zoomed in, his face stays put and the worktop slides down.
  return { distance, horizon: top + spare * 0.4 + (focal * (CAP - EYE)) / distance };
}
