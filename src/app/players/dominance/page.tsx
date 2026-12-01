import { notFound } from "next/navigation";
import { PlayerDominanceGraph } from "@/components/player-dominance-graph";
import styles from "@/components/player-dominance-graph.module.css";
import { EmptyState, PageHeading } from "@/components/ui";
import { getAppTranslations } from "@/i18n/server";
import { frontendTournaments } from "@/lib/frontend-data";
import { playerDominanceGraph } from "@/lib/player-dominance";
import { remotePage } from "@/lib/remote-page";

export async function generateMetadata() {
  const tr = await getAppTranslations();
  return { title: tr("3D dominance graph") };
}

async function DominanceContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const tr = await getAppTranslations();
  const query = await searchParams;
  const editions = await frontendTournaments();
  if (
    Array.isArray(query.edition) ||
    (query.edition &&
      !editions.some((edition) => edition.slug === query.edition))
  )
    notFound();
  const edition = query.edition || undefined;
  const data = await playerDominanceGraph(edition);
  return (
    <>
      <PageHeading title={tr("3D dominance graph")}>
        {tr("Explore player dominance through published team map results.")}
      </PageHeading>
      <form
        action="/players/dominance"
        method="get"
        className={styles.seasonPicker}
      >
        <label htmlFor="dominance-edition">{tr("Season")}</label>
        <select
          id="dominance-edition"
          name="edition"
          defaultValue={edition ?? ""}
        >
          <option value="">{tr("All seasons")}</option>
          {editions.map((item) => (
            <option key={item.slug} value={item.slug}>
              {item.name}
            </option>
          ))}
        </select>
        <button type="submit" className="button secondary">
          {tr("Apply")}
        </button>
      </form>
      {data.unavailableEditions.length > 0 && (
        <p className="notice" role="status">
          {tr("Some tournament records are temporarily unavailable.")}{" "}
          {tr("Missing records can change connections, roots and factions.")}{" "}
          {data.unavailableEditions
            .map(
              (slug) =>
                editions.find((item) => item.slug === slug)?.name ?? slug,
            )
            .join(" · ")}
        </p>
      )}
      {data.nodes.length ? (
        <PlayerDominanceGraph
          key={edition ?? "all"}
          data={data}
          edition={edition ?? null}
        />
      ) : (
        <EmptyState title={tr("No matching relationship records yet.")}>
          {tr(
            "Public player directories and reviewed map appearances are needed to build this graph.",
          )}
        </EmptyState>
      )}
    </>
  );
}

export default function DominancePage(
  props: Parameters<typeof DominanceContent>[0],
) {
  return remotePage(() => DominanceContent(props));
}
