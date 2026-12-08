import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/user";
import { organizerKeyRulesTemplateWrite } from "@/lib/fixture-write-contracts";
import { apiError, readJson, requireSameOrigin } from "@/lib/http";
import { revalidateCommittedPath } from "@/lib/next-revalidation";
import { saveOrganizerKeyRulesTemplate } from "@/lib/round-key-rules";

export async function POST(
  request: Request,
  context: { params: Promise<{ edition: string }> },
) {
  try {
    requireSameOrigin(request);
    const actor = await requireUser();
    const { edition } = await context.params;
    const result = await saveOrganizerKeyRulesTemplate(
      actor,
      edition,
      await readJson(request, organizerKeyRulesTemplateWrite.maxBodyBytes),
    );
    revalidateCommittedPath(`/admin/tournaments/${edition}/rounds`);
    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return apiError(error);
  }
}
