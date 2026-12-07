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
  mappoolSlotCommentCounts,
  mappoolSlotRecentComments,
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
    const beatmapIds = [
      ...new Set(data.entries.map(({ beatmapId }) => beatmapId)),
    ];
    const poolIds = data.pools.map(({ id }) => id);
    const canReadDiscussion = canRead(grants, "select_mappools", edition);
    const canWriteDiscussion = permits(grants, "select_mappools", edition);
    const draftDiscussion =
      beatmapIds.length && canReadDiscussion
        ? {
            viewerId: actor.osuId,
            writable: canWriteDiscussion,
            counts: await draftMapCommentCounts(edition, beatmapIds),
            recent: await draftMapRecentComments(edition, beatmapIds),
          }
        : undefined;
    const slotDiscussion =
      data.entries.length && canReadDiscussion
        ? {
            viewerId: actor.osuId,
            writable: canWriteDiscussion,
            counts: await mappoolSlotCommentCounts(edition, poolIds),
            recent: await mappoolSlotRecentComments(edition, poolIds),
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
          slotDiscussion={slotDiscussion}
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
