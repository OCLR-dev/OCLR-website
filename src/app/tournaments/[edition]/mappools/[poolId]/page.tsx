import { competitionStageLabel } from "@/lib/competition-stage";
import { historicalPage } from "@/components/historical-archive";
import { MappoolBrowser } from "@/components/mappool-browser";
import { PublicMappoolLinks } from "@/components/public-mappool-links";
import { PageHeading } from "@/components/ui";
import { getAppTranslations } from "@/i18n/server";
import { currentUser } from "@/lib/auth/user";
import { remoteMode } from "@/lib/data-source";
import { publicMappools } from "@/lib/mappool-reads";
import { publicMappoolReplays } from "@/lib/public-mappool-replays";
import { remotePage } from "@/lib/remote-page";
import Link from "next/link";
import { notFound } from "next/navigation";
export async function generateMetadata() {
  const tr = await getAppTranslations();
  return { title: tr("Mappool") };
}

async function Issue271Page({
  params,
}: {
  params: Promise<{ edition: string; poolId: string }>;
}) {
  const tr = await getAppTranslations();

  const { edition, poolId } = await params;
  const archivePage = await historicalPage(edition, "pool", poolId);
  if (archivePage) return archivePage;
  const [pool] = await publicMappools(edition, poolId);
  if (!pool) notFound();
  const localReviews = !remoteMode();
  const [replays, viewer] = await Promise.all([
    publicMappoolReplays(edition, pool.id),
    localReviews ? currentUser() : null,
  ]);
  return (
    <>
      <Link className="context-link" href={`/tournaments/${edition}/mappools`}>
        {tr("← All mappools")}
      </Link>
      <PageHeading
        eyebrow={`${tr(competitionStageLabel(pool.stage))} / ${pool.roundName}`}
        title={pool.name}
      >
        {tr("Published · Last updated ")}
        {pool.updatedAt.toISOString()}
      </PageHeading>
      {(pool.showcaseVodUrl || pool.mappackUrl) && (
        <div className="actions">
          <PublicMappoolLinks
            showcaseVodUrl={pool.showcaseVodUrl}
            mappackUrl={pool.mappackUrl}
          />
        </div>
      )}
      <MappoolBrowser
        slug={edition}
        pool={pool}
        replays={replays}
        reviewViewer={localReviews ? { id: viewer?.osuId } : undefined}
      />
    </>
  );
}

export default function Page(props: Parameters<typeof Issue271Page>[0]) {
  return remotePage(() => Issue271Page(props));
}
