"use client";

import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import {
  addMagnet,
  addTorrentFile,
  type DeviceTorrent,
  prioritise,
  removeTorrent,
  resumeAll,
  streamUrl,
  unsupportedReason,
  useDeviceTorrents,
  type VideoFile,
} from "@/lib/device-torrents";
import { AppError } from "@/lib/errors";
import { formatBytes } from "@/lib/format";
import { useIsClient } from "@/lib/use-client";
import { isPlayable, timeLeft } from "@/lib/web-torrent-link";
import { Icon } from "./icons";
import { Player } from "./player";
import { Button, Notice, PageHeader } from "./ui";

interface Playing {
  hash: string;
  path: string;
  name: string;
  src: string;
}

const message = (error: unknown) => (error instanceof AppError ? error.message : "Something went wrong. Try again.");

export function LibraryView() {
  const isClient = useIsClient();
  return (
    <>
      <PageHeader title="My videos" />
      <div className="gutter">{isClient && <Library />}</div>
    </>
  );
}

function Library() {
  const [unsupported] = useState(unsupportedReason);
  if (unsupported) return <Notice title="My videos doesn’t work here">{unsupported}</Notice>;
  return <Downloads />;
}

function Downloads() {
  const torrents = useDeviceTorrents();
  const [playing, setPlaying] = useState<Playing>();
  const [error, setError] = useState<string>();
  const current = torrents.some((torrent) => torrent.hash === playing?.hash) ? playing : undefined;

  useEffect(() => {
    resumeAll().catch((reason: unknown) => setError(message(reason)));
  }, []);

  const play = (torrent: DeviceTorrent, file: VideoFile) => {
    const src = streamUrl(torrent.hash, file.path);
    if (!src) return;
    prioritise(torrent.hash, file.path);
    setPlaying({ hash: torrent.hash, path: file.path, name: file.name, src });
    window.scrollTo({ top: 0 });
  };

  return (
    <div className="space-y-6">
      {current && <NowPlaying key={current.src} playing={current} onClose={() => setPlaying(undefined)} />}
      <AddForm />
      {error && (
        <p role="alert" className="text-[15px] text-bad">
          {error}
        </p>
      )}
      {torrents.length ? (
        <ul className="space-y-3">
          {torrents.map((torrent) => (
            <TorrentCard key={torrent.hash} torrent={torrent} onPlay={(file) => play(torrent, file)} />
          ))}
        </ul>
      ) : (
        <Notice title="No videos on this device">
          Add a torrent of a video you own. It downloads to this device and is deleted 12 hours after you add it.
        </Notice>
      )}
      <p className="text-[13px] leading-relaxed text-dim">
        Keep Dorado open while a video downloads. Your device also shares pieces with others who are downloading the same torrent.
      </p>
    </div>
  );
}

function AddForm() {
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const picker = useRef<HTMLInputElement>(null);

  const run = async (add: () => Promise<void>) => {
    setBusy(true);
    setError(undefined);
    try {
      await add();
      setLink("");
    } catch (reason) {
      setError(message(reason));
    } finally {
      setBusy(false);
    }
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(() => addMagnet(link));
  };

  return (
    <form onSubmit={submit}>
      <label htmlFor="magnet" className="mb-2 block text-[15px] font-semibold">
        Magnet link
      </label>
      <div className="flex gap-2">
        <input
          id="magnet"
          value={link}
          onChange={(event) => setLink(event.target.value)}
          placeholder="magnet:?xt=…"
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          className="min-h-11 min-w-0 flex-1 rounded-xl bg-panel px-3 placeholder:text-dim"
        />
        <Button type="submit" variant="primary" disabled={busy || !link.trim()}>
          Add
        </Button>
      </div>
      <input
        ref={picker}
        type="file"
        aria-label="Torrent file"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void run(() => addTorrentFile(file));
        }}
      />
      <Button className="mt-2" disabled={busy} onClick={() => picker.current?.click()}>
        Open a .torrent file
      </Button>
      {error && (
        <p role="alert" className="mt-3 text-[15px] leading-relaxed text-bad">
          {error}
        </p>
      )}
    </form>
  );
}

function status(torrent: DeviceTorrent): string {
  if (torrent.error) return torrent.error;
  if (torrent.progress >= 1) return "On this device";
  const peers = `${torrent.peers} ${torrent.peers === 1 ? "source" : "sources"}`;
  if (!torrent.peers) return torrent.progress ? `${(torrent.progress * 100).toFixed(2)}% · looking for sources` : "Looking for sources";
  return `${(torrent.progress * 100).toFixed(2)}% · ${formatBytes(torrent.speed)}/s · ${peers}`;
}

function TorrentCard({ torrent, onPlay }: { torrent: DeviceTorrent; onPlay: (file: VideoFile) => void }) {
  const [confirming, setConfirming] = useState(false);
  const [failed, setFailed] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (!confirming) return;
    const timer = setTimeout(() => setConfirming(false), 4000);
    return () => clearTimeout(timer);
  }, [confirming]);

  return (
    <li className="rounded-2xl bg-panel p-4">
      <h2 className="font-semibold [overflow-wrap:anywhere]">{torrent.name}</h2>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-raised" aria-hidden>
        <div className="h-full bg-lamp" style={{ width: `${torrent.progress * 100}%` }} />
      </div>
      <p className={`mt-2 text-[13px] tabular-nums ${torrent.error ? "text-bad" : "text-dim"}`}>{status(torrent)}</p>
      <p className="text-[13px] text-dim tabular-nums">Deleted in {timeLeft(torrent.expiresAt, now)}</p>
      <ul className="mt-2">
        {torrent.files.map((file) => (
          <li key={file.path} className="flex min-h-14 items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[15px] leading-snug [overflow-wrap:anywhere]">{file.name}</p>
              <p className="text-[13px] text-dim tabular-nums">
                {formatBytes(file.size)}
                {!isPlayable(file.name) && " · iPhone can’t play this format"}
              </p>
            </div>
            <Button variant="primary" className="shrink-0" onClick={() => onPlay(file)}>
              <Icon name="play" width={18} height={18} />
              Play
            </Button>
          </li>
        ))}
      </ul>
      <Button
        className="mt-2"
        onClick={() => {
          if (!confirming) return setConfirming(true);
          removeTorrent(torrent.hash).catch(() => setFailed(true));
        }}
      >
        {confirming ? "Tap again to delete" : "Delete now"}
      </Button>
      {failed && (
        <p role="alert" className="mt-2 text-[13px] text-bad">
          It could not be deleted. Close Dorado, open it and try again.
        </p>
      )}
    </li>
  );
}

function NowPlaying({ playing, onClose }: { playing: Playing; onClose: () => void }) {
  const [failed, setFailed] = useState(false);
  const onProgress = useCallback(() => {}, []);
  const onError = useCallback(() => setFailed(true), []);
  return (
    <section aria-label="Now playing">
      {failed ? (
        <div role="alert">
          <Notice title="This video could not be played">
            If it is still downloading, wait for more of it to arrive. Otherwise the format isn’t supported: use an MP4 with H.264 or HEVC video.
          </Notice>
        </div>
      ) : (
        <Player src={playing.src} isHls={false} startAt={0} subtitle={null} onProgress={onProgress} onError={onError} />
      )}
      <div className="mt-2 flex items-center justify-between gap-3">
        <p className="min-w-0 truncate text-[15px]">{playing.name}</p>
        <Button className="shrink-0" onClick={onClose}>
          Close
        </Button>
      </div>
    </section>
  );
}
