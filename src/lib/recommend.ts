import type { MediaItem, RatingEntry } from "@/types/media";
import type { ContentType } from "@/types/stremio";

/** 3 stars says nothing either way, so it does not move the picks. */
const STAR_WEIGHT: Record<RatingEntry["stars"], number> = { 1: -2, 2: -1, 3: 0, 4: 1, 5: 2 };
/** Films say something about taste in series, and the other way round, but less. */
const OTHER_TYPE_WEIGHT = 0.5;
/** Holds a genre back until a few ratings agree on it. */
const CAUTION = 2;
const SOURCE_GENRES = 3;
/** Enough for a good title to beat a poor one in the same genres, but not to outweigh the genres. */
const RATING_WEIGHT = 0.2;

/** TMDB and Cinemeta name some genres differently, and TMDB joins some together for series. */
const SAME_GENRE: Record<string, string[]> = {
  "Science Fiction": ["Sci-Fi"],
  "Sci-Fi & Fantasy": ["Sci-Fi", "Fantasy"],
  "Action & Adventure": ["Action", "Adventure"],
  "War & Politics": ["War"],
  Reality: ["Reality-TV"],
  Talk: ["Talk-Show"],
  "Talk show": ["Talk-Show"],
};

const normalise = (genres: string[]) => [...new Set(genres.flatMap((genre) => SAME_GENRE[genre] ?? [genre]))];

export type Taste = Map<string, number>;

/** How much each genre is liked, from about -2 to 2. */
export function tasteFor(type: ContentType, ratings: RatingEntry[]): Taste {
  const totals = new Map<string, { sum: number; count: number }>();
  for (const { media, stars, genres } of ratings) {
    const weight = media.type === type ? 1 : OTHER_TYPE_WEIGHT;
    for (const genre of normalise(genres)) {
      const total = totals.get(genre) ?? { sum: 0, count: 0 };
      totals.set(genre, { sum: total.sum + STAR_WEIGHT[stars] * weight, count: total.count + weight });
    }
  }
  return new Map([...totals].map(([genre, { sum, count }]) => [genre, sum / (count + CAUTION)]));
}

/** False until some title is rated above or below 3 stars. */
export function hasTaste(taste: Taste): boolean {
  return [...taste.values()].some((value) => value !== 0);
}

/** The best-liked of the genres on offer. An empty string, meaning every genre, when none is liked. */
export function genresToSearch(taste: Taste, available: string[]): string[] {
  const liked = available
    .map((genre) => ({ genre, value: Math.max(...normalise([genre]).map((name) => taste.get(name) ?? 0)) }))
    .filter(({ value }) => value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, SOURCE_GENRES)
    .map(({ genre }) => genre);
  return liked.length ? liked : [""];
}

/** Ids differ between TMDB lists and saved titles, so the name and year are compared too. */
const nameKey = (item: MediaItem) => `${item.type}|${item.title.toLowerCase()}|${item.year?.slice(0, 4) ?? ""}`;

/** Best match first. Leaves out titles in `exclude`, and unrated ones, which are mostly not released yet. */
export function recommend(candidates: MediaItem[], taste: Taste, exclude: MediaItem[], limit = 20): MediaItem[] {
  const excluded = new Set(exclude.flatMap((item) => [item.id, nameKey(item)]));
  const match = (item: MediaItem) => {
    const genres = normalise(item.genres ?? []);
    return genres.reduce((sum, genre) => sum + (taste.get(genre) ?? 0), 0) / Math.sqrt(genres.length);
  };
  const likesSomething = [...taste.values()].some((value) => value > 0);
  return [...new Map(candidates.map((item) => [item.id, item])).values()]
    .filter((item) => item.genres?.length && Number(item.rating) > 0)
    .filter((item) => !excluded.has(item.id) && !excluded.has(nameKey(item)))
    .map((item) => ({ item, match: match(item) }))
    .filter(({ match }) => match > 0 || !likesSomething)
    .map(({ item, match }) => ({ item, value: match + (Number(item.rating) - 6.5) * RATING_WEIGHT }))
    .sort((a, b) => b.value - a.value)
    .slice(0, limit)
    .map(({ item }) => item);
}
