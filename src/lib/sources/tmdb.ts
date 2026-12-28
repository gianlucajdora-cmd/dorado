import { AppError } from "@/lib/errors";
import type { ContentType } from "@/types/stremio";
import { TMDB_GENRES } from "@/lib/genres";
import type { BrowsePage, Episode, MediaDetail, MediaItem, SortOrder } from "@/types/media";
import { cinemetaDetail } from "./cinemeta";
import { getJson } from "./http";

const BASE = "https://api.themoviedb.org/3";
const IMAGES = "https://image.tmdb.org/t/p";
/** TMDB accepts at most 20 `append_to_response` parts in one call. */
const SEASONS_PER_CALL = 20;

interface TmdbItem {
  id: number;
  title?: string;
  name?: string;
  release_date?: string;
  first_air_date?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  vote_average?: number;
  genre_ids?: number[];
  overview?: string;
}

interface TmdbDetail extends TmdbItem {
  runtime?: number;
  episode_run_time?: number[];
  genres?: { name: string }[];
  seasons?: { season_number: number }[];
  external_ids?: { imdb_id?: string | null };
  credits?: { cast?: { name: string }[] };
}

interface TmdbSeason {
  episodes?: {
    season_number: number;
    episode_number: number;
    name?: string;
    overview?: string;
    still_path?: string | null;
    air_date?: string | null;
  }[];
}

const kind = (type: ContentType) => (type === "movie" ? "movie" : "tv");
const image = (size: string, path?: string | null) => (path ? `${IMAGES}/${size}${path}` : undefined);

function get<T>(key: string, path: string, params: Record<string, string> = {}): Promise<T> {
  const url = new URL(`${BASE}${path}`);
  for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
  // A v4 read access token is a JWT. A v3 key is 32 hex characters.
  const isToken = key.startsWith("eyJ");
  if (!isToken) url.searchParams.set("api_key", key);
  return getJson<T>(url.toString(), {
    service: "TMDB",
    timeoutMs: 12_000,
    headers: isToken ? { Authorization: `Bearer ${key}` } : undefined,
  });
}

function toItem(type: ContentType, item: TmdbItem): MediaItem {
  return {
    id: `tmdb:${item.id}`,
    type,
    title: item.title ?? item.name ?? "Untitled",
    year: (item.release_date ?? item.first_air_date)?.slice(0, 4) || undefined,
    poster: image("w342", item.poster_path),
    rating: item.vote_average ? item.vote_average.toFixed(1) : undefined,
    genres: Object.entries(TMDB_GENRES[type]).flatMap(([name, id]) => (item.genre_ids?.includes(id) ? [name] : [])),
  };
}

export async function tmdbTrending(key: string, type: ContentType): Promise<MediaItem[]> {
  const data = await get<{ results?: TmdbItem[] }>(key, `/trending/${kind(type)}/week`);
  return (data.results ?? []).map((item) => toItem(type, item));
}

export async function tmdbSearch(key: string, type: ContentType, query: string): Promise<MediaItem[]> {
  const data = await get<{ results?: TmdbItem[] }>(key, `/search/${kind(type)}`, { query, include_adult: "false" });
  return (data.results ?? []).map((item) => toItem(type, item));
}

const TMDB_MAX_PAGE = 500;

export async function tmdbBrowse(
  key: string,
  type: ContentType,
  genre: string,
  sort: SortOrder,
  page: number,
): Promise<BrowsePage> {
  const date = type === "movie" ? "primary_release_date" : "first_air_date";
  // A minimum number of votes keeps out titles rated 10 by one person.
  const orders: Record<SortOrder, Record<string, string>> = {
    popular: { sort_by: "popularity.desc" },
    rating: { sort_by: "vote_average.desc", "vote_count.gte": "300" },
    newest: { sort_by: `${date}.desc`, [`${date}.lte`]: new Date().toISOString().slice(0, 10), "vote_count.gte": "5" },
    oldest: { sort_by: `${date}.asc`, "vote_count.gte": "50" },
    title: { sort_by: type === "movie" ? "title.asc" : "name.asc", "vote_count.gte": "50" },
  };
  const genreId = TMDB_GENRES[type][genre];
  const data = await get<{ results?: TmdbItem[]; total_pages?: number }>(key, `/discover/${kind(type)}`, {
    ...orders[sort],
    ...(genreId ? { with_genres: String(genreId) } : {}),
    include_adult: "false",
    page: String(page + 1),
  });
  return {
    items: (data.results ?? []).map((item) => toItem(type, item)),
    nextPage: page + 1 < Math.min(data.total_pages ?? 0, TMDB_MAX_PAGE) ? page + 1 : null,
  };
}

async function tmdbEpisodes(key: string, tmdbId: string, seasons: number[]): Promise<Episode[]> {
  const calls: Promise<Record<string, TmdbSeason>>[] = [];
  for (let start = 0; start < seasons.length; start += SEASONS_PER_CALL) {
    const parts = seasons.slice(start, start + SEASONS_PER_CALL).map((season) => `season/${season}`);
    calls.push(get(key, `/tv/${tmdbId}`, { append_to_response: parts.join(",") }));
  }
  const pages = await Promise.all(calls);
  return seasons.flatMap((season) =>
    pages
      .flatMap((page) => page[`season/${season}`]?.episodes ?? [])
      .map((episode) => ({
        season: episode.season_number,
        episode: episode.episode_number,
        title: episode.name || `Episode ${episode.episode_number}`,
        overview: episode.overview || undefined,
        thumbnail: image("w300", episode.still_path),
        released: episode.air_date || undefined,
      })),
  );
}

export async function tmdbDetail(key: string, type: ContentType, id: string): Promise<MediaDetail> {
  const tmdbId = id.replace(/^tmdb:/, "");
  const detail = await get<TmdbDetail>(key, `/${kind(type)}/${tmdbId}`, {
    append_to_response: "external_ids,credits",
  });
  const imdbId = detail.external_ids?.imdb_id || undefined;
  const minutes = detail.runtime || detail.episode_run_time?.[0];

  let episodes: Episode[] = [];
  if (type === "series") {
    // Add-ons number episodes the way Cinemeta does, so it is preferred over TMDB here.
    const fromCinemeta = imdbId ? await cinemetaDetail(type, imdbId).catch(() => null) : null;
    episodes = fromCinemeta?.episodes.length
      ? fromCinemeta.episodes
      : await tmdbEpisodes(key, tmdbId, (detail.seasons ?? []).map((season) => season.season_number));
  }

  return {
    ...toItem(type, detail),
    id,
    imdbId,
    overview: detail.overview || undefined,
    background: image("w1280", detail.backdrop_path),
    runtime: minutes ? `${minutes} min` : undefined,
    genres: (detail.genres ?? []).map((genre) => genre.name),
    cast: (detail.credits?.cast ?? []).slice(0, 6).map((person) => person.name),
    episodes,
  };
}

/** Looks an IMDb id up on TMDB, for titles Cinemeta does not have. */
export async function tmdbDetailByImdb(key: string, type: ContentType, imdbId: string): Promise<MediaDetail> {
  const found = await get<{ movie_results?: TmdbItem[]; tv_results?: TmdbItem[] }>(key, `/find/${imdbId}`, {
    external_source: "imdb_id",
  });
  const match = (type === "movie" ? found.movie_results : found.tv_results)?.[0];
  if (!match) throw new AppError("NOT_FOUND", "No details were found for this title.");
  return { ...(await tmdbDetail(key, type, `tmdb:${match.id}`)), id: imdbId, imdbId };
}
