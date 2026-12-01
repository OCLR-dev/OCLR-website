"use client";
import styles from "./streaming-manager.module.css";
import Link from "next/link";
import { useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import type { StreamingWorkspace } from "@/lib/streaming-workspace";
import { matchVodUrl } from "@/lib/match-vod";
import { formatDate } from "@/lib/editions";
import { ConfirmMutation } from "./confirm-mutation";
import { ReadOnlyFields } from "./staff-read-only";
type Fixture = StreamingWorkspace["fixtures"][number];
type Assignment = NonNullable<Fixture["assignment"]>;
function StreamingMutation(
  props: React.ComponentProps<typeof ConfirmMutation>,
) {
  const [requestKey] = useState(() => crypto.randomUUID());
  return (
    <ConfirmMutation
      loadingFeedback="button"
      {...props}
      payload={{ ...props.payload, requestKey }}
    />
  );
}
function BookingSummary({
  assignment: task,
  commentary,
  conflicts,
}: {
  assignment: Assignment;
  commentary: boolean;
  conflicts: Fixture["conflicts"];
}) {
  const tr = useAppTranslations();
  return (
    <div className={styles.assignment}>
      <p>
        <strong>{task.username}</strong>
      </p>
      {!task.eligible && (
        <p className="notice small">
          {commentary
            ? tr(
                "Commentator access was revoked. Attribution is retained; cancel or replace this task.",
              )
            : tr(
                "Streamer access was revoked. Attribution is retained; reassign this task.",
              )}
        </p>
      )}
      {task.needsConfirmation && (
        <p role="status" className="notice small">
          {commentary
            ? tr(
                "Schedule changed — this commentary booking needs reconfirmation.",
              )
            : tr("Schedule changed — this booking needs reconfirmation.")}
        </p>
      )}
      {!!conflicts.length && (
        <p className="notice small">
          {tr("Same start time as: {value0}", {
            value0: conflicts.map((c) => c.label).join(", "),
          })}
        </p>
      )}
    </div>
  );
}
function CommentaryAssignment({
  slug,
  fixture,
  data,
}: {
  slug: string;
  fixture: Fixture;
  data: StreamingWorkspace;
}) {
  const tr = useAppTranslations();
  const [selection, setSelection] = useState<
    StreamingWorkspace["commentaryCandidates"]
  >([]);
  const [error, setError] = useState("");
  const selected = selection.filter(
    (user) => !fixture.commentators.some((task) => task.userId === user.osuId),
  );
  const candidates = data.commentaryCandidates.filter(
    (user) => !fixture.commentators.some((task) => task.userId === user.osuId),
  );
  const options = [
    ...candidates,
    ...selected.filter(
      (user) => !candidates.some((candidate) => candidate.osuId === user.osuId),
    ),
  ];
  const ids = selected.map((user) => user.osuId).sort((a, b) => a - b);
  const invalid = selected.some(
    (user) => !candidates.some((candidate) => candidate.osuId === user.osuId),
  );
  return (
    <>
      <details className={styles.commentaryPicker}>
        <summary>
          <span>{tr("Choose Commentators")}</span>
          <span className="badge">{selected.length}</span>
        </summary>
        <ReadOnlyFields>
          <div
            role="group"
            aria-label={tr("Choose Commentators")}
            className={styles.commentaryOptions}
          >
            {options.map((user) => (
              <div key={user.osuId}>
                <label className={`check-field ${styles.commentaryOption}`}>
                  <input
                    type="checkbox"
                    checked={ids.includes(user.osuId)}
                    onChange={(event) => {
                      setError("");
                      setSelection(
                        event.target.checked
                          ? [...selected, user]
                          : selected.filter(
                              (item) => item.osuId !== user.osuId,
                            ),
                      );
                    }}
                  />
                  <span>
                    {user.username} · {user.osuId}
                  </span>
                </label>
                {ids.includes(user.osuId) &&
                  fixture.sameStartBookings.some(
                    (booking) => booking.userId === user.osuId,
                  ) && (
                    <p className="notice small" role="status">
                      {tr("Same start time as: {value0}", {
                        value0: fixture.sameStartBookings
                          .filter((booking) => booking.userId === user.osuId)
                          .map((booking) => booking.label)
                          .join(", "),
                      })}
                    </p>
                  )}
              </div>
            ))}
          </div>
        </ReadOnlyFields>
      </details>
      <StreamingMutation
        key={`${ids.join(",")}:${fixture.streamRevision}:${fixture.version}`}
        label={tr("Assign Commentator")}
        title={tr("Confirm commentary task change?")}
        description={selected
          .map((user) => `${user.username} · ${user.osuId}`)
          .join(", ")}
        url={`/api/admin/tournaments/${slug}/streaming/${fixture.id}`}
        payload={{
          action: "assign",
          task: "commentary",
          userIds: ids,
          expectedRevision: fixture.streamRevision,
          expectedFixtureVersion: fixture.version,
          confirmed: true,
        }}
        disabled={!ids.length || invalid}
        onSuccess={() => {
          setSelection([]);
          setError("");
        }}
        onError={setError}
      />
      {invalid && (
        <p role="alert" className="notice small">
          {tr("Choose an active Commentator authorized for this edition.")}
        </p>
      )}
      {error && (
        <p role="alert" className="notice error-text">
          {tr(error)}
        </p>
      )}
    </>
  );
}
function BroadcastBookings({
  slug,
  fixture: f,
  data,
  commentary = false,
}: {
  slug: string;
  fixture: Fixture;
  data: StreamingWorkspace;
  commentary?: boolean;
}) {
  const tr = useAppTranslations();
  const [target, setTarget] = useState(
    commentary ? "" : String(f.assignment?.userId ?? ""),
  );
  const available =
    data.operational && f.status === "scheduled" && !f.completed;
  const showBookingActions =
    commentary || (!f.completed && f.status !== "ended");
  const canSelect = commentary ? data.canSelectCommentary : data.canSelect;
  const assignments = commentary
    ? f.commentators
    : f.assignment
      ? [{ ...f.assignment, conflicts: f.conflicts }]
      : [];
  const own = assignments.some((task) => task.userId === data.actorId);
  const candidates = commentary ? data.commentaryCandidates : data.candidates;
  const selectedId = data.canManage ? Number(target) : data.actorId;
  const conflicts = f.sameStartBookings.filter((b) => b.userId === selectedId);
  function action(action: string, label: string, userId?: number) {
    return (
      <StreamingMutation
        key={`${commentary}:${action}:${userId ?? ""}:${f.streamRevision}:${f.version}`}
        label={label}
        title={
          commentary
            ? tr("Confirm commentary task change?")
            : tr("Confirm streaming task change?")
        }
        description={f.label}
        url={`/api/admin/tournaments/${slug}/streaming/${f.id}`}
        payload={{
          action,
          ...(commentary ? { task: "commentary" } : {}),
          ...(userId ? { userId } : {}),
          expectedRevision: f.streamRevision,
          expectedFixtureVersion: f.version,
          confirmed: true,
        }}
        disabled={action === "assign" && !userId}
      />
    );
  }
  return (
    <section
      className={styles.roleTask}
      aria-label={commentary ? tr("Commentators") : tr("Streamer")}
    >
      <h3>{commentary ? tr("Commentators") : tr("Streamer")}</h3>
      {!assignments.length && (
        <p className="muted">
          {commentary
            ? tr("No Commentators assigned")
            : tr("No Streamer assigned")}
        </p>
      )}
      <ul className={styles.bookedPeople}>
        {assignments.map((task) => (
          <li key={task.userId}>
            <div
              className={styles.person}
              role="group"
              aria-label={task.username}
            >
              <BookingSummary
                assignment={task}
                commentary={commentary}
                conflicts={task.conflicts}
              />
              {showBookingActions &&
                (data.canManage ||
                  (task.userId === data.actorId && canSelect)) && (
                  <div className="actions">
                    {available &&
                      task.needsConfirmation &&
                      action(
                        "reconfirm",
                        commentary
                          ? tr("Reconfirm commentary booking")
                          : tr("Reconfirm booking"),
                        commentary ? task.userId : undefined,
                      )}
                    {action(
                      "cancel",
                      commentary
                        ? tr("Cancel commentary task")
                        : tr("Cancel streaming task"),
                      commentary ? task.userId : undefined,
                    )}
                  </div>
                )}
            </div>
          </li>
        ))}
      </ul>
      {available &&
        (data.canManage ||
          (canSelect && (commentary ? !own : !f.assignment))) && (
          <div
            className={styles.controls}
            data-commentary={commentary || undefined}
          >
            {data.canManage && commentary && (
              <CommentaryAssignment slug={slug} fixture={f} data={data} />
            )}
            {data.canManage && !commentary && (
              <select
                aria-label={
                  commentary ? tr("Assign Commentator") : tr("Assign Streamer")
                }
                value={target}
                onChange={(event) => setTarget(event.target.value)}
              >
                <option value="">
                  {commentary
                    ? tr("Choose Commentator")
                    : tr("Choose Streamer")}
                </option>
                {candidates
                  .filter(
                    (u) =>
                      !commentary ||
                      !assignments.some((task) => task.userId === u.osuId),
                  )
                  .map((u) => (
                    <option key={u.osuId} value={u.osuId}>
                      {u.username} · {u.osuId}
                    </option>
                  ))}
              </select>
            )}
            {!!conflicts.length &&
              !assignments.some((task) => task.userId === selectedId) && (
                <p role="status" className="notice small">
                  {tr("Same start time as: {value0}", {
                    value0: conflicts.map((c) => c.label).join(", "),
                  })}
                </p>
              )}
            <div className="actions">
              {data.canManage &&
                !commentary &&
                action(
                  "assign",
                  commentary
                    ? tr("Assign Commentator")
                    : f.assignment
                      ? tr("Reassign Streamer")
                      : tr("Assign Streamer"),
                  Number(target) || undefined,
                )}
              {canSelect &&
                (commentary ? !own : !f.assignment) &&
                action(
                  "select",
                  commentary
                    ? tr("Commentate this match")
                    : tr("Stream this match"),
                )}
            </div>
          </div>
        )}
    </section>
  );
}
function MatchRecording({ slug, fixture }: { slug: string; fixture: Fixture }) {
  const tr = useAppTranslations();
  const [url, setUrl] = useState(fixture.vodUrl ?? "");
  const normalized = matchVodUrl.safeParse(url);
  const canClear = Boolean(fixture.vodUrl && !url.trim());
  return (
    <div className={styles.recording}>
      {fixture.vodUrl && (
        <a
          className={styles.recordingLink}
          href={fixture.vodUrl}
          target="_blank"
          rel="noreferrer"
        >
          <svg
            className={styles.recordingIcon}
            viewBox="0 0 16 16"
            width="14"
            height="14"
            aria-hidden="true"
          >
            <path d="M4 3.2v9.6L12.5 8 4 3.2Z" fill="currentColor" />
          </svg>
          <span>{tr("Watch match recording")}</span>
          <span className={styles.recordingExternal} aria-hidden="true">
            ↗
          </span>
        </a>
      )}
      <StreamingMutation
        label={
          fixture.vodUrl
            ? tr("Edit match recording")
            : tr("Add match recording")
        }
        title={
          fixture.vodUrl
            ? tr("Edit match recording")
            : tr("Add match recording")
        }
        confirmLabel={tr("Save")}
        description={fixture.label}
        url={`/api/admin/tournaments/${slug}/streaming/${fixture.id}`}
        payload={{
          action: "set_vod",
          vodUrl: normalized.success ? normalized.data : null,
          expectedRevision: fixture.streamRevision,
          expectedFixtureVersion: fixture.version,
          confirmed: true,
        }}
        canConfirm={
          canClear || (normalized.success && normalized.data !== fixture.vodUrl)
        }
      >
        <label className="field">
          <span>{tr("Recording URL")}</span>
          <input
            type="url"
            value={url}
            maxLength={2048}
            placeholder="https://"
            onChange={(event) => setUrl(event.target.value)}
          />
        </label>
        {url.trim() && !normalized.success && (
          <p className="small muted">
            {tr("Enter a valid HTTPS recording URL.")}
          </p>
        )}
        {canClear && (
          <p className="small muted">
            {tr("Saving will remove the recording link.")}
          </p>
        )}
      </StreamingMutation>
    </div>
  );
}

function StreamingTask({
  slug,
  fixture: f,
  data,
}: {
  slug: string;
  fixture: Fixture;
  data: StreamingWorkspace;
}) {
  const tr = useAppTranslations();
  const slot = (value: Fixture["home"]) =>
    value.name ??
    (value.source
      ? value.outcome === "loser"
        ? tr("Loser of {value0}", { value0: value.source })
        : tr("Winner of {value0}", { value0: value.source })
      : tr("Team TBD"));
  return (
    <article className={`panel ${styles.task}`} aria-label={f.label}>
      <div className={styles.match}>
        <div className={styles.matchHeading}>
          <p className="small muted">{f.roundName}</p>
          <h2>
            <Link
              className={styles.matchLink}
              href={`/admin/tournaments/${slug}/matches/${f.id}`}
            >
              <span>{f.label}</span>
              <span aria-hidden="true" className={styles.matchArrow} />
            </Link>
          </h2>
        </div>
        <p className={`streaming-pairing ${styles.pairing}`}>
          {slot(f.home)} {tr("vs")} {slot(f.away)}
        </p>
        <div className={styles.schedule}>
          <p>
            {f.scheduledAt
              ? formatDate(f.scheduledAt, f.timeZone, tr.locale)
              : tr("Match time TBA")}
          </p>
          <span className="badge">
            {f.status === "ended"
              ? tr("Ended")
              : f.completed
                ? tr("Completed")
                : tr(f.status)}
          </span>
        </div>
      </div>
      <div className={styles.bookings}>
        <BroadcastBookings
          key={f.assignment?.userId ?? "unassigned"}
          slug={slug}
          fixture={f}
          data={data}
        />
        <BroadcastBookings slug={slug} fixture={f} data={data} commentary />
      </div>
      {f.canEditVod && (
        <MatchRecording
          key={`${f.streamRevision}:${f.version}`}
          slug={slug}
          fixture={f}
        />
      )}
    </article>
  );
}

export function StreamingManager({
  slug,
  data,
  detail = false,
}: {
  slug: string;
  data: StreamingWorkspace;
  detail?: boolean;
}) {
  const tr = useAppTranslations();
  return (
    <section
      className={`form-stack ${styles.workspace}`}
      aria-label={tr("Streaming tasks")}
    >
      {detail ? (
        <Link href={`/admin/tournaments/${slug}/streaming?view=mine`}>
          {tr("My broadcast tasks")}
        </Link>
      ) : (
        <form className={styles.filters} method="get">
          <div className={styles.filterFields}>
            <label className="field">
              <span>{tr("Date (match time zone)")}</span>
              <input type="date" name="date" defaultValue={data.filters.date} />
            </label>
            <label className="field">
              <span>{tr("Round")}</span>
              <select name="round" defaultValue={data.filters.round}>
                <option value="">{tr("All rounds")}</option>
                {data.rounds.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>{tr("Tasks")}</span>
              <select name="view" defaultValue={data.filters.view}>
                <option value="all">{tr("All matches")}</option>
                <option value="unassigned">{tr("Unassigned matches")}</option>
                <option value="mine">{tr("My broadcast tasks")}</option>
              </select>
            </label>
          </div>
          <div className={`actions ${styles.filterActions}`}>
            <button type="submit">{tr("Apply filters")}</button>
            <Link
              className="button secondary"
              href={`/admin/tournaments/${slug}/streaming?view=mine`}
            >
              {tr("My broadcast tasks")}
            </Link>
          </div>
        </form>
      )}
      {!data.fixtures.length && (
        <p className="empty">{tr("No streaming tasks match these filters.")}</p>
      )}
      <ul className={styles.list}>
        {data.fixtures.map((f) => (
          <li key={f.id}>
            <StreamingTask slug={slug} fixture={f} data={data} />
          </li>
        ))}
      </ul>
      {detail && (
        <details className={`panel ${styles.history}`}>
          <summary>{tr("Streaming task history")}</summary>
          {!data.history.length && (
            <p className="muted">{tr("No streaming task changes yet.")}</p>
          )}
          <ol className={styles.historyEntries}>
            {data.history.map((h) => {
              const command = h.detail.command as { action: string };
              const task = (h.detail.after ?? h.detail.before) as
                { userId: number } | { userId: number }[] | null;
              return (
                <li key={h.id}>
                  <p>
                    {(h.detail.command as { task?: string }).task ===
                      "commentary" && <> {tr("Commentator")} · </>}
                    {command.action === "select"
                      ? tr("Self-selected")
                      : command.action === "assign"
                        ? tr("Staff-assigned")
                        : command.action === "reconfirm"
                          ? (h.detail.command as { task?: string }).task ===
                            "commentary"
                            ? tr("Reconfirm commentary booking")
                            : tr("Reconfirm booking")
                          : (h.detail.command as { task?: string }).task ===
                              "commentary"
                            ? tr("Cancel commentary task")
                            : tr("Cancel streaming task")}
                    {task
                      ? ` · ${(Array.isArray(task) ? task : [task]).map((person: { userId: number }) => person.userId).join(", ")}`
                      : ""}
                  </p>
                  <p className="muted small">
                    {tr("Operator osu! ID: {value0}", {
                      value0: String(h.actorId ?? ""),
                    })}{" "}
                    ·{" "}
                    {formatDate(
                      h.createdAt,
                      data.fixtures[0]?.timeZone ?? "UTC",
                      tr.locale,
                    )}
                  </p>
                </li>
              );
            })}
          </ol>
        </details>
      )}
    </section>
  );
}
