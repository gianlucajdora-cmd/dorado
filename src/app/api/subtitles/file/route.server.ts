import { AppError } from "@/lib/errors";
import { getBytes } from "@/lib/server/http";
import { handler, requireString } from "@/lib/server/route";
import { decodeSubtitle, toWebVtt } from "@/lib/subtitles";

/** GET ?url= → the subtitle file as WebVTT. Browsers only accept WebVTT, and only from this origin. */
export const GET = handler(async (request) => {
  const url = requireString(new URL(request.url).searchParams.get("url"), "url", 8192);
  if (!URL.canParse(url)) throw new AppError("BAD_REQUEST", '"url" is not a valid URL.');
  const bytes = await getBytes(url, { service: "The subtitle host", maxBytes: 3 * 1024 * 1024 });
  let vtt: string;
  try {
    vtt = toWebVtt(decodeSubtitle(bytes));
  } catch {
    throw new AppError("INVALID_RESPONSE", "That subtitle file is not in SRT or WebVTT format.");
  }
  return new Response(vtt, {
    headers: { "Content-Type": "text/vtt; charset=utf-8", "Cache-Control": "private, max-age=3600" },
  });
});
