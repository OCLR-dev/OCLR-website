import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { CompactPlayerRatings } from "../../src/components/player-profile-ratings";
import { PlayerRatingRadar } from "../../src/components/player-rating-radar";
import {
  profileRatingsSchema,
  type ProfileRatings,
} from "../../src/lib/profile-ratings-model";
import { sipRating, sipResponse } from "../fixtures/sip-response";

vi.mock("../../src/i18n/shared", () => ({
  useAppTranslations: () =>
    Object.assign(
      (text: string, values?: { edition?: string }) =>
        values?.edition ? text.replace("{edition}", values.edition) : text,
      { locale: "en" },
    ),
}));

it("labels rating sources and keeps dashboard and profile ETX precision", () => {
  const sipFetchedAt = "2025-06-04T12:34:00Z";
  const etxFetchedAt = "2025-06-04T15:40:00Z";
  const { modifications, skillsets } = sipResponse(1, 0);
  const ratings = profileRatingsSchema.parse({
    otr: null,
    sip: {
      api: {
        value: null,
        fetchedAt: sipFetchedAt,
        snapshot: { rating: null, modifications, skillsets },
      },
      csv: { value: -4, importedAt: null },
    },
    etx: {
      source: "api",
      value: 6.13512525816855,
      mods: { NM: 0, HD: 6.1 },
      provisional: false,
      outdated: false,
      importedAt: etxFetchedAt,
    },
  });
  const html = renderToStaticMarkup(
    <CompactPlayerRatings ratings={ratings} etxFractionDigits={2} showNotes />,
  );
  expect(html).toMatch(/<dt>SIP<\/dt><dd[^>]*>-4</);
  for (const text of [
    "SkillIssue API · OCLR fetch time",
    "S11 CSV · OCLR import time",
    "Elitebotix API · OCLR fetch time",
    `dateTime="${sipFetchedAt}"`,
    `dateTime="${etxFetchedAt}"`,
    "Hard Rock: 0",
    "High AR: -12",
    "26%",
    "74%",
    "6.14 ★",
    "<dt>NM</dt><dd>0 ★</dd>",
    "<dt>HD</dt><dd>6.1 ★</dd>",
    "<dt>DT</dt><dd>No rating data</dd>",
  ])
    expect(html).toContain(text);
  expect(
    renderToStaticMarkup(<CompactPlayerRatings ratings={ratings} />),
  ).toContain("6.13512525816855 ★");
});

it("preserves SIP API zero, CSV fallback and ETX details in rating notes", () => {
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
  const render = (value: ProfileRatings | null) =>
    renderToStaticMarkup(
      <CompactPlayerRatings ratings={value} etxFractionDigits={2} showNotes />,
    );
  const html = render(ratings);
  expect(html).toMatch(/<dt>SIP<\/dt><dd[^>]*>0</);
  expect(html).toContain("6.23 ★");
  expect(html).toContain('data-kind="provisional">Provisional rating');
  expect(html).toContain('data-kind="outdated">Outdated rating');
  expect(html).toContain("<dt>NM</dt><dd>3.5 ★</dd>");
  expect(html).toContain(`dateTime="${fetchedAt}"`);
  expect(html).toContain(`dateTime="${etxReadTime}"`);
  expect(html).not.toContain(sipImportTime);

  const withCsv = render({
    ...ratings,
    sip: {
      ...ratings.sip,
      api: null,
      csv: {
        ...ratings.sip.csv!,
        editionSlug: "winter-cup",
        editionSeason: "12",
      },
    },
  });
  expect(withCsv).toMatch(/<dt>SIP<\/dt><dd[^>]*>75</);
  expect(withCsv).toContain(`dateTime="${sipImportTime}"`);
  expect(withCsv).toContain("S12 CSV · OCLR import time");
  expect(withCsv).not.toContain(fetchedAt);

  const empty = render(null);
  expect(empty).toContain("osu!standard tournament rating from SkillIssue.");
  expect(empty).toContain("osu!standard tournament rating from Elitebotix.");
  expect(empty).not.toContain("Rating fetched");
  expect(
    renderToStaticMarkup(<CompactPlayerRatings />).match(
      /<dd>No rating data<\/dd>/g,
    ),
  ).toHaveLength(3);
});

it("plots ETX mods and SIP skills separately with zero values and gaps", () => {
  const ratings = profileRatingsSchema.parse({
    otr: null,
    sip: {
      api: {
        value: null,
        fetchedAt: "2025-06-04T12:34:00Z",
        snapshot: {
          rating: null,
          modifications: {
            NoMod: sipRating("NoMod", 2450),
            "Hard Rock": { ...sipRating("Hard Rock", 500), sr: 0 },
            "Double Time": { ...sipRating("Double Time", -12), sr: 12.25 },
          },
          skillsets: {
            "High AR": { ...sipRating("High AR", 0), sr: 8.75 },
            "Low AR": { ...sipRating("Low AR", 10), sr: -1 },
          },
        },
      },
      csv: null,
    },
    etx: {
      source: "csv",
      value: 6.14,
      mods: { NM: 0, HR: 6.15, FM: 5 },
      provisional: false,
      outdated: false,
      importedAt: null,
    },
  });
  const html = renderToStaticMarkup(<PlayerRatingRadar ratings={ratings} />);
  const card = (id: string) =>
    html.match(
      new RegExp(`aria-labelledby="player-rating-${id}">(.*?)</article>`),
    )?.[1];
  const etx = card("etx-mods");
  const sipSkills = card("sip-skills");
  expect(etx).toContain("ETX · Mod ratings");
  expect(etx).toContain(">4.6</text>");
  expect(etx).toContain(">7</text>");
  expect(etx).not.toContain(">10</text>");
  expect(etx).toContain(">6.14</text>");
  expect(etx).toContain(">FM</text>");
  expect(etx).toContain(">5<span");
  expect(etx).toContain(">0<span");
  expect(etx?.match(/r="4\.5"/g)).toHaveLength(3);
  expect(etx?.match(/ L /g)).toHaveLength(1);
  expect(html).not.toContain("SIP · Mod ratings");
  expect(sipSkills).toContain("SIP · Skillset ratings");
  expect(sipSkills).toContain(">High AR</text>");
  expect(sipSkills).toContain(">8.75");
  expect(sipSkills?.match(/r="4\.5"/g)).toHaveLength(1);
  expect(sipSkills).not.toContain("<path");
  expect(sipSkills).not.toContain(">12.25");

  const sipOnly = renderToStaticMarkup(
    <PlayerRatingRadar ratings={{ ...ratings, etx: null }} />,
  );
  expect(sipOnly).not.toContain("ETX · Mod ratings");
  expect(sipOnly.match(/<article/g)).toHaveLength(1);
});

it("omits charts for saved overall ratings without category values", () => {
  const ratings = profileRatingsSchema.parse({
    otr: null,
    sip: { api: null, csv: { value: 2000, importedAt: null } },
    etx: {
      value: 5,
      mods: null,
      provisional: false,
      outdated: false,
      importedAt: null,
    },
  });
  expect(renderToStaticMarkup(<PlayerRatingRadar ratings={ratings} />)).toBe(
    "",
  );
});
