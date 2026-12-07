import { historicalPage } from "@/components/historical-archive";
import { PublicMappools } from "@/components/public-mappools";
import { EmptyState, PageHeading } from "@/components/ui";
import { getAppTranslations } from "@/i18n/server";
import { currentUser } from "@/lib/auth/user";
import { remoteMode } from "@/lib/data-source";
import { publicMappools } from "@/lib/mappool-reads";
import { publicMappoolReviewSummaries } from "@/lib/mappool-reviews";
import { publicMappoolReplays } from "@/lib/public-mappool-replays";
import { remotePage } from "@/lib/remote-page";
import { seasonPageTitle } from "@/lib/season-page-title";
export async function generateMetadata({
  params,
}: {
  params: Promise<{ edition: string }>;
}) {
  const tr = await getAppTranslations();
  return { title: seasonPageTitle((await params).edition, tr("Pools")) };
}
async function Issue271Page({
  params,
  searchParams,
}: {
  params: Promise<{ edition: string }>;
  searchParams: Promise<{ pool?: string | string[] }>;
}) {
  const tr = await getAppTranslations();
  const [{ edition }, query] = await Promise.all([params, searchParams]);
  const poolId = Array.isArray(query.pool) ? query.pool[0] : query.pool;
  const archivePage = await historicalPage(edition, "mappools", poolId);
  if (archivePage) return archivePage;
  const localReviews = !remoteMode();
  const [pools, replays, viewer, reviewSummaries] = await Promise.all([
    publicMappools(edition),
    publicMappoolReplays(edition),
    localReviews ? currentUser() : null,
    publicMappoolReviewSummaries(edition),
  ]);
  return (
    <>
      <PageHeading title={tr("Mappools")} />
      {pools.length ? (
        <PublicMappools
          pools={pools}
          initialPoolId={poolId}
          slug={edition}
          replays={replays}
          reviewViewer={localReviews ? { id: viewer?.osuId } : undefined}
          reviewSummaries={reviewSummaries}
        />
      ) : (
        <EmptyState title={tr("No mappools published")}>
          {tr("Organizers will release the approved maps here.")}
        </EmptyState>
      )}
    </>
  );
}

export default function Page(props: Parameters<typeof Issue271Page>[0]) {
  return remotePage(() => Issue271Page(props));
}
