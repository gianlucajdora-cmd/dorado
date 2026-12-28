/** Converts SRT to WebVTT. WebVTT input is passed through. */
export function toWebVtt(input: string): string {
  const text = input.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").trim();
  if (/^WEBVTT(?:\s|$)/.test(text)) return `${text}\n`;
  const body = text.replace(
    /^(\d{1,2}:\d{2}:\d{2})[,.](\d{1,3})\s*-->\s*(\d{1,2}:\d{2}:\d{2})[,.](\d{1,3}).*$/gm,
    (_, start: string, startMs: string, end: string, endMs: string) =>
      `${start.padStart(8, "0")}.${startMs.padEnd(3, "0")} --> ${end.padStart(8, "0")}.${endMs.padEnd(3, "0")}`,
  );
  if (!body.includes("-->")) throw new Error("Not an SRT or WebVTT file");
  return `WEBVTT\n\n${body}\n`;
}

/** Subtitle files predate UTF-8 often enough that Windows-1252 is worth a try. */
export function decodeSubtitle(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

/** Add-ons use ISO 639-2 codes ("eng", "ita"). Browsers can name most of them. */
export function languageName(code: string): string {
  try {
    return new Intl.DisplayNames(["en-GB"], { type: "language" }).of(code.trim()) ?? code;
  } catch {
    return code;
  }
}
