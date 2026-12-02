import { requireBrowserSession } from "@/lib/auth/user";
import { requireSameOrigin, readJson, apiError, HttpError } from "@/lib/http";
import {
  savePlayerQq,
  startDiscordLink,
  unlinkPlayerDiscord,
} from "@/lib/player-contacts";
import { playerContactWrite } from "@/lib/player-contact-contract";

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const session = await requireBrowserSession();
    const input = playerContactWrite.request.safeParse(
      await readJson(request, playerContactWrite.maxBodyBytes),
    );
    if (!input.success) throw new HttpError(400, "Invalid contact settings.");
    if (input.data.action === "link") {
      return Response.json(
        { url: await startDiscordLink(session) },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
    if (input.data.action === "qq")
      await savePlayerQq(session.osuId, input.data.qq);
    else await unlinkPlayerDiscord(session.osuId);
    return new Response(null, { status: 204 });
  } catch (error) {
    return apiError(error);
  }
}
