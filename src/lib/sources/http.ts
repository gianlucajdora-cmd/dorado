import { AppError } from "@/lib/errors";

const MAX_BYTES = 10 * 1024 * 1024;

export interface RequestOptions {
  /** Named in error messages, for example "The add-on". */
  service: string;
  timeoutMs?: number;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

/** GET straight from the browser. The other site has to allow requests from web pages (CORS). */
export async function getBytes(target: string, options: RequestOptions): Promise<Uint8Array> {
  const { service, timeoutMs = 15_000, headers, signal } = options;
  const url = new URL(target);
  if (url.protocol === "http:" && globalThis.location?.protocol === "https:") {
    throw new AppError("BAD_REQUEST", `${service} uses an http:// link. This app is a secure page, so it can only use https:// links.`);
  }
  const timeout = AbortSignal.timeout(timeoutMs);
  try {
    const response = await fetch(url, {
      headers,
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    if (response.ok) {
      const bytes = new Uint8Array(await response.arrayBuffer());
      if (bytes.byteLength > MAX_BYTES) throw new AppError("INVALID_RESPONSE", "The response was too large.");
      return bytes;
    }
    if (response.status === 404) throw new AppError("NOT_FOUND", `${service} has nothing at that address.`);
    if (response.status === 401) throw new AppError("BAD_API_KEY", `${service} rejected the API key.`);
    if (response.status === 403 || response.status === 429) {
      throw new AppError("UPSTREAM_BLOCKED", `${service} refused the request (HTTP ${response.status}).`);
    }
    throw new AppError("UPSTREAM_ERROR", `${service} answered with an error (HTTP ${response.status}).`);
  } catch (error) {
    if (error instanceof AppError) throw error;
    signal?.throwIfAborted();
    if (timeout.aborted) {
      throw new AppError("TIMEOUT", `${service} did not answer within ${timeoutMs / 1000} seconds.`);
    }
    // Browsers do not say whether the site was down or refused requests from web pages.
    throw new AppError(
      "UNREACHABLE",
      `${service} could not be reached. Check your connection. If other titles load, ${service.replace(/^The /, "the ")} may be down or may not accept requests from web pages.`,
    );
  }
}

export async function getJson<T = unknown>(target: string, options: RequestOptions): Promise<T> {
  const bytes = await getBytes(target, options);
  try {
    return JSON.parse(new TextDecoder().decode(bytes)) as T;
  } catch {
    throw new AppError("INVALID_RESPONSE", `${options.service} did not return valid JSON.`);
  }
}
