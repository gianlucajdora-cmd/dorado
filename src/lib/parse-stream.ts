import type {
  AudioCodec,
  Container,
  ParsedStream,
  Playability,
  Resolution,
  StremioStream,
  VideoCodec,
} from "@/types/stremio";

const RESOLUTIONS: [Resolution, RegExp][] = [
  ["4K", /\b(?:2160p|4k|uhd)\b/i],
  ["1440p", /\b1440p\b/i],
  ["1080p", /\b1080[pi]\b/i],
  ["720p", /\b720p\b/i],
  ["480p", /\b(?:480p|576p|360p|sd)\b/i],
];

const VIDEO_CODECS: [VideoCodec, RegExp][] = [
  ["HEVC", /\b(?:hevc|[xh][ .]?265)\b/i],
  ["AV1", /\bav1\b/i],
  ["VP9", /\bvp9\b/i],
  ["H.264", /\b(?:avc|[xh][ .]?264)\b/i],
  ["XviD", /\b(?:xvid|divx)\b/i],
];

// Codec names are often glued to a channel count, as in "DDP5.1", so there is no trailing \b.
const AUDIO_CODECS: [AudioCodec, RegExp][] = [
  ["Atmos", /\batmos\b/i],
  ["TrueHD", /\btrue-?hd/i],
  ["DTS-HD", /\bdts[-. ]?(?:hd|x\b|ma\b)/i],
  ["DTS", /\bdts(?![-. ]?(?:hd|x\b|ma\b))/i],
  ["DD+", /\b(?:ddp|dd\+|e-?ac-?3)/i],
  ["DD", /\b(?:dd(?=[ .]?\d)|(?<!\be-?)ac-?3)/i],
  ["AAC", /\baac/i],
  ["FLAC", /\bflac/i],
  ["Opus", /\bopus\b/i],
  ["MP3", /\bmp3\b/i],
];

const SOURCES: [string, RegExp][] = [
  ["Remux", /\bremux\b/i],
  ["BluRay", /\b(?:blu-?ray|bd-?rip|br-?rip)\b/i],
  ["WEB-DL", /\bweb[-. ]?dl\b/i],
  ["WEBRip", /\bweb-?rip\b/i],
  ["WEB", /\bweb\b/i],
  ["HDTV", /\bhdtv\b/i],
  ["DVD", /\bdvd(?:rip)?\b/i],
  ["CAM", /\b(?:cam(?:rip)?|hdcam|telesync|hdts)\b/i],
];

const HDR: [string, RegExp][] = [
  ["DV", /\b(?:dv|dovi|dolby[ .]?vision)\b/i],
  ["HDR10+", /\bhdr10(?:\+|plus\b)/i],
  ["HDR", /\bhdr(?:10)?(?!\+|plus|\w)/i],
];

const CONTAINER = /\.(mkv|mp4|m4v|mov|webm|avi|ts|m3u8)(?=$|[?#\s])/i;
const SIZE = /(\d+(?:[.,]\d+)?)\s*(TB|GB|MB)\b/i;
const SIZE_FACTOR: Record<string, number> = { MB: 1024 ** 2, GB: 1024 ** 3, TB: 1024 ** 4 };

const UNPLAYABLE_CONTAINERS: Container[] = ["mkv", "avi", "ts"];
const UNPLAYABLE_AUDIO: AudioCodec[] = ["TrueHD", "DTS-HD", "DTS"];

function first<T>(table: [T, RegExp][], text: string): T | undefined {
  return table.find(([, pattern]) => pattern.test(text))?.[0];
}

function all<T>(table: [T, RegExp][], text: string): T[] {
  return table.filter(([, pattern]) => pattern.test(text)).map(([label]) => label);
}

function parseSize(text: string): number | undefined {
  const match = SIZE.exec(text);
  if (!match) return undefined;
  return Math.round(Number(match[1]!.replace(",", ".")) * SIZE_FACTOR[match[2]!.toUpperCase()]!);
}

function findContainer(...texts: (string | undefined)[]): Container | undefined {
  for (const text of texts) {
    const match = text && CONTAINER.exec(text);
    if (match) return match[1]!.toLowerCase() as Container;
  }
  return undefined;
}

function urlPath(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    return decodeURIComponent(new URL(url).pathname);
  } catch {
    return undefined;
  }
}

/** `[RD+] Name` means cached on Real-Debrid. `[RD download]` means it has to be fetched first. */
function parseDebrid(name: string): ParsedStream["debrid"] {
  const match = /\[([A-Za-z]{2,12})(\+|\s+download)\]/.exec(name);
  return match ? { service: match[1]!, cached: match[2] === "+" } : undefined;
}

function judge(stream: {
  container?: Container;
  videoCodec?: VideoCodec;
  audioCodecs: AudioCodec[];
  needsHeaders: boolean;
  notWebReady: boolean;
}): { playability: Playability; playabilityReason?: string } {
  const no = (playabilityReason: string) => ({ playability: "unlikely" as const, playabilityReason });
  if (stream.needsHeaders) return no("This host needs request headers a browser cannot send.");
  if (stream.container && UNPLAYABLE_CONTAINERS.includes(stream.container)) {
    return no(`Safari cannot open ${stream.container.toUpperCase()} files.`);
  }
  if (stream.videoCodec === "XviD") return no("Safari cannot decode XviD video.");
  const audio = stream.audioCodecs.find((codec) => UNPLAYABLE_AUDIO.includes(codec));
  if (audio) return no(`Safari cannot decode ${audio} audio.`);
  if (stream.container === "m3u8") return { playability: "likely" };
  if (stream.container && !stream.notWebReady && stream.videoCodec !== "AV1" && stream.container !== "webm") {
    return { playability: "likely" };
  }
  return { playability: "unknown" };
}

function magnet(stream: StremioStream, label: string): string {
  const trackers = (stream.sources ?? [])
    .filter((source) => source.startsWith("tracker:"))
    .map((source) => `&tr=${encodeURIComponent(source.slice("tracker:".length))}`)
    .join("");
  return `magnet:?xt=urn:btih:${stream.infoHash}&dn=${encodeURIComponent(label)}${trackers}`;
}

function isHttpUrl(value: unknown): value is string {
  return typeof value === "string" && /^https?:\/\//i.test(value);
}

export function parseStream(stream: StremioStream, index: number): ParsedStream | null {
  const name = stream.name ?? "";
  const details = stream.description ?? stream.title ?? "";
  const filename = stream.behaviorHints?.filename;
  const lines = details.split("\n").map((line) => line.trim());
  const releaseName = lines.find(Boolean) ?? filename ?? (name.replace(/\s*\n\s*/g, " ") || "Untitled stream");

  let kind: ParsedStream["kind"];
  let url: string;
  if (typeof stream.url === "string" && stream.url.startsWith("magnet:")) {
    kind = "torrent";
    url = stream.url;
  } else if (isHttpUrl(stream.url)) {
    kind = "http";
    url = stream.url;
  } else if (typeof stream.infoHash === "string" && /^[a-z\d]{32,40}$/i.test(stream.infoHash)) {
    kind = "torrent";
    url = magnet(stream, releaseName);
  } else if (stream.ytId) {
    kind = "external";
    url = `https://www.youtube.com/watch?v=${encodeURIComponent(stream.ytId)}`;
  } else if (isHttpUrl(stream.externalUrl)) {
    kind = "external";
    url = stream.externalUrl;
  } else {
    // Archives, Usenet and stremio:// links have no browser or player equivalent.
    return null;
  }

  const text = [name, details, filename].filter(Boolean).join("\n");
  const audioCodecs = all(AUDIO_CODECS, text);
  const videoCodec = first(VIDEO_CODECS, text);
  const container = findContainer(filename, ...lines, kind === "http" ? urlPath(url) : undefined);
  const seeders = /👤\s*(\d+)/u.exec(details)?.[1];
  const tracker = /⚙️?\s*([^\n]+)/u.exec(details)?.[1]?.trim();
  const languages = lines.slice(1).find((line) => /[\u{1F1E6}-\u{1F1FF}]{2}|multi audio|dual audio/iu.test(line));

  return {
    id: `${index}-${stream.infoHash ?? kind}`,
    kind,
    url,
    infoHash: stream.infoHash,
    provider: (name.split("\n")[0] ?? "").replace(/\[[^\]]*\]\s*/g, "").trim() || "Add-on",
    releaseName,
    filename,
    resolution: first(RESOLUTIONS, name) ?? first(RESOLUTIONS, text) ?? "Unknown",
    hdr: all(HDR, text),
    source: first(SOURCES, text),
    videoCodec,
    audioCodecs,
    container,
    sizeBytes: stream.behaviorHints?.videoSize ?? parseSize(details) ?? parseSize(name),
    seeders: seeders ? Number(seeders) : undefined,
    tracker,
    languages,
    debrid: parseDebrid(name),
    ...(kind === "http"
      ? judge({
          container,
          videoCodec,
          audioCodecs,
          needsHeaders: Boolean(stream.behaviorHints?.proxyHeaders?.request),
          notWebReady: Boolean(stream.behaviorHints?.notWebReady),
        })
      : { playability: "unlikely" as const }),
    subtitles: (stream.subtitles ?? []).filter((subtitle) => isHttpUrl(subtitle?.url)),
  };
}

export function parseStreams(data: unknown): ParsedStream[] {
  const streams = (data as { streams?: unknown } | null)?.streams;
  if (!Array.isArray(streams)) return [];
  return streams
    .map((stream, index) => (stream && typeof stream === "object" ? parseStream(stream as StremioStream, index) : null))
    .filter((stream) => stream !== null);
}
