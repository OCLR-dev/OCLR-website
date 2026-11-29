import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/user";
import { apiError, readJson, requireSameOrigin } from "@/lib/http";
import {
  changeMappoolReview,
  type MappoolReviewTarget,
} from "@/lib/mappool-reviews";
import { editMappoolReviewWrite } from "@/lib/mappool-review-write-contract";

type Context = { params: Promise<MappoolReviewTarget & { messageId: string }> };

async function change(
  request: Request,
  { params }: Context,
  action: "edit" | "delete",
) {
  try {
    requireSameOrigin(request);
    const actor = await requireUser();
    const { messageId, ...target } = await params;
    const input = await readJson(request, editMappoolReviewWrite.maxBodyBytes);
    return NextResponse.json(
      await changeMappoolReview(actor, target, messageId, action, input),
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    return apiError(error);
  }
}

export async function PATCH(request: Request, context: Context) {
  return change(request, context, "edit");
}

export async function DELETE(request: Request, context: Context) {
  return change(request, context, "delete");
}
