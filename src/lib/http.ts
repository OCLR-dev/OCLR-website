import { NextResponse } from "next/server.js";
import { appUrl } from "./app-url";
import { HttpError } from "./http-error";
export { readBoundedBody, readJson } from "./http-body";

export { appUrl } from "./app-url";
export { HttpError } from "./http-error";

export function requireSameOrigin(request: Request) {
  if (request.headers.has("authorization"))
    throw new HttpError(403, "Use a browser session for this operation.");
  if (request.headers.get("origin") !== appUrl())
    throw new HttpError(
      403,
      "Request origin was not accepted. Refresh the page and try again.",
    );
}
export function apiError(error: unknown) {
  // A concurrent archive transition may be detected at the database boundary
  // after a writer's initial check. Never surface SQL or driver diagnostics.
  if (
    error instanceof Error &&
    error.cause instanceof Error &&
    "code" in error.cause &&
    error.cause.code === "55000" &&
    ["Protected archive state", "Sealed season source"].includes(
      error.cause.message,
    )
  ) {
    error = new HttpError(409, "This tournament has been archived.");
  }
  return NextResponse.json(
    {
      error:
        error instanceof HttpError
          ? error.message
          : "This request could not be completed. Please try again.",
    },
    {
      status: error instanceof HttpError ? error.status : 500,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
