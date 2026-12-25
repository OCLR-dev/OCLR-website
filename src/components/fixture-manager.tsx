"use client";
import { competitionStageLabel } from "@/lib/competition-stage";

import { ForceFixtureDelete } from "./force-fixture-delete";

import {
  ReadOnlyFields,
  StaffReadOnlyContext,
  useStaffReadOnly,
} from "./staff-read-only";

import { useAppTranslations } from "@/i18n/shared";

import Link from "next/link";
import {
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { LoadingRegion } from "./loading-region";
import { WorkspaceTabs } from "./workspace-tabs";
import { BracketView } from "./bracket-view";
import type { ResolvedMatch } from "@/lib/bracket-model";
import { playoffFormat } from "@/lib/playoff-format";
import { KnockoutScheduler } from "./knockout-scheduler";
import {
  chronologicalFixtures,
  fixtureBracket,
  fixtureSlot,
  groupedFixtures,
} from "@/lib/fixture-views";
import { formatDate } from "@/lib/editions";
import { nextFixtureStart } from "@/lib/fixture-status";
import { fixtureBulkPublishLimit } from "@/lib/request-body-limits";
import type { FixtureWorkspace } from "@/lib/fixture-reads";
import { DiscordResultRepost } from "./discord-result-repost";
import { RefereeAssignment } from "./referee-assignment";
import { TimeZonePicker } from "./time-zone-picker";
import { ZonedDateInput } from "./zoned-date-input";
import { MatchAutoApproval } from "./match-auto-approval";
import { ConfirmMutation } from "./confirm-mutation";
import { jsonMutationRequest } from "./json-mutation-request";
import { usePendingRefresh } from "./use-pending-refresh";
import { RefreshAt } from "./refresh-at";
import { FixtureFilterChip, FixtureRoundToggle } from "./fixture-controls";
import controls from "./fixture-controls.module.css";
import "./fixture-manager.css";
type Fixture = FixtureWorkspace["fixtures"][number];
type QuickFilter =
  | "all"
  | "unpublished"
  | "no_ref"
  | "review"
  | "scheduled"
  | "ended";
type BracketScoreMap = Record<
  string,
  { scores: [number | null, number | null]; winnerSlot: 0 | 1 | null }
>;

function formatCompactMatchTime(
  value: Date,
  timeZone: string,
  locale: string,
): string {
  try {
    return new Intl.DateTimeFormat(locale, {
      timeZone,
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(value);
  } catch {
    return formatDate(value, timeZone, locale);
  }
}
export function FixtureForm({
  slug,
  data,
  fixture,
  onSaved,
  onCancel,
  readOnly = false,
  topSlot,
  bottomSlot,
}: {
  slug: string;
  data: FixtureWorkspace;
  fixture?: Fixture;
  onSaved?: () => void;
  onCancel?: () => void;
  readOnly?: boolean;
  topSlot?: ReactNode;
  bottomSlot?: ReactNode;
}) {
  const tr = useAppTranslations();

  const [label, setLabel] = useState(fixture?.label ?? "");
  const [roundId, setRound] = useState(
    fixture?.roundId ?? data.rounds[0]?.round.id ?? "",
  );
  const [homeTeamId, setHome] = useState(fixture?.homeTeamId ?? "");
  const [awayTeamId, setAway] = useState(fixture?.awayTeamId ?? "");
  const [redName, setRedName] = useState(
    fixture?.exhibitionSides?.redName ??
      data.teams.find((t) => t.id === fixture?.homeTeamId)?.name ??
      tr("Red Team"),
  );
  const [blueName, setBlueName] = useState(
    fixture?.exhibitionSides?.blueName ??
      data.teams.find((t) => t.id === fixture?.awayTeamId)?.name ??
      tr("Blue Team"),
  );
  const [mappoolId, setPool] = useState(fixture?.mappoolId ?? "");
  function nextPosition(id: string) {
    return String(
      Math.max(
        0,
        ...data.fixtures.filter((f) => f.roundId === id).map((f) => f.position),
      ) + 1,
    );
  }
  const [position, setPosition] = useState(
    String(fixture?.position ?? nextPosition(roundId)),
  );
  const [time, setTime] = useState<string | null>(
    fixture?.scheduledAt?.toISOString() ?? null,
  );
  const [timeValid, setTimeValid] = useState(true);
  const [timeZone, setZone] = useState(fixture?.timeZone ?? data.timeZone);
  const configuredStatus =
    fixture?.configuredStatus ?? fixture?.status ?? "scheduled";
  const [status, setStatus] = useState(configuredStatus);
  const displayedStatus =
    status === configuredStatus && fixture ? fixture.status : status;
  const [homeSourceId, setHomeSource] = useState(fixture?.homeSourceId ?? "");
  const [homeSourceOutcome, setHomeOutcome] = useState(
    fixture?.homeSourceOutcome ?? "winner",
  );
  const [awaySourceId, setAwaySource] = useState(fixture?.awaySourceId ?? "");
  const [awaySourceOutcome, setAwayOutcome] = useState(
    fixture?.awaySourceOutcome ?? "winner",
  );
  const [errorHost, setErrorHost] = useState<HTMLDivElement | null>(null);
  const round = data.rounds.find((r) => r.round.id === roundId);
  const exhibition = round?.stage === "exhibition";
  const knockout = round?.stage === "knockout";
  const playoffGame =
    fixture &&
    knockout &&
    playoffFormat(slug, data.playoffs)?.games.find(
      (game) => game.label === fixture.label,
    );
  const sharedPool =
    !!playoffGame &&
    !!fixture?.mappoolId &&
    data.fixtures.some(
      (f) =>
        f.id !== fixture.id &&
        f.roundId === roundId &&
        f.mappoolId === fixture.mappoolId,
    );
  // Keep legacy official-team result history intact when only editing its schedule.
  const legacyExhibition =
    exhibition &&
    !fixture?.exhibitionSides &&
    Boolean(fixture?.homeTeamId || fixture?.awayTeamId) &&
    redName === data.teams.find((t) => t.id === fixture?.homeTeamId)?.name &&
    blueName === data.teams.find((t) => t.id === fixture?.awayTeamId)?.name;
  const sameTeam =
    !exhibition && Boolean(homeTeamId) && homeTeamId === awayTeamId;
  const missingLabel = !label.trim();
  const missingExhibitionSide =
    exhibition && (!redName.trim() || !blueName.trim());
  const validPosition =
    Number.isInteger(Number(position)) &&
    Number(position) >= 1 &&
    Number(position) <= 999;
  const canConfirm =
    Boolean(roundId) &&
    !missingLabel &&
    !missingExhibitionSide &&
    !sameTeam &&
    validPosition;

  const payload = {
    label,
    roundId,
    homeTeamId: exhibition && !legacyExhibition ? null : homeTeamId || null,
    awayTeamId: exhibition && !legacyExhibition ? null : awayTeamId || null,
    ...(exhibition && !legacyExhibition
      ? { exhibitionNames: { red: redName, blue: blueName } }
      : {}),
    mappoolId: mappoolId || null,
    position: Number(position),
    scheduledAt: time,
    timeZone,
    status,
    homeSourceId: knockout && homeSourceId ? homeSourceId : null,
    homeSourceOutcome: knockout && homeSourceId ? homeSourceOutcome : null,
    awaySourceId: knockout && awaySourceId ? awaySourceId : null,
    awaySourceOutcome: knockout && awaySourceId ? awaySourceOutcome : null,
    action: fixture ? "edit" : "create",
    ...(fixture
      ? { fixtureId: fixture.id, expectedVersion: fixture.version }
      : {}),
    confirmed: true,
  };
  const teamOptions = data.teams.map((t) => (
    <option
      value={t.id}
      key={t.id}
      disabled={Boolean(fixture?.publishedAt && t.unpublished)}
    >
      {t.name}
      {t.unpublished ? ` · ${tr("Unpublished")}` : ""}
    </option>
  ));

  function swapSides() {
    if (exhibition) {
      setRedName(blueName);
      setBlueName(redName);
      return;
    }
    setHome(awayTeamId);
    setAway(homeTeamId);
    if (knockout) {
      setHomeSource(awaySourceId);
      setAwaySource(homeSourceId);
      setHomeOutcome(awaySourceOutcome);
      setAwayOutcome(homeSourceOutcome);
    }
  }

  function sourceSelect(side: "home" | "away") {
    const id = side === "home" ? homeSourceId : awaySourceId;
    const setId = side === "home" ? setHomeSource : setAwaySource;
    const outcome = side === "home" ? homeSourceOutcome : awaySourceOutcome;
    const setOutcome = side === "home" ? setHomeOutcome : setAwayOutcome;
    return (
      <div className="fixture-dlg-source-col">
        <label className="field">
          <span>
            {side === "home" ? tr("Home") : tr("Away")} {tr(" bracket source")}
          </span>
          <select value={id} onChange={(e) => setId(e.target.value)}>
            <option value="">
              {tr("Direct team slot — no progression link")}
            </option>
            {data.fixtures
              .filter(
                (f) =>
                  f.id !== fixture?.id &&
                  data.rounds.find((r) => r.round.id === f.roundId)?.stage ===
                    "knockout",
              )
              .map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
          </select>
        </label>
        {id && (
          <label className="field">
            <span>
              {side === "home" ? tr("Home") : tr("Away")}{" "}
              {tr(" source outcome")}
            </span>
            <select
              value={outcome}
              onChange={(e) => setOutcome(e.target.value as "winner" | "loser")}
            >
              <option value="winner">{tr("Winner")}</option>
              <option value="loser">{tr("Loser")}</option>
            </select>
          </label>
        )}
      </div>
    );
  }

  const footerMessage = sameTeam
    ? tr("Red Team and Blue Team cannot be the same team.")
    : missingLabel
      ? tr("Enter a fixture label to continue.")
      : !validPosition
        ? tr("Fixture order must be between 1 and 999.")
        : fixture
          ? tr("Changes will be saved to this fixture.")
          : tr("Creates a private draft fixture in the selected round.");
  const footerHasError = sameTeam || missingLabel || !validPosition;

  return (
    <>
      <div className="oclr-dialog-body fixture-dlg-body">
        {topSlot}
        <StaffReadOnlyContext value={readOnly}>
          <ReadOnlyFields>
            <div className="fixture-form">
              <section className="fixture-dlg-section">
                <div className="fixture-dlg-section-head">
                  <span className="fixture-dlg-section-title">
                    {tr("Basic info")}
                  </span>
                  {round && (
                    <span className="fixture-dlg-stage-pill">
                      {tr(competitionStageLabel(round.stage))}
                    </span>
                  )}
                </div>
                <div className="fixture-dlg-grid-2">
                  <label className="field">
                    <span>{tr("Fixture label")}</span>
                    <input
                      value={label}
                      readOnly={!!playoffGame}
                      maxLength={100}
                      onChange={(e) => setLabel(e.target.value)}
                    />
                  </label>
                  <label className="field">
                    <span>{tr("Competition round")}</span>
                    <select
                      value={roundId}
                      disabled={sharedPool}
                      onChange={(e) => {
                        setRound(e.target.value);
                        setPool("");
                        if (!fixture) setPosition(nextPosition(e.target.value));
                      }}
                    >
                      {!data.rounds.length && (
                        <option value="">{tr("No rounds configured")}</option>
                      )}
                      {data.rounds.map((r) => (
                        <option key={r.round.id} value={r.round.id}>
                          {tr(competitionStageLabel(r.stage))} / {r.round.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              </section>

              <fieldset className="fixture-dlg-section fixture-dlg-fieldset">
                <legend className="sr-only">{tr("Teams")}</legend>
                <div className="fixture-dlg-section-head">
                  <span className="fixture-dlg-section-title">
                    {tr("Teams")}
                  </span>
                  {exhibition && (
                    <span className="fixture-dlg-section-note">
                      {tr(
                        "Open participation; sides follow each game’s recorded red and blue colors.",
                      )}
                    </span>
                  )}
                </div>
                <div className="fixture-dlg-matchup">
                  <div className="fixture-dlg-side is-red">
                    <label className="field">
                      <span className="fixture-dlg-side-label">
                        <span
                          className="fixture-dlg-side-dot"
                          aria-hidden="true"
                        />
                        {tr("Red Team")}
                      </span>
                      {exhibition ? (
                        <input
                          value={redName}
                          onChange={(e) => setRedName(e.target.value)}
                          maxLength={100}
                          required
                        />
                      ) : (
                        <select
                          value={homeTeamId}
                          onChange={(e) => setHome(e.target.value)}
                        >
                          <option value="">{tr("Team TBD")}</option>
                          {teamOptions}
                        </select>
                      )}
                    </label>
                  </div>

                  <div className="fixture-dlg-swap-col">
                    <button
                      type="button"
                      className="secondary fixture-dlg-swap-btn"
                      onClick={swapSides}
                      aria-label={tr("Swap Red and Blue sides")}
                      title={tr("Swap Red and Blue sides")}
                    >
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="m17 2 4 4-4 4" />
                        <path d="M3 11v-1a4 4 0 0 1 4-4h14" />
                        <path d="m7 22-4-4 4-4" />
                        <path d="M21 13v1a4 4 0 0 1-4 4H3" />
                      </svg>
                    </button>
                  </div>

                  <div className="fixture-dlg-side is-blue">
                    <label className="field">
                      <span className="fixture-dlg-side-label">
                        <span
                          className="fixture-dlg-side-dot"
                          aria-hidden="true"
                        />
                        {tr("Blue Team")}
                      </span>
                      {exhibition ? (
                        <input
                          value={blueName}
                          onChange={(e) => setBlueName(e.target.value)}
                          maxLength={100}
                          required
                        />
                      ) : (
                        <select
                          value={awayTeamId}
                          onChange={(e) => setAway(e.target.value)}
                        >
                          <option value="">{tr("Team TBD")}</option>
                          {teamOptions}
                        </select>
                      )}
                    </label>
                  </div>
                </div>

                {sameTeam && (
                  <p className="fixture-dlg-inline-error" role="alert">
                    {tr("Red Team and Blue Team cannot be the same team.")}
                  </p>
                )}

                {!exhibition &&
                  !sameTeam &&
                  (!homeTeamId ||
                    !awayTeamId ||
                    data.teams.some(
                      (t) =>
                        t.unpublished &&
                        (t.id === homeTeamId || t.id === awayTeamId),
                    )) && (
                    <p className="fixture-dlg-inline-info">
                      {tr(
                        "Unpublished teams can be saved in private fixtures for testing. Reporting and publication still require finalized, published teams.",
                      )}
                    </p>
                  )}

                {knockout && (
                  <fieldset className="fixture-dlg-progression">
                    <legend className="sr-only">
                      {tr("Explicit bracket progression")}
                    </legend>
                    <div className="fixture-dlg-progression-head">
                      <span className="fixture-dlg-progression-title">
                        {tr("Explicit bracket progression")}
                      </span>
                      <span className="fixture-dlg-section-note">
                        {tr(
                          "Link planned slots to a previous match. Confirm the official teams before reporting results.",
                        )}
                      </span>
                    </div>
                    <div className="fixture-dlg-grid-2">
                      {sourceSelect("home")}
                      {sourceSelect("away")}
                    </div>
                  </fieldset>
                )}
              </fieldset>

              <section className="fixture-dlg-section">
                <div className="fixture-dlg-section-head">
                  <span className="fixture-dlg-section-title">
                    {tr("Schedule & time zone")}
                  </span>
                </div>
                <div className="fixture-dlg-schedule-grid">
                  <ZonedDateInput
                    label={tr("Scheduled date and time")}
                    value={time}
                    timeZone={timeZone}
                    onChange={setTime}
                    onValidityChange={setTimeValid}
                    optional
                  />
                  <TimeZonePicker value={timeZone} onChange={setZone} />
                </div>
                <p className="fixture-dlg-section-note">
                  {tr(
                    "Changing the time zone keeps the scheduled instant and updates the displayed local time.",
                  )}
                </p>
              </section>

              <fieldset className="fixture-dlg-section fixture-dlg-fieldset">
                <legend className="sr-only">{tr("Match options")}</legend>
                <div className="fixture-dlg-section-head">
                  <span className="fixture-dlg-section-title">
                    {tr("Match options")}
                  </span>
                </div>
                <div className="fixture-dlg-grid-3">
                  <label className="field">
                    <span>{tr("Fixture order within round")}</span>
                    <input
                      type="number"
                      min={1}
                      max={999}
                      value={position}
                      onChange={(e) => setPosition(e.target.value)}
                    />
                  </label>
                  <label className="field">
                    <span>{tr("Associated mappool")}</span>
                    <select
                      value={mappoolId}
                      disabled={sharedPool}
                      onChange={(e) => setPool(e.target.value)}
                    >
                      <option value="">{tr("No pool associated")}</option>
                      {data.pools
                        .filter((p) => p.roundId === roundId)
                        .map((p) => (
                          <option value={p.id} key={p.id}>
                            {p.name}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label className="field">
                    <span>{tr("Fixture status")}</span>
                    <select
                      value={displayedStatus}
                      onChange={(e) =>
                        setStatus(e.target.value as Fixture["status"])
                      }
                    >
                      <option value="scheduled">{tr("Scheduled")}</option>
                      <option value="in_progress">{tr("In progress")}</option>
                      <option value="ended">{tr("Ended")}</option>
                      <option value="cancelled">{tr("Cancelled")}</option>
                    </select>
                  </label>
                </div>
              </fieldset>
            </div>
          </ReadOnlyFields>
          {bottomSlot}
        </StaffReadOnlyContext>
        <div ref={setErrorHost} />
      </div>
      <footer className="oclr-dialog-footer oclr-dialog-footer--split fixture-dlg-footer">
        <p
          className={`oclr-dialog-footer-summary${footerHasError ? " is-error" : ""}`}
        >
          {footerMessage}
        </p>
        <div className="oclr-dialog-footer-group">
          {onCancel && (
            <button type="button" className="secondary" onClick={onCancel}>
              {tr("Cancel")}
            </button>
          )}
          <StaffReadOnlyContext value={readOnly}>
            <ConfirmMutation
              requireConfirmation={false}
              className="fixture-dlg-submit"
              onSuccess={onSaved}
              disabled={!timeValid}
              canConfirm={canConfirm}
              errorTarget={errorHost}
              label={
                fixture ? tr("Save fixture amendment") : tr("Create fixture")
              }
              title={fixture ? tr("Amend fixture?") : tr("Create fixture?")}
              url={`/api/admin/tournaments/${slug}/matches`}
              payload={payload}
            />
          </StaffReadOnlyContext>
        </div>
      </footer>
    </>
  );
}
export function FixtureManager({
  slug,
  data,
  canApproveResults = false,
  bracketScores,
}: {
  slug: string;
  data: FixtureWorkspace;
  canApproveResults?: boolean;
  bracketScores?: BracketScoreMap;
}) {
  const readOnly = useStaffReadOnly();
  const viewManagement = data.canManage || data.canViewAll;
  const tr = useAppTranslations();

  const [navigating, startNavigation] = useTransition();
  const nextStart = nextFixtureStart(data.fixtures);
  const router = useRouter(),
    query = useSearchParams();
  const requested = query?.get("view");
  const submittedId = query?.get("submitted");
  const view =
    requested === "groups" || requested === "bracket" ? requested : "schedule";
  const [roundId, setRound] = useState("");
  const [scheduleRound, setScheduleRound] = useState("");
  const [quickFilter, setQuickFilter] = useState<QuickFilter>("all");
  const [search, setSearch] = useState("");
  const [collapsedRounds, setCollapsedRounds] = useState<
    Record<string, boolean>
  >({});
  const [notice, setNotice] = useState("");
  const [bulkPublishMode, setBulkPublishMode] = useState(false);
  const [selectedPublishIds, setSelectedPublishIds] = useState<string[]>([]);
  const createButton = useRef<HTMLButtonElement>(null);
  const publishTrigger = useRef<HTMLButtonElement>(null);
  const deleteTrigger = useRef<HTMLButtonElement>(null);
  const forceDeleteTrigger = useRef<HTMLButtonElement>(null);
  const [editing, setEditing] = useState<Fixture | "new" | null>(null);
  const [dialogStep, setDialogStep] = useState<
    "edit" | "publish" | "delete" | "force_delete"
  >("edit");
  const [stepPending, setStepPending] = useState(false);
  const [stepError, setStepError] = useState("");
  const { refreshing: stepRefreshing, refresh: refreshFixtures } =
    usePendingRefresh();
  const stepBusy = stepPending || stepRefreshing;
  // Keep the opened snapshot (and its draft) until the operator explicitly reloads.
  // A refresh supplies current props but deliberately preserves this local state.
  const latest =
    editing && editing !== "new"
      ? data.fixtures.find((fixture) => fixture.id === editing.id)
      : undefined;
  const stale = Boolean(
    editing &&
    editing !== "new" &&
    (!latest ||
      latest.version !== editing.version ||
      latest.assignmentRevision !== editing.assignmentRevision),
  );
  const activeDialogStep =
    stale || readOnly || !data.canManage ? "edit" : dialogStep;
  const recoveryNotice = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (stale) recoveryNotice.current?.focus();
  }, [stale]);
  const editor = useRef<HTMLDialogElement>(null),
    id = useId();
  const bracket = fixtureBracket(slug, data);
  const groups = groupedFixtures(data, roundId);
  const poolNames = new Map(data.pools.map((pool) => [pool.id, pool.name]));
  const roundById = new Map(data.rounds.map((r) => [r.round.id, r]));
  const normalizedQuery = search.trim().toLowerCase();

  function matchesFilter(f: Fixture, applyRoundFilter: boolean) {
    if (applyRoundFilter && scheduleRound && f.roundId !== scheduleRound)
      return false;
    if (quickFilter === "unpublished" && f.publishedAt) return false;
    if (
      quickFilter === "no_ref" &&
      (f.referees.length > 0 ||
        f.status === "ended" ||
        f.status === "cancelled")
    )
      return false;
    if (quickFilter === "review" && f.result?.state !== "submitted")
      return false;
    if (quickFilter === "scheduled" && f.status !== "scheduled") return false;
    if (quickFilter === "ended" && f.status !== "ended") return false;
    if (normalizedQuery) {
      const homeLabel = fixtureSlot(data, f, "home").label;
      const awayLabel = fixtureSlot(data, f, "away").label;
      const roundName = roundById.get(f.roundId)?.round.name ?? "";
      const poolName = f.mappoolId ? (poolNames.get(f.mappoolId) ?? "") : "";
      const haystack = [
        f.label,
        roundName,
        homeLabel,
        awayLabel,
        poolName,
        ...f.referees.map((r) => r.username),
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(normalizedQuery)) return false;
    }
    return true;
  }

  const unpublishedTeamIds = new Set(
    data.teams.filter((t) => t.unpublished).map((t) => t.id),
  );
  const canPublishFixture = (f: Fixture) =>
    !f.publishedAt &&
    !(f.homeTeamId && unpublishedTeamIds.has(f.homeTeamId)) &&
    !(f.awayTeamId && unpublishedTeamIds.has(f.awayTeamId));
  const unpublishedCount = data.fixtures.filter((f) => !f.publishedAt).length;
  const canBulkPublish = Boolean(
    data.canManage && !readOnly && view === "schedule" && unpublishedCount > 0,
  );
  const activeBulkPublish = canBulkPublish && bulkPublishMode;

  const unassignedCount = data.fixtures.filter(
    (f) =>
      f.referees.length === 0 &&
      f.status !== "ended" &&
      f.status !== "cancelled",
  ).length;
  const pendingReviewCount = data.fixtures.filter(
    (f) => f.result?.state === "submitted",
  ).length;
  const populatedRounds = data.rounds
    .map((r) => ({
      id: r.round.id,
      name: r.round.name,
      count: data.fixtures.filter((f) => f.roundId === r.round.id).length,
    }))
    .filter((r) => r.count > 0);
  const filteredSchedule = chronologicalFixtures(
    data.fixtures.filter((f) => matchesFilter(f, true)),
  );
  const scheduleRoundGroups = (() => {
    const bucketMap = new Map<
      string,
      { id: string; name: string; fixtures: Fixture[] }
    >();
    for (const f of filteredSchedule) {
      const roundName = roundById.get(f.roundId)?.round.name ?? "";
      const existing = bucketMap.get(f.roundId);
      if (existing) existing.fixtures.push(f);
      else
        bucketMap.set(f.roundId, {
          id: f.roundId,
          name: roundName,
          fixtures: [f],
        });
    }
    const list = [...bucketMap.values()];
    return list.toSorted((a, b) => {
      const aEnded = a.fixtures.every(
        (f) => f.status === "ended" || f.status === "cancelled",
      );
      const bEnded = b.fixtures.every(
        (f) => f.status === "ended" || f.status === "cancelled",
      );
      if (aEnded !== bEnded) return aEnded ? 1 : -1;
      return 0;
    });
  })();
  const filteredGroups = groups
    .map((group) => ({
      ...group,
      fixtures: group.fixtures.filter((f) => matchesFilter(f, false)),
    }))
    .filter((group) => group.fixtures.length > 0);

  const visiblePublishable = filteredSchedule.filter(canPublishFixture);
  const visibleBlockedDrafts = filteredSchedule.filter(
    (f) => !f.publishedAt && !canPublishFixture(f),
  ).length;
  const publishableById = new Map(
    data.fixtures.filter(canPublishFixture).map((f) => [f.id, f]),
  );
  const selectedPublishSet = new Set(
    selectedPublishIds.filter((fixtureId) => publishableById.has(fixtureId)),
  );
  const selectedPublishFixtures = [...selectedPublishSet].map(
    (fixtureId) => publishableById.get(fixtureId)!,
  );
  const overBulkPublishLimit =
    selectedPublishFixtures.length > fixtureBulkPublishLimit;

  function togglePublishSelection(fixtureId: string) {
    setSelectedPublishIds((current) =>
      current.includes(fixtureId)
        ? current.filter((item) => item !== fixtureId)
        : [...current, fixtureId],
    );
  }

  function enterBulkPublishMode() {
    setBulkPublishMode(true);
    setSelectedPublishIds(
      visiblePublishable
        .slice(0, fixtureBulkPublishLimit)
        .map((fixture) => fixture.id),
    );
  }

  function exitBulkPublishMode() {
    setBulkPublishMode(false);
    setSelectedPublishIds([]);
  }

  function open(fixture: Fixture | "new") {
    setEditing(fixture);
    setDialogStep("edit");
    setStepError("");
    editor.current?.showModal();
  }

  function closeEditor() {
    setDialogStep("edit");
    setStepError("");
    editor.current?.close();
    setEditing(null);
  }

  function returnToEdit(from: "publish" | "delete" | "force_delete") {
    if (stepBusy) return;
    setDialogStep("edit");
    setStepError("");
    const ref =
      from === "publish"
        ? publishTrigger
        : from === "delete"
          ? deleteTrigger
          : forceDeleteTrigger;
    requestAnimationFrame(() => ref.current?.focus());
  }

  async function runFixtureStep(kind: "publish" | "delete") {
    if (
      !editing ||
      editing === "new" ||
      readOnly ||
      !data.canManage ||
      stale ||
      stepBusy
    )
      return;
    setStepPending(true);
    setStepError("");
    try {
      const payload =
        kind === "publish"
          ? {
              action: "publish",
              fixtureId: editing.id,
              expectedVersion: editing.version,
              published: !editing.publishedAt,
              confirmed: true,
            }
          : {
              action: "delete",
              fixtureId: editing.id,
              expectedVersion: editing.version,
              expectedAssignmentRevision: editing.assignmentRevision,
              confirmed: true,
            };
      const response = await jsonMutationRequest(
        `/api/admin/tournaments/${slug}/matches`,
        payload,
      );
      if (!response.ok) {
        const result = await response.json();
        setStepError(result.error ?? "The action could not be completed.");
        refreshFixtures();
        return;
      }
      closeEditor();
      if (kind === "delete") {
        setNotice(tr("Fixture deleted."));
        requestAnimationFrame(() => createButton.current?.focus());
      }
      refreshFixtures();
    } catch {
      setStepError(
        "Connection interrupted. Refresh to check the saved state before retrying.",
      );
    } finally {
      setStepPending(false);
    }
  }
  function card(f: Fixture) {
    const round = roundById.get(f.roundId);
    const poolName = f.mappoolId ? poolNames.get(f.mappoolId) : undefined;
    const awaitingApproval = f.result?.state === "submitted";
    const submitted =
      f.id === submittedId &&
      (awaitingApproval || f.result?.state === "approved");
    const canRelease =
      !readOnly &&
      canApproveResults &&
      (awaitingApproval ||
        (f.result?.state === "approved" &&
          f.result.currentRevision !== f.result.publishedRevision));
    const canAutoReview =
      !readOnly &&
      canApproveResults &&
      !f.result?.currentRevision &&
      f.status !== "cancelled" &&
      round?.stage !== "exhibition" &&
      f.homeTeamId &&
      f.awayTeamId &&
      f.mappoolId;
    const isMissingRef =
      f.referees.length === 0 &&
      f.status !== "ended" &&
      f.status !== "cancelled";
    const resultTone =
      f.result?.publishedRevision !== null && f.result
        ? "ok"
        : f.result?.state === "submitted"
          ? "warn"
          : f.result?.state === "approved"
            ? "ok"
            : "muted";
    const bulkSelectable = activeBulkPublish && !f.publishedAt;
    const bulkPublishable = bulkSelectable && canPublishFixture(f);
    const bulkChecked = bulkPublishable && selectedPublishSet.has(f.id);
    return (
      <>
        <header className="fixture-match-heading">
          <div className="fixture-id-row">
            {bulkSelectable && (
              <label
                className="fixture-bulk-check"
                title={
                  bulkPublishable
                    ? tr("Select fixture {value0}", { value0: f.label })
                    : tr(
                        "Publish finalized teams and rosters before publishing a fixture.",
                      )
                }
              >
                <input
                  type="checkbox"
                  checked={bulkChecked}
                  disabled={!bulkPublishable}
                  aria-label={tr("Select fixture {value0}", {
                    value0: f.label,
                  })}
                  onChange={() => togglePublishSelection(f.id)}
                />
              </label>
            )}
            <h3 id={`match-${f.id}`} tabIndex={submitted ? -1 : undefined}>
              {f.label}
            </h3>
            <span className="badge fixture-status-badge" data-tone={f.status}>
              {
                {
                  scheduled: tr("Scheduled"),
                  in_progress: tr("In progress"),
                  ended: tr("Ended"),
                  cancelled: tr("Cancelled"),
                }[f.status]
              }
            </span>
          </div>
          <p className="fixture-time small muted">
            {f.scheduledAt
              ? tr(formatDate(f.scheduledAt, f.timeZone, tr.locale))
              : tr("Time TBA")}
          </p>
          {round && (
            <p className="fixture-round-sub small muted">{round.round.name}</p>
          )}
          {submitted && (
            <p role="status" className="notice small">
              {tr("Result submitted successfully.")}
            </p>
          )}
        </header>
        <div className="fixture-matchup-zone">
          <div className="fixture-matchup">
            {(["home", "away"] as const).map((side) => {
              const slot = fixtureSlot(data, f, side);
              const source = data.fixtures.find(
                (s) => s.id === slot.sourceMatchId,
              );
              return (
                <div className="fixture-team" data-bracket-slot key={side}>
                  {side === "away" && (
                    <span className="fixture-versus">{tr(" vs")}</span>
                  )}
                  <span
                    className={`fixture-side-dot is-${side}`}
                    aria-hidden="true"
                  />
                  <div className="fixture-team-name">
                    <strong>
                      {!slot.teamId && source
                        ? slot.kind === "loser"
                          ? tr("Loser of match {value0}", {
                              value0: source.label,
                            })
                          : tr("Winner of match {value0}", {
                              value0: source.label,
                            })
                        : slot.label}
                    </strong>
                    {source && slot.teamId && (
                      <small className="muted">
                        {slot.kind === "loser" ? tr("Loser") : tr("Winner")}{" "}
                        {tr(" of ")}
                        {source.label}
                      </small>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="fixture-summary">
            {viewManagement && (
              <>
                <span
                  className="fixture-pool fixture-meta-text"
                  title={
                    poolName
                      ? `${tr("Associated mappool")} · ${poolName}`
                      : undefined
                  }
                >
                  {poolName ?? tr("No mappool associated")}
                </span>
                <span className="fixture-meta-sep" aria-hidden="true">
                  ·
                </span>
              </>
            )}
            <span
              className={
                f.publishedAt
                  ? "fixture-publication fixture-meta-text"
                  : "fixture-publication fixture-meta-pill"
              }
              data-tone={f.publishedAt ? "ok" : "draft"}
            >
              {f.publishedAt
                ? tr("Published fixture")
                : tr("Unpublished fixture")}
            </span>
            <span className="fixture-meta-sep" aria-hidden="true">
              ·
            </span>
            <span
              className={
                resultTone === "warn"
                  ? "fixture-result-pill fixture-meta-pill"
                  : "fixture-result-pill fixture-meta-text"
              }
              data-tone={resultTone}
            >
              {resultTone === "ok" && (
                <span className="fixture-ok-dot" aria-hidden="true" />
              )}
              {f.result ? (
                <>
                  {
                    {
                      draft: tr("Draft result"),
                      submitted: tr("Awaiting approval"),
                      approved: tr("Approved result"),
                    }[f.result.state]
                  }
                  {f.result.publishedRevision !== null && (
                    <> · {tr("Published result")}</>
                  )}
                </>
              ) : (
                tr("No result submitted")
              )}
            </span>
          </div>
        </div>
        <div className="fixture-referees">
          {(() => {
            const refNames = f.referees.map((r) => r.username).join(", ");
            const refereeContent = (
              <>
                <span className="fixture-ref-label">{tr("Referee")}</span>
                {f.referees.length ? (
                  <span className="fixture-ref-inline">
                    <span className="fixture-ref-names" title={refNames}>
                      {f.referees
                        .slice(0, 2)
                        .map((r) => r.username)
                        .join(", ")}
                    </span>
                    {f.referees.length > 2 && (
                      <span
                        className="fixture-ref-pill is-more"
                        title={refNames}
                      >
                        +{f.referees.length - 2}
                      </span>
                    )}
                  </span>
                ) : (
                  <span
                    className={
                      isMissingRef
                        ? "fixture-ref-pill is-missing"
                        : "fixture-ref-pill is-empty"
                    }
                  >
                    {tr("None")}
                  </span>
                )}
              </>
            );
            return viewManagement ? (
              <RefereeAssignment
                slug={slug}
                fixture={f}
                data={data}
                triggerContent={refereeContent}
                triggerClassName={`fixture-ref-trigger${isMissingRef ? " is-missing" : ""}`}
                triggerTitle={
                  refNames
                    ? `${tr("Assign Referee")} · ${refNames}`
                    : tr("Assign Referee")
                }
                triggerAriaLabel={tr("Assign Referee")}
              />
            ) : (
              <div className="fixture-ref-static">{refereeContent}</div>
            );
          })()}
        </div>
        <div className="actions fixture-actions">
          {(() => {
            const primaryIsOpen =
              canRelease || f.status === "ended" || f.status === "cancelled";
            return (
              <>
                {primaryIsOpen ? (
                  <Link
                    className={`button ${canRelease ? "fixture-btn-open is-approve" : "secondary fixture-btn-open"}`}
                    href={`/admin/tournaments/${slug}/matches/${f.id}${canRelease ? "#release-heading" : ""}`}
                  >
                    {canRelease
                      ? awaitingApproval
                        ? tr("Approve & publish result")
                        : tr("Publish approved result")
                      : tr("Open match")}
                  </Link>
                ) : (
                  <Link
                    className="button fixture-btn-referee"
                    href={`/admin/tournaments/${slug}/matches/${f.id}/referee`}
                  >
                    {tr("Referee panel")}
                  </Link>
                )}
                {canAutoReview && (
                  <MatchAutoApproval
                    slug={slug}
                    fixture={f}
                    resultVersion={f.result?.version ?? 0}
                  />
                )}
                <div className="fixture-icon-group">
                  {primaryIsOpen ? (
                    <Link
                      className="button secondary fixture-btn-referee fixture-icon-btn"
                      href={`/admin/tournaments/${slug}/matches/${f.id}/referee`}
                      aria-label={tr("Referee panel")}
                      title={tr("Referee panel")}
                    >
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <rect x="3" y="4" width="18" height="14" rx="2" />
                        <path d="M8 21h8M12 18v3" />
                      </svg>
                    </Link>
                  ) : (
                    <Link
                      className="button secondary fixture-btn-open fixture-icon-btn"
                      href={`/admin/tournaments/${slug}/matches/${f.id}`}
                      aria-label={tr("Open match")}
                      title={tr("Open match")}
                    >
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14 21 3" />
                      </svg>
                    </Link>
                  )}
                  {!readOnly &&
                    data.canManage &&
                    f.publishedAt &&
                    f.result?.publishedRevision && (
                      <DiscordResultRepost
                        iconOnly
                        key={`${f.id}/${f.result.version}/${f.version}`}
                        url={`/api/admin/tournaments/${slug}/matches/${f.id}/results`}
                        fixtureVersion={f.version}
                        resultVersion={f.result.version}
                      />
                    )}
                  {viewManagement && (
                    <button
                      className="secondary fixture-btn-manage fixture-icon-btn"
                      type="button"
                      aria-label={tr("Manage fixture")}
                      title={tr("Manage fixture")}
                      onClick={() => open(f)}
                    >
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <circle cx="12" cy="12" r="3" />
                        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                      </svg>
                    </button>
                  )}
                </div>
              </>
            );
          })()}
        </div>
      </>
    );
  }

  function bracketCard(
    f: Fixture,
    match: ResolvedMatch,
    activeTeamKey?: string,
  ) {
    const round = roundById.get(f.roundId);
    const poolName = f.mappoolId ? poolNames.get(f.mappoolId) : undefined;
    const awaitingApproval = f.result?.state === "submitted";
    const submitted =
      f.id === submittedId &&
      (awaitingApproval || f.result?.state === "approved");
    const canRelease =
      !readOnly &&
      canApproveResults &&
      (awaitingApproval ||
        (f.result?.state === "approved" &&
          f.result.currentRevision !== f.result.publishedRevision));
    const canAutoReview =
      !readOnly &&
      canApproveResults &&
      !f.result?.currentRevision &&
      f.status !== "cancelled" &&
      round?.stage !== "exhibition" &&
      f.homeTeamId &&
      f.awayTeamId &&
      f.mappoolId;
    const isMissingRef =
      f.referees.length === 0 &&
      f.status !== "ended" &&
      f.status !== "cancelled";
    const isPublishedResult = Boolean(
      f.result && f.result.publishedRevision !== null,
    );
    const scoreInfo = bracketScores?.[f.id];
    const scores = scoreInfo?.scores ?? match.scores;
    const winnerSlot = scoreInfo?.winnerSlot ?? match.winnerSlot;

    const statusBadge = awaitingApproval
      ? { label: tr("Awaiting approval"), tone: "warn" }
      : f.status === "cancelled"
        ? { label: tr("Cancelled"), tone: "muted" }
        : !f.publishedAt
          ? { label: tr("Draft"), tone: "draft" }
          : isPublishedResult
            ? { label: tr("Published"), tone: "ok" }
            : isMissingRef
              ? { label: tr("No referee"), tone: "warn" }
              : f.status === "in_progress"
                ? { label: tr("In progress"), tone: "live" }
                : f.status === "ended"
                  ? { label: tr("Ended"), tone: "muted" }
                  : { label: tr("Scheduled"), tone: "muted" };

    const refNames = f.referees.map((r) => r.username).join(", ");
    const primaryIsOpen =
      canRelease || f.status === "ended" || f.status === "cancelled";
    const hasWarn = awaitingApproval || isMissingRef;

    return (
      <div
        className="bcard"
        data-alert={hasWarn ? "warn" : undefined}
      >
        <header className="bcard-head">
          <div className="bcard-head-main">
            <h3 id={`match-${f.id}`} tabIndex={submitted ? -1 : undefined}>
              {f.label}
            </h3>
            <span
              className="bcard-meta"
              title={
                f.scheduledAt
                  ? formatDate(f.scheduledAt, f.timeZone, tr.locale)
                  : undefined
              }
            >
              {f.scheduledAt
                ? formatCompactMatchTime(f.scheduledAt, f.timeZone, tr.locale)
                : tr("Time TBA")}
              {viewManagement && poolName ? ` · ${poolName}` : ""}
            </span>
          </div>
          <span className="bcard-status" data-tone={statusBadge.tone}>
            {statusBadge.label}
          </span>
        </header>
        {submitted && (
          <p role="status" className="notice small bcard-notice">
            {tr("Result submitted successfully.")}
          </p>
        )}
        <div className="bcard-slots">
          {(["home", "away"] as const).map((side, index) => {
            const slot = fixtureSlot(data, f, side);
            const source = data.fixtures.find(
              (s) => s.id === slot.sourceMatchId,
            );
            const score = scores[index];
            const isWinner = winnerSlot === index;
            const isLoser =
              winnerSlot !== null && winnerSlot !== index && score !== null;
            const trackingKey = slot.teamId
              ? `id:${slot.teamId}`
              : slot.kind === "team" && slot.label.trim()
                ? `name:${slot.label.trim()}`
                : null;
            const isTracked = Boolean(
              activeTeamKey && trackingKey && trackingKey === activeTeamKey,
            );
            const unresolvedLabel =
              !slot.teamId && source
                ? slot.kind === "loser"
                  ? tr("Loser of match {value0}", { value0: source.label })
                  : tr("Winner of match {value0}", { value0: source.label })
                : slot.label;
            const dropArrow =
              !slot.teamId && source
                ? slot.kind === "loser"
                  ? "↘"
                  : "↗"
                : null;
            return (
              <div
                key={side}
                className="bcard-slot"
                data-bracket-slot
                data-side={side}
                data-outcome={
                  isWinner ? "winner" : isLoser ? "loser" : undefined
                }
                data-team-focus={isTracked ? "true" : undefined}
              >
                <span className="bcard-slot-team">
                  <span
                    className={`fixture-side-dot is-${side}`}
                    aria-hidden="true"
                  />
                  {slot.teamId ? (
                    <span className="bcard-team-name" title={slot.label}>
                      {slot.label}
                    </span>
                  ) : (
                    <span className="bcard-team-tbd" title={unresolvedLabel}>
                      {dropArrow && (
                        <span
                          className={`bcard-source-arrow${slot.kind === "loser" ? " is-drop" : ""}`}
                          aria-hidden="true"
                        >
                          {dropArrow}
                        </span>
                      )}
                      <span>{unresolvedLabel}</span>
                    </span>
                  )}
                </span>
                <span className="bcard-score">
                  {score !== null ? score : "—"}
                </span>
              </div>
            );
          })}
        </div>
        <div className="bcard-footer">
          <div className="bcard-ref">
            {(() => {
              const refText = f.referees.length
                ? `${f.referees[0].username}${f.referees.length > 1 ? ` +${f.referees.length - 1}` : ""}`
                : tr("None");
              const triggerBody = (
                <span
                  className={`bcard-ref-text${isMissingRef ? " is-missing" : ""}`}
                  title={refNames || tr("Assign Referee")}
                >
                  {tr("Referee")}: {refText}
                </span>
              );
              return viewManagement ? (
                <RefereeAssignment
                  slug={slug}
                  fixture={f}
                  data={data}
                  triggerContent={triggerBody}
                  triggerClassName={`bcard-ref-trigger${isMissingRef ? " is-missing" : ""}`}
                  triggerTitle={
                    refNames
                      ? `${tr("Assign Referee")} · ${refNames}`
                      : tr("Assign Referee")
                  }
                  triggerAriaLabel={tr("Assign Referee")}
                />
              ) : (
                <span className="bcard-ref-static">{triggerBody}</span>
              );
            })()}
          </div>
          <div className="actions bcard-actions">
            {primaryIsOpen ? (
              <Link
                className={`button ${canRelease ? "fixture-btn-open is-approve" : "secondary fixture-btn-open"} bcard-primary-btn`}
                href={`/admin/tournaments/${slug}/matches/${f.id}${canRelease ? "#release-heading" : ""}`}
              >
                {canRelease
                  ? awaitingApproval
                    ? tr("Approve & publish result")
                    : tr("Publish approved result")
                  : tr("Open match")}
              </Link>
            ) : (
              <Link
                className="button fixture-btn-referee bcard-primary-btn"
                href={`/admin/tournaments/${slug}/matches/${f.id}/referee`}
              >
                {tr("Referee panel")}
              </Link>
            )}
            {canAutoReview && (
              <MatchAutoApproval
                slug={slug}
                fixture={f}
                resultVersion={f.result?.version ?? 0}
              />
            )}
            <div className="fixture-icon-group">
              {primaryIsOpen ? (
                <Link
                  className="button secondary fixture-btn-referee fixture-icon-btn"
                  href={`/admin/tournaments/${slug}/matches/${f.id}/referee`}
                  aria-label={tr("Referee panel")}
                  title={tr("Referee panel")}
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <rect x="3" y="4" width="18" height="14" rx="2" />
                    <path d="M8 21h8M12 18v3" />
                  </svg>
                </Link>
              ) : (
                <Link
                  className="button secondary fixture-btn-open fixture-icon-btn"
                  href={`/admin/tournaments/${slug}/matches/${f.id}`}
                  aria-label={tr("Open match")}
                  title={tr("Open match")}
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14 21 3" />
                  </svg>
                </Link>
              )}
              {!readOnly &&
                data.canManage &&
                f.publishedAt &&
                f.result?.publishedRevision && (
                  <DiscordResultRepost
                    iconOnly
                    key={`${f.id}/${f.result.version}/${f.version}`}
                    url={`/api/admin/tournaments/${slug}/matches/${f.id}/results`}
                    fixtureVersion={f.version}
                    resultVersion={f.result.version}
                  />
                )}
              {viewManagement && (
                <button
                  className="secondary fixture-btn-manage fixture-icon-btn"
                  type="button"
                  aria-label={tr("Manage fixture")}
                  title={tr("Manage fixture")}
                  onClick={() => open(f)}
                >
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <circle cx="12" cy="12" r="3" />
                    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                  </svg>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }
  function cards(matches: Fixture[]) {
    return (
      <div className="fixture-grid">
        {chronologicalFixtures(matches).map((f) => {
          const isSelected = activeBulkPublish && selectedPublishSet.has(f.id);
          const isDimmed = activeBulkPublish && Boolean(f.publishedAt);
          return (
            <article
              className="match-card fixture-card"
              key={f.id}
              data-status={f.status}
              data-needs-review={
                f.result?.state === "submitted" ? "true" : undefined
              }
              data-bulk-selected={isSelected ? "true" : undefined}
              data-bulk-muted={isDimmed ? "true" : undefined}
              aria-labelledby={`match-${f.id}`}
            >
              {card(f)}
            </article>
          );
        })}
      </div>
    );
  }
  return (
    <div className="fixture-workspace stack">
      {nextStart !== null && <RefreshAt time={nextStart} />}
      {navigating && <LoadingRegion />}
      {notice && (
        <p role="status" className="notice small">
          {tr(notice)}
        </p>
      )}
      <div className={`fixture-toolbar-card ${controls.filterCard}`}>
        <div className="fixture-toolbar" aria-busy={navigating}>
          <WorkspaceTabs
            appearance="line"
            id="fixture-views"
            label={tr("Fixture views")}
            value={view}
            items={[
              { value: "schedule", label: "Schedule" },
              { value: "groups", label: "Groups" },
              { value: "bracket", label: "Bracket" },
            ]}
            onChange={(value) => {
              const next = new URLSearchParams(query?.toString());
              next.set("view", value);
              startNavigation(() =>
                router.replace(`?${next}`, { scroll: false }),
              );
            }}
          />
          {data.canManage && (
            <Link
              className="button secondary fixture-schedule-link"
              href={`/admin/tournaments/${slug}/matches/schedule-requests`}
            >
              {tr("Review schedule requests")}
            </Link>
          )}
          {canBulkPublish && !bulkPublishMode && (
            <button
              type="button"
              className="secondary fixture-bulk-trigger"
              onClick={enterBulkPublishMode}
            >
              {tr("Bulk publish ({value0})", { value0: unpublishedCount })}
            </button>
          )}
          {viewManagement && (
            <button
              type="button"
              className="primary fixture-create-btn"
              disabled={!data.rounds.length}
              ref={createButton}
              onClick={() => open("new")}
            >
              {tr("Create a fixture")}
            </button>
          )}
        </div>
        {view !== "bracket" && data.fixtures.length > 0 && (
          <div className={`fixture-filter-bar ${controls.quickBar}`}>
            <label className={`fixture-search ${controls.searchBox}`}>
              <span className="sr-only">{tr("Search fixtures")}</span>
              <input
                type="search"
                value={search}
                maxLength={100}
                placeholder={tr("Search match, team, or referee…")}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
            {view === "schedule" && populatedRounds.length > 1 && (
              <div
                className={controls.quickChips}
                role="group"
                aria-label={tr("Round")}
              >
                <FixtureFilterChip
                  label={tr("All rounds")}
                  pressed={scheduleRound === ""}
                  onClick={() => setScheduleRound("")}
                />
                {populatedRounds.map((r) => (
                  <FixtureFilterChip
                    key={r.id}
                    label={r.name}
                    count={r.count}
                    pressed={scheduleRound === r.id}
                    onClick={() => setScheduleRound(r.id)}
                  />
                ))}
              </div>
            )}
            <div
              className={controls.quickChips}
              role="group"
              aria-label={tr("Fixture status")}
            >
              <FixtureFilterChip
                label={tr("All statuses")}
                pressed={quickFilter === "all"}
                onClick={() => setQuickFilter("all")}
              />
              {viewManagement && unpublishedCount > 0 && (
                <FixtureFilterChip
                  label={tr("Unpublished")}
                  count={unpublishedCount}
                  tone="warn"
                  pressed={quickFilter === "unpublished"}
                  onClick={() => setQuickFilter("unpublished")}
                />
              )}
              {viewManagement && unassignedCount > 0 && (
                <FixtureFilterChip
                  label={tr("Needs referee")}
                  count={unassignedCount}
                  tone="warn"
                  pressed={quickFilter === "no_ref"}
                  onClick={() => setQuickFilter("no_ref")}
                />
              )}
              {pendingReviewCount > 0 && (
                <FixtureFilterChip
                  label={tr("Pending review")}
                  count={pendingReviewCount}
                  tone="warn"
                  pressed={quickFilter === "review"}
                  onClick={() => setQuickFilter("review")}
                />
              )}
              <FixtureFilterChip
                label={tr("Scheduled")}
                pressed={quickFilter === "scheduled"}
                onClick={() => setQuickFilter("scheduled")}
              />
              <FixtureFilterChip
                label={tr("Ended")}
                pressed={quickFilter === "ended"}
                onClick={() => setQuickFilter("ended")}
              />
            </div>
          </div>
        )}
      </div>
      {viewManagement && !data.rounds.length && (
        <p className="muted small">
          {tr("No rounds configured")} ·{" "}
          <Link
            className="context-link"
            href={`/admin/tournaments/${slug}/rounds`}
          >
            {tr("Manage rounds")}
          </Link>
        </p>
      )}
      <div
        id="fixture-views-panel"
        role="tabpanel"
        aria-labelledby={`fixture-views-${view}`}
        tabIndex={0}
      >
        {view === "schedule" && activeBulkPublish && (
          <div
            className="fixture-bulk-bar"
            role="region"
            aria-label={tr("Bulk publish fixtures")}
          >
            <div className="fixture-bulk-info">
              <strong role="status">
                {tr("Selected {value0} unpublished fixtures", {
                  value0: selectedPublishFixtures.length,
                })}
              </strong>
              <div className="fixture-bulk-select-actions">
                {visiblePublishable.length > 0 && (
                  <button
                    type="button"
                    className="secondary fixture-bulk-chip-btn"
                    onClick={() =>
                      setSelectedPublishIds(
                        visiblePublishable
                          .slice(0, fixtureBulkPublishLimit)
                          .map((fixture) => fixture.id),
                      )
                    }
                  >
                    {tr("Select visible drafts ({value0})", {
                      value0: visiblePublishable.length,
                    })}
                  </button>
                )}
                {selectedPublishFixtures.length > 0 && (
                  <button
                    type="button"
                    className="secondary fixture-bulk-chip-btn"
                    onClick={() => setSelectedPublishIds([])}
                  >
                    {tr("Clear selection")}
                  </button>
                )}
              </div>
              {visibleBlockedDrafts > 0 && (
                <p className="small muted fixture-bulk-hint">
                  {tr(
                    "Fixtures with unpublished teams cannot be selected until their teams are published.",
                  )}
                </p>
              )}
              {overBulkPublishLimit && (
                <p className="small error-text fixture-bulk-hint" role="alert">
                  {tr("Select at most {value0} fixtures at a time.", {
                    value0: fixtureBulkPublishLimit,
                  })}
                </p>
              )}
            </div>
            <div className="actions fixture-bulk-actions">
              <button
                type="button"
                className="secondary"
                onClick={exitBulkPublishMode}
              >
                {tr("Cancel")}
              </button>
              <ConfirmMutation
                className="primary"
                label={tr("Publish selected ({value0})", {
                  value0: selectedPublishFixtures.length,
                })}
                title={tr("Publish {value0} fixtures?", {
                  value0: selectedPublishFixtures.length,
                })}
                description={tr(
                  "Selected fixtures will become visible on the public schedule and bracket.",
                )}
                confirmLabel={tr("Publish {value0} fixtures", {
                  value0: selectedPublishFixtures.length,
                })}
                canConfirm={
                  selectedPublishFixtures.length > 0 && !overBulkPublishLimit
                }
                url={`/api/admin/tournaments/${slug}/matches`}
                payload={{
                  action: "bulk_publish",
                  confirmed: true,
                  targets: selectedPublishFixtures.map((fixture) => ({
                    fixtureId: fixture.id,
                    expectedVersion: fixture.version,
                  })),
                }}
                onSuccess={() => {
                  const publishedCount = selectedPublishFixtures.length;
                  exitBulkPublishMode();
                  setNotice(
                    tr("Published {value0} fixtures.", {
                      value0: publishedCount,
                    }),
                  );
                }}
              >
                <ul className="fixture-bulk-confirm-list">
                  {selectedPublishFixtures.slice(0, 12).map((fixture) => (
                    <li key={fixture.id}>{fixture.label}</li>
                  ))}
                  {selectedPublishFixtures.length > 12 && (
                    <li className="muted">
                      {tr("and {value0} more", {
                        value0: selectedPublishFixtures.length - 12,
                      })}
                    </li>
                  )}
                </ul>
              </ConfirmMutation>
            </div>
          </div>
        )}
        {view === "schedule" &&
          (data.fixtures.length === 0 ? (
            <p className="muted">
              {viewManagement
                ? tr("No fixtures yet.")
                : tr("No matches assigned to you.")}
            </p>
          ) : scheduleRoundGroups.length === 0 ? (
            <p className="muted">{tr("No matching fixtures.")}</p>
          ) : scheduleRoundGroups.length === 1 ? (
            cards(scheduleRoundGroups[0].fixtures)
          ) : (
            <div className={controls.roundGroups}>
              {scheduleRoundGroups.map((group) => {
                const collapsed = Boolean(collapsedRounds[group.id]);
                const endedCount = group.fixtures.filter(
                  (f) => f.status === "ended",
                ).length;
                const missingRefs = group.fixtures.filter(
                  (f) =>
                    f.referees.length === 0 &&
                    f.status !== "ended" &&
                    f.status !== "cancelled",
                ).length;
                return (
                  <section
                    key={group.id}
                    className={`fixture-round-section ${controls.roundSection}`}
                  >
                    <div className={`fixture-round-head ${controls.roundHead}`}>
                      <FixtureRoundToggle
                        name={group.name}
                        count={group.fixtures.length}
                        collapsed={collapsed}
                        onToggle={() =>
                          setCollapsedRounds((current) => ({
                            ...current,
                            [group.id]: !current[group.id],
                          }))
                        }
                      >
                        {viewManagement && missingRefs > 0 && (
                          <span className="fixture-meta-pill" data-tone="warn">
                            {tr("Needs referee")} · {missingRefs}
                          </span>
                        )}
                      </FixtureRoundToggle>
                      <div className="fixture-round-right">
                        {activeBulkPublish &&
                          (() => {
                            const roundPublishable =
                              group.fixtures.filter(canPublishFixture);
                            if (!roundPublishable.length) return null;
                            const allRoundSelected = roundPublishable.every(
                              (fixture) => selectedPublishSet.has(fixture.id),
                            );
                            return (
                              <button
                                type="button"
                                className="secondary fixture-bulk-chip-btn"
                                onClick={() => {
                                  const ids = new Set(
                                    roundPublishable.map((f) => f.id),
                                  );
                                  setSelectedPublishIds((current) =>
                                    allRoundSelected
                                      ? current.filter((id) => !ids.has(id))
                                      : [
                                          ...new Set([
                                            ...current,
                                            ...roundPublishable.map(
                                              (f) => f.id,
                                            ),
                                          ]),
                                        ],
                                  );
                                }}
                              >
                                {allRoundSelected
                                  ? tr("Deselect round")
                                  : tr("Select round ({value0})", {
                                      value0: roundPublishable.length,
                                    })}
                              </button>
                            );
                          })()}
                        <span className={`muted small ${controls.roundProgress}`}>
                          {endedCount} / {group.fixtures.length} {tr("Ended")}
                        </span>
                      </div>
                    </div>
                    {!collapsed && cards(group.fixtures)}
                  </section>
                );
              })}
            </div>
          ))}
        {view === "groups" && (
          <div className="stack">
            <label className="field fixture-round-filter">
              <span>{tr("Group round")}</span>
              <select
                value={roundId}
                onChange={(e) => setRound(e.target.value)}
              >
                <option value="">{tr("All rounds")}</option>
                {data.rounds
                  .filter((r) => r.stage === "group")
                  .map((r) => (
                    <option value={r.round.id} key={r.round.id}>
                      {r.round.name}
                    </option>
                  ))}
              </select>
            </label>
            {filteredGroups.length ? (
              <div className={controls.roundGroups}>
                {filteredGroups.map((group) => (
                  <section
                    key={group.id}
                    className={`fixture-round-section ${controls.roundSection}`}
                  >
                    <div className={`fixture-round-head ${controls.roundHead}`}>
                      <h2 className="fixture-group-heading">
                        <span>{group.name}</span>
                        <span className={controls.roundCount}>
                          {group.fixtures.length}
                        </span>
                      </h2>
                    </div>
                    {cards(group.fixtures)}
                  </section>
                ))}
              </div>
            ) : (
              <p className="muted">
                {groups.length
                  ? tr("No matching fixtures.")
                  : tr("No group fixtures in this round.")}
              </p>
            )}
          </div>
        )}
        {view === "bracket" && (
          <>
            {data.canManage && !readOnly && (
              <KnockoutScheduler slug={slug} data={data} />
            )}
            {bracket ? (
              <BracketView
                bracket={bracket}
                renderMatch={(match, state) =>
                  bracketCard(
                    data.fixtures.find((f) => f.id === match.id)!,
                    match,
                    state?.activeTeamKey,
                  )
                }
              />
            ) : (
              <p className="muted">{tr("No knockout fixtures yet.")}</p>
            )}
          </>
        )}
      </div>
      {viewManagement && (
        <>
          <dialog
            className={
              activeDialogStep === "delete" ||
              activeDialogStep === "force_delete"
                ? "fixture-editor-dialog oclr-dialog oclr-dialog--xl oclr-dialog--danger"
                : "fixture-editor-dialog oclr-dialog oclr-dialog--xl"
            }
            ref={editor}
            aria-labelledby={`${id}-editor`}
            onCancel={(event) => {
              if (stepBusy) {
                event.preventDefault();
                return;
              }
              if (activeDialogStep !== "edit") {
                event.preventDefault();
                returnToEdit(activeDialogStep);
              }
            }}
            onClose={() => {
              setDialogStep("edit");
              setStepError("");
              setEditing(null);
            }}
          >
            {stepBusy && <LoadingRegion />}
            <header className="oclr-dialog-header" aria-busy={navigating}>
              <div className="oclr-dialog-title-stack">
                <div className="fixture-dlg-header-row">
                  <h2 id={`${id}-editor`}>
                    {activeDialogStep === "publish" &&
                    editing &&
                    editing !== "new"
                      ? editing.publishedAt
                        ? tr("Withdraw fixture publication?")
                        : tr("Publish fixture schedule?")
                      : activeDialogStep === "delete" &&
                          editing &&
                          editing !== "new"
                        ? tr("Delete fixture {label}?", {
                            label: editing.label,
                          })
                        : activeDialogStep === "force_delete"
                          ? tr("Force delete test fixture")
                          : editing === "new"
                            ? tr("Create a fixture")
                            : editing?.label}
                  </h2>
                  {activeDialogStep === "edit" &&
                    editing &&
                    editing !== "new" && (
                      <span
                        className="fixture-dlg-pub-pill"
                        data-live={Boolean(editing.publishedAt) || undefined}
                      >
                        {editing.publishedAt
                          ? tr("Published")
                          : tr("Private draft")}
                      </span>
                    )}
                </div>
                {activeDialogStep === "edit" && editing === "new" && (
                  <p className="oclr-dialog-subtitle">
                    {tr("New fixtures start as private drafts.")}
                  </p>
                )}
              </div>
              <button
                type="button"
                className="secondary oclr-dialog-close"
                aria-label={tr("Close")}
                disabled={stepBusy}
                onClick={() => {
                  if (activeDialogStep !== "edit")
                    returnToEdit(activeDialogStep);
                  else closeEditor();
                }}
              >
                {"×"}
              </button>
            </header>
            {editing && (
              <>
                {activeDialogStep === "publish" && editing !== "new" && (
                  <>
                    <div className="oclr-dialog-body">
                      <p className="small muted">
                        {tr(
                          "This controls fixture visibility. Scores still require a separately approved and published result.",
                        )}
                      </p>
                      {stepError && (
                        <p role="alert" className="notice error-text">
                          {tr(stepError)}
                        </p>
                      )}
                    </div>
                    <footer className="actions oclr-dialog-footer">
                      <button
                        type="button"
                        className="secondary"
                        disabled={stepBusy}
                        onClick={() => returnToEdit("publish")}
                      >
                        {tr("Back to editing")}
                      </button>
                      <button
                        type="button"
                        className="primary"
                        disabled={
                          stepBusy || readOnly || !data.canManage || stale
                        }
                        onClick={() => void runFixtureStep("publish")}
                      >
                        {editing.publishedAt
                          ? tr("Unpublish fixture")
                          : tr("Publish fixture")}
                      </button>
                    </footer>
                  </>
                )}
                {activeDialogStep === "delete" && editing !== "new" && (
                  <>
                    <div className="oclr-dialog-body">
                      <p className="small muted">
                        {tr(
                          "Delete an incorrect, unused setup fixture and its referee assignments. Match records, results and bracket dependencies cannot be deleted. This is separate from cancelling a match.",
                        )}
                      </p>
                      <dl className="detail-list">
                        <div>
                          <dt>{tr("Round")}</dt>
                          <dd>
                            {
                              data.rounds.find(
                                (r) => r.round.id === editing.roundId,
                              )?.round.name
                            }
                          </dd>
                        </div>
                        <div>
                          <dt>{tr("Teams")}</dt>
                          <dd>
                            {fixtureSlot(data, editing, "home").label}
                            {" · "}
                            {fixtureSlot(data, editing, "away").label}
                          </dd>
                        </div>
                      </dl>
                      {stepError && (
                        <p role="alert" className="notice error-text">
                          {tr(stepError)}
                        </p>
                      )}
                    </div>
                    <footer className="actions oclr-dialog-footer">
                      <button
                        type="button"
                        className="secondary"
                        disabled={stepBusy}
                        onClick={() => returnToEdit("delete")}
                      >
                        {tr("Back to editing")}
                      </button>
                      <button
                        type="button"
                        className="destructive-action oclr-dialog-btn--danger"
                        disabled={
                          stepBusy ||
                          readOnly ||
                          !data.canManage ||
                          stale ||
                          Boolean(editing.publishedAt)
                        }
                        onClick={() => void runFixtureStep("delete")}
                      >
                        {tr("Delete fixture")}
                      </button>
                    </footer>
                  </>
                )}
                {activeDialogStep === "force_delete" && editing !== "new" && (
                  <StaffReadOnlyContext
                    value={readOnly || !data.canManage || stale}
                  >
                    <ForceFixtureDelete
                      inline
                      key={editing.id}
                      slug={slug}
                      fixtureId={editing.id}
                      onCancel={() => returnToEdit("force_delete")}
                      onDeleted={() => {
                        closeEditor();
                        setNotice(tr("Fixture deleted."));
                        requestAnimationFrame(() =>
                          createButton.current?.focus(),
                        );
                      }}
                    />
                  </StaffReadOnlyContext>
                )}
                <div hidden={activeDialogStep !== "edit"}>
                  <FixtureForm
                    key={
                      editing === "new"
                        ? "new"
                        : `${editing.id}-${editing.version}-${editing.assignmentRevision}`
                    }
                    slug={slug}
                    data={data}
                    fixture={
                      editing === "new"
                        ? undefined
                        : !stale && latest
                          ? latest
                          : editing
                    }
                    readOnly={readOnly || !data.canManage || stale}
                    onCancel={closeEditor}
                    onSaved={closeEditor}
                    topSlot={
                      <>
                        {stale && (
                          <div
                            className="fixture-stale-alert"
                            role="alert"
                            tabIndex={-1}
                            ref={recoveryNotice}
                          >
                            <p>
                              {latest
                                ? tr(
                                    "This fixture has changed. Your unsaved draft is still shown. Copy any changes you want to keep before loading the latest version; loading it will discard this draft.",
                                  )
                                : tr("This fixture is no longer available.")}
                            </p>
                            {latest && (
                              <button
                                type="button"
                                className="secondary fixture-stale-btn"
                                disabled={readOnly || !data.canManage}
                                onClick={() => {
                                  setDialogStep("edit");
                                  setStepError("");
                                  setEditing(latest);
                                }}
                              >
                                {tr("Load latest fixture version")}
                              </button>
                            )}
                          </div>
                        )}
                        {editing !== "new" && (
                          <div className="fixture-dlg-visibility">
                            <div className="fixture-dlg-visibility-copy">
                              <strong>
                                {editing.publishedAt
                                  ? tr("Published on schedule")
                                  : tr("Private draft")}
                              </strong>
                              {editing.publishedAt && (
                                <p className="small muted">
                                  {tr(
                                    "Saved changes update this public fixture immediately.",
                                  )}
                                </p>
                              )}
                            </div>
                            <button
                              ref={publishTrigger}
                              type="button"
                              className="secondary"
                              disabled={readOnly || !data.canManage || stale}
                              onClick={() => {
                                setStepError("");
                                setDialogStep("publish");
                              }}
                            >
                              {editing.publishedAt
                                ? tr("Unpublish fixture")
                                : tr("Publish fixture")}
                            </button>
                          </div>
                        )}
                      </>
                    }
                    bottomSlot={
                      editing !== "new" ? (
                        <div className="fixture-dlg-danger fixture-delete-section">
                          <div className="fixture-dlg-danger-copy">
                            <strong>{tr("Delete fixture")}</strong>
                            <p className="small muted">
                              {editing.publishedAt
                                ? tr(
                                    "Unpublish this fixture before deleting it from the schedule.",
                                  )
                                : tr(
                                    "Delete an incorrect, unused setup fixture and its referee assignments.",
                                  )}
                            </p>
                          </div>
                          <div className="fixture-dlg-danger-actions">
                            <button
                              ref={deleteTrigger}
                              type="button"
                              className="secondary destructive-action"
                              disabled={
                                readOnly ||
                                !data.canManage ||
                                stale ||
                                Boolean(editing.publishedAt)
                              }
                              onClick={() => {
                                setStepError("");
                                setDialogStep("delete");
                              }}
                            >
                              {tr("Delete fixture")}
                            </button>
                            <button
                              ref={forceDeleteTrigger}
                              type="button"
                              className="secondary destructive-action"
                              disabled={readOnly || !data.canManage || stale}
                              onClick={() => {
                                setStepError("");
                                setDialogStep("force_delete");
                              }}
                            >
                              {tr("Force delete test fixture")}
                            </button>
                          </div>
                        </div>
                      ) : null
                    }
                  />
                </div>
              </>
            )}
          </dialog>
        </>
      )}
    </div>
  );
}
