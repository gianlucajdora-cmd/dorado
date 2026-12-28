import { addonUrl, normaliseAddonUrl, summariseManifest } from "@/lib/addon";
import { BASE_PATH, HAS_SERVER } from "@/lib/browser";
import { AppError, type ErrorCode } from "@/lib/errors";
import { genresFor } from "@/lib/genres";
import { parseStreams } from "@/lib/parse-stream";
import { getBytes, getJson } from "@/lib/sources/http";
import { browse, detail, search, trending } from "@/lib/sources/metadata";
import { decodeSubtitle, toWebVtt } from "@/lib/subtitles";
import type { BrowsePage, CatalogRow, MediaDetail, SortOrder } from "@/types/media";
import type { AddonSummary, ContentType, ParsedStream, StremioSubtitle } from "@/types/stremio";

const OPENSUBTITLES = "https://opensubtitles-v3.strem.io";

/** Asks one of this app's API routes. */
async function askServer(path: string, init: RequestInit): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(`${BASE_PATH}/api/${path}`, init);
  } catch {
    init.signal?.throwIfAborted();
    throw new AppError("UNREACHABLE", "Dorado's server could not be reached. Check your connection.");
  }
  if (response.ok) return response;
  const body = (await response.json().catch(() => null)) as { error?: { code: ErrorCode; message: string } } | null;
  throw new AppError(body?.error?.code ?? "INTERNAL", body?.error?.message ?? `The server answered with HTTP ${response.status}.`);
}

/** The body is posted, because add-on links hold credentials and URLs end up in logs. */
async function post<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  const headers = { "Content-Type": "application/json" };
  return (await askServer(path, { method: "POST", headers, body: JSON.stringify(body), signal })).json() as Promise<T>;
}

/**
 * The server can reach add-ons that refuse web pages or only offer http. Some
 * add-ons refuse hosting providers instead, so then the browser asks directly.
 */
async function serverFirst<T>(viaServer: () => Promise<T>, direct: () => Promise<T>): Promise<T> {
  if (!HAS_SERVER) return direct();
  try {
    return await viaServer();
  } catch (error) {
    if (!(error instanceof AppError) || error.code !== "UPSTREAM_BLOCKED") throw error;
    return direct();
  }
}

export function validateAddon(url: string): Promise<AddonSummary> {
  return serverFirst(
    () => post<AddonSummary>("addon/", { url }),
    () => validateDirectly(url),
  );
}

export function fetchStreams(
  baseUrl: string,
  type: ContentType,
  id: string,
  signal?: AbortSignal,
): Promise<ParsedStream[]> {
  return serverFirst(
    async () => (await post<{ streams: ParsedStream[] }>("streams/", { baseUrl, type, id }, signal)).streams,
    () => streamsDirectly(baseUrl, type, id, signal),
  );
}

async function validateDirectly(url: string): Promise<AddonSummary> {
  const baseUrl = normaliseAddonUrl(url);
  return summariseManifest(baseUrl, await getJson(addonUrl(baseUrl, "manifest.json"), { service: "The add-on" }));
}

async function streamsDirectly(
  baseUrl: string,
  type: ContentType,
  id: string,
  signal?: AbortSignal,
): Promise<ParsedStream[]> {
  try {
    return parseStreams(await getJson(addonUrl(baseUrl, `stream/${type}/${id}.json`), { service: "The add-on", signal }));
  } catch (error) {
    // Many add-ons answer 404 when they simply have nothing for a title.
    if (error instanceof AppError && error.code === "NOT_FOUND") return [];
    throw error;
  }
}

function subtitlesFrom(baseUrl: string, type: ContentType, id: string): Promise<StremioSubtitle[]> {
  return serverFirst(
    async () => (await post<{ subtitles: StremioSubtitle[] }>("subtitles/", { baseUrl, type, id })).subtitles,
    () => subtitlesDirectly(baseUrl, type, id),
  );
}

async function subtitlesDirectly(baseUrl: string, type: ContentType, id: string): Promise<StremioSubtitle[]> {
  const data = await getJson<{ subtitles?: StremioSubtitle[] }>(addonUrl(baseUrl, `subtitles/${type}/${id}.json`), {
    service: "The subtitle add-on",
    timeoutMs: 12_000,
  });
  return (Array.isArray(data?.subtitles) ? data.subtitles : [])
    .filter((item) => typeof item?.url === "string" && /^https?:\/\//i.test(item.url) && typeof item.lang === "string")
    .map(({ id: subtitleId, url, lang }) => ({ id: subtitleId, url, lang }));
}

/** Subtitles are a bonus, so a source that fails is skipped. */
export async function fetchSubtitles(
  type: ContentType,
  id: string,
  addon: AddonSummary | null,
  includeOpenSubtitles: boolean,
): Promise<StremioSubtitle[]> {
  const sources = [
    ...(addon?.supportsSubtitles ? [addon.baseUrl] : []),
    ...(includeOpenSubtitles ? [OPENSUBTITLES] : []),
  ];
  const results = await Promise.allSettled(sources.map((baseUrl) => subtitlesFrom(baseUrl, type, id)));
  return results.flatMap((result) => (result.status === "fulfilled" ? result.value : []));
}

/**
 * Returns a blob address that a `<track>` can use, or null. Browsers only accept
 * WebVTT there, and most files are SRT. The caller revokes the address.
 */
export async function loadSubtitle(subtitle: StremioSubtitle): Promise<string | null> {
  try {
    const vtt = await serverFirst(
      async () => (await askServer(`subtitles/file/?url=${encodeURIComponent(subtitle.url)}`, {})).text(),
      () => subtitleFileDirectly(subtitle),
    );
    return URL.createObjectURL(new Blob([vtt], { type: "text/vtt" }));
  } catch {
    return null;
  }
}

async function subtitleFileDirectly(subtitle: StremioSubtitle): Promise<string> {
  // A secure page cannot load http files, and most hosts serve both.
  const url = window.location.protocol === "https:" ? subtitle.url.replace(/^http:/i, "https:") : subtitle.url;
  return toWebVtt(decodeSubtitle(await getBytes(url, { service: "The subtitle host" })));
}

/** The metadata sources finish and cache what they started, so cancelling only drops the result. */
async function unlessAborted<T>(work: Promise<T>, signal?: AbortSignal): Promise<T> {
  const result = await work;
  signal?.throwIfAborted();
  return result;
}

export function fetchTrending(tmdbKey: string, signal?: AbortSignal): Promise<CatalogRow[]> {
  return unlessAborted(trending(tmdbKey), signal);
}

export function listGenres(type: ContentType, tmdbKey: string): string[] {
  return genresFor(type, tmdbKey ? "tmdb" : "cinemeta");
}

export function browseTitles(
  { type, genre, sort, page }: { type: ContentType; genre: string; sort: SortOrder; page: number },
  tmdbKey: string,
  signal?: AbortSignal,
): Promise<BrowsePage> {
  return unlessAborted(browse(type, genre, sort, page, tmdbKey), signal);
}

export function searchTitles(query: string, tmdbKey: string, signal?: AbortSignal): Promise<CatalogRow[]> {
  return unlessAborted(search(query, tmdbKey), signal);
}

export function fetchDetail(
  type: ContentType,
  id: string,
  tmdbKey: string,
  signal?: AbortSignal,
): Promise<MediaDetail> {
  return unlessAborted(detail(type, id, tmdbKey), signal);
}
