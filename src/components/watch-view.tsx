"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { episodeCode, formatBytes } from "@/lib/format";
import { findHistory, loadPlayback, saveHistory } from "@/lib/storage";
import { useIsClient } from "@/lib/use-client";
import type { PlaybackSession } from "@/types/media";
import type { StremioSubtitle } from "@/types/stremio";
import { HandoffButtons } from "./handoff-buttons";
import { Player, type SubtitleTrack } from "./player";
import { SubtitlePicker } from "./subtitle-picker";
import { BackButton, buttonStyles, Notice } from "./ui";

export function WatchView() {
  const isClient = useIsClient();
  return isClient ? <LoadedView /> : <div className="aspect-video bg-black" />;
}

function LoadedView() {
  const [session] = useState(loadPlayback);
  if (session) return <Session session={session} />;
  return (
    <div className="gutter pt-[calc(1.25rem+env(safe-area-inset-top))]">
      <Notice title="Nothing is playing">
        <p>Choose a stream from a title page first.</p>
        <Link href="/" className={`${buttonStyles.primary} mt-3`}>
          Browse titles
        </Link>
      </Notice>
    </div>
  );
}

function Session({ session }: { session: PlaybackSession }) {
  const { stream, media, episode, videoId } = session;
  const [startAt] = useState(() => findHistory(videoId)?.positionSeconds ?? 0);
  const [track, setTrack] = useState<SubtitleTrack | null>(null);
  const [subtitle, setSubtitle] = useState<StremioSubtitle>();
  const [failed, setFailed] = useState(false);
  // An https page may not load http video, whatever the format.
  const [insecure] = useState(() => window.location.protocol === "https:" && stream.url.startsWith("http:"));

  const onProgress = useCallback(
    (positionSeconds: number, durationSeconds: number) =>
      saveHistory({ videoId, media, episode, positionSeconds, durationSeconds }),
    [videoId, media, episode],
  );
  const onError = useCallback(() => setFailed(true), []);
  const onSubtitle = useCallback((next: SubtitleTrack | null, source?: StremioSubtitle) => {
    setTrack(next);
    setSubtitle(source);
  }, []);
  const facts = [stream.resolution !== "Unknown" && stream.resolution, stream.videoCodec, stream.sizeBytes && formatBytes(stream.sizeBytes)];

  return (
    <div className="pt-[env(safe-area-inset-top)]">
      <div className="flex items-center gap-1 px-2 py-1">
        <BackButton />
        <div className="min-w-0">
          <h1 className="truncate text-[16px] font-semibold">{media.title}</h1>
          {episode && (
            <p className="truncate text-[13px] text-dim">
              {episodeCode(episode)} {episode.title}
            </p>
          )}
        </div>
      </div>
      {!failed && !insecure && (
        <Player
          src={stream.url}
          isHls={stream.container === "m3u8"}
          startAt={startAt}
          subtitle={track}
          onProgress={onProgress}
          onError={onError}
        />
      )}
      <div className="gutter mt-4 space-y-6">
        {(failed || insecure) && (
          <div role="alert">
            <Notice title={failed ? "This browser could not play the file" : "This stream needs a player app"}>
              {failed
                ? "The format may not be supported here, or the link may have expired. A player app usually handles formats a browser cannot."
                : "It is served over http, which browsers block inside a secure page."}
            </Notice>
          </div>
        )}
        {!failed && !insecure && <SubtitlePicker session={session} onChange={onSubtitle} />}
        <section aria-label="Open in another app">
          <h2 className="mb-2 text-[15px] font-semibold">Open in another app</h2>
          <HandoffButtons session={session} subtitle={subtitle} highlight={failed || insecure} />
          <p className="mt-2 text-[13px] text-dim">The app has to be installed already. If nothing opens, copy the URL into it.</p>
        </section>
        <section aria-label="File" className="text-[13px] text-dim">
          <p className="[overflow-wrap:anywhere]">{stream.releaseName}</p>
          <p className="mt-1 tabular-nums">{facts.filter(Boolean).join(" · ")}</p>
        </section>
      </div>
    </div>
  );
}
