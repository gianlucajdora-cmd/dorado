import "server-only";

import { lookup } from "node:dns";
import { isIP, type LookupFunction } from "node:net";
import { Agent, EnvHttpProxyAgent, fetch, type Dispatcher, type Response } from "undici";
import { AppError } from "@/lib/errors";
import { isPrivateAddress } from "./address";

const MAX_REDIRECTS = 5;
const allowPrivate = process.env.ALLOW_PRIVATE_ADDONS === "1";
const usesProxy = Boolean(process.env.HTTPS_PROXY || process.env.https_proxy);

/**
 * This server fetches URLs that people type in. Checking addresses inside the
 * connection's own DNS lookup means a hostname cannot pass a check and then
 * resolve to a private address when the connection is made.
 */
const guardedLookup: LookupFunction = (hostname, options, callback) => {
  lookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error, "", 0);
    if (!allowPrivate && addresses.some(({ address }) => isPrivateAddress(address))) {
      return callback(blockedAddress(), "", 0);
    }
    if (options.all) return callback(null, addresses);
    const [address] = addresses;
    return address
      ? callback(null, address.address, address.family)
      : callback(new Error("No address found"), "", 0);
  });
};

const dispatcher: Dispatcher = usesProxy
  ? new EnvHttpProxyAgent()
  : new Agent({ connect: { lookup: guardedLookup } });

function blockedAddress(): AppError {
  return new AppError(
    "BLOCKED_ADDRESS",
    "That link points to a private network address. To use an add-on on your own network, set ALLOW_PRIVATE_ADDONS=1 in .env.local.",
  );
}

function assertAllowed(url: URL): void {
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new AppError("BAD_REQUEST", "Only http and https links are supported.");
  }
  if (allowPrivate) return;
  // Literal IPs never reach the DNS lookup, so they are checked here.
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) ? isPrivateAddress(host) : /(?:^|\.)localhost\.?$/i.test(host)) throw blockedAddress();
}

async function readLimited(response: Response, maxBytes: number): Promise<Uint8Array> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body ?? []) {
    size += chunk.byteLength;
    if (size > maxBytes) throw new AppError("INVALID_RESPONSE", "The response was too large.");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function findAppError(error: unknown): AppError | undefined {
  for (let current = error, depth = 0; current && depth < 5; depth += 1) {
    if (current instanceof AppError) return current;
    current = (current as { cause?: unknown }).cause;
  }
  return undefined;
}

export interface RequestOptions {
  /** Named in error messages, for example "The add-on". */
  service: string;
  timeoutMs?: number;
  maxBytes?: number;
  headers?: Record<string, string>;
}

/** GET with one deadline across redirects and body, a size cap and an address check on every hop. */
export async function getBytes(target: string, options: RequestOptions): Promise<Uint8Array> {
  const { service, timeoutMs = 15_000, maxBytes = 10 * 1024 * 1024 } = options;
  const signal = AbortSignal.timeout(timeoutMs);
  let url = new URL(target);
  let headers: Record<string, string> = {
    Accept: "application/json, text/plain, */*",
    "User-Agent": "Mozilla/5.0 (compatible; Dorado/1.0)",
    ...options.headers,
  };

  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
      assertAllowed(url);
      const response = await fetch(url, { dispatcher, headers, redirect: "manual", signal });
      const location = response.headers.get("location");
      if (response.status >= 300 && response.status < 400 && location) {
        await response.body?.cancel();
        const next = new URL(location, url);
        // An API key must not follow a redirect to another host.
        if (next.origin !== url.origin) headers = { Accept: headers.Accept!, "User-Agent": headers["User-Agent"]! };
        url = next;
        continue;
      }
      if (response.ok) return await readLimited(response, maxBytes);

      await response.body?.cancel();
      if (response.status === 404) throw new AppError("NOT_FOUND", `${service} has nothing at that address.`);
      if (response.status === 401) throw new AppError("BAD_API_KEY", `${service} rejected the API key.`);
      if (response.status === 403 || response.status === 429) {
        throw new AppError("UPSTREAM_BLOCKED", `${service} refused the request (HTTP ${response.status}).`);
      }
      throw new AppError("UPSTREAM_ERROR", `${service} answered with an error (HTTP ${response.status}).`);
    }
    throw new AppError("UPSTREAM_ERROR", `${service} redirected too many times.`);
  } catch (error) {
    const known = findAppError(error);
    if (known) throw known;
    if (signal.aborted) {
      throw new AppError("TIMEOUT", `${service} did not answer within ${timeoutMs / 1000} seconds.`);
    }
    throw new AppError("UNREACHABLE", `${service} could not be reached.`);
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
