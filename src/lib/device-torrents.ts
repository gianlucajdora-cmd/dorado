"use client";

import { useSyncExternalStore } from "react";
import { BASE_PATH } from "@/lib/browser";
import { AppError } from "@/lib/errors";
import { canReach, isVideo, KEEP_MS, readMagnet } from "@/lib/web-torrent-link";

/**
 * Torrents that the person adds themselves, downloaded by the browser into its
 * private storage on this device. Nothing here is connected to add-ons, and
 * nothing passes through Dorado's server.
 */

interface SavedTorrent {
  hash: string;
  name: string;
  magnet?: string;
  addedAt: number;
  expiresAt: number;
  done: boolean;
}

export interface VideoFile {
  name: string;
  path: string;
  size: number;
  progress: number;
}

export interface DeviceTorrent extends SavedTorrent {
  progress: number;
  speed: number;
  peers: number;
  files: VideoFile[];
  error?: string;
}

/** The parts of WebTorrent's API used here. The library is loaded from public/vendor, so it brings no types. */
interface EngineFile {
  name: string;
  path: string;
  length: number;
  progress: number;
  streamURL: string;
  select(priority?: number): void;
}
interface EngineTorrent {
  infoHash: string;
  name?: string;
  files: EngineFile[];
  progress: number;
  downloadSpeed: number;
  numPeers: number;
  done: boolean;
  announce: string[];
  urlList: string[];
  torrentFile: Uint8Array<ArrayBuffer>;
  on(event: "metadata" | "done", listener: () => void): void;
  on(event: "error", listener: (error: Error | string) => void): void;
}
interface Engine {
  add(source: string | Uint8Array, options?: object): EngineTorrent;
  remove(hash: string, options: { destroyStore: boolean }, done: () => void): void;
  createServer(options: { controller: ServiceWorkerRegistration }): unknown;
  on(event: "error", listener: (error: Error | string) => void): void;
}

const LIST_KEY = "dorado.torrents";
/** The original .torrent data, kept so that a download can carry on after a restart without asking peers for it. */
const META_DIR = "torrent-files";

const active = new Map<string, EngineTorrent>();
const errors = new Map<string, string>();
const listeners = new Set<() => void>();
const NONE: DeviceTorrent[] = [];
let snapshot = NONE;
let ticking: ReturnType<typeof setInterval> | undefined;

function readList(): SavedTorrent[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(LIST_KEY) ?? "[]");
    return Array.isArray(list) ? (list as SavedTorrent[]) : [];
  } catch {
    return [];
  }
}

function writeList(list: SavedTorrent[]): void {
  localStorage.setItem(LIST_KEY, JSON.stringify(list));
  refresh();
}

function patch(hash: string, change: Partial<SavedTorrent>): void {
  writeList(readList().map((entry) => (entry.hash === hash ? { ...entry, ...change } : entry)));
}

function refresh(): void {
  snapshot = readList().map((entry) => {
    const torrent = active.get(entry.hash);
    return {
      ...entry,
      progress: torrent?.progress ?? 0,
      speed: torrent?.done ? 0 : (torrent?.downloadSpeed ?? 0),
      peers: torrent?.numPeers ?? 0,
      files: (torrent?.files ?? [])
        .filter((file) => isVideo(file.name))
        .map((file) => ({ name: file.name, path: file.path, size: file.length, progress: file.progress })),
      error: errors.get(entry.hash),
    };
  });
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  ticking ??= setInterval(refresh, 1000);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      clearInterval(ticking);
      ticking = undefined;
    }
  };
}

export function useDeviceTorrents(): DeviceTorrent[] {
  return useSyncExternalStore(subscribe, () => snapshot, () => NONE);
}

/** Why this browser cannot keep videos on the device, or null when it can. */
export function unsupportedReason(): string | null {
  if (!window.isSecureContext) return "Open Dorado from its https:// address. Browsers only allow downloads like this on secure sites.";
  if (!("serviceWorker" in navigator) || !("RTCPeerConnection" in window)) return "This browser is missing features that My videos needs.";
  if (!("FileSystemFileHandle" in window) || !("createWritable" in FileSystemFileHandle.prototype)) {
    return "This needs iOS 26 or newer. Update your iPhone in Settings > General > Software Update.";
  }
  return null;
}

// ---------- engine ----------

let enginePromise: Promise<Engine> | undefined;

/** Loaded on first use, because it is large and most visits never need it. */
function engine(): Promise<Engine> {
  enginePromise ??= (async () => {
    const url = `${BASE_PATH}/vendor/webtorrent/webtorrent.min.js`;
    const [{ default: WebTorrent }] = await Promise.all([
      import(/* turbopackIgnore: true */ /* webpackIgnore: true */ url) as Promise<{ default: new () => Engine }>,
      navigator.serviceWorker.register(`${BASE_PATH}/torrent-sw.js`, { scope: `${BASE_PATH}/` }),
    ]);
    const registration = await navigator.serviceWorker.ready;
    await controlled();
    const client = new WebTorrent();
    client.on("error", (error) => console.error("Torrent engine:", error));
    client.createServer({ controller: registration });
    return client;
  })();
  enginePromise.catch(() => (enginePromise = undefined));
  return enginePromise;
}

/** The video address only works once the service worker has taken over this page. */
function controlled(): Promise<void> {
  if (navigator.serviceWorker.controller) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new AppError("INTERNAL", "Close Dorado fully, then open it again.")), 10_000);
    navigator.serviceWorker.addEventListener("controllerchange", () => (clearTimeout(timer), resolve()), { once: true });
  });
}

async function metaFile(hash: string): Promise<FileSystemFileHandle> {
  const root = await navigator.storage.getDirectory();
  const dir = await root.getDirectoryHandle(META_DIR, { create: true });
  return dir.getFileHandle(`${hash}.torrent`, { create: true });
}

async function saveMeta(hash: string, data: Uint8Array<ArrayBuffer>): Promise<void> {
  const stream = await (await metaFile(hash)).createWritable();
  await stream.write(data);
  await stream.close();
}

function begin(client: Engine, hash: string, source: string | Uint8Array): EngineTorrent {
  errors.delete(hash);
  const torrent = client.add(source);
  active.set(hash, torrent);
  torrent.on("metadata", () => {
    if (!readList().some((entry) => entry.hash === hash)) return;
    patch(hash, { name: torrent.name });
    saveMeta(hash, torrent.torrentFile).catch(() => {});
  });
  torrent.on("done", () => patch(hash, { done: true }));
  torrent.on("error", (error) => {
    active.delete(hash);
    const message = error instanceof Error ? error.message : String(error);
    errors.set(hash, /quota/i.test(message) ? "This device has run out of space for Dorado." : message);
    refresh();
  });
  return torrent;
}

/** Continues saved downloads after Dorado has been closed. */
export async function resumeAll(): Promise<void> {
  await removeExpired();
  const waiting = readList().filter((entry) => !active.has(entry.hash));
  if (!waiting.length) return refresh();
  const client = await engine();
  for (const entry of waiting) {
    if (active.has(entry.hash)) continue;
    const meta = await (await metaFile(entry.hash)).getFile();
    if (active.has(entry.hash)) continue;
    if (meta.size) begin(client, entry.hash, new Uint8Array(await meta.arrayBuffer()));
    else if (entry.magnet) begin(client, entry.hash, entry.magnet);
  }
  refresh();
}

const NOT_REACHABLE =
  "A web app can't download this torrent. It has no WebRTC tracker (wss://) or https web seed, so there is nobody a browser can connect to.";

function remember(entry: Pick<SavedTorrent, "hash" | "name" | "magnet">): void {
  const now = Date.now();
  writeList([{ ...entry, addedAt: now, expiresAt: now + KEEP_MS, done: false }, ...readList()]);
}

export async function addMagnet(text: string): Promise<void> {
  const magnet = readMagnet(text);
  if (!magnet) throw new AppError("BAD_REQUEST", "Paste a link that starts with magnet:?");
  if (!magnet.reachable) throw new AppError("BAD_REQUEST", NOT_REACHABLE);
  if (readList().some((entry) => entry.hash === magnet.hash)) throw new AppError("BAD_REQUEST", "You have already added this one.");
  const client = await engine();
  void navigator.storage.persist?.();
  remember({ hash: magnet.hash, name: magnet.name ?? "Fetching details…", magnet: text.trim() });
  begin(client, magnet.hash, text.trim());
}

export async function addTorrentFile(file: File): Promise<void> {
  if (file.size > 10_000_000) throw new AppError("BAD_REQUEST", "That is too big to be a .torrent file.");
  const client = await engine();
  const data = new Uint8Array(await file.arrayBuffer());
  // The engine works out the hash, so it opens the file before the list knows about it.
  const torrent = client.add(data, { deselect: true });
  await new Promise<void>((resolve, reject) => {
    torrent.on("metadata", resolve);
    torrent.on("error", (error) =>
      reject(
        new AppError("BAD_REQUEST", /duplicate/i.test(String(error)) ? "You have already added this one." : "That is not a valid .torrent file."),
      ),
    );
  });
  const { infoHash: hash, name = file.name } = torrent;
  const reachable = canReach(torrent.announce, torrent.urlList);
  await new Promise<void>((resolve) => client.remove(hash, { destroyStore: true }, resolve));
  if (!reachable) throw new AppError("BAD_REQUEST", NOT_REACHABLE);
  void navigator.storage.persist?.();
  await saveMeta(hash, data);
  remember({ hash, name });
  begin(client, hash, data);
}

/** The address the player uses. The service worker answers it from the pieces on this device. */
export function streamUrl(hash: string, path: string): string | undefined {
  return active.get(hash)?.files.find((file) => file.path === path)?.streamURL;
}

/** Fetches this file's pieces before the others in the same torrent. */
export function prioritise(hash: string, path: string): void {
  active.get(hash)?.files.find((file) => file.path === path)?.select(5);
}

// ---------- deleting ----------

export async function removeTorrent(hash: string): Promise<void> {
  if (active.delete(hash)) {
    const client = await engine();
    // Errors are ignored, because the files are deleted directly below as well.
    await new Promise<void>((resolve) => client.remove(hash, { destroyStore: true }, () => resolve()));
  }
  await deleteFiles(hash);
  errors.delete(hash);
  writeList(readList().filter((entry) => entry.hash !== hash));
}

/** Works without loading the engine. It names each folder "<torrent name> - <first 8 characters of the hash>". */
async function deleteFiles(hash: string): Promise<void> {
  const root = await navigator.storage.getDirectory();
  const names: string[] = [];
  for await (const name of root.keys()) if (name.endsWith(` - ${hash.slice(0, 8)}`)) names.push(name);
  await Promise.all(names.map((name) => root.removeEntry(name, { recursive: true })));
  const meta = await root.getDirectoryHandle(META_DIR, { create: true });
  await meta.removeEntry(`${hash}.torrent`).catch(() => {});
}

let expiring: Promise<void> | undefined;

export function removeExpired(): Promise<void> {
  expiring ??= (async () => {
    for (const entry of readList()) {
      if (entry.expiresAt > Date.now()) continue;
      // The browser can hold files locked for a moment after Dorado was closed, so try a few times.
      // If it still fails, the entry stays on the list and is tried again at the next check.
      for (let attempt = 0; attempt < 5; attempt += 1) {
        try {
          await removeTorrent(entry.hash);
          break;
        } catch {
          await new Promise((resolve) => setTimeout(resolve, 1000));
        }
      }
    }
  })().finally(() => (expiring = undefined));
  return expiring;
}
