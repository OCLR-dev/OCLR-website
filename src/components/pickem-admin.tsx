"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useAppTranslations } from "@/i18n/shared";
import { formatDate } from "@/lib/editions";
import { pickemStatusText, pickemVoidText } from "@/lib/pickem-labels";
import { pickemBulkOpenLimit } from "@/lib/pickem-model";
import type { pickemAdminRead } from "@/lib/pickem";
import { ZonedDateInput } from "./zoned-date-input";
import { ConfirmDialog } from "./confirm-dialog";
import controls from "./compact-controls.module.css";
import styles from "./pickem.module.css";

type AdminData = Awaited<ReturnType<typeof pickemAdminRead>>;
type AdminFixture = AdminData["rows"][number];
type Action = "open" | "tighten" | "close" | "void";

export function PickemAdmin({ slug, data }: { slug: string; data: AdminData }) {
  const tr = useAppTranslations();
  const router = useRouter();
  const [round, setRound] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  const [selection, setSelection] = useState<string[]>([]);
  const [scoreEnabled, setScoreEnabled] = useState(false);
  const [opening, setOpening] = useState(false);
  const [toggleConfirmOpen, setToggleConfirmOpen] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const [bulkFeedback, setBulkFeedback] = useState<{
    error: boolean;
    text: string;
  } | null>(null);
  const rounds = new Map(data.rows.map((row) => [row.roundId, row.round]));

  const rows = data.rows.filter((row) => !round || row.roundId === round);
  const eligible = rows.filter(
    (row) => !row.window && !row.reason && row.scheduledAt,
  );
  const eligibleIds = new Set(eligible.map((row) => row.id));
  const selected = eligible.filter((row) => selection.includes(row.id));
  const allSelected =
    eligible.length > 0 && selected.length === eligible.length;
  const busy = pending || opening || refreshing;

  async function bulkOpen() {
    if (busy || !selected.length || selected.length > pickemBulkOpenLimit)
      return;
    setOpening(true);
    setBulkFeedback(null);
    try {
      const response = await fetch(
        `/api/admin/tournaments/${slug}/pickem/fixtures`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fixtures: selected.map(({ id, fixtureVersion }) => ({
              fixtureId: id,
              fixtureVersion,
            })),
            scoreEnabled,
          }),
        },
      );
      if (!response.ok) {
        setBulkFeedback({
          error: true,
          text:
            response.status === 400 ||
            response.status === 404 ||
            response.status === 409
              ? tr(
                  "A selected match can no longer be opened. Review the selection and try again.",
                )
              : tr("Could not save the setting. Try again."),
        });
      } else {
        const { opened } = (await response.json()) as { opened: number };
        setSelection([]);
        setBulkFeedback({
          error: false,
          text: tr(
            "{count, plural, one {Opened predictions for # match.} other {Opened predictions for # matches.}}",
            { count: opened },
          ),
        });
      }
    } catch {
      setBulkFeedback({
        error: true,
        text: tr("Could not save the setting. Try again."),
      });
    } finally {
      setOpening(false);
      startRefresh(() => router.refresh());
    }
  }

  async function toggle() {
    if (busy) return;
    setPending(true);
    setError(false);
    try {
      const response = await fetch(
        `/api/admin/tournaments/${slug}/pickem/settings`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            enabled: !data.settings.enabled,
            expectedVersion: data.settings.version,
          }),
        },
      );
      if (!response.ok) throw new Error("settings");
    } catch {
      setError(true);
    } finally {
      router.refresh();
      setPending(false);
    }
  }

  return (
    <div className={styles.page}>
      <section className={styles.adminSettings}>
        <div>
          <h2>{tr("Prediction settings")}</h2>
          <span
            className={styles.status}
            data-status={data.settings.enabled ? "open" : undefined}
          >
            {data.settings.enabled
              ? tr("Match predictions enabled")
              : tr("Match predictions disabled")}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setToggleConfirmOpen(true)}
          disabled={busy || (!data.published && !data.settings.enabled)}
          aria-busy={pending}
          className={
            data.settings.enabled
              ? `secondary ${styles.adminCompactButton}`
              : styles.adminCompactButton
          }
        >
          {data.settings.enabled
            ? tr("Disable match predictions")
            : tr("Enable match predictions")}
        </button>
        <ConfirmDialog
          open={toggleConfirmOpen}
          title={
            data.settings.enabled
              ? tr("Disable match predictions")
              : tr("Enable match predictions")
          }
          description={
            data.settings.enabled
              ? tr("Disable match predictions for this season?")
              : tr("Enable match predictions for this season?")
          }
          confirmLabel={
            data.settings.enabled
              ? tr("Disable match predictions")
              : tr("Enable match predictions")
          }
          destructive={data.settings.enabled}
          pending={pending}
          onCancel={() => setToggleConfirmOpen(false)}
          onConfirm={() => {
            setToggleConfirmOpen(false);
            void toggle();
          }}
        />
        {data.settings.version === 0 && data.preset !== undefined && (
          <p>
            {data.preset
              ? tr(
                  "Predictions were enabled in the source season. Confirm here after publication to enable them.",
                )
              : tr("Predictions were disabled in the source season.")}
          </p>
        )}
        {!data.published && (
          <p>{tr("Publish the tournament before opening predictions.")}</p>
        )}
        {error && (
          <p role="alert" className={styles.problem}>
            {tr("Could not save the setting. Try again.")}
          </p>
        )}
      </section>
      <div className={styles.adminToolbarCard}>
        <div className={styles.adminToolbar}>
          <label className={styles.adminFilter}>
            <span>{tr("Rounds")}</span>
            <select
              value={round}
              disabled={busy}
              onChange={(event) => {
                setRound(event.target.value);
                setSelection([]);
                setBulkFeedback(null);
              }}
            >
              <option value="">{tr("All")}</option>
              {[...rounds].map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          {eligible.length > 0 && (
            <div className={styles.adminToolbarActions}>
              <label className={styles.adminCheckPill}>
                <input
                  type="checkbox"
                  checked={allSelected}
                  ref={(input) => {
                    if (input)
                      input.indeterminate = selected.length > 0 && !allSelected;
                  }}
                  disabled={busy}
                  onChange={(event) =>
                    setSelection(event.target.checked ? [...eligibleIds] : [])
                  }
                />
                <span>{tr("Select all eligible matches")}</span>
              </label>
              <label className={styles.adminCheckPill}>
                <input
                  type="checkbox"
                  checked={scoreEnabled}
                  disabled={busy}
                  onChange={(event) => setScoreEnabled(event.target.checked)}
                />
                <span>{tr("Allow score predictions")}</span>
              </label>
              <button
                type="button"
                className={styles.adminBulkButton}
                disabled={
                  busy ||
                  !selected.length ||
                  selected.length > pickemBulkOpenLimit
                }
                onClick={() => void bulkOpen()}
                aria-busy={opening}
              >
                {tr("Open selected predictions ({count})", {
                  count: selected.length,
                })}
              </button>
            </div>
          )}
        </div>
        {(selected.length > 0 || bulkFeedback) && (
          <div className={styles.adminToolbarFooter}>
            {selected.length > 0 && (
              <p className={styles.adminBatchCaption}>
                {selected.length > pickemBulkOpenLimit
                  ? tr("Select up to {count} matches at a time.", {
                      count: pickemBulkOpenLimit,
                    })
                  : tr("Predictions close at each match’s scheduled start.")}
              </p>
            )}
            {bulkFeedback && (
              <p
                role={bulkFeedback.error ? "alert" : "status"}
                className={
                  bulkFeedback.error ? styles.problem : styles.adminBatchCaption
                }
              >
                {bulkFeedback.text}
              </p>
            )}
          </div>
        )}
      </div>
      {!rows.length && (
        <p className={styles.muted}>{tr("No matches match these filters.")}</p>
      )}
      <ul
        className={styles.adminRows}
        data-selectable={eligible.length > 0 ? "true" : undefined}
      >
        {rows.map((row) => (
          <li key={row.id}>
            {eligibleIds.has(row.id) && (
              <label className={styles.adminSelection}>
                <input
                  type="checkbox"
                  checked={selection.includes(row.id)}
                  disabled={busy}
                  aria-label={tr("Select match {name}", { name: row.label })}
                  onChange={(event) => {
                    const checked = event.target.checked;
                    setSelection((previous) =>
                      checked
                        ? [...previous, row.id]
                        : previous.filter((id) => id !== row.id),
                    );
                  }}
                />
              </label>
            )}
            <AdminRow
              key={`${row.fixtureVersion}-${row.window?.id}-${row.window?.version}`}
              slug={slug}
              row={row}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

function AdminRow({ slug, row }: { slug: string; row: AdminFixture }) {
  const tr = useAppTranslations();
  const router = useRouter();
  const active = row.window;
  const [closesAt, setClosesAt] = useState(active?.closesAt ?? row.scheduledAt);
  const [valid, setValid] = useState(false);
  const deadline = Date.parse(closesAt ?? "");
  const limit = Date.parse(active?.closesAt ?? row.scheduledAt ?? "");
  const canSaveDeadline =
    valid && (active ? deadline < limit : deadline <= limit);
  const [scoreEnabled, setScoreEnabled] = useState(false);
  const [pending, setPending] = useState(false);
  const [confirmAction, setConfirmAction] = useState<"close" | "void" | null>(
    null,
  );
  const [error, setError] = useState("");
  const disabledReason =
    row.reason === "unpublished"
      ? tr("Publish the teams and match first.")
      : row.reason === "schedule"
        ? tr("Confirm the match time first.")
        : row.reason === "started"
          ? tr("This match has already started.")
          : row.reason === "rules"
            ? tr("Configure the round scoring rules first.")
            : null;
  const series = row.rules?.series;

  async function save(action: Action) {
    if (pending) return;
    setPending(true);
    setError("");
    const body =
      action === "open"
        ? { action, closesAt, scoreEnabled, fixtureVersion: row.fixtureVersion }
        : {
            action,
            ...(action === "tighten" ? { closesAt } : {}),
            windowId: active?.id,
            expectedVersion: active?.version,
          };
    try {
      const result = await fetch(
        `/api/admin/tournaments/${slug}/pickem/fixtures/${row.id}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
      );
      if (!result.ok) {
        setError(
          result.status === 409
            ? tr("This match changed. Refresh and try again.")
            : tr("Could not save the setting. Check the deadline."),
        );
        return;
      }
      router.refresh();
    } catch {
      setError(tr("Could not save the setting. Try again."));
    } finally {
      setPending(false);
    }
  }

  return (
    <details className={styles.adminRow}>
      <summary>
        <span className={styles.adminMatch}>
          <strong>{row.label}</strong>
          <span>
            {row.round} ·{" "}
            {row.home && row.away
              ? `${row.home} vs ${row.away}`
              : tr("To be announced")}
          </span>
        </span>
        <span className={styles.adminMatchMeta}>
          {row.scheduledAt && (
            <time dateTime={row.scheduledAt}>
              {formatDate(row.scheduledAt, row.timeZone, tr.locale)}
            </time>
          )}
          {active?.status && (
            <span className={styles.status} data-status={active.status}>
              {pickemStatusText(tr, active.status)}
            </span>
          )}
        </span>
      </summary>
      <div className={styles.adminRowBody}>
        {(series || active) && (
          <div className={styles.adminMetaStrip}>
            {series && (
              <span className={styles.adminMetaChip}>
                {series.type === "first_to"
                  ? tr("First to {wins} map wins", { wins: series.wins })
                  : tr("{count} fixed maps", { count: series.count })}
              </span>
            )}
            {active && (
              <>
                <span className={styles.adminMetaChip}>
                  {tr("Pick deadline")} ·{" "}
                  <time dateTime={active.closesAt}>
                    {formatDate(active.closesAt, row.timeZone, tr.locale)}
                  </time>
                </span>
                <span
                  className={styles.adminMetaChip}
                  data-tone={active.scoreEnabled ? "accent" : undefined}
                >
                  {active.scoreEnabled
                    ? tr("Score picks enabled")
                    : tr("Results only")}
                </span>
              </>
            )}
            {active?.count !== null && active?.count !== undefined && (
              <span className={styles.adminMetaChip}>
                {tr("Total predictions")} · <strong>{active.count}</strong>
              </span>
            )}
            {active?.result && (
              <span className={styles.adminMetaChip} data-tone="accent">
                {tr("Official result")} ·{" "}
                <strong>
                  {active.result.outcomeKey === "draw"
                    ? tr("Draw")
                    : active.result.outcomeKey === "home"
                      ? row.home
                      : row.away}
                </strong>
              </span>
            )}
          </div>
        )}
        {!active && disabledReason && (
          <p className={styles.adminNotice}>{disabledReason}</p>
        )}
        {row.lastVoid && !active && (
          <p className={styles.adminNotice}>
            {pickemVoidText(tr, row.lastVoid)}
          </p>
        )}
        {((!active && !disabledReason) || active?.status === "open") && (
          <div className={styles.adminDeadlineBox}>
            <div
              className={`${styles.adminDeadlineControls} ${controls.fields}`}
            >
              <ZonedDateInput
                label={tr("Pick deadline")}
                value={closesAt}
                timeZone={row.timeZone}
                onChange={setClosesAt}
                onValidityChange={setValid}
              />
              {!active && !disabledReason && (
                <button
                  type="button"
                  className={controls.primary}
                  disabled={pending || !canSaveDeadline}
                  onClick={() => void save("open")}
                >
                  {tr("Open predictions")}
                </button>
              )}
              {active?.status === "open" && (
                <button
                  type="button"
                  className={controls.primary}
                  disabled={pending || !canSaveDeadline}
                  onClick={() => void save("tighten")}
                >
                  {tr("Set earlier deadline")}
                </button>
              )}
            </div>
            {!active && !disabledReason && (
              <label className="check-field">
                <input
                  type="checkbox"
                  checked={scoreEnabled}
                  onChange={(event) => setScoreEnabled(event.target.checked)}
                />{" "}
                {tr("Allow score predictions")}
              </label>
            )}
            {valid && deadline > limit && (
              <p role="alert" className={styles.problem}>
                {active
                  ? tr("Choose a time earlier than the current deadline.")
                  : tr("Choose a deadline at or before the match start.")}
              </p>
            )}
          </div>
        )}
        <div className={styles.adminActions}>
          {active?.status === "open" && (
            <button
              type="button"
              className={controls.secondary}
              disabled={pending}
              onClick={() => setConfirmAction("close")}
            >
              {tr("Close now")}
            </button>
          )}
          {active && (
            <button
              type="button"
              disabled={pending}
              className={controls.danger}
              onClick={() => setConfirmAction("void")}
            >
              {tr("Void predictions")}
            </button>
          )}
          <Link
            className={styles.adminDetailsLink}
            href={`/admin/tournaments/${slug}/matches/${row.id}`}
          >
            <span>{tr("Open match")}</span>
            <span aria-hidden="true">↗</span>
          </Link>
        </div>
        <ConfirmDialog
          open={confirmAction !== null}
          title={
            confirmAction === "void"
              ? tr("Void match predictions?")
              : tr("Close predictions now?")
          }
          description={
            confirmAction === "void"
              ? tr("Void predictions for {match}?", { match: row.label })
              : tr("Close predictions for {match} now?", { match: row.label })
          }
          confirmLabel={
            confirmAction === "void"
              ? tr("Void predictions")
              : tr("Close predictions now")
          }
          destructive={confirmAction === "void"}
          pending={pending}
          onCancel={() => setConfirmAction(null)}
          onConfirm={() => {
            const action = confirmAction;
            setConfirmAction(null);
            if (action) void save(action);
          }}
        />
        {error && (
          <p role="alert" className={styles.problem}>
            {error}
          </p>
        )}
      </div>
    </details>
  );
}
