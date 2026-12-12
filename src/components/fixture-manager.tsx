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
import { KnockoutScheduler } from "./knockout-scheduler";
import {
  chronologicalFixtures,
  fixtureBracket,
  fixtureSlot,
  groupedFixtures,
} from "@/lib/fixture-views";
import { formatDate } from "@/lib/editions";
import { nextFixtureStart } from "@/lib/fixture-status";
import type { FixtureWorkspace } from "@/lib/fixture-reads";
import { DiscordResultRepost } from "./discord-result-repost";
import { RefereeAssignment } from "./referee-assignment";
import { TimeZonePicker } from "./time-zone-picker";
import { ZonedDateInput } from "./zoned-date-input";
import { MatchAutoApproval } from "./match-auto-approval";
import { ConfirmMutation } from "./confirm-mutation";
import { RefreshAt } from "./refresh-at";
import "./fixture-manager.css";
type Fixture = FixtureWorkspace["fixtures"][number];
type QuickFilter = "all" | "no_ref" | "review" | "scheduled" | "ended";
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
                      maxLength={100}
                      onChange={(e) => setLabel(e.target.value)}
                    />
                  </label>
                  <label className="field">
                    <span>{tr("Competition round")}</span>
                    <select
                      value={roundId}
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
}: {
  slug: string;
  data: FixtureWorkspace;
  canApproveResults?: boolean;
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
  const createButton = useRef<HTMLButtonElement>(null);
  const [editing, setEditing] = useState<Fixture | "new" | null>(null);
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

  function open(fixture: Fixture | "new") {
    setEditing(fixture);
    editor.current?.showModal();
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
    return (
      <>
        <header className="fixture-match-heading">
          <div className="fixture-id-row">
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
  function cards(matches: Fixture[]) {
    return (
      <div className="fixture-grid">
        {chronologicalFixtures(matches).map((f) => (
          <article
            className="match-card fixture-card"
            key={f.id}
            data-status={f.status}
            data-needs-review={
              f.result?.state === "submitted" ? "true" : undefined
            }
            aria-labelledby={`match-${f.id}`}
          >
            {card(f)}
          </article>
        ))}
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
      <div className="fixture-toolbar-card">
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
          <div className="fixture-filter-bar">
            <label className="fixture-search">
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
                className="fixture-chip-group"
                role="group"
                aria-label={tr("Round")}
              >
                <button
                  type="button"
                  className="secondary fixture-chip"
                  aria-pressed={scheduleRound === ""}
                  onClick={() => setScheduleRound("")}
                >
                  {tr("All rounds")}
                </button>
                {populatedRounds.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    className="secondary fixture-chip"
                    aria-pressed={scheduleRound === r.id}
                    onClick={() => setScheduleRound(r.id)}
                  >
                    <span>{r.name}</span>
                    <span className="fixture-chip-count">{r.count}</span>
                  </button>
                ))}
              </div>
            )}
            <div
              className="fixture-chip-group"
              role="group"
              aria-label={tr("Fixture status")}
            >
              <button
                type="button"
                className="secondary fixture-chip"
                aria-pressed={quickFilter === "all"}
                onClick={() => setQuickFilter("all")}
              >
                {tr("All statuses")}
              </button>
              {viewManagement && unassignedCount > 0 && (
                <button
                  type="button"
                  className="secondary fixture-chip is-warn"
                  aria-pressed={quickFilter === "no_ref"}
                  onClick={() => setQuickFilter("no_ref")}
                >
                  <span>{tr("Needs referee")}</span>
                  <span className="fixture-chip-count">{unassignedCount}</span>
                </button>
              )}
              {pendingReviewCount > 0 && (
                <button
                  type="button"
                  className="secondary fixture-chip is-warn"
                  aria-pressed={quickFilter === "review"}
                  onClick={() => setQuickFilter("review")}
                >
                  <span>{tr("Pending review")}</span>
                  <span className="fixture-chip-count">
                    {pendingReviewCount}
                  </span>
                </button>
              )}
              <button
                type="button"
                className="secondary fixture-chip"
                aria-pressed={quickFilter === "scheduled"}
                onClick={() => setQuickFilter("scheduled")}
              >
                {tr("Scheduled")}
              </button>
              <button
                type="button"
                className="secondary fixture-chip"
                aria-pressed={quickFilter === "ended"}
                onClick={() => setQuickFilter("ended")}
              >
                {tr("Ended")}
              </button>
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
            <div className="fixture-round-groups">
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
                  <section key={group.id} className="fixture-round-section">
                    <div className="fixture-round-head">
                      <button
                        type="button"
                        className="fixture-round-toggle"
                        aria-expanded={!collapsed}
                        onClick={() =>
                          setCollapsedRounds((current) => ({
                            ...current,
                            [group.id]: !current[group.id],
                          }))
                        }
                      >
                        <span
                          className="fixture-round-chevron"
                          aria-hidden="true"
                        >
                          {collapsed ? "▸" : "▾"}
                        </span>
                        <span>{group.name}</span>
                        <span className="fixture-round-count">
                          {group.fixtures.length}
                        </span>
                        {viewManagement && missingRefs > 0 && (
                          <span className="fixture-meta-pill" data-tone="warn">
                            {tr("Needs referee")} · {missingRefs}
                          </span>
                        )}
                      </button>
                      <span className="muted small fixture-round-progress">
                        {endedCount} / {group.fixtures.length} {tr("Ended")}
                      </span>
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
              <div className="fixture-round-groups">
                {filteredGroups.map((group) => (
                  <section key={group.id} className="fixture-round-section">
                    <div className="fixture-round-head">
                      <h2 className="fixture-group-heading">
                        <span>{group.name}</span>
                        <span className="fixture-round-count">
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
                renderMatch={(match) =>
                  card(data.fixtures.find((f) => f.id === match.id)!)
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
            className="fixture-editor-dialog oclr-dialog oclr-dialog--xl"
            ref={editor}
            aria-labelledby={`${id}-editor`}
          >
            <header className="oclr-dialog-header" aria-busy={navigating}>
              <div className="oclr-dialog-title-stack">
                <div className="fixture-dlg-header-row">
                  <h2 id={`${id}-editor`}>
                    {editing === "new"
                      ? tr("Create a fixture")
                      : editing?.label}
                  </h2>
                  {editing && editing !== "new" && (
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
                <p className="oclr-dialog-subtitle">
                  {editing === "new"
                    ? tr(
                        "Configure round, sides, schedule, and mappool; new fixtures start as private drafts.",
                      )
                    : tr(
                        "Amend matchup sides, schedule, and mappool settings.",
                      )}
                </p>
              </div>
              <button
                type="button"
                className="secondary oclr-dialog-close"
                aria-label={tr("Close")}
                onClick={() => editor.current?.close()}
              >
                {"×"}
              </button>
            </header>
            {editing && (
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
                onCancel={() => {
                  editor.current?.close();
                  setEditing(null);
                }}
                onSaved={() => {
                  editor.current?.close();
                  setEditing(null);
                }}
                topSlot={
                  <>
                    {stale && (
                      <div
                        className="notice form-stack"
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
                            className="secondary"
                            disabled={readOnly || !data.canManage}
                            onClick={() => setEditing(latest)}
                          >
                            {tr("Load latest fixture version")}
                          </button>
                        )}
                      </div>
                    )}
                    {editing !== "new" && (
                      <StaffReadOnlyContext
                        value={readOnly || !data.canManage || stale}
                      >
                        <div className="fixture-dlg-visibility">
                          <div className="fixture-dlg-visibility-copy">
                            <strong>
                              {editing.publishedAt
                                ? tr("Published on schedule")
                                : tr("Private draft")}
                            </strong>
                            <p className="small muted">
                              {editing.publishedAt
                                ? tr(
                                    "Saved changes update this public fixture immediately.",
                                  )
                                : tr("Changes are private until publication.")}
                            </p>
                          </div>
                          <ConfirmMutation
                            label={
                              editing.publishedAt
                                ? tr("Unpublish fixture")
                                : tr("Publish fixture")
                            }
                            title={
                              editing.publishedAt
                                ? tr("Withdraw fixture publication?")
                                : tr("Publish fixture schedule?")
                            }
                            description={tr(
                              "This controls fixture visibility. Scores still require a separately approved and published result.",
                            )}
                            url={`/api/admin/tournaments/${slug}/matches`}
                            payload={{
                              action: "publish",
                              fixtureId: editing.id,
                              expectedVersion: editing.version,
                              published: !editing.publishedAt,
                              confirmed: true,
                            }}
                            onSuccess={() => {
                              editor.current?.close();
                              setEditing(null);
                            }}
                          />
                        </div>
                      </StaffReadOnlyContext>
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
                        <ConfirmMutation
                          label={tr("Delete fixture")}
                          className="secondary destructive-action"
                          title={tr("Delete fixture {label}?", {
                            label: editing.label,
                          })}
                          description={tr(
                            "Delete an incorrect, unused setup fixture and its referee assignments. Match records, results and bracket dependencies cannot be deleted. This is separate from cancelling a match.",
                          )}
                          disabled={Boolean(editing.publishedAt)}
                          url={`/api/admin/tournaments/${slug}/matches`}
                          payload={{
                            action: "delete",
                            fixtureId: editing.id,
                            expectedVersion: editing.version,
                            expectedAssignmentRevision:
                              editing.assignmentRevision,
                            confirmed: true,
                          }}
                          onSuccess={() => {
                            editor.current?.close();
                            setEditing(null);
                            setNotice(tr("Fixture deleted."));
                            requestAnimationFrame(() =>
                              createButton.current?.focus(),
                            );
                          }}
                        >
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
                        </ConfirmMutation>
                        <ForceFixtureDelete
                          key={editing.id}
                          slug={slug}
                          fixtureId={editing.id}
                          onDeleted={() => {
                            editor.current?.close();
                            setEditing(null);
                            setNotice(tr("Fixture deleted."));
                            requestAnimationFrame(() =>
                              createButton.current?.focus(),
                            );
                          }}
                        />
                      </div>
                    </div>
                  ) : null
                }
              />
            )}
          </dialog>
        </>
      )}
    </div>
  );
}
