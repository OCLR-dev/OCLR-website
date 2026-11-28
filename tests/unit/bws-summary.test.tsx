import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it } from "vitest";
import { BwsSummary } from "../../src/components/bws-summary";
import { calculateBws, summarizeBws } from "../../src/lib/bws-model";
import { normalizeOsuProfile } from "../../src/lib/osu-profile-model";
import type { OtrRating } from "../../src/lib/otr-rating";
import type { ProfileRatings } from "../../src/lib/profile-ratings-model";
import messages from "../../messages/en.json";

function render(
  rank: number | null,
  pp: number | null,
  pending = false,
  variant: "detail" | "compact" = "detail",
  globalRankPercent: number | null = null,
  otrRating?: OtrRating | null,
  profileRatings?: ProfileRatings | null,
  derivedPp: number | null = null,
) {
  const profile = normalizeOsuProfile(
    {
      id: 1,
      username: "Synthetic",
      badges: pending ? null : [],
      statistics: {
        global_rank: rank,
        pp,
        global_rank_percent: globalRankPercent,
      },
    },
    1,
    "osu",
    "2026-10-24T00:00:00Z",
  );
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
      <BwsSummary
        variant={variant}
        countryRank={profile.statistics.countryRank}
        globalRankPercent={profile.statistics.globalRankPercent}
        otrRating={otrRating}
        profileRatings={profileRatings}
        derivedPp={derivedPp}
        value={summarizeBws({ profile, stale: true, notice: null }, null)}
      />
    </NextIntlClientProvider>,
  );
}
describe("shared public and staff BWS display", () => {
  it("shows pp without rank and retains the stale warning", () => {
    const html = render(null, 1234.567);
    expect(html).toContain("Unranked / unavailable");
    expect(html).toContain("1,234.57");
    expect(html).toContain("BW-PP");
    expect(html).toContain("pp^(1.0063^(badges^2)/1)");
    expect(html).toContain("Stale snapshot");
  });
  it("shows #0 for missing weighted and country ranks on the player card", () => {
    const html = render(null, 1234.567, false, "compact");
    expect(
      html.match(/<span class="bws-value-hash">#<\/span>0<\/strong>/g),
    ).toHaveLength(2);
    expect(html).not.toContain("Unranked / unavailable");
    expect(html).toContain("1,234");
  });
  it("labels a derived pp separately from the zero osu! pp", () => {
    const html = render(null, 0, false, "compact", null, null, null, 6921.64);
    expect(html).toContain("Derived pp<!-- -->: <!-- -->6,921.64");
    expect(html).not.toContain("Original pp");
    expect(html).not.toContain("6,921.64?");
  });
  it("falls back to the last rank-chart point and still weights it", () => {
    const profile = normalizeOsuProfile(
      {
        id: 1,
        username: "Synthetic",
        badges: [
          {
            description: "Synthetic tournament",
            awarded_at: "2026-01-01T00:00:00Z",
          },
        ],
        rank_history: { mode: "osu", data: [40000, 39000, 37868] },
        statistics: { global_rank: null, pp: 0 },
      },
      1,
      "osu",
      "2026-10-24T00:00:00Z",
    );
    const summary = summarizeBws({ profile, stale: false, notice: null }, null);
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
        <BwsSummary
          variant="compact"
          badges={profile.badges}
          value={summary}
          fallbackRank={profile.rankHistory?.data.at(-1) ?? null}
        />
      </NextIntlClientProvider>,
    );
    const weighted = new Intl.NumberFormat("en", {
      maximumFractionDigits: 0,
    }).format(calculateBws(37868, 1) ?? 0);
    expect(summary.globalRank).toBeNull();
    expect(html).toContain("BW-rank");
    expect(html).toContain(
      `<span class="bws-value-hash">#</span>${weighted}</strong>`,
    );
    expect(html).toContain('<span class="bws-value-hash">#</span>0</strong>');
  });
  it("shows rank without pp and never fabricates a zero", () => {
    const html = render(10000, null);
    expect(html).toContain("10,000");
    expect(html).toContain("Weighted pp unavailable");
    expect(html).not.toMatch(/NaN|Infinity/);
  });
  it("floors the weighted pp and keeps the raw values in the note", () => {
    const html = render(10000, 1234.567, false, "compact");
    expect(html).toContain('<strong class="bws-value">1,234</strong>');
    expect(html).not.toContain("(Rank #");
    expect(html).not.toContain("(Original pp");
    expect(html).toContain("Original pp: 1,234.57");
  });
  it("colours rank values by the global rank tier", () => {
    const html = render(10000, 1234.567, false, "compact", 0.01);
    expect(html).toContain(
      'class="bws-value bws-value--rank-tier bws-value--tier-gold"',
    );
    expect(html).not.toContain("bws-value--tier-radiant");
  });
  it("leaves ranks uncoloured when no percentage is available", () => {
    const html = render(10000, 1234.567, false, "compact");
    expect(html).toContain('<strong class="bws-value">');
    expect(html).not.toContain("bws-value--rank-tier");
  });
  it("shows the o!TR rating with its source and fetch time", () => {
    const html = render(10000, 1234, false, "compact", null, {
      value: 1572.48,
      fetchedAt: "2026-11-10T02:30:00.000Z",
      profileUrl: "https://otr.stagec.net/players/321?ruleset=0",
    });
    expect(html.indexOf(">o!TR<")).toBeGreaterThan(html.indexOf(">OII<"));
    expect(html).toContain(">1,572.48</strong>");
    expect(html).toContain(
      'href="https://otr.stagec.net/players/321?ruleset=0"',
    );
    expect(html).toContain('dateTime="2026-11-10T02:30:00.000Z"');
    expect(render(10000, 1234, false, "compact", null, null)).toContain(
      "No rating data",
    );
  });
  it("shows SIP and ETX totals after o!TR and preserves zero and ETX status", () => {
    const fetchedAt = "2026-11-10T02:30:00.000Z";
    const sipImportTime = "2026-11-11T02:30:00.000Z";
    const etxReadTime = "2026-11-12T02:30:00.000Z";
    const ratings: ProfileRatings = {
      otr: null,
      sip: {
        api: { value: 0, fetchedAt, snapshot: null },
        csv: { value: 75, importedAt: sipImportTime },
      },
      etx: {
        value: 6.234567891,
        provisional: true,
        outdated: true,
        importedAt: etxReadTime,
        mods: { NM: 3.5 },
      },
    };
    const html = render(10000, 1234, false, "compact", null, null, ratings);
    expect(html).toMatch(/>o!TR<[\s\S]*>SIP<[\s\S]*>0<\/strong>[\s\S]*>ETX</);
    expect(html).toContain('<strong class="bws-value">6.23 ★</strong>');
    expect(html).toContain("Provisional rating");
    expect(html).toContain("Outdated rating");
    expect(html).toContain("<dt>NM</dt><dd>3.50 ★</dd>");
    expect(html).not.toContain('<strong class="bws-value">3.50 ★</strong>');
    expect(html).toContain(`dateTime="${fetchedAt}"`);
    expect(html).toContain(`dateTime="${etxReadTime}"`);
    expect(html).not.toContain(sipImportTime);

    const withCsv = render(10000, 1234, false, "compact", null, null, {
      ...ratings,
      sip: { ...ratings.sip, api: null },
    });
    expect(withCsv).toContain(`dateTime="${sipImportTime}"`);
    expect(withCsv).not.toContain(fetchedAt);

    const empty = render(10000, 1234, false, "compact", null, null, null);
    expect(
      empty.match(/<span class="bws-card-state">No rating data<\/span>/g),
    ).toHaveLength(3);
    expect(empty).toContain('aria-label="About the SIP rating"');
    expect(empty).toContain('aria-label="About the ETX rating"');
    expect(empty).toContain("osu!standard tournament rating from SkillIssue.");
    expect(empty).toContain("osu!standard tournament rating from Elitebotix.");
    expect(empty).not.toContain("Rating fetched");
  });
  it("shows the plain rank and pp while badges await review", () => {
    expect(render(null, 0)).toContain('class="bws-value">0</strong>');
    const html = render(10000, 1234.567, true, "compact");
    expect(html).toContain("Global rank");
    expect(html).toContain(
      '<span class="bws-value-hash">#</span>10,000</strong>',
    );
    expect(html).toContain("pp");
    expect(html).toContain(
      '<span class="bws-value-hash">#</span>10,000</strong>',
    );
    expect(html).toContain('class="bws-value">1,234</strong>');
    expect(html).not.toContain("BW-rank");
    expect(html).not.toContain("BW-PP");
    expect(html).toContain("Badge eligibility pending staff review");
  });
  it("shows the weighted badge count and total left of OII", () => {
    const profile = normalizeOsuProfile(
      {
        id: 1,
        username: "Synthetic",
        badges: [
          {
            description: "Synthetic tournament",
            awarded_at: "2026-01-01T00:00:00Z",
            url: "https://osu.ppy.sh/wiki/en/Tournaments",
            image_url: "https://assets.ppy.sh/profile-badges/synthetic.png",
            "image@2x_url":
              "https://assets.ppy.sh/profile-badges/synthetic@2x.png",
          },
          {
            description: "Synthetic contributor",
            awarded_at: "2025-01-01T00:00:00Z",
          },
        ],
        statistics: { global_rank: 10000, pp: 1000 },
      },
      1,
      "osu",
      "2026-10-24T00:00:00Z",
    );
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
        <BwsSummary
          variant="compact"
          countryRank={321}
          globalRankPercent={0.01}
          oii={1.35}
          badges={profile.badges}
          value={summarizeBws({ profile, stale: false, notice: null }, [
            "osu",
            "other",
          ])}
        />
      </NextIntlClientProvider>,
    );
    expect(html).toContain(">Weighted badge<");
    expect(html).toContain(
      '<strong class="bws-value">1<span class="bws-value-total">/2</span></strong>',
    );
    // The ribbons moved to the profile body; the card no longer repeats them.
    expect(html).not.toContain("synthetic@2x.png");
    expect(html).not.toContain("Synthetic tournament");
    expect(html).not.toContain("Synthetic contributor");
    expect(html.indexOf(">Weighted badge<")).toBeLessThan(
      html.indexOf(">OII<"),
    );
  });
});
