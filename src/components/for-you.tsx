"use client";

import Link from "next/link";
import { browseTitles, listGenres } from "@/lib/api-client";
import { genresToSearch, hasTaste, recommend, tasteFor } from "@/lib/recommend";
import { useRatings, useWatchlist } from "@/lib/storage";
import { useAsync } from "@/lib/use-async";
import type { ContentType } from "@/types/stremio";
import { PosterRow, PosterRowSkeleton } from "./poster-row";
import { Button, buttonStyles } from "./ui";

const PAGES = [0, 1];

export function ForYou({ tmdbKey }: { tmdbKey: string }) {
  if (!hasTaste(tasteFor("movie", useRatings()))) {
    return (
      <section className="gutter mb-8">
        <div className="rounded-2xl bg-panel p-5">
          <h2 className="text-lg font-semibold">Movies and series for you</h2>
          <p className="mt-1 text-[15px] leading-relaxed text-dim">
            Rate a few titles you have seen, and picks based on their genres will appear here.
          </p>
          <Link href="/browse" className={`${buttonStyles.primary} mt-4`}>
            Find titles to rate
          </Link>
        </div>
      </section>
    );
  }
  return (
    <>
      <Picks type="movie" title="Movies for you" tmdbKey={tmdbKey} />
      <Picks type="series" title="Series for you" tmdbKey={tmdbKey} />
    </>
  );
}

function Picks({ type, title, tmdbKey }: { type: ContentType; title: string; tmdbKey: string }) {
  const ratings = useRatings();
  const watchlist = useWatchlist();
  const taste = tasteFor(type, ratings);
  const genres = genresToSearch(taste, listGenres(type, tmdbKey));
  const candidates = useAsync(`picks|${type}|${genres.join()}|${tmdbKey}`, async (signal) => {
    const pages = await Promise.all(
      genres.flatMap((genre) =>
        PAGES.map((page) => browseTitles({ type, genre, sort: "popular", page }, tmdbKey, signal)),
      ),
    );
    return pages.flatMap((page) => page.items);
  });

  if (candidates.error) {
    return (
      <section aria-label={title} className="gutter mb-8">
        <h2 className="mb-1 font-display text-[23px] leading-tight">{title}</h2>
        <p className="mb-3 text-[15px] text-dim">{candidates.error.message}</p>
        <Button onClick={candidates.retry}>Try again</Button>
      </section>
    );
  }
  if (!candidates.data) return <PosterRowSkeleton />;
  const items = recommend(candidates.data, taste, [...ratings, ...watchlist].map((entry) => entry.media));
  return items.length ? <PosterRow row={{ id: `for-you-${type}`, title, items }} /> : null;
}
