import Link from "next/link";
import { ScheduleManager } from "@/components/schedule-manager";
import { PageHeading } from "@/components/ui";
import { getAppTranslations } from "@/i18n/server";
import { authorizedPage } from "@/lib/auth/page";
import { requireUser } from "@/lib/auth/user";
import { assertCapability } from "@/lib/auth/staff";
import { scheduleWorkspace } from "@/lib/schedule-reads";

export async function generateMetadata() {
  const tr = await getAppTranslations();
  return { title: tr("Review schedule requests") };
}

export default async function Page({
  params,
}: {
  params: Promise<{ edition: string }>;
}) {
  return authorizedPage(async () => {
    const actor = await requireUser();
    const { edition } = await params;
    await assertCapability(actor, "manage_fixtures", edition);
    const tr = await getAppTranslations();
    return (
      <div className="schedule-review-page">
        <div className="schedule-review-page-head">
          <PageHeading
            eyebrow={tr("COMPETITION")}
            title={tr("Review schedule requests")}
          >
            {tr(
              "Only matches with schedule requests are listed here. Review captain proposals, confirm staffing, and approve or reject time changes.",
            )}
          </PageHeading>
          <Link
            className="button secondary schedule-back-btn"
            href={`/admin/tournaments/${edition}/matches`}
          >
            {tr("← Back to fixtures & results")}
          </Link>
        </div>
        <ScheduleManager
          review
          slug={edition}
          data={await scheduleWorkspace(actor, edition)}
        />
      </div>
    );
  });
}
