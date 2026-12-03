import type { AppTranslator } from "../i18n/translate";
import { recordedArchiveMatch } from "../lib/historical-archive";
import { slotLabel } from "../lib/mappool-model";
import { officialImageUrl } from "../lib/osu-image-urls";
import {
  ReadFailure,
  type Archive,
  type Fixture,
  type Tournament,
  type publicReads,
} from "./api";
import type { Command } from "./commands";
import {
  brandImage,
  editionPath,
  link,
  metric,
  playerAvatar,
  richReply,
  safeText,
  siteImage,
  sitePath,
  timestamp,
  type Field,
} from "./presentation";

type SeasonCommand = Extract<Command, { season: string }>;
type Reads = ReturnType<typeof publicReads>;
const normalize = (value: string) =>
  value.normalize("NFKC").trim().toLowerCase();
const matchesText = (value: string, query?: string) =>
  !query || normalize(value).includes(normalize(query));
function select<T>(
  items: T[],
  query: string | undefined,
  names: (item: T) => string[],
) {
  if (!query) return items;
  const exact = items.filter((item) =>
    names(item).some((name) => normalize(name) === normalize(query)),
  );
  return exact.length
    ? exact
    : items.filter((item) =>
        names(item).some((name) => matchesText(name, query)),
      );
}

function seasonImage(edition: Tournament, origin: string) {
  return (
    siteImage(origin, edition.branding.keyVisual) ??
    (edition.overview.kind === "historical_archive"
      ? siteImage(origin, edition.overview.keyVisual?.src)
      : undefined) ??
    siteImage(origin, edition.branding.logo) ??
    brandImage(origin)
  );
}

type View = { edition: Tournament; origin: string; tr: AppTranslator };
function seasonCard(
  view: View,
  section: "mappools" | "teams" | "schedule",
  label: string,
  fields: Field[],
  empty: string,
  total = fields.length,
) {
  const { edition, origin, tr } = view;
  return richReply(
    {
      title: `${safeText(edition.name, 65)} · ${label}`,
      thumbnail: seasonImage(edition, origin),
      ...(fields.length ? { fields } : { description: empty }),
      ...(total > fields.length && {
        footer: {
          text: tr("liru_preview_count", { shown: fields.length, total }),
        },
      }),
    },
    [
      {
        label,
        url: sitePath(origin, `${editionPath(edition.slug)}/${section}`),
      },
    ],
  );
}

type MapRow = {
  slot: string;
  title: string;
  beatmapId?: number | null;
  stars?: number | null;
  cover?: string;
};
type Pool = { name: string; round?: string; path?: string; maps: MapRow[] };

async function mappoolCard(
  view: View,
  reads: Reads,
  archive: Archive | null,
  round?: string,
) {
  const { edition, origin, tr } = view;
  const base = `${editionPath(edition.slug)}/mappools`;
  let pools: Pool[];
  if (archive) {
    pools = archive.pools.map(({ id, name, maps }) => ({
      name,
      path: `${base}?pool=${encodeURIComponent(id)}`,
      maps: maps.map(
        ({
          slot,
          title,
          beatmapId,
          stars,
          backgroundSetId,
          beatmapSetId,
          coverPath,
        }) => ({
          slot,
          title: title ?? "",
          beatmapId,
          stars,
          cover:
            siteImage(origin, coverPath)?.url ??
            (backgroundSetId || beatmapSetId
              ? officialImageUrl("cover", (backgroundSetId ?? beatmapSetId)!)
              : undefined),
        }),
      ),
    }));
  } else if (edition.overview.kind === "preview") {
    pools = edition.overview.document.pools.map(({ name, groups }) => ({
      name,
      maps: groups.flatMap(({ category, maps }) =>
        maps.map(({ title }) => ({ slot: category, title })),
      ),
    }));
  } else {
    pools = (await reads.mappools(edition.slug)).map((pool) => ({
      name: pool.name,
      round: pool.roundName,
      path: `${base}?pool=${encodeURIComponent(pool.id)}`,
      maps: pool.entries.map(({ category, position, beatmapId, metadata }) => ({
        slot: slotLabel(category, position),
        beatmapId,
        stars: metadata.stars,
        title: `${metadata.artist} – ${metadata.title} [${metadata.difficulty}]`,
        cover:
          metadata.setId > 0
            ? officialImageUrl("cover", metadata.setId)
            : undefined,
      })),
    }));
  }
  const selected = select(pools, round, ({ name, round }) =>
    round ? [name, round] : [name],
  );
  const label = tr("Mappools");
  if (selected.length === 1) {
    const pool = selected[0];
    const fields = pool.maps.slice(0, 8).map((map) => ({
      name: safeText(map.slot, 24),
      value:
        (map.beatmapId
          ? link(
              safeText(map.title || String(map.beatmapId), 90),
              `https://osu.ppy.sh/beatmaps/${map.beatmapId}`,
            )
          : safeText(map.title, 90) || "—") +
        (map.stars && map.stars > 0 ? ` · ${map.stars.toFixed(2)}★` : ""),
      inline: true,
    }));
    const cover = pool.maps.find((map) => map.cover)?.cover;
    return richReply(
      {
        title: safeText(pool.name),
        description: [
          safeText(edition.name),
          pool.round && pool.round !== pool.name && safeText(pool.round),
        ]
          .filter(Boolean)
          .join(" · "),
        fields,
        ...(cover
          ? { image: { url: cover } }
          : { thumbnail: seasonImage(edition, origin) }),
        ...(pool.maps.length > fields.length && {
          footer: {
            text: tr("liru_preview_count", {
              shown: fields.length,
              total: pool.maps.length,
            }),
          },
        }),
      },
      [{ label, url: sitePath(origin, pool.path ?? base) }],
    );
  }
  const fields = selected.slice(0, 6).map((pool) => ({
    name: safeText(pool.name),
    value: [
      pool.round && pool.round !== pool.name && safeText(pool.round),
      tr("liru_map_slots", { count: pool.maps.length }),
      pool.path && link(label, sitePath(origin, pool.path)),
    ]
      .filter(Boolean)
      .join(" · "),
  }));
  return seasonCard(
    view,
    "mappools",
    label,
    fields,
    tr("liru_no_mappool"),
    selected.length,
  );
}

type Team = {
  name: string;
  id?: string;
  captain?: { name: string; osuId?: number };
  members: string[] | null;
};

function teamCard(view: View, archive: Archive | null, team?: string) {
  const { edition, origin, tr } = view;
  const overview = edition.overview;
  let teams: Team[] = [];
  if (archive) {
    const players = new Map<string, Archive["players"]>();
    for (const member of archive.players) {
      if (!member.teamId) continue;
      const roster = players.get(member.teamId) ?? [];
      roster.push(member);
      players.set(member.teamId, roster);
    }
    teams = archive.teams.map(({ id, name }) => {
      const roster = players.get(id) ?? [];
      const captain = roster.find((member) => member.role === "captain");
      return {
        id,
        name,
        captain: captain && { name: captain.username, osuId: captain.osuId },
        members: roster.map(({ username }) => username),
      };
    });
  } else if (overview.kind === "database") {
    if (overview.unavailable.includes("teams"))
      throw new ReadFailure("unavailable");
    teams = overview.teams.map(
      ({ id, name, captainName, captainId, members }) => ({
        id,
        name,
        captain: { name: captainName, osuId: captainId },
        members: members?.map(({ username }) => username) ?? null,
      }),
    );
  } else if (overview.kind === "preview") {
    teams = overview.document.teams.map(({ name, captain, members }) => ({
      name,
      captain: { name: captain },
      members,
    }));
  }
  const selected = select(teams, team, (team) => [team.name, team.id ?? ""]);
  const label = tr("Teams");
  if (selected.length === 1) {
    const team = selected[0];
    const base = `${editionPath(edition.slug)}/teams`;
    const names = [...new Set(team.members ?? [])];
    const roster = names
      .slice(0, 10)
      .map((name) => safeText(name, 32))
      .join(" · ");
    return richReply(
      {
        title: safeText(team.name),
        description: safeText(edition.name),
        thumbnail: team.captain?.osuId
          ? playerAvatar(team.captain.osuId)
          : seasonImage(edition, origin),
        fields: [
          ...metric(
            "Captain",
            team.captain?.name ? safeText(team.captain.name) : null,
            false,
          ),
          ...metric(tr("liru_roster"), roster || tr("liru_no_roster"), false),
        ],
        ...(names.length > 10 && {
          footer: {
            text: tr("liru_preview_count", { shown: 10, total: names.length }),
          },
        }),
      },
      [
        {
          label,
          url: sitePath(
            origin,
            team.id ? `${base}/${encodeURIComponent(team.id)}` : base,
          ),
        },
      ],
    );
  }
  const fields = selected.slice(0, 6).map((team) => ({
    name: safeText(team.name),
    value: team.captain?.name
      ? `Captain · ${safeText(team.captain.name)}`
      : tr("liru_no_roster"),
    inline: true,
  }));
  return seasonCard(
    view,
    "teams",
    label,
    fields,
    tr("liru_no_team"),
    selected.length,
  );
}

const publicTime = (fixture: Fixture) =>
  fixture.publishedAt &&
  fixture.confirmed &&
  fixture.status !== "cancelled" &&
  timestamp(fixture.scheduledAt);

function scheduleCard(
  view: View,
  archive: Archive | null,
  fixtures: Fixture[],
  round: string | undefined,
  team: string | undefined,
  now: number,
) {
  const { edition, origin, tr } = view;
  const base = editionPath(edition.slug);
  const teams = new Map(archive?.teams.map(({ id, name }) => [id, name]));
  const events = archive
    ? archive.matches.filter(recordedArchiveMatch).map((match) => ({
        id: match.id,
        label: match.label,
        round: match.stage,
        home: teams.get(match.teamA) ?? "",
        away: teams.get(match.teamB) ?? "",
        time: match.scheduledAt,
        score:
          match.score?.join("–") ??
          (match.forfeitWinner !== undefined ? tr("Forfeit") : null),
      }))
    : fixtures.filter(publicTime).map((f) => ({
        id: f.id,
        label: f.label,
        round: f.roundName,
        home: f.home.team?.name ?? f.home.label,
        away: f.away.team?.name ?? f.away.label,
        time: f.scheduledAt,
        score: f.result ? `${f.result.homeWins}–${f.result.awayWins}` : null,
      }));
  const matching = events.filter(
    (event) =>
      matchesText(event.round, round) &&
      (matchesText(event.home, team) || matchesText(event.away, team)),
  );
  const sortableTime = (time: string | null) =>
    time ? Date.parse(time) || 0 : 0;
  matching.sort((a, b) => {
    const first = sortableTime(a.time);
    const second = sortableTime(b.time);
    return (
      Number(second >= now) - Number(first >= now) ||
      (first >= now ? first - second : second - first)
    );
  });
  let fields = matching.slice(0, 5).map((event) => ({
    name: safeText([event.round, event.label].filter(Boolean).join(" · ")),
    value: [
      `${safeText(event.home, 38) || "—"} **${event.score ?? "vs"}** ${safeText(event.away, 38) || "—"}`,
      timestamp(event.time),
      link(
        tr("liru_match_link"),
        sitePath(origin, `${base}/matches/${encodeURIComponent(event.id)}`),
      ),
    ]
      .filter(Boolean)
      .join("\n"),
  }));
  let total = matching.length;
  if (edition.overview.kind === "preview") {
    const entries = edition.overview.document.schedule.filter(
      ({ event }) => matchesText(event, round) && matchesText(event, team),
    );
    total = entries.length;
    fields = entries.slice(0, 5).map(({ event, date }) => ({
      name: safeText(event),
      value: safeText(date, 120) || "—",
    }));
  }
  return seasonCard(
    view,
    "schedule",
    tr("Schedule"),
    fields,
    tr("liru_no_schedule"),
    total,
  );
}

export async function runSeasonCommand(
  command: SeasonCommand,
  reads: Reads,
  origin: string,
  tr: AppTranslator,
  now: number,
) {
  const season = command.season;
  const edition = await reads.tournament(season);
  const view = { edition, origin, tr };
  if (command.name !== "tournament") {
    const archive =
      edition.overview.kind === "historical_archive"
        ? await reads.archive(season)
        : null;
    if (command.name === "mappool")
      return mappoolCard(view, reads, archive, command.round);
    if (command.name === "team") return teamCard(view, archive, command.team);
    const fixtures =
      edition.overview.kind === "database" ? await reads.fixtures(season) : [];
    return scheduleCard(
      view,
      archive,
      fixtures,
      command.round,
      command.team,
      now,
    );
  }

  const [state, fixtures] = await Promise.all([
    reads.enrollment(season),
    reads.fixtures(season),
  ]);
  const next = fixtures
    .filter(
      (f) =>
        publicTime(f) &&
        f.status === "scheduled" &&
        !f.result &&
        Date.parse(f.scheduledAt!) > now,
    )
    .sort((a, b) => Date.parse(a.scheduledAt!) - Date.parse(b.scheduledAt!))[0];
  const base = editionPath(season);
  const { overview, registration } = edition;
  const hasRules =
    overview.kind === "historical_archive"
      ? Boolean(overview.rulebook)
      : overview.kind === "preview"
        ? overview.document.rules.length > 0
        : Boolean(edition.rules);
  const counts =
    overview.kind === "historical_archive"
      ? overview.counts
      : overview.kind === "preview"
        ? {
            teams: overview.document.teams.length,
            pools: overview.document.pools.length,
          }
        : {
            teams: overview.unavailable.includes("teams")
              ? null
              : overview.teams.length,
            pools: overview.unavailable.includes("pools")
              ? null
              : overview.pools.length,
          };
  return richReply(
    {
      title: safeText(edition.name),
      ...(edition.summary && { description: safeText(edition.summary, 240) }),
      image: seasonImage(edition, origin),
      fields: [
        ...metric(tr("Registration"), tr(`liru_registration_${state}`)),
        ...metric(tr("Teams"), counts.teams?.toString() ?? null),
        ...metric(tr("Mappools"), counts.pools?.toString() ?? null),
        ...metric(
          tr("liru_opens_at"),
          timestamp(registration?.opensAt ?? null),
        ),
        ...metric(
          tr("liru_closes_at"),
          timestamp(registration?.closesAt ?? null),
        ),
        ...metric(
          tr("liru_next_match"),
          next
            ? `${link(safeText(next.label, 45), sitePath(origin, `${base}/matches/${encodeURIComponent(next.id)}`))} · ${safeText(next.roundName, 50)} · ${timestamp(next.scheduledAt)}`
            : tr("liru_no_next_match"),
          false,
        ),
      ],
    },
    [
      { label: tr("liru_tournament_link"), url: sitePath(origin, base) },
      ...(hasRules
        ? [{ label: tr("Rules"), url: sitePath(origin, `${base}#rules`) }]
        : []),
      ...(registration
        ? [
            {
              label: tr("Registration"),
              url: sitePath(origin, `${base}/register`),
            },
          ]
        : []),
      { label: tr("Schedule"), url: sitePath(origin, `${base}/schedule`) },
    ],
  );
}
