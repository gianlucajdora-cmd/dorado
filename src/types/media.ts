import type { ContentType, ParsedStream, StremioSubtitle } from "./stremio";

/** `cinemeta` ids are IMDb ids. `tmdb` ids look like `tmdb:603` until the detail page resolves them. */
export type MetadataSource = "cinemeta" | "tmdb";

export interface MediaItem {
  id: string;
  type: ContentType;
  title: string;
  year?: string;
  poster?: string;
  rating?: string;
  /** Present on titles from a catalogue or search, not on saved ones. */
  genres?: string[];
}

export type SortOrder = "popular" | "rating" | "newest" | "oldest" | "title";

export interface BrowsePage {
  items: MediaItem[];
  nextPage: number | null;
  /** Set when the source cannot sort, so the app sorted this many of its most popular titles instead. */
  sortedFrom?: number;
}

export interface CatalogRow {
  id: string;
  title: string;
  items: MediaItem[];
}

export interface Episode {
  season: number;
  episode: number;
  title: string;
  overview?: string;
  thumbnail?: string;
  released?: string;
}

export interface MediaDetail extends MediaItem {
  /** Canonical IMDb id. Missing when the metadata source has none, so no streams can be looked up. */
  imdbId?: string;
  overview?: string;
  background?: string;
  runtime?: string;
  genres: string[];
  cast: string[];
  episodes: Episode[];
}

/** What the player needs. Held in sessionStorage because stream URLs can contain credentials. */
export interface PlaybackSession {
  stream: ParsedStream;
  addonSubtitles: StremioSubtitle[];
  /** `tt0000000` or `tt0000000:season:episode` */
  videoId: string;
  media: Pick<MediaItem, "id" | "type" | "title" | "poster">;
  imdbId: string;
  episode?: Pick<Episode, "season" | "episode" | "title">;
}

/** A title saved to watch later. A series is saved as a whole, not by episode. */
export interface WatchlistEntry {
  media: MediaItem;
  addedAt: number;
}

/**
 * A title the person has rated. The genres are stored next to the stars
 * so that recommendations can be worked out without looking titles up again.
 */
export interface RatingEntry {
  media: MediaItem;
  stars: 1 | 2 | 3 | 4 | 5;
  genres: string[];
  ratedAt: number;
}

export interface HistoryEntry {
  videoId: string;
  media: PlaybackSession["media"];
  episode?: PlaybackSession["episode"];
  positionSeconds: number;
  durationSeconds: number;
  /** Set when the video was handed to another app, which cannot report progress back. */
  openedIn?: string;
  updatedAt: number;
}
