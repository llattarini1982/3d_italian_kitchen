/**
 * Cooking time mentioned in a step's text, in minutes, or null when there is none.
 * "about 30 minutes" -> 30, "2 to 3 minutes" -> 3, "at least an hour" -> 60, "4 hours" -> 240.
 * ponytail: reads English minutes/hours only. Set `timerMinutes` on a step to override.
 */
export function stepMinutes(instruction: string): number | null {
  const match = /(?:(\d+)\s*(?:to|-|–)\s*)?(\d+|an?|one)\s+(?:and a half\s+)?(minute|min|hour)s?\b/i.exec(instruction);
  if (!match) return null;
  const amount = Number(match[2]) || 1; // "an hour", "a minute", "one hour"
  const half = /and a half/i.test(match[0]) ? 0.5 : 0;
  const minutes = (amount + half) * (match[3].toLowerCase() === 'hour' ? 60 : 1);
  return minutes > 0 ? minutes : null;
}
