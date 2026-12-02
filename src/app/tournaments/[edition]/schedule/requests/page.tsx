import { ScheduleManager } from "@/components/schedule-manager";
import { PageHeading } from "@/components/ui";
import { getAppTranslations } from "@/i18n/server";
import { authorizedPage } from "@/lib/auth/page";
import { requireUser } from "@/lib/auth/user";
import { scheduleWorkspace } from "@/lib/schedule-reads";
export async function generateMetadata() {
  const tr = await getAppTranslations();
  return {
    title: tr("Schedule requests"),
    robots: { index: false, follow: false },
  };
}
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ edition: string }>;
  searchParams: Promise<{ fixture?: string | string[] }>;
}) {
  return authorizedPage(async () => {
    const actor = await requireUser();
    const { edition } = await params;
    const { fixture } = await searchParams;
    const tr = await getAppTranslations();
    const data = await scheduleWorkspace(actor, edition);
    return (
      <>
        <PageHeading title={tr("Schedule requests")} />
        <ScheduleManager
          key={typeof fixture === "string" ? fixture : edition}
          slug={edition}
          data={data}
          initialFixtureId={typeof fixture === "string" ? fixture : undefined}
        />
      </>
    );
  });
}
