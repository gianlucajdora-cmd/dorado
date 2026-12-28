"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { isContentType } from "@/lib/addon";
import { browseTitles, listGenres } from "@/lib/api-client";
import { rememberPath } from "@/lib/browser";
import { AppError } from "@/lib/errors";
import { isSortOrder, SORT_ORDERS } from "@/lib/sort";
import { useSettings } from "@/lib/storage";
import { useIsClient } from "@/lib/use-client";
import type { MediaItem, SortOrder } from "@/types/media";
import type { ContentType } from "@/types/stremio";
import { PosterLink } from "./poster-row";
import { Button, ErrorNotice, Notice, PageHeader, Segmented, SortSelect } from "./ui";

interface Loaded {
  items: MediaItem[];
  nextPage: number | null;
  sortedFrom?: number;
}

/** Kept while the app is open, so going back from a title shows the same list at the same place. */
const loadedLists = new Map<string, Loaded>();

const TYPES: { value: ContentType; label: string }[] = [
  { value: "movie", label: "Movies" },
  { value: "series", label: "Series" },
];

/** The filters live in the address, so going back from a title restores them. */
export function BrowseView() {
  const isClient = useIsClient();
  const params = useSearchParams();
  const { tmdbKey } = useSettings();
  const wanted = { type: params.get("type"), genre: params.get("genre") ?? "", sort: params.get("sort") };
  const type: ContentType = isContentType(wanted.type) ? wanted.type : "movie";
  const sort: SortOrder = isSortOrder(wanted.sort) ? wanted.sort : "popular";
  const genres = listGenres(type, tmdbKey);
  // Movies and series do not have quite the same genres.
  const genre = genres.includes(wanted.genre) ? wanted.genre : "";
  const genreRow = useRef<HTMLDivElement>(null);

  const show = (change: Partial<{ type: ContentType; genre: string; sort: SortOrder }>) =>
    rememberPath(`/browse?${new URLSearchParams({ type, genre, sort, ...change })}`);

  useEffect(() => {
    const row = genreRow.current;
    const chosen = row?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (row && chosen) row.scrollLeft = chosen.offsetLeft - (row.clientWidth - chosen.offsetWidth) / 2;
  }, [type, genre]);

  return (
    <>
      <PageHeader title="Browse" />
      <div className="gutter mb-3 flex items-center justify-between gap-3">
        <Segmented label="Type" options={TYPES} value={type} onChange={(value) => show({ type: value })} />
        <SortSelect options={SORT_ORDERS} value={sort} onChange={(value) => show({ sort: value })} />
      </div>
      <div ref={genreRow} className="gutter no-scrollbar relative mb-4 flex gap-2 overflow-x-auto" role="group" aria-label="Genre">
        {["", ...genres].map((item) => (
          <button
            key={item}
            type="button"
            aria-pressed={genre === item}
            onClick={() => show({ genre: item })}
            className="min-h-10 shrink-0 rounded-full bg-panel px-4 text-[14px] font-medium aria-pressed:bg-text aria-pressed:text-ink"
          >
            {item || "All genres"}
          </button>
        ))}
      </div>
      {isClient && <Results key={`${type}|${genre}|${sort}|${tmdbKey}`} type={type} genre={genre} sort={sort} tmdbKey={tmdbKey} />}
    </>
  );
}

function Results({ type, genre, sort, tmdbKey }: { type: ContentType; genre: string; sort: SortOrder; tmdbKey: string }) {
  const listKey = `${type}|${genre}|${sort}|${tmdbKey}`;
  const [loaded, setLoaded] = useState<Loaded>(() => loadedLists.get(listKey) ?? { items: [], nextPage: 0 });
  const [error, setError] = useState<AppError>();
  const [attempt, setAttempt] = useState(0);
  const [wanted, setWanted] = useState(loaded.items.length === 0);
  const sentinel = useRef<HTMLDivElement>(null);
  const { items, nextPage, sortedFrom } = loaded;

  useEffect(() => {
    if (!wanted || nextPage === null) return;
    const controller = new AbortController();
    browseTitles({ type, genre, sort, page: nextPage }, tmdbKey, controller.signal).then(
      (page) => {
        if (controller.signal.aborted) return;
        // Popularity shifts between requests, so a title can turn up on two pages.
        const known = new Set(items.map((item) => item.id));
        const next = {
          items: [...items, ...page.items.filter((item) => !known.has(item.id))],
          nextPage: page.nextPage,
          sortedFrom: page.sortedFrom,
        };
        loadedLists.set(listKey, next);
        setLoaded(next);
        setWanted(false);
      },
      (failure: unknown) => {
        if (controller.signal.aborted) return;
        setError(failure instanceof AppError ? failure : new AppError("INTERNAL", "Something went wrong. Try again."));
        setWanted(false);
      },
    );
    return () => controller.abort();
  }, [wanted, attempt, nextPage, items, listKey, type, genre, sort, tmdbKey]);

  useEffect(() => {
    const target = sentinel.current;
    if (!target || wanted || error || nextPage === null) return;
    const observer = new IntersectionObserver(([entry]) => entry?.isIntersecting && setWanted(true), {
      rootMargin: "800px",
    });
    observer.observe(target);
    return () => observer.disconnect();
  }, [wanted, error, nextPage, items]);

  const retry = () => {
    setError(undefined);
    setAttempt((value) => value + 1);
    setWanted(true);
  };

  return (
    <div className="gutter">
      {sortedFrom !== undefined && items.length > 0 && (
        <p className="mb-3 text-[13px] text-dim">Sorted from the {sortedFrom} most popular{genre && ` in ${genre}`}.</p>
      )}
      <ul className="grid grid-cols-3 gap-x-3 gap-y-5 sm:grid-cols-5 lg:grid-cols-7">
        {items.map((item) => (
          <li key={item.id} className="min-w-0">
            <PosterLink item={item} />
          </li>
        ))}
        {wanted &&
          Array.from({ length: 9 }, (_, index) => (
            <li key={`loading-${index}`} aria-hidden className="skeleton aspect-[2/3] rounded-xl" />
          ))}
      </ul>
      <div role="status" className="sr-only">
        {wanted ? "Loading titles" : ""}
      </div>
      {error && (
        <div className="mt-5">
          <ErrorNotice title="Titles could not be loaded" error={error} onRetry={retry} />
        </div>
      )}
      {!wanted && !error && nextPage !== null && (
        <div ref={sentinel} className="mt-5">
          <Button className="w-full" onClick={() => setWanted(true)}>
            Load more
          </Button>
        </div>
      )}
      {!wanted && !error && nextPage === null && !items.length && (
        <Notice title="Nothing in this genre">Try another genre, or switch between movies and series.</Notice>
      )}
    </div>
  );
}
