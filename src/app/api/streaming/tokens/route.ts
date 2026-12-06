import { requireBrowserSession } from "@/lib/auth/user";
import { listStreamingTokens, createStreamingToken } from "@/lib/streaming-api";
import { apiError, readJson, requireSameOrigin } from "@/lib/http";
import { createStreamingAccessWrite } from "@/lib/streaming-write-contract";
export async function GET(request: Request) {
  try {
    const query = new URL(request.url).searchParams;
    return Response.json(
      await listStreamingTokens(
        await requireBrowserSession(),
        query.get("edition") ?? "",
        { activeOnly: query.get("active") === "1" },
      ),
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return apiError(error);
  }
}
export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const session = await requireBrowserSession();
    const input = await readJson(
      request,
      createStreamingAccessWrite.maxBodyBytes,
    );
    return Response.json(await createStreamingToken(session, input), {
      status: createStreamingAccessWrite.successStatus,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return apiError(error);
  }
}
