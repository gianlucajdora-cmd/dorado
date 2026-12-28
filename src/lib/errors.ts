export type ErrorCode =
  | "BAD_REQUEST"
  | "BLOCKED_ADDRESS"
  | "TIMEOUT"
  | "UNREACHABLE"
  | "UPSTREAM_BLOCKED"
  | "UPSTREAM_ERROR"
  | "INVALID_RESPONSE"
  | "UNSUPPORTED_ADDON"
  | "BAD_API_KEY"
  | "NOT_FOUND"
  | "INTERNAL";

/** An error whose message is written for the person using the app. */
export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "AppError";
  }
}
