import React from "react";
import { renderToReadableStream } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { EditionCard } from "../../src/components/edition-card";
import { english } from "../../src/i18n/translate";
import type { PublicTournamentSummary } from "../../src/lib/read-api-contract";
import { edition } from "../fixtures/edition";

vi.mock("../../src/i18n/server", () => ({
  getAppTranslations: async () => english,
}));
vi.mock("../../src/lib/registration-reads", () => ({
  registrationAvailability: vi.fn(),
}));
vi.mock("../../src/components/edition-artwork", () => ({
  EditionArtwork: () => null,
}));

it("shows the historical shortcuts on a live edition once the registration deadline arrives", async () => {
  vi.stubGlobal("React", React);
  const deadline = "2026-11-29T12:00:00Z";
  const current: PublicTournamentSummary = {
    ...edition,
    status: "live",
    source: {
      kind: "database",
      revision: 1,
      updatedAt: null,
      capturedOn: null,
    },
    defaultAppearance: null,
    registration: {
      opensAt: edition.registration!.opensAt,
      closesAt: deadline,
      withdrawUntil: null,
      state: "closed",
    },
  };
  const render = async () =>
    new Response(
      await renderToReadableStream(await EditionCard({ edition: current })),
    ).text();
  try {
    vi.setSystemTime(new Date(Date.parse(deadline) - 1));
    expect(await render()).toContain("Registration closes");
    vi.setSystemTime(new Date(deadline));
    const html = await render();
    const shortcuts = html.match(/<nav\b[^>]*>(.*?)<\/nav>/)?.[1];
    expect(shortcuts?.match(/href="[^\"]+"/g)).toEqual(
      ["teams", "players", "schedule", "mappools", "statistics"].map(
        (path) => `href="/tournaments/${edition.slug}/${path}"`,
      ),
    );
    expect(shortcuts).toMatch(/<a\b[^>]*href="[^"]*\/schedule"[^>]*>Schedule<\/a>/);
    expect(html).not.toContain("Registration closes");
  } finally {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});
