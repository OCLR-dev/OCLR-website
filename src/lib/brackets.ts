import defaultBrackets from "@/content/brackets.json" with { type: "json" };
import { readFileSync } from "node:fs";
import type { ResolvedMatch } from "./bracket-model";
import { progressionColumns } from "./bracket-routing";
import { archiveBracket } from "./archive-bracket";
import { readArchiveProgression } from "./archive-progression";
import {
  bracketTeamIds,
  bracketsSchema,
  resolveBracket,
} from "./bracket-model";
import { getPublicEdition } from "./content";
import { remoteMode } from "./data-source";
import { frontendResource } from "./frontend-resource";
import { recordedArchiveMatch } from "./historical-archive";
import { publicCompetition } from "./public-competition";
import { publicMatchHref, publicMatchReferences } from "./public-url-aliases";
import { publishedTeams } from "./team-reads";
import type { ExplicitReadData } from "./explicit-read-contracts";
type PublicBracket = ExplicitReadData<"publicBracket">;
export function getBrackets() {
  const file = process.env.OCLR_BRACKETS_FILE;
  return bracketsSchema.parse(
    file
      ? JSON.parse(readFileSync(/* turbopackIgnore: true */ file, "utf8"))
      : defaultBrackets,
  );
}
async function databasePublicBracket(slug: string): Promise<PublicBracket> {
  const edition = await getPublicEdition(slug);
  if (!edition) return null;
  if (edition.archive) {
    const plan = await readArchiveProgression(slug);
    if (plan) {
      const references = publicMatchReferences(
        edition.archive.matches.filter(recordedArchiveMatch),
      );
      const bracket = archiveBracket(
        edition.archive,
        (id) => publicMatchHref(slug, references.referenceFor(id)),
        plan,
      );
      const groups = bracket?.groups.filter((group) => group.showAdvancement);
      if (bracket && groups?.length) return { ...bracket, groups };
    }
  }
  const competition = await publicCompetition(slug);
  if (competition?.databaseAuthority) {
    const references = publicMatchReferences(competition.fixtures);
    const fixtures = competition.fixtures.filter((f) => f.stage === "knockout");
    if (!fixtures.length) return null;
    const rounds = [...new Set(fixtures.map((f) => f.roundId))].map((id) => {
      const matches = fixtures.filter((f) => f.roundId === id);
      return {
        id,
        label: matches[0].roundName,
        matches: matches.map((f): ResolvedMatch => ({
          id: f.id,
          label: f.label,
          status: f.result ? "completed" : "pending",
          slots: [f.home, f.away].map((s) => ({
            teamId: s.team?.id ?? null,
            avatarKey: s.team?.avatarKey ?? null,
            label: s.label,
            sourceMatchId: s.sourceId,
            kind: s.outcome ?? (s.team ? "team" : "tba"),
          })) as ResolvedMatch["slots"],
          scores: f.result
            ? [f.result.homeWins, f.result.awayWins]
            : [null, null],
          winnerSlot: f.result?.winnerTeamId
            ? f.result.winnerTeamId === f.home.team?.id
              ? 0
              : 1
            : null,
          note: f.result?.publicNote
            ? f.result.publicNote.slice(0, 500)
            : f.status === "cancelled"
              ? "Cancelled; no winner assumed."
              : !f.confirmed
                ? "Awaiting fixture confirmation."
                : null,
          detailsUrl: publicMatchHref(slug, references.referenceFor(f.id)),
        })),
      };
    });
    return {
      editionSlug: slug,
      published: true,
      formatLabel: "Knockout Stage · configured fixture progression",
      source: { label: "Approved published OCLR results", url: null },
      updatedAt: fixtures
        .map((f) => f.updatedAt)
        .sort()
        .at(-1)!,
      groups: [
        {
          id: "knockout",
          label: "Knockout Stage",
          showAdvancement: fixtures.some(
            (f) => f.home.outcome || f.away.outcome,
          ),
          rounds: progressionColumns(rounds),
        },
      ],
    } satisfies NonNullable<PublicBracket>;
  }
  const bracket = getBrackets().find(
    (b) => b.editionSlug === slug && b.published,
  );
  if (!bracket) return null;
  const teams = (await publishedTeams(slug)).filter(
    (t) => t.finalized && t.members !== null,
  );
  if (bracketTeamIds(bracket).some((id) => !teams.some((t) => t.id === id)))
    return null;
  return resolveBracket(bracket, teams);
}
export async function publicBracket(slug: string): Promise<PublicBracket> {
  if (remoteMode()) {
    return frontendResource<PublicBracket>("publicBracket", { slug });
  }
  return databasePublicBracket(slug);
}
