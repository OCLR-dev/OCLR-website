import { TournamentsDirectory } from "@/components/tournaments-directory";
import { PageHeading } from "@/components/ui";
import { getAppTranslations } from "@/i18n/server";
import { registrationStateLabel } from "@/i18n/registration-state";
import { authorizedPage } from "@/lib/auth/page";
import { requireUser } from "@/lib/auth/user";
import { formatDate } from "@/lib/editions";
import { remotePage } from "@/lib/remote-page";
import { tournamentList } from "@/lib/tournament-reads";

export async function generateMetadata() {
  const tr = await getAppTranslations();
  return { title: tr("Tournament management") };
}

async function Issue271Page() {
  const tr = await getAppTranslations();

  return authorizedPage(async () => {
    const data = await tournamentList(await requireUser());
    const rows = data.rows.map((r) => ({
      slug: r.slug,
      name: r.name,
      season: r.season ?? null,
      status: r.status,
      published: r.published,
      registrationState: r.registrationState,
      registrationLabel: registrationStateLabel(r.registrationState, tr),
      registrationWindow: r.registration
        ? `${tr(formatDate(r.registration.opensAt, r.timeZone, tr.locale))} — ${tr(formatDate(r.registration.closesAt, r.timeZone, tr.locale))}`
        : tr("Not configured"),
      updatedLabel: tr(formatDate(r.updatedAt, r.timeZone, tr.locale)),
      links: r.links,
    }));

    return (
      <>
        <PageHeading
          eyebrow={tr("OCLR OPERATIONS")}
          title={tr("Tournament management")}
        />
        <TournamentsDirectory rows={rows} canCreate={data.canCreate} />
      </>
    );
  });
}

export default function Page() {
  return remotePage(Issue271Page);
}
