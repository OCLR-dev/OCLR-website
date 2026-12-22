import { PlayoffStandings, PlayoffGuide } from "@/components/playoff-guide";
import { playoffStandings, playoffFormat } from "@/lib/playoff-format";
import { getPublicEdition } from "@/lib/content";
import { publicCompetition } from "@/lib/public-competition";
import { BracketView } from "@/components/bracket-view";
import { historicalPage } from "@/components/historical-archive";
import { EmptyState, PageHeading } from "@/components/ui";
import { getAppTranslations } from "@/i18n/server";
import { publicBracket } from "@/lib/brackets";
import { formatDate } from "@/lib/editions";
import { remotePage } from "@/lib/remote-page";
export async function generateMetadata() {
  const tr = await getAppTranslations();
  return { title: tr("Tournament bracket & results") };
}

async function Issue271Page({
  params,
}: {
  params: Promise<{ edition: string }>;
}) {
  const tr = await getAppTranslations();

  const { edition } = await params;
  const archivePage = await historicalPage(edition, "bracket");
  if (archivePage) return archivePage;
  const playoffs = (await getPublicEdition(edition))?.seasonSettings?.playoffs;
  const format = playoffFormat(edition, playoffs);
  const [bracket, competition] = await Promise.all([
    publicBracket(edition),
    format ? publicCompetition(edition) : null,
  ]);
  return (
    <>
      <PageHeading title={tr("Bracket & results")}>
        {bracket?.formatLabel}
      </PageHeading>
      <PlayoffStandings
        places={playoffStandings(
          edition,
          competition?.fixtures ?? [],
          playoffs,
        )}
      />
      {bracket ? (
        <>
          <p className="muted small">
            {tr("Updated ")}
            {tr(formatDate(bracket.updatedAt, "UTC", tr.locale))}{" "}
            {tr(" · Source:")}{" "}
            {bracket.source.url ? (
              <a
                className="context-link"
                href={bracket.source.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                {bracket.source.label} ↗
              </a>
            ) : (
              bracket.source.label
            )}
          </p>
          <BracketView bracket={bracket} />
          {format && <PlayoffGuide slug={edition} playoffs={playoffs} />}
        </>
      ) : (
        <EmptyState title={tr("Bracket awaiting publication")}>
          {tr(
            "The format and results are not yet published, or finalized team rosters are awaiting approval.",
          )}
        </EmptyState>
      )}
    </>
  );
}

export default function Page(props: Parameters<typeof Issue271Page>[0]) {
  return remotePage(() => Issue271Page(props));
}
