import type { Times } from './fit';
import type { Take } from './scenes';

/** Only the web kitchen has films that follow a recording. See films.web.ts. */
type Film = { source: number | string; follow?: Times };
export const preloadFilm = (_film: Film | undefined) => undefined;
export const filmReady = async (_film: Film | undefined, _take: Take) => undefined;
