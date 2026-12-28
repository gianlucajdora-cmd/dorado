"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { fetchSubtitles, loadSubtitle } from "@/lib/api-client";
import { useSettings } from "@/lib/storage";
import { decodeSubtitle, languageName, toWebVtt } from "@/lib/subtitles";
import { useAsync } from "@/lib/use-async";
import type { PlaybackSession } from "@/types/media";
import type { StremioSubtitle } from "@/types/stremio";
import { Icon } from "./icons";
import type { SubtitleTrack } from "./player";

/** One title can have hundreds of files. These are the most useful few for each language. */
const PER_LANGUAGE = 5;
const LOCAL = "local";

interface Option {
  key: string;
  label: string;
  subtitle: StremioSubtitle;
}

function toOptions(subtitles: StremioSubtitle[]): Option[] {
  const counts = new Map<string, number>();
  const seen = new Set<string>();
  const options: Option[] = [];
  for (const subtitle of subtitles) {
    const count = (counts.get(subtitle.lang) ?? 0) + 1;
    if (seen.has(subtitle.url) || count > PER_LANGUAGE) continue;
    seen.add(subtitle.url);
    counts.set(subtitle.lang, count);
    const name = languageName(subtitle.lang);
    options.push({ key: subtitle.url, label: count > 1 ? `${name} ${count}` : name, subtitle });
  }
  return options.sort((a, b) => a.label.localeCompare(b.label, "en-GB", { numeric: true }));
}

interface Props {
  session: PlaybackSession;
  /** `source` is the original file, for apps that load subtitles themselves. */
  onChange: (track: SubtitleTrack | null, source?: StremioSubtitle) => void;
}

export function SubtitlePicker({ session, onChange }: Props) {
  const { addon, findSubtitles } = useSettings();
  const found = useAsync(`${session.videoId}|${findSubtitles}`, () =>
    fetchSubtitles(session.media.type, session.videoId, addon, findSubtitles),
  );
  const options = useMemo(
    () => toOptions([...session.addonSubtitles, ...(found.data ?? [])]),
    [session.addonSubtitles, found.data],
  );
  const [value, setValue] = useState("");
  const [localFile, setLocalFile] = useState<{ name: string; url: string }>();
  const [message, setMessage] = useState("");
  const loaded = useRef<string>(undefined);

  /** Keeps one downloaded file in memory at a time. */
  function keep(src?: string) {
    if (loaded.current) URL.revokeObjectURL(loaded.current);
    loaded.current = src;
  }
  useEffect(() => () => keep(), []);

  useEffect(() => () => void (localFile && URL.revokeObjectURL(localFile.url)), [localFile]);

  async function choose(key: string) {
    setValue(key);
    setMessage("");
    if (key === LOCAL && localFile) return onChange({ src: localFile.url, label: localFile.name, lang: "und" });
    const option = options.find((item) => item.key === key);
    if (!option) return onChange(null);
    const src = await loadSubtitle(option.subtitle);
    if (!src) {
      setValue("");
      setMessage("That subtitle file could not be loaded. Try another one.");
      return onChange(null);
    }
    keep(src);
    onChange({ src, label: option.label, lang: option.subtitle.lang }, option.subtitle);
  }

  async function openFile(file: File | undefined) {
    if (!file) return;
    try {
      const vtt = toWebVtt(decodeSubtitle(new Uint8Array(await file.arrayBuffer())));
      const url = URL.createObjectURL(new Blob([vtt], { type: "text/vtt" }));
      setLocalFile({ name: file.name, url });
      setValue(LOCAL);
      setMessage("");
      onChange({ src: url, label: file.name, lang: "und" });
    } catch {
      setMessage("That file is not an SRT or WebVTT subtitle file.");
    }
  }

  return (
    <section aria-label="Subtitles">
      <h2 className="mb-2 text-[15px] font-semibold">Subtitles</h2>
      <div className="flex gap-2">
        <label className="relative flex min-w-0 flex-1 items-center">
          <span className="sr-only">Subtitle track</span>
          <select
            value={value}
            onChange={(event) => void choose(event.target.value)}
            className="min-h-11 w-full appearance-none truncate rounded-xl bg-raised pr-10 pl-4"
          >
            <option value="">{found.loading ? "Off (looking for more)" : options.length ? "Off" : "Off, none found"}</option>
            {localFile && <option value={LOCAL}>{localFile.name}</option>}
            {options.map((option) => (
              <option key={option.key} value={option.key}>
                {option.label}
              </option>
            ))}
          </select>
          <Icon name="chevron" width={18} height={18} className="pointer-events-none absolute right-3" />
        </label>
        <label className="inline-flex min-h-11 cursor-pointer items-center rounded-xl bg-raised px-4 text-[15px] font-semibold focus-within:ring-2 focus-within:ring-lamp">
          Load file
          <input
            type="file"
            accept=".srt,.vtt,text/vtt,application/x-subrip"
            className="sr-only"
            onChange={(event) => {
              void openFile(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
        </label>
      </div>
      <p aria-live="polite" className="mt-2 text-[14px] text-bad empty:hidden">
        {message}
      </p>
    </section>
  );
}
