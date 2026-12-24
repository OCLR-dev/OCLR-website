import { readBeatmapCacheCommand } from "@/lib/beatmap-cache-form";
import { requireUser } from "@/lib/auth/user";
import { archiveBeatmapCacheWrite } from "@/lib/beatmap-cache-contract";
import { apiError, requireSameOrigin } from "@/lib/http";
import {
  changeArchiveBeatmapCache,
  archiveBeatmapCacheStatus,
} from "@/lib/archive-cache-management";

export const runtime = "nodejs";
type Context = { params: Promise<{ edition: string; beatmapId: string }> };
const headers = { "Cache-Control": "private, no-store" };

export async function GET(_request: Request, { params }: Context) {
  try {
    const actor = await requireUser();
    const { edition, beatmapId } = await params;
    return Response.json(
      await archiveBeatmapCacheStatus(actor, edition, beatmapId),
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
    const { edition, beatmapId } = await params;
    const signal = AbortSignal.any([
      request.signal,
      AbortSignal.timeout(90_000),
    ]);
    const result = await changeArchiveBeatmapCache(
      actor,
      edition,
      beatmapId,
      () => readBeatmapCacheCommand(request, signal),
      signal,
    );
    return Response.json(result, {
      status: archiveBeatmapCacheWrite.successStatus,
      headers,
    });
  } catch (error) {
    return apiError(error);
  }
}
