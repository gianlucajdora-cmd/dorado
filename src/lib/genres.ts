import type { ContentType } from "@/types/stremio";

const SHARED = [
  "Action", "Adventure", "Animation", "Biography", "Comedy", "Crime", "Documentary", "Drama", "Family", "Fantasy",
  "History", "Horror", "Mystery", "Romance", "Sci-Fi", "Sport", "Thriller", "War", "Western",
];

const CINEMETA_GENRES: Record<ContentType, string[]> = {
  movie: SHARED,
  series: [...SHARED, "Reality-TV", "Talk-Show", "Game-Show"],
};

export const TMDB_GENRES: Record<ContentType, Record<string, number>> = {
  movie: {
    Action: 28, Adventure: 12, Animation: 16, Comedy: 35, Crime: 80, Documentary: 99, Drama: 18, Family: 10751,
    Fantasy: 14, History: 36, Horror: 27, Music: 10402, Mystery: 9648, Romance: 10749, "Sci-Fi": 878, Thriller: 53,
    War: 10752, Western: 37,
  },
  series: {
    "Action & Adventure": 10759, Animation: 16, Comedy: 35, Crime: 80, Documentary: 99, Drama: 18, Family: 10751,
    Kids: 10762, Mystery: 9648, Reality: 10764, "Sci-Fi & Fantasy": 10765, "Talk show": 10767,
    "War & Politics": 10768, Western: 37,
  },
};

export function genresFor(type: ContentType, source: "cinemeta" | "tmdb"): string[] {
  return source === "tmdb" ? Object.keys(TMDB_GENRES[type]) : CINEMETA_GENRES[type];
}
