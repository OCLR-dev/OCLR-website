"use client";

import { ReadOnlyFields } from "./staff-read-only";
import { useAppTranslations } from "@/i18n/shared";

import { useState } from "react";
import type { MappoolWorkspace } from "@/lib/mappool-reads";
import {
  mappoolBatchSelectionLimit,
  mappoolSlotOrder,
  compareMappoolSlots,
  slotLabel,
  moveMappoolEntries,
  type MappoolCategory,
} from "@/lib/mappool-model";
import { ConfirmMutation } from "./confirm-mutation";
type Pool = MappoolWorkspace["pools"][number];
export function MappoolBatch({
  url,
  pool,
  entries,
  mode,
  onFeedback,
}: {
  mode: "import" | "batch";
  url: string;
  pool: Pool;
  entries: MappoolWorkspace["entries"];
  onFeedback: (message: string, failed?: boolean) => void;
}) {
  const tr = useAppTranslations();

  const [text, setText] = useState("");
  const [importCategory, setImportCategory] = useState<MappoolCategory | null>(
    "NM",
  );
  const [selected, setSelected] = useState<string[]>([]);
  const [category, setCategory] = useState<MappoolCategory>("NM"),
    [position, setPosition] = useState("1");
  const [version, setVersion] = useState(pool.version);
  if (version !== pool.version) {
    setVersion(pool.version);
    setSelected([]);
  }
  const base = {
    poolId: pool.id,
    expectedVersion: pool.version,
    confirmed: true,
  };
  const orderedEntries =
    mode === "batch" ? entries.toSorted(compareMappoolSlots) : [];
  const selectedEntryIds = orderedEntries
    .filter((entry) => selected.includes(entry.id))
    .map((entry) => entry.id);
  const selectionSize = Math.min(entries.length, mappoolBatchSelectionLimit);
  const selectionFull = selected.length >= selectionSize;
  let movePreview: typeof entries = [],
    moveError = "";
  if (selected.length) {
    try {
      movePreview = moveMappoolEntries(
        entries,
        selectedEntryIds,
        category,
        Number(position),
      );
    } catch (error) {
      moveError = (error as Error).message;
    }
  }
  return (
    <ReadOnlyFields>
      <section className="mappool-batch">
        {mode === "import" && (
          <div className="form-stack mappool-studio-stack">
            <div className="form-stack mappool-studio-card">
              <h3>{tr("Import multiple beatmaps")}</h3>
              <p className="muted small">
                {tr(
                  "Paste up to 50 beatmap IDs or difficulty URLs. Rows with only a slot are skipped.",
                )}
              </p>
              <div className="mappool-form-grid">
                <label className="field mappool-import-category">
                  <span>{tr("Import category")}</span>
                  <select
                    value={importCategory ?? ""}
                    onChange={(event) =>
                      setImportCategory(
                        (event.target.value as MappoolCategory) || null,
                      )
                    }
                  >
                    <option value="">{tr("No category specified")}</option>
                    {mappoolSlotOrder.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </label>
                <details className="mappool-format-help">
                  <summary>{tr("Import format help")}</summary>
                  <p className="muted small">
                    {importCategory === null
                      ? tr(
                          "Include a slot on every beatmap row, for example NM1 4184799 or HD1 followed by a difficulty URL.",
                        )
                      : tr(
                          "Optional: prefix a row with NM1, HD1 or another explicit slot. Plain rows skip reserved slots.",
                        )}
                  </p>
                </details>
              </div>
              <label className="field">
                <span>{tr("Map rows")}</span>
                <textarea
                  aria-label={tr("Map rows")}
                  className="mappool-batch-textarea"
                  rows={6}
                  maxLength={16000}
                  value={text}
                  placeholder={
                    importCategory === null
                      ? "NM1 4184799\nHD1 https://osu.ppy.sh/beatmaps/123\nHR1 https://osu.ppy.sh/beatmapsets/2010589#osu/4184800"
                      : "4184799\nhttps://osu.ppy.sh/beatmaps/123\nhttps://osu.ppy.sh/beatmapsets/2010589#osu/4184800"
                  }
                  onChange={(event) => setText(event.target.value)}
                />
              </label>
              <div className="mappool-batch-bar">
                <ConfirmMutation
                  className="primary"
                  requireConfirmation={false}
                  loadingFeedback="button"
                  label={tr("Import beatmaps")}
                  title={tr("Import beatmaps")}
                  url={url}
                  disabled={!text.trim()}
                  onSuccess={() => {
                    setText((current) => (current === text ? "" : current));
                    onFeedback("Beatmap batch imported.");
                  }}
                  payload={{
                    ...base,
                    action: "batch_import",
                    text,
                    category: importCategory,
                  }}
                />
              </div>
            </div>
          </div>
        )}
        {mode === "batch" &&
          (entries.length > 0 ? (
            <div className="form-stack mappool-studio-stack">
              <div className="mappool-batch-header">
                <h3>{tr("Manage multiple map slots")}</h3>
                <p className="muted small">
                  {tr(
                    "Select up to 50 maps. Insert them at a position in the destination category; remaining maps shift and that category is renumbered.",
                  )}
                </p>
              </div>
              <div className="actions mappool-batch-toolbar">
                <button
                  type="button"
                  className="secondary"
                  disabled={selectionFull}
                  onClick={() =>
                    setSelected((current) =>
                      [
                        ...new Set([
                          ...current,
                          ...orderedEntries.map((entry) => entry.id),
                        ]),
                      ].slice(0, selectionSize),
                    )
                  }
                >
                  {entries.length > mappoolBatchSelectionLimit
                    ? tr("Select up to {count} maps", {
                        count: mappoolBatchSelectionLimit,
                      })
                    : tr("Select all visible maps")}
                </button>
                <button
                  type="button"
                  className="secondary"
                  disabled={!selected.length}
                  onClick={() => setSelected([])}
                >
                  {tr("Clear selection")}
                </button>
                <span className="mappool-selection-count small" role="status">
                  {tr("{count} maps selected", { count: selected.length })}
                </span>
              </div>
              {entries.length > mappoolBatchSelectionLimit && (
                <p className="muted small">
                  {tr(
                    "This pool has {total} maps. Bulk selection keeps your current selection and adds maps from the top of the list until {limit} are selected.",
                    {
                      total: entries.length,
                      limit: mappoolBatchSelectionLimit,
                    },
                  )}
                </p>
              )}
              <div className="table-scroll">
                <table>
                  <caption>{tr("Saved map selection")}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{tr("Select")}</th>
                      <th scope="col">{tr("Slot")}</th>
                      <th scope="col">{tr("Beatmap")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {orderedEntries.map((e) => (
                      <tr
                        key={e.id}
                        data-selected={
                          selected.includes(e.id) ? "true" : undefined
                        }
                      >
                        <td>
                          <input
                            type="checkbox"
                            aria-label={tr("Select {value0}", {
                              value0: slotLabel(e.category, e.position),
                            })}
                            checked={selected.includes(e.id)}
                            disabled={selectionFull && !selected.includes(e.id)}
                            onChange={(event) => {
                              const checked = event.target.checked;
                              setSelected((current) =>
                                checked
                                  ? [...current, e.id].slice(0, selectionSize)
                                  : current.filter((id) => id !== e.id),
                              );
                            }}
                          />
                        </td>
                        <th scope="row">
                          <strong
                            className="mappool-slot-badge"
                            data-category={e.category}
                          >
                            {slotLabel(e.category, e.position)}
                          </strong>
                        </th>
                        <td>
                          {e.metadata.artist} — {e.metadata.title} [
                          {e.metadata.difficulty}] · {e.beatmapId}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="mappool-batch-dock">
                <div className="filters mappool-batch-target">
                  <label className="field">
                    <span>{tr("Move to category")}</span>
                    <select
                      aria-label={tr("Move to category")}
                      value={category}
                      onChange={(e) =>
                        setCategory(e.target.value as MappoolCategory)
                      }
                    >
                      {mappoolSlotOrder.map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span>{tr("Insert at position")}</span>
                    <input
                      type="number"
                      min={1}
                      max={999}
                      value={position}
                      onChange={(e) => setPosition(e.target.value)}
                    />
                  </label>
                </div>
                <div className="actions mappool-batch-actions">
                  <ConfirmMutation
                    className="primary"
                    loadingFeedback="button"
                    requireConfirmation={false}
                    label={tr("Move / renumber selected")}
                    title={tr("Move map slots")}
                    description={tr(
                      "Insert the selected maps and renumber the destination category.",
                    )}
                    url={url}
                    disabled={!selected.length || !!moveError}
                    payload={{
                      ...base,
                      action: "batch_move",
                      entryIds: selectedEntryIds,
                      category,
                      position: Number(position),
                    }}
                  />
                  <ConfirmMutation
                    loadingFeedback="button"
                    requireConfirmation={false}
                    label={tr("Refresh selected metadata")}
                    title={tr("Refresh metadata")}
                    description={tr(
                      "Retrieve official metadata for every selected map; any failure leaves all saved maps unchanged.",
                    )}
                    url={url}
                    disabled={!selected.length}
                    payload={{
                      ...base,
                      action: "batch_refresh",
                      entryIds: selected,
                    }}
                  />
                  <ConfirmMutation
                    destructive
                    className="secondary destructive-action"
                    loadingFeedback="button"
                    label={tr("Remove selected maps")}
                    confirmLabel={tr("Remove selected maps")}
                    title={tr("Remove selected maps")}
                    description={tr(
                      "Remove {value0} selected map slots? This cannot be undone in the editor. Historical audit records are retained.",
                      { value0: selected.length },
                    )}
                    url={url}
                    disabled={!selected.length}
                    payload={{
                      ...base,
                      action: "batch_remove",
                      entryIds: selected,
                    }}
                  />
                </div>
              </div>
              {moveError && (
                <p className="error-text" role="status">
                  {moveError}
                </p>
              )}
              {movePreview.length > 0 && (
                <details className="mappool-preview-details" open>
                  <summary>
                    <span>{tr("Preview destination order")}</span>
                    <span className="mappool-selection-count">
                      {movePreview.length}
                    </span>
                  </summary>
                  <ol className="mappool-move-preview">
                    {movePreview.map((e) => {
                      const isSelected = selected.includes(e.id);
                      return (
                        <li
                          key={e.id}
                          data-selected={isSelected ? "true" : undefined}
                        >
                          <strong
                            className="mappool-slot-badge"
                            data-category={e.category}
                          >
                            {slotLabel(e.category, e.position)}
                          </strong>
                          <span className="mappool-move-title">
                            {e.metadata.artist} — {e.metadata.title}
                          </span>
                          <span className="mappool-move-bid">
                            {e.beatmapId}
                          </span>
                          {isSelected && (
                            <span className="mappool-move-selected">
                              {tr(" (selected)").trim().replace(/^\(|\)$/g, "")}
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                </details>
              )}
            </div>
          ) : (
            <p className="muted small">
              {tr(
                "No maps to select. Add beatmaps in Maps or Bulk import first.",
              )}
            </p>
          ))}
      </section>
    </ReadOnlyFields>
  );
}
