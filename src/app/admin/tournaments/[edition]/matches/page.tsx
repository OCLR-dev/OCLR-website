import { redirect } from "next/navigation";
import { FixtureManager } from "@/components/fixture-manager";
import { StreamingManager } from "@/components/streaming-manager";
import { PageHeading } from "@/components/ui";
import { getAppTranslations } from "@/i18n/server";
import { authorizedPage } from "@/lib/auth/page";
import { canRead, permits, staffAccess } from "@/lib/auth/staff";
import { requireUser } from "@/lib/auth/user";
import { publicBracket } from "@/lib/brackets";
import { staffFixtures } from "@/lib/fixture-reads";
import { remotePage } from "@/lib/remote-page";
import { canViewStreaming } from "@/lib/streaming-staff";
import { streamingWorkspace } from "@/lib/streaming-workspace";
export async function generateMetadata() {
  const tr = await getAppTranslations();
  return { title: tr("Competition fixtures") };
}

async function Issue271Page({
  params,
  searchParams,
}: {
  params: Promise<{ edition: string }>;
  searchParams: Promise<{ view?: string }>;
}) {
  const tr = await getAppTranslations();

  return authorizedPage(async () => {
    const actor = await requireUser();
    const { edition } = await params;
    const access = await staffAccess(actor);
    if (
      canViewStreaming(access, edition) &&
      !canRead(access, "manage_fixtures", edition) &&
      !canRead(access, "record_results", edition)
    ) {
      const data = await streamingWorkspace(actor, edition);
      return (
        <>
          <PageHeading
            eyebrow={tr("COMPETITION")}
            title={tr("Streaming tasks")}
          />
          <StreamingManager slug={edition} data={data} />
        </>
      );
    }
    const [data, bracketData] = await Promise.all([
      staffFixtures(actor, edition),
      publicBracket(edition).catch(() => null),
    ]);
    if (
      (await searchParams)?.view === "configuration" &&
      (data.canManage || data.canViewAll)
    )
      redirect(`/admin/tournaments/${edition}/rounds#competition`);
    const bracketScores: Record<
      string,
      { scores: [number | null, number | null]; winnerSlot: 0 | 1 | null }
    > = {};
    if (bracketData) {
      for (const group of bracketData.groups) {
        for (const round of group.rounds) {
          for (const match of round.matches) {
            if (
              match.scores[0] !== null ||
              match.scores[1] !== null ||
              match.winnerSlot !== null
            ) {
              bracketScores[match.id] = {
                scores: match.scores,
                winnerSlot: match.winnerSlot,
              };
            }
          }
        }
      }
    }
    return (
      <>
        <PageHeading
          eyebrow={tr("COMPETITION")}
          title={
            data.canManage
              ? tr("Fixtures & results")
              : tr("My assigned matches")
          }
        />
        <FixtureManager
          slug={edition}
          data={data}
          canApproveResults={permits(access, "approve_results", edition)}
          bracketScores={bracketScores}
        />
      </>
    );
  });
}

export default function Page(props: Parameters<typeof Issue271Page>[0]) {
  return remotePage(() => Issue271Page(props));
}
