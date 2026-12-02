import { notFound, redirect } from "next/navigation";
import { PlayerDominanceGraph } from "@/components/player-dominance-graph";
import { getAppTranslations } from "@/i18n/server";
import { frontendTournaments } from "@/lib/frontend-data";
import { playerDominanceGraph } from "@/lib/player-dominance";
import { remotePage } from "@/lib/remote-page";
import { localBrowserUser } from "@/lib/auth/user";
import { remoteMode } from "@/lib/data-source";
import { publicSiteFeatures } from "@/lib/site-settings";

export async function generateMetadata() {
  const tr = await getAppTranslations();
  return { title: tr("Dominance graph") };
}

async function DominanceContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  if (!(await publicSiteFeatures()).dominanceEnabled) notFound();
  const query = await searchParams;
  if (query.edition === "") {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (key === "edition" || value === undefined) continue;
      for (const item of Array.isArray(value) ? value : [value]) {
        params.append(key, item);
      }
    }
    const search = params.toString();
    redirect(`/dominance${search ? `?${search}` : ""}`);
  }
  const editions = await frontendTournaments();
  if (
    Array.isArray(query.edition) ||
    (query.edition &&
      !editions.some((edition) => edition.slug === query.edition))
  )
    notFound();
  const edition = query.edition || undefined;
  const initialOsuId =
    typeof query.id === "string" &&
    /^[1-9]\d*$/.test(query.id) &&
    Number.isSafeInteger(Number(query.id))
      ? Number(query.id)
      : null;
  const [data, viewer] = await Promise.all([
    playerDominanceGraph(edition),
    remoteMode() ? null : localBrowserUser(),
  ]);
  return (
    <PlayerDominanceGraph
      key={`${edition ?? "all"}:${initialOsuId ?? "none"}`}
      data={data}
      initialOsuId={initialOsuId}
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
