import { notFound } from "next/navigation";
import { PlayerDominanceGraph } from "@/components/player-dominance-graph";
import { getAppTranslations } from "@/i18n/server";
import { frontendTournaments } from "@/lib/frontend-data";
import { playerDominanceGraph } from "@/lib/player-dominance";
import { remotePage } from "@/lib/remote-page";
import { localBrowserUser } from "@/lib/auth/user";
import { remoteMode } from "@/lib/data-source";

export async function generateMetadata() {
  const tr = await getAppTranslations();
  return { title: tr("Dominance graph") };
}

async function DominanceContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const editions = await frontendTournaments();
  if (
    Array.isArray(query.edition) ||
    (query.edition &&
      !editions.some((edition) => edition.slug === query.edition))
  )
    notFound();
  const edition = query.edition || undefined;
  const [data, viewer] = await Promise.all([
    playerDominanceGraph(edition),
    remoteMode() ? null : localBrowserUser(),
  ]);
  return (
    <PlayerDominanceGraph
      key={edition ?? "all"}
      data={data}
      viewerOsuId={viewer?.osuId ?? null}
      edition={edition ?? null}
      seasons={editions.map(({ slug, name }) => ({ slug, name }))}
    />
  );
}

export default function DominancePage(
  props: Parameters<typeof DominanceContent>[0],
) {
  return remotePage(() => DominanceContent(props));
}
