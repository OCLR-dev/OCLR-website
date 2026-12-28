import { createTranslator } from "next-intl";
import en from "../../messages/en";
import hans from "../../messages/zh-Hans";
import hant from "../../messages/zh-Hant";
import type { DiscordMappoolSlotChange } from "@/db/schema";
import type { publishedRundown } from "./discord-result-rundown";
import { brandImage } from "../discord-bot/presentation";
import type { Locale } from "../i18n/config";
import { appTranslator } from "../i18n/translate";
import { beatmapListCoverUrl } from "./beatmap-artwork";
import type { PublicFixture } from "./public-competition";

const catalogs = { en: en.ui, "zh-Hans": hans.ui, "zh-Hant": hant.ui };

export function discordTranslator(locale: Locale) {
  const native = createTranslator({ locale, messages: catalogs[locale] });
  return appTranslator(
    (key, values) => native(key as keyof typeof en.ui, values),
    locale,
  );
}

const proposalColor = 0x7951ae;

export function discordResultTestMessage(
  locale: Locale,
  edition: string,
  kind: "result" | "proposal" = "result",
) {
  const tr = discordTranslator(locale);
  return {
    allowed_mentions: { parse: [] },
    embeds: [
      {
        ...(kind === "proposal" && { color: proposalColor }),
        title:
          kind === "proposal"
            ? tr("Test reschedule notification")
            : tr("Test match result notification"),
        description: tr(
          "This test confirms the Discord destination for {edition}.",
          { edition: plain(edition, 80) },
        ),
      },
    ],
  };
}

const singleLine = (text: string) => text.replace(/[\s\p{Cc}]+/gu, " ").trim();

const plain = (text: string, max: number) =>
  Array.from(singleLine(text))
    .slice(0, max)
    .join("")
    .replace(/[\\`*_~|[\]<>()]/g, "\\$&");

type ScheduleNoticeKind =
  "proposal" | "agreement" | "approval" | "response_reminder";

function scheduleNoticeCopy(
  kind: ScheduleNoticeKind,
  actingTeam: string,
  tr: ReturnType<typeof discordTranslator>,
) {
  switch (kind) {
    case "proposal":
      return {
        title: tr("Match reschedule proposed"),
        description: tr(
          "{team} proposed new match times. The official start still applies.",
          { team: plain(actingTeam, 70) },
        ),
        startLabel: tr("Proposed new start times"),
      };
    case "response_reminder":
      return {
        title: tr("Reschedule response reminder"),
        description: tr(
          "{team}, please respond to the proposed times. The official start still applies.",
          { team: plain(actingTeam, 70) },
        ),
        startLabel: tr("Proposed new start times"),
      };
    case "agreement":
      return {
        title: tr("Captains agreed on a match time"),
        description: tr(
          "{team} accepted the proposed time and submitted it for staff review.",
          { team: plain(actingTeam, 70) },
        ),
        startLabel: tr("Agreed start"),
      };
    case "approval":
      return {
        title: tr("Match reschedule approved"),
        description: tr(
          "Staff approved the schedule change. The new start time is official.",
        ),
        startLabel: tr("New official start"),
      };
  }
}

function captainMentions(recipientUids: string[]) {
  return {
    ...(recipientUids.length > 0 && {
      content: recipientUids.map((uid) => `<@${uid}>`).join(" "),
    }),
    allowed_mentions: {
      parse: [],
      ...(recipientUids.length > 0 && { users: recipientUids }),
    },
  };
}

function changedSlotList(changes: DiscordMappoolSlotChange[]) {
  if (changes.length <= 12) {
    const link = (id: number | null) =>
      id === null ? "—" : `[${id}](https://osu.ppy.sh/beatmaps/${id})`;
    return changes
      .map(
        ({ slot, before, after }) =>
          `**${slot}** · ${link(before)} → ${link(after)}`,
      )
      .join("\n");
  }

  // Reorders may affect up to 999 slots. Group consecutive positions without
  // hiding gaps, so even a large edit fits in a single Discord embed.
  const ranges: string[] = [];
  let lastCategory = "";
  let lastPosition = 0;
  let firstSlot = "";
  for (const { slot } of changes) {
    const category = slot.slice(0, 2);
    const position = Number(slot.slice(2) || 1);
    if (category === lastCategory && position === lastPosition + 1) {
      ranges[ranges.length - 1] = `${firstSlot}–${position}`;
    } else {
      firstSlot = slot;
      ranges.push(slot);
    }
    lastCategory = category;
    lastPosition = position;
  }
  return ranges.join(", ");
}

export function discordMappoolMessage(input: {
  locale: Locale;
  origin: string;
  slug: string;
  poolId: string;
  poolName: string;
  roundName: string;
  kind: "published" | "changed";
  changes: DiscordMappoolSlotChange[];
  mappackUrl: string | null;
  showcaseVodUrl?: string | null;
  recipientUids: string[];
  continuation?: boolean;
  coverSetId?: number | null;
}) {
  const tr = discordTranslator(input.locale);
  const updated = input.changes.length > 0;
  const cover = beatmapListCoverUrl(input.coverSetId);
  const description = [
    `**${plain(input.poolName, 80)}** · ${plain(input.roundName, 80)}`,
  ];
  const overflow: string[] = [];
  const fits = (part: string) =>
    description.join("\n\n").length + part.length + 2 <= 4096;
  if (input.kind === "published" && !input.continuation) {
    const link = (label: string, url: string) => {
      // Delimit the Markdown destination even if its path has parentheses.
      const value = `[${label}](<${url.replace(/[<>\s]/g, encodeURIComponent)}>)`;
      if (fits(value)) description.push(value);
      else overflow.push(`${label}\n${url}`);
    };
    if (input.mappackUrl) link(tr("Download Mappack"), input.mappackUrl);
    else description.push(tr("Mappack not yet available"));
    if (input.showcaseVodUrl)
      link(tr("Watch Showcase recording"), input.showcaseVodUrl);
  }
  const linksAttached = overflow.length > 0;
  if (updated && !input.continuation) {
    const slots = `**${tr("Changed slots")}**\n${changedSlotList(input.changes)}`;
    if (fits(slots)) {
      description.push(slots);
    } else {
      const summary = tr("See the attached list of {count} changed slots.", {
        count: input.changes.length,
      });
      if (fits(summary)) description.push(summary);
      overflow.push(
        input.changes
          .map(
            ({ slot, before, after }) =>
              `${slot}  ${before ?? "—"} → ${after ?? "—"}`,
          )
          .join("\n"),
      );
    }
  }
  return {
    ...captainMentions(updated ? input.recipientUids : []),
    ...(overflow.length && {
      textAttachment: {
        name: linksAttached ? "mappool.txt" : "changed-slots.txt",
        text: overflow.join("\n\n"),
      },
    }),
    embeds: [
      {
        color: updated ? proposalColor : 0x287969,
        ...(cover && { thumbnail: { url: cover } }),
        title: updated ? tr("Mappool updated") : tr("Mappool published"),
        url: new URL(
          `/tournaments/${encodeURIComponent(input.slug)}/mappools?pool=${encodeURIComponent(input.poolId)}`,
          input.origin,
        ).href,
        description: description.join("\n\n"),
      },
    ],
  };
}

function matchThumbnail(origin: string, teamId?: string) {
  return teamId
    ? {
        url: new URL(`/api/teams/${encodeURIComponent(teamId)}/avatar`, origin)
          .href,
      }
    : brandImage(origin);
}

export function discordKnockoutMessage(input: {
  locale: Locale;
  origin: string;
  slug: string;
  fixtureId: string;
  roundName: string;
  fixtureLabel: string;
  home: string;
  away: string;
  scheduledAt: string | null;
  pool: { id: string; name: string } | null;
  artworkTeamId?: string;
  recipientUids: string[];
}) {
  const tr = discordTranslator(input.locale);
  const base = new URL(
    `/tournaments/${encodeURIComponent(input.slug)}/`,
    input.origin,
  );
  const start =
    input.scheduledAt && Math.floor(Date.parse(input.scheduledAt) / 1000);
  return {
    ...captainMentions(input.recipientUids),
    embeds: [
      {
        title: tr("Next knockout match"),
        url: new URL(`matches/${encodeURIComponent(input.fixtureId)}`, base)
          .href,
        color: proposalColor,
        thumbnail: matchThumbnail(input.origin, input.artworkTeamId),
        description: [
          `${plain(input.roundName, 60)} · ${plain(input.fixtureLabel, 45)}`,
          `**${plain(input.home, 70)} vs ${plain(input.away, 70)}**`,
        ].join("\n"),
        fields: [
          {
            name: tr("Official start"),
            value: start
              ? `<t:${start}:F> · <t:${start}:R>`
              : tr("Not yet scheduled"),
          },
          {
            name: tr("Mappool"),
            value: input.pool
              ? `[${plain(input.pool.name, 80)}](${new URL(`mappools?pool=${encodeURIComponent(input.pool.id)}`, base).href})`
              : tr("To be announced"),
          },
        ],
      },
    ],
  };
}

export function discordMatchReminder(input: {
  locale: Locale;
  origin: string;
  slug: string;
  fixtureId: string;
  roundName: string;
  label: string;
  home: string;
  away: string;
  scheduledAt: Date;
  recipientUids: string[];
}) {
  const tr = discordTranslator(input.locale);
  const start = Math.floor(input.scheduledAt.getTime() / 1000);
  return {
    ...captainMentions(input.recipientUids),
    embeds: [
      {
        title: tr("Match starting soon"),
        url: new URL(
          `/tournaments/${encodeURIComponent(input.slug)}/matches/${encodeURIComponent(input.fixtureId)}`,
          input.origin,
        ).href,
        color: proposalColor,
        description: [
          `${plain(input.roundName, 60)} · ${plain(input.label, 45)}`,
          `🟥 ${tr("Red Team")} · **${plain(input.home, 70)}**`,
          `🟦 ${tr("Blue Team")} · **${plain(input.away, 70)}**`,
          "Match in 15, Invites in 10",
        ].join("\n"),
        fields: [
          {
            name: tr("Official start"),
            value: `<t:${start}:F> · <t:${start}:R>`,
          },
        ],
      },
    ],
  };
}

type ScheduleChangeMessage = {
  locale: Locale;
  origin: string;
  slug: string;
  roundName: string;
  fixtureLabel: string;
  home: string | null;
  away: string | null;
  officialStart: string | null;
  recipientUids: string[];
} & (
  | {
      kind: "rescheduled" | "cancelled" | "restored";
      fixtureId: string;
      previousStart: string | null;
    }
  | { kind: "declined" | "withdrawn" | "rejected"; fixtureCancelled?: boolean }
);

function scheduleChangeTitle(
  kind: ScheduleChangeMessage["kind"],
  tr: ReturnType<typeof discordTranslator>,
) {
  switch (kind) {
    case "rescheduled":
      return tr("Match time changed");
    case "cancelled":
      return tr("Match cancelled");
    case "restored":
      return tr("Match reinstated");
    case "declined":
      return tr("Reschedule proposal declined");
    case "withdrawn":
      return tr("Reschedule request withdrawn");
    case "rejected":
      return tr("Reschedule request rejected by staff");
  }
}

export function discordScheduleChangeMessage(input: ScheduleChangeMessage) {
  const tr = discordTranslator(input.locale);
  const time = (value: string | null) =>
    value
      ? `<t:${Math.floor(Date.parse(value) / 1000)}:F>`
      : tr("To be announced");
  const fields = [];
  if ("previousStart" in input) {
    const previous = time(input.previousStart);
    fields.push({
      name: tr("Previous schedule"),
      value:
        input.kind === "restored"
          ? [tr("Cancelled"), ...(input.previousStart ? [previous] : [])].join(
              " · ",
            )
          : previous,
    });
  }
  const cancelled =
    input.kind === "cancelled" ||
    ("fixtureCancelled" in input && input.fixtureCancelled);
  fields.push({
    name: tr("Current official schedule"),
    value: cancelled ? tr("Cancelled") : time(input.officialStart),
  });
  const path =
    "fixtureId" in input
      ? `matches/${encodeURIComponent(input.fixtureId)}`
      : "schedule/requests";
  const side = (name: string | null) =>
    name ? plain(name, 70) : tr("To be announced");
  return {
    ...captainMentions(input.recipientUids),
    embeds: [
      {
        title: scheduleChangeTitle(input.kind, tr),
        url: new URL(
          `/tournaments/${encodeURIComponent(input.slug)}/${path}`,
          input.origin,
        ).href,
        color: proposalColor,
        description: [
          `${plain(input.roundName, 60)} · ${plain(input.fixtureLabel, 45)}`,
          `**${side(input.home)} vs ${side(input.away)}**`,
        ].join("\n"),
        fields,
      },
    ],
  };
}

export function discordScheduleMessage(input: {
  origin: string;
  slug: string;
  locale: Locale;
  editionName: string;
  roundName: string;
  fixtureLabel: string;
  home: string;
  away: string;
  actingTeam: string;
  kind: ScheduleNoticeKind;
  fixtureId?: string;
  artworkTeamId?: string;
  recipientUids: string[];
  official: string;
  times: string[];
}) {
  const {
    origin,
    slug,
    locale,
    editionName,
    roundName,
    fixtureLabel,
    home,
    away,
    actingTeam,
    kind,
    recipientUids,
    official,
    times,
  } = input;
  const tr = discordTranslator(locale);
  const copy = scheduleNoticeCopy(kind, actingTeam, tr);
  const reminder = kind === "response_reminder";
  const requestsUrl = new URL(
    `/tournaments/${encodeURIComponent(slug)}/schedule/requests`,
    origin,
  );
  if (reminder && input.fixtureId)
    requestsUrl.searchParams.set("fixture", input.fixtureId);
  const timestamp = (iso: string) =>
    `<t:${Math.floor(Date.parse(iso) / 1000)}:F>`;
  return {
    ...captainMentions(recipientUids),
    embeds: [
      {
        title: copy.title,
        url: requestsUrl.href,
        ...(reminder && {
          thumbnail: matchThumbnail(origin, input.artworkTeamId),
        }),
        color: kind === "proposal" || reminder ? proposalColor : 0x287969,
        author: { name: plain(editionName, 80) },
        description: [
          [plain(roundName, 60), plain(fixtureLabel, 45)].join(" · "),
          `**${plain(home, 70)} vs ${plain(away, 70)}**`,
          copy.description,
          ...(reminder
            ? [
                `[${tr("Respond to the reschedule request")}](${requestsUrl.href})`,
              ]
            : []),
        ].join("\n"),
        fields: [
          {
            name:
              kind === "proposal" || reminder
                ? tr("Current start time")
                : tr("Original start"),
            value: timestamp(official),
          },
          {
            name: copy.startLabel,
            value: times.map(timestamp).join("\n"),
          },
        ],
      },
    ],
  };
}

export function discordResultMessage({
  origin,
  locale,
  slug,
  fixtureId,
  editionName,
  fixture,
  correcting,
  rundown,
  png,
  replacing = false,
}: {
  origin: string;
  locale: Locale;
  slug: string;
  fixtureId: string;
  editionName?: string;
  fixture?: PublicFixture;
  correcting: boolean;
  rundown?: NonNullable<Awaited<ReturnType<typeof publishedRundown>>>;
  png?: Buffer;
  replacing?: boolean;
}) {
  const tr = discordTranslator(locale);
  const url = new URL(
    `/tournaments/${encodeURIComponent(slug)}/matches/${encodeURIComponent(fixtureId)}`,
    origin,
  ).href;
  const allowed_mentions = { parse: [] as string[] };
  const result = fixture?.result;
  if (!result || !fixture?.home.team || !fixture.away.team)
    return {
      allowed_mentions,
      attachments: [],
      embeds: [
        {
          title: replacing
            ? tr("Latest match result")
            : tr("Match result withdrawn"),
          url,
        },
      ],
    };

  const red = plain(fixture.home.team.name, 100);
  const blue = plain(fixture.away.team.name, 100);
  const title = correcting
    ? tr("Corrected match result")
    : tr("Published match result");
  const outcome = result.draw
    ? tr("Draw")
    : result.winnerTeamId === fixture.home.team.id
      ? `${tr("Winner")} · ${red}`
      : result.winnerTeamId === fixture.away.team.id
        ? `${tr("Winner")} · ${blue}`
        : null;
  const team = (side: "red" | "blue") =>
    side === "red" ? `🟥 ${tr("Red Team")}` : `🟦 ${tr("Blue Team")}`;
  const lines = (rundown?.rows ?? []).map((row) => {
    const slot = `\`${plain(row.slot, 35)}\``;
    const actor = row.side ? `${team(row.side)} ` : "";
    if (row.kind === "ban") return `${actor}Ban ${slot}`;
    const action =
      row.kind === "game" ? tr("Game") : row.kind === "tb" ? "TB" : "Pick";
    const mapOutcome =
      row.kind === "pick" && row.side && row.winner !== row.side
        ? tr("Break pick")
        : tr("Winner");
    const outcome = row.winner
      ? `${team(row.winner)} · ${mapOutcome}`
      : tr("Draw");
    return `${actor}${action} ${slot} → ${outcome} · **${row.score!.join("–")}**`;
  });
  if (rundown && !rundown.hasSelections)
    lines.unshift(tr("Ban and pick order was not recorded."));
  const full = lines.join("\n");
  const teamNames = (redName: string, blueName: string) =>
    `${team("red")} · ${redName}\n${team("blue")} · ${blueName}`;
  const legend = teamNames(red, blue);
  const inlineRundown = full && `${legend}\n\n${full}`;
  const summary = [
    [
      editionName && plain(editionName, 80),
      plain(fixture.roundName, 60),
      plain(fixture.label, 45),
    ]
      .filter(Boolean)
      .join(" · "),
    `**${red} ${result.homeWins}–${result.awayWins} ${blue}**`,
    outcome,
    `**${tr("Referee")}** · ${rundown?.referees.map((name) => plain(name, 24)).join(", ") || tr("Unassigned")}`,
    `**${tr("Streamer")}** · ${rundown?.streamer ? plain(rundown.streamer, 32) : tr("Unassigned")}`,
    `**${tr("Match time")}** · ${fixture.scheduledAt ? `<t:${Math.floor(Date.parse(fixture.scheduledAt) / 1000)}:F>` : tr("Time TBA")}`,
    result.mpUrl && `[osu! MP](${result.mpUrl})`,
  ]
    .filter(Boolean)
    .join("\n");
  const rundownTitle = tr("Match rundown");
  const overflow =
    inlineRundown.length > 3800 ||
    summary.length + title.length + rundownTitle.length + inlineRundown.length >
      6000;
  const rundownDescription = overflow
    ? `${legend}\n\n${tr("See the attachment for the full match rundown.")}`
    : inlineRundown;
  return {
    allowed_mentions,
    attachments: [],
    ...(png && { imageAttachment: { name: "oclr-result.png", png } }),
    ...(overflow && {
      textAttachment: {
        name: "match-rundown.txt",
        text: [
          teamNames(
            singleLine(fixture.home.team.name),
            singleLine(fixture.away.team.name),
          ),
          full.replaceAll("**", "").replaceAll("`", ""),
        ].join("\n\n"),
      },
    }),
    embeds: [
      {
        title,
        url,
        ...(png && { image: { url: "attachment://oclr-result.png" } }),
        color: result.draw
          ? proposalColor
          : result.winnerTeamId === fixture.home.team.id
            ? 0xe35568
            : 0x497fd7,
        description: summary,
      },
      ...(rundownDescription
        ? [{ title: rundownTitle, description: rundownDescription }]
        : []),
    ],
  };
}
