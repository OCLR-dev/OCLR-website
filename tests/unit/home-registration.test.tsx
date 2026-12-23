import React from "react";
import { renderToReadableStream } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { english } from "../../src/i18n/translate";
import { edition } from "../fixtures/edition";
import { nebulaBackground } from "../../src/lib/edition-brand";
import Home from "../../src/app/page";
import {
  frontendTournament,
  frontendTournaments,
} from "../../src/lib/frontend-data";
import type {
  PublicTournament,
  PublicTournamentSummary,
} from "../../src/lib/read-api-contract";
import { formatDate } from "../../src/lib/editions";
vi.mock("../../src/i18n/server", () => ({
  getAppTranslations: async () => english,
}));
vi.mock("../../src/lib/frontend-data", () => ({
  frontendTournament: vi.fn(),
  frontendTournaments: vi.fn(),
}));
vi.mock("../../src/components/refresh-at", () => ({ RefreshAt: () => null }));
function summary(
  state: NonNullable<PublicTournamentSummary["registration"]>["state"],
): PublicTournamentSummary {
  return {
    ...edition,
    source: {
      kind: "database",
      revision: 1,
      updatedAt: null,
      capturedOn: null,
    },
    defaultAppearance: null,
    registration: {
      ...edition.registration!,
      withdrawUntil: edition.registration!.withdrawUntil ?? null,
      state,
    },
  };
}
function showTournament(
  item: PublicTournamentSummary,
  schedule = edition.schedule,
  draft: "live" | "paused" | "finalized" | null = null,
) {
  vi.mocked(frontendTournaments).mockResolvedValue([item]);
  vi.mocked(frontendTournament).mockResolvedValue({
    ...item,
    rules: edition.rules,
    eligibility: edition.eligibility,
    automaticEligibility: null,
    rankGraceRange: null,
    schedule,
    overview: {
      kind: "database",
      teams: [],
      pools: [],
      organization: [],
      draft: draft ? { state: draft } : null,
      hasFixtures: false,
      nextFixture: null,
      unavailable: [],
    },
  } satisfies PublicTournament);
}
vi.mock("../../src/components/edition-card", () => ({
  EditionCard: ({ edition: item }: { edition: { name: string } }) => (
    <article>{item.name}</article>
  ),
}));
async function render() {
  return new Response(await renderToReadableStream(await Home())).text();
}
describe("homepage milestone banner", () => {
  beforeEach(() => {
    vi.stubGlobal("React", React);
    vi.resetAllMocks();
    vi.setSystemTime(new Date("2026-11-29T04:00:00Z"));
    showTournament(summary("open"));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  it("keeps the built-in portrait out of the sky layer while allowing uploaded backgrounds", async () => {
    const item = {
      ...summary("open"),
      slug: "s12",
      season: "12",
      seasonSettings: { branding: "nebula-v1" as const },
    };
    const sky = async (background: string) => {
      showTournament({ ...item, branding: { ...item.branding, background } });
      return (await render()).match(/<div class="home-hero-sky"[^>]*>/)?.[0];
    };
    const upload =
      "/api/tournaments/s12/artwork/00000000-0000-4000-8000-000000000001.webp";
    expect(await sky(nebulaBackground)).not.toContain(nebulaBackground);
    expect(await sky(upload)).toContain(upload);
  });
  it("offers Liru as responsive WebP sources without preloading the full size", async () => {
    const html = await render();
    const pictures = html.match(/<picture[^>]*>.*?<\/picture>/g) ?? [];
    expect(pictures).toHaveLength(1);
    const [liru] = pictures;
    expect(html).toMatch(
      /<div class="home-hero-character"><div class="home-liru-art"><picture>/,
    );
    expect(liru).toContain('type="image/webp"');
    expect(liru).not.toContain(".png");
    expect(liru).toMatch(/srcSet="[^"]+ 480w, [^"]+ 610w"/);
    expect(liru).toContain('sizes="(max-width: 760px) 86vw, 390px"');
    expect(html).not.toMatch(/<link[^>]+as="image"[^>]+home-hero/);
  });
  it("links Liru to her character sheet, asking first on touch screens (#638)", async () => {
    const html = await render();
    expect(html).toContain(
      '<a class="home-liru-hit home-liru-link" aria-label="View Liru&#x27;s character sheet" href="/amusement/liru">',
    );
    expect(html).toMatch(
      /<button type="button" class="home-liru-hit home-liru-tap" popoverTarget="home-liru-ask"|<button type="button" class="home-liru-hit home-liru-tap" popovertarget="home-liru-ask"/,
    );
    expect(html).toMatch(/<div id="home-liru-ask" popover="auto"/);
    expect(html).toContain("Go to Liru&#x27;s character page?");
    // the hover card repeats the link for mouse users only
    expect(html).toMatch(
      /<a class="home-liru-card" tabindex="-1" aria-hidden="true" href="\/amusement\/liru">/,
    );
  });
  it("uses the featured edition's configured closing time and registration URL when open", async () => {
    const html = await render();
    expect(frontendTournaments).toHaveBeenCalledOnce();
    expect(html).toContain(`href="/tournaments/${edition.slug}/register"`);
    expect(html).toContain("Registration phase");
    expect(html).toContain(
      formatDate(
        edition.registration!.closesAt,
        edition.timeZone,
        english.locale,
      ),
    );
    expect(html).not.toContain("11.23");
  });
  it.each(["closed", "paused", "unavailable", "unannounced"] as const)(
    "falls back to schedule when registration is %s and no milestone is coming",
    async (state) => {
      showTournament(summary(state));
      const html = await render();
      expect(html).toContain("Tournament schedule");
      expect(html).toContain(`href="/tournaments/${edition.slug}/schedule"`);
      expect(html).not.toContain("Registration phase");
      expect(html).not.toContain(
        `href="/tournaments/${edition.slug}/register"`,
      );
      expect(html).not.toContain("Deadline ");
    },
  );
  it("shows the configured opening time before registration opens", async () => {
    const item = summary("upcoming");
    item.registration!.opensAt = "2026-12-03T00:00:00Z";
    showTournament(item);
    const html = await render();
    expect(html).toContain("Registration opens ");
    expect(html).toContain(
      formatDate(item.registration!.opensAt, edition.timeZone, english.locale),
    );
    expect(html).not.toContain(`href="/tournaments/${edition.slug}/register"`);
  });
  it("shows an ongoing phase before the nearest future milestone, then advances when it ends", async () => {
    const schedule = [
      { label: "finals", kind: "knockout", at: "2026-12-06T04:00:00Z" },
      {
        label: "swiss",
        kind: "group",
        at: "2026-11-27T04:00:00Z",
        endAt: "2026-11-30T04:00:00Z",
      },
      { label: "exhibition_3", kind: "exhibition", at: "2026-12-02T04:00:00Z" },
    ] satisfies PublicTournament["schedule"];
    showTournament(summary("closed"), schedule);
    const current = await render();
    expect(current).toContain("Swiss round");
    expect(current).toContain("In progress");
    expect(current).toMatch(/Start time:[^<]+<br\/>End time:/);
    expect(current).not.toContain("Exhibition 3");
    vi.setSystemTime(new Date("2026-11-30T04:00:00Z"));
    const upcoming = await render();
    expect(upcoming).toContain("Exhibition 3");
    expect(upcoming).toContain("Upcoming");
    expect(upcoming).not.toContain("Swiss round");
  });
  it("uses the public live draft state for a point-in-time milestone", async () => {
    showTournament(
      summary("closed"),
      [{ label: "draft", kind: "draft", at: "2026-11-29T03:30:00Z" }],
      "live",
    );
    const html = await render();
    expect(html).toContain("Draft ceremony");
    expect(html).toContain("In progress");
    expect(html).toContain(`href="/tournaments/${edition.slug}/draft"`);
  });
  it("groups live and upcoming cards above completed editions", async () => {
    const live = {
      ...summary("closed"),
      name: "Live edition",
      status: "live" as const,
    };
    showTournament(live);
    vi.mocked(frontendTournaments).mockResolvedValue([
      { ...live, slug: "past", name: "Past edition", status: "completed" },
      live,
      { ...live, slug: "next", name: "Next edition", status: "upcoming" },
    ]);
    const html = await render();
    const sections = html.match(
      /<section[^>]+aria-labelledby="(?:current-tournaments-title|archive-title)"[^>]*>.*?<\/section>/g,
    );
    expect(sections).toHaveLength(2);
    expect(sections?.[0]).toContain("Current tournaments");
    expect(sections?.[0]?.match(/<article>[^<]+<\/article>/g)).toEqual([
      "<article>Live edition</article>",
      "<article>Next edition</article>",
    ]);
    expect(sections?.[1]).toContain("Past tournament");
    expect(sections?.[1]?.match(/<article>[^<]+<\/article>/g)).toEqual([
      "<article>Past edition</article>",
    ]);
  });
  it("does not advertise registration when there is no current edition", async () => {
    vi.mocked(frontendTournaments).mockResolvedValue([
      { ...summary("closed"), status: "completed" },
    ]);
    const html = await render();
    expect(frontendTournaments).toHaveBeenCalledOnce();
    expect(frontendTournament).not.toHaveBeenCalled();
    expect(html).toContain("The next edition has not been announced yet.");
    expect(html).not.toContain("Current tournaments");
    expect(html).not.toContain("Registration phase");
    expect(html).not.toContain("Deadline ");
  });
});
