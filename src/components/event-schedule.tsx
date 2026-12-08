"use client";
import "../app/tournaments/[edition]/event-pages.css";
import { selectFragment, useUrlFragment } from "./url-fragment";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useAppTranslations } from "@/i18n/shared";
import type { BracketDisplay, BracketDisplayMatch } from "@/lib/bracket-model";
import { progressionColumns } from "@/lib/bracket-routing";
import type { EventMatch } from "@/lib/event-preview";
import { buildGroupLookup, type GroupMembership } from "@/lib/group-tone";
import type { PublicGroup } from "@/lib/public-competition";
import {
  orderScheduleMatches,
  type MatchTimeOrder,
} from "@/lib/schedule-summary";
import { BracketColumns } from "./bracket-columns";
import { GroupStandings } from "./public-matches";
import { PageHeading } from "./ui";
import {
  ArchivePoolStage,
  useArchivePoolStageFrames,
} from "./archive-pool-stage";
import competitionStyles from "./archive-competition.module.css";
import stageCards from "./player-participated-tournaments.module.css";
const EMPTY_ARTWORK: Record<string, string[]> = {};

export function EventSchedule({
  matches,
  groups = [],
  summaryGroups,
  edition,
  phases,
  defaultPhase,
  heading = true,
  timeZone,
  reviewMode = false,
  initialStatus = "all",
  competition,
  liveBracket = false,
  showMatchTools = liveBracket,
  stageArtwork = EMPTY_ARTWORK,
}: {
  matches: EventMatch[];
  groups?: PublicGroup[];
  summaryGroups?: GroupMembership[];
  edition: string;
  phases?: { id: string; label: string }[];
  defaultPhase?: string;
  heading?: boolean;
  timeZone?: string;
  reviewMode?: boolean;
  initialStatus?: "all" | "recorded" | "unconfirmed";
  competition?: ReactNode;
  liveBracket?: boolean;
  showMatchTools?: boolean;
  stageArtwork?: Record<string, string[]>;
}) {
  const tr = useAppTranslations();
  const stages = new Set(matches.map((match) => match.stage));
  const hasExhibition =
    stages.has("exhibition") || Boolean(stageArtwork.exhibition?.length);
  const artwork = useMemo(
    () =>
      Object.entries(stageArtwork).map(([id, sources]) => ({
        id,
        artwork: sources,
      })),
    [stageArtwork],
  );
  const frames = useArchivePoolStageFrames(artwork);
  const phaseOptions = phases ?? [
    {
      id: "group",
      label: liveBracket ? tr("GROUP STAGE") : tr("Group stage / Swiss"),
    },
    {
      id: "knockout",
      label: liveBracket ? tr("Knockout") : tr("Double elimination"),
    },
    ...(hasExhibition ? [{ id: "exhibition", label: tr("Exhibition") }] : []),
  ];
  function openingPhase() {
    if (phases) return phases[0]?.id ?? "";
    if (stages.has("exhibition") && stages.size === 1) return "exhibition";
    if (groups.length) return "group";
    return phaseOptions.find(({ id }) => stages.has(id))?.id ?? "group";
  }
  const fragment = useUrlFragment();
  const linkedMatch = matches.find(
    (match) =>
      fragment === `#match-${match.id}` || fragment === `#row-${match.id}`,
  );
  const phase =
    linkedMatch?.stage ??
    phaseOptions.find(
      (option) => fragment === `#${encodeURIComponent(option.id)}`,
    )?.id ??
    defaultPhase ??
    openingPhase();
  useEffect(() => {
    if (linkedMatch && fragment.startsWith("#match-"))
      document
        .getElementById(fragment.slice(1))
        ?.scrollIntoView({ block: "nearest" });
  }, [fragment, linkedMatch]);
  const [status, setStatus] = useState<typeof initialStatus | "cancelled">(
    initialStatus,
  );
  const listed = showMatchTools
    ? matches
    : matches.filter(
        (m) => status === "all" || m.recorded === (status === "recorded"),
      );
  const [filter, setFilter] = useState("");
  const [search, setSearch] = useState("");
  const [selectedGroup, setSelectedGroup] = useState("");
  const [summaryGroup, setSummaryGroup] = useState("");
  const [timeOrder, setTimeOrder] = useState<MatchTimeOrder>("default");
  const selected = listed.filter((m) => m.stage === phase);
  const showGroupDistinction = groups.length >= 2;
  const formatGroup = (name: string) => tr("Group {name}", { name });
  const groupLookup = buildGroupLookup(groups, formatGroup);
  const summaryLookup = summaryGroups
    ? buildGroupLookup(summaryGroups, formatGroup)
    : groupLookup;
  const activeSummaryGroup = summaryLookup.groups.some(
    ({ key }) => key === summaryGroup,
  )
    ? summaryGroup
    : "";
  function matchGroup(match: EventMatch) {
    if (!showGroupDistinction || match.stage !== "group") return null;
    return groupLookup.forTeams(
      match.sides?.[0]?.team?.id,
      match.sides?.[1]?.team?.id,
    );
  }
  const activeGroup =
    showGroupDistinction && groups.some((group) => group.key === selectedGroup)
      ? selectedGroup
      : "";
  const groupMatchCounts = new Map<string, number>();
  let groupedMatchCount = 0;
  if (phase === "group" && showGroupDistinction) {
    for (const match of selected) {
      const group = matchGroup(match);
      if (group) {
        groupedMatchCount += 1;
        groupMatchCounts.set(
          group.key,
          (groupMatchCounts.get(group.key) ?? 0) + 1,
        );
      }
    }
  }
  const displayed =
    phase === "group" && activeGroup
      ? selected.filter((match) => matchGroup(match)?.key === activeGroup)
      : selected;
  const groupTones = showGroupDistinction
    ? Object.fromEntries(groupLookup.groups.map((g) => [g.key, g.tone]))
    : undefined;
  const visibleStandingsGroups = activeGroup
    ? groups.filter((group) => group.key === activeGroup)
    : groups;
  const columns = [
    tr("Mappool"),
    tr("Match time"),
    tr("Red team"),
    tr("Score"),
    tr("Blue team"),
    tr("Match result"),
    tr("First pick"),
    tr("First ban"),
    tr("Red bans"),
    tr("Blue bans"),
    tr("MPLink"),
    tr("Recording"),
    tr("Referee"),
    tr("Streamer"),
    tr("Commentators"),
  ];
  function matchName(match: EventMatch) {
    return match.label || `${match.red} ${tr("vs")} ${match.blue}`;
  }
  const matchesById = new Map(matches.map((match) => [match.id, match]));
  function sideLabel(match: EventMatch, index: 0 | 1) {
    const side = match.sides?.[index];
    const source = side?.sourceId && matchesById.get(side.sourceId);
    if (!side?.team && side?.outcome && source) {
      const value0 = matchName(source);
      return side.outcome === "winner"
        ? tr("Winner of match {value0}", { value0 })
        : tr("Loser of match {value0}", { value0 });
    }
    return index === 0 ? match.red : match.blue;
  }
  const term = search.trim().toLocaleLowerCase();
  const filteredMatches = listed.filter((match) => {
    if (filter && match.round !== filter) return false;
    if (
      activeSummaryGroup &&
      !match.sides?.some((side) =>
        summaryLookup.hasTeam(activeSummaryGroup, side.team?.id),
      )
    )
      return false;
    if (!showMatchTools) return true;
    if (status === "recorded" && !match.recorded) return false;
    if (
      status === "unconfirmed" &&
      (match.recorded || match.status === "cancelled")
    )
      return false;
    if (status === "cancelled" && match.status !== "cancelled") return false;
    return (
      !term ||
      [
        match.label,
        match.round,
        sideLabel(match, 0),
        sideLabel(match, 1),
        match.mpId,
        match.mp,
        ...(match.mps ?? []),
      ].some((value) =>
        String(value ?? "")
          .toLocaleLowerCase()
          .includes(term),
      )
    );
  });
  const tableMatches = orderScheduleMatches(filteredMatches, timeOrder);

  function matchRounds() {
    type Round = BracketDisplay["groups"][number]["rounds"][number];
    const roundsById = new Map<string, Round>();
    const matchIds = new Set(displayed.map((match) => match.id));
    for (const match of displayed) {
      const id = match.roundId ?? match.round;
      const round = roundsById.get(id) ?? {
        id,
        label: match.round,
        matches: [],
      };
      const slot = (
        index: 0 | 1,
        label: string,
      ): BracketDisplayMatch["slots"][number] => {
        const side = match.sides?.[index];
        const team = side?.team;
        const previewSource = index === 0 ? match.sourceRed : match.sourceBlue;
        const previewSourceId =
          previewSource && matchIds.has(previewSource) ? previewSource : null;
        return {
          teamId: team?.exhibition ? null : (team?.id ?? null),
          avatarKey: team?.avatarKey,
          label,
          sourceMatchId: side?.sourceId ?? previewSourceId,
          groupSeed: previewSourceId === null ? previewSource : undefined,
          kind: side?.outcome ?? (team ? "team" : "tba"),
        };
      };
      const group = matchGroup(match);
      round.matches.push({
        id: match.id,
        label: matchName(match),
        status: match.score ? "completed" : "pending",
        statusLabel:
          match.status === "cancelled"
            ? tr("Cancelled")
            : match.status === "ended"
              ? tr("Ended")
              : !match.score && match.status === "in_progress"
                ? tr("In progress")
                : undefined,
        statusTone:
          match.status === "cancelled"
            ? "cancelled"
            : !match.score && match.status === "in_progress"
              ? "live"
              : match.score || match.status === "ended"
                ? "completed"
                : "pending",
        slots: [slot(0, sideLabel(match, 0)), slot(1, sideLabel(match, 1))],
        scores: match.score ?? [null, null],
        winnerSlot: match.winner ?? null,
        note: match.record ?? null,
        detailsUrl:
          match.href ?? (!match.sides ? `#row-${match.id}` : undefined),
        scheduledTime:
          match.time !== "—" && match.status !== "cancelled"
            ? match.time
            : undefined,
        groupKey: group?.key,
        groupLabel: group?.name,
        groupTone: group?.tone,
      });
      roundsById.set(id, round);
    }
    return (
      <BracketColumns
        key={`${phase}:${activeGroup}`}
        bracket={{
          editionSlug: edition,
          groups: [
            {
              id: phase,
              label:
                phaseOptions.find((option) => option.id === phase)?.label ??
                phase,
              layout: phase === "knockout" ? undefined : "grid",
              showAdvancement:
                phase === "knockout" &&
                displayed.some((match) =>
                  match.sides?.some((side) => side.outcome),
                ),
              rounds:
                phase === "knockout"
                  ? progressionColumns([...roundsById.values()])
                  : [...roundsById.values()],
            },
          ],
        }}
        hideGroupTabs
      />
    );
  }

  return (
    <div
      className={`event-schedule${liveBracket ? ` ${competitionStyles.competition}` : ""}`}
    >
      {heading && <PageHeading title={tr("Schedule")}>{timeZone}</PageHeading>}
      {reviewMode && (
        <label>
          {tr("Match status")}
          <select
            aria-label={tr("Match status")}
            value={status}
            onChange={(e) => setStatus(e.target.value as typeof status)}
          >
            <option value="all">{tr("All matches")}</option>
            <option value="recorded">{tr("Recorded results")}</option>
            <option value="unconfirmed">{tr("Unconfirmed records")}</option>
          </select>
        </label>
      )}
      {competition ?? (
        <>
          <div
            className={
              liveBracket
                ? `${stageCards.row} ${competitionStyles.stages}`
                : "event-tabs"
            }
            role="group"
            aria-label={tr("Stage")}
            data-filtered={liveBracket || undefined}
          >
            {phaseOptions.map((option) =>
              liveBracket ? (
                <ArchivePoolStage
                  key={option.id}
                  name={option.label}
                  frame={frames.get(option.id)}
                  current={phase === option.id}
                  onSelect={() =>
                    selectFragment(`#${encodeURIComponent(option.id)}`)
                  }
                />
              ) : (
                <button
                  key={option.id}
                  aria-pressed={phase === option.id}
                  onClick={() =>
                    selectFragment(`#${encodeURIComponent(option.id)}`)
                  }
                >
                  {option.label}
                </button>
              ),
            )}
          </div>
          {phase === "group" &&
            showGroupDistinction &&
            groupedMatchCount > 0 && (
              <div
                className="schedule-group-filter"
                role="group"
                aria-label={tr("Groups")}
              >
                <button
                  type="button"
                  aria-pressed={activeGroup === ""}
                  onClick={() => setSelectedGroup("")}
                >
                  <span>{tr("All groups")}</span>
                  <span className="schedule-group-count">
                    {selected.length}
                  </span>
                </button>
                {groupLookup.groups.map((group) => (
                  <button
                    key={group.key}
                    type="button"
                    data-group-tone={group.tone}
                    aria-pressed={activeGroup === group.key}
                    onClick={() =>
                      setSelectedGroup(
                        activeGroup === group.key ? "" : group.key,
                      )
                    }
                  >
                    <span className="group-swatch" aria-hidden="true" />
                    <span>{group.label}</span>
                    <span className="schedule-group-count">
                      {groupMatchCounts.get(group.key) ?? 0}
                    </span>
                  </button>
                ))}
              </div>
            )}
          {displayed.length ? (
            matchRounds()
          ) : (
            <p className="event-schedule-empty muted">
              {tr("No matches in this view.")}
            </p>
          )}
          {phase === "group" && (
            <GroupStandings
              groups={visibleStandingsGroups}
              slug={edition}
              groupTones={groupTones}
            />
          )}
        </>
      )}
      <section className="event-match-summary" id="match-information">
        <div className="event-section-heading">
          <h2>{tr("Match information")}</h2>
          {showMatchTools && (
            <>
              <label>
                {tr("Search matches")}
                <input
                  type="search"
                  value={search}
                  placeholder={tr("Team, match or MP ID")}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </label>
              <label>
                {tr("Match publication status")}
                <select
                  value={status}
                  onChange={(event) =>
                    setStatus(event.target.value as typeof status)
                  }
                >
                  <option value="all">{tr("All matches")}</option>
                  <option value="recorded">{tr("Published results")}</option>
                  <option value="unconfirmed">{tr("Awaiting result")}</option>
                  <option value="cancelled">{tr("Cancelled")}</option>
                </select>
              </label>
            </>
          )}
          <label>
            {tr("Rounds")}
            <select
              aria-label={tr("Rounds")}
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            >
              <option value="">{tr("All rounds")}</option>
              {[...new Set(matches.map((m) => m.round))].map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </label>
          {summaryLookup.groups.length > 0 && (
            <label>
              {tr("Team group")}
              <select
                value={activeSummaryGroup}
                onChange={(event) => setSummaryGroup(event.target.value)}
              >
                <option value="">{tr("All groups")}</option>
                {summaryLookup.groups.map(({ key, label }) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            {tr("Sort by")}
            <select
              value={timeOrder}
              onChange={(event) =>
                setTimeOrder(event.target.value as MatchTimeOrder)
              }
            >
              <option value="default">{tr("Default order")}</option>
              <option value="earliest">
                {tr("Match time, earliest first")}
              </option>
              <option value="latest">{tr("Match time, latest first")}</option>
            </select>
          </label>
        </div>
        <div
          className="event-table-scroll"
          tabIndex={0}
          role="region"
          aria-label={tr("Match information")}
        >
          <table className="event-table event-matches">
            <thead>
              <tr>
                {columns.map((c) => (
                  <th scope="col" key={c}>
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {!tableMatches.length ? (
                <tr>
                  <td colSpan={columns.length}>
                    {tr("No matches in this view.")}
                  </td>
                </tr>
              ) : (
                tableMatches.map((m) => {
                  const group = matchGroup(m);
                  return (
                    <tr
                      key={m.id}
                      id={`row-${m.id}`}
                      data-status={m.status}
                      data-forfeit={m.forfeit || undefined}
                      data-recorded={m.recorded}
                      data-group-tone={group?.tone}
                    >
                      <td>
                        <strong>
                          {m.poolHref ? (
                            <a href={m.poolHref}>{m.pool}</a>
                          ) : (
                            m.pool
                          )}
                        </strong>
                        <small>
                          {m.round}
                          {group && (
                            <span className="schedule-table-group">
                              <span
                                className="group-swatch"
                                aria-hidden="true"
                              />
                              {group.name}
                            </span>
                          )}
                        </small>
                      </td>
                      <td>
                        <time dateTime={m.scheduledAt}>{m.time}</time>
                        {m.roomOpenedAt && (
                          <small>
                            {tr("MP room opened")} · {m.roomOpenedAt}
                          </small>
                        )}
                        {m.status === "cancelled" && (
                          <small>{tr("Cancelled")}</small>
                        )}
                        {m.status === "in_progress" && (
                          <small>{tr("In progress")}</small>
                        )}
                        {m.status === "ended" && <small>{tr("Ended")}</small>}
                      </td>
                      <td>
                        {m.redHref ? (
                          <a href={m.redHref}>{sideLabel(m, 0)}</a>
                        ) : (
                          sideLabel(m, 0)
                        )}
                      </td>
                      <td className="event-score">
                        {m.forfeit
                          ? m.winner === 0
                            ? `${tr("Winner")} : ${tr("Forfeit")}`
                            : `${tr("Forfeit")} : ${tr("Winner")}`
                          : (m.reviewScore ?? m.score)
                            ? (m.reviewScore ?? m.score)!.join(" : ")
                            : "—"}
                        {m.reviewScore && (
                          <small>{tr("Unconfirmed records")}</small>
                        )}
                      </td>
                      <td>
                        {m.blueHref ? (
                          <a href={m.blueHref}>{sideLabel(m, 1)}</a>
                        ) : (
                          sideLabel(m, 1)
                        )}
                      </td>
                      <td>
                        <a href={m.href ?? `#match-${m.id}`}>{matchName(m)}</a>
                      </td>
                      <td>{m.firstPick ?? "—"}</td>
                      <td>{m.firstBan ?? "—"}</td>
                      <td>{m.redBan ?? "—"}</td>
                      <td>{m.blueBan ?? "—"}</td>
                      <td>
                        {(m.mps ?? (m.mp ? [m.mp] : [])).length
                          ? (m.mps ?? [m.mp!]).map((url, index) => (
                              <a
                                key={url}
                                href={url}
                                target="_blank"
                                rel="noreferrer"
                              >
                                {m.mps
                                  ? `MP ${index + 1}`
                                  : `${url.split("/").at(-1)} ↗`}{" "}
                              </a>
                            ))
                          : "—"}
                      </td>
                      <td>
                        {m.vod ? (
                          <a href={m.vod} target="_blank" rel="noreferrer">
                            {tr("Recording")} ↗
                          </a>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td>{m.referee ?? "—"}</td>
                      <td>
                        {m.streamer && m.streamerUrl ? (
                          <a
                            href={m.streamerUrl}
                            target="_blank"
                            rel="noreferrer"
                          >
                            {m.streamer}
                          </a>
                        ) : (
                          (m.streamer ?? "—")
                        )}
                      </td>
                      <td>{m.commentators ?? "—"}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
