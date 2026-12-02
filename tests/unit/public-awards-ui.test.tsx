import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "../../messages/en";
import PublicAwardsPage from "../../src/app/tournaments/[edition]/awards/page";
import { publicAwards } from "../../src/lib/award-reads";
import { PLAYER_CLASS_POLICY } from "../../src/lib/player-class";

vi.mock("../../src/components/historical-archive", () => ({
  historicalPage: async () => null,
}));
vi.mock("../../src/lib/award-reads", () => ({
  publicAwards: vi.fn(),
}));
vi.mock("../../src/lib/remote-page", () => ({
  remotePage: (fn: () => Promise<React.ReactElement>) => fn(),
}));
vi.mock("../../src/i18n/server", () => ({
  getAppTranslations: async () =>
    Object.assign(
      (message: string, values?: Record<string, unknown>) =>
        values
          ? Object.entries(values).reduce(
              (text, [key, value]) => text.replace(`{${key}}`, String(value)),
              message,
            )
          : message,
      { locale: "en" },
    ),
}));

type Releases = NonNullable<Awaited<ReturnType<typeof publicAwards>>>;

function sampleReleases(): Releases {
  return [
    {
      week: 1,
      revision: 1,
      publishedAt: "2026-11-10T12:00:00.000Z",
      stale: false,
      startsAt: "2026-11-03T00:00:00.000Z",
      endsAt: "2026-11-09T23:59:00.000Z",
      timeZone: "Asia/Shanghai",
      policy: "yumu-mra-v1",
      mvp: [101],
      mip: [],
      rookie: [105],
      candidates: [
        {
          userId: 101,
          username: "Kuroha_S11",
          tier: 0,
          appearances: 6,
          performance: 1_495_000_000,
          previousAppearances: 0,
          previousPerformance: null,
          improvement: null,
          ratingClass: {
            category: "BC",
            code: "CMA",
            policy: PLAYER_CLASS_POLICY,
          },
        },
        {
          userId: 105,
          username: "LiruSpark",
          tier: 4,
          appearances: 5,
          performance: 990_000_000,
          previousAppearances: 0,
          previousPerformance: null,
          improvement: null,
          ratingClass: {
            category: "SP",
            code: "EAS",
            policy: PLAYER_CLASS_POLICY,
          },
        },
      ],
    },
    {
      week: 2,
      revision: 1,
      publishedAt: "2026-11-17T12:00:00.000Z",
      stale: false,
      startsAt: "2026-11-10T00:00:00.000Z",
      endsAt: "2026-11-16T23:59:00.000Z",
      timeZone: "Asia/Shanghai",
      policy: "yumu-mra-v1",
      mvp: [101],
      mip: [104, 105],
      rookie: [105],
      candidates: [
        {
          userId: 101,
          username: "Kuroha_S11",
          tier: 0,
          appearances: 8,
          performance: 1_684_200_000,
          previousAppearances: 6,
          previousPerformance: 1_495_000_000,
          improvement: 189_200_000,
          ratingClass: {
            category: "BC",
            code: "CMA",
            policy: PLAYER_CLASS_POLICY,
          },
        },
        {
          userId: 104,
          username: "YukiNoHana",
          tier: 3,
          appearances: 6,
          performance: 1_428_500_000,
          previousAppearances: 5,
          previousPerformance: 1_084_000_000,
          improvement: 344_500_000,
          ratingClass: {
            category: "MF",
            code: "BMF",
            policy: PLAYER_CLASS_POLICY,
          },
        },
        {
          userId: 105,
          username: "LiruSpark",
          tier: 4,
          appearances: 6,
          performance: 1_334_500_000,
          previousAppearances: 5,
          previousPerformance: 990_000_000,
          improvement: 344_500_000,
          ratingClass: {
            category: "SP",
            code: "EAS",
            policy: PLAYER_CLASS_POLICY,
          },
        },
      ],
    },
  ];
}

async function renderPage(week?: string) {
  const element = await PublicAwardsPage({
    params: Promise.resolve({ edition: "s11" }),
    searchParams: Promise.resolve(week ? { week } : {}),
  });
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      {element}
    </NextIntlClientProvider>,
  );
}

describe("Public weekly awards page UI", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("React", React);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("defaults to latest week, puts winners and filterable table before policy, and keeps Yumu table free of %", async () => {
    vi.mocked(publicAwards).mockResolvedValue(sampleReleases());
    const html = await renderPage();

    // Latest week selected by default with Latest tag and tied MIP winners
    expect(html).toContain('href="?week=2"');
    expect(html).toContain('aria-current="page"');
    expect(html).toContain("Latest");
    expect(html).toContain("Tied");
    expect(html).toContain("Kuroha_S11");
    expect(html).toContain("YukiNoHana");
    expect(html).toContain("LiruSpark");
    expect(html).toContain("+0.3445");
    expect(html).toContain("Filter weekly candidates");
    expect(html).toContain('data-top="1"');

    // Winners & standings appear above AwardPolicy
    const winnersIdx = html.indexOf("award-winners");
    const tableIdx = html.indexOf("award-table");
    const policyIdx = html.indexOf("Award policy and calculation");
    expect(winnersIdx).toBeGreaterThan(-1);
    expect(tableIdx).toBeGreaterThan(winnersIdx);
    expect(policyIdx).toBeGreaterThan(tableIdx);

    // Table text content under yumu-mra-v1 contains no "%" character
    const tableMatch = html.match(/<table[\s\S]*?<\/table>/);
    expect(tableMatch).not.toBeNull();
    const tableText = tableMatch![0].replace(/<[^>]+>/g, "");
    expect(tableText).not.toContain("%");
  });

  it("renders week 1 contextual MIP notice when ?week=1 is requested", async () => {
    vi.mocked(publicAwards).mockResolvedValue(sampleReleases());
    const html = await renderPage("1");

    expect(html).toContain("Available starting from week 2.");
    expect(html).toContain("Kuroha_S11");
  });

  it("hides winners and keeps exact role=status message when release is stale", async () => {
    const stale = sampleReleases().slice(0, 1);
    stale[0].stale = true;
    stale[0].candidates = [];
    stale[0].mvp = [];
    stale[0].rookie = [];
    vi.mocked(publicAwards).mockResolvedValue(stale);

    const html = await renderPage("1");
    expect(html).not.toContain("award-winners");
    expect(html).toContain(
      'role="status">Source changed; review required.</p>',
    );
  });

  it("renders empty state when no weekly awards are published yet", async () => {
    vi.mocked(publicAwards).mockResolvedValue([]);
    const html = await renderPage();

    expect(html).toContain("No weekly awards published yet.");
    expect(html).toContain("Award policy and calculation");
  });
});
