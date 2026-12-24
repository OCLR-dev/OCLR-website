import { apiError } from "@/lib/http";
import { loadArchivePreview } from "@/lib/archive-preview";

export const runtime = "nodejs";

// Next otherwise serves HEAD by running GET, which could populate the cache.
export function HEAD() {
  return new Response(null, { status: 405, headers: { Allow: "GET" } });
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<Parameters<typeof loadArchivePreview>[0]> },
) {
  try {
    const target = await params;
    const { bytes, md5 } = await loadArchivePreview(target);
    const { asset } = target;
    return new Response(bytes, {
      headers: {
        ...(md5 ? { "X-Beatmap-MD5": md5 } : {}),
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename="${asset}"`,
        "Content-Length": String(bytes.length),
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    });
  } catch (error) {
    return apiError(error);
  }
}
