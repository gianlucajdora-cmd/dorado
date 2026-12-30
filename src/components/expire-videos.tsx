"use client";

import { useEffect } from "react";
import { removeExpired } from "@/lib/device-torrents";

const CHECK_EVERY_MS = 60_000;

/**
 * Deletes videos that have reached their time limit, whichever page is open.
 * A web app cannot run while it is closed, so it also checks on opening and on returning to it.
 */
export function ExpireVideos() {
  useEffect(() => {
    const check = () => void removeExpired();
    check();
    const timer = setInterval(check, CHECK_EVERY_MS);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);
  return null;
}
