import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/user";
import { apiError, readJson, requireSameOrigin } from "@/lib/http";
import {
  changeDraftMapComments,
  draftMapComments,
} from "@/lib/mappool-discussion";
import { changeDraftMappoolDiscussionWrite } from "@/lib/mappool-write-contracts";
import { withFrontendReadRequest } from "@/lib/next-frontend-request";

type Context = {
  params: Promise<{ edition: string; entryId: string; beatmapId: string }>;
};
export async function GET(_request: Request, context: Context) {
  return withFrontendReadRequest(async () => {
    try {
      const actor = await requireUser();
      const { edition, entryId, beatmapId } = await context.params;
      const result = await draftMapComments(actor, edition, entryId, beatmapId);
      return NextResponse.json(result, {
        headers: { "Cache-Control": "no-store" },
      });
    } catch (error) {
      return apiError(error);
    }
  });
}

export async function POST(request: Request, context: Context) {
  try {
    requireSameOrigin(request);
    const actor = await requireUser();
    const { edition, entryId, beatmapId } = await context.params;
    const result = await changeDraftMapComments(
      actor,
      edition,
      entryId,
      beatmapId,
      await readJson(request, changeDraftMappoolDiscussionWrite.maxBodyBytes),
    );
    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return apiError(error);
  }
}
