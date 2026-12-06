import { requireBrowserSession } from "@/lib/auth/user";
import { listDeveloperTokens, createDeveloperToken } from "@/lib/developer-api";
import { createDeveloperTokenWrite } from "@/lib/developer-token-write-contract";
import { apiError, readJson, requireSameOrigin } from "@/lib/http";
export async function GET(request: Request) {
  try {
    const activeOnly = new URL(request.url).searchParams.get("active") === "1";
    return Response.json(
      await listDeveloperTokens(await requireBrowserSession(), { activeOnly }),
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
      createDeveloperTokenWrite.maxBodyBytes,
    );
    return Response.json(await createDeveloperToken(session, input), {
      status: createDeveloperTokenWrite.successStatus,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return apiError(error);
  }
}
