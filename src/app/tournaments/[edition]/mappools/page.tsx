import { getPublicEdition } from "@/lib/content";
import { playoffFormat } from "@/lib/playoff-format";
import { publicCompetition } from "@/lib/public-competition";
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
function firstQueryValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

async function Issue271Page({
  params,
  searchParams,
}: {
  params: Promise<{ edition: string }>;
  searchParams: Promise<{
    pool?: string | string[];
    bid?: string | string[];
    slot?: string | string[];
    comment?: string | string[];
  }>;
}) {
  const tr = await getAppTranslations();
  const [{ edition }, query] = await Promise.all([params, searchParams]);
  const poolId = firstQueryValue(query.pool);
  const bid = firstQueryValue(query.bid);
  const slot = firstQueryValue(query.slot);
  const comment = firstQueryValue(query.comment);
  const archivePage = await historicalPage(
    edition,
    "mappools",
    poolId,
    undefined,
    { bid, slot, comment: comment === "true" },
  );
  if (archivePage) return archivePage;
  const localReviews = !remoteMode();
  const playoffs = (await getPublicEdition(edition))?.seasonSettings?.playoffs;
  const format = playoffFormat(edition, playoffs);
  const [pools, replays, viewer, reviewSummaries, competition] =
    await Promise.all([
      publicMappools(edition),
      publicMappoolReplays(edition),
      localReviews ? currentUser() : null,
      publicMappoolReviewSummaries(edition),
      format ? publicCompetition(edition) : null,
    ]);
  const playoffPools: Record<string, string> = {};
  if (format) {
    for (const match of competition?.fixtures ?? []) {
      if (match.stage !== "knockout" || !match.pool) continue;
      const game = format.games.find((g) => g.label === match.label);
      if (game) playoffPools[match.pool.id] = format.pools[game.pool];
    }
  }
  return pools.length ? (
    <PublicMappools
      pools={pools}
      playoffs={playoffs}
      playoffPools={playoffPools}
      initialPoolId={poolId}
      initialBid={bid}
      initialSlot={slot}
      initialComment={comment === "true"}
      slug={edition}
      replays={replays}
      reviewViewer={localReviews ? { id: viewer?.osuId } : undefined}
      reviewSummaries={reviewSummaries}
    />
  ) : (
    <>
      <PageHeading title={tr("Mappools")} />
      <EmptyState title={tr("No mappools published")}>
        {tr("Organizers will release the approved maps here.")}
      </EmptyState>
    </>
  );
}

export default function Page(props: Parameters<typeof Issue271Page>[0]) {
  return remotePage(() => Issue271Page(props));
}
