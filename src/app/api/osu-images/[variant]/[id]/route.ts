import type { NextRequest } from "next/server";
import { accountPreviewCookie } from "@/lib/account-preview-model";
import { remoteMode } from "@/lib/data-source";
import { HttpError } from "@/lib/http-error";
import { readOsuImage } from "@/lib/osu-image-cache";
import { officialImageUrl } from "@/lib/osu-image-urls";

function cacheControl(request: NextRequest, freshUntil: Date | null) {
  if (
    !freshUntil ||
    request.nextUrl.search ||
    request.cookies.has(accountPreviewCookie) ||
    request.headers.has("authorization")
  )
    return "no-store";

  const remaining = Math.floor((freshUntil.getTime() - Date.now()) / 1000);
  if (remaining <= 0) return "no-store";
  return `public, max-age=${Math.min(300, remaining)}, s-maxage=${Math.min(7200, remaining)}, must-revalidate`;
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ variant: string; id: string }> },
) {
  const { variant, id: raw } = await params;
  const id = Number(raw);
  if (
    (variant !== "avatar" && variant !== "cover" && variant !== "list") ||
    !/^[1-9]\d{0,9}$/.test(raw) ||
    id > 2147483647
  )
    return new Response(null, {
      status: 404,
      headers: { "Cache-Control": "no-store" },
    });
  const direct = () =>
    new Response(null, {
      status: 307,
      headers: {
        Location: officialImageUrl(variant, id),
        "Cache-Control": "no-store",
      },
    });
  if (remoteMode() || !process.env.DATABASE_URL) return direct();
  try {
    const image = await readOsuImage(variant, id);
    if (!image) return direct();
    const headers = {
      ETag: image.etag,
      "Cache-Control": cacheControl(request, image.freshUntil),
      "Content-Type": image.contentType,
      "X-Content-Type-Options": "nosniff",
    };
    if (
      request.headers
        .get("if-none-match")
        ?.split(",")
        .some(
          (tag) =>
            tag.trim().replace(/^W\//, "") === image.etag || tag.trim() === "*",
        )
    )
      return new Response(null, { status: 304, headers });
    return new Response(new Uint8Array(image.data), { headers });
  } catch (error) {
    if (error instanceof HttpError)
      return new Response(null, {
        status: error.status,
        headers: { "Cache-Control": "no-store" },
      });
    return direct();
  }
}
