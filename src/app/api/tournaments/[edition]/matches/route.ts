import { withFrontendReadRequest } from "@/lib/next-frontend-request";
import { NextResponse } from "next/server";
import { publicCompetition } from "@/lib/public-competition";
import { liveSnapshot, scheduleLiveChannel } from "@/lib/live-snapshot";
import { apiError, HttpError } from "@/lib/http";

async function readSnapshot(edition: string) {
  try {
    const data = await publicCompetition(edition);
    if (!data) throw new HttpError(404, "Edition not found.");
    return NextResponse.json(
      { fixtures: data.fixtures, groups: data.groups },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return apiError(error);
  }
}

async function readGET(
  request: Request,
  context: { params: Promise<{ edition: string }> },
) {
  const { edition } = await context.params;
  return liveSnapshot(request, scheduleLiveChannel(edition), () =>
    readSnapshot(edition),
  );
}

export async function GET(...args: Parameters<typeof readGET>) {
  return withFrontendReadRequest(() => readGET(...args));
}
