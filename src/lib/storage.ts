"use client";

import { useSyncExternalStore } from "react";
import type { HistoryEntry, MediaDetail, MediaItem, PlaybackSession, RatingEntry, WatchlistEntry } from "@/types/media";
import type { AddonSummary } from "@/types/stremio";
import type { PlayerId } from "./players";

export interface Settings {
  addon: AddonSummary | null;
  tmdbKey: string;
  /** The app offered first for files Safari cannot play. */
  preferredPlayer: PlayerId;
  findSubtitles: boolean;
}

const HISTORY_LIMIT = 100;
const DEFAULT_SETTINGS: Settings = { addon: null, tmdbKey: "", preferredPlayer: "vlc", findSubtitles: true };
const NO_HISTORY: HistoryEntry[] = [];
const EMPTY_WATCHLIST: WatchlistEntry[] = [];
const NO_RATINGS: RatingEntry[] = [];

/** A localStorage value that React components can subscribe to, kept in step across tabs. */
function createStore<T>(key: string, fallback: T, revive: (value: unknown) => T) {
  const listeners = new Set<() => void>();
  let cachedRaw: string | null | undefined;
  let cached = fallback;

  const read = (): T => {
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(key);
    } catch {
      return cached;
    }
    if (raw !== cachedRaw) {
      cachedRaw = raw;
      try {
        cached = raw === null ? fallback : revive(JSON.parse(raw));
      } catch {
        cached = fallback;
      }
    }
    return cached;
  };

  const write = (value: T): void => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Storage is full or blocked. Keep the value for this visit.
      cached = value;
    }
    listeners.forEach((listener) => listener());
  };

  const subscribe = (listener: () => void) => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === key || event.key === null) listener();
    };
    listeners.add(listener);
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(listener);
      window.removeEventListener("storage", onStorage);
    };
  };

  return { read, write, use: () => useSyncExternalStore(subscribe, read, () => fallback) };
}

// The "marquee." prefix is the app's first name. Changing it would lose what people have already saved.
const settingsStore = createStore<Settings>("marquee.settings", DEFAULT_SETTINGS, (value) => ({
  ...DEFAULT_SETTINGS,
  ...(value as Partial<Settings>),
}));

const historyStore = createStore<HistoryEntry[]>("marquee.history", NO_HISTORY, (value) =>
  Array.isArray(value) ? (value as HistoryEntry[]) : NO_HISTORY,
);

const watchlistStore = createStore<WatchlistEntry[]>("marquee.watchlist", EMPTY_WATCHLIST, (value) =>
  Array.isArray(value) ? (value as WatchlistEntry[]) : EMPTY_WATCHLIST,
);

const ratingsStore = createStore<RatingEntry[]>("marquee.ratings", NO_RATINGS, (value) =>
  // Picks out the known fields, which drops the tags that an earlier version saved.
  Array.isArray(value)
    ? (value as RatingEntry[]).map(({ media, stars, genres, ratedAt }) => ({ media, stars, genres, ratedAt }))
    : NO_RATINGS,
);

export const useSettings = settingsStore.use;
export const useHistory = historyStore.use;
export const useWatchlist = watchlistStore.use;
export const useRatings = ratingsStore.use;

export function updateSettings(patch: Partial<Settings>): void {
  settingsStore.write({ ...settingsStore.read(), ...patch });
}

export function findHistory(videoId: string): HistoryEntry | undefined {
  return historyStore.read().find((entry) => entry.videoId === videoId);
}

export function saveHistory(entry: Omit<HistoryEntry, "updatedAt">): void {
  const others = historyStore.read().filter((item) => item.videoId !== entry.videoId);
  historyStore.write([{ ...entry, updatedAt: Date.now() }, ...others].slice(0, HISTORY_LIMIT));
}

export function removeHistory(videoId: string): void {
  historyStore.write(historyStore.read().filter((entry) => entry.videoId !== videoId));
}

export function clearHistory(): void {
  historyStore.write(NO_HISTORY);
}

function toItem({ id, type, title, year, poster, rating }: MediaItem): MediaItem {
  return { id, type, title, year, poster, rating };
}

/** The IMDb id where there is one, so a saved title still opens if the TMDB key is removed later. */
export function savedId(media: MediaDetail): string {
  return media.imdbId ?? media.id;
}

/** Rating a title means it has been seen, so it leaves the watch list. Returns true if it was on it. */
export function rate(media: MediaDetail, stars: RatingEntry["stars"]): boolean {
  const id = savedId(media);
  const ratings = ratingsStore.read();
  const previous = ratings.find((entry) => entry.media.id === id);
  const entry: RatingEntry = {
    media: { ...toItem(media), id },
    stars,
    genres: media.genres,
    ratedAt: previous?.ratedAt ?? Date.now(),
  };
  ratingsStore.write(previous ? ratings.map((item) => (item === previous ? entry : item)) : [entry, ...ratings]);
  const wasSaved = watchlistStore.read().some((item) => item.media.id === id);
  if (wasSaved) removeFromWatchlist(id);
  return wasSaved;
}

export function removeRating(id: string): void {
  ratingsStore.write(ratingsStore.read().filter((entry) => entry.media.id !== id));
}

/** Newest first. Pass the original `addedAt` to put a removed title back where it was. */
export function addToWatchlist(media: MediaItem, addedAt = Date.now()): void {
  const others = watchlistStore.read().filter((entry) => entry.media.id !== media.id);
  const added = { media: toItem(media), addedAt };
  watchlistStore.write([added, ...others].sort((a, b) => b.addedAt - a.addedAt));
}

export function removeFromWatchlist(id: string): void {
  watchlistStore.write(watchlistStore.read().filter((entry) => entry.media.id !== id));
}

/** Records that a video was opened elsewhere, keeping any position saved by the built-in player. */
export function recordHandoff(session: PlaybackSession, playerName: string): void {
  const previous = findHistory(session.videoId);
  saveHistory({
    videoId: session.videoId,
    media: session.media,
    episode: session.episode,
    positionSeconds: previous?.positionSeconds ?? 0,
    durationSeconds: previous?.durationSeconds ?? 0,
    openedIn: playerName,
  });
}

const SESSION_KEY = "marquee.playback";

let currentSession: PlaybackSession | null = null;

export function savePlayback(session: PlaybackSession): void {
  currentSession = session;
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // Storage is blocked. The copy in memory lasts until the page reloads.
  }
}

export function loadPlayback(): PlaybackSession | null {
  if (currentSession) return currentSession;
  try {
    return JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? "null") as PlaybackSession | null;
  } catch {
    return null;
  }
}
