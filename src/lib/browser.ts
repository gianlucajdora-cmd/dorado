/** The folder the site is served from, such as "/dorado" on GitHub Pages. Empty at the top of a domain. */
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

/** False on GitHub Pages, where the browser has to contact add-ons and subtitle hosts itself. */
export const HAS_SERVER = process.env.NEXT_PUBLIC_HAS_SERVER === "1";

export function canGoBack(): boolean {
  return window.history.length > 1;
}

/** Puts the current search or filters in the URL, so that going back from a title returns to them. */
export function rememberPath(path: string): void {
  const [page, query] = path.split("?", 2);
  window.history.replaceState(null, "", `${BASE_PATH}${page}/${query ? `?${query}` : ""}`);
}

/** Served from this app rather than Plyr's CDN. */
export const plyrIcons = { iconUrl: `${BASE_PATH}/plyr.svg`, loadSprite: true };
