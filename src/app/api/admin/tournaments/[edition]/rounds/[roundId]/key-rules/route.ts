import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/user";
import { roundKeyRulesWrite } from "@/lib/fixture-write-contracts";
import { apiError, readJson, requireSameOrigin } from "@/lib/http";
import { revalidateCommittedPath } from "@/lib/next-revalidation";
import { saveRoundKeyRules } from "@/lib/round-key-rules";

export async function POST(
  request: Request,
  context: { params: Promise<{ edition: string; roundId: string }> },
) {
  try {
    requireSameOrigin(request);
    const actor = await requireUser();
    const { edition, roundId } = await context.params;
    const result = await saveRoundKeyRules(
      actor,
      edition,
      roundId,
      await readJson(request, roundKeyRulesWrite.maxBodyBytes),
    );
    revalidateCommittedPath(`/admin/tournaments/${edition}`, "layout");
    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return apiError(error);
  }
}
