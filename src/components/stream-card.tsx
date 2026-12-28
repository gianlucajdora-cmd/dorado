"use client";

import { useRouter } from "next/navigation";
import { useId } from "react";
import { formatBytes } from "@/lib/format";
import { recordHandoff, savePlayback } from "@/lib/storage";
import type { PlaybackSession } from "@/types/media";
import type { ParsedStream } from "@/types/stremio";
import { CopyButton, HandoffButtons } from "./handoff-buttons";
import { Icon } from "./icons";
import { Button, buttonStyles } from "./ui";

function Badge({ tone = "plain", children }: { tone?: "plain" | "good" | "warn"; children: string }) {
  const tones = {
    plain: "bg-raised text-text",
    good: "bg-good/15 text-good",
    warn: "bg-lamp/15 text-lamp",
  };
  return <span className={`rounded-md px-1.5 py-0.5 text-[12px] font-medium ${tones[tone]}`}>{children}</span>;
}

function Badges({ stream }: { stream: ParsedStream }) {
  const facts = [
    ...stream.hdr,
    stream.source,
    stream.videoCodec,
    ...stream.audioCodecs.slice(0, 2),
    stream.container?.toUpperCase(),
  ].filter((fact) => fact !== undefined);
  return (
    <div className="mt-2 flex flex-wrap gap-1.5">
      {stream.kind === "torrent" && <Badge tone="warn">Torrent, needs debrid</Badge>}
      {stream.kind === "external" && <Badge tone="warn">Opens another site</Badge>}
      {stream.kind === "http" && stream.playability === "likely" && <Badge tone="good">Plays here</Badge>}
      {stream.kind === "http" && stream.playability === "unlikely" && <Badge tone="warn">Needs a player app</Badge>}
      {stream.debrid && (
        <Badge tone={stream.debrid.cached ? "good" : "warn"}>
          {`${stream.debrid.service} ${stream.debrid.cached ? "ready" : "not cached"}`}
        </Badge>
      )}
      {facts.map((fact) => (
        <Badge key={fact}>{fact}</Badge>
      ))}
    </div>
  );
}

interface Props {
  session: PlaybackSession;
  open: boolean;
  onToggle: () => void;
}

export function StreamCard({ session, open, onToggle }: Props) {
  const { stream } = session;
  const panelId = useId();
  const meta = [
    stream.sizeBytes !== undefined && formatBytes(stream.sizeBytes),
    stream.seeders !== undefined && `${stream.seeders} seeders`,
    stream.tracker ?? stream.provider,
    stream.languages,
  ].filter(Boolean);

  return (
    <li className="rounded-2xl bg-panel">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={onToggle}
        className="flex w-full gap-3 p-4 text-left"
      >
        <span className="w-14 shrink-0 text-[17px] leading-tight font-bold tabular-nums">
          {stream.resolution === "Unknown" ? "—" : stream.resolution}
        </span>
        <span className="min-w-0 flex-1">
          <span className={`text-[14px] leading-snug [overflow-wrap:anywhere] ${open ? "" : "line-clamp-2"}`}>
            {stream.releaseName}
          </span>
          <span className="mt-1 block text-[13px] text-dim tabular-nums">{meta.join(" · ")}</span>
          <Badges stream={stream} />
        </span>
        <Icon
          name="chevron"
          width={18}
          height={18}
          className={`mt-0.5 shrink-0 text-dim transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>
      <div id={panelId} hidden={!open} className="px-4 pb-4">
        {open && <Actions session={session} />}
      </div>
    </li>
  );
}

function Actions({ session }: { session: PlaybackSession }) {
  const router = useRouter();
  const { stream } = session;

  if (stream.kind === "torrent") {
    return (
      <>
        <p className="mb-3 text-[14px] leading-relaxed text-dim">
          A browser cannot play a torrent. Use an add-on link configured with a debrid service, or open the magnet link
          in a torrent app.
        </p>
        <div className="grid grid-cols-2 gap-2">
          <a href={stream.url} className={buttonStyles.secondary}>
            <Icon name="open" width={18} height={18} />
            Open magnet
          </a>
          <CopyButton text={stream.url} label="Copy magnet" />
        </div>
      </>
    );
  }
  if (stream.kind === "external") {
    return (
      <a
        href={stream.url}
        target="_blank"
        rel="noreferrer"
        onClick={() => recordHandoff(session, "another site")}
        className={`${buttonStyles.primary} w-full`}
      >
        <Icon name="open" width={18} height={18} />
        Open site
      </a>
    );
  }

  const playHere = (
    <Button
      variant={stream.playability === "unlikely" ? "secondary" : "primary"}
      className="w-full"
      onClick={() => {
        savePlayback(session);
        router.push("/watch");
      }}
    >
      <Icon name="play" width={18} height={18} />
      {stream.playability === "unlikely" ? "Try to play here anyway" : "Play here"}
    </Button>
  );
  return (
    <div className="space-y-2">
      {stream.debrid && !stream.debrid.cached && (
        <p className="text-[14px] text-dim">
          {stream.debrid.service} has to download this first, so it may not start straight away.
        </p>
      )}
      {stream.playability === "unlikely" ? (
        <>
          <p className="text-[14px] text-dim">{stream.playabilityReason} Open it in a player app instead.</p>
          <HandoffButtons session={session} highlight />
          {playHere}
        </>
      ) : (
        <>
          {playHere}
          <HandoffButtons session={session} />
        </>
      )}
    </div>
  );
}
