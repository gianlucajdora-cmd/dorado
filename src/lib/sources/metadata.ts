import { AppError } from "@/lib/errors";
import type { ContentType } from "@/types/stremio";
import type { BrowsePage, CatalogRow, MediaDetail, MediaItem, SortOrder } from "@/types/media";
import { cinemetaBrowse, cinemetaCatalog, cinemetaDetail } from "./cinemeta";
import { tmdbBrowse, tmdbDetail, tmdbDetailByImdb, tmdbSearch, tmdbTrending } from "./tmdb";

const TYPES: ContentType[] = ["movie", "series"];
const LABEL: Record<ContentType, string> = { movie: "movies", series: "series" };

/** Loads both types and keeps whichever succeeded. Throws only if both failed. */
async function bothTypes(load: (type: ContentType) => Promise<MediaItem[]>): Promise<[ContentType, MediaItem[]][]> {
  const results = await Promise.allSettled(TYPES.map(load));
  const loaded = results.flatMap((result, index): [ContentType, MediaItem[]][] =>
    result.status === "fulfilled" ? [[TYPES[index]!, result.value]] : [],
  );
  const failed = results.find((result) => result.status === "rejected");
  if (!loaded.length && failed) throw failed.reason;
  return loaded;
}

function toRows(results: [ContentType, MediaItem[]][], title: (type: ContentType) => string): CatalogRow[] {
  return results.filter(([, items]) => items.length).map(([type, items]) => ({ id: type, title: title(type), items }));
}

export async function trending(tmdbKey?: string): Promise<CatalogRow[]> {
  return tmdbKey
    ? toRows(await bothTypes((type) => tmdbTrending(tmdbKey, type)), (type) => `Trending ${LABEL[type]}`)
    : toRows(await bothTypes((type) => cinemetaCatalog(type)), (type) => `Popular ${LABEL[type]}`);
}

export function browse(
  type: ContentType,
  genre: string,
  sort: SortOrder,
  page: number,
  tmdbKey?: string,
): Promise<BrowsePage> {
  return tmdbKey ? tmdbBrowse(tmdbKey, type, genre, sort, page) : cinemetaBrowse(type, genre, sort, page);
}

export async function search(query: string, tmdbKey?: string): Promise<CatalogRow[]> {
  const title = (type: ContentType) => (type === "movie" ? "Movies" : "Series");
  if (/^tt\d{5,12}$/.test(query)) {
    const byId = await bothTypes(async (type) => {
      try {
        return [await cinemetaDetail(type, query)];
      } catch (error) {
        if (error instanceof AppError && error.code === "NOT_FOUND") return [];
        throw error;
      }
    });
    // Cinemeta also answers for the wrong type, with a bare copy that has no poster or genres.
    const complete = byId.filter(([, items]) => items.some((item) => item.poster && item.genres?.length));
    return toRows(complete.length ? complete : byId, title);
  }
  return toRows(
    await bothTypes((type) => (tmdbKey ? tmdbSearch(tmdbKey, type, query) : cinemetaCatalog(type, query))),
    title,
  );
}

export async function detail(type: ContentType, id: string, tmdbKey?: string): Promise<MediaDetail> {
  if (/^tmdb:\d{1,10}$/.test(id)) {
    if (!tmdbKey) throw new AppError("BAD_API_KEY", "This title came from TMDB. Add your TMDB key in Settings to open it.");
    return tmdbDetail(tmdbKey, type, id);
  }
  if (!/^tt\d{5,12}$/.test(id)) throw new AppError("BAD_REQUEST", "That is not a valid title id.");
  try {
    return await cinemetaDetail(type, id);
  } catch (error) {
    if (!tmdbKey) throw error;
    return tmdbDetailByImdb(tmdbKey, type, id);
  }
}
