import { AppError } from "@/lib/errors";
import { decodeEntities } from "@/lib/format";
import type { ContentType } from "@/types/stremio";
import type { BrowsePage, Episode, MediaDetail, MediaItem, SortOrder } from "@/types/media";
import { sortItems } from "@/lib/sort";
import { getJson } from "./http";

const BASE = "https://v3-cinemeta.strem.io";
const options = { service: "Cinemeta", timeoutMs: 12_000 };

interface CinemetaVideo {
  id?: string;
  season?: number;
  episode?: number;
  number?: number;
  name?: string;
  title?: string;
  overview?: string;
  description?: string;
  thumbnail?: string;
  released?: string;
  firstAired?: string;
}

interface CinemetaMeta {
  id: string;
  imdb_id?: string;
  type: ContentType;
  name: string;
  releaseInfo?: string;
  year?: string;
  poster?: string;
  background?: string;
  description?: string;
  runtime?: string;
  imdbRating?: string;
  genres?: string[];
  genre?: string[];
  cast?: string[];
  videos?: CinemetaVideo[];
}

function toItem(meta: CinemetaMeta): MediaItem {
  return {
    id: meta.id,
    type: meta.type,
    title: decodeEntities(meta.name),
    year: (meta.releaseInfo ?? meta.year)?.replace(/[-–]$/, "") || undefined,
    // The small covers (the default) look soft on an iPhone screen.
    poster: meta.poster?.replace("/poster/small/", "/poster/medium/") || undefined,
    rating: meta.imdbRating || undefined,
    genres: meta.genres ?? meta.genre,
  };
}

function toEpisode(video: CinemetaVideo): Episode | null {
  const episode = video.episode ?? video.number;
  if (typeof video.season !== "number" || typeof episode !== "number") return null;
  return {
    season: video.season,
    episode,
    title: decodeEntities(video.name || video.title || `Episode ${episode}`),
    overview: decodeEntities(video.overview || video.description || "") || undefined,
    thumbnail: video.thumbnail || undefined,
    released: video.released || video.firstAired || undefined,
  };
}

export async function cinemetaCatalog(type: ContentType, search?: string): Promise<MediaItem[]> {
  const extra = search ? `/search=${encodeURIComponent(search)}` : "";
  const data = await getJson<{ metas?: CinemetaMeta[] }>(`${BASE}/catalog/${type}/top${extra}.json`, options);
  return (data.metas ?? []).filter((meta) => meta?.id?.startsWith("tt") && meta.name).map(toItem);
}

const PAGE_SIZE = 50;
const POOL_PAGES = 10;
const POOL_TTL_MS = 60 * 60 * 1000;
const POOL_LIMIT = 50;
const pools = new Map<string, { expires: number; items: Promise<MediaItem[]> }>();

async function popularPage(type: ContentType, genre: string, page: number): Promise<{ items: MediaItem[]; more: boolean }> {
  const extra = [genre && `genre=${encodeURIComponent(genre)}`, page && `skip=${page * PAGE_SIZE}`].filter(Boolean).join("&");
  const data = await getJson<{ metas?: CinemetaMeta[] }>(`${BASE}/catalog/${type}/top${extra && `/${extra}`}.json`, options);
  const metas = data.metas ?? [];
  const items = metas
    .filter((meta) => meta?.id?.startsWith("tt") && meta.name)
    // Cinemeta lets a few titles from other genres through.
    .filter((meta) => !genre || (meta.genres ?? meta.genre ?? []).includes(genre))
    .map(toItem);
  // Pages in the middle of the list are often a title or two short, so only an empty page is the end.
  return { items, more: metas.length > 0 };
}

/** The most popular titles, kept in memory for an hour so that paging and re-sorting are quick. */
function popularPool(type: ContentType, genre: string): Promise<MediaItem[]> {
  const key = `${type}|${genre}`;
  const cached = pools.get(key);
  if (cached && cached.expires > Date.now()) return cached.items;
  const items = Promise.allSettled(Array.from({ length: POOL_PAGES }, (_, page) => popularPage(type, genre, page))).then(
    (results) => {
      const failed = results.find((result) => result.status === "rejected");
      // Sorting part of the list would be misleading, so any failure fails the whole request.
      if (failed) {
        pools.delete(key);
        throw failed.reason;
      }
      const all = results.flatMap((result) => (result.status === "fulfilled" ? result.value.items : []));
      return [...new Map(all.map((item) => [item.id, item])).values()];
    },
  );
  if (pools.size >= POOL_LIMIT) pools.delete(pools.keys().next().value!);
  pools.set(key, { expires: Date.now() + POOL_TTL_MS, items });
  return items;
}

/** Cinemeta only orders by popularity. Other orders are worked out here from its 500 most popular titles. */
export async function cinemetaBrowse(type: ContentType, genre: string, sort: SortOrder, page: number): Promise<BrowsePage> {
  if (sort === "popular") {
    const { items, more } = await popularPage(type, genre, page);
    return { items, nextPage: more ? page + 1 : null };
  }
  const pool = sortItems(await popularPool(type, genre), sort);
  const end = (page + 1) * PAGE_SIZE;
  return { items: pool.slice(page * PAGE_SIZE, end), nextPage: end < pool.length ? page + 1 : null, sortedFrom: pool.length };
}

export async function cinemetaDetail(type: ContentType, imdbId: string): Promise<MediaDetail> {
  const { meta } = await getJson<{ meta?: CinemetaMeta }>(`${BASE}/meta/${type}/${imdbId}.json`, options);
  if (!meta?.name) throw new AppError("NOT_FOUND", "Cinemeta has no details for this title.");
  return {
    ...toItem(meta),
    id: imdbId,
    type,
    imdbId,
    overview: decodeEntities(meta.description ?? "") || undefined,
    background: meta.background || undefined,
    runtime: meta.runtime || undefined,
    genres: meta.genres ?? meta.genre ?? [],
    cast: (meta.cast ?? []).slice(0, 6).map(decodeEntities),
    episodes: (meta.videos ?? [])
      .map(toEpisode)
      .filter((episode) => episode !== null)
      .sort((a, b) => a.season - b.season || a.episode - b.episode),
  };
}
