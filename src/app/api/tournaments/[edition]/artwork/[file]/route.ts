import { withFrontendReadRequest } from "@/lib/next-frontend-request";
import { currentUser } from "@/lib/auth/user";
import { frontendMedia } from "@/lib/frontend-media";
import { remoteMode } from "@/lib/data-source";
import { readArtwork } from "@/lib/edition-artwork";
import { editionSlugSchema } from "@/lib/editions";
import { z } from "zod";
export async function GET(
  _request: Request,
  context: { params: Promise<{ edition: string; file: string }> },
) {
  return withFrontendReadRequest(async () => {
    try {
      const { edition, file } = await context.params;
      const id = z
        .uuid()
        .parse(file.endsWith(".webp") ? file.slice(0, -5) : "");
      editionSlugSchema.parse(edition);
      if (remoteMode())
        return await frontendMedia(
          `/media/tournaments/${edition}/artwork/${id}`,
        );
      return new Response(
        new Uint8Array(await readArtwork(edition, id, currentUser)),
        {
          headers: {
            "Content-Type": "image/webp",
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "default-src 'none'; sandbox",
          },
        },
      );
    } catch {
      return new Response(null, {
        status: 404,
        headers: { "Cache-Control": "private, no-store" },
      });
    }
  });
}
