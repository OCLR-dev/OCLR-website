import { withFrontendReadRequest } from "@/lib/next-frontend-request";
import {
  revalidateCommittedPath,
  scheduleCommittedRankingRefresh,
} from "@/lib/next-revalidation";
import { NextResponse } from "next/server";
import { requireStaff } from "@/lib/auth/staff-request";
import { captainSetup } from "@/lib/captain-reads";
import { changeCaptainsWrite } from "@/lib/draft-setup-write-contracts";
import { apiError, readJson, requireSameOrigin } from "@/lib/http";
async function readGET(
  _request: Request,
  context: { params: Promise<{ edition: string }> },
) {
  try {
    const actor = await requireStaff();
    const { edition } = await context.params;
    return NextResponse.json(await captainSetup(actor, edition), {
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
    const actor = await requireStaff();
    const { edition } = await context.params;
    const input = await readJson(request, changeCaptainsWrite.maxBodyBytes);
    const { updateCaptains } = await import("@/lib/captains");
    const saved = await updateCaptains(actor, edition, input);
    revalidateCommittedPath(`/tournaments/${edition}`, "layout");
    scheduleCommittedRankingRefresh();
    return NextResponse.json(saved, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return apiError(error);
  }
}

export async function GET(...args: Parameters<typeof readGET>) {
  return withFrontendReadRequest(() => readGET(...args));
}
