import { addonUrl, isContentType, isVideoId, normaliseAddonUrl } from "@/lib/addon";
import { AppError } from "@/lib/errors";
import { parseStreams } from "@/lib/parse-stream";
import { getJson } from "@/lib/server/http";
import { handler, readJsonBody, requireString } from "@/lib/server/route";

/** Leaves room for the 15 second add-on timeout on serverless hosts. */
export const maxDuration = 30;

/**
 * POST { type, id, baseUrl } → { streams: ParsedStream[] }
 *
 * type: "movie" | "series"
 * id:   "tt0000000" or "tt0000000:season:episode"
 */
export const POST = handler(async (request) => {
  const body = await readJsonBody(request);
  const { type, id } = body;
  if (!isContentType(type)) throw new AppError("BAD_REQUEST", '"type" must be "movie" or "series".');
  if (!isVideoId(type, id)) {
    throw new AppError(
      "BAD_REQUEST",
      type === "movie" ? '"id" must look like tt0000000.' : '"id" must look like tt0000000:1:1.',
    );
  }
  const baseUrl = normaliseAddonUrl(requireString(body.baseUrl, "baseUrl", 8192));

  try {
    const data = await getJson(addonUrl(baseUrl, `stream/${type}/${id}.json`), {
      service: "The add-on",
      timeoutMs: 15_000,
    });
    return Response.json({ streams: parseStreams(data) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    // Many add-ons answer 404 when they simply have nothing for a title.
    if (error instanceof AppError && error.code === "NOT_FOUND") return Response.json({ streams: [] });
    throw error;
  }
});
