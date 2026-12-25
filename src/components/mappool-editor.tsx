"use client";
import {
  competitionStages,
  competitionStageLabel,
} from "@/lib/competition-stage";
import { ExhibitionPoolImport } from "./exhibition-pool-import";
import {
  StaffReadOnlyContext,
  ReadOnlyFields,
  useStaffReadOnly,
  MutationButton,
} from "./staff-read-only";

import { useAppTranslations } from "@/i18n/shared";
import { useSlideOverMotion } from "./use-slide-over-motion";

import { WorkspaceTabs } from "./workspace-tabs";
import { selectFragment, useUrlFragment } from "./url-fragment";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";
import type { MappoolWorkspace } from "@/lib/mappool-reads";
import type { MappoolEntrySkillsetEditorData } from "@/lib/mappool-entry-skillsets";
import type { SkillsetTag } from "@/lib/mappool-skillsets";
import type { MappoolSuggesterEditorData } from "@/lib/mappool-suggesters";
import type { CandidateComments } from "@/lib/mappool-workbench-reads";
import { CandidateSkillsets } from "./candidate-skillsets";
import { usePendingRefresh } from "./use-pending-refresh";
import {
  buildCategorySlots,
  mappoolSlotOrder,
  maxPlannedSlotsPerCategory,
  normalizePlannedSlotCounts,
  plannedSlotCount,
  totalPlannedSlotCount,
  difficultyConfigurations,
  type DifficultyConfiguration,
  type MappoolCategory,
  type PlannedSlotCounts,
  categoryNames,
  fmModeNames,
  slotDiscussionKey,
  slotLabel,
  parseBeatmapId,
  type BeatmapSnapshot,
} from "@/lib/mappool-model";
import { ConfirmMutation } from "./confirm-mutation";
import { Avatar } from "./avatar";
import { PublicLinkSettings, RecordingSettings } from "./recording-settings";
import { MappoolOrder } from "./mappool-order";
import { MappoolBatch } from "./mappool-batch";
import { MappoolWorkbenchImport } from "./mappool-workbench-import";
import { BeatmapPreview } from "./beatmap-preview";
import { MappoolReplays } from "./mappool-replays";
import { MappoolReplayViewer } from "./mappool-replay-viewer";
import { MappoolSuggester } from "./mappool-suggester";
import { MappoolActionIcon } from "./mappool-action-icon";
import { MappoolCommentTray } from "./mappool-comment-tray";
import {
  DraftMappoolDiscussion,
  type DiscussionTab,
  type DraftDiscussionAccess,
  type DraftDiscussionRecentComment,
  type SlotBackupAccess,
  type SlotBackupItem,
  type SlotDiscussionAccess,
} from "./draft-mappool-discussion";
import showcaseStyles from "./mappool-showcase-access.module.css";
import "./mappool-mod-palette.css";
import "./mappool-row-layout.css";
import "./mappool-editor.css";
type Pool = MappoolWorkspace["pools"][number];
type Entry = MappoolWorkspace["entries"][number];
type BackupPromotion = Pick<SlotBackupItem, "id" | "beatmapId">;
type ModView = MappoolCategory | "all";
type Change = { url: string };
const stackedDiscussionQuery = "(max-width: 1220px)";

function poolAnchor(poolId: string, category?: ModView) {
  return `pool-${poolId}${category ? `/${category}` : ""}`;
}

function Save({
  change,
  label,
  description,
  className,
  icon,
  errorTarget,
  payload,
  disabled = false,
  onSuccess,
}: {
  change: Change;
  label: string;
  description?: string;
  className?: string;
  icon?: ReactNode;
  errorTarget?: HTMLElement | null;
  payload: Record<string, unknown>;
  disabled?: boolean;
  onSuccess?: () => void;
}) {
  return (
    <ConfirmMutation
      className={className}
      loadingFeedback={icon ? "button" : "region"}
      icon={icon}
      errorTarget={errorTarget}
      disabled={disabled}
      onSuccess={onSuccess}
      requireConfirmation={["pool_publish", "entry_remove"].includes(
        String(payload.action),
      )}
      label={label}
      title={label}
      description={description}
      url={change.url}
      payload={{ ...payload, confirmed: true }}
    />
  );
}
function CreatePool({
  change,
  roundId,
  onSuccess,
}: {
  change: Change;
  roundId: string;
  onSuccess: () => void;
}) {
  const tr = useAppTranslations();

  const [name, setName] = useState("");
  return (
    <ReadOnlyFields>
      <div className="form-stack">
        <label className="field">
          <span>{tr("New pool name")}</span>
          <input
            value={name}
            maxLength={80}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <Save
          change={change}
          label={tr("Create draft pool")}
          onSuccess={onSuccess}
          payload={{ action: "pool_create", roundId, name }}
        />
      </div>
    </ReadOnlyFields>
  );
}
function PoolSettings({ change, pool }: { change: Change; pool: Pool }) {
  const tr = useAppTranslations();

  const [name, setName] = useState(pool.name);
  const [referenceSr, setReferenceSr] = useState(pool.referenceSr ?? null);
  const referenceSrErrorId = useId();
  const invalidReferenceSr = Number.isNaN(referenceSr);
  const isDirty =
    name !== pool.name ||
    (!invalidReferenceSr && (referenceSr ?? null) !== (pool.referenceSr ?? null));
  return (
    <ReadOnlyFields>
      <section
        className="mappool-settings-card"
        aria-label={tr("Pool settings")}
      >
        <div className="mappool-settings-head">
          <h4>{tr("Pool settings")}</h4>
        </div>
        <div className="mappool-settings-body">
          <div className="mappool-form-grid mappool-settings-grid">
            <label className="field">
              <span>{tr("Pool name")}</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={80}
              />
            </label>
            <label className="field">
              <span>{tr("Reference star rating (SR, optional)")}</span>
              <div className="mappool-sr-input">
                <input
                  type="number"
                  min={0}
                  step="any"
                  placeholder="5.80"
                  defaultValue={pool.referenceSr ?? ""}
                  aria-invalid={invalidReferenceSr || undefined}
                  aria-describedby={
                    invalidReferenceSr ? referenceSrErrorId : undefined
                  }
                  onInput={({
                    currentTarget: { value, valueAsNumber, validity },
                  }) => {
                    setReferenceSr(
                      validity.valid
                        ? value === ""
                          ? null
                          : valueAsNumber
                        : NaN,
                    );
                  }}
                />
                <span className="mappool-sr-unit" aria-hidden="true">
                  SR
                </span>
              </div>
            </label>
          </div>
          {invalidReferenceSr && (
            <p id={referenceSrErrorId} className="error small">
              {tr("Enter a nonnegative star rating.")}
            </p>
          )}
        </div>
        <div className="mappool-settings-footer">
          <span className="mappool-dirty-indicator" aria-live="polite">
            {isDirty ? (
              <>
                <span className="mappool-dirty-dot" aria-hidden="true" />
                {tr("Unsaved changes")}
              </>
            ) : null}
          </span>
          <Save
            change={change}
            className="primary mappool-settings-save-btn"
            label={tr("Save pool settings")}
            disabled={invalidReferenceSr}
            payload={{
              action: "pool_settings",
              poolId: pool.id,
              expectedVersion: pool.version,
              name,
              referenceSr,
            }}
          />
        </div>
      </section>
    </ReadOnlyFields>
  );
}
function PoolDangerZone({
  change,
  pool,
  roundName,
  entries,
  slotCommentCount,
  slotBackupCount,
  hasSlotCounts,
  onDeleted,
}: {
  change: Change;
  pool: Pool;
  roundName: string;
  entries: Entry[];
  slotCommentCount: number;
  slotBackupCount: number;
  hasSlotCounts: boolean;
  onDeleted: () => void;
}) {
  const tr = useAppTranslations();
  const replayCount = entries.reduce(
    (sum, entry) => sum + (entry.replayCount ?? 0),
    0,
  );
  const plannedCount = totalPlannedSlotCount(pool.plannedSlotCounts);
  return (
    <ReadOnlyFields>
      <section className="mappool-danger-card" aria-label={tr("Danger zone")}>
        <div className="mappool-danger-head">
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
            <line x1="12" y1="9" x2="12" y2="13" />
            <line x1="12" y1="17" x2="12.01" y2="17" />
          </svg>
          <h4>{tr("Danger zone")}</h4>
        </div>
        <div className="mappool-danger-body">
          <div className="mappool-danger-copy">
            <p className="mappool-danger-title">{tr("Delete draft mappool")}</p>
            <p className="muted small">
              {tr(
                "Permanently delete this unpublished draft mappool and its pool-specific data. The round, selection workbench candidates, and audit history are preserved.",
              )}
            </p>
          </div>
          <ConfirmMutation
            className="secondary destructive-action mappool-danger-btn"
            destructive
            label={tr("Delete draft mappool")}
            confirmLabel={tr("Delete draft mappool")}
            title={tr("Delete draft mappool “{name}”?", { name: pool.name })}
            description={tr(
              "This cannot be undone. Published, locked, or fixture- and result-referenced mappools cannot be deleted.",
            )}
            url={change.url}
            canConfirm={replayCount === 0}
            payload={{
              action: "pool_delete",
              poolId: pool.id,
              expectedVersion: pool.version,
              confirmed: true,
            }}
            onSuccess={onDeleted}
          >
            <div className="mappool-delete-summary">
              <div className="mappool-delete-target">
                <span className="mappool-delete-target-label">
                  {tr("Selected draft mappool")}
                </span>
                <strong className="mappool-delete-target-name">
                  {pool.name}
                </strong>
                <span className="muted small">
                  {roundName} · {tr("Draft")}
                </span>
              </div>
              <div className="mappool-delete-section">
                <p className="mappool-delete-section-title">
                  {tr("Content to be removed")}
                </p>
                <ul className="mappool-delete-list">
                  <li>
                    {entries.length > 0
                      ? tr("{count} maps in this draft mappool", {
                          count: entries.length,
                        })
                      : tr("Empty draft mappool (0 maps)")}
                  </li>
                  <li>
                    {plannedCount > 0
                      ? tr(
                          "Pool settings, planned slot counts ({count}), and saved mappack link",
                          { count: plannedCount },
                        )
                      : tr(
                          "Pool settings, planned slot counts, and saved mappack link",
                        )}
                  </li>
                  {hasSlotCounts ? (
                    <>
                      {slotCommentCount > 0 && (
                        <li>
                          {tr("{count} slot comments in this pool", {
                            count: slotCommentCount,
                          })}
                        </li>
                      )}
                      {slotBackupCount > 0 && (
                        <li>
                          {tr("{count} slot backup maps in this pool", {
                            count: slotBackupCount,
                          })}
                        </li>
                      )}
                    </>
                  ) : (
                    <li>
                      {tr(
                        "Any slot comments and slot backup maps in this pool",
                      )}
                    </li>
                  )}
                </ul>
              </div>
              {replayCount > 0 && (
                <p role="alert" className="notice error-text">
                  {tr(
                    "Remove replay attachments from this draft mappool before deleting it.",
                  )}
                </p>
              )}
              <p className="mappool-delete-keep">
                {tr(
                  "Preserved: Round “{round}”, selection workbench candidates, and audit history.",
                  { round: roundName },
                )}
              </p>
            </div>
          </ConfirmMutation>
        </div>
      </section>
    </ReadOnlyFields>
  );
}
function PoolSlotCountsPlanner({
  change,
  pool,
  entries,
  onSuccess,
  onCancel,
}: {
  change: Change;
  pool: Pool;
  entries: Entry[];
  onSuccess?: () => void;
  onCancel?: () => void;
}) {
  const tr = useAppTranslations();
  const [counts, setCounts] = useState<Record<MappoolCategory, number>>(() => ({
    NM: plannedSlotCount(pool.plannedSlotCounts, "NM"),
    HD: plannedSlotCount(pool.plannedSlotCounts, "HD"),
    HR: plannedSlotCount(pool.plannedSlotCounts, "HR"),
    DT: plannedSlotCount(pool.plannedSlotCounts, "DT"),
    FM: plannedSlotCount(pool.plannedSlotCounts, "FM"),
    TB: plannedSlotCount(pool.plannedSlotCounts, "TB"),
  }));

  function updateCount(category: MappoolCategory, next: number) {
    const clamped = Math.max(
      0,
      Math.min(maxPlannedSlotsPerCategory, Math.floor(next) || 0),
    );
    setCounts((previous) => ({ ...previous, [category]: clamped }));
  }

  function applyPreset(preset: PlannedSlotCounts) {
    setCounts({
      NM: plannedSlotCount(preset, "NM"),
      HD: plannedSlotCount(preset, "HD"),
      HR: plannedSlotCount(preset, "HR"),
      DT: plannedSlotCount(preset, "DT"),
      FM: plannedSlotCount(preset, "FM"),
      TB: plannedSlotCount(preset, "TB"),
    });
  }

  const normalized = normalizePlannedSlotCounts(counts);
  const totalPlanned = totalPlannedSlotCount(normalized);
  const groupPreset: PlannedSlotCounts = {
    NM: 6,
    HD: 3,
    HR: 3,
    DT: 3,
    FM: 2,
    TB: 1,
  };
  const knockoutPreset: PlannedSlotCounts = {
    NM: 6,
    HD: 3,
    HR: 3,
    DT: 4,
    FM: 3,
    TB: 1,
  };
  const matchesPreset = (preset: PlannedSlotCounts) =>
    mappoolSlotOrder.every(
      (mod) => counts[mod] === plannedSlotCount(preset, mod),
    );
  const isGroupPreset = matchesPreset(groupPreset);
  const isKnockoutPreset = matchesPreset(knockoutPreset);
  const isPlanDirty = mappoolSlotOrder.some(
    (mod) => counts[mod] !== plannedSlotCount(pool.plannedSlotCounts, mod),
  );
  let totalEmpty = 0;
  const overflowLabels: string[] = [];

  for (const mod of mappoolSlotOrder) {
    const modEntries = entries.filter((entry) => entry.category === mod);
    const maxPos = modEntries.reduce((max, entry) => Math.max(max, entry.position), 0);
    const planned = counts[mod];
    const filledSet = new Set(modEntries.map((entry) => entry.position));
    for (let pos = 1; pos <= planned; pos++) {
      if (!filledSet.has(pos)) totalEmpty++;
    }
    if (planned > 0 && maxPos > planned) {
      overflowLabels.push(slotLabel(mod, maxPos));
    }
  }

  return (
    <ReadOnlyFields>
      <section
        className="mappool-capacity-panel"
        aria-label={tr("Plan slot sizes")}
      >
        <div className="mappool-capacity-head">
          <div className="mappool-capacity-title">
            <h4>{tr("Plan mod slot counts")}</h4>
            <p className="muted small">
              {tr(
                "Set planned slot counts per mod for this pool. Empty pending slots are for staff planning only and never appear in public pools.",
              )}
            </p>
          </div>
          <div className="mappool-capacity-presets">
            <button
              type="button"
              className="secondary mappool-capacity-preset-btn"
              data-active={isGroupPreset ? "true" : undefined}
              onClick={() => applyPreset(groupPreset)}
            >
              {tr("Group preset (6/3/3/3/2/1)")}
            </button>
            <button
              type="button"
              className="secondary mappool-capacity-preset-btn"
              data-active={isKnockoutPreset ? "true" : undefined}
              onClick={() => applyPreset(knockoutPreset)}
            >
              {tr("Knockout preset (6/3/3/4/3/1)")}
            </button>
            <button
              type="button"
              className="secondary mappool-capacity-preset-btn mappool-capacity-clear-btn"
              onClick={() => applyPreset({})}
            >
              {tr("Clear plan")}
            </button>
          </div>
        </div>
        <div className="mappool-capacity-body">
          <div className="mappool-capacity-grid">
            {mappoolSlotOrder.map((mod) => {
              const modEntries = entries.filter((entry) => entry.category === mod);
              const filled = modEntries.length;
              const maxPos = modEntries.reduce(
                (max, entry) => Math.max(max, entry.position),
                0,
              );
              const planned = counts[mod];
              const filledSet = new Set(modEntries.map((entry) => entry.position));
              let pendingInMod = 0;
              for (let pos = 1; pos <= planned; pos++) {
                if (!filledSet.has(pos)) pendingInMod++;
              }
              const hasOverflow = planned > 0 && maxPos > planned;
              const isDone = planned > 0 && pendingInMod === 0 && !hasOverflow;
              const filledWithinPlan = planned - pendingInMod;
              const progressPct =
                planned > 0
                  ? Math.min(100, Math.round((filledWithinPlan / planned) * 100))
                  : 0;
              const statusState = hasOverflow
                ? "warn"
                : isDone
                  ? "done"
                  : planned > 0
                    ? "pending"
                    : "idle";
              return (
                <div
                  key={mod}
                  className={`mappool-capacity-mod-card${hasOverflow ? " is-warn" : ""}`}
                  data-category={mod}
                >
                  <div className="mappool-capacity-mod-top">
                    <div className="mappool-capacity-mod-id">
                      <span className="mappool-slot-badge" data-category={mod}>
                        {mod}
                      </span>
                      {planned > 0 && (
                        <span className="mappool-capacity-mod-range">
                          {`${slotLabel(mod, 1)}–${slotLabel(mod, planned)}`}
                        </span>
                      )}
                    </div>
                    <span
                      className="mappool-capacity-mod-status"
                      data-state={statusState}
                    >
                      {hasOverflow
                        ? tr("Filled up to #{pos}", { pos: maxPos })
                        : isDone
                          ? `${filled}/${planned} ✓`
                          : planned > 0
                            ? tr("Pending {count}", { count: pendingInMod })
                            : tr("Not set")}
                    </span>
                  </div>
                  <div className="mappool-capacity-stepper">
                    <button
                      type="button"
                      className="secondary"
                      aria-label={tr("Decrease {mod} slots", { mod })}
                      disabled={planned <= 0}
                      onClick={() => updateCount(mod, planned - 1)}
                    >
                      −
                    </button>
                    <input
                      type="number"
                      min={0}
                      max={maxPlannedSlotsPerCategory}
                      aria-label={tr("{mod} planned slots", { mod })}
                      value={planned}
                      onChange={(event) =>
                        updateCount(mod, Number(event.target.value))
                      }
                    />
                    <button
                      type="button"
                      className="secondary"
                      aria-label={tr("Increase {mod} slots", { mod })}
                      disabled={planned >= maxPlannedSlotsPerCategory}
                      onClick={() => updateCount(mod, planned + 1)}
                    >
                      +
                    </button>
                  </div>
                  <div
                    className="mappool-capacity-progress"
                    aria-hidden="true"
                  >
                    <div
                      className="mappool-capacity-progress-fill"
                      data-state={statusState}
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                  <div
                    className={`mappool-capacity-mod-foot${hasOverflow ? " is-warn" : ""}`}
                  >
                    <span>{tr("Filled {count}", { count: filled })}</span>
                    <span>
                      {planned > 0 ? `${filled} / ${planned}` : "—"}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
          {overflowLabels.length > 0 && (
            <p className="mappool-capacity-warn" role="status">
              {tr(
                "Existing official slots ({slots}) exceed the new plan. Saving keeps all official beatmaps intact.",
                { slots: overflowLabels.join(", ") },
              )}
            </p>
          )}
        </div>
        <div className="mappool-capacity-footer">
          <div className="mappool-capacity-footer-meta">
            <span className="mappool-capacity-summary">
              {tr(
                "Planned {planned} · Selected {selected} · Pending {pending}",
                {
                  planned: totalPlanned,
                  selected: entries.length,
                  pending: totalEmpty,
                },
              )}
            </span>
            {isPlanDirty && (
              <span className="mappool-dirty-indicator" aria-live="polite">
                <span className="mappool-dirty-dot" aria-hidden="true" />
                {tr("Unsaved changes")}
              </span>
            )}
          </div>
          <div className="mappool-form-footer-actions">
            {onCancel && (
              <button
                type="button"
                className="secondary mappool-form-btn"
                onClick={onCancel}
              >
                {tr("Cancel")}
              </button>
            )}
            <Save
              change={change}
              className="primary mappool-settings-save-btn"
              label={tr("Save slot plan")}
              onSuccess={onSuccess}
              payload={{
                action: "pool_slot_counts",
                poolId: pool.id,
                expectedVersion: pool.version,
                plannedSlotCounts: normalized,
              }}
            />
          </div>
        </div>
      </section>
    </ReadOnlyFields>
  );
}

export function EntryForm({
  change,
  pool,
  category,
  entry,
  entries = [],
  initialPosition,
  backup,
  candidateBeatmapId,
  onSuccess,
  onCancel,
}: {
  change: Change;
  pool: Pool;
  category: string;
  entry?: Entry;
  entries?: Entry[];
  initialPosition?: number;
  backup?: BackupPromotion;
  candidateBeatmapId?: number;
  onSuccess?: () => void;
  onCancel?: () => void;
}) {
  const readOnly = useStaffReadOnly();
  const tr = useAppTranslations();
  const attrGroupId = useId();
  const defaultModConfiguration: DifficultyConfiguration | null =
    category === "HD" || category === "HR" || category === "DT"
      ? category
      : null;
  const initialDifficultyConfig =
    entry?.metadata.attributes?.configuration ??
    (backup ? defaultModConfiguration : null);

  const [difficultyConfiguration, setDifficultyConfiguration] =
    useState<DifficultyConfiguration | null>(initialDifficultyConfig);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
  }, []);
  const [beatmap, setBeatmap] = useState(
    backup
      ? String(backup.beatmapId)
      : entry
        ? String(entry.beatmapId)
        : candidateBeatmapId
          ? String(candidateBeatmapId)
          : "",
  );
  const id = parseBeatmapId(beatmap);
  const [downloadMirror, setDownloadMirror] = useState(
    backup && backup.beatmapId !== entry?.beatmapId
      ? ""
      : (entry?.downloadMirror ?? ""),
  );
  const [advancedOpen, setAdvancedOpen] = useState(
    Boolean(entry || initialDifficultyConfig),
  );
  const [preview, setPreview] = useState<BeatmapSnapshot | null>(null);
  const [previewError, setPreviewError] = useState(false);
  const [mod, setMod] = useState(entry?.category ?? category);
  function nextPosition(category: string) {
    return String(
      Math.max(
        0,
        ...entries
          .filter((e) => e.category === category)
          .map((e) => e.position),
      ) + 1,
    );
  }
  const [position, setPosition] = useState(
    String(entry?.position ?? initialPosition ?? nextPosition(category)),
  );
  const numericPosition = Math.max(1, Number(position) || 1);
  const targetSlot = slotLabel(mod, numericPosition);
  const isVerified = Boolean(id && preview?.beatmapId === id);
  const showPreviewDetails =
    !entry ||
    difficultyConfiguration !== initialDifficultyConfig ||
    id !== entry.beatmapId;

  return (
    <ReadOnlyFields>
      <div className="form-stack mappool-entry-form">
        <div className="mappool-entry-grid-top">
          <label className="field">
            <span>{tr("Beatmap URL or ID")}</span>
            <input
              ref={input}
              className="mappool-mono-input"
              value={beatmap}
              readOnly={Boolean(backup) || candidateBeatmapId !== undefined}
              onChange={(e) => {
                const next = e.target.value;
                if (parseBeatmapId(next) !== id) {
                  setPreview(null);
                  setPreviewError(false);
                  setDownloadMirror("");
                }
                setBeatmap(next);
              }}
              aria-invalid={Boolean(beatmap.trim() && !id)}
              autoComplete="off"
              maxLength={250}
            />
          </label>
          <label className="field">
            <span>{tr("Mod category")}</span>
            <select
              value={mod}
              disabled={Boolean(backup)}
              onChange={(e) => {
                setMod(e.target.value);
                if (!entry) setPosition(nextPosition(e.target.value));
              }}
            >
              {mappoolSlotOrder.map((c) => (
                <option key={c} value={c}>
                  {c} — {categoryNames[c]}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>{tr("Slot number")}</span>
            <input
              type="number"
              className="mappool-mono-input"
              min={1}
              max={999}
              value={position}
              readOnly={Boolean(backup)}
              onChange={(e) => setPosition(e.target.value)}
            />
          </label>
        </div>
        {beatmap.trim() && !id && (
          <p role="alert" className="notice error-text">
            {tr(
              "Enter a numeric beatmap ID or an official osu! difficulty URL.",
            )}
          </p>
        )}
        {id && !readOnly && (
          <BeatmapPreview
            key={`${id}-${difficultyConfiguration}`}
            difficultyConfiguration={difficultyConfiguration}
            showDetails={showPreviewDetails}
            id={id}
            url={`${change.url}/preview`}
            onReady={setPreview}
            onErrorChange={setPreviewError}
          />
        )}
        <details
          className="mappool-entry-advanced"
          open={advancedOpen}
          onToggle={(e) => setAdvancedOpen(e.currentTarget.open)}
        >
          <summary className="mappool-entry-advanced-summary">
            <span className="mappool-entry-advanced-title">
              <svg
                className="mappool-entry-advanced-chevron"
                viewBox="0 0 16 16"
                width="13"
                height="13"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <polyline points="6 4 10 8 6 12" />
              </svg>
              <span>{tr("Advanced options")}</span>
            </span>
            <span className="mappool-entry-advanced-hints">
              <span className="mappool-entry-advanced-pill">
                {tr("Calc mods")}: {difficultyConfiguration ?? tr("Auto")}
              </span>
              <span
                className={`mappool-entry-advanced-pill${downloadMirror.trim() ? " is-set" : ""}`}
              >
                {downloadMirror.trim() ? tr("Mirror set") : tr("No mirror")}
              </span>
            </span>
          </summary>
          <div className="mappool-entry-advanced-body">
            <div className="mappool-entry-grid-meta">
              <div
                role="group"
                aria-labelledby={attrGroupId}
                className="mappool-attr-field"
              >
                <div className="mappool-field-label-row">
                  <label htmlFor={`${attrGroupId}-select`}>
                    {tr("Difficulty calculation mods")}
                  </label>
                  <span id={attrGroupId} className="mappool-field-tag">
                    {tr("Official mod attributes")}
                  </span>
                </div>
                <select
                  id={`${attrGroupId}-select`}
                  value={difficultyConfiguration ?? ""}
                  onChange={(e) => {
                    setPreview(null);
                    setPreviewError(false);
                    setDifficultyConfiguration(
                      (e.target.value as DifficultyConfiguration) || null,
                    );
                  }}
                >
                  <option value="">{tr("Variable / unconfigured")}</option>
                  {difficultyConfigurations.map((mods) => (
                    <option key={mods} value={mods}>
                      {mods}
                      {mods.includes("DT")
                        ? tr(" · standard DT speed")
                        : mods === "HT"
                          ? tr(" · standard HT speed")
                          : ""}
                    </option>
                  ))}
                </select>
              </div>
              <label className="field">
                <span>{tr("Download mirror (optional)")}</span>
                <input
                  type="url"
                  value={downloadMirror}
                  maxLength={2048}
                  placeholder="https://github.com/…"
                  onChange={(e) => setDownloadMirror(e.target.value)}
                />
              </label>
            </div>
          </div>
        </details>
        <div className="mappool-form-footer">
          <div className="mappool-form-footer-status">
            {isVerified ? (
              <span className="mappool-entry-verified">
                <span
                  className="mappool-entry-verified-dot"
                  aria-hidden="true"
                />
                <span>
                  {tr("Verified · target slot {slot}", { slot: targetSlot })}
                </span>
              </span>
            ) : (
              id &&
              !readOnly &&
              !showPreviewDetails &&
              !previewError && (
                <span role="status" className="mappool-entry-checking">
                  <span className="mappool-preview-spinner" aria-hidden="true" />
                  <span>
                    {tr("Looking up beatmap ")}
                    {id}…
                  </span>
                </span>
              )
            )}
          </div>
          <div className="mappool-form-footer-actions">
            {onCancel && (
              <button
                type="button"
                className="secondary mappool-form-btn"
                onClick={onCancel}
              >
                {tr("Cancel")}
              </button>
            )}
            <Save
              change={change}
              className="primary mappool-form-btn"
              label={entry ? tr("Save map slot") : tr("Add beatmap")}
              onSuccess={onSuccess}
              disabled={!id || preview?.beatmapId !== id}
              payload={{
                action: "entry_save",
                downloadMirror: downloadMirror.trim() || null,
                difficultyConfiguration,
                expectedMetadataFingerprint: preview?.fingerprint,
                poolId: pool.id,
                expectedVersion: pool.version,
                entryId: entry?.id ?? null,
                promoteBackupId: backup?.id,
                beatmap,
                category: mod,
                position: Number(position),
              }}
            />
          </div>
        </div>
      </div>
    </ReadOnlyFields>
  );
}
function EntryEditor({
  change,
  pool,
  category,
  entry,
  backup,
  open,
  onOpen,
  onClose,
  disabled,
  mediaActions,
  suggesterTrigger,
  backupTrigger,
}: {
  change: Change;
  pool: Pool;
  category: string;
  entry: Entry;
  backup?: BackupPromotion;
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  disabled: boolean;
  mediaActions: ReactNode;
  suggesterTrigger?: ReactNode;
  backupTrigger?: ReactNode;
}) {
  const tr = useAppTranslations();
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  const slot = slotLabel(entry.category, entry.position);
  const [errorTarget, setErrorTarget] = useState<HTMLDivElement | null>(null);
  function close() {
    onClose();
    requestAnimationFrame(() => trigger.current?.focus());
  }
  return (
    <>
      <div className="mappool-entry-action-row">
        {mediaActions}
        {suggesterTrigger}
        {backupTrigger}
        <fieldset
          className="mappool-entry-actions"
          aria-label={tr("Map actions for {value0}", { value0: slot })}
          disabled={disabled}
        >
          <button
            type="button"
            className="secondary mappool-icon-action"
            ref={trigger}
            aria-label={tr("Edit or replace {slot}", { slot })}
            title={tr("Edit or replace {slot}", { slot })}
            aria-expanded={open}
            aria-controls={open ? id : undefined}
            onClick={() => (open ? close() : onOpen())}
          >
            <MappoolActionIcon kind="edit" />
          </button>
          <Save
            change={change}
            label={tr("Refresh {slot} metadata", { slot })}
            className="secondary mappool-icon-action"
            icon={<MappoolActionIcon kind="refresh" />}
            errorTarget={errorTarget}
            payload={{
              action: "entry_refresh",
              poolId: pool.id,
              expectedVersion: pool.version,
              entryId: entry.id,
            }}
          />
          <Save
            change={change}
            className="secondary destructive-action mappool-icon-action"
            icon={<MappoolActionIcon kind="remove" />}
            label={tr("Remove {slot}", { slot })}
            description={tr(
              "Remove this map slot. Published pools update immediately; history is retained.",
            )}
            payload={{
              action: "entry_remove",
              poolId: pool.id,
              expectedVersion: pool.version,
              entryId: entry.id,
            }}
            onSuccess={onClose}
          />
        </fieldset>
      </div>
      <div ref={setErrorTarget} className="mappool-entry-feedback" />
      {open && (
        <fieldset className="staff-readonly-fields" disabled={disabled}>
          <section
            className="mappool-inline-editor"
            data-category={entry.category}
            id={id}
            aria-label={tr("Edit or replace {slot}", { slot })}
          >
            <div className="mappool-inline-heading">
              <div className="mappool-inline-heading-main">
                <span
                  className="mappool-slot-badge"
                  data-category={entry.category}
                >
                  {slot}
                </span>
                <h4>{tr("Edit or replace {slot}", { slot })}</h4>
                <span className="mappool-inline-bid">
                  {tr("BID")} {entry.beatmapId}
                </span>
              </div>
              <button
                type="button"
                className="secondary mappool-inline-close"
                aria-label={tr("Close")}
                title={tr("Close")}
                onClick={close}
              >
                ×
              </button>
            </div>
            <EntryForm
              key={`${entry.id}-${backup?.id ?? entry.beatmapId}`}
              change={change}
              pool={pool}
              category={category}
              entry={entry}
              backup={backup}
              onSuccess={close}
              onCancel={close}
            />
          </section>
        </fieldset>
      )}
    </>
  );
}
type Task = "maps" | "workbench" | "import" | "batch" | "settings";
function ShowcasePoolAccess({
  pool,
  streamers,
  url,
}: {
  pool: MappoolWorkspace["pools"][number];
  streamers: NonNullable<MappoolWorkspace["showcaseStreamers"]>;
  url: string;
}) {
  const tr = useAppTranslations();
  const selectId = useId();
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const [selected, setSelected] = useState("");
  const grants = pool.showcaseGrants ?? [];
  const available = streamers.filter(
    ({ osuId }) => !grants.some((grant) => grant.osuId === osuId),
  );
  const target = available.find(({ osuId }) => String(osuId) === selected);

  useEffect(() => {
    function handlePointerDown(event: globalThis.MouseEvent) {
      const el = detailsRef.current;
      if (!el?.open || el.querySelector("dialog[open]")) return;
      if (event.target instanceof Node && !el.contains(event.target)) {
        el.open = false;
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      const el = detailsRef.current;
      if (event.key !== "Escape" || !el?.open || el.querySelector("dialog[open]"))
        return;
      el.open = false;
    }
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  return (
    <details ref={detailsRef} className={showcaseStyles.anchor}>
      <summary
        className={`secondary ${showcaseStyles.trigger}${grants.length > 0 ? ` ${showcaseStyles.configured}` : ""}`}
      >
        <span className={showcaseStyles.dot} aria-hidden="true" />
        <span>{tr("Showcase access")}</span>
        <span className={showcaseStyles.count}>{grants.length}</span>
      </summary>
      <div className={showcaseStyles.popover}>
        <div className={showcaseStyles.popoverHead}>
          <span>{tr("Showcase access")}</span>
          <span className={showcaseStyles.popoverSub}>
            {grants.length > 0
              ? tr("{count} granted", { count: grants.length })
              : tr("None granted")}
          </span>
        </div>
        <div className={showcaseStyles.body}>
          {grants.length > 0 ? (
            <ul className={showcaseStyles.grants} role="list">
              {grants.map((grant) => (
                <li className={showcaseStyles.grant} key={grant.osuId}>
                  <span className={showcaseStyles.grantIdentity}>
                    <span className={showcaseStyles.grantAvatar}>
                      <Avatar osuId={grant.osuId} username={grant.username} />
                    </span>
                    <span className={showcaseStyles.grantName}>
                      {grant.username}
                    </span>
                  </span>
                  <ConfirmMutation
                    className={`secondary ${showcaseStyles.revokeBtn}`}
                    label={tr("Withdraw Showcase access")}
                    confirmLabel={tr("Withdraw Showcase access")}
                    title={tr("Withdraw Showcase access")}
                    description={grant.username}
                    destructive
                    icon={
                      <span className={showcaseStyles.revokeLabel}>
                        <span>{tr("Withdraw")}</span>
                        <span aria-hidden="true">×</span>
                      </span>
                    }
                    url={url}
                    loadingFeedback="button"
                    payload={{
                      action: "pool_showcase",
                      poolId: pool.id,
                      expectedVersion: pool.version,
                      userId: grant.osuId,
                      enabled: false,
                      confirmed: true,
                    }}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <p className={`small muted ${showcaseStyles.empty}`}>
              {tr("No Streamers granted yet.")}
            </p>
          )}
          {available.length ? (
            <div className={showcaseStyles.controls}>
              <label className="sr-only" htmlFor={selectId}>
                {tr("Streamer")}
              </label>
              <select
                id={selectId}
                className={showcaseStyles.select}
                value={target ? selected : ""}
                onChange={(event) => setSelected(event.target.value)}
              >
                <option value="">{tr("Choose a Streamer")}</option>
                {available.map((user) => (
                  <option key={user.osuId} value={user.osuId}>
                    {user.username}
                  </option>
                ))}
              </select>
              <ConfirmMutation
                className={showcaseStyles.grantBtn}
                label={tr("Allow Showcase access")}
                confirmLabel={tr("Allow Showcase access")}
                title={tr("Allow Showcase access")}
                description={target?.username}
                icon={<span>{tr("Allow")}</span>}
                disabled={!target}
                url={url}
                loadingFeedback="button"
                payload={{
                  action: "pool_showcase",
                  poolId: pool.id,
                  expectedVersion: pool.version,
                  userId: target?.osuId,
                  enabled: true,
                  confirmed: true,
                }}
              />
            </div>
          ) : (
            <p className={`small muted ${showcaseStyles.empty}`}>
              {tr("No other eligible Streamers.")}
            </p>
          )}
        </div>
      </div>
    </details>
  );
}

export function MappoolEditor({
  slug,
  data,
  readOnlyMaps = false,
  canManageReplays = false,
  canPlayReplays = false,
  canConfigureShowcase = false,
  suggesters,
  entrySkillsets,
  draftDiscussion,
  slotDiscussion,
  slotBackups,
}: {
  slug: string;
  data: MappoolWorkspace;
  readOnlyMaps?: boolean;
  canManageReplays?: boolean;
  canPlayReplays?: boolean;
  canConfigureShowcase?: boolean;
  suggesters?: MappoolSuggesterEditorData | null;
  entrySkillsets?: MappoolEntrySkillsetEditorData | null;
  draftDiscussion?: DraftDiscussionAccess;
  slotDiscussion?: SlotDiscussionAccess;
  slotBackups?: SlotBackupAccess;
}) {
  const readOnly = useStaffReadOnly() || readOnlyMaps;
  return (
    <StaffReadOnlyContext value={readOnly}>
      <MappoolEditorContent
        slug={slug}
        data={data}
        canManageReplays={canManageReplays}
        canPlayReplays={canPlayReplays}
        canConfigureShowcase={canConfigureShowcase}
        suggesters={suggesters}
        entrySkillsets={entrySkillsets}
        draftDiscussion={draftDiscussion}
        slotDiscussion={slotDiscussion}
        slotBackups={slotBackups}
      />
    </StaffReadOnlyContext>
  );
}
function MappoolEditorContent({
  slug,
  data,
  canManageReplays,
  canPlayReplays,
  canConfigureShowcase,
  suggesters,
  entrySkillsets,
  draftDiscussion,
  slotDiscussion,
  slotBackups,
}: {
  slug: string;
  data: MappoolWorkspace;
  canManageReplays: boolean;
  canPlayReplays: boolean;
  canConfigureShowcase: boolean;
  suggesters?: MappoolSuggesterEditorData | null;
  entrySkillsets?: MappoolEntrySkillsetEditorData | null;
  draftDiscussion?: DraftDiscussionAccess;
  slotDiscussion?: SlotDiscussionAccess;
  slotBackups?: SlotBackupAccess;
}) {
  const readOnly = useStaffReadOnly();
  const tr = useAppTranslations();
  const { refresh } = usePendingRefresh();

  const id = useId();
  const fragment = useUrlFragment();
  const [fallbackStage, setFallbackStage] = useState(
    data.rounds[0]?.stage ?? "group",
  );
  const [fallbackRound, setFallbackRound] = useState("");
  const scrollSuppressed = useRef<string | null>(null);
  const [orderActionsHost, setOrderActionsHost] =
    useState<HTMLDivElement | null>(null);
  const [task, setTask] = useState<Task>("maps");
  const [creatingPool, setCreatingPool] = useState(false);
  const [planningSlots, setPlanningSlots] = useState(false);
  const [editingEntry, setEditingEntry] = useState<string | null>(null);
  const [editingBackup, setEditingBackup] = useState<BackupPromotion>();
  const [fillingSlot, setFillingSlot] = useState<{
    category: MappoolCategory;
    position: number;
    backup?: BackupPromotion;
  } | null>(null);
  const [replayTarget, setReplayTarget] = useState<{
    entryId: string;
    url: string;
  } | null>(null);
  const replayTrigger = useRef<HTMLButtonElement>(null);
  const replayViewerId = `${id}-replay-viewer`;
  const addButton = useRef<HTMLButtonElement>(null);
  const discussionId = `${id}-draft-discussion`;
  const discussionTrigger = useRef<HTMLButtonElement>(null);
  const previousEntryClick = useRef<{
    row: HTMLLIElement;
    time: number;
    x: number;
    y: number;
  } | null>(null);
  const hasDiscussion = Boolean(slotDiscussion || draftDiscussion || slotBackups);
  const defaultDiscussionTab: DiscussionTab = slotDiscussion
    ? "slot"
    : draftDiscussion
      ? "map"
      : "backup";
  const [discussionTarget, setDiscussionTarget] = useState<{
    category: MappoolCategory;
    position: number;
    tab: DiscussionTab;
  } | null>(null);
  const [focusComposerTick, setFocusComposerTick] = useState(0);
  const [focusBackupInputTick, setFocusBackupInputTick] = useState(0);
  const [discussionDrafts, setDiscussionDrafts] = useState<
    Record<number, string>
  >({});
  const [slotDiscussionDrafts, setSlotDiscussionDrafts] = useState<
    Record<string, string>
  >({});
  const [discussionCounts, setDiscussionCounts] = useState<
    Record<number, number>
  >({});
  const [slotDiscussionCounts, setSlotDiscussionCounts] = useState<
    Record<string, number>
  >({});
  const [slotBackupIdsState, setSlotBackupIdsState] = useState<
    Record<string, { poolVersion: number; beatmapIds: number[] }>
  >({});
  const [entrySkillsetOverrides, setEntrySkillsetOverrides] = useState<
    Record<string, { baseVersion: number; tags: SkillsetTag[]; version: number }>
  >({});
  const [discussionRecent, setDiscussionRecent] = useState<
    Record<number, DraftDiscussionRecentComment[]>
  >({});
  const [slotDiscussionRecent, setSlotDiscussionRecent] = useState<
    Record<string, DraftDiscussionRecentComment[]>
  >({});
  const handleMapCommentsChange = useCallback(
    (beatmapId: number, rows: CandidateComments) => {
      setDiscussionCounts((previous) =>
        previous[beatmapId] === rows.length
          ? previous
          : { ...previous, [beatmapId]: rows.length },
      );
      const latest = [...rows].reverse().slice(0, 2);
      setDiscussionRecent((previous) => {
        const current = previous[beatmapId];
        if (
          current &&
          current.length === latest.length &&
          current.every(
            (item, index) =>
              item.id === latest[index].id && item.body === latest[index].body,
          )
        )
          return previous;
        return { ...previous, [beatmapId]: latest };
      });
    },
    [],
  );
  const handleSlotCommentsChange = useCallback(
    (slotKey: string, rows: CandidateComments) => {
      setSlotDiscussionCounts((previous) =>
        previous[slotKey] === rows.length
          ? previous
          : { ...previous, [slotKey]: rows.length },
      );
      const latest = [...rows].reverse().slice(0, 2);
      setSlotDiscussionRecent((previous) => {
        const current = previous[slotKey];
        if (
          current &&
          current.length === latest.length &&
          current.every(
            (item, index) =>
              item.id === latest[index].id && item.body === latest[index].body,
          )
        )
          return previous;
        return { ...previous, [slotKey]: latest };
      });
    },
    [],
  );
  const focusDiscussion = useCallback(() => {
    const drawer = document.getElementById(discussionId);
    drawer?.focus({ preventScroll: true });
  }, [discussionId]);
  const discussionTargetKey = discussionTarget
    ? `${discussionTarget.category}:${discussionTarget.position}`
    : null;
  useEffect(() => {
    if (discussionTargetKey) focusDiscussion();
  }, [discussionTargetKey, focusDiscussion]);
  const [feedback, updateFeedback] = useState("");
  const [feedbackFailed, setFeedbackFailed] = useState(false);
  const [preserveFeedback, setPreserveFeedback] = useState(false);
  function setFeedback(message: string, failed = false) {
    updateFeedback(message);
    setFeedbackFailed(failed);
  }
  const [poolTarget, modTarget] = fragment.slice(1).split("/");
  const linkedPool = data.pools.find((p) => poolAnchor(p.id) === poolTarget);
  const linkedRound = data.rounds.find((r) => r.id === linkedPool?.roundId);
  const linkedMod: ModView | undefined =
    modTarget === "all"
      ? "all"
      : mappoolSlotOrder.find((mod) => mod === modTarget);
  const stage = linkedRound?.stage ?? fallbackStage;
  const rounds = data.rounds.filter((r) => r.stage === stage);
  const round =
    linkedRound ?? rounds.find((r) => r.id === fallbackRound) ?? rounds[0];
  const pools = data.pools.filter((p) => p.roundId === round?.id);
  const pool = pools.find((p) => p.id === linkedPool?.id) ?? pools[0];
  const poolVersion = pool?.version;
  const handleSlotBackupsChange = useCallback(
    (poolVersion: number, slotKey: string, beatmapIds: number[]) => {
      setSlotBackupIdsState((previous) => {
        const current = previous[slotKey];
        if (current && current.poolVersion > poolVersion) return previous;
        if (
          current?.poolVersion === poolVersion &&
          current.beatmapIds.length === beatmapIds.length &&
          current.beatmapIds.every((value, index) => value === beatmapIds[index])
        )
          return previous;
        return { ...previous, [slotKey]: { poolVersion, beatmapIds } };
      });
    },
    [],
  );
  const backupIds = {
    ...slotBackups?.beatmapIds,
    ...Object.fromEntries(
      Object.entries(slotBackupIdsState)
        .filter(([, snapshot]) => snapshot.poolVersion === poolVersion)
        .map(([key, snapshot]) => [key, snapshot.beatmapIds]),
    ),
  };
  const category: ModView = linkedRound && linkedMod ? linkedMod : "all";
  const addCategory: MappoolCategory = category === "all" ? "NM" : category;
  const target =
    linkedRound && linkedPool ? poolAnchor(linkedPool.id, linkedMod) : null;
  const [previousLocation, setPreviousLocation] = useState({
    fragment,
    poolId: pool?.id,
  });
  if (
    previousLocation.fragment !== fragment ||
    previousLocation.poolId !== pool?.id
  ) {
    setPreviousLocation({ fragment, poolId: pool?.id });
    if (previousLocation.poolId !== pool?.id) {
      resetContext(preserveFeedback);
      if (preserveFeedback) setPreserveFeedback(false);
    } else if (target) {
      setTask("maps");
      setReplayTarget(null);
      setDiscussionTarget(null);
    }
  }

  useEffect(() => {
    const skip = scrollSuppressed.current === fragment;
    scrollSuppressed.current = null;
    if (target && !skip) document.getElementById(target)?.scrollIntoView();
  }, [fragment, target]);
  const poolEntries = data.entries.filter((e) => e.poolId === pool?.id);
  const change = { url: `/api/admin/tournaments/${slug}/mappools` };
  const editable = Boolean(pool && !pool.lockedAt && !pool.selectionLockedAt);
  const settingsAvailable = editable && !pool?.publishedAt;
  const taskTabs: { value: Task; label: string; literal?: boolean }[] = [
    { value: "maps", label: "Maps" },
  ];
  if (editable)
    taskTabs.push(
      { value: "workbench", label: tr("From workbench"), literal: true },
      { value: "import", label: "Bulk import" },
      { value: "batch", label: "Batch edit" },
    );
  if (settingsAvailable)
    taskTabs.push({ value: "settings", label: "Pool settings" });
  const activeTask = taskTabs.some(({ value }) => value === task)
    ? task
    : "maps";
  const totalPlannedSlots = totalPlannedSlotCount(pool?.plannedSlotCounts);
  const visibleOrderedSlots = pool
    ? mappoolSlotOrder.flatMap((mod) =>
        category === "all" || category === mod
          ? buildCategorySlots(
              poolEntries,
              mod,
              plannedSlotCount(pool.plannedSlotCounts, mod),
            )
          : [],
      )
    : [];
  const totalPendingSlots = pool
    ? mappoolSlotOrder.reduce((sum, mod) => {
        const items = buildCategorySlots(
          poolEntries,
          mod,
          plannedSlotCount(pool.plannedSlotCounts, mod),
        );
        return (
          sum + items.filter((item) => item.kind === "placeholder").length
        );
      }, 0)
    : 0;
  const discussionSlot =
    hasDiscussion && activeTask === "maps" && discussionTarget
      ? visibleOrderedSlots.find(
          (slotItem) =>
            slotItem.category === discussionTarget.category &&
            slotItem.position === discussionTarget.position,
        )
      : undefined;
  function openDiscussion(
    slotCategory: MappoolCategory,
    slotPosition: number,
    tab: DiscussionTab,
    trigger: HTMLButtonElement | null,
    { focusComposer = false, focusBackupInput = false } = {},
  ) {
    discussionTrigger.current = trigger;
    if (
      discussionTarget?.category === slotCategory &&
      discussionTarget.position === slotPosition &&
      discussionTarget.tab === tab
    ) {
      if (!focusComposer && !focusBackupInput) focusDiscussion();
    } else {
      setDiscussionTarget({
        category: slotCategory,
        position: slotPosition,
        tab,
      });
    }
    if (focusComposer) setFocusComposerTick((tick) => tick + 1);
    if (focusBackupInput) setFocusBackupInputTick((tick) => tick + 1);
  }
  function openDiscussionFromRow(
    slotCategory: MappoolCategory,
    slotPosition: number,
    hasEntry: boolean,
    event: MouseEvent<HTMLLIElement>,
  ) {
    const { currentTarget: row, target } = event;
    const previous = previousEntryClick.current;
    previousEntryClick.current = null;
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      !(target instanceof Element) ||
      !row.contains(target) ||
      target.closest(
        "a, button, input, select, textarea, label, summary, dialog, [contenteditable]",
      )
    )
      return;

    const stacked = matchMedia(stackedDiscussionQuery).matches;
    const doubleClick =
      stacked &&
      previous?.row === row &&
      event.timeStamp - previous.time <= 500 &&
      Math.hypot(event.clientX - previous.x, event.clientY - previous.y) <= 24;
    if (!doubleClick) {
      const selection = window.getSelection();
      if (
        selection?.anchorNode &&
        !selection.isCollapsed &&
        row.contains(selection.anchorNode)
      )
        return;
    }
    if (stacked && !doubleClick) {
      previousEntryClick.current = {
        row,
        time: event.timeStamp,
        x: event.clientX,
        y: event.clientY,
      };
      return;
    }
    const targetTab: DiscussionTab =
      !hasEntry && defaultDiscussionTab === "map"
        ? slotDiscussion
          ? "slot"
          : "backup"
        : defaultDiscussionTab;
    const triggerSelector =
      targetTab === "slot"
        ? ".mappool-slot-comment-button"
        : targetTab === "map"
          ? ".mappool-draft-comment-button"
          : ".mappool-backup-open-button";
    openDiscussion(
      slotCategory,
      slotPosition,
      targetTab,
      row.querySelector<HTMLButtonElement>(triggerSelector),
    );
  }
  const closeDiscussion = useSlideOverMotion(
    discussionId,
    Boolean(discussionSlot),
    () => {
      setDiscussionTarget(null);
      discussionTrigger.current?.focus({ preventScroll: true });
      discussionTrigger.current = null;
    },
  );
  const selectedCategory = category;
  const hasTaskTabs = taskTabs.length > 1;
  const canAdd = editable && !readOnly && activeTask === "maps";
  const replayEntry = replayTarget
    ? poolEntries.find(
        (entry) =>
          entry.id === replayTarget.entryId &&
          (category === "all" || entry.category === category),
      )
    : undefined;
  const poolSummaryParts = mappoolSlotOrder
    .map((c) => {
      const count = poolEntries.filter((e) => e.category === c).length;
      const planned = plannedSlotCount(pool?.plannedSlotCounts, c);
      if (count === 0 && planned === 0) return null;
      return planned > 0 ? `${c} ${count}/${planned}` : `${c} ${count}`;
    })
    .filter((value): value is string => value !== null);
  const showShowcaseAccess = Boolean(
    pool &&
      canConfigureShowcase &&
      pool.selectionLockedAt &&
      !pool.publishedAt &&
      data.showcaseStreamers,
  );
  const hasResourceActions = Boolean(
    pool?.publishedAt || !readOnly || showShowcaseAccess,
  );
  const hasPublishActions = Boolean(
    pool &&
    ((canConfigureShowcase && !pool.publishedAt && !pool.lockedAt) ||
      !pool.lockedAt ||
      stage === "exhibition"),
  );
  function resetContext(keepFeedback = false) {
    setReplayTarget(null);
    setDiscussionTarget(null);
    setTask("maps");
    setCreatingPool(false);
    setPlanningSlots(false);
    setEditingEntry(null);
    setEditingBackup(undefined);
    setFillingSlot(null);
    if (!keepFeedback) setFeedback("");
  }
  function navigate(anchor: string) {
    const next = anchor ? `#${anchor}` : "";
    if (next === fragment) return;
    scrollSuppressed.current = next;
    selectFragment(next);
  }
  function selectRound(nextStage: typeof stage, nextRound = "") {
    const nextPool = data.pools.find((p) => p.roundId === nextRound);
    if (nextPool) navigate(poolAnchor(nextPool.id));
    else {
      setFallbackStage(nextStage);
      setFallbackRound(nextRound);
      navigate("");
    }
    resetContext();
  }

  return (
    <div className="mappool-workbench">
      <div className="mappool-context">
        <div className="mappool-context-top">
          <WorkspaceTabs
            appearance="segmented"
            id={`${id}-stage`}
            label={tr("Competition stage")}
            value={stage}
            items={competitionStages.map((value) => ({
              value,
              label: competitionStageLabel(value),
            }))}
            onChange={(value) =>
              selectRound(value, data.rounds.find((r) => r.stage === value)?.id)
            }
          />
          <span className="mappool-context-divider" aria-hidden="true" />
          <div
            className="mappool-stage-panel"
            role="tabpanel"
            id={`${id}-stage-panel`}
            aria-labelledby={`${id}-stage-${stage}`}
            tabIndex={0}
          >
            {rounds.length ? (
              <div className="mappool-round-bar">
                <div
                  className="mappool-rounds"
                  role="group"
                  aria-label={tr("Rounds")}
                >
                  {rounds.map((r) => (
                    <button
                      type="button"
                      key={r.id}
                      className="secondary"
                      aria-pressed={round?.id === r.id}
                      onClick={() => selectRound(stage, r.id)}
                    >
                      {r.name}
                    </button>
                  ))}
                </div>
                <MutationButton
                  type="button"
                  className="secondary mappool-new-btn"
                  aria-expanded={creatingPool}
                  aria-controls={creatingPool ? `${id}-setup` : undefined}
                  onClick={() => {
                    setFeedback("");
                    setCreatingPool(!creatingPool);
                  }}
                >
                  {tr("+ New pool")}
                </MutationButton>
              </div>
            ) : (
              <p className="muted small mappool-empty">
                {tr("No rounds in this stage.")}{" "}
                {tr(
                  "Create rounds in Round management before adding mappools.",
                )}
              </p>
            )}
          </div>
        </div>
        {pools.length > 1 && (
          <div
            className="mappool-pools"
            role="group"
            aria-label={tr("Mappools")}
          >
            {pools.map((p) => {
              const count = data.entries.filter(
                (e) => e.poolId === p.id,
              ).length;
              return (
                <button
                  type="button"
                  key={p.id}
                  className="secondary"
                  aria-pressed={pool?.id === p.id}
                  onClick={() => {
                    navigate(poolAnchor(p.id));
                    resetContext();
                  }}
                >
                  <span
                    className={`mappool-pool-dot${p.publishedAt ? " is-published" : p.selectionLockedAt ? " is-locked" : ""}`}
                    aria-hidden="true"
                  />
                  <span>{p.name}</span>
                  <span className="mappool-pool-count">{count}</span>
                  <span className="muted small">
                    {p.publishedAt ? tr("Published") : tr("Draft")}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>
      {creatingPool && round && (
        <section
          className="mappool-setup"
          id={`${id}-setup`}
          aria-labelledby={`${id}-setup-title`}
        >
          <div className="mappool-toolbar">
            <h2 id={`${id}-setup-title`}>{tr("Create a mappool")}</h2>
            <button
              type="button"
              className="secondary"
              onClick={() => setCreatingPool(false)}
            >
              {tr("Cancel")}
            </button>
          </div>
          <CreatePool
            key={round.id}
            change={change}
            roundId={round.id}
            onSuccess={() => {
              setCreatingPool(false);
              setFeedback(
                "Pool created. Select it in this round to start editing.",
              );
            }}
          />
        </section>
      )}
      {feedback && (
        <div
          role={feedbackFailed ? "alert" : "status"}
          className={`mappool-feedback${feedbackFailed ? " is-error" : ""}`}
        >
          {tr(feedback)}
        </div>
      )}
      {pool ? (
        <section
          id={poolAnchor(pool.id)}
          className="mappool-active"
          aria-label={tr("Selected mappool")}
        >
          <div className="mappool-toolbar mappool-pool-heading">
            <div className="mappool-pool-identity">
              <h2>
                {round?.name !== pool.name && (
                  <span className="muted small">{round?.name} / </span>
                )}
                {pool.name}{" "}
                <a
                  href={`#${poolAnchor(pool.id)}`}
                  className="mappool-anchor-link"
                  aria-label={tr("Mappool permalink")}
                  title={tr("Mappool permalink")}
                >
                  <MappoolActionIcon kind="link" />
                </a>
                <span
                  className="badge mappool-status-badge"
                  data-state={pool.publishedAt ? "published" : "draft"}
                >
                  {pool.publishedAt ? tr("Published") : tr("Draft")}
                </span>{" "}
                {(pool.lockedAt || pool.selectionLockedAt) && (
                  <span
                    className="badge mappool-status-badge"
                    data-state="locked"
                  >
                    {tr("Map editing locked")}
                  </span>
                )}
              </h2>
              {poolSummaryParts.length > 0 && (
                <div className="mappool-pool-submeta small muted">
                  {totalPendingSlots > 0 ? (
                    <>
                      <span className="mappool-pool-progress">
                        {tr(
                          "Selected {selected} / Planned {planned} · Pending {pending}",
                          {
                            selected: poolEntries.length,
                            planned: totalPlannedSlots,
                            pending: totalPendingSlots,
                          },
                        )}
                      </span>{" "}
                      <span>{poolSummaryParts.join(" · ")}</span>
                    </>
                  ) : (
                    poolSummaryParts.join(" · ")
                  )}
                </div>
              )}
            </div>
            {(hasResourceActions || hasPublishActions) && (
              <div className="actions mappool-pool-actions">
                {hasResourceActions && (
                  <div className="mappool-action-group mappool-resource-actions">
                    {showShowcaseAccess && data.showcaseStreamers && (
                      <ShowcasePoolAccess
                        key={`${pool.id}:${pool.version}`}
                        pool={pool}
                        streamers={data.showcaseStreamers}
                        url={change.url}
                      />
                    )}
                    {pool.publishedAt && (
                      <RecordingSettings
                        key={`${pool.id}:${pool.showcaseVodUrl}`}
                        label={tr("Showcase recording settings")}
                        savedUrl={pool.showcaseVodUrl ?? null}
                        endpoint={change.url}
                        command={(vodUrl) => ({
                          action: "pool_showcase_recording",
                          poolId: pool.id,
                          expectedVersion: pool.version,
                          vodUrl,
                          confirmed: true,
                        })}
                      />
                    )}
                    {!readOnly && (
                      <PublicLinkSettings
                        key={`${pool.id}:mappack:${pool.mappackUrl}`}
                        label={tr("Mappack download settings")}
                        fieldLabel={tr("Mappack download URL")}
                        description={
                          pool.publishedAt
                            ? undefined
                            : tr(
                                "The download link stays private until publication. If captain notifications are enabled, the first Discord announcement includes it.",
                              )
                        }
                        invalidMessage={tr("Enter a valid HTTPS download URL.")}
                        savedUrl={pool.mappackUrl ?? null}
                        endpoint={change.url}
                        command={(mappackUrl) => ({
                          action: "pool_mappack",
                          poolId: pool.id,
                          expectedVersion: pool.version,
                          mappackUrl,
                          confirmed: true,
                        })}
                      />
                    )}
                  </div>
                )}
                {hasPublishActions && (
                  <div className="mappool-action-group mappool-publish-actions">
                    {canConfigureShowcase &&
                      !pool.publishedAt &&
                      !pool.lockedAt && (
                        <ConfirmMutation
                          loadingFeedback="button"
                          url={change.url}
                          destructive={Boolean(pool.selectionLockedAt)}
                          label={tr("Lock map selection")}
                          confirmLabel={
                            pool.selectionLockedAt
                              ? tr("Unlock map selection")
                              : tr("Lock map selection")
                          }
                          switchChecked={Boolean(pool.selectionLockedAt)}
                          title={
                            pool.selectionLockedAt
                              ? tr("Unlock map selection")
                              : tr("Lock map selection")
                          }
                          description={
                            pool.selectionLockedAt
                              ? tr("Unlocking withdraws Showcase access.")
                              : tr(
                                  "Lock the saved slots before granting Showcase access. The pool stays unpublished.",
                                )
                          }
                          payload={{
                            action: "pool_selection_lock",
                            poolId: pool.id,
                            expectedVersion: pool.version,
                            locked: !pool.selectionLockedAt,
                            confirmed: true,
                          }}
                        />
                      )}
                    {(!pool.lockedAt || stage === "exhibition") && (
                      <ConfirmMutation
                        loadingFeedback="button"
                        url={change.url}
                        destructive={Boolean(pool.publishedAt)}
                        label={tr("Publish pool")}
                        confirmLabel={
                          pool.publishedAt
                            ? tr("Unpublish pool")
                            : tr("Publish pool")
                        }
                        switchChecked={Boolean(pool.publishedAt)}
                        title={
                          pool.publishedAt
                            ? tr("Unpublish pool")
                            : tr("Publish pool")
                        }
                        description={
                          pool.publishedAt
                            ? tr(
                                "Hide this pool from public queries. History is retained.",
                              )
                            : tr(
                                "Release this pool and its current maps publicly. Confirm that FM details and every map are approved.",
                              )
                        }
                        onSuccess={() => {
                          if (task === "settings") setTask("maps");
                        }}
                        payload={{
                          action: "pool_publish",
                          poolId: pool.id,
                          expectedVersion: pool.version,
                          published: !pool.publishedAt,
                          confirmed: true,
                        }}
                      />
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
          {stage === "exhibition" && editable && !readOnly && (
            <div className="mappool-pool-banner">
              <ExhibitionPoolImport
                key={`${pool.id}-${pool.version}`}
                slug={slug}
                pool={pool}
                onFeedback={setFeedback}
              />
            </div>
          )}
          {(hasTaskTabs || canAdd) && (
            <div className="mappool-tool-nav">
              {hasTaskTabs && (
                <WorkspaceTabs
                  appearance="line"
                  id={`${id}-task`}
                  label={tr("Pool tools")}
                  value={activeTask}
                  onChange={(value) => {
                    setTask(value);
                    setReplayTarget(null);
                    setFeedback("");
                  }}
                  items={taskTabs}
                />
              )}
              {canAdd && (
                <div className="mappool-tool-nav-actions">
                  <button
                    type="button"
                    className={`secondary mappool-plan-button${planningSlots ? " is-open" : ""}`}
                    aria-expanded={planningSlots}
                    onClick={() => setPlanningSlots((open) => !open)}
                  >
                    <span>{tr("Plan slot sizes")}</span>
                    {totalPlannedSlots > 0 && (
                      <span className="mappool-plan-count">
                        {poolEntries.length}/{totalPlannedSlots}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    className="primary mappool-add-button"
                    ref={addButton}
                    aria-expanded={editingEntry === "new"}
                    aria-controls={
                      editingEntry === "new"
                        ? `${id}-add-${addCategory}`
                        : undefined
                    }
                    aria-label={tr("Add a {category} beatmap", {
                      category: addCategory,
                    })}
                    onClick={() => {
                      setFillingSlot(null);
                      setEditingBackup(undefined);
                      setEditingEntry(editingEntry === "new" ? null : "new");
                    }}
                  >
                    {tr("Add beatmap")}
                  </button>
                </div>
              )}
            </div>
          )}
          <div
            className="mappool-task"
            role={hasTaskTabs ? "tabpanel" : undefined}
            id={hasTaskTabs ? `${id}-task-panel` : undefined}
            aria-labelledby={
              hasTaskTabs ? `${id}-task-${activeTask}` : undefined
            }
            tabIndex={hasTaskTabs ? 0 : undefined}
          >
            <div hidden={activeTask !== "maps"}>
              <h3 className="sr-only">{tr("Map slots")}</h3>
              {canPlayReplays &&
                activeTask === "maps" &&
                replayEntry &&
                replayTarget && (
                  <MappoolReplayViewer
                    key={replayEntry.id}
                    id={replayViewerId}
                    entry={replayEntry}
                    listUrl={replayTarget.url}
                    onClose={() => {
                      setReplayTarget(null);
                      replayTrigger.current?.focus();
                    }}
                  />
                )}
              <div
                id={poolAnchor(pool.id, category)}
                className="mappool-mod-bar"
              >
                <WorkspaceTabs
                  id={`${id}-mods`}
                  label={tr("Mod categories")}
                  appearance="line"
                  value={category}
                  onChange={(value) => navigate(poolAnchor(pool.id, value))}
                  items={[
                    {
                      value: "all" as const,
                      label:
                        totalPlannedSlots > 0
                          ? `${tr("All mods")} (${poolEntries.length}/${totalPlannedSlots})`
                          : `${tr("All mods")} (${poolEntries.length})`,
                      literal: true,
                      empty:
                        poolEntries.length === 0 && totalPlannedSlots === 0,
                    },
                    ...mappoolSlotOrder.map((c) => {
                      const count = poolEntries.filter(
                        (e) => e.category === c,
                      ).length;
                      const planned = plannedSlotCount(
                        pool.plannedSlotCounts,
                        c,
                      );
                      return {
                        value: c,
                        label:
                          planned > 0
                            ? `${c} (${count}/${planned})`
                            : `${c} (${count})`,
                        literal: true,
                        empty: count === 0 && planned === 0,
                      };
                    }),
                  ]}
                />
                <a
                  href={`#${poolAnchor(pool.id, category)}`}
                  className="mappool-anchor-link"
                  aria-label={tr("{category} permalink", {
                    category: category === "all" ? tr("All mods") : category,
                  })}
                  title={tr("{category} permalink", {
                    category: category === "all" ? tr("All mods") : category,
                  })}
                >
                  <MappoolActionIcon kind="link" />
                </a>
                {category === "FM" && pool.fmMode && (
                  <span className="muted small">
                    {fmModeNames[pool.fmMode]}
                  </span>
                )}
                <div
                  className="mappool-order-actions"
                  ref={setOrderActionsHost}
                />
              </div>
              <div
                role="tabpanel"
                id={`${id}-mods-panel`}
                aria-labelledby={`${id}-mods-${category}`}
                tabIndex={0}
              >
                {editable && !readOnly && planningSlots && (
                  <PoolSlotCountsPlanner
                    key={`${pool.id}-plan-${pool.version}`}
                    change={change}
                    pool={pool}
                    entries={poolEntries}
                    onCancel={() => setPlanningSlots(false)}
                    onSuccess={() => {
                      setPlanningSlots(false);
                      setFeedback(tr("Pool slot plan saved."));
                    }}
                  />
                )}
                {editable && !readOnly && editingEntry === "new" && (
                  <section
                    id={`${id}-add-${addCategory}`}
                    className="mappool-inline-editor mappool-add-editor"
                    data-category={addCategory}
                    aria-label={tr("Add beatmap")}
                  >
                    <div className="mappool-inline-heading">
                      <div className="mappool-inline-heading-main">
                        <span
                          className="mappool-slot-badge"
                          data-category={addCategory}
                        >
                          {addCategory}
                        </span>
                        <h4>
                          {tr("Add a {category} beatmap", {
                            category: addCategory,
                          })}
                        </h4>
                      </div>
                      <button
                        type="button"
                        className="secondary mappool-inline-close"
                        aria-label={tr("Close")}
                        title={tr("Close")}
                        onClick={() => {
                          setEditingEntry(null);
                          addButton.current?.focus();
                        }}
                      >
                        ×
                      </button>
                    </div>
                    <EntryForm
                      key={`${pool.id}-${addCategory}-${pool.version}`}
                      change={change}
                      pool={pool}
                      category={addCategory}
                      entries={poolEntries}
                      onCancel={() => {
                        setEditingEntry(null);
                        addButton.current?.focus();
                      }}
                      onSuccess={() => {
                        setEditingEntry(null);
                        setFeedback(tr("Map slot saved."));
                        requestAnimationFrame(() => addButton.current?.focus());
                      }}
                    />
                  </section>
                )}
                {selectedCategory === "all" &&
                  poolEntries.length === 0 &&
                  totalPlannedSlots === 0 && (
                    <p className="notice spaced">
                      {tr("No map slots configured yet.")}
                    </p>
                  )}
                {(() => {
                  function slotBackupIdsFor(
                    modCategory: MappoolCategory,
                    position: number,
                  ) {
                    const key = slotDiscussionKey(
                      pool!.id,
                      modCategory,
                      position,
                    );
                    return backupIds[key] ?? [];
                  }

                  function renderBackupSplitButton(
                    modCategory: MappoolCategory,
                    position: number,
                    disabled = false,
                  ) {
                    if (!slotBackups) return null;
                    const count = slotBackupIdsFor(modCategory, position).length;
                    const label = slotLabel(modCategory, position);
                    const canAddBackup = Boolean(
                      slotBackups.writable && editable && !readOnly,
                    );
                    return (
                      <div className="mappool-backup-split">
                        <button
                          type="button"
                          className="secondary mappool-backup-open-button"
                          disabled={disabled}
                          onClick={(event) => {
                            event.stopPropagation();
                            openDiscussion(
                              modCategory,
                              position,
                              "backup",
                              event.currentTarget,
                            );
                          }}
                        >
                          {tr("Backups ({count})", { count })}
                        </button>
                        {canAddBackup && (
                          <button
                            type="button"
                            className="secondary mappool-backup-plus-button"
                            disabled={disabled}
                            aria-label={tr("Add backup BID to {slot}", {
                              slot: label,
                            })}
                            title={tr("Add backup BID to {slot}", {
                              slot: label,
                            })}
                            onClick={(event) => {
                              event.stopPropagation();
                              openDiscussion(
                                modCategory,
                                position,
                                "backup",
                                event.currentTarget,
                                { focusBackupInput: true },
                              );
                            }}
                          >
                            <span aria-hidden="true">{"＋"}</span>
                          </button>
                        )}
                      </div>
                    );
                  }

                  function renderSlotTray(
                    modCategory: MappoolCategory,
                    position: number,
                    entry: Entry | null,
                  ) {
                    if (!slotDiscussion && !(entry && draftDiscussion))
                      return null;
                    const selected =
                      discussionSlot?.category === modCategory &&
                      discussionSlot?.position === position;
                    const selectedTab = selected
                      ? discussionTarget?.tab
                      : null;
                    const slotKey = slotDiscussionKey(
                      pool!.id,
                      modCategory,
                      position,
                    );
                    const slotCount =
                      slotDiscussionCounts[slotKey] ??
                      slotDiscussion?.counts[slotKey] ??
                      0;
                    const mapCount = entry
                      ? (discussionCounts[entry.beatmapId] ??
                        draftDiscussion?.counts[entry.beatmapId] ??
                        0)
                      : 0;
                    const bothScopes = Boolean(
                      slotDiscussion && entry && draftDiscussion,
                    );
                    const recentLimit =
                      !bothScopes && modCategory === "FM" ? 2 : 1;
                    const slotRecent = (
                      slotDiscussionRecent[slotKey] ??
                      slotDiscussion?.recent?.[slotKey] ??
                      []
                    ).slice(0, recentLimit);
                    const mapRecent = entry
                      ? (
                          discussionRecent[entry.beatmapId] ??
                          draftDiscussion?.recent?.[entry.beatmapId] ??
                          []
                        ).slice(0, recentLimit)
                      : [];

                    function renderScopeSection(
                      scope: "slot" | "map",
                      count: number,
                      recent: DraftDiscussionRecentComment[],
                      writable: boolean,
                    ) {
                      const isSlot = scope === "slot";
                      const expanded = selectedTab === scope;
                      const label = isSlot
                        ? tr("Slot comments ({count})", { count })
                        : tr("Map comments ({count})", { count });
                      const addLabel = isSlot
                        ? tr("Add slot comment")
                        : tr("Add map comment");
                      const emptyLabel =
                        count > 0
                          ? isSlot
                            ? tr("Show slot comments")
                            : tr("Show map comments")
                          : isSlot
                            ? tr("No slot comments yet.")
                            : tr("No map comments yet.");
                      return (
                        <MappoolCommentTray
                          scope={scope}
                          discussionId={discussionId}
                          selected={expanded}
                          count={count}
                          recent={recent}
                          writable={writable}
                          label={label}
                          addLabel={addLabel}
                          emptyLabel={emptyLabel}
                          onClose={closeDiscussion}
                          onOpen={(trigger, focusComposer) =>
                            openDiscussion(modCategory, position, scope, trigger, {
                              focusComposer,
                            })
                          }
                        />
                      );
                    }

                    return (
                      <div
                        className="mappool-slot-tray"
                        data-dual-scope={bothScopes ? "true" : undefined}
                      >
                        {slotDiscussion &&
                          renderScopeSection(
                            "slot",
                            slotCount,
                            slotRecent,
                            slotDiscussion.writable,
                          )}
                        {entry && draftDiscussion ? (
                          renderScopeSection(
                            "map",
                            mapCount,
                            mapRecent,
                            draftDiscussion.writable,
                          )
                        ) : !entry && draftDiscussion ? (
                          <div className="mappool-tray-section mappool-tray-pending-note">
                            <span>
                              {tr("Map comments appear once a beatmap is added.")}
                            </span>
                          </div>
                        ) : null}
                      </div>
                    );
                  }

                  function renderPlaceholderSlot(
                    modCategory: MappoolCategory,
                    position: number,
                  ) {
                    const label = slotLabel(modCategory, position);
                    const tray = renderSlotTray(modCategory, position, null);
                    const isFillingHere =
                      fillingSlot?.category === modCategory &&
                      fillingSlot?.position === position;
                    const fillFormId = `${id}-fill-${modCategory}-${position}`;
                    return (
                      <li
                        key={`placeholder-${modCategory}-${position}`}
                        data-placeholder-slot={label}
                        data-category={modCategory}
                        data-tray={tray ? "discussion" : undefined}
                        data-discussion-trigger={hasDiscussion ? "" : undefined}
                        className="mappool-entry-controls mappool-entry-placeholder"
                        onClick={
                          hasDiscussion
                            ? (event) =>
                                openDiscussionFromRow(
                                  modCategory,
                                  position,
                                  false,
                                  event,
                                )
                            : undefined
                        }
                      >
                        <div className="mappool-slot-main">
                          <div className="mappool-slot-line1">
                            <strong className="mappool-slot-badge mappool-slot-badge-pending">
                              {label}
                            </strong>
                            <span className="mappool-placeholder-tag">
                              {tr("Pending beatmap")}
                            </span>
                            <span className="mappool-placeholder-hint">
                              {tr("No official beatmap selected yet.")}
                            </span>
                          </div>
                          <div className="mappool-placeholder-mid">
                            <div className="mappool-placeholder-left">
                              <div
                                className="mappool-placeholder-cover"
                                aria-hidden="true"
                              >
                                <span>+</span>
                              </div>
                              <div className="mappool-placeholder-copy">
                                <p className="muted small mb-0">
                                  {tr(
                                    "Staff planning slot. Hidden from public mappools until a beatmap is added.",
                                  )}
                                </p>
                              </div>
                            </div>
                            <div className="mappool-placeholder-actions">
                              {renderBackupSplitButton(modCategory, position)}
                              {editable && !readOnly && (
                                <button
                                  type="button"
                                  className="primary mappool-placeholder-add-btn"
                                  aria-expanded={isFillingHere}
                                  aria-controls={
                                    isFillingHere ? fillFormId : undefined
                                  }
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    setEditingEntry(null);
                                    setEditingBackup(undefined);
                                    setFillingSlot(
                                      isFillingHere
                                        ? null
                                        : {
                                            category: modCategory,
                                            position,
                                          },
                                    );
                                  }}
                                >
                                  {tr("Add beatmap to {slot}", { slot: label })}
                                </button>
                              )}
                            </div>
                          </div>
                          {editable && !readOnly && isFillingHere && (
                            <section
                              id={fillFormId}
                              className="mappool-inline-editor mappool-placeholder-editor"
                              data-category={modCategory}
                              aria-label={tr("Add beatmap to {slot}", {
                                slot: label,
                              })}
                            >
                              <div className="mappool-inline-heading">
                                <div className="mappool-inline-heading-main">
                                  <span
                                    className="mappool-slot-badge"
                                    data-category={modCategory}
                                  >
                                    {label}
                                  </span>
                                  <h4>
                                    {tr("Add beatmap to {slot}", {
                                      slot: label,
                                    })}
                                  </h4>
                                </div>
                                <button
                                  type="button"
                                  className="secondary mappool-inline-close"
                                  aria-label={tr("Close")}
                                  title={tr("Close")}
                                  onClick={() => setFillingSlot(null)}
                                >
                                  ×
                                </button>
                              </div>
                              <EntryForm
                                key={`${pool!.id}-${modCategory}-${position}-${fillingSlot?.backup?.id ?? ""}-${pool!.version}`}
                                change={change}
                                pool={pool!}
                                category={modCategory}
                                entries={poolEntries}
                                initialPosition={position}
                                backup={fillingSlot?.backup}
                                onCancel={() => setFillingSlot(null)}
                                onSuccess={() => {
                                  setFillingSlot(null);
                                  setFeedback(tr("Map slot saved."));
                                }}
                              />
                            </section>
                          )}
                        </div>
                        {tray}
                      </li>
                    );
                  }

                  return mappoolSlotOrder.map((mod) => {
                    const entries = poolEntries
                      .filter((e) => e.category === mod)
                      .sort((a, b) => a.position - b.position);
                    const planned = plannedSlotCount(
                      pool.plannedSlotCounts,
                      mod,
                    );
                    const hasAnySlots = entries.length > 0 || planned > 0;
                    const isAllView = selectedCategory === "all";
                    const active = isAllView
                      ? hasAnySlots
                      : selectedCategory === mod;
                    const modCategory = mod;
                    return (
                      <div
                        key={mod}
                        hidden={!active}
                        className={
                          isAllView ? "mappool-all-mod-group" : undefined
                        }
                      >
                        {isAllView && hasAnySlots && (
                          <div className="mappool-mod-group-head">
                            <h4
                              className="mappool-mod-group-pill"
                              data-category={modCategory}
                            >
                              {planned > 0
                                ? `${modCategory} · ${entries.length}/${planned}`
                                : `${modCategory} · ${entries.length}`}
                            </h4>
                          </div>
                        )}
                        {hasAnySlots && (
                          <MappoolOrder
                            key={`${pool.id}-${modCategory}`}
                            url={change.url}
                            pool={pool}
                            category={modCategory}
                            entries={entries}
                            plannedCount={planned}
                            editable={editable && !readOnly}
                            actionsHost={
                              !isAllView && active && entries.length > 0
                                ? orderActionsHost
                                : null
                            }
                            onFeedback={setFeedback}
                            onEntryClick={
                              hasDiscussion
                                ? (entry, event) =>
                                    openDiscussionFromRow(
                                      entry.category,
                                      entry.position,
                                      true,
                                      event,
                                    )
                                : undefined
                            }
                            renderPlaceholder={(position) =>
                              renderPlaceholderSlot(modCategory, position)
                            }
                            renderNote={(entry) => {
                              const saved = suggesters?.saved.find(
                                ({ entryId }) => entryId === entry.id,
                              );
                              const serverSkillsets =
                                entrySkillsets?.byEntry[entry.id];
                              const serverVersion =
                                serverSkillsets?.version ?? 0;
                              const override = entrySkillsetOverrides[entry.id];
                              const currentSkillsets =
                                override &&
                                override.baseVersion === serverVersion
                                  ? {
                                      tags: override.tags,
                                      version: override.version,
                                    }
                                  : {
                                      tags: serverSkillsets?.tags ?? [],
                                      version: serverVersion,
                                    };
                              const canEditSkillsets = Boolean(
                                entrySkillsets?.writable &&
                                  editable &&
                                  !readOnly,
                              );
                              const showSkillsets =
                                Boolean(entrySkillsets) &&
                                (currentSkillsets.tags.length > 0 ||
                                  canEditSkillsets);
                              if (!saved && !showSkillsets) return null;
                              return (
                                <>
                                  {saved && (
                                    <p className="mappool-suggester-tag">
                                      <span className="mappool-suggester-label">
                                        {tr("Suggester")}
                                      </span>
                                      <span
                                        className="mappool-suggester-sep"
                                        aria-hidden="true"
                                      >
                                        {" · "}
                                      </span>
                                      <span className="mappool-suggester-name">
                                        {saved.username}
                                      </span>
                                    </p>
                                  )}
                                  {showSkillsets && (
                                    <CandidateSkillsets
                                      key={`${entry.id}:${canEditSkillsets}`}
                                      title={
                                        entry.metadata.title ??
                                        `BID ${entry.beatmapId}`
                                      }
                                      tags={currentSkillsets.tags}
                                      version={currentSkillsets.version}
                                      url={change.url}
                                      writable={canEditSkillsets}
                                      maxInlineTags={5}
                                      buildPayload={(tags, expectedSkillsetVersion) => ({
                                        action: "entry_skillsets_set",
                                        confirmed: true,
                                        poolId: pool.id,
                                        expectedVersion: pool.version,
                                        entryId: entry.id,
                                        tags,
                                        expectedSkillsetVersion,
                                      })}
                                      onSaved={(tags) => {
                                        setEntrySkillsetOverrides((prev) => ({
                                          ...prev,
                                          [entry.id]: {
                                            baseVersion: serverVersion,
                                            tags,
                                            version:
                                              currentSkillsets.version + 1,
                                          },
                                        }));
                                      }}
                                      onChange={async () => {
                                        refresh();
                                      }}
                                    />
                                  )}
                                </>
                              );
                            }}
                            renderTray={(entry) =>
                              renderSlotTray(
                                entry.category,
                                entry.position,
                                entry,
                              )
                            }
                            renderActions={(entry, disabled) => {
                              const saved = suggesters?.saved.find(
                                ({ entryId }) => entryId === entry.id,
                              );
                              const backupTrigger = renderBackupSplitButton(
                                entry.category,
                                entry.position,
                                disabled,
                              );
                              return (
                                <MappoolReplays
                                  key={entry.id}
                                  slug={slug}
                                  pool={pool}
                                  entry={entry}
                                  canManage={canManageReplays}
                                  canPlay={canPlayReplays}
                                  metadataRefreshUrl={
                                    editable && !readOnly && !disabled
                                      ? change.url
                                      : undefined
                                  }
                                  playbackId={replayViewerId}
                                  playbackOpen={replayEntry?.id === entry.id}
                                  onOpenPlayback={(url, trigger) => {
                                    replayTrigger.current = trigger;
                                    setReplayTarget(
                                      replayEntry?.id === entry.id
                                        ? null
                                        : { entryId: entry.id, url },
                                    );
                                  }}
                                  canManageCache={!readOnly}
                                  renderActions={(mediaActions) =>
                                    editable && !readOnly ? (
                                      <EntryEditor
                                        key={`${entry.id}-${pool.version}`}
                                        change={change}
                                        pool={pool}
                                        category={modCategory}
                                        entry={entry}
                                        backup={
                                          editingEntry === entry.id
                                            ? editingBackup
                                            : undefined
                                        }
                                        open={editingEntry === entry.id}
                                        onOpen={() => {
                                          setFillingSlot(null);
                                          setEditingBackup(undefined);
                                          setEditingEntry(entry.id);
                                        }}
                                        onClose={() => {
                                          setEditingEntry(null);
                                          setEditingBackup(undefined);
                                        }}
                                        disabled={disabled}
                                        mediaActions={mediaActions}
                                        backupTrigger={backupTrigger}
                                        suggesterTrigger={
                                          suggesters && (
                                            <MappoolSuggester
                                              url={change.url}
                                              poolId={pool.id}
                                              version={pool.version}
                                              entryId={entry.id}
                                              disabled={disabled}
                                              mappoolers={suggesters.mappoolers}
                                              candidates={suggesters.candidates.filter(
                                                (candidate) =>
                                                  candidate.beatmapId ===
                                                  entry.beatmapId,
                                              )}
                                              saved={saved}
                                            />
                                          )
                                        }
                                      />
                                    ) : (
                                      <div className="mappool-media-actions">
                                        {mediaActions}
                                        {backupTrigger}
                                      </div>
                                    )
                                  }
                                />
                              );
                            }}
                          />
                        )}
                        {!isAllView && !hasAnySlots && (
                          <p className="notice spaced">
                            {tr("No ")}
                            {modCategory} {tr(" slots configured.")}
                          </p>
                        )}
                      </div>
                    );
                  });
                })()}
                {discussionSlot && discussionTarget && hasDiscussion && (
                  <DraftMappoolDiscussion
                    key={`${pool.id}:${discussionSlot.category}:${discussionSlot.position}:${discussionSlot.entry?.beatmapId ?? "empty"}`}
                    id={discussionId}
                    slug={slug}
                    pool={pool}
                    entry={discussionSlot.entry}
                    slot={{
                      category: discussionSlot.category,
                      position: discussionSlot.position,
                    }}
                    entries={poolEntries}
                    activeTab={discussionTarget.tab}
                    onTabChange={(tab) =>
                      setDiscussionTarget((previous) =>
                        previous ? { ...previous, tab } : null,
                      )
                    }
                    slotAccess={slotDiscussion}
                    mapAccess={draftDiscussion}
                    backupAccess={slotBackups}
                    backupBeatmapIds={
                      backupIds[
                        slotDiscussionKey(
                          pool.id,
                          discussionSlot.category,
                          discussionSlot.position,
                        )
                      ]
                    }
                    slotDraft={
                      slotDiscussionDrafts[
                        slotDiscussionKey(
                          pool.id,
                          discussionSlot.category,
                          discussionSlot.position,
                        )
                      ] ?? ""
                    }
                    mapDraft={
                      discussionSlot.entry
                        ? (discussionDrafts[discussionSlot.entry.beatmapId] ??
                          "")
                        : ""
                    }
                    slotCount={
                      slotDiscussionCounts[
                        slotDiscussionKey(
                          pool.id,
                          discussionSlot.category,
                          discussionSlot.position,
                        )
                      ] ??
                      slotDiscussion?.counts[
                        slotDiscussionKey(
                          pool.id,
                          discussionSlot.category,
                          discussionSlot.position,
                        )
                      ] ??
                      0
                    }
                    mapCount={
                      discussionSlot.entry
                        ? (discussionCounts[discussionSlot.entry.beatmapId] ??
                          draftDiscussion?.counts[
                            discussionSlot.entry.beatmapId
                          ] ??
                          0)
                        : 0
                    }
                    focusComposerTick={focusComposerTick}
                    focusBackupInputTick={focusBackupInputTick}
                    onSlotDraftChange={(value) => {
                      const slotKey = slotDiscussionKey(
                        pool.id,
                        discussionSlot.category,
                        discussionSlot.position,
                      );
                      setSlotDiscussionDrafts((previous) => ({
                        ...previous,
                        [slotKey]: value,
                      }));
                    }}
                    onMapDraftChange={(value) => {
                      if (!discussionSlot.entry) return;
                      setDiscussionDrafts((previous) => ({
                        ...previous,
                        [discussionSlot.entry!.beatmapId]: value,
                      }));
                    }}
                    onSlotCommentsChange={handleSlotCommentsChange}
                    onMapCommentsChange={handleMapCommentsChange}
                    onSlotBackupsChange={handleSlotBackupsChange}
                    onFillSlot={(slotCategory, slotPosition) => {
                      setDiscussionTarget(null);
                      setEditingEntry(null);
                      setEditingBackup(undefined);
                      setFillingSlot({
                        category: slotCategory,
                        position: slotPosition,
                      });
                    }}
                    onPromoteBackup={(
                      slotCategory,
                      slotPosition,
                      backup,
                      entryId,
                    ) => {
                      setDiscussionTarget(null);
                      if (entryId) {
                        setFillingSlot(null);
                        setEditingBackup(backup);
                        setEditingEntry(entryId);
                      } else {
                        setEditingEntry(null);
                        setEditingBackup(undefined);
                        setFillingSlot({
                          category: slotCategory,
                          position: slotPosition,
                          backup,
                        });
                      }
                    }}
                    onStep={
                      visibleOrderedSlots.length > 1
                        ? (delta) => {
                            const index = visibleOrderedSlots.findIndex(
                              (item) =>
                                item.category === discussionSlot.category &&
                                item.position === discussionSlot.position,
                            );
                            const next =
                              visibleOrderedSlots[
                                (index + delta + visibleOrderedSlots.length) %
                                  visibleOrderedSlots.length
                              ];
                            setDiscussionTarget((previous) => ({
                              category: next.category,
                              position: next.position,
                              tab:
                                !next.entry && previous?.tab === "map"
                                  ? slotDiscussion
                                    ? "slot"
                                    : "backup"
                                  : (previous?.tab ?? defaultDiscussionTab),
                            }));
                          }
                        : undefined
                    }
                    onClose={closeDiscussion}
                  />
                )}
              </div>
            </div>
            <div
              key={`${pool.id}-workbench`}
              hidden={activeTask !== "workbench"}
            >
              <MappoolWorkbenchImport
                key={pool.id}
                slug={slug}
                url={change.url}
                pool={pool}
                roundName={round?.name ?? pool.name}
                entries={poolEntries}
                active={activeTask === "workbench"}
                slotBackups={
                  slotBackups
                    ? {
                        writable: Boolean(
                          slotBackups.writable && editable && !readOnly,
                        ),
                        beatmapIds: backupIds,
                      }
                    : undefined
                }
                onSlotBackupsChange={(slotKey, ids) =>
                  handleSlotBackupsChange(pool.version, slotKey, ids)
                }
                onFeedback={setFeedback}
              />
            </div>
            {(["import", "batch"] as const).map((mode) => (
              <div key={`${pool.id}-${mode}`} hidden={activeTask !== mode}>
                <MappoolBatch
                  url={change.url}
                  pool={pool}
                  entries={poolEntries}
                  mode={mode}
                  onFeedback={setFeedback}
                />
              </div>
            ))}
            {settingsAvailable && (
              <div
                className="mappool-settings"
                hidden={activeTask !== "settings"}
              >
                <PoolSettings
                  key={`${pool.id}-${pool.version}`}
                  change={change}
                  pool={pool}
                />
                <PoolSlotCountsPlanner
                  key={`${pool.id}-settings-plan-${pool.version}`}
                  change={change}
                  pool={pool}
                  entries={poolEntries}
                  onSuccess={() => setFeedback(tr("Pool slot plan saved."))}
                />
                {!readOnly && (
                  <PoolDangerZone
                    key={`${pool.id}-danger-${pool.version}`}
                    change={change}
                    pool={pool}
                    roundName={round?.name ?? pool.name}
                    entries={poolEntries}
                    hasSlotCounts={Boolean(slotDiscussion || slotBackups)}
                    slotCommentCount={Object.entries({
                      ...slotDiscussion?.counts,
                      ...slotDiscussionCounts,
                    }).reduce(
                      (sum, [key, count]) =>
                        key.startsWith(`${pool.id}:`) ? sum + count : sum,
                      0,
                    )}
                    slotBackupCount={Object.entries(backupIds).reduce(
                      (sum, [key, ids]) =>
                        key.startsWith(`${pool.id}:`) ? sum + ids.length : sum,
                      0,
                    )}
                    onDeleted={() => {
                      const remainingPool = pools.find(
                        (item) => item.id !== pool.id,
                      );
                      setPreserveFeedback(true);
                      setFallbackStage(stage);
                      setFallbackRound(round?.id ?? "");
                      resetContext(true);
                      setFeedback(tr("Draft mappool deleted."));
                      navigate(
                        remainingPool ? poolAnchor(remainingPool.id) : "",
                      );
                    }}
                  />
                )}
              </div>
            )}
          </div>
        </section>
      ) : (
        round &&
        !creatingPool && (
          <p className="muted small mappool-empty">
            {tr("No mappools in ")}
            {round.name}
            {tr(". Create a draft pool to add beatmaps.")}
          </p>
        )
      )}
    </div>
  );
}
