import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/user";
import { apiError, readJson, requireSameOrigin } from "@/lib/http";
import {
  changeMappoolSlotComments,
  mappoolSlotComments,
} from "@/lib/mappool-discussion";
import { changeMappoolSlotDiscussionWrite } from "@/lib/mappool-write-contracts";
import { withFrontendReadRequest } from "@/lib/next-frontend-request";

type Context = {
  params: Promise<{
    edition: string;
    poolId: string;
    category: string;
    position: string;
  }>;
};

export async function GET(_request: Request, context: Context) {
  return withFrontendReadRequest(async () => {
    try {
      const actor = await requireUser();
      const { edition, poolId, category, position } = await context.params;
      const result = await mappoolSlotComments(
        actor,
        edition,
        poolId,
        category,
        position,
      );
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
    const { edition, poolId, category, position } = await context.params;
    const result = await changeMappoolSlotComments(
      actor,
      edition,
      poolId,
      category,
      position,
      await readJson(request, changeMappoolSlotDiscussionWrite.maxBodyBytes),
    );
    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return apiError(error);
  }
}
