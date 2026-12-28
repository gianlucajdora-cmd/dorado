import { addonUrl, normaliseAddonUrl, summariseManifest } from "@/lib/addon";
import { AppError } from "@/lib/errors";
import { genresFor } from "@/lib/genres";
import { parseStreams } from "@/lib/parse-stream";
import { getBytes, getJson } from "@/lib/sources/http";
import { browse, detail, search, trending } from "@/lib/sources/metadata";
import { decodeSubtitle, toWebVtt } from "@/lib/subtitles";
import type { BrowsePage, CatalogRow, MediaDetail, SortOrder } from "@/types/media";
import type { AddonSummary, ContentType, ParsedStream, StremioSubtitle } from "@/types/stremio";

const OPENSUBTITLES = "https://opensubtitles-v3.strem.io";

export async function validateAddon(url: string): Promise<AddonSummary> {
  const baseUrl = normaliseAddonUrl(url);
  return summariseManifest(baseUrl, await getJson(addonUrl(baseUrl, "manifest.json"), { service: "The add-on" }));
}

export async function fetchStreams(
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

async function subtitlesFrom(baseUrl: string, type: ContentType, id: string): Promise<StremioSubtitle[]> {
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
  // A secure page cannot load http files, and most hosts serve both.
  const url = window.location.protocol === "https:" ? subtitle.url.replace(/^http:/i, "https:") : subtitle.url;
  try {
    const vtt = toWebVtt(decodeSubtitle(await getBytes(url, { service: "The subtitle host" })));
    return URL.createObjectURL(new Blob([vtt], { type: "text/vtt" }));
  } catch {
    return null;
  }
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
