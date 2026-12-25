"use client";
import { FixtureFilterChip, FixtureRoundToggle } from "./fixture-controls";
import compact from "./compact-controls.module.css";
import controls from "./fixture-controls.module.css";
import styles from "./streaming-manager.module.css";
import Link from "next/link";
import { useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import type { StreamingWorkspace } from "@/lib/streaming-workspace";
import { matchVodUrl } from "@/lib/match-vod";
import { formatDate } from "@/lib/editions";
import { Avatar } from "./avatar";
import { ConfirmMutation } from "./confirm-mutation";
import { ReadOnlyFields } from "./staff-read-only";

type Fixture = StreamingWorkspace["fixtures"][number];
type Assignment = NonNullable<Fixture["assignment"]>;
type QuickFilter = "all" | "no_streamer" | "reconfirm" | "conflict" | "ended";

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
      <div className={styles.personIdentity}>
        <Avatar osuId={task.userId} username={task.username} />
        <strong>{task.username}</strong>
      </div>
      {!task.eligible && (
        <p className={`notice small ${styles.inlineAlert}`} data-tone="danger">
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
        <p
          role="status"
          className={`notice small ${styles.inlineAlert}`}
          data-tone="danger"
        >
          {commentary
            ? tr(
                "Schedule changed — this commentary booking needs reconfirmation.",
              )
            : tr("Schedule changed — this booking needs reconfirmation.")}
        </p>
      )}
      {!!conflicts.length && (
        <p className={`notice small ${styles.inlineAlert}`} data-tone="warn">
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
                    <p
                      className={`notice small ${styles.inlineAlert}`}
                      data-tone="warn"
                      role="status"
                    >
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
        className={`secondary ${styles.compactBtn}`}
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
  const canAssign =
    data.canManage &&
    (available ||
      (commentary &&
        data.operational &&
        f.status !== "cancelled" &&
        (f.completed || f.status === "ended")));
  const assignments = commentary
    ? f.commentators
    : f.assignment
      ? [{ ...f.assignment, conflicts: f.conflicts }]
      : [];
  const own = assignments.some((task) => task.userId === data.actorId);
  const canClaim = available && canSelect && (commentary ? !own : !f.assignment);
  const candidates = commentary ? data.commentaryCandidates : data.candidates;
  const selectedId = data.canManage ? Number(target) : data.actorId;
  const conflicts = f.sameStartBookings.filter((b) => b.userId === selectedId);

  const hasReconfirm = assignments.some((t) => t.needsConfirmation || !t.eligible);
  const hasConflict = assignments.some((t) => t.conflicts.length > 0);
  const slotAlert = hasReconfirm
    ? "danger"
    : hasConflict || (!commentary && !assignments.length && available)
      ? "warn"
      : undefined;

  function action(
    actionName: string,
    label: string,
    userId?: number,
    className?: string,
  ) {
    return (
      <StreamingMutation
        key={`${commentary}:${actionName}:${userId ?? ""}:${f.streamRevision}:${f.version}`}
        className={className}
        label={label}
        title={
          commentary
            ? tr("Confirm commentary task change?")
            : tr("Confirm streaming task change?")
        }
        description={f.label}
        url={`/api/admin/tournaments/${slug}/streaming/${f.id}`}
        payload={{
          action: actionName,
          ...(commentary ? { task: "commentary" } : {}),
          ...(userId ? { userId } : {}),
          expectedRevision: f.streamRevision,
          expectedFixtureVersion: f.version,
          confirmed: true,
        }}
        disabled={actionName === "assign" && !userId}
      />
    );
  }

  return (
    <section
      className={styles.roleTask}
      data-alert={slotAlert}
      aria-label={commentary ? tr("Commentators") : tr("Streamer")}
    >
      <div className={styles.roleHead}>
        <h3>{commentary ? tr("Commentators") : tr("Streamer")}</h3>
        <span
          className={styles.slotPill}
          data-tone={
            hasReconfirm
              ? "danger"
              : hasConflict
                ? "warn"
                : assignments.length
                  ? "ok"
                  : !commentary && available
                    ? "warn"
                    : "muted"
          }
        >
          {commentary
            ? assignments.length
            : hasReconfirm
              ? tr("Needs reconfirmation")
              : hasConflict
                ? tr("Time conflict")
                : assignments.length
                  ? tr("Assigned")
                  : tr("Unassigned")}
        </span>
      </div>

      {!assignments.length && (
        <p className={`muted ${styles.emptySlot}`}>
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
                  <div className={`actions ${styles.personActions}`}>
                    {available &&
                      task.needsConfirmation &&
                      action(
                        "reconfirm",
                        commentary
                          ? tr("Reconfirm commentary booking")
                          : tr("Reconfirm booking"),
                        commentary ? task.userId : undefined,
                        `primary ${styles.compactBtn}`,
                      )}
                    {action(
                      "cancel",
                      commentary
                        ? tr("Cancel commentary task")
                        : tr("Cancel streaming task"),
                      commentary ? task.userId : undefined,
                      `secondary ${styles.compactBtn} ${styles.dangerBtn}`,
                    )}
                  </div>
                )}
            </div>
          </li>
        ))}
      </ul>
      {(canAssign || canClaim) && (
        <div
          className={styles.controls}
          data-commentary={commentary || undefined}
        >
          {canAssign && commentary && (
            <CommentaryAssignment slug={slug} fixture={f} data={data} />
          )}
          {canAssign && !commentary && (
            <select
              className={styles.assignSelect}
              aria-label={tr("Assign Streamer")}
              value={target}
              onChange={(event) => setTarget(event.target.value)}
            >
              <option value="">{tr("Choose Streamer")}</option>
              {candidates.map((u) => (
                <option key={u.osuId} value={u.osuId}>
                  {u.username} · {u.osuId}
                </option>
              ))}
            </select>
          )}
          {!!conflicts.length &&
            !assignments.some((task) => task.userId === selectedId) && (
              <p
                role="status"
                className={`notice small ${styles.inlineAlert}`}
                data-tone="warn"
              >
                {tr("Same start time as: {value0}", {
                  value0: conflicts.map((c) => c.label).join(", "),
                })}
              </p>
            )}
          <div className="actions">
            {canAssign &&
              !commentary &&
              action(
                "assign",
                f.assignment ? tr("Reassign Streamer") : tr("Assign Streamer"),
                Number(target) || undefined,
                `secondary ${styles.compactBtn}`,
              )}
            {canClaim &&
              action(
                "select",
                commentary
                  ? tr("Commentate this match")
                  : tr("Stream this match"),
                undefined,
                `secondary ${styles.compactBtn} ${styles.tintedBtn}`,
              )}
          </div>
        </div>
      )}
    </section>
  );
}

function MatchRecording({
  slug,
  fixture,
  detail = false,
}: {
  slug: string;
  fixture: Fixture;
  detail?: boolean;
}) {
  const tr = useAppTranslations();
  const [url, setUrl] = useState(fixture.vodUrl ?? "");
  const normalized = matchVodUrl.safeParse(url);
  const canClear = Boolean(fixture.vodUrl && !url.trim());
  return (
    <div className={detail ? styles.detailRecording : styles.recording}>
      {detail && (
        <div className={styles.detailRecordingMeta}>
          <span className={styles.detailRecordingTitle}>
            {tr("Match recording")}
          </span>
          <span className="small muted">
            {fixture.vodUrl ? fixture.vodUrl : tr("No recording link added")}
          </span>
        </div>
      )}
      <div className={styles.recordingActions}>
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
        {fixture.canEditVod && (
          <StreamingMutation
            className={`secondary ${styles.compactBtn} ${detail ? "" : styles.ghostBtn}`}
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
            confirmLabel={
              canClear
                ? tr("Remove recording URL")
                : tr("Save recording URL")
            }
            description={fixture.label}
            onOpen={() => setUrl(fixture.vodUrl ?? "")}
            url={`/api/admin/tournaments/${slug}/streaming/${fixture.id}`}
            payload={{
              action: "set_vod",
              vodUrl: normalized.success ? normalized.data : null,
              expectedRevision: fixture.streamRevision,
              expectedFixtureVersion: fixture.version,
              confirmed: true,
            }}
            canConfirm={
              canClear ||
              (normalized.success && normalized.data !== fixture.vodUrl)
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
            <p className="small muted" style={{ minHeight: "1.35rem", margin: 0 }}>
              {url.trim() && !normalized.success
                ? tr("Enter a valid HTTPS recording URL.")
                : canClear
                  ? tr("Saving will remove the recording link.")
                  : "\u00A0"}
            </p>
          </StreamingMutation>
        )}
      </div>
    </div>
  );
}

function StreamingTask({
  slug,
  fixture: f,
  data,
  grouped = false,
  detail = false,
}: {
  slug: string;
  fixture: Fixture;
  data: StreamingWorkspace;
  grouped?: boolean;
  detail?: boolean;
}) {
  const tr = useAppTranslations();
  const slot = (value: Fixture["home"]) =>
    value.name ??
    (value.source
      ? value.outcome === "loser"
        ? tr("Loser of {value0}", { value0: value.source })
        : tr("Winner of {value0}", { value0: value.source })
      : tr("Team TBD"));

  const isEnded = f.status === "ended" || f.completed;
  const hasAlert = Boolean(
    f.assignment?.needsConfirmation ||
      (f.assignment && !f.assignment.eligible) ||
      f.conflicts.length ||
      f.commentators.some(
        (c) => c.needsConfirmation || !c.eligible || c.conflicts.length,
      ),
  );
  const cardTone = isEnded
    ? "ended"
    : hasAlert
      ? "alert"
      : !f.assignment && f.status === "scheduled"
        ? "missing"
        : "scheduled";

  if (detail) {
    return (
      <article
        className={`panel ${styles.task}`}
        data-detail="true"
        data-tone={cardTone}
        aria-label={f.label}
      >
        <div className={styles.bookings}>
          <BroadcastBookings
            key={f.assignment?.userId ?? "unassigned"}
            slug={slug}
            fixture={f}
            data={data}
          />
          <BroadcastBookings slug={slug} fixture={f} data={data} commentary />
        </div>
        {(f.canEditVod || f.vodUrl) && (
          <MatchRecording
            key={`${f.streamRevision}:${f.version}`}
            slug={slug}
            fixture={f}
            detail
          />
        )}
      </article>
    );
  }

  return (
    <article
      className={`panel ${styles.task}`}
      data-tone={cardTone}
      aria-label={f.label}
    >
      <div className={styles.match}>
        <div className={styles.matchTop}>
          {!grouped && <p className={`small muted ${styles.roundEyebrow}`}>{f.roundName}</p>}
          <div className={styles.matchHeading}>
            <h2>
              {detail ? (
                <span>{f.label}</span>
              ) : (
                <Link
                  className={styles.matchLink}
                  href={`/admin/tournaments/${slug}/matches/${f.id}`}
                >
                  <span>{f.label}</span>
                  <span aria-hidden="true" className={styles.matchArrow} />
                </Link>
              )}
            </h2>
            <span
              className={`badge ${styles.statusBadge}`}
              data-status={isEnded ? "ended" : f.status}
            >
              {f.status === "ended"
                ? tr("Ended")
                : f.completed
                  ? tr("Completed")
                  : tr(f.status)}
            </span>
          </div>
          <p className={`streaming-pairing ${styles.pairing}`}>
            <span
              className={`${styles.sideDot} ${styles.sideRed}`}
              aria-hidden="true"
            />
            {slot(f.home)} {tr("vs")}{" "}
            <span
              className={`${styles.sideDot} ${styles.sideBlue}`}
              aria-hidden="true"
            />
            {slot(f.away)}
          </p>
          <div className={styles.schedule}>
            <p>
              {f.scheduledAt
                ? formatDate(f.scheduledAt, f.timeZone, tr.locale)
                : tr("Match time TBA")}
            </p>
          </div>
        </div>
        {f.canEditVod && (
          <MatchRecording
            key={`${f.streamRevision}:${f.version}`}
            slug={slug}
            fixture={f}
          />
        )}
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
  const [quickFilter, setQuickFilter] = useState<QuickFilter>("all");
  const [search, setSearch] = useState("");
  const [collapsedRounds, setCollapsedRounds] = useState<
    Record<string, boolean>
  >({});

  const normalizedQuery = search.trim().toLowerCase();
  const showQuickBar = !detail && data.fixtures.length > 1;

  const missingStreamerCount = data.fixtures.filter(
    (f) => !f.assignment && f.status === "scheduled" && !f.completed,
  ).length;
  const reconfirmCount = data.fixtures.filter(
    (f) =>
      Boolean(f.assignment?.needsConfirmation) ||
      f.commentators.some((c) => c.needsConfirmation),
  ).length;
  const conflictCount = data.fixtures.filter(
    (f) =>
      f.conflicts.length > 0 || f.commentators.some((c) => c.conflicts.length),
  ).length;
  const endedCount = data.fixtures.filter(
    (f) => f.status === "ended" || f.completed,
  ).length;

  const filteredFixtures = showQuickBar
    ? data.fixtures.filter((f) => {
        if (
          quickFilter === "no_streamer" &&
          (f.assignment || f.status !== "scheduled" || f.completed)
        )
          return false;
        if (
          quickFilter === "reconfirm" &&
          !f.assignment?.needsConfirmation &&
          !f.commentators.some((c) => c.needsConfirmation)
        )
          return false;
        if (
          quickFilter === "conflict" &&
          f.conflicts.length === 0 &&
          !f.commentators.some((c) => c.conflicts.length > 0)
        )
          return false;
        if (quickFilter === "ended" && f.status !== "ended" && !f.completed)
          return false;
        if (normalizedQuery) {
          const hay = [
            f.label,
            f.roundName,
            f.home.name ?? f.home.source ?? "",
            f.away.name ?? f.away.source ?? "",
            f.assignment?.username ?? "",
            ...f.commentators.map((c) => c.username),
          ]
            .join(" ")
            .toLowerCase();
          if (!hay.includes(normalizedQuery)) return false;
        }
        return true;
      })
    : data.fixtures;

  const roundGroups = (() => {
    const map = new Map<string, Fixture[]>();
    for (const f of filteredFixtures) {
      const bucket = map.get(f.roundName);
      if (bucket) bucket.push(f);
      else map.set(f.roundName, [f]);
    }
    return [...map.entries()]
      .map(([name, fixtures]) => ({ name, fixtures }))
      .toSorted((a, b) => {
        const aEnded = a.fixtures.every(
          (f) => f.status === "ended" || f.completed,
        );
        const bEnded = b.fixtures.every(
          (f) => f.status === "ended" || f.completed,
        );
        if (aEnded !== bEnded) return aEnded ? 1 : -1;
        return 0;
      });
  })();

  const useRoundGroups = !detail && roundGroups.length > 1;

  return (
    <section
      id={detail ? "broadcast" : undefined}
      className={`form-stack ${styles.workspace}`}
      aria-label={tr("Streaming tasks")}
    >
      {!detail && (
        <div className={`${controls.filterCard} ${compact.fields}`}>
          <form className={styles.filters} method="get">
            <div className={styles.filterFields}>
              <label className="field">
                <span>{tr("Date (match time zone)")}</span>
                <input
                  type="date"
                  name="date"
                  defaultValue={data.filters.date}
                />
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
              <button type="submit" className={compact.primary}>
                {tr("Apply filters")}
              </button>
              <Link
                className={`button ${compact.secondary}`}
                href={`/admin/tournaments/${slug}/streaming?view=mine`}
              >
                {tr("My broadcast tasks")}
              </Link>
            </div>
          </form>

          {showQuickBar && (
            <div className={`${styles.quickBar} ${controls.quickBar}`}>
              <label className={`${styles.searchBox} ${controls.searchBox}`}>
                <span className="sr-only">{tr("Search streaming tasks")}</span>
                <input
                  type="search"
                  value={search}
                  maxLength={100}
                  placeholder={tr("Search match, team, or broadcaster…")}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </label>
              <div
                className={controls.quickChips}
                role="group"
                aria-label={tr("Tasks")}
              >
                <FixtureFilterChip
                  label={tr("All matches")}
                  count={data.fixtures.length}
                  pressed={quickFilter === "all"}
                  onClick={() => setQuickFilter("all")}
                />
                {missingStreamerCount > 0 && (
                  <FixtureFilterChip
                    label={tr("Needs streamer")}
                    count={missingStreamerCount}
                    tone="warn"
                    pressed={quickFilter === "no_streamer"}
                    onClick={() => setQuickFilter("no_streamer")}
                  />
                )}
                {reconfirmCount > 0 && (
                  <FixtureFilterChip
                    label={tr("Needs reconfirmation")}
                    count={reconfirmCount}
                    tone="danger"
                    pressed={quickFilter === "reconfirm"}
                    onClick={() => setQuickFilter("reconfirm")}
                  />
                )}
                {conflictCount > 0 && (
                  <FixtureFilterChip
                    label={tr("Time conflict")}
                    count={conflictCount}
                    tone="warn"
                    pressed={quickFilter === "conflict"}
                    onClick={() => setQuickFilter("conflict")}
                  />
                )}
                {endedCount > 0 && (
                  <FixtureFilterChip
                    label={tr("Ended")}
                    count={endedCount}
                    pressed={quickFilter === "ended"}
                    onClick={() => setQuickFilter("ended")}
                  />
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {!filteredFixtures.length && (
        <p className="empty">{tr("No streaming tasks match these filters.")}</p>
      )}

      {useRoundGroups ? (
        <div className={controls.roundGroups}>
          {roundGroups.map((group) => {
            const collapsed = Boolean(collapsedRounds[group.name]);
            const missing = group.fixtures.filter(
              (f) => !f.assignment && f.status === "scheduled" && !f.completed,
            ).length;
            const reconfirm = group.fixtures.filter(
              (f) =>
                Boolean(f.assignment?.needsConfirmation) ||
                f.commentators.some((c) => c.needsConfirmation),
            ).length;
            const booked = group.fixtures.filter((f) =>
              Boolean(f.assignment),
            ).length;
            return (
              <section key={group.name} className={controls.roundSection}>
                <div className={`${styles.roundHead} ${controls.roundHead}`}>
                  <FixtureRoundToggle
                    name={group.name}
                    count={group.fixtures.length}
                    collapsed={collapsed}
                    onToggle={() =>
                      setCollapsedRounds((current) => ({
                        ...current,
                        [group.name]: !current[group.name],
                      }))
                    }
                  >
                    {missing > 0 && (
                      <span className={styles.slotPill} data-tone="warn">
                        {tr("Needs streamer")} · {missing}
                      </span>
                    )}
                    {reconfirm > 0 && (
                      <span className={styles.slotPill} data-tone="danger">
                        {tr("Needs reconfirmation")} · {reconfirm}
                      </span>
                    )}
                  </FixtureRoundToggle>
                  <span className={`muted small ${controls.roundProgress}`}>
                    {booked} / {group.fixtures.length} {tr("Streamer")}
                  </span>
                </div>
                {!collapsed && (
                  <ul className={styles.list}>
                    {group.fixtures.map((f) => (
                      <li key={f.id}>
                        <StreamingTask
                          slug={slug}
                          fixture={f}
                          data={data}
                          grouped
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      ) : (
        filteredFixtures.length > 0 && (
          <ul className={styles.list}>
            {filteredFixtures.map((f) => (
              <li key={f.id}>
                <StreamingTask
                  slug={slug}
                  fixture={f}
                  data={data}
                  detail={detail}
                />
              </li>
            ))}
          </ul>
        )
      )}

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
                | { userId: number }
                | { userId: number }[]
                | null;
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
