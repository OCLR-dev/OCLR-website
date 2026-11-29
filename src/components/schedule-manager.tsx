"use client";
import { useEffect, useId, useRef, useState, type ComponentProps } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useAppTranslations } from "@/i18n/shared";
import type { ScheduleWorkspace } from "@/lib/schedule-reads";
import type { ScheduleStatus } from "@/lib/schedule-model";
import { activeSchedule } from "@/lib/schedule-model";
import { ConfirmMutation } from "./confirm-mutation";
import { ZonedDateInput } from "./zoned-date-input";
import "./schedule.css";
const Calendar = dynamic(() => import("./schedule-calendar"), { ssr: false });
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
function FixtureEditor({
  slug,
  data,
  f,
  reload,
}: {
  slug: string;
  data: ScheduleWorkspace;
  f: ScheduleWorkspace["fixtures"][number];
  reload: () => Promise<void>;
}) {
  const tr = useAppTranslations();
  const [proposal, setProposal] = useState<string | null>(null),
    [proposalValid, setProposalValid] = useState(false);
  const [note, setNote] = useState("");
  const [calendarOpen, setCalendarOpen] = useState(false);
  const requests = data.requests.filter((r) => r.fixtureId === f.id);
  const request = requests.findLast((r) => activeSchedule(r.status));
  const url = `/api/tournaments/${slug}/schedule/requests`;
  const base = { fixtureId: f.id, expectedFixtureVersion: f.version };
  const time = (value: string) =>
    new Intl.DateTimeFormat(tr.locale, {
      timeZone: f.timeZone,
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(value));
  const canCaptain = data.captain && f.participant;
  const canPropose =
    f.eligible && canCaptain && (!request || request.status === "waiting");
  const timetable = f.participant ? (data.timetable ?? []) : [];
  const reported = timetable.filter((person) => person.intervals.length).length;
  const ownIntervals =
    timetable
      .find((person) => person.userId === data.actorId)
      ?.intervals.filter(
        (interval) => !interval.status || interval.status === "available",
      ) ?? [];
  const teammates = timetable
    .filter((person) => person.userId !== data.actorId)
    .map((person) => ({
      ...person,
      intervals: person.intervals.filter(
        (interval) => !interval.status || interval.status === "available",
      ),
    }));
  const intervalStatus = {
    available: { name: tr("Available"), className: "status-accepted" },
    unsure: { name: tr("Unsure"), className: "status-pending" },
    unavailable: { name: tr("Unavailable"), className: "status-rejected" },
  };
  const proposalHeading = useId();
  const availabilityHeading = useId();
  const action = (action: string, label: string, description?: string) => (
    <Mutation
      key={JSON.stringify([action, request?.version, f.version, note])}
      label={label}
      title={label}
      description={description}
      url={url}
      onSuccess={reload}
      payload={{
        ...base,
        action,
        requestId: request!.id,
        expectedVersion: request!.version,
        confirmed: true,
        ...(action === "reject" ? { decisionNote: note } : {}),
      }}
      canConfirm={
        action !== "reject" || request?.status !== "pending" || !!note.trim()
      }
    />
  );
  return (
    <article className="schedule-editor panel">
      <div className="schedule-heading">
        <div>
          <p className="muted small">
            {f.roundName} · {f.label}
          </p>
          <h2>
            {f.home} {tr("vs")} {f.away}
          </h2>
        </div>
        <div className="schedule-official-start">
          <p className="muted small">{tr("Official start")}</p>
          {f.scheduledAt ? (
            <time dateTime={f.scheduledAt}>{time(f.scheduledAt)}</time>
          ) : (
            tr("Match time TBA")
          )}
          <span className="muted small">{f.timeZone}</span>
        </div>
      </div>
      {!!f.sameStart.length && (
        <p className="notice">
          {tr("Same start time as: {value0}", {
            value0: f.sameStart.join(", "),
          })}
        </p>
      )}
      {!f.eligible && (
        <p className="notice">
          {tr("This fixture is no longer available for rescheduling.")}
        </p>
      )}
      {request && (
        <section className="schedule-proposal-box">
          <span className="badge">{statusLabel(request.status, tr)}</span>
          <h3>
            {tr("Proposed start")}: {time(request.proposedAt)}
          </h3>
          <p className="muted">
            {tr("Proposed by {value0}", { value0: request.proposerName })}
          </p>
          <div className="actions">
            {f.eligible &&
              canCaptain &&
              request.status === "waiting" &&
              request.proposerId !== data.actorId && (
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
            {f.eligible &&
              request.status === "pending" &&
              request.canReview && (
                <>
                  {action(
                    "approve",
                    tr("Approve schedule change"),
                    tr("Change the official start from {value0} to {value1}.", {
                      value0: time(request.basis.scheduledAt),
                      value1: time(request.proposedAt),
                    }),
                  )}
                  <label className="field">
                    <span>{tr("Decision note")}</span>
                    <textarea
                      value={note}
                      maxLength={1000}
                      onChange={(e) => setNote(e.target.value)}
                    />
                  </label>
                  {action("reject", tr("Reject schedule change"))}
                </>
              )}
          </div>
        </section>
      )}
      {canPropose && (
        <section
          className="schedule-proposal-form"
          aria-labelledby={proposalHeading}
        >
          <h3 id={proposalHeading}>{tr("Propose a new start")}</h3>
          <ZonedDateInput
            hideEmptyError
            label={tr("Proposed start")}
            value={proposal}
            timeZone={f.timeZone}
            onChange={setProposal}
            onValidityChange={setProposalValid}
          />
          <div className="schedule-form-actions">
            <Mutation
              className="primary"
              key={JSON.stringify([proposal, request?.version, f.version])}
              label={tr("Send time proposal")}
              title={tr("Send time proposal")}
              description={tr(
                "The official start stays unchanged until both captains agree and staff approves.",
              )}
              url={url}
              onSuccess={reload}
              disabled={!proposalValid || !proposal}
              payload={{
                ...base,
                action: "propose",
                requestId: request?.id ?? null,
                expectedVersion: request?.version ?? 0,
                proposedAt: proposal,
                confirmed: true,
              }}
            />
          </div>
        </section>
      )}
      <details
        className="schedule-calendar-disclosure"
        onToggle={(event) => setCalendarOpen(event.currentTarget.open)}
      >
        <summary>{tr("Schedule calendar")}</summary>
        {calendarOpen && (
          <Calendar
            timeZone={f.timeZone}
            official={f.scheduledAt}
            proposed={proposal ?? request?.proposedAt}
            intervals={ownIntervals}
            teammates={teammates}
            summary={[]}
            editable={canPropose}
            onSelect={(start) => {
              setProposal(start);
              setProposalValid(true);
            }}
          />
        )}
      </details>
      {timetable.length > 0 && (
        <section
          className="schedule-team-availability"
          aria-labelledby={availabilityHeading}
        >
          <div className="schedule-availability-heading">
            <h3 id={availabilityHeading}>
              {canCaptain ? tr("Team availability") : tr("My availability")}
            </h3>
            {canCaptain && (
              <label className="schedule-availability-progress">
                <span className="muted small">
                  {tr("{value0} of {value1} players submitted availability", {
                    value0: reported,
                    value1: timetable.length,
                  })}
                </span>
                <progress value={reported} max={timetable.length} />
              </label>
            )}
            <Link
              className="text-link"
              href={`/tournaments/${slug}/player/availability`}
            >
              {tr("Season timetable")}
            </Link>
          </div>
          <ul className="schedule-availability-roster">
            {timetable.map((member) => (
              <li key={member.userId} data-own={member.userId === data.actorId}>
                <div className="schedule-availability-member">
                  <strong>{member.username}</strong>
                  {member.userId === data.actorId && (
                    <span className="muted small">{tr("You")}</span>
                  )}
                  {member.intervals.length === 0 && (
                    <span className="badge status-pending">
                      {tr("Not submitted")}
                    </span>
                  )}
                </div>
                {member.intervals.length > 0 && (
                  <ul
                    className="schedule-availability-intervals"
                    tabIndex={member.intervals.length > 3 ? 0 : undefined}
                  >
                    {member.intervals.map((interval) => {
                      const status =
                        intervalStatus[interval.status ?? "available"];
                      return (
                        <li key={`${interval.start}-${interval.end}`}>
                          <span>
                            <time dateTime={interval.start}>
                              {time(interval.start)}
                            </time>
                            {" – "}
                            <time dateTime={interval.end}>
                              {time(interval.end)}
                            </time>
                          </span>
                          <span className={`badge ${status.className}`}>
                            {status.name}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {data.admin && (
        <p className="notice">
          {tr("Referees")}: {f.referees.join(", ") || "—"} · {tr("Streamer")}:{" "}
          {f.streamer ?? "—"}.{" "}
          {tr(
            "Referee and streaming bookings must be reconfirmed after a schedule change.",
          )}{" "}
          <a
            className="text-link"
            href={`/admin/tournaments/${slug}/matches/${f.id}`}
          >
            {tr("Match details")}
          </a>
        </p>
      )}
      {requests.length > 0 && (
        <section className="schedule-request-history">
          <h3>{tr("Request history")}</h3>
          {requests.toReversed().map((r) => (
            <details key={r.id}>
              <summary>
                {statusLabel(r.status, tr)} · {time(r.proposedAt)}
              </summary>
              <p>
                {tr("Official start")}: {time(r.basis.scheduledAt)}
              </p>
              {r.decisionNote && <p>{r.decisionNote}</p>}
              <ol>
                {r.history.map((e) => (
                  <li key={e.id}>
                    {time(e.at)} ·{" "}
                    {e.actor ??
                      (e.action === "expired"
                        ? tr("System")
                        : tr("Staff"))}{" "}
                    ·{" "}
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
                    {e.proposedAt ? ` · ${time(e.proposedAt)}` : ""}
                  </li>
                ))}
              </ol>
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
}: {
  slug: string;
  data: ScheduleWorkspace;
}) {
  const tr = useAppTranslations();
  const [data, setData] = useState(initial),
    [error, setError] = useState("");
  const [selected, setSelected] = useState(initial.fixtures[0]?.id ?? "");
  const [status, setStatus] = useState(initial.admin ? "pending" : "all"),
    [round, setRound] = useState("");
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
      setData(next);
      setError("");
    } catch {
      if (sequence === reloadSequence.current)
        setError(tr("Reload failed. Refresh before continuing."));
    }
  }
  const listed = data.fixtures.filter(
    (f) =>
      (!round || f.roundId === round) &&
      (status === "all" ||
        data.requests.some((r) => r.fixtureId === f.id && r.status === status)),
  );
  const f = listed.find((f) => f.id === selected) ?? listed[0];
  const deletedRequests = data.admin
    ? data.requests.filter(
        (r) => !r.fixtureId && (status === "all" || r.status === status),
      )
    : [];
  return (
    <div className="schedule-tool">
      <div className="actions schedule-filters">
        <label className="field">
          <span>{tr("Round")}</span>
          <select
            aria-label={tr("Round")}
            value={round}
            onChange={(e) => setRound(e.target.value)}
          >
            <option value="">{tr("All rounds")}</option>
            {[
              ...new Map(
                data.fixtures.map((f) => [f.roundId, f.roundName]),
              ).entries(),
            ].map(([id, name]) => (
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
        <button className="secondary" onClick={() => void reload()}>
          {tr("Reload schedule")}
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      <label className="field">
        <span>{tr("Match")}</span>
        <select
          aria-label={tr("Match")}
          value={f?.id ?? ""}
          onChange={(e) => setSelected(e.target.value)}
        >
          {listed.map((f) => (
            <option key={f.id} value={f.id}>
              {f.label} · {f.home} vs {f.away}
            </option>
          ))}
        </select>
      </label>
      {f ? (
        <FixtureEditor
          key={JSON.stringify([
            f,
            data.requests
              .filter((r) => r.fixtureId === f.id)
              .map((r) => [r.id, r.version, r.status]),
          ])}
          slug={slug}
          data={data}
          f={f}
          reload={reload}
        />
      ) : deletedRequests.length === 0 ? (
        <p className="notice">{tr("No matching schedule requests.")}</p>
      ) : null}
      {deletedRequests.map((r) => (
        <details key={r.id}>
          <summary>
            {r.label} · {statusLabel(r.status, tr)}
          </summary>
          <p>{tr("Original fixture removed; request history retained.")}</p>
          <p>
            {r.basis.scheduledAt} → {r.proposedAt}
          </p>
        </details>
      ))}
    </div>
  );
}
