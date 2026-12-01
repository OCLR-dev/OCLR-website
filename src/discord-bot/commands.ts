import { z } from "zod";
import type { Locale } from "../i18n/config";
import type { AppTranslator } from "../i18n/translate";
import { editionSlugSchema } from "../lib/editions";
import { recordedArchiveMatch } from "../lib/historical-archive";
import { parseOsuProfile } from "../lib/osu-profile-model";
import {
  publicReads,
  ReadFailure,
  type Fetch,
  type Fixture,
  type Participation,
} from "./api";
import { botTranslator } from "./messages";
import {
  editionPath,
  link,
  metric,
  playerAvatar,
  richMessage,
  richReply,
  safeText,
  sitePath,
  timestamp,
} from "./presentation";
import { runSeasonCommand } from "./season-commands";

const seasonOption = z.string().trim().toLowerCase().pipe(editionSlugSchema);
const playerOption = z.string().trim().min(1).max(100);
const filterOption = z.string().trim().min(1).max(80);
const commandSchema = z.discriminatedUnion("name", [
  z.strictObject({
    name: z.literal("profile"),
    player: playerOption,
    season: seasonOption.optional(),
  }),
  z.strictObject({
    name: z.literal("history"),
    player: playerOption,
    season: seasonOption.optional(),
  }),
  z.strictObject({ name: z.literal("tournament"), season: seasonOption }),
  z.strictObject({
    name: z.literal("mappool"),
    season: seasonOption,
    round: filterOption.optional(),
  }),
  z.strictObject({
    name: z.literal("team"),
    season: seasonOption,
    team: filterOption.optional(),
  }),
  z.strictObject({
    name: z.literal("schedule"),
    season: seasonOption,
    round: filterOption.optional(),
    team: filterOption.optional(),
  }),
  z.strictObject({ name: z.literal("mra"), player: playerOption }),
]);
export type Command = z.infer<typeof commandSchema>;
export type CommandOutcome =
  "ok" | "missing" | "limited" | "unavailable" | "invalid";

export function problem(
  tr: AppTranslator,
  outcome: Exclude<CommandOutcome, "ok">,
  origin: string,
  command?: Command["name"],
) {
  const content =
    outcome === "missing"
      ? tr(
          command && options[command][0] === "season"
            ? "liru_no_tournament"
            : "liru_no_player",
        )
      : tr(`liru_${outcome}`);
  return {
    outcome,
    message: richMessage({
      description: content,
      thumbnail: { url: sitePath(origin, "/mascot/liru/chat-icon.webp") },
    }),
  };
}

const descriptionKeys = {
  profile: "liru_profile_description",
  history: "liru_history_description",
  tournament: "liru_tournament_description",
  mra: "liru_mra_description",
  mappool: "liru_mappool_description",
  team: "liru_team_description",
  schedule: "liru_schedule_description",
};
type OptionName = "player" | "season" | "round" | "team";
const options: Record<Command["name"], readonly OptionName[]> = {
  profile: ["player", "season"],
  history: ["player", "season"],
  tournament: ["season"],
  mra: ["player"],
  mappool: ["season", "round"],
  team: ["season", "team"],
  schedule: ["season", "round", "team"],
};

function description(key: string) {
  return {
    description: botTranslator("en")(key),
    description_localizations: {
      "zh-CN": botTranslator("zh-Hans")(key),
      "zh-TW": botTranslator("zh-Hant")(key),
    },
  };
}
export function guildCommand() {
  return {
    name: "oclr",
    type: 1,
    ...description("liru_command_description"),
    options: (Object.keys(options) as Command["name"][]).map((name) => ({
      type: 1,
      name,
      ...description(descriptionKeys[name]),
      options: options[name].map((option) => ({
        type: 3,
        name: option,
        ...description(`liru_${option}_option`),
        required:
          option === "player" ||
          (option === "season" && options[name][0] === "season"),
        max_length: option === "player" ? 100 : 80,
      })),
    })),
  };
}

const interactionCommand = z.object({
  name: z.literal("oclr"),
  type: z.literal(1),
  options: z.tuple([
    z.object({
      type: z.literal(1),
      name: z.string(),
      options: z
        .array(
          z.object({
            type: z.literal(3),
            name: z.enum(["player", "season", "round", "team"]),
            value: z.string(),
          }),
        )
        .max(3)
        .optional(),
    }),
  ]),
});

export function parseCommand(input: unknown) {
  const parsed = interactionCommand.safeParse(input);
  if (!parsed.success) return null;
  const { name, options: args = [] } = parsed.data.options[0];
  if (new Set(args.map((argument) => argument.name)).size !== args.length)
    return null;
  const command = commandSchema.safeParse({
    name,
    ...Object.fromEntries(args.map(({ name, value }) => [name, value])),
  });
  return command.success ? command.data : null;
}

const playerPath = (osuId: number, season?: string) =>
  `/players/${osuId}${season ? `?edition=${season}` : ""}`;
const publicProfile = (
  tr: AppTranslator,
  origin: string,
  osuId: number,
  season?: string,
) => ({
  label: tr("liru_oclr_profile"),
  url: sitePath(origin, playerPath(osuId, season)),
});

function participationText(row: Participation, tr: AppTranslator) {
  const role = row.captain ? "captain" : (row.role ?? row.participation);
  const roleText: Record<typeof role, string> = {
    captain: "Captain",
    player: tr("Player"),
    coach: tr("Coach"),
    free_agent: tr("Free agent"),
    accepted: tr("liru_accepted"),
    finalized_roster: tr("Player"),
    historical: tr("liru_participant"),
  };
  const names = new Map(
    (row.coachedTeams ?? []).map(({ id, name }) => [id, name]),
  );
  if (row.team) names.set(row.team.id, row.team.name);
  const teams = [...names.values()]
    .slice(0, 3)
    .map((name) => safeText(name, 44));
  const tier =
    row.captain || role === "captain"
      ? null
      : row.tier && row.tier > 0
        ? `${tr("Tier")} ${row.tier}`
        : null;
  return [roleText[role], ...teams, tier].filter(Boolean).join(" · ");
}

function placementText(row: Participation, tr: AppTranslator) {
  const range = row.placingRange;
  if (range) {
    const rank =
      range.start === range.end
        ? String(range.start)
        : `${range.start}–${range.end}`;
    return tr(
      range.tied
        ? "liru_tied_placement"
        : range.official
          ? "liru_placement"
          : "liru_recorded_placement",
      { rank },
    );
  }
  return row.placing
    ? tr("liru_placement", { rank: row.placing })
    : tr("liru_no_placement");
}

function teamResultText(
  match: { id: string; label: string },
  scoreboard: string,
  origin: string,
  season: string,
) {
  const url = sitePath(
    origin,
    `${editionPath(season)}/matches/${encodeURIComponent(match.id)}`,
  );
  return `${link(safeText(match.label, 24), url)} · ${scoreboard}`;
}

async function teamResults(
  rows: Participation[],
  reads: ReturnType<typeof publicReads>,
  tr: AppTranslator,
  origin: string,
  season: string,
) {
  const teamIds = new Set(
    rows.flatMap((row) => [
      row.team?.id,
      ...(row.coachedTeams ?? []).map((team) => team.id),
    ]),
  );
  teamIds.delete(undefined);
  if (!teamIds.size) return null;

  let results: string[];
  if (rows.some((row) => row.participation === "historical")) {
    const archive = await reads.archive(season);
    const teams = new Map(
      archive.teams.map(({ id, name }) => [id, safeText(name, 35)]),
    );
    results = archive.matches
      .filter(
        (match) =>
          recordedArchiveMatch(match) &&
          (teamIds.has(match.teamA) || teamIds.has(match.teamB)) &&
          teams.has(match.teamA) &&
          teams.has(match.teamB),
      )
      .sort(
        (a, b) =>
          (Date.parse(b.scheduledAt ?? "") || 0) -
          (Date.parse(a.scheduledAt ?? "") || 0),
      )
      .slice(0, 3)
      .map((match) => {
        const red = teams.get(match.teamA);
        const blue = teams.get(match.teamB);
        const score =
          match.forfeitWinner === undefined
            ? `${red} ${match.score!.join("–")} ${blue}`
            : `${red} (${tr(match.forfeitWinner === 0 ? "Winner" : "Forfeit")}) · ${blue} (${tr(match.forfeitWinner === 1 ? "Winner" : "Forfeit")})`;
        return teamResultText(match, score, origin, season);
      });
  } else {
    const resultDate = (f: Fixture) =>
      Date.parse(f.scheduledAt ?? f.result!.updatedAt) || 0;
    results = (await reads.fixtures(season))
      .filter(
        (f) =>
          f.publishedAt &&
          f.result &&
          f.stage !== "exhibition" &&
          f.status !== "cancelled" &&
          (teamIds.has(f.home.team?.id) || teamIds.has(f.away.team?.id)),
      )
      .sort((a, b) => resultDate(b) - resultDate(a))
      .slice(0, 3)
      .map((match) => {
        const { home, away, result } = match;
        const red = safeText(home.team?.name ?? home.label, 35);
        const blue = safeText(away.team?.name ?? away.label, 35);
        return teamResultText(
          match,
          `${red} ${result!.homeWins}–${result!.awayWins} ${blue}`,
          origin,
          season,
        );
      });
  }
  const value = results.reduce((text, result) => {
    const next = text ? `${text}\n${result}` : result;
    return next.length <= 1024 ? next : text;
  }, "");
  return {
    name: tr("liru_team_results"),
    value: value || tr("liru_no_team_results"),
  };
}

async function resolvePlayer(
  input: string,
  reads: ReturnType<typeof publicReads>,
) {
  if (/^\d+$/.test(input) || /[/\\?#%]/.test(input)) {
    try {
      return parseOsuProfile(input).osuId;
    } catch {
      throw new ReadFailure("missing");
    }
  }
  if (input.length > 64) throw new ReadFailure("missing");
  return (await reads.name(input)).osuId;
}

type Context = { origin: string; locale: Locale; request: Fetch; now: number };
export async function runCommand(
  command: Command,
  { origin, locale, request, now }: Context,
) {
  const tr = botTranslator(locale);
  const reads = publicReads(origin, AbortSignal.timeout(8_000), request);
  try {
    if (!("player" in command))
      return await runSeasonCommand(command, reads, origin, tr, now);

    const osuId = await resolvePlayer(command.player, reads);
    if (command.name === "history") {
      const rows = await reads.participations(osuId, command.season);
      if (!rows.length) throw new ReadFailure("missing");
      const seasons = command.season
        ? [command.season]
        : await reads.recentSeasons(
            new Set(rows.map((row) => row.editionSlug)),
            5,
          );
      if (!seasons.length) throw new ReadFailure("missing");
      const fields = seasons.map((season) => {
        const entries = rows.filter((row) => row.editionSlug === season);
        return {
          name: safeText(entries[0].editionName),
          value: [
            ...new Set(
              entries.map((row) =>
                [
                  participationText(row, tr),
                  placementText(row, tr),
                  row.sourceReference
                    ? safeText(row.sourceReference, 48)
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · "),
              ),
            ),
          ]
            .slice(0, 2)
            .join("\n"),
        };
      });
      if (command.season) {
        const recent = await teamResults(
          rows,
          reads,
          tr,
          origin,
          command.season,
        );
        if (recent) fields.push(recent);
      }
      const newest = rows.find((row) => row.editionSlug === seasons[0])!;
      return richReply(
        {
          title: `${safeText(newest.username, 65)} · ${tr("liru_history_title")}`,
          thumbnail: playerAvatar(osuId),
          fields,
        },
        [publicProfile(tr, origin, osuId, command.season)],
      );
    }

    const profile = await reads.profile(
      osuId,
      command.name === "profile" ? command.season : undefined,
    );
    const name = safeText(
      profile.identity.currentUsername ?? profile.identity.username,
      65,
    );
    if (command.name === "mra") {
      const saved = await reads.mra(osuId).catch((error) => {
        if (error instanceof ReadFailure && error.kind === "missing")
          throw new ReadFailure("unavailable");
        throw error;
      });
      const value =
        saved.state === "pending"
          ? tr("liru_mra_pending")
          : saved.mra === null
            ? tr("liru_mra_missing")
            : saved.mra.toFixed(2);
      return richReply(
        {
          title: name,
          thumbnail: playerAvatar(osuId),
          fields: [
            ...metric(tr("MRA v4"), `**${value}**`),
            ...metric(
              tr("liru_calculated_at"),
              saved.state === "ready" ? timestamp(saved.calculatedAt) : null,
            ),
          ],
        },
        [
          publicProfile(tr, origin, osuId),
          {
            label: tr("Ranking"),
            url: sitePath(origin, "/ranking/performance"),
          },
        ],
      );
    }

    const snapshot = profile.snapshot;
    const statistics = snapshot?.profile.statistics;
    const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
    const selected = command.season
      ? profile.participation.filter(
          (p) => p.osuId === osuId && p.editionSlug === command.season,
        )
      : [];
    return richReply(
      {
        title: name,
        thumbnail: playerAvatar(osuId),
        fields: [
          ...metric("osu! ID", String(osuId)),
          ...metric(
            "pp",
            statistics?.pp == null ? null : number.format(statistics.pp),
          ),
          ...metric(
            tr("Global rank"),
            statistics?.globalRank == null
              ? null
              : `#${number.format(statistics.globalRank)}`,
          ),
          ...(snapshot
            ? metric(
                tr(snapshot.stale ? "liru_snapshot_stale" : "liru_snapshot_at"),
                timestamp(snapshot.profile.fetchedAt),
                false,
              )
            : [{ name: tr("liru_no_snapshot"), value: "—", inline: false }]),
          ...(command.season
            ? [
                {
                  name: selected.length
                    ? safeText(selected[0].editionName)
                    : command.season,
                  value: selected.length
                    ? [
                        ...new Set(
                          selected.map((row) => participationText(row, tr)),
                        ),
                      ]
                        .slice(0, 2)
                        .join("\n")
                    : tr("liru_no_participation"),
                },
              ]
            : []),
        ],
      },
      [
        publicProfile(tr, origin, osuId, command.season),
        {
          label: tr("liru_osu_profile"),
          url: `https://osu.ppy.sh/users/${osuId}`,
        },
      ],
    );
  } catch (error) {
    return problem(
      tr,
      error instanceof ReadFailure ? error.kind : "unavailable",
      origin,
      command.name,
    );
  }
}
