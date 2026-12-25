"use client";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
} from "react";
import Link from "next/link";
import { useAppTranslations } from "@/i18n/shared";
import { formatTimeZoneLabel } from "@/lib/edition-time";
import { countAvailableAt, findBestOverlapSlots } from "@/lib/schedule-overlap";
import type { ScheduleWorkspace } from "@/lib/schedule-reads";
import type { ScheduleStatus } from "@/lib/schedule-model";
import { activeSchedule, maxScheduleProposalTimes } from "@/lib/schedule-model";
import { ConfirmMutation } from "./confirm-mutation";
import { ScheduleAvailabilityTable } from "./schedule-availability-table";
import { ZonedDateInput } from "./zoned-date-input";
import "./schedule.css";

function Mutation(props: ComponentProps<typeof ConfirmMutation>) {
  const [requestKey] = useState(() => crypto.randomUUID());
  return (
    <ConfirmMutation
      loadingFeedback="button"
      {...props}
      payload={{ ...props.payload, requestKey }}
    />
  );
}

function statusLabel(
  status: ScheduleStatus,
  tr: ReturnType<typeof useAppTranslations>,
) {
  switch (status) {
    case "waiting":
      return tr("Awaiting other captain");
    case "pending":
      return tr("Awaiting staff review");
    case "approved":
      return tr("Approved");
    case "rejected":
      return tr("Rejected");
    case "withdrawn":
      return tr("Withdrawn");
    case "expired":
      return tr("Expired");
  }
}

function discordStatusTone(
  status: "cancelled" | "pending" | "sending" | "sent" | "attention",
  failure?: string | null,
): string {
  switch (status) {
    case "sent":
      return "approved";
    case "pending":
    case "sending":
      return "pending";
    case "cancelled":
      return "withdrawn";
    case "attention":
      return failure === "uncertain" ? "waiting" : "rejected";
  }
}

function formatScheduleDelta(
  officialIso: string | null,
  proposedIso: string | null,
  tr: ReturnType<typeof useAppTranslations>,
): { text: string; direction: "later" | "earlier" } | null {
  if (!officialIso || !proposedIso) return null;
  const officialMs = Date.parse(officialIso);
  const proposedMs = Date.parse(proposedIso);
  if (!Number.isFinite(officialMs) || !Number.isFinite(proposedMs)) return null;
  const diffMinutes = Math.round((proposedMs - officialMs) / 60_000);
  if (diffMinutes === 0) return null;
  const direction = diffMinutes > 0 ? "later" : "earlier";
  const sign = diffMinutes > 0 ? "+" : "−";
  const abs = Math.abs(diffMinutes);
  const days = Math.floor(abs / 1440);
  const hours = Math.floor((abs % 1440) / 60);
  const minutes = abs % 60;
  if (days > 0 && hours > 0) {
    return {
      direction,
      text: tr("{sign}{days}d {hours}h", { sign, days, hours }),
    };
  }
  if (days > 0) {
    return { direction, text: tr("{sign}{days}d", { sign, days }) };
  }
  if (hours > 0 && minutes > 0) {
    return {
      direction,
      text: tr("{sign}{hours}h {minutes}m", { sign, hours, minutes }),
    };
  }
  if (hours > 0) {
    return { direction, text: tr("{sign}{hours}h", { sign, hours }) };
  }
  return { direction, text: tr("{sign}{minutes}m", { sign, minutes }) };
}

function receiveSchedule(data: ScheduleWorkspace) {
  const serverNow = data.serverNow ?? Date.now();
  // Advance the server's timestamp using elapsed time on this device.
  const receivedAt = performance.now();
  return {
    data,
    serverNow,
    now: () => serverNow + (performance.now() - receivedAt),
  };
}

function statusPriority(
  requests: ScheduleWorkspace["requests"] | undefined,
): number {
  if (!requests?.length) return 99;
  if (requests.some((r) => r.status === "pending")) return 0;
  if (requests.some((r) => r.status === "waiting")) return 1;
  return 2;
}

function latestRequestTime(
  requests: ScheduleWorkspace["requests"] | undefined,
): number {
  if (!requests?.length) return 0;
  return Math.max(...requests.map((r) => Date.parse(r.updatedAt) || 0));
}

export function filterScheduleFixtures(
  fixtures: ScheduleWorkspace["fixtures"],
  requestsByFixture: Map<string | null, ScheduleWorkspace["requests"]>,
  { review, round, status }: { review: boolean; round: string; status: string },
) {
  const pool = review
    ? fixtures.filter((f) => (requestsByFixture.get(f.id)?.length ?? 0) > 0)
    : fixtures;
  const filtered = pool.filter(
    (f) =>
      (!round || f.roundId === round) &&
      (status === "all" ||
        requestsByFixture.get(f.id)?.some((r) => r.status === status)),
  );
  if (!review) return filtered;
  return [...filtered].sort((a, b) => {
    const reqA = requestsByFixture.get(a.id);
    const reqB = requestsByFixture.get(b.id);
    return (
      statusPriority(reqA) - statusPriority(reqB) ||
      latestRequestTime(reqB) - latestRequestTime(reqA)
    );
  });
}

function FixtureEditor({
  slug,
  workspace,
  f,
  requests,
  reload,
  review,
}: {
  slug: string;
  workspace: ReturnType<typeof receiveSchedule>;
  f: ScheduleWorkspace["fixtures"][number];
  requests: ScheduleWorkspace["requests"];
  reload: () => Promise<void>;
  review: boolean;
}) {
  const tr = useAppTranslations();
  const { data, serverNow, now } = workspace;
  const [drafts, setDrafts] = useState<
    { id: number; value: string | null; valid: boolean }[]
  >([{ id: 0, value: null, valid: false }]);
  const nextDraftId = useRef(1);
  const [chosen, setChosen] = useState("");
  const [note, setNote] = useState("");
  const request = requests.findLast((r) => activeSchedule(r.status));
  const canReview =
    f.eligible && request?.status === "pending" && request.canReview;
  const proposedTimes = request?.proposedTimes ?? [];
  const availableTimes = request?.availableProposedTimes ?? [];
  const acceptTime =
    proposedTimes.length === 1
      ? availableTimes[0]
      : availableTimes.includes(chosen)
        ? chosen
        : undefined;
  const proposalTimes = drafts.flatMap(({ valid, value }) =>
    valid && value ? [value] : [],
  );
  const distinct =
    new Set(proposalTimes.map(Date.parse)).size === proposalTimes.length;
  const url = `/api/tournaments/${slug}/schedule/requests`;
  const base = { fixtureId: f.id, expectedFixtureVersion: f.version };
  const time = (value: string) =>
    new Intl.DateTimeFormat(tr.locale, {
      timeZone: f.timeZone,
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(value));
  const shortChipTime = (value: string) =>
    new Intl.DateTimeFormat(tr.locale, {
      timeZone: f.timeZone,
      month: "numeric",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .format(new Date(value))
      // Server and browser ICU versions use different date/time spaces in zh-Hant.
      .replace(/\s/g, " ");
  const canCaptain = data.captain && f.participant;
  const canPropose =
    f.eligible && canCaptain && (!request || request.status === "waiting");
  const canAccept =
    f.eligible &&
    canCaptain &&
    request?.status === "waiting" &&
    request.proposerId !== data.actorId;

  function editDraft(id: number, patch: Partial<(typeof drafts)[number]>) {
    setDrafts((rows) => {
      const row = rows.find((candidate) => candidate.id === id);
      if (!row) return rows;
      const next = { ...row, ...patch };
      return next.value === row.value && next.valid === row.valid
        ? rows
        : rows.map((candidate) => (candidate.id === id ? next : candidate));
    });
  }

  function addDraft(value: string | null = null) {
    const id = nextDraftId.current++;
    setDrafts((rows) =>
      rows.length < maxScheduleProposalTimes
        ? [...rows, { id, value, valid: value !== null }]
        : rows,
    );
  }

  function handleSelectSlot(start: string) {
    const targetMs = Date.parse(start);
    const existing = drafts.find(
      ({ value, valid }) => valid && value && Date.parse(value) === targetMs,
    );
    if (existing) {
      if (drafts.length > 1) {
        setDrafts((rows) => rows.filter((row) => row.id !== existing.id));
      }
      return;
    }
    const empty = drafts.find(({ valid }) => !valid);
    if (empty) editDraft(empty.id, { value: start, valid: true });
    else addDraft(start);
  }

  const timetable = useMemo(
    () => (f.participant ? (data.timetable ?? []) : []),
    [data.timetable, f.participant],
  );
  const reported = timetable.filter((person) => person.intervals.length).length;
  const [expiredThrough, setExpiredThrough] = useState(0);
  const cutoff = Math.max(serverNow, expiredThrough);
  const bestOverlaps = useMemo(
    () =>
      canPropose && timetable.length > 0
        ? findBestOverlapSlots(timetable, f.timeZone, f.scheduledAt, 3, cutoff)
        : [],
    [canPropose, timetable, f.timeZone, f.scheduledAt, cutoff],
  );
  const nextOverlapStart = bestOverlaps[0]?.start;
  useEffect(() => {
    if (!nextOverlapStart) return;
    const start = Date.parse(nextOverlapStart);
    let timer: number;
    const expire = () => {
      const current = now();
      if (current >= start) setExpiredThrough(current);
      else
        timer = window.setTimeout(
          expire,
          Math.min(start - current, 2_147_483_647),
        );
    };
    expire();
    return () => window.clearTimeout(timer);
  }, [nextOverlapStart, now]);
  const activeProposedMarkers = proposalTimes.length
    ? [...new Set(proposalTimes)]
    : request?.status === "pending"
      ? [request.proposedAt]
      : proposedTimes;

  const proposalHeading = useId();
  const choiceName = useId();
  const availabilityHeading = useId();
  const officialZone = formatTimeZoneLabel(f.timeZone, f.scheduledAt);
  const sharedZone =
    review &&
    request &&
    (request.status === "waiting" ? proposedTimes : [request.proposedAt]).every(
      (value) => formatTimeZoneLabel(f.timeZone, value) === officialZone,
    );
  const proposedTime = (value: string) => (
    <>
      <time dateTime={value}>{time(value)}</time>
      {review && !sharedZone && (
        <span className="muted small schedule-time-zone">
          {formatTimeZoneLabel(f.timeZone, value)}
        </span>
      )}
    </>
  );

  const action = (action: string, label: string, description?: string) => (
    <Mutation
      key={JSON.stringify([
        action,
        request?.version,
        f.version,
        note,
        acceptTime,
      ])}
      label={label}
      confirmLabel={label}
      className={
        action === "approve" && review
          ? "primary schedule-btn-approve"
          : action === "accept"
            ? "primary"
            : action === "reject" || action === "withdraw"
              ? "secondary schedule-btn-danger"
              : "secondary"
      }
      title={label}
      description={description}
      url={url}
      onSuccess={reload}
      disabled={action === "accept" && !acceptTime}
      payload={{
        ...base,
        action,
        requestId: request!.id,
        expectedVersion: request!.version,
        confirmed: true,
        ...(action === "reject" ? { decisionNote: note } : {}),
        ...(action === "accept" ? { proposedAt: acceptTime } : {}),
      }}
      canConfirm={
        action !== "reject" || request?.status !== "pending" || !!note.trim()
      }
    />
  );

  const officialStart = (
    <div className="schedule-official-start">
      <span className="muted small schedule-time-label">
        {tr("Official start")}
      </span>
      {f.scheduledAt ? (
        <time dateTime={f.scheduledAt}>{time(f.scheduledAt)}</time>
      ) : (
        <span className="schedule-time-tba">{tr("Match time TBA")}</span>
      )}
      {!sharedZone && (
        <span className="muted small schedule-time-zone">{officialZone}</span>
      )}
    </div>
  );

  const officialStartInline = (
    <div className="schedule-official-inline">
      <span className="muted">{tr("Official start")}</span>
      {f.scheduledAt ? (
        <time dateTime={f.scheduledAt}>{time(f.scheduledAt)}</time>
      ) : (
        <strong className="schedule-time-tba">{tr("Match time TBA")}</strong>
      )}
      {!sharedZone && (
        <span className="schedule-official-tz muted">{officialZone}</span>
      )}
    </div>
  );

  const latestRequest = request ?? requests.at(-1);
  const singleComparisonTarget =
    request && (request.status === "pending" || proposedTimes.length === 1)
      ? request.proposedAt
      : null;
  const timeDelta = formatScheduleDelta(
    f.scheduledAt,
    singleComparisonTarget,
    tr,
  );
  const acceptedActor =
    request?.status === "pending"
      ? request.history.findLast((e) => e.action === "accept")?.actor
      : null;
  const hasAssignedStaff =
    f.refereeNames.length > 0 || Boolean(f.streamerName);
  const showStepper = review
    ? Boolean(request)
    : f.eligible || Boolean(request);
  const stepStates: ("done" | "active" | "pending")[] = !request
    ? ["active", "pending", "pending"]
    : request.status === "waiting"
      ? ["done", "active", "pending"]
      : request.status === "pending"
        ? ["done", "done", "active"]
        : ["done", "done", "done"];

  return (
    <article
      className="schedule-editor panel"
      data-request-status={latestRequest?.status}
    >
      {review ? (
        <div className="schedule-review-card-head">
          <div className="schedule-card-topbar">
            <div className="schedule-eyebrow-row">
              <p className="schedule-eyebrow">
                {f.roundName} · {f.label}
              </p>
              {!request && latestRequest && (
                <span
                  className="schedule-history-status"
                  data-status={latestRequest.status}
                >
                  {statusLabel(latestRequest.status, tr)}
                </span>
              )}
            </div>
            {data.admin && (
              <Link
                className="button secondary schedule-details-btn"
                href={`/admin/tournaments/${slug}/matches/${f.id}`}
              >
                {tr("Match details")} {"↗"}
              </Link>
            )}
          </div>
          <div className="schedule-card-titlerow">
            <h2>
              {f.home} {tr("vs")} {f.away}
            </h2>
            {!request && officialStartInline}
          </div>
        </div>
      ) : (
        <div className="schedule-heading">
          <div className="schedule-heading-main">
            <p className="schedule-eyebrow">
              {f.roundName} · {f.label}
            </p>
            <h2>
              {f.home} {tr("vs")} {f.away}
            </h2>
          </div>
          {officialStart}
        </div>
      )}

      {showStepper && (
        <ol className="schedule-stepper" aria-label={tr("Reschedule progress")}>
          <li data-state={stepStates[0]}>
            <span className="schedule-step-num" aria-hidden="true">
              {stepStates[0] === "done" ? "✓" : "1"}
            </span>
            <span>{tr("Propose a new start")}</span>
          </li>
          <li data-state={stepStates[1]}>
            <span className="schedule-step-num" aria-hidden="true">
              {stepStates[1] === "done" ? "✓" : "2"}
            </span>
            <span>
              {stepStates[1] === "done"
                ? tr("Captain agreed")
                : tr("Awaiting other captain")}
            </span>
          </li>
          <li data-state={stepStates[2]}>
            <span className="schedule-step-num" aria-hidden="true">
              {stepStates[2] === "done" ? "✓" : "3"}
            </span>
            <span>
              {stepStates[2] === "done"
                ? tr("Staff approved")
                : tr("Awaiting staff review")}
            </span>
          </li>
        </ol>
      )}

      {!!f.sameStart.length && (
        <p className="notice schedule-alert" data-tone="warn">
          {tr("Same start time as: {value0}", {
            value0: f.sameStart.join(", "),
          })}
        </p>
      )}
      {!f.eligible && (
        <p className="notice schedule-alert" data-tone="lock">
          {tr("This fixture is no longer available for rescheduling.")}
        </p>
      )}
      {!request &&
        latestRequest?.status === "rejected" &&
        latestRequest.decisionNote && (
          <div className="schedule-resolved-note">
            <span className="schedule-resolved-note-label">
              {tr("Decision note")}
            </span>
            <p>{latestRequest.decisionNote}</p>
          </div>
        )}

      {request && (
        <section className="schedule-proposal-box" data-status={request.status}>
          <div className="schedule-request-meta">
            <span
              className="badge schedule-status-pill"
              data-status={request.status}
            >
              {statusLabel(request.status, tr)}
            </span>
            <span className="muted small schedule-proposer-meta">
              {tr("Proposed by {value0}", { value0: request.proposerName })}
              {acceptedActor ? ` · ${tr("Captain agreed")}: ${acceptedActor}` : ""}
            </span>
            {sharedZone && (
              <span className="muted small schedule-meta-zone">
                {officialZone}
              </span>
            )}
          </div>
          <div className={review ? "schedule-review-times" : undefined}>
            {review && officialStart}
            {review && (
              <div className="schedule-review-bridge">
                {timeDelta && (
                  <span
                    className="schedule-delta-pill"
                    data-direction={timeDelta.direction}
                  >
                    {timeDelta.text}
                  </span>
                )}
                <span className="schedule-review-arrow" aria-hidden="true">
                  →
                </span>
              </div>
            )}
            <div className="schedule-request-proposed">
              {request.status === "waiting" && proposedTimes.length > 1 ? (
                canAccept ? (
                  <fieldset className="schedule-time-choices">
                    <legend>{tr("Choose a proposed time")}</legend>
                    <div className="schedule-choice-grid">
                      {proposedTimes.map((value, idx) => {
                        const isAvailable = availableTimes.includes(value);
                        const teamCount = countAvailableAt(timetable, value);
                        return (
                          <label
                            key={value}
                            className="schedule-choice-card"
                            data-selected={chosen === value}
                            data-expired={!isAvailable}
                          >
                            <input
                              type="radio"
                              name={choiceName}
                              checked={chosen === value}
                              disabled={!isAvailable}
                              onChange={() => setChosen(value)}
                            />
                            <span
                              className="schedule-choice-index"
                              aria-hidden="true"
                            >
                              {idx + 1}
                            </span>
                            <span className="schedule-choice-body">
                              <span className="schedule-choice-time">
                                {proposedTime(value)}
                              </span>
                            </span>
                            {!isAvailable ? (
                              <span
                                className="schedule-history-status"
                                data-status="expired"
                              >
                                {tr("Expired")}
                              </span>
                            ) : (
                              teamCount && (
                                <span className="schedule-avail-pill">
                                  {tr("{value0}/{value1} available", {
                                    value0: teamCount.available,
                                    value1: teamCount.total,
                                  })}
                                </span>
                              )
                            )}
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>
                ) : (
                  <>
                    <span className="muted small schedule-time-label">
                      {tr("Proposed times")}
                    </span>
                    <ul className="schedule-time-list">
                      {proposedTimes.map((value, idx) => {
                        const isAvailable = availableTimes.includes(value);
                        const teamCount = countAvailableAt(timetable, value);
                        return (
                          <li
                            key={value}
                            data-expired={!isAvailable || undefined}
                          >
                            <span
                              className="schedule-choice-index"
                              aria-hidden="true"
                            >
                              {idx + 1}
                            </span>
                            <span className="schedule-time-list-val">
                              {proposedTime(value)}
                            </span>
                            {!isAvailable ? (
                              <span
                                className="schedule-history-status"
                                data-status="expired"
                              >
                                {tr("Expired")}
                              </span>
                            ) : (
                              teamCount && (
                                <span className="schedule-avail-pill">
                                  {tr("{value0}/{value1} available", {
                                    value0: teamCount.available,
                                    value1: teamCount.total,
                                  })}
                                </span>
                              )
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </>
                )
              ) : (
                <div className="schedule-single-proposal">
                  <span className="muted small schedule-time-label">
                    {tr("Proposed start")}
                  </span>
                  <div className="schedule-proposed-value-row">
                    {proposedTime(request.proposedAt)}
                    {!review &&
                      timetable.length > 0 &&
                      (() => {
                        const teamCount = countAvailableAt(
                          timetable,
                          request.proposedAt,
                        );
                        return teamCount ? (
                          <span className="schedule-avail-pill">
                            {tr("{value0}/{value1} available", {
                              value0: teamCount.available,
                              value1: teamCount.total,
                            })}
                          </span>
                        ) : null;
                      })()}
                  </div>
                </div>
              )}
            </div>
          </div>
          {review &&
            data.admin &&
            f.eligible &&
            request.status === "waiting" && (
              <div className="schedule-discord-bar">
                <div className="actions schedule-discord-row">
                  <Mutation
                    key={request.discordDelivery?.updatedAt ?? request.id}
                    className={
                      request.discordDelivery?.status === "attention" &&
                      request.discordDelivery.failure !== "uncertain"
                        ? "secondary schedule-btn-danger"
                        : "secondary"
                    }
                    label={tr("Push to Discord")}
                    title={tr("Push to Discord")}
                    description={tr(
                      "Send this proposal to the captains’ Discord channel again?",
                    )}
                    requireConfirmation={
                      request.discordDelivery?.status === "sent" ||
                      request.discordDelivery?.failure === "uncertain"
                    }
                    disabled={
                      request.discordDelivery?.status === "pending" ||
                      request.discordDelivery?.status === "sending"
                    }
                    url={url}
                    payload={{
                      ...base,
                      action: "notify_discord",
                      requestId: request.id,
                      expectedVersion: request.version,
                      confirmed: true,
                    }}
                    onSuccess={reload}
                  />
                  {request.discordDelivery && (
                    <span
                      className="schedule-status-pill"
                      data-status={discordStatusTone(
                        request.discordDelivery.status,
                        request.discordDelivery.failure,
                      )}
                      role="status"
                    >
                      {tr("Discord delivery: {status}", {
                        status: tr(
                          `discord_delivery_${request.discordDelivery.status}`,
                        ),
                      })}
                    </span>
                  )}
                </div>
                {request.discordDelivery?.failure && (
                  <p
                    className="schedule-discord-failure"
                    data-tone={
                      request.discordDelivery.failure === "uncertain"
                        ? "warn"
                        : "danger"
                    }
                  >
                    {tr(`discord_failure_${request.discordDelivery.failure}`)}
                  </p>
                )}
              </div>
            )}
          <div className="actions">
            {canAccept && (
              <>
                {action("accept", tr("Agree and submit to staff"))}
                {action("reject", tr("Decline proposal"))}
              </>
            )}
            {f.eligible &&
              canCaptain &&
              (request.status === "pending" ||
                request.proposerId === data.actorId) &&
              action("withdraw", tr("Withdraw agreement"))}
          </div>
          {canReview && (
            <div className="schedule-review-form">
              <div className="schedule-decision-summary">
                <span>
                  <span className="muted small">{tr("Official start")}</span>
                  <strong>{time(request.basis.scheduledAt)}</strong>
                </span>
                <span className="schedule-decision-arrow" aria-hidden="true">
                  →
                </span>
                <span>
                  <span className="muted small">{tr("Proposed start")}</span>
                  <strong>{time(request.proposedAt)}</strong>
                </span>
              </div>
              <label className="field">
                <span className="schedule-decision-head">
                  <span>{tr("Decision note")}</span>
                  <span className="schedule-decision-hint">
                    {tr("Required when rejecting; optional when approving.")}
                  </span>
                </span>
                <textarea
                  rows={2}
                  value={note}
                  maxLength={1000}
                  onChange={(e) => setNote(e.target.value)}
                />
              </label>
              <div className="schedule-form-actions">
                {action("reject", tr("Reject schedule change"))}
                {action(
                  "approve",
                  tr("Approve schedule change"),
                  tr("Change the official start from {value0} to {value1}.", {
                    value0: time(request.basis.scheduledAt),
                    value1: time(request.proposedAt),
                  }),
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {canPropose && (
        <section
          className="schedule-proposal-form"
          aria-labelledby={proposalHeading}
        >
          <div className="schedule-composer-head">
            <h3 id={proposalHeading}>{tr("Propose a new start")}</h3>
            <div className="schedule-composer-meta">
              <span className="schedule-composer-zone muted small">
                {officialZone}
              </span>
              <span className="schedule-slot-counter muted small">
                {drafts.length} / {maxScheduleProposalTimes}
              </span>
            </div>
          </div>

          {bestOverlaps.length > 0 && (
            <div className="schedule-overlap-picks">
              <span className="schedule-overlap-label">
                {tr("Best team overlap")}
              </span>
              <div className="schedule-overlap-chips">
                {bestOverlaps.map((slot) => {
                  const selected = proposalTimes.some(
                    (value) => Date.parse(value) === Date.parse(slot.start),
                  );
                  return (
                    <button
                      key={slot.start}
                      type="button"
                      className="secondary schedule-overlap-chip"
                      aria-pressed={selected}
                      onClick={() => {
                        const current = now();
                        if (Date.parse(slot.start) <= current)
                          setExpiredThrough(current);
                        else handleSelectSlot(slot.start);
                      }}
                    >
                      <span>{shortChipTime(slot.start)}</span>
                      <span className="schedule-chip-count">
                        {slot.available}/{slot.total}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="schedule-time-drafts">
            {drafts.map(({ id, value, valid }, index) => {
              const teamCount =
                valid && value && timetable.length > 0
                  ? countAvailableAt(timetable, value)
                  : null;
              return (
                <div key={id} className="schedule-draft-row">
                  <span className="schedule-draft-index" aria-hidden="true">
                    {index + 1}
                  </span>
                  <ZonedDateInput
                    hideEmptyError
                    label={
                      index === 0
                        ? tr("Proposed start")
                        : tr("Proposed time {value0}", { value0: index + 1 })
                    }
                    value={value}
                    timeZone={f.timeZone}
                    offsetReference={f.scheduledAt}
                    sharedTimeZoneLabel={officialZone}
                    onChange={(next) => editDraft(id, { value: next })}
                    onValidityChange={(nextValid) =>
                      editDraft(id, { valid: nextValid })
                    }
                    trailingAction={
                      (teamCount || drafts.length > 1) && (
                        <div className="schedule-draft-actions">
                          {teamCount && (
                            <span
                              className="schedule-avail-pill schedule-draft-availability"
                              data-available={teamCount.available > 0}
                            >
                              {tr("Team {value0}/{value1} available", {
                                value0: teamCount.available,
                                value1: teamCount.total,
                              })}
                            </span>
                          )}
                          {drafts.length > 1 && (
                            <button
                              type="button"
                              className="secondary schedule-draft-remove"
                              aria-label={tr("Remove proposed time {value0}", {
                                value0: index + 1,
                              })}
                              onClick={() =>
                                setDrafts((rows) =>
                                  rows.filter((row) => row.id !== id),
                                )
                              }
                            >
                              <span aria-hidden="true">×</span>
                            </button>
                          )}
                        </div>
                      )
                    }
                  />
                </div>
              );
            })}
          </div>
          {!distinct && (
            <p className="error-text small" role="alert">
              {tr("Choose distinct proposed times.")}
            </p>
          )}
          <div className="schedule-form-actions">
            <button
              type="button"
              className="secondary schedule-add-btn"
              disabled={drafts.length >= maxScheduleProposalTimes}
              onClick={() => addDraft()}
            >
              {tr("Add proposed time")}
            </button>
            <Mutation
              className="primary"
              key={JSON.stringify([proposalTimes, request?.version, f.version])}
              label={tr("Send time proposal")}
              title={tr("Send time proposal")}
              description={tr(
                "The official start stays unchanged until both captains agree and staff approves.",
              )}
              url={url}
              onSuccess={reload}
              disabled={!distinct || proposalTimes.length !== drafts.length}
              payload={{
                ...base,
                action: "propose",
                requestId: request?.id ?? null,
                expectedVersion: request?.version ?? 0,
                proposedTimes: proposalTimes,
                confirmed: true,
              }}
            />
          </div>
        </section>
      )}

      {timetable.length > 0 && (
        <section
          className="schedule-team-availability"
          aria-labelledby={availabilityHeading}
        >
          <div className="schedule-availability-heading">
            <div className="schedule-availability-title">
              <h3 id={availabilityHeading}>
                {canCaptain ? tr("Team availability") : tr("My availability")}
              </h3>
              {canCaptain && (
                <div className="schedule-availability-progress">
                  <span className="muted small" aria-hidden="true">
                    {tr("{value0} / {value1} reported", {
                      value0: reported,
                      value1: timetable.length,
                    })}
                  </span>
                  <progress
                    aria-label={tr(
                      "{value0} of {value1} players submitted availability",
                      { value0: reported, value1: timetable.length },
                    )}
                    value={reported}
                    max={timetable.length}
                  />
                </div>
              )}
            </div>
            <Link
              className="text-link"
              href={`/tournaments/${slug}/player/availability`}
            >
              {tr("Season timetable")}
            </Link>
          </div>
          <ScheduleAvailabilityTable
            members={timetable}
            actorId={data.actorId}
            timeZone={f.timeZone}
            scheduledAt={f.scheduledAt}
            proposedTimes={activeProposedMarkers}
            onSelectSlot={canPropose ? handleSelectSlot : undefined}
          />
        </section>
      )}

      {data.admin && (
        <div
          className="schedule-staffing"
          data-assigned={hasAssignedStaff || undefined}
        >
          <dl>
            <div data-empty={!f.refereeNames.length || undefined}>
              <dt>{tr("Referees")}</dt>
              <dd>{f.refereeNames.join(", ") || "—"}</dd>
            </div>
            <div data-empty={!f.streamerName || undefined}>
              <dt>{tr("Streamer")}</dt>
              <dd>{f.streamerName ?? "—"}</dd>
            </div>
          </dl>
          <p
            className={
              hasAssignedStaff
                ? "schedule-staffing-warn"
                : "muted small schedule-staffing-note"
            }
          >
            {tr(
              "Referee and streaming bookings must be reconfirmed after a schedule change.",
            )}
          </p>
          {!review && (
            <a
              className="text-link"
              href={`/admin/tournaments/${slug}/matches/${f.id}`}
            >
              {tr("Match details")}
            </a>
          )}
        </div>
      )}

      {requests.length > 0 && (
        <section className="schedule-request-history">
          <h3>{tr("Request history")}</h3>
          {requests.toReversed().map((r) => (
            <details key={r.id}>
              <summary>
                <span
                  className="schedule-history-status"
                  data-status={r.status}
                >
                  {statusLabel(r.status, tr)}
                </span>
                <span className="schedule-history-times">
                  {r.history.some((e) => e.action === "accept")
                    ? time(r.proposedAt)
                    : r.proposedTimes.map(time).join(" · ")}
                </span>
                <span className="schedule-history-proposer muted small">
                  {tr("Proposed by {value0}", { value0: r.proposerName })}
                </span>
                <svg
                  className="schedule-history-chevron"
                  width="16"
                  height="16"
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="m4 6 4 4 4-4" />
                </svg>
              </summary>
              <div className="schedule-history-body">
                <p className="muted small">
                  {tr("Official start")}: {time(r.basis.scheduledAt)}
                </p>
                {r.decisionNote && (
                  <p className="schedule-history-note">{r.decisionNote}</p>
                )}
                <ol className="schedule-history-timeline">
                  {r.history.map((e) => (
                    <li key={e.id} data-action={e.action}>
                      <span className="schedule-history-action">
                        {e.action === "propose"
                          ? tr("Time proposed")
                          : e.action === "accept"
                            ? tr("Captain agreed")
                            : e.action === "approve"
                              ? tr("Staff approved")
                              : e.action === "withdraw"
                                ? tr("Withdrawn")
                                : e.action === "expired"
                                  ? tr("Expired")
                                  : tr("Rejected")}
                      </span>
                      <span className="muted small">
                        {" · "}
                        {e.actor ??
                          (e.action === "expired" ? tr("System") : tr("Staff"))}
                        {" · "}
                        {time(e.at)}
                        {e.proposedTimes.length
                          ? ` · ${e.proposedTimes.map(time).join(" · ")}`
                          : e.proposedAt
                            ? ` · ${time(e.proposedAt)}`
                            : ""}
                      </span>
                    </li>
                  ))}
                </ol>
              </div>
            </details>
          ))}
        </section>
      )}
    </article>
  );
}

export function ScheduleManager({
  slug,
  data: initial,
  initialFixtureId,
  review = false,
}: {
  slug: string;
  data: ScheduleWorkspace;
  initialFixtureId?: string;
  review?: boolean;
}) {
  const tr = useAppTranslations();
  const [workspace, setWorkspace] = useState(() => receiveSchedule(initial));
  const matchRequestsHintId = useId();
  const { data } = workspace;
  const [error, setError] = useState("");
  const linkedFixture = initial.fixtures.find(
    (fixture) => fixture.id === initialFixtureId,
  );
  const [selected, setSelected] = useState(
    linkedFixture?.id ??
      initial.fixtures.find((fixture) => fixture.eligible)?.id ??
      initial.fixtures[0]?.id ??
      "",
  );
  const [status, setStatus] = useState(
    review && !linkedFixture ? "pending" : "all",
  );
  const [round, setRound] = useState("");
  const reloadSequence = useRef(0);
  useEffect(
    () => () => {
      reloadSequence.current += 1;
    },
    [slug],
  );

  async function reload() {
    const sequence = ++reloadSequence.current;
    try {
      const response = await fetch(
        `/api/tournaments/${slug}/schedule/requests`,
        {
          cache: "no-store",
        },
      );
      if (!response.ok) throw new Error("Schedule reload failed.");
      const next: ScheduleWorkspace = await response.json();
      // The manual button and post-mutation reload share the same ordering.
      if (sequence !== reloadSequence.current) return;
      setWorkspace(receiveSchedule(next));
      setError("");
    } catch {
      if (sequence === reloadSequence.current)
        setError(tr("Reload failed. Refresh before continuing."));
    }
  }

  const requestsByFixture = Map.groupBy(data.requests, (r) => r.fixtureId);
  const requestFixtures = review
    ? data.fixtures.filter(
        (f) => (requestsByFixture.get(f.id)?.length ?? 0) > 0,
      )
    : data.fixtures;
  const listed = filterScheduleFixtures(data.fixtures, requestsByFixture, {
    review,
    round,
    status,
  });
  const f = listed.find((f) => f.id === selected) ?? listed[0];
  const visibleFixtures = review ? listed : f ? [f] : [];
  const matchRequestHints = new Map<string, string>();
  if (data.captain && !review) {
    const teamMatches = new Set(
      listed
        .filter((match) => match.participant && match.eligible)
        .map((match) => match.id),
    );
    for (const request of data.requests) {
      if (
        !request.fixtureId ||
        !teamMatches.has(request.fixtureId) ||
        !activeSchedule(request.status)
      )
        continue;
      const hint =
        request.status === "waiting" && request.proposerId !== data.actorId
          ? tr("Awaiting your response")
          : statusLabel(request.status, tr);
      matchRequestHints.set(request.fixtureId, hint);
    }
  }
  const allDeletedRequests =
    data.admin && (!review || !round)
      ? (requestsByFixture.get(null) ?? [])
      : [];
  const deletedRequests = allDeletedRequests.filter(
    (r) => status === "all" || r.status === status,
  );
  const countMatchesWithStatus = (target: ScheduleStatus | "all") => {
    const fixtureCount = requestFixtures.filter(
      (item) =>
        (!round || item.roundId === round) &&
        (target === "all" ||
          requestsByFixture.get(item.id)?.some((r) => r.status === target)),
    ).length;
    const deletedCount = allDeletedRequests.filter(
      (r) => target === "all" || r.status === target,
    ).length;
    return fixtureCount + deletedCount;
  };
  const totalWithRequests = countMatchesWithStatus("all");
  const reviewSummaryTiles = review
    ? ([
        {
          value: "pending" as const,
          label: tr("Awaiting staff review"),
          count: countMatchesWithStatus("pending"),
          tone: "pending",
        },
        {
          value: "waiting" as const,
          label: tr("Awaiting other captain"),
          count: countMatchesWithStatus("waiting"),
          tone: "waiting",
        },
        {
          value: "approved" as const,
          label: tr("Approved"),
          count: countMatchesWithStatus("approved"),
          tone: "approved",
        },
        {
          value: "all" as const,
          label: tr("All requests"),
          count: totalWithRequests,
          tone: "all",
        },
      ] as const)
    : [];
  const roundOptions = [
    ...new Map(
      requestFixtures.map((fixture) => [fixture.roundId, fixture.roundName]),
    ).entries(),
  ];

  return (
    <div className={review ? "schedule-tool schedule-review" : "schedule-tool"}>
      {review && (
        <div
          className="schedule-review-summary"
          role="group"
          aria-label={tr("Request queue summary")}
        >
          {reviewSummaryTiles.map((tile) => (
            <button
              key={tile.value}
              type="button"
              className="secondary schedule-summary-tile"
              data-tone={tile.tone}
              data-nonzero={tile.count > 0 || undefined}
              aria-pressed={status === tile.value}
              onClick={() => setStatus(tile.value)}
            >
              <span className="schedule-summary-top">
                <span className="schedule-summary-label">{tile.label}</span>
                <span className="schedule-summary-dot" aria-hidden="true" />
              </span>
              <strong className="schedule-summary-count">{tile.count}</strong>
            </button>
          ))}
        </div>
      )}

      <div className="schedule-toolbar">
        <div className="actions schedule-filters">
          <label className="field">
            <span>{tr("Round")}</span>
            <select
              aria-label={tr("Round")}
              value={round}
              onChange={(e) => setRound(e.target.value)}
            >
              <option value="">{tr("All rounds")}</option>
              {roundOptions.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>{tr("Request status")}</span>
            <select
              aria-label={tr("Request status")}
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="all">{tr("All requests")}</option>
              {(
                [
                  "waiting",
                  "pending",
                  "approved",
                  "rejected",
                  "withdrawn",
                  "expired",
                ] as const
              ).map((s) => (
                <option key={s} value={s}>
                  {statusLabel(s, tr)}
                </option>
              ))}
            </select>
          </label>
          {!review && (
            <label className="field schedule-match-filter">
              <span className="schedule-match-label">
                {tr("Match")}
                {matchRequestHints.size > 0 && (
                  <span
                    className="schedule-match-hint"
                    id={matchRequestsHintId}
                  >
                    {tr("Active reschedule requests")}
                  </span>
                )}
              </span>
              <select
                aria-label={tr("Match")}
                aria-describedby={
                  matchRequestHints.size > 0 ? matchRequestsHintId : undefined
                }
                value={f?.id ?? ""}
                onChange={(e) => setSelected(e.target.value)}
              >
                {listed.map((f) => (
                  <option key={f.id} value={f.id}>
                    {matchRequestHints.has(f.id) &&
                      `${matchRequestHints.get(f.id)} · `}
                    {f.label} · {f.home} vs {f.away}
                  </option>
                ))}
              </select>
            </label>
          )}
          {review ? (
            <div className="schedule-toolbar-meta">
              <span className="schedule-result-count muted small">
                {tr(
                  "{count, plural, one {# match shown} other {# matches shown}}",
                  {
                    count: visibleFixtures.length + deletedRequests.length,
                  },
                )}
              </span>
              <button
                type="button"
                className="secondary schedule-reload-btn"
                onClick={() => void reload()}
              >
                {tr("Reload schedule")}
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="secondary schedule-reload-btn"
              onClick={() => void reload()}
            >
              {tr("Reload schedule")}
            </button>
          )}
        </div>
      </div>

      {error && <p role="alert">{error}</p>}

      {visibleFixtures.map((fixture) => {
        const requests = requestsByFixture.get(fixture.id) ?? [];
        return (
          <FixtureEditor
            key={JSON.stringify([
              fixture,
              requests.map((r) => [r.id, r.version, r.status]),
            ])}
            slug={slug}
            workspace={workspace}
            f={fixture}
            requests={requests}
            reload={reload}
            review={review}
          />
        );
      })}
      {visibleFixtures.length === 0 && deletedRequests.length === 0 && (
        <div className="schedule-empty-card">
          <p className="schedule-empty-title">
            {tr("No matching schedule requests.")}
          </p>
          {review && (
            <p className="muted small schedule-empty-hint">
              {totalWithRequests > 0
                ? tr(
                    "Switch the status filter to view other schedule requests.",
                  )
                : tr(
                    "Matches without schedule requests are not shown in this review queue.",
                  )}
            </p>
          )}
          {review && status !== "all" && totalWithRequests > 0 && (
            <button
              type="button"
              className="secondary"
              onClick={() => setStatus("all")}
            >
              {tr("Show all requests")}
            </button>
          )}
        </div>
      )}

      {deletedRequests.map((r) => {
        const formatDeleted = (value: string) =>
          new Intl.DateTimeFormat(tr.locale, {
            timeZone: r.basis.timeZone,
            dateStyle: "medium",
            timeStyle: "short",
          }).format(new Date(value));
        return (
          <details key={r.id} className="schedule-deleted-history">
            <summary>
              <span className="schedule-history-status" data-status={r.status}>
                {statusLabel(r.status, tr)}
              </span>
              <span>{r.label}</span>
              <span className="schedule-history-times muted small">
                {formatDeleted(r.basis.scheduledAt)} →{" "}
                {formatDeleted(r.proposedAt)}
              </span>
              <svg
                className="schedule-history-chevron"
                width="16"
                height="16"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="m4 6 4 4 4-4" />
              </svg>
            </summary>
            <div className="schedule-history-body">
              <p className="muted small">
                {tr("Original fixture removed; request history retained.")}
              </p>
              <p className="schedule-history-times">
                {tr("Official start")}: {formatDeleted(r.basis.scheduledAt)} →{" "}
                {formatDeleted(r.proposedAt)}
              </p>
            </div>
          </details>
        );
      })}
    </div>
  );
}
