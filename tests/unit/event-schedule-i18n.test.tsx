import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { EventSchedule } from "../../src/components/event-schedule";
import { sourceMessages } from "../../scripts/i18n";
import en from "../../messages/en";
import hans from "../../messages/zh-Hans";
import hant from "../../messages/zh-Hant";

beforeEach(() => vi.stubGlobal("React", React));
afterEach(() => vi.unstubAllGlobals());

it.each([
  { stages: ["knockout"], selected: "Double elimination" },
  { stages: ["exhibition", "knockout"], selected: "Double elimination" },
  { stages: ["knockout", "group"], selected: "Group stage / Swiss" },
  { stages: ["knockout"], standings: true, selected: "Group stage / Swiss" },
  { stages: ["exhibition"], standings: true, selected: "Exhibition" },
  { stages: [], selected: "Group stage / Swiss" },
  {
    stages: ["knockout"],
    phases: [
      { id: "archive", label: "Opening phase" },
      { id: "knockout", label: "Finals" },
    ],
    selected: "Opening phase",
  },
])(
  "opens $selected for stages $stages",
  ({ stages, standings, phases, selected }) => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <EventSchedule
          edition="synthetic"
          phases={phases}
          groups={
            standings
              ? [
                  {
                    key: "A",
                    name: "Group A",
                    version: "1",
                    rows: [],
                    rankingPending: true,
                    criteria: null,
                    rulesVersions: [],
                  },
                ]
              : []
          }
          matches={stages.map((stage) => ({
            id: stage,
            stage,
            round: "R1",
            pool: "Pool",
            time: "—",
            red: "Aurora",
            blue: "Comets",
            score: null,
          }))}
        />
      </NextIntlClientProvider>,
    );
    expect(html).toContain(`aria-pressed="true">${selected}</button>`);
    if (selected === "Double elimination") {
      expect(html).toContain('data-match-id="knockout"');
      expect(html).not.toContain("No matches in this view.");
    }
  },
);

it("links the streamer name when a public room is present", () => {
  const match = {
    round: "Final",
    stage: "knockout",
    pool: "Pool",
    time: "—",
    red: "Aurora",
    blue: "Comets",
    score: null,
  };
  const html = renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      <EventSchedule
        edition="synthetic"
        matches={[
          {
            ...match,
            id: "linked",
            streamer: "Room host",
            streamerUrl: "https://stream.example.test/123",
          },
          {
            ...match,
            id: "unlinked",
            streamer: "Host without room",
            commentators: "Commentator One · Commentator Two",
          },
          { ...match, id: "unassigned" },
        ]}
      />
    </NextIntlClientProvider>,
  );
  expect(html).toContain(
    '<a href="https://stream.example.test/123" target="_blank" rel="noreferrer">Room host</a>',
  );
  expect(html).toContain("<th scope=\"col\">Commentators</th>");
  expect(html).toContain("<td>Host without room</td><td>Commentator One · Commentator Two</td></tr>");
  const unassigned = html.match(/<tr id="row-unassigned">.*?<\/tr>/)?.[0];
  expect(unassigned).toMatch(/<td>—<\/td><\/tr>$/);
});

it("registers the schedule table labels for extraction", () => {
  const messages = sourceMessages();
  for (const label of [
    "Mappool",
    "Match time",
    "Match result",
    "Red team",
    "Score",
    "Blue team",
    "First pick",
    "First ban",
    "Red bans",
    "Blue bans",
    "MPLink",
    "Recording",
    "Referee",
    "Streamer",
    "Commentators",
  ])
    expect(messages.has(label), label).toBe(true);
});

it.each([
  ["en", en, "Red team", "Blue team", "Match time", "Match result", "First ban"],
  ["zh-Hans", hans, "红方", "蓝方", "比赛时间", "比赛结果", "先禁图方"],
  ["zh-Hant", hant, "紅方", "藍方", "比賽時間", "比賽結果", "先禁圖方"],
] as const)(
  "translates headers and keeps literal team names in %s",
  (locale, messages, red, blue, time, result, firstBan) => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider
        locale={locale}
        messages={messages}
        timeZone="UTC"
      >
        <EventSchedule
          edition="synthetic"
          matches={[
            {
              id: "final",
              round: "GF",
              stage: "knockout",
              pool: "Original Pool",
              time: "2026-01-01",
              red: "Red team 原文",
              blue: "Blue team 原文",
              score: [1, 0],
              firstPick: "Blue team 原文",
              firstBan: "Red team 原文",
            },
          ]}
        />
      </NextIntlClientProvider>,
    );
    expect(html).toContain(`<th scope="col">${time}</th>`);
    expect(html).toContain(`<th scope="col">${result}</th>`);
    expect(html).toContain(`<th scope="col">${red}</th>`);
    expect(html).toContain(`<th scope="col">${blue}</th>`);
    expect(html).toContain(`<th scope="col">${firstBan}</th>`);
    expect(html).toContain("<td>Blue team 原文</td><td>Red team 原文</td>");
    expect(html).toContain("Red team 原文");
    expect(html).toContain("Blue team 原文");
    expect(html).toContain("Original Pool");
    if (locale !== "en") {
      expect(html).not.toContain('<th scope="col">Red team</th>');
      expect(html).not.toContain('<th scope="col">Blue team</th>');
    }
  },
);
