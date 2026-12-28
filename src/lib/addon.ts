import { AppError } from "@/lib/errors";
import type { AddonManifest, AddonSummary, ContentType, ManifestResourceObject } from "@/types/stremio";

const VIDEO_ID = /^tt\d{5,12}(?::\d{1,4}:\d{1,5})?$/;

/** Accepts `https://…/manifest.json`, `stremio://…/manifest.json` or a bare base URL. */
export function normaliseAddonUrl(input: string): string {
  const text = input.trim().replace(/^stremio:\/\//i, "https://");
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    throw new AppError("BAD_REQUEST", "That is not a valid URL. Paste the full link ending in manifest.json.");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new AppError("BAD_REQUEST", "The add-on link must start with https:// or http://.");
  }
  if (url.username || url.password) {
    throw new AppError("BAD_REQUEST", "Links with a username or password before the host are not supported.");
  }
  // Some add-ons keep their configuration in the query string, so it is preserved.
  url.hash = "";
  url.pathname = url.pathname.replace(/\/(?:manifest\.json|configure)?\/*$/i, "");
  return url.toString().replace(/\/(?=\?|$)/, "");
}

/** Joins a resource path to the base URL, keeping any query string at the end. */
export function addonUrl(baseUrl: string, path: string): string {
  const [base, query] = baseUrl.split("?", 2);
  return `${base!.replace(/\/+$/, "")}/${path}${query ? `?${query}` : ""}`;
}

export function isContentType(value: unknown): value is ContentType {
  return value === "movie" || value === "series";
}

export function isVideoId(type: ContentType, value: unknown): value is string {
  return typeof value === "string" && VIDEO_ID.test(value) && value.includes(":") === (type === "series");
}

function findResource(manifest: AddonManifest, name: string): ManifestResourceObject | undefined {
  for (const resource of manifest.resources) {
    if (resource === name) return { name };
    if (typeof resource === "object" && resource?.name === name) return resource;
  }
  return undefined;
}

export function summariseManifest(baseUrl: string, data: unknown): AddonSummary {
  const manifest = data as AddonManifest | null;
  if (
    !manifest ||
    typeof manifest !== "object" ||
    typeof manifest.name !== "string" ||
    typeof manifest.version !== "string" ||
    !Array.isArray(manifest.resources)
  ) {
    throw new AppError("INVALID_RESPONSE", "That link did not return a Stremio add-on manifest.");
  }
  if (manifest.behaviorHints?.configurationRequired) {
    throw new AppError(
      "UNSUPPORTED_ADDON",
      `${manifest.name} must be configured first. Open its configure page, then paste the link it gives you.`,
    );
  }
  const stream = findResource(manifest, "stream");
  if (!stream) {
    throw new AppError("UNSUPPORTED_ADDON", `${manifest.name} does not provide streams, so it cannot be used here.`);
  }
  return {
    baseUrl,
    name: manifest.name,
    version: manifest.version,
    description: typeof manifest.description === "string" ? manifest.description : undefined,
    types: stream.types ?? manifest.types ?? [],
    idPrefixes: stream.idPrefixes ?? manifest.idPrefixes ?? [],
    supportsSubtitles: Boolean(findResource(manifest, "subtitles")),
  };
}
