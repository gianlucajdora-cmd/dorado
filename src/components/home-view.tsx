"use client";

import Link from "next/link";
import { fetchTrending } from "@/lib/api-client";
import { episodeCode, formatTime } from "@/lib/format";
import { removeHistory, useHistory, useSettings, useWatchlist } from "@/lib/storage";
import { useAsync } from "@/lib/use-async";
import { useIsClient } from "@/lib/use-client";
import type { HistoryEntry } from "@/types/media";
import { ForYou } from "./for-you";
import { Icon } from "./icons";
import { Logo } from "./logo";
import { Poster, PosterRow, PosterRowSkeleton, titleHref } from "./poster-row";
import { buttonStyles, ErrorNotice } from "./ui";

export function HomeView() {
  const isClient = useIsClient();
  const { addon, tmdbKey } = useSettings();
  const history = useHistory();
  const watchlist = useWatchlist();
  const catalog = useAsync(isClient ? `catalog|${tmdbKey}` : null, (signal) => fetchTrending(tmdbKey, signal));

  return (
    <>
      <Logo />
      {isClient && !addon && (
        <section className="gutter mb-8">
          <div className="rounded-2xl bg-panel p-5">
            <h2 className="text-lg font-semibold">Add your add-on to start watching</h2>
            <p className="mt-1 text-[15px] leading-relaxed text-dim">
              You can browse now. Playing something needs the manifest link from a Stremio-compatible add-on.
            </p>
            <Link href="/settings" className={`${buttonStyles.primary} mt-4`}>
              Add an add-on
            </Link>
          </div>
        </section>
      )}
      {history.length > 0 && <ContinueWatching entries={history.slice(0, 12)} />}
      {watchlist.length > 0 && (
        <PosterRow
          row={{ id: "watchlist", title: "Watch list", items: watchlist.slice(0, 20).map((entry) => entry.media) }}
        />
      )}
      {isClient && <ForYou tmdbKey={tmdbKey} />}
      {catalog.error && (
        <div className="gutter">
          <ErrorNotice title="Titles could not be loaded" error={catalog.error} onRetry={catalog.retry} />
        </div>
      )}
      {catalog.data?.map((row, index) => <PosterRow key={row.id} row={row} large={index === 0} />)}
      {!catalog.data && !catalog.error && (
        <>
          <PosterRowSkeleton large />
          <PosterRowSkeleton />
        </>
      )}
    </>
  );
}

function progressLabel(entry: HistoryEntry): string {
  if (entry.durationSeconds > 0 && entry.positionSeconds > 0) {
    const left = entry.durationSeconds - entry.positionSeconds;
    return left < entry.durationSeconds * 0.05 ? "Watched" : `${formatTime(left)} left`;
  }
  return entry.openedIn ? `Opened in ${entry.openedIn}` : "Started";
}

function ContinueWatching({ entries }: { entries: HistoryEntry[] }) {
  return (
    <section aria-label="Recently watched" className="mb-8">
      <h2 className="gutter mb-3 font-display text-[23px] leading-tight">Recently watched</h2>
      <ul className="gutter no-scrollbar flex snap-x scroll-px-4 gap-3 overflow-x-auto">
        {entries.map((entry) => {
          const { media, episode } = entry;
          const href = titleHref(media, episode);
          const progress = entry.durationSeconds ? (entry.positionSeconds / entry.durationSeconds) * 100 : 0;
          return (
            <li key={entry.videoId} className="relative w-72 shrink-0 snap-start rounded-xl bg-panel">
              <Link href={href} prefetch={false} className="flex items-center gap-3 p-2 pr-11 active:opacity-70">
                <Poster src={media.poster} title="" className="w-14 shrink-0 rounded-lg" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-semibold">{media.title}</p>
                  {episode && (
                    <p className="truncate text-[13px] text-dim">
                      {episodeCode(episode)} {episode.title}
                    </p>
                  )}
                  <p className="text-[13px] text-dim tabular-nums">{progressLabel(entry)}</p>
                  {progress > 0 && (
                    <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-line">
                      <div className="h-full bg-lamp" style={{ width: `${Math.min(progress, 100)}%` }} />
                    </div>
                  )}
                </div>
              </Link>
              <button
                type="button"
                aria-label={`Remove ${media.title} from recently watched`}
                onClick={() => removeHistory(entry.videoId)}
                className="absolute top-0 right-0 grid size-11 place-items-center text-dim"
              >
                <Icon name="close" width={16} height={16} />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
