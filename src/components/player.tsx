"use client";

import "plyr/dist/plyr.css";
import type Plyr from "plyr";
import { useEffect, useRef } from "react";
import { plyrIcons } from "@/lib/browser";
import { usePlatform } from "@/lib/use-client";

export interface SubtitleTrack {
  src: string;
  label: string;
  lang: string;
}

interface Props {
  src: string;
  isHls: boolean;
  startAt: number;
  poster?: string;
  subtitle: SubtitleTrack | null;
  onProgress: (positionSeconds: number, durationSeconds: number) => void;
  onError: () => void;
}

const SAVE_EVERY_MS = 5000;

/**
 * iPhone and iPad use Safari's own controls, which bring AirPlay, Picture in
 * Picture and full-screen subtitles. Everything else gets Plyr.
 *
 * The <video> element is created by hand because Plyr rearranges the DOM around
 * it, which React must not own.
 */
export function Player({ src, isHls, startAt, poster, subtitle, onProgress, onError }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const plyrRef = useRef<Plyr>(null);
  const isApple = usePlatform() === "ios";
  const callbacks = useRef({ onProgress, onError });
  useEffect(() => {
    callbacks.current = { onProgress, onError };
  });

  useEffect(() => {
    const container = host.current;
    if (!container) return;
    let cancelled = false;
    let hls: import("hls.js").default | undefined;
    let lastSaved = 0;

    const video = document.createElement("video");
    video.controls = true;
    video.playsInline = true;
    video.preload = "metadata";
    video.setAttribute("x-webkit-airplay", "allow");
    video.className = "aspect-video w-full bg-black";
    if (poster) video.poster = poster;
    container.replaceChildren(video);
    videoRef.current = video;

    const save = () => {
      if (video.currentTime > 0 && Number.isFinite(video.duration)) {
        lastSaved = Date.now();
        callbacks.current.onProgress(video.currentTime, video.duration);
      }
    };
    video.addEventListener("timeupdate", () => {
      if (Date.now() - lastSaved > SAVE_EVERY_MS) save();
    });
    video.addEventListener("pause", save);
    video.addEventListener("error", () => {
      if (!cancelled) callbacks.current.onError();
    });
    video.addEventListener(
      "loadedmetadata",
      () => {
        if (startAt > 0 && startAt < video.duration * 0.95) video.currentTime = startAt;
      },
      { once: true },
    );
    // iPhone suspends the page without warning, so save while it still can.
    window.addEventListener("pagehide", save);

    const start = async () => {
      if (isHls && !video.canPlayType("application/vnd.apple.mpegurl")) {
        const { default: Hls } = await import("hls.js");
        if (cancelled) return;
        if (!Hls.isSupported()) return callbacks.current.onError();
        hls = new Hls();
        hls.on(Hls.Events.ERROR, (_, data) => {
          if (data.fatal) callbacks.current.onError();
        });
        hls.loadSource(src);
        hls.attachMedia(video);
      } else {
        video.src = src;
      }
      if (!isApple) {
        const { default: PlyrPlayer } = await import("plyr");
        if (cancelled) return;
        plyrRef.current = new PlyrPlayer(video, {
          controls: ["play-large", "play", "progress", "current-time", "duration", "mute", "volume", "settings", "pip", "fullscreen"],
          settings: ["speed"],
          // Subtitles are drawn by the browser, so they also work in full screen and Picture in Picture.
          captions: { active: false, update: false },
          ...plyrIcons,
          blankVideo: "",
        });
      }
      // Autoplay can be refused, in which case the play button is already on screen.
      video.play().catch(() => {});
    };
    void start();

    return () => {
      save();
      cancelled = true;
      window.removeEventListener("pagehide", save);
      hls?.destroy();
      plyrRef.current?.destroy();
      plyrRef.current = null;
      videoRef.current = null;
      video.pause();
      video.removeAttribute("src");
      video.load();
      container.replaceChildren();
    };
  }, [src, isHls, startAt, poster, isApple]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !subtitle) return;
    const track = document.createElement("track");
    track.kind = "subtitles";
    track.src = subtitle.src;
    track.label = subtitle.label;
    track.srclang = subtitle.lang;
    track.default = true;
    video.append(track);
    track.track.mode = "showing";
    // Plyr hides tracks so that it can draw them itself. Keep the browser's own rendering on.
    const keepShowing = () => {
      if (track.track.mode === "hidden") track.track.mode = "showing";
    };
    if (!isApple) video.textTracks.addEventListener("change", keepShowing);
    return () => {
      video.textTracks.removeEventListener("change", keepShowing);
      track.track.mode = "disabled";
      track.remove();
    };
  }, [subtitle, src, isApple]);

  return <div ref={host} className="aspect-video w-full overflow-hidden bg-black [&_.plyr]:h-full" />;
}
