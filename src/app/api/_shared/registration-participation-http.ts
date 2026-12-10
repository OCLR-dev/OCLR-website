import { NextResponse } from "next/server";
import { revalidateCommittedPath } from "@/lib/next-revalidation";
import { requireUser } from "@/lib/auth/user";
import { changeRegistrationParticipation } from "@/lib/staff";
import { apiError, readJson, requireSameOrigin } from "@/lib/http";

export type RegistrationParticipationContext = {
  params: Promise<{ edition: string; id: string }>;
};

export async function registrationParticipationResponse(
  request: Request,
  context: RegistrationParticipationContext,
  action: "remove" | "restore",
  maxBodyBytes: number,
) {
  try {
    requireSameOrigin(request);
    const actor = await requireUser();
    const { edition, id } = await context.params;
    const result = await changeRegistrationParticipation(
      actor,
      edition,
      id,
      action,
      await readJson(request, maxBodyBytes),
    );
    revalidateCommittedPath("/admin", "layout");
    revalidateCommittedPath("/players", "layout");
    revalidateCommittedPath(`/tournaments/${edition}`, "layout");
    revalidateCommittedPath("/dashboard");
    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return apiError(error);
  }
}
