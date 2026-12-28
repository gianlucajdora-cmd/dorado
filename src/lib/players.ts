import type { StremioSubtitle } from "@/types/stremio";

export type PlayerId = "vlc" | "infuse" | "outplayer" | "mpv";
export type Platform = "ios" | "android" | "desktop";

export const PLAYER_NAMES: Record<PlayerId, string> = {
  vlc: "VLC",
  infuse: "Infuse",
  outplayer: "Outplayer",
  mpv: "mpv",
};

/** mpv has no iPhone app that answers mpv://, so it is only offered on computers. */
const PLAYERS_BY_PLATFORM: Record<Platform, PlayerId[]> = {
  ios: ["vlc", "infuse", "outplayer"],
  android: ["vlc", "mpv"],
  desktop: ["vlc", "infuse", "mpv"],
};

export function detectPlatform(): Platform {
  if (typeof navigator === "undefined") return "ios";
  if (/iPhone|iPad|iPod/.test(navigator.userAgent)) return "ios";
  // iPadOS reports itself as a Mac.
  if (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) return "ios";
  return /Android/.test(navigator.userAgent) ? "android" : "desktop";
}

export function playersFor(platform: Platform): PlayerId[] {
  return PLAYERS_BY_PLATFORM[platform];
}

export function playerLink(
  player: PlayerId,
  platform: Platform,
  streamUrl: string,
  subtitle?: StremioSubtitle,
): string {
  const encoded = encodeURIComponent(streamUrl);
  if (platform === "android") {
    const [scheme, rest] = streamUrl.split("://", 2);
    const app = player === "mpv" ? "is.xyz.mpv" : "org.videolan.vlc";
    return `intent://${rest}#Intent;scheme=${scheme};package=${app};type=video/*;end`;
  }
  switch (player) {
    case "vlc":
      return platform === "ios" ? `vlc-x-callback://x-callback-url/stream?url=${encoded}` : `vlc://${streamUrl}`;
    case "infuse":
      return `infuse://x-callback-url/play?url=${encoded}${subtitle ? `&sub=${encodeURIComponent(subtitle.url)}` : ""}`;
    case "outplayer":
      return streamUrl.replace(/^https?:\/\//i, "outplayer://");
    case "mpv":
      return `mpv://${streamUrl}`;
  }
}
