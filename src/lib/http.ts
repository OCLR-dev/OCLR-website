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
