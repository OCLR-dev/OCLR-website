"use client";

import { useRef, useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import { CaptainStrategyMap } from "./captain-strategy-map";
import {
  captainStrategyNoteLimit,
  type CaptainStrategyWorkspace,
} from "@/lib/captain-strategy-model";
import { mappoolSlotOrder, type MappoolCategory } from "@/lib/mappool-model";
import { captainStrategyWrite } from "@/lib/player-workspace-contracts";
import { ConfirmDialog } from "./confirm-dialog";
import { useUnsavedWorkspace, useWorkspaceSave } from "./player-workspace-save";
import { SheetIcon } from "./sheet-icon";
import { WorkspaceTabs } from "./workspace-tabs";
import styles from "./captain-strategy.module.css";

type MapPlan = CaptainStrategyWorkspace["plan"]["maps"][number];
type MapEdit = Omit<MapPlan, "entryId">;
const unmarked: MapEdit = {
  action: "neutral",
  note: "",
  ex: false,
  playerIds: [],
};

export function CaptainStrategy({
  slug,
  data: initialData,
}: {
  slug: string;
  data: CaptainStrategyWorkspace;
}) {
  const tr = useAppTranslations();
  const [data, setData] = useState(initialData);
  const [notes, setNotes] = useState(data.plan.notes);
  const [mod, setMod] = useState<MappoolCategory | "all">("all");
  const [edits, setEdits] = useState(new Map<string, MapEdit>());
  const [loading, setLoading] = useState(false);
  const fetching = useRef(false);
  const [loadError, setLoadError] = useState("");
  const [showReceipt, setShowReceipt] = useState(false);
  const write = useWorkspaceSave(captainStrategyWrite, slug);
  const busy = loading || write.busy;
  const dirty = notes !== data.plan.notes || edits.size > 0;
  const { confirmDiscard, discardDialog } = useUnsavedWorkspace(dirty);

  const fixture = data.fixtures.find((item) => item.id === data.fixtureId);
  const savedMaps = new Map(data.plan.maps.map((row) => [row.entryId, row]));
  const rows = data.entries.map((entry) => {
    const { action, note, ex, playerIds } =
      edits.get(entry.id) ?? savedMaps.get(entry.id) ?? unmarked;
    return { entry, plan: { entryId: entry.id, action, note, ex, playerIds } };
  });
  const availableMods = mappoolSlotOrder.filter((category) =>
    data.entries.some((entry) => entry.category === category),
  );
  const actionLabels = {
    neutral: tr("Unmarked"),
    pick: tr("referee_neutral_pick"),
    ban: tr("Ban"),
  };

  type Selection = { fixtureId: string | null; poolId?: string | null };
  function load(selection?: Selection) {
    confirmDiscard(() => void loadStrategy(selection));
  }

  async function loadStrategy(selection?: Selection) {
    if (fetching.current || write.busy) return;
    fetching.current = true;
    setLoading(true);
    setLoadError("");
    setShowReceipt(false);
    const { fixtureId, poolId } = selection ?? data;
    const params = new URLSearchParams();
    if (fixtureId) params.set("fixtureId", fixtureId);
    if (poolId) params.set("poolId", poolId);
    try {
      const path = captainStrategyWrite.path.replace(
        "{edition}",
        encodeURIComponent(slug),
      );
      const read = () => fetch(`${path}?${params}`, { cache: "no-store" });
      let result = await read();
      if (!selection) {
        // On reload, keep the match if only its selected pool disappeared.
        for (const key of ["poolId", "fixtureId"]) {
          if (result.status !== 404) break;
          if (params.has(key)) {
            params.delete(key);
            result = await read();
          }
        }
      }
      if (!result.ok) throw new Error();
      const next: CaptainStrategyWorkspace = await result.json();
      setNotes(next.plan.notes);
      setEdits(new Map());
      setMod("all");
      setData(next);
    } catch {
      setLoadError(tr("Could not load this strategy. Please try again."));
    } finally {
      fetching.current = false;
      setLoading(false);
    }
  }

  function edit(entryId: string, row: MapEdit) {
    const previous = savedMaps.get(entryId) ?? unmarked;
    setEdits((current) => {
      const next = new Map(current);
      if (
        row.action === previous.action &&
        row.note === previous.note &&
        row.ex === previous.ex &&
        row.playerIds.length === previous.playerIds.length &&
        row.playerIds.every((id) => previous.playerIds.includes(id))
      )
        next.delete(entryId);
      else next.set(entryId, row);
      return next;
    });
    setShowReceipt(false);
  }

  async function save() {
    if (
      fetching.current ||
      busy ||
      data.readOnly ||
      !dirty ||
      !fixture ||
      !data.poolId
    )
      return;
    setLoadError("");
    setShowReceipt(true);
    const chosen = rows
      .map(({ plan }) => ({ ...plan, note: plan.note.trim() }))
      .filter(
        (row) =>
          row.action !== "neutral" ||
          row.note ||
          row.ex ||
          row.playerIds.length,
      );
    const draft = { notes: notes.trim(), maps: chosen };
    const version = await write.save({
      fixtureId: fixture.id,
      opponentId: fixture.opponentId,
      includesLineups: true,
      poolId: data.poolId,
      poolVersion: data.poolVersion,
      expectedVersion: data.plan.version,
      ...draft,
    });
    if (version === undefined) return;
    const plan = { version, ...draft };
    setData({ ...data, plan });
    setNotes(plan.notes);
    setEdits(new Map());
  }

  return (
    <div className={styles.workspace}>
      <ConfirmDialog {...discardDialog} />
      <div className={styles.selectors}>
        <label>
          {tr("Match")}
          <select
            value={data.fixtureId ?? ""}
            disabled={busy || !data.fixtures.length}
            onChange={(event) => load({ fixtureId: event.target.value })}
          >
            {!fixture && <option value="">—</option>}
            {data.fixtures.map((item) => (
              <option key={item.id} value={item.id}>
                {[item.roundName, item.label, item.opponentName]
                  .filter(Boolean)
                  .join(" · ")}
              </option>
            ))}
          </select>
        </label>
        <label>
          {tr("Published mappool")}
          <select
            value={data.poolId ?? ""}
            disabled={busy || !fixture || !data.pools.length}
            onChange={(event) =>
              load({
                fixtureId: data.fixtureId,
                poolId: event.target.value,
              })
            }
          >
            {!data.poolId && <option value="">—</option>}
            {data.pools.map((pool) => (
              <option key={pool.id} value={pool.id}>
                {[pool.roundName, pool.name].filter(Boolean).join(" · ")}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="button secondary"
          disabled={busy}
          aria-busy={loading}
          title={tr("Reload")}
          aria-label={tr("Reload")}
          onClick={() => load()}
        >
          <SheetIcon kind="reload" />
        </button>
      </div>
      {loadError && (
        <p className="notice" role="alert">
          {loadError}
        </p>
      )}
      {!fixture ? (
        <p className="notice">
          {tr(
            "Your team's matches will appear here once an opponent is confirmed.",
          )}
        </p>
      ) : !data.poolId ? (
        <p className="notice">{tr("No published mappools yet")}</p>
      ) : (
        <section
          key={`${fixture.id}/${data.poolId}`}
          className={styles.board}
          aria-label={tr("Ban/Pick workbench")}
          aria-busy={busy}
        >
          <header className={styles.heading}>
            <div>
              <h2>
                {tr("Strategy against {opponent}", {
                  opponent: fixture.opponentName,
                })}
              </h2>
              <p>
                <SheetIcon kind="shield" />
                {tr("Only your team's captain can view this plan.")}
              </p>
            </div>
            <div className={styles.counts}>
              <span data-action="pick">
                <SheetIcon kind="check" />
                {actionLabels.pick}{" "}
                <b>
                  {rows.filter(({ plan }) => plan.action === "pick").length}
                </b>
              </span>
              <span data-action="ban">
                <SheetIcon kind="ban" />
                {actionLabels.ban}{" "}
                <b>{rows.filter(({ plan }) => plan.action === "ban").length}</b>
              </span>
            </div>
          </header>
          <details className={styles.matchNotes}>
            <summary aria-label={tr("Match strategy notes")}>
              <SheetIcon kind="note" />
              <strong>{tr("Match strategy notes")}</strong>
              {notes && <span className={styles.excerpt}>{notes}</span>}
              <SheetIcon kind="expand" />
            </summary>
            <textarea
              rows={2}
              aria-label={tr("Match strategy notes")}
              maxLength={captainStrategyNoteLimit}
              value={notes}
              readOnly={data.readOnly}
              disabled={busy}
              onChange={(event) => {
                setNotes(event.target.value);
                setShowReceipt(false);
              }}
            />
          </details>
          {data.readOnly && (
            <p className={styles.readOnly}>
              {tr("This strategy is read-only.")}
            </p>
          )}
          {rows.length ? (
            <>
              <div className={styles.filters}>
                <WorkspaceTabs<MappoolCategory | "all">
                  id="strategy-mods"
                  label={tr("Mods")}
                  appearance="line"
                  value={mod}
                  items={[
                    { value: "all", label: tr("All beatmaps"), literal: true },
                    ...availableMods.map((value) => ({
                      value,
                      label: value,
                      literal: true,
                    })),
                  ]}
                  onChange={setMod}
                />
              </div>
              <div
                id="strategy-mods-panel"
                role="tabpanel"
                aria-labelledby={`strategy-mods-${mod}`}
              >
                <ul className={styles.mapList}>
                  {rows
                    .filter(
                      ({ entry }) => mod === "all" || entry.category === mod,
                    )
                    .map(({ entry, plan }) => (
                      <CaptainStrategyMap
                        key={entry.id}
                        entry={entry}
                        plan={plan}
                        roster={data.roster}
                        actionLabels={actionLabels}
                        readOnly={data.readOnly}
                        busy={busy}
                        onChange={(row) => edit(entry.id, row)}
                      />
                    ))}
                </ul>
              </div>
            </>
          ) : (
            <p className={styles.readOnly}>
              {tr("No beatmaps in this mappool yet.")}
            </p>
          )}
          {!data.readOnly && (dirty || showReceipt) && (
            <footer className={styles.footer}>
              <span
                role="status"
                className={
                  showReceipt && write.failed ? styles.error : undefined
                }
              >
                {write.busy
                  ? tr("Saving…")
                  : showReceipt && write.message
                    ? write.message
                    : dirty
                      ? tr("Unsaved changes")
                      : ""}
              </span>
              <button
                type="button"
                className="button"
                disabled={busy || !dirty}
                onClick={save}
              >
                <SheetIcon kind="save" />
                {tr("Save strategy")}
              </button>
            </footer>
          )}
        </section>
      )}
    </div>
  );
}
