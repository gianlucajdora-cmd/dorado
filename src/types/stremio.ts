/** Types for the Stremio add-on protocol, as served by any compatible add-on. */

export type ContentType = "movie" | "series";

export interface ManifestResourceObject {
  name: string;
  types?: string[];
  idPrefixes?: string[];
}

/** Add-ons may list a resource by name or as an object with its own filters. */
export type ManifestResource = string | ManifestResourceObject;

export interface AddonManifest {
  id: string;
  name: string;
  version: string;
  description?: string;
  logo?: string;
  types: string[];
  resources: ManifestResource[];
  idPrefixes?: string[];
  behaviorHints?: {
    adult?: boolean;
    p2p?: boolean;
    configurable?: boolean;
    configurationRequired?: boolean;
  };
}

export interface StremioSubtitle {
  id?: string;
  url: string;
  lang: string;
}

export interface StreamBehaviorHints {
  notWebReady?: boolean;
  bingeGroup?: string;
  countryWhitelist?: string[];
  proxyHeaders?: { request?: Record<string, string>; response?: Record<string, string> };
  videoHash?: string;
  videoSize?: number;
  filename?: string;
}

/** A stream exactly as the add-on returns it. */
export interface StremioStream {
  name?: string;
  title?: string;
  description?: string;
  url?: string;
  infoHash?: string;
  fileIdx?: number;
  ytId?: string;
  externalUrl?: string;
  sources?: string[];
  subtitles?: StremioSubtitle[];
  behaviorHints?: StreamBehaviorHints;
}

export interface StreamsResponse {
  streams?: StremioStream[] | null;
}

/** What the app keeps after an add-on passes validation. */
export interface AddonSummary {
  baseUrl: string;
  name: string;
  version: string;
  description?: string;
  types: string[];
  idPrefixes: string[];
  supportsSubtitles: boolean;
}

export type Resolution = "4K" | "1440p" | "1080p" | "720p" | "480p" | "Unknown";
export type VideoCodec = "HEVC" | "H.264" | "AV1" | "VP9" | "XviD";
export type AudioCodec = "Atmos" | "TrueHD" | "DTS-HD" | "DTS" | "DD+" | "DD" | "AAC" | "FLAC" | "Opus" | "MP3";
export type Container = "mkv" | "mp4" | "m4v" | "mov" | "webm" | "avi" | "ts" | "m3u8";

/**
 * http:     direct URL, ready for the player or an external app
 * torrent:  only an infoHash, needs a debrid-configured add-on or torrent client
 * external: opens another site (`externalUrl` or a YouTube id)
 */
export type StreamKind = "http" | "torrent" | "external";

/**
 * likely:   container and codecs that iPhone Safari plays
 * unlikely: at least one thing Safari is known not to decode
 * unknown:  the add-on did not say enough to tell
 */
export type Playability = "likely" | "unlikely" | "unknown";

export interface ParsedStream {
  id: string;
  kind: StreamKind;
  /** Direct URL, YouTube/external page, or magnet link, depending on `kind`. */
  url: string;
  infoHash?: string;
  provider: string;
  releaseName: string;
  filename?: string;
  resolution: Resolution;
  hdr: string[];
  source?: string;
  videoCodec?: VideoCodec;
  audioCodecs: AudioCodec[];
  container?: Container;
  sizeBytes?: number;
  seeders?: number;
  tracker?: string;
  /** Languages or flags, as the add-on wrote them. */
  languages?: string;
  /** Debrid cache state when the add-on reports one. */
  debrid?: { service: string; cached: boolean };
  playability: Playability;
  playabilityReason?: string;
  subtitles: StremioSubtitle[];
}
