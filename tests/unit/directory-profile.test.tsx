import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { ArchivePlayerSearch } from "../../src/components/archive-player-search";
import Players from "../../src/app/tournaments/[edition]/players/page";
import { publicPlayers, publicPlayersForEditions } from "../../src/lib/players";
import { getPublicEdition } from "../../src/lib/content";
import {
  cachedDirectoryStatistics,
  refreshDirectoryStatistics,
} from "../../src/lib/osu-profiles";
import { readCachedOtrRatings } from "../../src/lib/otr-rating-cache";
import { english } from "../../src/i18n/translate";
import messages from "../../messages/en";
import { edition } from "../fixtures/edition";
import {
  sipRatingCache,
  importedPlayerRatings,
  registrations,
} from "../../src/db/schema";
const callbacks = vi.hoisted(() => [] as (() => Promise<void>)[]);
const importedRows = vi.hoisted(() => vi.fn());
const sipRows = vi.hoisted(() => vi.fn());
const directoryQuery = vi.hoisted(() => ({ value: "" }));
vi.mock("next/server", () => ({
  after: (callback: () => Promise<void>) => callbacks.push(callback),
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(directoryQuery.value),
  notFound: () => {
    throw Error("NOT_FOUND");
  },
}));
vi.mock("../../src/i18n/server", () => ({
  getAppTranslations: async () => english,
}));
vi.mock("../../src/lib/auth/user", () => ({ currentUser: async () => null }));
vi.mock("../../src/lib/player-messages", () => ({
  publicPlayerIntroductions: async () => new Map(),
}));
vi.mock("../../src/lib/tournament-player-reactions", () => ({
  playerReactionDirectory: async () => ({
    1220001: [{ id: "qq-13", count: 2, selected: false }],
  }),
}));
vi.mock("../../src/lib/player-identity", () => ({
  visiblePlayerNames: async () => [],
}));
vi.mock("../../src/lib/players", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/players")>()),
  publicPlayers: vi.fn(),
  publicPlayersForEditions: vi.fn(),
}));
vi.mock("../../src/lib/draft-reads", () => ({
  releasedDraftData: async () => null,
}));
vi.mock("../../src/lib/content", () => ({ getPublicEdition: vi.fn() }));
vi.mock("../../src/db", () => ({
  db: () => ({
    transaction: (read: () => unknown) => read(),
    select: () => ({
      from: (table: unknown) => {
        if (table === importedPlayerRatings) {
          return {
            innerJoin: (joined: unknown) => {
              expect(joined).toBe(registrations);
              return { where: importedRows };
            },
          };
        }
        return { where: table === sipRatingCache ? sipRows : async () => [] };
      },
    }),
  }),
  readOnlyData: (read: () => unknown) => read(),
}));
vi.mock("../../src/lib/tournament-reads", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/tournament-reads")>()),
  readTournament: vi.fn(async () => {
    const current = await getPublicEdition(edition.slug);
    return current
      ? {
          edition: current,
          revision: 1,
          updatedAt: new Date("2026-10-23T00:00:00Z"),
        }
      : undefined;
  }),
}));
vi.mock("../../src/lib/osu-profiles", () => ({
  cachedDirectoryStatistics: vi.fn(),
  refreshDirectoryStatistics: vi.fn(),
}));
vi.mock("../../src/lib/otr-rating-cache", () => ({
  readCachedOtrRatings: vi.fn(),
}));
function result() {
  return {
    rows: [
      {
        osuId: 1220001,
        username: "Synthetic Player",
        editionSlug: edition.slug,
        editionName: edition.name,
        team: null,
        captain: false,
        participation: "accepted" as const,
      },
    ],
    total: 1,
    filters: { edition: edition.slug, q: "", page: 1 },
  };
}
function metricText(page: string, label: string) {
  return page
    .match(new RegExp(`<dt>${label}</dt><dd>([\\s\\S]*?)</dd>`))?.[1]
    .replace(/<[^>]*>/g, "");
}
async function html(query: Record<string, string> = {}, slug = edition.slug) {
  directoryQuery.value = new URLSearchParams(query).toString();
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
      {await Players({
        params: Promise.resolve({ edition: slug }),
        searchParams: Promise.resolve(query),
      })}
    </NextIntlClientProvider>,
  );
}
describe("cache-first edition player cards", () => {
  beforeEach(() => {
    vi.stubGlobal("React", React);
    vi.stubEnv("DATABASE_URL", "postgresql://synthetic@localhost/unit_test");
    callbacks.length = 0;
    vi.mocked(getPublicEdition).mockResolvedValue(edition);
    vi.mocked(publicPlayers).mockResolvedValue(result());
    vi.mocked(publicPlayersForEditions).mockResolvedValue(result());
    vi.mocked(cachedDirectoryStatistics).mockResolvedValue({
      statistics: new Map([
        [
          1220001,
          {
            globalRank: 12345,
            pp: 7890.45,
            fetchedAt: "2026-10-23T00:00:00Z",
            stale: true,
          },
        ],
      ]),
      refreshIds: [1220001],
      countries: new Map(),
      art: new Map(),
    });
  });
  afterEach(() => {
    vi.resetAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
  it("renders minimal cached stats and separate canonical links before any refresh", async () => {
    const page = await html();
    expect(metricText(page, "Global rank")).toBe("#12,345");
    expect(metricText(page, "PP")).toBe("7,890.45");
    expect(page).not.toContain("osu!standard");
    expect(page).not.toContain("SAVED SNAPSHOT");
    expect(page).toContain('dateTime="2026-10-23T00:00:00Z"');
    expect(page).toContain('href="/players/1220001?edition=test-cup"');
    expect(page).toContain('aria-label="OCLR profile"');
    expect(page).toMatch(/class="reaction-count"[^>]*>2<\/span>/);
    expect(page).not.toContain("Player profile &amp; statistics");
    expect(cachedDirectoryStatistics).toHaveBeenCalledExactlyOnceWith(
      [1220001],
      undefined,
    );
    expect(refreshDirectoryStatistics).not.toHaveBeenCalled();
    expect(readCachedOtrRatings).not.toHaveBeenCalled();
    expect(callbacks).toHaveLength(1);
    await callbacks[0]();
    expect(refreshDirectoryStatistics).toHaveBeenCalledExactlyOnceWith(
      [1220001],
      expect.any(Function),
    );

    const listPage = await html({ view: "list" });
    expect(listPage).toContain("<table");
    expect(listPage).toContain('href="https://osu.ppy.sh/users/1220001"');
    // The list exposes the OCLR profile link only after opening its drawer.
    expect(listPage).not.toContain('href="/players/1220001?edition=test-cup"');
  });
  it("rechecks publication after rendering before requesting refresh", async () => {
    await html();
    vi.mocked(publicPlayers).mockResolvedValue({
      ...result(),
      rows: [],
      total: 0,
    });
    await callbacks[0]();
    const [, readVisibleIds] = vi.mocked(refreshDirectoryStatistics).mock
      .calls[0];
    expect(await readVisibleIds()).toEqual(new Set());
    expect(publicPlayers).toHaveBeenCalledExactlyOnceWith({
      edition: edition.slug,
    });
  });
  it("keeps identity/navigation available when the cache fails and does not start upstream work", async () => {
    vi.mocked(cachedDirectoryStatistics).mockRejectedValue(
      Error("PRIVATE_DATABASE_ERROR"),
    );
    const page = await html();
    expect(page).toContain("Synthetic Player");
    expect(metricText(page, "Global rank")).toBe("—");
    expect(metricText(page, "PP")).toBe("—");
    expect(page).toContain('href="/players/1220001?edition=test-cup"');
    expect(page).not.toContain("PRIVATE_DATABASE_ERROR");
    expect(callbacks).toHaveLength(0);
  });
  it("never queries stats for a private edition or malformed filters", async () => {
    vi.mocked(getPublicEdition).mockResolvedValueOnce(undefined);
    await expect(html({}, "s11")).rejects.toThrow("NOT_FOUND");
    expect(cachedDirectoryStatistics).not.toHaveBeenCalled();
    expect(await html({ unsupported: "private" }, "s11")).toContain(
      "Clear filters",
    );
    expect(cachedDirectoryStatistics).not.toHaveBeenCalled();
    expect(readCachedOtrRatings).not.toHaveBeenCalled();
  });
  it.each([
    { slug: "s11" },
    { slug: "winter-cup", seasonSettings: { ratings: true } },
  ])(
    "loads o!TR and displays saved SIP and ETX for the public $slug directory",
    async (current) => {
      vi.mocked(getPublicEdition).mockResolvedValue({ ...edition, ...current });
      vi.mocked(readCachedOtrRatings).mockResolvedValue(
        new Map([
          [
            1220001,
            {
              value: 1572.48,
              fetchedAt: "2026-10-23T00:00:00Z",
              profileUrl: "https://example.org/player/1220001",
            },
          ],
        ]),
      );
      sipRows.mockResolvedValue([{ osuId: 1220001, value: -2563 }]);
      importedRows.mockResolvedValue([
        {
          userId: 1220001,
          value: 6.15,
          provisional: true,
          outdated: false,
        },
      ]);

      const page = await html({}, current.slug);
      // o!TR resolves in a client effect; SSR retains its loading placeholder.
      expect(metricText(page, "o!TR")).toBe("…");
      expect(page).toContain("Synthetic Player");
      expect(metricText(page, "SIP")).toBe("-2,563");
      expect(metricText(page, "ETX")).toBe("6.15* (Provisional rating)");
      expect(page).toContain('aria-label="Provisional rating"');
      expect(page).not.toContain("* Provisional rating");
      expect(readCachedOtrRatings).toHaveBeenCalledExactlyOnceWith([1220001]);
    },
  );
});

it("renders one historical list and ignores legacy team controls", () => {
  vi.stubGlobal("React", React);
  const player = {
    id: 123,
    name: "Zebra",
    aliases: ["Former name"],
    teams: [{ id: "alpha", name: "Hidden team label" }],
    roles: ["captain"],
    teamName: "Hidden team label",
    roleLabel: "Captain",
    profileHref: "/players/123?edition=s10",
    rank: 4321,
    pp: 0,
    otr: 415.5,
    sip: -12,
    etx: 6.15,
  };
  const other = {
    ...player,
    id: 456,
    name: "Ant",
    aliases: [],
    profileHref: "/players/456?edition=s10",
    rank: null,
    pp: null,
    otr: undefined,
    sip: undefined,
    etx: undefined,
  };
  function render(query: string) {
    directoryQuery.value = query;
    return renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
        <ArchivePlayerSearch listOnly players={[player, other]} />
      </NextIntlClientProvider>,
    );
  }
  try {
    const page = render("group=team&view=cards&team=missing&role=coach");
    expect(page).toContain("<table");
    expect(page).not.toContain("Hidden team label");
    expect(page).not.toContain("Username, osu! ID or team");
    expect(page).not.toContain("Captain");
    expect(page.indexOf("Ant")).toBeLessThan(page.indexOf("Zebra"));
    expect(page).toContain('href="/players/123?edition=s10"');
    expect(page).toContain(
      "<td>#4,321</td><td>0</td><td>415.5</td><td>-12</td><td>6.15</td>",
    );
    expect(page).toContain("<td>—</td>");
    expect(render("q=Former+name")).toContain("Zebra");
    expect(render("q=Hidden+team+label")).not.toContain("Zebra");
  } finally {
    directoryQuery.value = "";
    vi.unstubAllGlobals();
  }
});
