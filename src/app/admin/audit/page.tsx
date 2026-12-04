import { AuditErrorView, AuditLogView } from "@/components/audit-log-view";
import { getAppTranslations } from "@/i18n/server";
import { auditLog } from "@/lib/audit";
import { authorizedPage } from "@/lib/auth/page";
import { requireStaff } from "@/lib/auth/staff-request";
import { HttpError } from "@/lib/http";
import { remotePage } from "@/lib/remote-page";
import { tournamentList } from "@/lib/tournament-reads";

export async function generateMetadata() {
  const tr = await getAppTranslations();
  return { title: tr("Audit log") };
}

async function Issue271Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const tr = await getAppTranslations();

  return authorizedPage(async () => {
    const actor = await requireStaff();
    let data;
    try {
      data = await auditLog(actor, await searchParams);
    } catch (error) {
      if (!(error instanceof HttpError) || error.status !== 400) throw error;
      return <AuditErrorView message={error.message} tr={tr} />;
    }
    const editions = (await tournamentList(actor)).rows;
    return <AuditLogView data={data} editions={editions} tr={tr} />;
  });
}

export default function Page(props: Parameters<typeof Issue271Page>[0]) {
  return remotePage(() => Issue271Page(props));
}
