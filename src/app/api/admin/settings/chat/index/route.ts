import { after } from "next/server";
import { assertCapability, assertUserWriteChannel } from "@/lib/auth/staff";
import { requireUser } from "@/lib/auth/user";
import { syncChatIndexWrite } from "@/lib/chat-prompt-contract";
import { chatIndexStatus } from "@/lib/chat-index-runs";
import { scheduleChatIndex } from "@/lib/chat-index-worker";
import { apiError, readJson, requireSameOrigin } from "@/lib/http";
import { HttpError } from "@/lib/http-error";

const headers = { "Cache-Control": "no-store" };

export async function GET() {
  try {
    return Response.json(await chatIndexStatus(await requireUser()), {
      headers,
    });
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    assertUserWriteChannel();
    const actor = await requireUser();
    await assertCapability(actor, "configure_tournament");
    const body = await readJson(request, syncChatIndexWrite.maxBodyBytes);
    const parsed = syncChatIndexWrite.request.safeParse(body);
    if (!parsed.success) throw new HttpError(400, "Invalid request.");
    await scheduleChatIndex(actor, after, parsed.data.retryArtwork);
    return Response.json(await chatIndexStatus(actor), {
      status: 202,
      headers,
    });
  } catch (error) {
    return apiError(error);
  }
}
