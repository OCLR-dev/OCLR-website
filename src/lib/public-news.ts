import { publicSeasonSettings } from "./season-settings";
import { db } from "@/db";
import { mappools, tournamentRounds, tournamentStages } from "@/db/schema";
import { english, type AppTranslator } from "@/i18n/translate";
import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { cache } from "react";
import { getAnnouncements } from "./announcements";
import { privacyReady } from "./auth/config";
import { remoteMode } from "./data-source";
import { formatDate } from "./editions";
import { frontendResource } from "./frontend-resource";
import { publicCompetition } from "./public-competition";
import {
  projectPublicNews,
  publishesTournamentNews,
  type OfficialNewsEvent,
} from "./public-news-model";
import {
  publicMappoolHref,
  publicMappoolReferences,
  publicMatchHref,
  publicMatchReferences,
} from "./public-url-aliases";
import { readTournaments } from "./tournament-reads";
import type { ExplicitReadData } from "./explicit-read-contracts";
type PublicNewsModel = ExplicitReadData<"publicNewsModel">;
async function loadNews(
  now: Date,
  tr: AppTranslator,
): Promise<PublicNewsModel> {
  const editions = await readTournaments(true);
  const newsEditions = editions.filter((r) =>
    publishesTournamentNews(r.edition),
  );
  const events: OfficialNewsEvent[] = [];
  if (newsEditions.length) {
    const pools = await db()
      .select({
        id: mappools.id,
        slug: mappools.editionSlug,
        name: mappools.name,
        at: mappools.publishedAt,
        roundName: tournamentRounds.name,
        stage: tournamentStages.kind,
      })
      .from(mappools)
      .innerJoin(tournamentRounds, eq(tournamentRounds.id, mappools.roundId))
      .innerJoin(
        tournamentStages,
        eq(tournamentStages.id, tournamentRounds.stageId),
      )
      .where(
        and(
          isNotNull(mappools.publishedAt),
          inArray(
            mappools.editionSlug,
            newsEditions.map((r) => r.edition.slug),
          ),
        ),
      );
    for (const [slug, editionPools] of Object.entries(
      Object.groupBy(pools, (p) => p.slug),
    )) {
      const references = publicMappoolReferences(editionPools ?? []);
      for (const p of editionPools ?? [])
        events.push({
          editionSlug: slug,
          kind: "mappool" as const,
          id: p.id,
          title: tr("Mappool released: {name}", { name: p.name }),
          summary: tr("{name} for {round} is published.", {
            name: p.name,
            round: p.roundName,
          }),
          at: p.at!.toISOString(),
          url: publicMappoolHref(slug, references.referenceFor(p.id)),
        });
    }
    // Reuse the existing privacy/progression projection; never publish imported or unapproved scores.
    const competitions: {
      slug: string;
      data: Awaited<ReturnType<typeof publicCompetition>>;
    }[] = [];
    for (const { edition } of newsEditions)
      competitions.push({
        slug: edition.slug,
        data: await publicCompetition(edition.slug),
      });
    for (const { slug, data } of competitions) {
      const fixtures = data?.fixtures ?? [];
      const references = publicMatchReferences(fixtures);
      for (const f of fixtures) {
        const url = publicMatchHref(slug, references.referenceFor(f.id));
        events.push({
          editionSlug: slug,
          kind: "fixture",
          id: f.id,
          title: `${f.stage === "exhibition" ? `${tr("Exhibition")} · ` : ""}${tr("Fixture published: {label}", { label: f.label })}`,
          summary: tr("{round}: {home} vs {away}. {time}", {
            round: f.roundName,
            home: f.home.label,
            away: f.away.label,
            time: f.scheduledAt
              ? tr("Scheduled for {time}.", {
                  time: formatDate(f.scheduledAt, f.timeZone, tr.locale),
                })
              : tr("Match time is to be announced."),
          }),
          at: f.publishedAt,
          url,
        });
        if (f.result)
          events.push({
            editionSlug: slug,
            kind: "result",
            id: f.id,
            title: `${f.stage === "exhibition" ? `${tr("Exhibition")} · ` : ""}${tr("Result published: {label}", { label: f.label })}`,
            summary: tr("{round}: {home} {homeWins}–{awayWins} {away}.", {
              round: f.roundName,
              home: f.home.label,
              homeWins: f.result.homeWins,
              awayWins: f.result.awayWins,
              away: f.away.label,
            }),
            at: f.result.updatedAt,
            url,
          });
      }
    }
  }
  return {
    editions: editions.map(({ edition }) => {
      const {
        draftPreset,
        questionTemplate,
        streamerRooms,
        seasonSettings,
        ...publicFields
      } = edition;
      void draftPreset;
      void questionTemplate;
      void streamerRooms;
      return {
        ...publicFields,
        ...(seasonSettings && {
          seasonSettings: publicSeasonSettings(seasonSettings),
        }),
      };
    }),
    items: projectPublicNews(
      editions,
      events,
      getAnnouncements(),
      privacyReady(),
      now,
      tr,
    ),
  };
}
// Request-scoped memoization only: fresh requests reflect time windows, retractions and corrections.
const requestNews = cache((tr: AppTranslator) => loadNews(new Date(), tr));
export function publicNewsContext(now?: Date, tr: AppTranslator = english) {
  if (remoteMode())
    return frontendResource<PublicNewsModel>("publicNewsModel", {
      locale: tr.locale.startsWith("en") ? "en" : tr.locale,
    });
  return now ? loadNews(now, tr) : requestNews(tr);
}
export async function publicNews(now?: Date, tr: AppTranslator = english) {
  return (await publicNewsContext(now, tr)).items;
}
export async function publicNewsItem(
  slug: string,
  now?: Date,
  tr: AppTranslator = english,
) {
  return (await publicNews(now, tr)).find((item) => item.slug === slug);
}
