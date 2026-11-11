/**
 * The app is served from a sub-path rather than the root of its domain.
 * `next.config.ts` feeds this to `basePath`, which covers routing, `next/link`
 * and the `/_next` assets. Anything that builds a URL by hand — a plain `href`
 * or a `fetch` — has to add the prefix itself, so it goes through
 * `withBasePath`.
 */
export const BASE_PATH = '/handfont';

export function withBasePath(path: string): string {
  return `${BASE_PATH}${path}`;
}
