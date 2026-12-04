import { NextRequest, NextResponse } from "next/server";
import { accountPreviewCookie } from "@/lib/account-preview-model";
import {
  startAccountPreview,
  stopAccountPreview,
} from "@/lib/auth/account-preview";
import { cookieOptions, sessionCookie } from "@/lib/auth/config";
import { accountPreviewWrite as operation } from "@/lib/browser-connection-write-contracts";
import {
  apiError,
  appUrl,
  HttpError,
  readBoundedBody,
  requireSameOrigin,
} from "@/lib/http";

export async function POST(request: NextRequest) {
  try {
    requireSameOrigin(request);
    if (
      request.headers.get("content-type")?.split(";", 1)[0].trim() !==
      operation.requestMediaType
    )
      throw new HttpError(415, "Send a URL-encoded form.");
    const form = new URLSearchParams(
      (await readBoundedBody(request, operation.maxBodyBytes)).toString("utf8"),
    );
    const result = operation.request.safeParse(Object.fromEntries(form));
    if (!result.success || form.size !== Object.keys(result.data).length)
      throw new HttpError(400, "The account preview form is invalid.");
    const sessionToken = request.cookies.get(sessionCookie())?.value;
    const command = result.data;
    const response = NextResponse.redirect(
      new URL(command.action === "start" ? "/dashboard" : "/admin", appUrl()),
      {
        status: operation.successStatus,
        headers: { "Cache-Control": "no-store" },
      },
    );
    const options = {
      ...cookieOptions(),
      secure: true,
      sameSite: "lax" as const,
    };
    if (command.action === "start") {
      const token = await startAccountPreview(sessionToken, command.osuId);
      // Keep the marker after the server-side expiry so stale pages stay read-only.
      response.cookies.set(accountPreviewCookie, token, options);
    } else {
      await stopAccountPreview(
        sessionToken,
        request.cookies.get(accountPreviewCookie)?.value,
      );
      response.cookies.set(accountPreviewCookie, "", { ...options, maxAge: 0 });
    }
    return response;
  } catch (error) {
    return apiError(error);
  }
}
