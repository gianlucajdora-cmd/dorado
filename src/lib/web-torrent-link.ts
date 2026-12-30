/** Videos are deleted this long after they are added. */
export const KEEP_MS = 12 * 60 * 60 * 1000;

const VIDEO = /\.(mp4|m4v|mov|webm|mkv|avi)$/i;
/** Containers that Safari can open. */
const PLAYABLE = /\.(mp4|m4v|mov)$/i;

export const isVideo = (name: string) => VIDEO.test(name);
export const isPlayable = (name: string) => PLAYABLE.test(name);

/** Null when the text is not a magnet link with a v1 hash. */
export function readMagnet(text: string): { hash: string; name?: string; reachable: boolean } | null {
  const link = text.trim();
  if (!/^magnet:\?/i.test(link)) return null;
  const params = new URLSearchParams(link.slice(link.indexOf("?") + 1));
  const hash = params
    .getAll("xt")
    .map((topic) => /^urn:btih:([0-9a-f]{40}|[a-z2-7]{32})$/i.exec(topic)?.[1])
    .find(Boolean);
  if (!hash) return null;
  const trackers = [...params].filter(([key]) => /^tr(\.\d+)?$/.test(key)).map(([, value]) => value);
  return { hash: toHex(hash), name: params.get("dn") ?? undefined, reachable: canReach(trackers, params.getAll("ws")) };
}

/** Older magnet links write the hash in base32. */
function toHex(hash: string): string {
  if (hash.length === 40) return hash.toLowerCase();
  const bits = [...hash.toLowerCase()].map((char) => "abcdefghijklmnopqrstuvwxyz234567".indexOf(char).toString(2).padStart(5, "0")).join("");
  return bits.replace(/.{4}/g, (nibble) => parseInt(nibble, 2).toString(16));
}

/**
 * Web pages cannot open ordinary BitTorrent connections. They can only meet other
 * WebRTC peers through a wss tracker, or fetch pieces from an https web seed.
 */
export function canReach(trackers: string[], webSeeds: string[]): boolean {
  return trackers.some((url) => /^wss:\/\//i.test(url)) || webSeeds.some((url) => /^https:\/\//i.test(url));
}

export function timeLeft(expiresAt: number, now: number): string {
  const minutes = Math.max(0, Math.ceil((expiresAt - now) / 60_000));
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours} hr ${minutes % 60} min` : `${minutes} min`;
}
