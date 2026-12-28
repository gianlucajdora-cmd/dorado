"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { isContentType } from "@/lib/addon";
import { fetchDetail, listGenres } from "@/lib/api-client";
import { episodeCode } from "@/lib/format";
import { addToWatchlist, removeFromWatchlist, savedId, useHistory, useSettings, useWatchlist } from "@/lib/storage";
import { useAsync } from "@/lib/use-async";
import { useIsClient } from "@/lib/use-client";
import type { Episode, MediaDetail } from "@/types/media";
import type { ContentType } from "@/types/stremio";
import { Icon } from "./icons";
import { titleHref } from "./poster-row";
import { RatingPanel } from "./rating-panel";
import { StreamList } from "./stream-list";
import { BackButton, Button, buttonStyles, ErrorNotice, Notice } from "./ui";

interface Props {
  type: ContentType;
  id: string;
  selected?: { season: number; episode: number };
}

/** Reads /title?type=movie&id=tt0000000, with s and e for an episode. */
export function TitlePage() {
  const params = useSearchParams();
  const [type, id, season, episode] = ["type", "id", "s", "e"].map((name) => params.get(name));
  if (!isContentType(type) || !id) {
    return (
      <div className="gutter pt-[calc(1.25rem+env(safe-area-inset-top))]">
        <Notice title="Title not found">
          <p>This link is incomplete.</p>
          <Link href="/" className={`${buttonStyles.primary} mt-3`}>
            Browse titles
          </Link>
        </Notice>
      </div>
    );
  }
  const selected = season && episode ? { season: Number(season), episode: Number(episode) } : undefined;
  return <TitleView key={`${type}|${id}`} type={type} id={id} selected={selected} />;
}

function TitleView({ type, id, selected }: Props) {
  const isClient = useIsClient();
  const { tmdbKey } = useSettings();
  const detail = useAsync(isClient ? `${type}|${id}|${tmdbKey}` : null, (signal) =>
    fetchDetail(type, id, tmdbKey, signal),
  );

  return (
    <>
      <BackButton className="fixed top-[calc(0.5rem+env(safe-area-inset-top))] left-[max(0.75rem,env(safe-area-inset-left))] z-20" />
      {detail.error && (
        <div className="gutter pt-[calc(4.5rem+env(safe-area-inset-top))]">
          <ErrorNotice title="This title could not be loaded" error={detail.error} onRetry={detail.retry} />
        </div>
      )}
      {detail.data ? (
        <Detail media={detail.data} selected={selected} />
      ) : (
        !detail.error && (
          <div aria-label="Loading" className="h-[62vw] max-h-[420px]">
            <div className="skeleton size-full" />
          </div>
        )
      )}
    </>
  );
}

function Detail({ media, selected }: { media: MediaDetail; selected: Props["selected"] }) {
  const episode =
    selected &&
    media.episodes.find((item) => item.season === selected.season && item.episode === selected.episode);
  const facts = [media.year, media.runtime, media.rating && `★ ${media.rating}`].filter(Boolean);
  const { tmdbKey } = useSettings();
  const known = listGenres(media.type, tmdbKey);

  return (
    <article>
      <div className="relative h-[62vw] max-h-[420px] overflow-hidden bg-panel">
        {(media.background ?? media.poster) && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={media.background ?? media.poster} alt="" className="size-full object-cover object-top" />
        )}
        <div className="absolute inset-0 bg-linear-to-t from-ink via-ink/20 to-ink/30" />
      </div>
      <div className="gutter relative -mt-14">
        <h1 className="font-display text-[33px] leading-[1.1] text-balance">{media.title}</h1>
        <p className="mt-2 text-[14px] text-dim tabular-nums">{facts.join(" · ")}</p>
        {!episode && media.genres.length > 0 && (
          <ul aria-label="Genres" className="mt-3 flex flex-wrap gap-2 text-[14px] font-medium">
            {media.genres.map((genre) => (
              <li key={genre}>
                {known.includes(genre) ? (
                  <Link
                    href={`/browse?${new URLSearchParams({ type: media.type, genre })}`}
                    prefetch={false}
                    className="flex min-h-10 items-center rounded-full bg-panel px-4 active:opacity-70"
                  >
                    {genre}
                  </Link>
                ) : (
                  <span className="flex min-h-10 items-center rounded-full border border-line px-4 text-dim">{genre}</span>
                )}
              </li>
            ))}
          </ul>
        )}
        {!episode && <WatchlistButton media={media} />}
        {!episode && media.overview && (
          <p className="mt-4 max-w-prose text-[15px] leading-relaxed">{media.overview}</p>
        )}
        {!episode && media.cast.length > 0 && (
          <p className="mt-3 max-w-prose text-[14px] text-dim">With {media.cast.join(", ")}</p>
        )}

        {!episode && <RatingPanel media={media} />}

        <div className="mt-8">
          {!media.imdbId ? (
            <Notice title="No IMDb id">
              Add-ons look titles up by IMDb id, and the metadata source has none for this one.
            </Notice>
          ) : media.type === "movie" ? (
            <StreamList media={media} imdbId={media.imdbId} />
          ) : episode ? (
            <>
              <Link
                href={titleHref(media)}
                replace
                className="mb-3 inline-flex min-h-11 items-center gap-1 text-[15px] font-medium text-lamp"
              >
                <Icon name="back" width={18} height={18} />
                All episodes
              </Link>
              <h2 className="font-display text-[23px] leading-tight">
                {episodeCode(episode)} {episode.title}
              </h2>
              {episode.overview && (
                <p className="mt-2 mb-6 max-w-prose text-[15px] leading-relaxed text-dim">{episode.overview}</p>
              )}
              <StreamList media={media} imdbId={media.imdbId} episode={episode} />
            </>
          ) : (
            <Episodes media={media} imdbId={media.imdbId} initialSeason={selected?.season} />
          )}
        </div>
      </div>
    </article>
  );
}

function WatchlistButton({ media }: { media: MediaDetail }) {
  const id = savedId(media);
  const saved = useWatchlist().some((entry) => entry.media.id === id);
  return (
    <Button
      aria-pressed={saved}
      className="mt-4"
      onClick={() => (saved ? removeFromWatchlist(id) : addToWatchlist({ ...media, id }))}
    >
      <Icon name="bookmark" filled={saved} width={18} height={18} className={saved ? "text-lamp" : ""} />
      {saved ? "In your watch list" : "Add to watch list"}
    </Button>
  );
}

function Episodes({ media, imdbId, initialSeason }: { media: MediaDetail; imdbId: string; initialSeason?: number }) {
  const history = useHistory();
  // Specials are season 0 and belong at the end.
  const seasons = [...new Set(media.episodes.map((item) => item.season))].sort((a, b) => (a || 1e6) - (b || 1e6));
  const lastWatched = history.find((entry) => entry.media.id === media.id)?.episode?.season;
  const [season, setSeason] = useState(initialSeason ?? lastWatched ?? seasons[0] ?? 1);
  const progress = new Map(history.map((entry) => [entry.videoId, entry]));

  if (!seasons.length) {
    return <Notice title="No episodes listed">The metadata source has no episodes for this series yet.</Notice>;
  }

  return (
    <section aria-label="Episodes">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 className="font-display text-[23px] leading-tight">Episodes</h2>
        <label className="relative flex items-center">
          <span className="sr-only">Season</span>
          <select
            value={season}
            onChange={(event) => setSeason(Number(event.target.value))}
            className="min-h-11 appearance-none rounded-xl bg-panel py-2 pr-10 pl-4 font-semibold"
          >
            {seasons.map((number) => (
              <option key={number} value={number}>
                {number === 0 ? "Specials" : `Season ${number}`}
              </option>
            ))}
          </select>
          <Icon name="chevron" width={18} height={18} className="pointer-events-none absolute right-3" />
        </label>
      </div>
      <ul className="divide-y divide-line lg:grid lg:grid-cols-2 lg:gap-x-8">
        {media.episodes
          .filter((item) => item.season === season)
          .map((item) => {
            const entry = progress.get(`${imdbId}:${item.season}:${item.episode}`);
            const watched = entry?.durationSeconds ? (entry.positionSeconds / entry.durationSeconds) * 100 : 0;
            return (
              <li key={item.episode}>
                <Link
                  href={titleHref(media, item)}
                  prefetch={false}
                  className="flex gap-3 py-3 active:opacity-70"
                >
                  <EpisodeThumb episode={item} watched={watched} />
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-[15px] leading-snug font-semibold">
                      {item.episode}. {item.title}
                    </p>
                    <EpisodeDate released={item.released} />
                    {item.overview && <p className="mt-1 line-clamp-2 text-[13px] text-dim">{item.overview}</p>}
                  </div>
                </Link>
              </li>
            );
          })}
      </ul>
    </section>
  );
}

function EpisodeThumb({ episode, watched }: { episode: Episode; watched: number }) {
  return (
    <div className="relative aspect-video w-32 shrink-0 self-start overflow-hidden rounded-lg bg-panel">
      {episode.thumbnail && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={episode.thumbnail}
          alt=""
          loading="lazy"
          onError={(event) => (event.currentTarget.hidden = true)}
          className="size-full object-cover"
        />
      )}
      {watched > 0 && (
        <div className="absolute inset-x-0 bottom-0 h-1 bg-ink/60">
          <div className="h-full bg-lamp" style={{ width: `${Math.min(watched, 100)}%` }} />
        </div>
      )}
    </div>
  );
}

function EpisodeDate({ released }: { released?: string }) {
  const date = released ? new Date(released) : null;
  if (!date || Number.isNaN(date.getTime())) return null;
  const text = date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  return <p className="mt-0.5 text-[13px] text-dim">{date.getTime() > Date.now() ? `Airs ${text}` : text}</p>;
}
