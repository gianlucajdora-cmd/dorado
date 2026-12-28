"use client";

import { useSyncExternalStore } from "react";
import { detectPlatform, type Platform } from "./players";

const never = () => () => {};

/** False while building the page and during hydration, when saved settings are not readable. */
export function useIsClient(): boolean {
  return useSyncExternalStore(never, () => true, () => false);
}

export function usePlatform(): Platform {
  return useSyncExternalStore(never, detectPlatform, () => "ios");
}

/** True when opened from the Home Screen rather than in a Safari tab. */
export function useIsStandalone(): boolean {
  return useSyncExternalStore(
    never,
    () => window.matchMedia("(display-mode: standalone)").matches,
    () => true,
  );
}
