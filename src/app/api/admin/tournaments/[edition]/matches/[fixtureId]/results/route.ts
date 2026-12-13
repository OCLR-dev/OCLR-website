import { playoffFormat } from "@/lib/playoff-format";
import { withFrontendReadRequest } from "@/lib/next-frontend-request";
import { NextResponse } from "next/server";
import { notifyLiveSnapshot, scheduleLiveChannel } from "@/lib/live-snapshot";
import {
  revalidateCommittedPath,
  scheduleCommittedRankingRefresh,
} from "@/lib/next-revalidation";
import { requireUser } from "@/lib/auth/user";
import { resultCommand } from "@/lib/results";
import { discordResultRepostStatus } from "@/lib/discord-result-settings";
import { matchReview } from "@/lib/result-review";
import { changeMatchResultWrite } from "@/lib/match-result-write-contracts";
import { apiError, readJson, requireSameOrigin } from "@/lib/http";
async function readGET(
  request: Request,
  context: { params: Promise<{ edition: string; fixtureId: string }> },
) {
  try {
    const user = await requireUser();
    const { edition, fixtureId } = await context.params;
    const repost = new URL(request.url).searchParams.get("discordRepost");
    const data =
      repost === null
        ? await matchReview(user, edition, fixtureId)
        : await discordResultRepostStatus(user, edition, fixtureId, repost);
    return NextResponse.json(data, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return apiError(error);
  }
}
export async function POST(
  request: Request,
  context: { params: Promise<{ edition: string; fixtureId: string }> },
) {
  try {
    requireSameOrigin(request);
    const user = await requireUser();
    const { edition, fixtureId } = await context.params;
    const result = await resultCommand(
      user,
      edition,
      fixtureId,
      await readJson(request, changeMatchResultWrite.maxBodyBytes),
    );
    if (result.publicChanged) {
      revalidateCommittedPath(`/tournaments/${edition}`, "layout");
      if (playoffFormat(edition))
        revalidateCommittedPath(`/admin/tournaments/${edition}`, "layout");
      await notifyLiveSnapshot(scheduleLiveChannel(edition));
      scheduleCommittedRankingRefresh();
    }
    return NextResponse.json(result.review, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return apiError(error);
  }
}

export async function GET(...args: Parameters<typeof readGET>) {
  return withFrontendReadRequest(() => readGET(...args));
}
