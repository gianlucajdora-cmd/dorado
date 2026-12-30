import { afterEach, describe, expect, it, vi } from "vitest";
import { titleHref } from "@/components/poster-row";
import { addonUrl, isVideoId, normaliseAddonUrl, summariseManifest } from "@/lib/addon";
import { decodeEntities } from "@/lib/format";
import { parseStream, parseStreams } from "@/lib/parse-stream";
import { playerLink } from "@/lib/players";
import { cinemetaBrowse } from "@/lib/sources/cinemeta";
import { getBytes, getJson } from "@/lib/sources/http";
import { isPrivateAddress } from "@/lib/server/address";
import { decodeSubtitle, toWebVtt } from "@/lib/subtitles";
import { sortItems } from "@/lib/sort";
import { genresToSearch, hasTaste, recommend, tasteFor } from "@/lib/recommend";
import { canReach, isPlayable, readMagnet, timeLeft } from "@/lib/web-torrent-link";
import type { MediaItem, RatingEntry } from "@/types/media";

describe("add-on URLs", () => {
  it.each([
    ["https://a.example/manifest.json", "https://a.example"],
    ["stremio://a.example/x%7Cy=1/manifest.json", "https://a.example/x%7Cy=1"],
    ["a.example/cfg/configure", "https://a.example/cfg"],
    ["https://a.example/cfg/", "https://a.example/cfg"],
    ["https://a.example/manifest.json?token=1", "https://a.example?token=1"],
  ])("normalises %s", (input, expected) => expect(normaliseAddonUrl(input)).toBe(expected));

  it("keeps the query string last", () => {
    expect(addonUrl("https://a.example?token=1", "manifest.json")).toBe("https://a.example/manifest.json?token=1");
  });

  it.each(["ftp://a.example", "file:///etc/passwd", "https://u:p@a.example"])("refuses %s", (input) =>
    expect(() => normaliseAddonUrl(input)).toThrow(),
  );

  it("matches ids to their type", () => {
    expect(isVideoId("movie", "tt1254207")).toBe(true);
    expect(isVideoId("series", "tt0903747:1:2")).toBe(true);
    expect(isVideoId("movie", "tt0903747:1:2")).toBe(false);
    expect(isVideoId("series", "tt0903747")).toBe(false);
    expect(isVideoId("movie", "tt1254207/../../x")).toBe(false);
  });
});

describe("manifest", () => {
  const base = { id: "x", name: "X", version: "1.0.0", types: ["movie"] };
  it("reads stream filters from a resource object", () => {
    const summary = summariseManifest("https://a.example", {
      ...base,
      resources: [{ name: "stream", types: ["movie", "series"], idPrefixes: ["tt"] }],
    });
    expect(summary).toMatchObject({ types: ["movie", "series"], idPrefixes: ["tt"], supportsSubtitles: false });
  });
  it("refuses add-ons without streams, and other JSON", () => {
    expect(() => summariseManifest("https://a.example", { ...base, resources: ["catalog"] })).toThrow(/streams/);
    expect(() => summariseManifest("https://a.example", { hello: 1 })).toThrow(/manifest/);
    expect(() => summariseManifest("https://a.example", null)).toThrow(/manifest/);
  });
});

describe("parseStream", () => {
  it("reads a cached debrid stream", () => {
    const stream = parseStream(
      {
        name: "[RD+] Example\n4k DV | HDR",
        title:
          "Big.Film.2024.2160p.UHD.BluRay.REMUX.DV.HDR.HEVC.TrueHD.7.1.Atmos-GRP\n👤 89 💾 55.32 GB ⚙️ SomeTracker\nMulti Audio / 🇬🇧 / 🇮🇹",
        url: "https://host.example/resolve/abc/Big.Film.mkv",
        behaviorHints: { filename: "Big.Film.2024.mkv" },
      },
      0,
    );
    expect(stream).toMatchObject({
      kind: "http",
      provider: "Example",
      resolution: "4K",
      hdr: ["DV", "HDR"],
      source: "Remux",
      videoCodec: "HEVC",
      audioCodecs: ["Atmos", "TrueHD"],
      container: "mkv",
      seeders: 89,
      tracker: "SomeTracker",
      languages: "Multi Audio / 🇬🇧 / 🇮🇹",
      debrid: { service: "RD", cached: true },
      playability: "unlikely",
    });
    expect(stream?.sizeBytes).toBe(Math.round(55.32 * 1024 ** 3));
  });

  it("marks an uncached debrid stream", () => {
    expect(parseStream({ name: "[RD download] Example\n1080p", url: "https://h.example/a" }, 0)?.debrid).toEqual({
      service: "RD",
      cached: false,
    });
  });

  it("expects MP4 with H.264 and AAC to play", () => {
    const stream = parseStream(
      { name: "Example\n1080p", title: "Film.1080p.WEB-DL.AAC2.0.H.264.mp4\n💾 1.5 GB", url: "https://h.example/x" },
      0,
    );
    expect(stream).toMatchObject({ playability: "likely", source: "WEB-DL", videoCodec: "H.264", audioCodecs: ["AAC"] });
  });

  it("does not guess when the container is not known", () => {
    expect(parseStream({ name: "Example\n1080p", title: "Film 1080p x264", url: "https://h.example/x" }, 0)?.playability).toBe(
      "unknown",
    );
  });

  it("turns an infoHash into a magnet link", () => {
    const stream = parseStream(
      { name: "Example\n720p", title: "Film 720p", infoHash: "a".repeat(40), sources: ["tracker:udp://t.example:80", "dht:x"] },
      0,
    );
    expect(stream?.kind).toBe("torrent");
    expect(stream?.url).toBe(
      `magnet:?xt=urn:btih:${"a".repeat(40)}&dn=Film%20720p&tr=udp%3A%2F%2Ft.example%3A80`,
    );
  });

  it.each([
    ["DTS-HD.MA.5.1", ["DTS-HD"]],
    ["DTS.5.1", ["DTS"]],
    ["DDP5.1.Atmos", ["Atmos", "DD+"]],
    ["DD5.1", ["DD"]],
    ["AC3", ["DD"]],
    ["E-AC-3", ["DD+"]],
  ])("reads %s audio", (text, expected) =>
    expect(parseStream({ title: `Film.1080p.${text}.x264`, url: "https://h.example/x" }, 0)?.audioCodecs).toEqual(expected),
  );

  it("skips streams it cannot use and bad data", () => {
    expect(parseStreams({ streams: [null, {}, { url: "javascript:alert(1)" }, { externalUrl: "stremio:///x" }] })).toEqual([]);
    expect(parseStreams({ streams: null })).toEqual([]);
    expect(parseStreams("no")).toEqual([]);
  });
});

describe("player links", () => {
  const url = "https://h.example/a b.mkv?x=1&y=2";
  it("encodes the stream URL for VLC and Infuse on iPhone", () => {
    expect(playerLink("vlc", "ios", url)).toBe(
      `vlc-x-callback://x-callback-url/stream?url=${encodeURIComponent(url)}`,
    );
    expect(playerLink("infuse", "ios", url, { url: "https://s.example/1.srt", lang: "eng" })).toBe(
      `infuse://x-callback-url/play?url=${encodeURIComponent(url)}&sub=https%3A%2F%2Fs.example%2F1.srt`,
    );
    expect(playerLink("outplayer", "ios", url)).toBe(`outplayer://h.example/a b.mkv?x=1&y=2`);
  });
});

describe("private addresses", () => {
  it.each(["127.0.0.1", "10.1.2.3", "172.31.0.1", "192.168.1.1", "169.254.169.254", "0.0.0.0", "100.64.0.1", "::1", "::", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "64:ff9b::7f00:1", "2002:7f00:1::"])(
    "blocks %s",
    (address) => expect(isPrivateAddress(address)).toBe(true),
  );
  it.each(["1.1.1.1", "172.32.0.1", "2606:4700::1111"])("allows %s", (address) =>
    expect(isPrivateAddress(address)).toBe(false),
  );
});

describe("subtitles", () => {
  it("converts SRT", () => {
    expect(toWebVtt("\uFEFF1\r\n0:00:01,5 --> 00:00:02,000\r\nCiao\r\n")).toBe(
      "WEBVTT\n\n1\n00:00:01.500 --> 00:00:02.000\nCiao\n",
    );
  });
  it("keeps WebVTT and refuses anything else", () => {
    expect(toWebVtt("WEBVTT\n\n00:01.000 --> 00:02.000\nHi")).toContain("Hi");
    expect(() => toWebVtt("<html>")).toThrow();
  });
  it("falls back to Windows-1252", () => {
    expect(decodeSubtitle(new Uint8Array([0x70, 0x65, 0x72, 0x63, 0x68, 0xe9]))).toBe("perché");
  });
});

describe("decodeEntities", () => {
  it("decodes named and numeric entities once, and leaves the rest", () => {
    expect(decodeEntities("O&apos;Dea &amp; &#39;Co&#x27; &amp;lt; &nope; AT&T")).toBe("O'Dea & 'Co' &lt; &nope; AT&T");
  });
});

vi.mock("@/lib/sources/http", async (original) => ({ ...(await original<object>()), getJson: vi.fn() }));

describe("browsing Cinemeta", () => {
  const metas = (count: number) => ({ metas: Array.from({ length: count }, (_, i) => ({ id: `tt${i}`, name: `Title ${i}` })) });

  it("carries on after a short page and stops at an empty one", async () => {
    vi.mocked(getJson).mockResolvedValueOnce(metas(48)).mockResolvedValueOnce(metas(0));
    expect((await cinemetaBrowse("movie", "", "popular", 0)).nextPage).toBe(1);
    expect((await cinemetaBrowse("movie", "", "popular", 1)).nextPage).toBeNull();
  });
});

describe("sorting", () => {
  const item = (title: string, year?: string, rating?: string): MediaItem => ({ id: title, type: "movie", title, year, rating });
  const items = [item("The Wire", "2002–2008", "9.3"), item("Alien", "1979", "8.5"), item("Unknown"), item("Zodiac", "2007", "10")];
  const titles = (sort: Parameters<typeof sortItems>[1]) => sortItems(items, sort).map(({ title }) => title);

  it("puts titles without a value last in either direction", () => {
    expect(titles("rating")).toEqual(["Zodiac", "The Wire", "Alien", "Unknown"]);
    expect(titles("newest")).toEqual(["Zodiac", "The Wire", "Alien", "Unknown"]);
    expect(titles("oldest")).toEqual(["Alien", "The Wire", "Zodiac", "Unknown"]);
  });
  it("ignores a leading article and keeps the given order for popular", () => {
    expect(titles("title")).toEqual(["Alien", "Unknown", "The Wire", "Zodiac"]);
    expect(titles("popular")).toEqual(items.map(({ title }) => title));
  });
});

describe("recommendations", () => {
  const item = (title: string, genres: string[], rating = "7.0", type: MediaItem["type"] = "movie"): MediaItem => ({
    id: title, type, title, year: "2000", rating, genres,
  });
  const rated = (title: string, stars: RatingEntry["stars"], genres: string[], type: MediaItem["type"] = "movie"): RatingEntry => ({
    media: item(title, [], "7.0", type), stars, genres, ratedAt: 0,
  });
  const titles = (items: MediaItem[]) => items.map(({ title }) => title);

  it("has nothing to go on until a title is rated above or below 3 stars", () => {
    expect(hasTaste(tasteFor("movie", []))).toBe(false);
    expect(hasTaste(tasteFor("movie", [rated("A", 3, ["Drama"])]))).toBe(false);
    expect(hasTaste(tasteFor("movie", [rated("A", 4, ["Drama"])]))).toBe(true);
  });
  it("keeps to liked genres, best rated first", () => {
    const taste = tasteFor("movie", [rated("A", 5, ["Sci-Fi"]), rated("B", 1, ["Horror"])]);
    const picks = recommend([item("Scary", ["Horror"], "9.0"), item("Plain", ["Drama"]), item("Bad", ["Sci-Fi"], "3.9"), item("Space", ["Sci-Fi"]), item("Mixed", ["Sci-Fi", "Horror"])], taste, []);
    expect(titles(picks)).toEqual(["Space", "Bad"]);
  });
  it("puts disliked genres last when nothing is liked yet", () => {
    const taste = tasteFor("movie", [rated("B", 1, ["Horror"])]);
    expect(titles(recommend([item("Scary", ["Horror"], "8.0"), item("Plain", ["Drama"])], taste, []))).toEqual(["Plain", "Scary"]);
  });
  it("counts the same type more, and matches genre names across sources", () => {
    const ratings = [rated("A", 5, ["Science Fiction"], "series")];
    expect(tasteFor("series", ratings).get("Sci-Fi")).toBeGreaterThan(tasteFor("movie", ratings).get("Sci-Fi")!);
    expect(genresToSearch(tasteFor("series", ratings), ["Drama", "Sci-Fi & Fantasy"])).toEqual(["Sci-Fi & Fantasy"]);
  });
  it("searches every genre when none is liked", () => {
    expect(genresToSearch(tasteFor("movie", [rated("A", 1, ["Horror"])]), ["Horror", "Drama"])).toEqual([""]);
  });
  it("leaves out seen, saved and unrated titles, and repeats", () => {
    const taste = tasteFor("movie", [rated("Seen", 5, ["Drama"])]);
    const seenElsewhere = { ...item("Seen", ["Drama"]), id: "tmdb:1" };
    const picks = recommend([seenElsewhere, item("New", ["Drama"]), item("New", ["Drama"]), item("Unreleased", ["Drama"], "")], taste, [item("Seen", [])]);
    expect(titles(picks)).toEqual(["New"]);
  });
});

describe("requests", () => {
  const options = { service: "The add-on" };
  const code = (expected: string) => expect.objectContaining({ code: expected });
  afterEach(() => vi.unstubAllGlobals());

  it.each([[404, "NOT_FOUND"], [401, "BAD_API_KEY"], [403, "UPSTREAM_BLOCKED"], [429, "UPSTREAM_BLOCKED"], [500, "UPSTREAM_ERROR"]])(
    "turns HTTP %i into %s",
    async (status, expected) => {
      vi.stubGlobal("fetch", async () => new Response("", { status }));
      await expect(getBytes("https://a.example", options)).rejects.toEqual(code(expected));
    },
  );
  it("explains a failed connection, a timeout and an http link", async () => {
    vi.stubGlobal("fetch", async () => Promise.reject(new TypeError("Failed to fetch")));
    await expect(getBytes("https://a.example", options)).rejects.toEqual(code("UNREACHABLE"));
    vi.stubGlobal("fetch", (_: URL, { signal }: RequestInit) => new Promise((_, reject) => signal!.addEventListener("abort", () => reject(signal!.reason))));
    await expect(getBytes("https://a.example", { ...options, timeoutMs: 5 })).rejects.toEqual(code("TIMEOUT"));
    vi.stubGlobal("location", { protocol: "https:" });
    await expect(getBytes("http://a.example", options)).rejects.toEqual(code("BAD_REQUEST"));
  });
  it("passes a cancelled request on as it is", async () => {
    vi.stubGlobal("fetch", async (_: URL, { signal }: RequestInit) => signal!.throwIfAborted());
    await expect(getBytes("https://a.example", { ...options, signal: AbortSignal.abort() })).rejects.toHaveProperty("name", "AbortError");
  });
});

describe("title links", () => {
  it("puts the type, id and episode in the query", () => {
    expect(titleHref({ type: "movie", id: "tmdb:1" })).toBe("/title?type=movie&id=tmdb%3A1");
    expect(titleHref({ type: "series", id: "tt1" }, { season: 0, episode: 2 })).toBe("/title?type=series&id=tt1&s=0&e=2");
  });
});

describe("My videos", () => {
  const hash = "0123456789abcdef0123456789abcdef01234567";

  it("reads magnet links and spots ones a browser cannot reach", () => {
    expect(readMagnet(` magnet:?xt=urn:btih:${hash}&dn=My+film&tr=wss%3A%2F%2Ft.example `)).toEqual({ hash, name: "My film", reachable: true });
    expect(readMagnet(`magnet:?xt=urn:btih:${hash}&tr=udp%3A%2F%2Ft.example%3A80`)?.reachable).toBe(false);
    expect(readMagnet(`magnet:?xt=urn:btih:${hash}&ws=https%3A%2F%2Ft.example%2Ff.mp4`)?.reachable).toBe(true);
    expect(readMagnet("https://t.example/file.torrent")).toBeNull();
    expect(readMagnet("magnet:?xt=urn:btmh:1220abcd")).toBeNull();
  });

  it("turns a base32 hash into hex", () => {
    expect(readMagnet("magnet:?xt=urn:btih:AERUKZ4JVPG66AJDIVTYTK6N54ASGRLH")?.hash).toBe(hash);
  });

  it("knows what a browser can reach and play", () => {
    expect(canReach(["udp://t.example", "wss://t.example"], [])).toBe(true);
    expect(canReach(["https://t.example/announce"], ["http://t.example/f"])).toBe(false);
    expect(isPlayable("a.MP4")).toBe(true);
    expect(isPlayable("a.mkv")).toBe(false);
  });

  it("counts down to deletion", () => {
    expect(timeLeft(12 * 3_600_000, 0)).toBe("12 hr 0 min");
    expect(timeLeft(90_000, 0)).toBe("2 min");
    expect(timeLeft(0, 5)).toBe("0 min");
  });
});
