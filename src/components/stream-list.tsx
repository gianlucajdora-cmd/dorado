"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { fetchStreams } from "@/lib/api-client";
import { useSettings } from "@/lib/storage";
import { useAsync } from "@/lib/use-async";
import type { Episode, MediaDetail, PlaybackSession } from "@/types/media";
import type { ParsedStream, Resolution } from "@/types/stremio";
import { StreamCard } from "./stream-card";
import { buttonStyles, ErrorNotice, Notice } from "./ui";

type Filter = "all" | "safari" | Resolution;

const RESOLUTION_FILTERS: Resolution[] = ["4K", "1440p", "1080p", "720p", "480p"];
const PAGE_SIZE = 30;

function matches(stream: ParsedStream, filter: Filter): boolean {
  if (filter === "all") return true;
  return filter === "safari" ? stream.playability === "likely" : stream.resolution === filter;
}

export function StreamList({ media, imdbId, episode }: { media: MediaDetail; imdbId: string; episode?: Episode }) {
  const { addon } = useSettings();
  const videoId = episode ? `${imdbId}:${episode.season}:${episode.episode}` : imdbId;
  const supported = addon && (!addon.types.length || addon.types.includes(media.type));
  const streams = useAsync(supported ? `${addon.baseUrl}|${media.type}|${videoId}` : null, (signal) =>
    fetchStreams(addon!.baseUrl, media.type, videoId, signal),
  );
  const [filter, setFilter] = useState<Filter>("all");
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [openId, setOpenId] = useState<string>();

  const filters = useMemo<Filter[]>(() => {
    const present = streams.data ?? [];
    const candidates: Filter[] = ["safari", ...RESOLUTION_FILTERS];
    return ["all", ...candidates.filter((item) => present.some((stream) => matches(stream, item)))];
  }, [streams.data]);

  if (!addon) {
    return (
      <Notice title="Add an add-on to see streams">
        <p>Paste its manifest link in Settings and come back to this page.</p>
        <Link href="/settings" className={`${buttonStyles.primary} mt-3`}>
          Open Settings
        </Link>
      </Notice>
    );
  }
  if (!supported) {
    return <Notice title={`${addon.name} has no streams for ${media.type === "movie" ? "movies" : "series"}`} />;
  }
  if (streams.error) {
    return <ErrorNotice title="Streams could not be loaded" error={streams.error} onRetry={streams.retry} />;
  }
  if (!streams.data) {
    return (
      <div role="status">
        <p className="mb-3 text-[15px] text-dim">Asking {addon.name} for streams. This can take up to 15 seconds.</p>
        <div className="space-y-2" aria-hidden>
          {[0, 1, 2, 3].map((index) => (
            <div key={index} className="skeleton h-24 rounded-2xl" />
          ))}
        </div>
      </div>
    );
  }
  if (!streams.data.length) {
    return (
      <Notice title="No streams found">{addon.name} has nothing for this one. New releases can take a while to appear.</Notice>
    );
  }

  const visible = streams.data.filter((stream) => matches(stream, filter));
  const onlyTorrents = streams.data.every((stream) => stream.kind === "torrent");
  const session = (stream: ParsedStream): PlaybackSession => ({
    stream,
    addonSubtitles: stream.subtitles,
    videoId,
    imdbId,
    media: { id: media.id, type: media.type, title: media.title, poster: media.poster },
    episode: episode && { season: episode.season, episode: episode.episode, title: episode.title },
  });

  return (
    <section aria-label="Streams">
      <h2 className="mb-3 font-display text-[23px] leading-tight">Streams</h2>
      {onlyTorrents && (
        <div className="mb-3">
          <Notice title="These are torrents, not direct links">
            A browser cannot play them. Add your debrid service on the add-on&apos;s configure page, then paste the new
            link in Settings. You can also open them in a torrent app.
          </Notice>
        </div>
      )}
      <div className="no-scrollbar -mx-4 mb-3 flex gap-2 overflow-x-auto px-4" role="group" aria-label="Filter streams">
        {filters.map((item) => (
          <button
            key={item}
            type="button"
            aria-pressed={filter === item}
            onClick={() => {
              setFilter(item);
              setLimit(PAGE_SIZE);
            }}
            className="min-h-10 shrink-0 rounded-full bg-panel px-4 text-[14px] font-medium aria-pressed:bg-text aria-pressed:text-ink"
          >
            {item === "all" ? `All ${streams.data!.length}` : item === "safari" ? "Plays here" : item}
          </button>
        ))}
      </div>
      <ul className="space-y-2">
        {visible.slice(0, limit).map((stream) => (
          <StreamCard
            key={stream.id}
            session={session(stream)}
            open={openId === stream.id}
            onToggle={() => setOpenId(openId === stream.id ? undefined : stream.id)}
          />
        ))}
      </ul>
      {visible.length > limit && (
        <button type="button" onClick={() => setLimit(limit + PAGE_SIZE)} className={`${buttonStyles.secondary} mt-3 w-full`}>
          Show {Math.min(PAGE_SIZE, visible.length - limit)} more
        </button>
      )}
    </section>
  );
}
