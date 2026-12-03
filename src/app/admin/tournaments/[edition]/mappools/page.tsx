import { MappoolEditor } from "@/components/mappool-editor";
import { PageHeading } from "@/components/ui";
import { getAppTranslations } from "@/i18n/server";
import { authorizedPage } from "@/lib/auth/page";
import { canRead, hasCapability, permits, staffAccess } from "@/lib/auth/staff";
import { requireUser } from "@/lib/auth/user";
import { remoteMode } from "@/lib/data-source";
import {
  draftMapCommentCounts,
  draftMapRecentComments,
} from "@/lib/mappool-discussion";
import { mappoolWorkspace } from "@/lib/mappool-reads";
import { mappoolSuggesterEditorData } from "@/lib/mappool-suggesters";
import { remotePage } from "@/lib/remote-page";
export async function generateMetadata() {
  const tr = await getAppTranslations();
  return { title: tr("Manage mappools") };
}

async function Issue271Page({
  params,
}: {
  params: Promise<{ edition: string }>;
}) {
  const tr = await getAppTranslations();

  return authorizedPage(async () => {
    const actor = await requireUser();
    const { edition } = await params;
    const data = await mappoolWorkspace(actor, edition);
    const suggesters = await mappoolSuggesterEditorData(
      actor,
      edition,
      data.entries,
    );
    const grants = remoteMode() ? [] : await staffAccess(actor);
    const draftIds = new Set(
      data.pools.filter((pool) => !pool.publishedAt).map(({ id }) => id),
    );
    const draftBeatmapIds = [
      ...new Set(
        data.entries
          .filter((entry) => draftIds.has(entry.poolId))
          .map(({ beatmapId }) => beatmapId),
      ),
    ];
    const draftDiscussion =
      draftIds.size && canRead(grants, "select_mappools", edition)
        ? {
            viewerId: actor.osuId,
            writable: permits(grants, "select_mappools", edition),
            counts: await draftMapCommentCounts(edition, draftBeatmapIds),
            recent: await draftMapRecentComments(edition, draftBeatmapIds),
          }
        : undefined;
    return (
      <>
        <PageHeading
          eyebrow={tr("COMPETITION MAPS")}
          title={tr("Mappool management")}
        />
        <MappoolEditor
          slug={edition}
          data={data}
          readOnlyMaps={!suggesters}
          suggesters={suggesters}
          draftDiscussion={draftDiscussion}
          canConfigureShowcase={await hasCapability(
            actor,
            "configure_tournament",
            edition,
          )}
          canPlayReplays={!remoteMode()}
          canManageReplays={await hasCapability(
            actor,
            "manage_replays",
            edition,
          )}
        />
      </>
    );
  });
}

export default function Page(props: Parameters<typeof Issue271Page>[0]) {
  return remotePage(() => Issue271Page(props));
}
