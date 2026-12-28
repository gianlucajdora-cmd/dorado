import { addonUrl, isContentType, isVideoId, normaliseAddonUrl } from "@/lib/addon";
import { AppError } from "@/lib/errors";
import { getJson } from "@/lib/server/http";
import { handler, readJsonBody, requireString } from "@/lib/server/route";
import type { StremioSubtitle } from "@/types/stremio";

/** POST { type, id, baseUrl } → { subtitles }, from any add-on with the `subtitles` resource. */
export const POST = handler(async (request) => {
  const body = await readJsonBody(request);
  const { type, id } = body;
  if (!isContentType(type) || !isVideoId(type, id)) {
    throw new AppError("BAD_REQUEST", '"type" or "id" is not valid.');
  }
  const baseUrl = normaliseAddonUrl(requireString(body.baseUrl, "baseUrl", 8192));
  const data = await getJson<{ subtitles?: StremioSubtitle[] }>(addonUrl(baseUrl, `subtitles/${type}/${id}.json`), {
    service: "The subtitle add-on",
    timeoutMs: 12_000,
  });
  const subtitles = (Array.isArray(data?.subtitles) ? data.subtitles : [])
    .filter((item) => typeof item?.url === "string" && /^https?:\/\//i.test(item.url) && typeof item.lang === "string")
    .map(({ id: subtitleId, url, lang }) => ({ id: subtitleId, url, lang }));
  return Response.json({ subtitles }, { headers: { "Cache-Control": "no-store" } });
});
