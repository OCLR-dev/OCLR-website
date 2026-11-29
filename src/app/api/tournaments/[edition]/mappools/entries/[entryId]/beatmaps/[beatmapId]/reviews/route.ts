import { NextResponse } from "next/server";
import { currentUser, requireUser } from "@/lib/auth/user";
import { remoteMode } from "@/lib/data-source";
import { apiError, readJson, requireSameOrigin } from "@/lib/http";
import { postMappoolReviewWrite } from "@/lib/mappool-review-write-contract";
import {
  postMappoolReview,
  publicMappoolReviews,
  type MappoolReviewTarget,
} from "@/lib/mappool-reviews";

type Context = { params: Promise<MappoolReviewTarget> };
const headers = { "Cache-Control": "private, no-store" };

export async function GET(_request: Request, { params }: Context) {
  try {
    const viewer = remoteMode() ? null : await currentUser();
    return NextResponse.json(
      await publicMappoolReviews(await params, viewer?.osuId),
      { headers },
    );
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(request: Request, { params }: Context) {
  try {
    requireSameOrigin(request);
    const actor = await requireUser();
    const input = await readJson(request, postMappoolReviewWrite.maxBodyBytes);
    return NextResponse.json(
      await postMappoolReview(actor, await params, input),
      { headers, status: postMappoolReviewWrite.successStatus },
    );
  } catch (error) {
    return apiError(error);
  }
}
