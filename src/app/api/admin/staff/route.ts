import { changeStaffRolesWrite } from "@/lib/staff-administration-write-contracts";
import { withFrontendReadRequest } from "@/lib/next-frontend-request";
import { notifyLiveSnapshot, scheduleLiveChannel } from "@/lib/live-snapshot";
import { revalidateCommittedPath } from "@/lib/next-revalidation";
import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/user";
import {
  changeStaffRole,
  changeStaffRoleSet,
  listStaffRoles,
} from "@/lib/staff-roles";
import { apiError, readJson, requireSameOrigin } from "@/lib/http";
async function readGET() {
  try {
    return NextResponse.json(await listStaffRoles(await requireUser()), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return apiError(error);
  }
}
export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const user = await requireUser();
    const input = await readJson(request, changeStaffRolesWrite.maxBodyBytes);
    const saved = await (input &&
    typeof input === "object" &&
    "action" in input &&
    input.action === "set_roles"
      ? changeStaffRoleSet(user, input)
      : changeStaffRole(user, input));
    revalidateCommittedPath("/docs/about");
    revalidateCommittedPath("/tournaments", "layout");
    const scopedSlugs = new Set<string>();
    if ("grants" in saved) {
      for (const grant of saved.grants)
        if (grant.editionSlug) scopedSlugs.add(grant.editionSlug);
    } else if (saved.editionSlug) {
      scopedSlugs.add(saved.editionSlug);
    }
    if (
      input &&
      typeof input === "object" &&
      "editionSlug" in input &&
      typeof input.editionSlug === "string" &&
      input.editionSlug
    ) {
      scopedSlugs.add(input.editionSlug);
    }
    for (const slug of scopedSlugs)
      await notifyLiveSnapshot(scheduleLiveChannel(slug));
    return NextResponse.json(saved, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return apiError(error);
  }
}

export async function GET(...args: Parameters<typeof readGET>) {
  return withFrontendReadRequest(() => readGET(...args));
}
