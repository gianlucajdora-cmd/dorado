import { addonUrl, normaliseAddonUrl, summariseManifest } from "@/lib/addon";
import { getJson } from "@/lib/server/http";
import { handler, readJsonBody, requireString } from "@/lib/server/route";

/** POST { url } → AddonSummary. POST keeps credentials inside the URL out of access logs. */
export const POST = handler(async (request) => {
  const body = await readJsonBody(request);
  const baseUrl = normaliseAddonUrl(requireString(body.url, "url", 8192));
  const manifest = await getJson(addonUrl(baseUrl, "manifest.json"), { service: "The add-on", maxBytes: 2 * 1024 * 1024 });
  return Response.json(summariseManifest(baseUrl, manifest), { headers: { "Cache-Control": "no-store" } });
});
