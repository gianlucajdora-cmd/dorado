import "server-only";

import { AppError, type ErrorCode } from "@/lib/errors";

const STATUS: Record<ErrorCode, number> = {
  BAD_REQUEST: 400,
  BAD_API_KEY: 401,
  BLOCKED_ADDRESS: 403,
  NOT_FOUND: 404,
  UNSUPPORTED_ADDON: 422,
  INTERNAL: 500,
  UPSTREAM_BLOCKED: 502,
  UPSTREAM_ERROR: 502,
  INVALID_RESPONSE: 502,
  UNREACHABLE: 502,
  TIMEOUT: 504,
};

type Handler<C> = (request: Request, context: C) => Promise<Response>;

/** Turns thrown errors into one JSON shape. Unknown errors are logged without the request URL or body. */
export function handler<C>(fn: Handler<C>): Handler<C> {
  return async (request, context) => {
    try {
      return await fn(request, context);
    } catch (error) {
      const known =
        error instanceof AppError ? error : new AppError("INTERNAL", "Something went wrong on the server.");
      if (known !== error) console.error(error);
      const body = { error: { code: known.code, message: known.message } };
      return Response.json(body, { status: STATUS[known.code], headers: { "Cache-Control": "no-store" } });
    }
  };
}

export async function readJsonBody(request: Request): Promise<Record<string, unknown>> {
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new AppError("BAD_REQUEST", "Send a JSON object.");
  }
  return body as Record<string, unknown>;
}

export function requireString(value: unknown, field: string, maxLength = 4096): string {
  if (typeof value !== "string" || !value.trim() || value.length > maxLength) {
    throw new AppError("BAD_REQUEST", `"${field}" is missing or not valid.`);
  }
  return value.trim();
}
