import { NextResponse } from "next/server";
import { requireBrowserSession } from "@/lib/auth/user";
import { appUrl } from "@/lib/app-url";
import { finishDiscordLink } from "@/lib/player-contacts";

export async function GET(request: Request) {
  let status = "failed";
  try {
    status = await finishDiscordLink(
      await requireBrowserSession(),
      new URL(request.url).searchParams,
    );
  } catch {
    // Provider errors and authorization codes must stay out of logs and redirects.
  }
  const response = NextResponse.redirect(
    appUrl() + "/dashboard?discord=" + status + "#contacts",
    303,
  );
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
