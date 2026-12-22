import { tournamentList } from "@/lib/tournament-reads";
import { remoteMode } from "@/lib/data-source";
import { previewCopy } from "@/lib/season-copy-server";
import { CreateTournamentForm } from "@/components/tournament-editor";
import { PageHeading } from "@/components/ui";
import { getAppTranslations } from "@/i18n/server";
import { authorizedPage } from "@/lib/auth/page";
import { assertReadCapability } from "@/lib/auth/staff";
import { requireUser } from "@/lib/auth/user";
import { remotePage } from "@/lib/remote-page";
export async function generateMetadata() {
  const tr = await getAppTranslations();
  return { title: tr("Create tournament") };
}

async function Issue271Page(source?: string) {
  const tr = await getAppTranslations();

  return authorizedPage(async () => {
    const actor = await requireUser();
    await assertReadCapability(actor, "configure_tournament");
    const sources = remoteMode()
      ? []
      : (await tournamentList(actor)).rows.map(({ slug, name }) => ({
          slug,
          name,
        }));
    const preview =
      source && sources.some((s) => s.slug === source)
        ? await previewCopy(actor, source)
        : undefined;
    return (
      <>
        <PageHeading
          eyebrow={tr("TOURNAMENT MANAGEMENT")}
          title={tr("Create tournament")}
        >
          {tr("Start with a name. Add details when you’re ready.")}
        </PageHeading>
        <CreateTournamentForm sources={sources} preview={preview} />
      </>
    );
  });
}

export default function Page({
  searchParams,
}: {
  searchParams: Promise<{ copyFrom?: string }>;
}) {
  return remotePage(async () => Issue271Page((await searchParams).copyFrom));
}
