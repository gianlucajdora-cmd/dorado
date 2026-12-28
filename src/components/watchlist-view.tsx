"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { rememberPath } from "@/lib/browser";
import { isSortOrder, RATED_SORTS, sortItems, WATCHLIST_SORTS } from "@/lib/sort";
import { addToWatchlist, removeFromWatchlist, useRatings, useWatchlist } from "@/lib/storage";
import { useIsClient } from "@/lib/use-client";
import type { MediaItem, WatchlistEntry } from "@/types/media";
import type { ContentType } from "@/types/stremio";
import { Icon } from "./icons";
import { PosterLink } from "./poster-row";
import { Stars } from "./rating-panel";
import { Button, buttonStyles, Notice, PageHeader, Segmented, SortSelect } from "./ui";

const UNDO_MS = 6000;
const FILTERS: { value: ContentType | "all"; label: string }[] = [
  { value: "all", label: "All" },
  { value: "movie", label: "Movies" },
  { value: "series", label: "Series" },
];

type View = "saved" | "rated";
type SavedSort = (typeof WATCHLIST_SORTS)[number]["value"];
type RatedSort = (typeof RATED_SORTS)[number]["value"];

const VIEWS: { value: View; label: string }[] = [
  { value: "saved", label: "To watch" },
  { value: "rated", label: "Rated" },
];

/** "added" and "rated" are the order the lists are stored in. */
function sortEntries<T extends { media: MediaItem; stars?: number }>(entries: T[], sort: SavedSort | RatedSort): T[] {
  if (sort === "stars") return [...entries].sort((a, b) => (b.stars ?? 0) - (a.stars ?? 0));
  if (!isSortOrder(sort)) return entries;
  const byId = new Map(entries.map((entry) => [entry.media.id, entry]));
  return sortItems(entries.map((entry) => entry.media), sort).map((media) => byId.get(media.id)!);
}

function pick<T extends string>(options: readonly { value: T }[], value: unknown): T {
  return options.find((option) => option.value === value)?.value ?? options[0]!.value;
}

/** The chosen list and order live in the address, so going back from a title restores them. */
export function WatchlistView() {
  const isClient = useIsClient();
  const watchlist = useWatchlist();
  const ratings = useRatings();
  const params = useSearchParams();
  const view = pick(VIEWS, params.get("view"));
  const [filter, setFilter] = useState<ContentType | "all">("all");
  const [removed, setRemoved] = useState<WatchlistEntry>();
  const sorts: readonly { value: SavedSort | RatedSort; label: string }[] = view === "saved" ? WATCHLIST_SORTS : RATED_SORTS;
  const sort = pick(sorts, params.get("sort"));
  const show = (next: View, order: string) => rememberPath(`/watchlist?${new URLSearchParams({ view: next, sort: order })}`);

  useEffect(() => {
    if (!removed) return;
    const timer = setTimeout(() => setRemoved(undefined), UNDO_MS);
    return () => clearTimeout(timer);
  }, [removed]);

  const all = view === "saved" ? watchlist : ratings;
  const mixed = new Set(all.map((entry) => entry.media.type)).size > 1;
  const shown = <T extends { media: MediaItem }>(entries: T[]) =>
    sortEntries(
      mixed && filter !== "all" ? entries.filter((entry) => entry.media.type === filter) : entries,
      sort,
    );

  return (
    <>
      <PageHeader title="Watch list" />
      <div className="gutter">
        <div className="mb-4 flex items-center justify-between gap-3">
          <Segmented label="List" options={VIEWS} value={view} onChange={(next) => show(next, "")} />
          {all.length > 1 && <SortSelect options={sorts} value={sort} onChange={(order) => show(view, order)} />}
        </div>
        {isClient && !all.length && (
          <Notice title={view === "saved" ? "Nothing saved yet" : "Nothing rated yet"}>
            <p>
              {view === "saved"
                ? "Open a film or series and tap Add to watch list. It will wait for you here."
                : "Open a film or series you have seen and give it 1 to 5 stars."}
            </p>
            <Link href="/browse" className={`${buttonStyles.primary} mt-3`}>
              Browse titles
            </Link>
          </Notice>
        )}
        {mixed && (
          <div className="mb-4 flex gap-2" role="group" aria-label="Filter watch list">
            {FILTERS.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                aria-pressed={filter === value}
                onClick={() => setFilter(value)}
                className="min-h-10 rounded-full bg-panel px-4 text-[14px] font-medium aria-pressed:bg-text aria-pressed:text-ink"
              >
                {label}
              </button>
            ))}
          </div>
        )}
        <ul className="grid grid-cols-3 gap-x-3 gap-y-5 sm:grid-cols-5 lg:grid-cols-7">
          {view === "saved" && shown(watchlist).map((entry) => (
            <li key={entry.media.id} className="relative min-w-0">
              <PosterLink item={entry.media} />
              <button
                type="button"
                aria-label={`Remove ${entry.media.title} from watch list`}
                onClick={() => {
                  removeFromWatchlist(entry.media.id);
                  setRemoved(entry);
                }}
                className="absolute top-0 right-0 grid size-11 place-items-center"
              >
                <span className="grid size-7 place-items-center rounded-full bg-ink/80">
                  <Icon name="close" width={14} height={14} />
                </span>
              </button>
            </li>
          ))}
          {view === "rated" &&
            shown(ratings).map((entry) => (
              <li key={entry.media.id} className="min-w-0">
                <PosterLink item={entry.media} note={<Stars value={entry.stars} />} />
              </li>
            ))}
        </ul>
      </div>
      {removed && (
        <div
          role="status"
          className="fixed inset-x-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-20 mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl border border-line bg-panel py-2 pr-2 pl-4"
        >
          <p className="min-w-0 truncate text-[15px]">Removed {removed.media.title}</p>
          <Button
            className="shrink-0"
            onClick={() => {
              addToWatchlist(removed.media, removed.addedAt);
              setRemoved(undefined);
            }}
          >
            Undo
          </Button>
        </div>
      )}
    </>
  );
}
