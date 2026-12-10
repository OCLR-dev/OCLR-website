import { withFrontendReadRequest } from "@/lib/next-frontend-request";
import { notifyLiveSnapshot, scheduleLiveChannel } from "@/lib/live-snapshot";
import {
  revalidateCommittedPath,
  scheduleCommittedRankingRefresh,
} from "@/lib/next-revalidation";
import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/user";
import { fixtureCommand } from "@/lib/fixtures";
import { staffFixtures } from "@/lib/fixture-reads";
import { previewFixtureForceDelete } from "@/lib/fixture-force-delete";
import { previewGroupSchedule } from "@/lib/group-schedule";
import { previewKnockout } from "@/lib/knockout-schedule";
import { changeFixturesWrite } from "@/lib/fixture-write-contracts";
import { apiError, readJson, requireSameOrigin } from "@/lib/http";
async function readGET(
  _request: Request,
  context: { params: Promise<{ edition: string }> },
) {
  try {
    const user = await requireUser();
    const { edition } = await context.params;
    return NextResponse.json(await staffFixtures(user, edition), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return apiError(error);
  }
}
export async function POST(
  request: Request,
  context: { params: Promise<{ edition: string }> },
) {
  try {
    requireSameOrigin(request);
    const user = await requireUser();
    const { edition } = await context.params;
    const input = await readJson(request, changeFixturesWrite.maxBodyBytes);
    if (input && typeof input === "object" && "action" in input) {
      if (input.action === "preview_force_delete")
        return NextResponse.json(
          await previewFixtureForceDelete(user, edition, input),
          { headers: { "Cache-Control": "no-store" } },
        );
      if (input.action === "preview_group_schedule")
        return NextResponse.json(
          await previewGroupSchedule(user, edition, input),
          {
            headers: { "Cache-Control": "no-store" },
          },
        );
      if (input.action === "preview_knockout")
        return NextResponse.json(await previewKnockout(user, edition, input), {
          headers: { "Cache-Control": "no-store" },
        });
    }
    const result = await fixtureCommand(user, edition, input);
    revalidateCommittedPath(`/admin/tournaments/${edition}`, "layout");
    revalidateCommittedPath(`/tournaments/${edition}`, "layout");
    await notifyLiveSnapshot(scheduleLiveChannel(edition));
    scheduleCommittedRankingRefresh();
    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return apiError(error);
  }
}

export async function GET(...args: Parameters<typeof readGET>) {
  return withFrontendReadRequest(() => readGET(...args));
}
