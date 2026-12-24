import { readBeatmapCacheCommand } from "@/lib/beatmap-cache-form";
import { requireUser } from "@/lib/auth/user";
import { beatmapCacheWrite } from "@/lib/beatmap-cache-contract";
import { apiError, requireSameOrigin } from "@/lib/http";
import {
  changeMappoolBeatmapCache,
  mappoolBeatmapCacheStatus,
} from "@/lib/mappool-beatmap-cache";

export const runtime = "nodejs";
type Context = { params: Promise<{ edition: string; entryId: string }> };
const headers = { "Cache-Control": "private, no-store" };

export async function GET(_request: Request, { params }: Context) {
  try {
    const actor = await requireUser();
    const { edition, entryId } = await params;
    return Response.json(
      await mappoolBeatmapCacheStatus(actor, edition, entryId),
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
    const { edition, entryId } = await params;
    const signal = AbortSignal.any([
      request.signal,
      AbortSignal.timeout(90_000),
    ]);
    const result = await changeMappoolBeatmapCache(
      actor,
      edition,
      entryId,
      () => readBeatmapCacheCommand(request, signal),
      signal,
    );
    return Response.json(result, {
      status: beatmapCacheWrite.successStatus,
      headers,
    });
  } catch (error) {
    return apiError(error);
  }
}
