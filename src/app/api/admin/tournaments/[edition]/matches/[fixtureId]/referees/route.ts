import { NextResponse } from "next/server";
import { notifyLiveSnapshot, scheduleLiveChannel } from "@/lib/live-snapshot";
import { revalidateCommittedPath } from "@/lib/next-revalidation";
import { requireUser } from "@/lib/auth/user";
import { assignFixtureReferees } from "@/lib/fixtures";
import { assignFixtureRefereesWrite } from "@/lib/fixture-write-contracts";
import { apiError, readJson, requireSameOrigin } from "@/lib/http";
export async function PATCH(
  request: Request,
  context: { params: Promise<{ edition: string; fixtureId: string }> },
) {
  try {
    requireSameOrigin(request);
    const actor = await requireUser();
    const { edition, fixtureId } = await context.params;
    const saved = await assignFixtureReferees(
      actor,
      edition,
      fixtureId,
      await readJson(request, assignFixtureRefereesWrite.maxBodyBytes),
    );
    revalidateCommittedPath(`/tournaments/${edition}/schedule`);
    await notifyLiveSnapshot(scheduleLiveChannel(edition));
    return NextResponse.json(saved, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return apiError(error);
  }
}
