import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

/**
 * One administrator, one password (STUDIO_PASSWORD). Signing in returns a token signed with a key made from
 * that password, so changing the password signs every device out.
 * ponytail: single admin; add a users table if somebody besides Luca records.
 */
const MIN_PASSWORD = 12;
const TOKEN_DAYS = 30;

const digest = (text: string) => createHash('sha256').update(text).digest();
const same = (a: string, b: string) => timingSafeEqual(digest(a), digest(b));

export function studioPassword(): string | null {
  const password = process.env.STUDIO_PASSWORD ?? '';
  return password.length >= MIN_PASSWORD ? password : null;
}

function sign(expires: string, password: string) {
  return createHmac('sha256', digest(`chef-studio:${password}`)).update(expires).digest('base64url');
}

export function signIn(attempt: unknown): string | null {
  const password = studioPassword();
  if (!password || typeof attempt !== 'string' || !same(attempt, password)) return null;
  const expires = String(Date.now() + TOKEN_DAYS * 86_400_000);
  return `${expires}.${sign(expires, password)}`;
}

export function isAdmin(request: Request): boolean {
  const password = studioPassword();
  const [expires, signature] = request.headers.get('authorization')?.match(/^Bearer (\d+)\.([\w-]+)$/)?.slice(1) ?? [];
  return !!password && !!expires && !!signature && same(signature, sign(expires, password)) && Number(expires) > Date.now();
}

export const TYPES = ['welcome', 'cooking_step', 'ingredient', 'cooking_tip', 'substitution', 'encouragement', 'conclusion'];
export const LANGUAGES = ['en', 'it', 'es', 'fr', 'de', 'pt'];
export const isSlug = (value: unknown): value is string => typeof value === 'string' && /^[a-z0-9][a-z0-9-]{0,79}$/.test(value);
export const isUuid = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value);

/** What the file really is, from its first bytes. The name and type a browser sends are only claims. */
export function sniffAudio(bytes: Uint8Array): { mime: string; ext: string } | null {
  const text = (from: number, to: number) => Buffer.from(bytes.subarray(from, to)).toString('latin1');
  if (text(4, 8) === 'ftyp') return { mime: 'audio/mp4', ext: 'm4a' };
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return { mime: 'audio/webm', ext: 'webm' };
  if (text(0, 4) === 'OggS') return { mime: 'audio/ogg', ext: 'ogg' };
  if (text(0, 4) === 'RIFF' && text(8, 12) === 'WAVE') return { mime: 'audio/wav', ext: 'wav' };
  if (bytes[0] === 0xff && (bytes[1] & 0xf6) === 0xf0) return { mime: 'audio/aac', ext: 'aac' };
  if (text(0, 3) === 'ID3' || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)) return { mime: 'audio/mpeg', ext: 'mp3' };
  return null;
}

export type Edits = { start: number; end: number; gain: number; clean: boolean };

/** `undefined` means invalid. `null` means play the recording exactly as it was made. */
export function readEdits(value: unknown, duration: number): Edits | null | undefined {
  if (value === null || value === undefined) return null;
  const { start, end, gain, clean } = value as Edits;
  const fine = [start, end, gain].every(Number.isFinite) && start >= 0 && end > start && end <= duration + 0.5 && gain > 0 && gain <= 8;
  return fine ? { start, end, gain, clean: clean === true } : undefined;
}
