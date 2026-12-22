import { participantConfiguration } from "./participant-configuration";
import { cache } from "react";
import { db } from "@/db";
import { remoteMode } from "./data-source";
import { readTournament, readTournaments } from "./tournament-reads";
// PostgreSQL is authoritative. No JSON fallback, process cache or automatic seed.
export async function getEditions() {
  if (remoteMode()) {
    const { frontendPrivateTournaments } = await import("./frontend-data");
    const { privateSavedTournament } = await import("./frontend-read-models");
    const editions = [];
    for (const summary of await frontendPrivateTournaments()) {
      const record = await privateSavedTournament(summary.slug);
      if (record) editions.push(record.edition);
    }
    return editions;
  }
  return (await readTournaments()).map((row) => row.edition);
}
/** Selectors need identities only; reuse the versioned summary collection remotely. */
export async function getEditionChoices() {
  if (remoteMode())
    return (
      await (await import("./frontend-data")).frontendPrivateTournaments()
    ).map(({ slug, name, published }) => ({ slug, name, published }));
  return (await getEditions()).map(({ slug, name, published }) => ({
    slug,
    name,
    published,
  }));
}
/** Request-scoped: several public modules share one edition_state read. */
export const getPublicEditions = cache(async () => {
  if (remoteMode()) {
    const { frontendTournaments } = await import("./frontend-data");
    const { publicEnrollment } = await import("./frontend-read-models");
    const records = [];
    for (const edition of await frontendTournaments()) {
      const record = await publicEnrollment(edition.slug);
      if (record) records.push(record.edition);
    }
    return records;
  }
  return (await readTournaments(true)).map((row) =>
    participantConfiguration(row.edition),
  );
});
export async function getEdition(slug: string) {
  if (remoteMode())
    return (
      await (
        await import("./frontend-read-models")
      ).privateSavedTournament(slug)
    )?.edition;
  if (!process.env.DATABASE_URL) return undefined;
  return (await readTournament(slug))?.edition;
}
// Only the server-side fixture projection may use the entire room directory.
const publishedEdition = cache(async (slug: string) => {
  if (!process.env.DATABASE_URL) return undefined;
  return (await readTournament(slug, db(), true))?.edition;
});
// Result artwork can be selected independently of public page artwork.
export async function publishedResultBrand(slug: string) {
  const edition = await publishedEdition(slug);
  if (!edition) return;
  const { name, seasonSettings } = edition;
  return {
    name,
    seasonSettings: {
      branding: seasonSettings?.branding,
      artwork: { result: seasonSettings?.artwork?.result },
    },
  };
}
export async function publishedFixtureSettings(slug: string) {
  const edition = await publishedEdition(slug);
  if (!edition) return;
  return {
    streamerRooms: edition.streamerRooms,
    seasonSettings: edition.seasonSettings,
  };
}
export const getPublicEdition = cache(async (slug: string) => {
  if (remoteMode())
    return (
      await (await import("./frontend-read-models")).publicEnrollment(slug)
    )?.edition;
  const edition = await publishedEdition(slug);
  return edition && participantConfiguration(edition);
});
