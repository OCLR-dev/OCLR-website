"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import { baseDifficulty, displayDifficulty } from "@/lib/difficulty-display";
import {
  formatBeatmapDuration,
  formatBeatmapNumber,
  mappoolBatchSelectionLimit,
  mappoolSlotOrder,
  slotLabel,
  type MappoolCategory,
} from "@/lib/mappool-model";
import type { MappoolWorkspace } from "@/lib/mappool-reads";
import { skillsetLabels } from "@/lib/mappool-skillsets";
import {
  abbreviateWorkbenchRound,
  candidateDifficultyConfigurations,
  type CandidateCategory,
} from "@/lib/mappool-workbench-model";
import type { SelectionWorkspace } from "@/lib/mappool-workbench-reads";
import { BeatmapCover } from "./beatmap-cover";
import { ConfirmMutation } from "./confirm-mutation";
import { ReadOnlyFields } from "./staff-read-only";

type Pool = MappoolWorkspace["pools"][number];
type Entry = MappoolWorkspace["entries"][number];
type Candidate = SelectionWorkspace["candidates"][number];
export type WorkbenchModFilter = CandidateCategory | "all";
export type WorkbenchStageFilter = "all" | "none" | string;

const modFilterOrder: readonly WorkbenchModFilter[] = [
  "all",
  ...mappoolSlotOrder,
  "unassigned",
];

export function filterWorkbenchCandidates(
  candidates: readonly Candidate[],
  {
    mod,
    stageFilter,
    search,
    hideExisting,
    existingBeatmaps,
  }: {
    mod: WorkbenchModFilter;
    stageFilter: WorkbenchStageFilter;
    search: string;
    hideExisting: boolean;
    existingBeatmaps: ReadonlyMap<number, string>;
  },
) {
  const query = search.trim().toLowerCase();
  const stageAndSearch = candidates.filter((candidate) => {
    if (stageFilter === "none" && candidate.roundIds.length > 0) return false;
    if (
      stageFilter !== "all" &&
      stageFilter !== "none" &&
      !candidate.roundIds.includes(stageFilter)
    )
      return false;
    if (hideExisting && existingBeatmaps.has(candidate.beatmapId)) return false;
    if (!query) return true;
    return (
      candidate.metadata.title.toLowerCase().includes(query) ||
      candidate.metadata.artist.toLowerCase().includes(query) ||
      candidate.metadata.difficulty.toLowerCase().includes(query) ||
      candidate.metadata.mapper.toLowerCase().includes(query) ||
      String(candidate.beatmapId).includes(query) ||
      candidate.skillsetTags.some((tag) =>
        (skillsetLabels[tag] ?? tag).toLowerCase().includes(query),
      )
    );
  });

  const counts: Record<WorkbenchModFilter, number> = {
    all: stageAndSearch.length,
    NM: 0,
    HD: 0,
    HR: 0,
    DT: 0,
    FM: 0,
    TB: 0,
    unassigned: 0,
  };
  for (const candidate of stageAndSearch) {
    counts[candidate.category] = (counts[candidate.category] ?? 0) + 1;
  }

  const visible =
    mod === "all"
      ? stageAndSearch
      : stageAndSearch.filter((candidate) => candidate.category === mod);

  return { visible, counts };
}

export function buildWorkbenchImportPlan(
  selectedIds: readonly string[],
  candidates: readonly Candidate[],
  existingEntries: readonly Pick<
    Entry,
    "category" | "position" | "beatmapId"
  >[],
  targetModOverrides: Readonly<Record<string, MappoolCategory>>,
  fmEnabled: boolean,
) {
  const maxByMod: Record<MappoolCategory, number> = {
    NM: 0,
    HD: 0,
    HR: 0,
    DT: 0,
    FM: 0,
    TB: 0,
  };
  const existingBids = new Set<number>();
  for (const entry of existingEntries) {
    existingBids.add(entry.beatmapId);
    if (entry.position > maxByMod[entry.category])
      maxByMod[entry.category] = entry.position;
  }

  const candidateById = new Map(candidates.map((c) => [c.id, c]));
  const assignments = new Map<
    string,
    { category: MappoolCategory; position: number; slot: string }
  >();
  const rows: string[] = [];
  let hasBlockedFm = false;

  for (const id of selectedIds.slice(0, mappoolBatchSelectionLimit)) {
    const candidate = candidateById.get(id);
    if (!candidate || existingBids.has(candidate.beatmapId)) continue;
    const category: MappoolCategory =
      candidate.category === "unassigned"
        ? (targetModOverrides[candidate.id] ?? "NM")
        : candidate.category;
    if (category === "FM" && !fmEnabled) {
      hasBlockedFm = true;
      continue;
    }
    maxByMod[category] += 1;
    const position = maxByMod[category];
    const slot = slotLabel(category, position);
    assignments.set(candidate.id, { category, position, slot });
    rows.push(`${slot} ${candidate.beatmapId}`);
  }

  return { assignments, text: rows.join("\n"), hasBlockedFm };
}

function candidatePrimaryDisplay(candidate: Candidate) {
  const { metadata, category, beatmapId } = candidate;
  const input = {
    beatmapId,
    category,
    base: baseDifficulty(metadata),
    ruleset: metadata.mode,
    checksum: metadata.checksum,
    attributes: metadata.attributes,
    snapshot: metadata.difficultySnapshot,
  };
  const adjusted =
    category !== "FM" && candidateDifficultyConfigurations(category).length > 0;
  return displayDifficulty(input, { adjusted, fm: "" }).values;
}

export function MappoolWorkbenchImport({
  slug,
  url,
  pool,
  roundName,
  entries,
  active,
  onFeedback,
}: {
  slug: string;
  url: string;
  pool: Pool;
  roundName: string;
  entries: Entry[];
  active: boolean;
  onFeedback: (message: string, failed?: boolean) => void;
}) {
  const tr = useAppTranslations();
  const [workspace, setWorkspace] = useState<SelectionWorkspace | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [modFilter, setModFilter] = useState<WorkbenchModFilter>("all");
  const [stageFilter, setStageFilter] = useState<WorkbenchStageFilter>(
    pool.roundId,
  );
  const [search, setSearch] = useState("");
  const [hideExisting, setHideExisting] = useState(true);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [overrides, setOverrides] = useState<Record<string, MappoolCategory>>(
    {},
  );
  const [version, setVersion] = useState(pool.version);
  const requested = useRef(false);

  if (version !== pool.version) {
    setVersion(pool.version);
    setSelectedIds([]);
  }

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(
        `/api/admin/tournaments/${slug}/mappool-workbench`,
        { cache: "no-store" },
      );
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(
          body?.error || "Could not load selection workbench candidates.",
        );
      }
      setWorkspace(body as SelectionWorkspace);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not load selection workbench candidates.",
      );
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    if (!active || requested.current) return;
    requested.current = true;
    void loadWorkspace();
  }, [active, loadWorkspace]);

  const existingBeatmaps = useMemo(() => {
    const map = new Map<number, string>();
    for (const entry of entries) {
      if (!map.has(entry.beatmapId)) {
        map.set(entry.beatmapId, slotLabel(entry.category, entry.position));
      }
    }
    return map;
  }, [entries]);

  const roundNameById = useMemo(
    () =>
      new Map((workspace?.rounds ?? []).map((round) => [round.id, round.name])),
    [workspace],
  );

  const hasCurrentRound = useMemo(
    () => (workspace?.rounds ?? []).some((round) => round.id === pool.roundId),
    [workspace, pool.roundId],
  );

  const effectiveStageFilter =
    stageFilter === pool.roundId && workspace && !hasCurrentRound
      ? "all"
      : stageFilter;

  const fmEnabled = Boolean(pool.fmMode);

  const { visible, counts } = useMemo(
    () =>
      filterWorkbenchCandidates(workspace?.candidates ?? [], {
        mod: modFilter,
        stageFilter: effectiveStageFilter,
        search,
        hideExisting,
        existingBeatmaps,
      }),
    [
      workspace,
      modFilter,
      effectiveStageFilter,
      search,
      hideExisting,
      existingBeatmaps,
    ],
  );

  const plan = useMemo(
    () =>
      buildWorkbenchImportPlan(
        selectedIds,
        workspace?.candidates ?? [],
        entries,
        overrides,
        fmEnabled,
      ),
    [selectedIds, workspace, entries, overrides, fmEnabled],
  );

  const selectableVisible = useMemo(
    () =>
      visible.filter((candidate) => {
        if (existingBeatmaps.has(candidate.beatmapId)) return false;
        const targetMod: MappoolCategory =
          candidate.category === "unassigned"
            ? (overrides[candidate.id] ?? "NM")
            : candidate.category;
        if (targetMod === "FM" && !fmEnabled) return false;
        return true;
      }),
    [visible, existingBeatmaps, overrides, fmEnabled],
  );

  const activeStageLabel =
    effectiveStageFilter === "all"
      ? tr("All stages")
      : effectiveStageFilter === "none"
        ? tr("No stage assigned")
        : (roundNameById.get(effectiveStageFilter) ?? roundName);

  const assignedCount = plan.assignments.size;
  const availableTargetMods = mappoolSlotOrder.filter(
    (category) => category !== "FM" || fmEnabled,
  );

  return (
    <ReadOnlyFields>
      <section
        className="mappool-workbench-import"
        aria-label={tr("Import from selection workbench")}
      >
        <div className="mappool-wb-filter-header">
          <div className="mappool-wb-filter-top">
            <div className="mappool-wb-title-row">
              <h3>{tr("Import from selection workbench")}</h3>
              <span className="mappool-wb-stage-pill">
                {effectiveStageFilter === pool.roundId
                  ? tr("Default stage: {stage}", { stage: activeStageLabel })
                  : tr("Stage: {stage}", { stage: activeStageLabel })}
              </span>
            </div>
            <div className="mappool-wb-top-actions">
              <button
                type="button"
                className="secondary mappool-wb-small-btn"
                disabled={loading}
                onClick={() => void loadWorkspace()}
              >
                {loading ? tr("Loading…") : tr("Refresh workbench")}
              </button>
            </div>
          </div>

          <div
            className="mappool-wb-mod-bar"
            role="group"
            aria-label={tr("Filter workbench candidates by Mod")}
          >
            {modFilterOrder.map((category) => (
              <button
                key={category}
                type="button"
                className="secondary mappool-wb-mod-btn"
                data-category={category === "all" ? undefined : category}
                aria-pressed={modFilter === category}
                onClick={() => setModFilter(category)}
              >
                <span className="mappool-wb-mod-dot" aria-hidden="true" />
                <span>
                  {category === "all"
                    ? tr("All mods")
                    : category === "unassigned"
                      ? tr("Unassigned")
                      : category}
                </span>
                <span className="mappool-wb-mod-count">
                  {counts[category] ?? 0}
                </span>
              </button>
            ))}
          </div>

          <div className="mappool-wb-controls">
            <label className="mappool-wb-stage-field">
              <span className="sr-only">{tr("Stage filter")}</span>
              <select
                aria-label={tr("Stage filter")}
                value={effectiveStageFilter}
                onChange={(event) => setStageFilter(event.target.value)}
              >
                {hasCurrentRound && (
                  <option value={pool.roundId}>
                    {tr("Current stage: {stage}", {
                      stage: roundNameById.get(pool.roundId) ?? roundName,
                    })}
                  </option>
                )}
                <option value="all">{tr("All stages")}</option>
                {(workspace?.rounds ?? [])
                  .filter((round) => round.id !== pool.roundId)
                  .map((round) => (
                    <option key={round.id} value={round.id}>
                      {round.name}
                    </option>
                  ))}
                <option value="none">{tr("No stage assigned")}</option>
              </select>
            </label>
            <label className="mappool-wb-search-field">
              <span className="sr-only">{tr("Search workbench maps")}</span>
              <input
                type="search"
                aria-label={tr("Search workbench maps")}
                placeholder={tr("Search title, difficulty, mapper, or BID…")}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
            <label className="mappool-wb-toggle">
              <input
                type="checkbox"
                checked={hideExisting}
                onChange={(event) => setHideExisting(event.target.checked)}
              />
              <span>{tr("Hide already in pool")}</span>
            </label>
            <button
              type="button"
              className="secondary mappool-wb-small-btn"
              onClick={() => {
                setModFilter("all");
                setStageFilter(hasCurrentRound ? pool.roundId : "all");
                setSearch("");
                setHideExisting(true);
              }}
            >
              {tr("Reset filters")}
            </button>
          </div>
          {!fmEnabled && (
            <p className="muted small mappool-wb-fm-note">
              {tr(
                "FM is disabled for this pool. Enable Free Mod or Force Mod in pool settings before importing FM candidates.",
              )}
            </p>
          )}
        </div>

        <div className="mappool-wb-list-toolbar">
          <span role="status">
            {tr("Matching candidates: {count}", { count: visible.length })}
          </span>
          <div className="mappool-wb-toolbar-actions">
            <button
              type="button"
              className="secondary mappool-wb-small-btn"
              disabled={
                selectableVisible.length === 0 ||
                selectedIds.length >= mappoolBatchSelectionLimit
              }
              onClick={() =>
                setSelectedIds((current) =>
                  [
                    ...new Set([
                      ...current,
                      ...selectableVisible.map((candidate) => candidate.id),
                    ]),
                  ].slice(0, mappoolBatchSelectionLimit),
                )
              }
            >
              {tr("Select all matching")}
            </button>
            <button
              type="button"
              className="secondary mappool-wb-small-btn"
              disabled={selectedIds.length === 0}
              onClick={() => setSelectedIds([])}
            >
              {tr("Clear selection")}
            </button>
          </div>
        </div>

        <div className="mappool-wb-list" aria-busy={loading}>
          {error && (
            <div className="mappool-wb-empty" role="alert">
              <p className="error-text">{tr(error)}</p>
              <button
                type="button"
                className="secondary mappool-wb-small-btn"
                onClick={() => void loadWorkspace()}
              >
                {tr("Try again")}
              </button>
            </div>
          )}

          {!error && loading && !workspace && (
            <div className="mappool-wb-empty" role="status">
              <p className="muted small">{tr("Loading…")}</p>
            </div>
          )}

          {!error && workspace && visible.length === 0 && (
            <div className="mappool-wb-empty">
              <p className="muted small">
                {tr("No workbench candidates match the current filters.")}
              </p>
            </div>
          )}

          {!error && workspace && visible.length > 0 && (
            <ul className="mappool-wb-candidates">
              {visible.map((candidate) => {
                const existingSlot = existingBeatmaps.get(candidate.beatmapId);
                const selected = selectedIds.includes(candidate.id);
                const assigned = plan.assignments.get(candidate.id);
                const targetMod: MappoolCategory =
                  candidate.category === "unassigned"
                    ? (overrides[candidate.id] ?? "NM")
                    : candidate.category;
                const blockedFm = targetMod === "FM" && !fmEnabled;
                const disabled =
                  Boolean(existingSlot) ||
                  blockedFm ||
                  (!selected &&
                    selectedIds.length >= mappoolBatchSelectionLimit);
                const display = candidatePrimaryDisplay(candidate);
                const roundBadges = candidate.roundIds
                  .map((roundId) => roundNameById.get(roundId))
                  .filter((name): name is string => Boolean(name));

                return (
                  <li
                    key={candidate.id}
                    className="mappool-wb-cand-row"
                    data-selected={selected ? "true" : undefined}
                    data-in-pool={existingSlot ? "true" : undefined}
                  >
                    <label className="mappool-wb-check-wrap">
                      <input
                        type="checkbox"
                        checked={selected}
                        disabled={disabled}
                        aria-label={tr("Select {title} ({bid})", {
                          title: candidate.metadata.title,
                          bid: candidate.beatmapId,
                        })}
                        onChange={(event) => {
                          const checked = event.target.checked;
                          setSelectedIds((current) => {
                            if (checked) {
                              if (
                                current.includes(candidate.id) ||
                                current.length >= mappoolBatchSelectionLimit
                              )
                                return current;
                              return [...current, candidate.id];
                            }
                            return current.filter((id) => id !== candidate.id);
                          });
                        }}
                      />
                    </label>
                    <div className="mappool-wb-cover">
                      <BeatmapCover setId={candidate.metadata.setId} compact />
                    </div>
                    <div className="mappool-wb-cand-main">
                      <div className="mappool-wb-cand-top">
                        <span
                          className="mappool-slot-badge"
                          data-category={candidate.category}
                        >
                          {candidate.category === "unassigned"
                            ? tr("Unassigned")
                            : candidate.category}
                        </span>
                        <a
                          className="mappool-wb-cand-title"
                          href={`https://osu.ppy.sh/beatmaps/${candidate.beatmapId}`}
                          target="_blank"
                          rel="noreferrer"
                          title={`${candidate.metadata.title} [${candidate.metadata.difficulty}]`}
                        >
                          {candidate.metadata.title}{" "}
                          <span className="mappool-wb-cand-diff">
                            [{candidate.metadata.difficulty}]
                          </span>
                        </a>
                        {existingSlot && (
                          <span className="mappool-wb-inpool-badge">
                            {tr("In pool · {slot}", { slot: existingSlot })}
                          </span>
                        )}
                        {blockedFm && !existingSlot && (
                          <span className="mappool-wb-warn-badge">
                            {tr("FM disabled")}
                          </span>
                        )}
                      </div>
                      <div className="mappool-wb-cand-meta">
                        <span className="mappool-wb-bid">
                          {tr("BID")} {candidate.beatmapId}
                        </span>
                        <span>· {candidate.metadata.mapper}</span>
                        {roundBadges.map((name) => (
                          <span
                            key={name}
                            className="mappool-wb-round-badge"
                            title={name}
                          >
                            {abbreviateWorkbenchRound(name)}
                          </span>
                        ))}
                        {candidate.skillsetTags.slice(0, 3).map((tag) => (
                          <span key={tag} className="mappool-wb-skill-badge">
                            {tr(skillsetLabels[tag] ?? tag)}
                          </span>
                        ))}
                        {candidate.commentCount > 0 && (
                          <span className="mappool-wb-comment-chip">
                            {tr("Comments ({count})", {
                              count: candidate.commentCount,
                            })}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="mappool-wb-cand-right">
                      <div
                        className="mappool-wb-stat-row"
                        data-stat-tone={candidate.category}
                      >
                        <span className="mappool-stat-tile">
                          <span className="mappool-stat-key">{tr("SR")}</span>
                          <span className="mappool-stat-val">
                            {formatBeatmapNumber(display.stars, 2)}
                          </span>
                        </span>
                        <span className="mappool-stat-tile">
                          <span className="mappool-stat-key">{tr("CS")}</span>
                          <span className="mappool-stat-val">
                            {formatBeatmapNumber(display.cs)}
                          </span>
                        </span>
                        <span className="mappool-stat-tile">
                          <span className="mappool-stat-key">{tr("AR")}</span>
                          <span className="mappool-stat-val">
                            {formatBeatmapNumber(display.ar)}
                          </span>
                        </span>
                        <span className="mappool-stat-tile">
                          <span className="mappool-stat-key">{tr("OD")}</span>
                          <span className="mappool-stat-val">
                            {formatBeatmapNumber(display.od)}
                          </span>
                        </span>
                      </div>
                      <div className="mappool-wb-cand-foot">
                        <span className="mappool-wb-timing">
                          {formatBeatmapNumber(display.bpm)} {tr("BPM")} ·{" "}
                          {formatBeatmapDuration(display.duration)}
                        </span>
                        {candidate.category === "unassigned" &&
                          !existingSlot && (
                            <select
                              className="mappool-wb-override-select"
                              aria-label={tr("Target Mod for {title}", {
                                title: candidate.metadata.title,
                              })}
                              value={targetMod}
                              onChange={(event) =>
                                setOverrides((current) => ({
                                  ...current,
                                  [candidate.id]: event.target
                                    .value as MappoolCategory,
                                }))
                              }
                            >
                              {availableTargetMods.map((category) => (
                                <option key={category} value={category}>
                                  {tr("Import as {mod}", { mod: category })}
                                </option>
                              ))}
                            </select>
                          )}
                        {assigned && (
                          <span
                            className="mappool-wb-target-pill"
                            data-category={assigned.category}
                          >
                            {"→ "}
                            {assigned.slot}
                          </span>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="mappool-wb-import-bar">
          <div className="mappool-wb-slot-preview">
            {assignedCount === 0 ? (
              <span className="muted small">
                {tr("Select candidates above to preview assigned slots.")}
              </span>
            ) : (
              <>
                <span className="small">
                  {tr("Selected ({count}):", { count: assignedCount })}
                </span>
                {[...plan.assignments.values()].map((item) => (
                  <span
                    key={item.slot}
                    className="mappool-slot-badge"
                    data-category={item.category}
                  >
                    {item.slot}
                  </span>
                ))}
              </>
            )}
          </div>
          <div className="mappool-wb-bar-actions">
            <button
              type="button"
              className="secondary"
              disabled={selectedIds.length === 0}
              onClick={() => setSelectedIds([])}
            >
              {tr("Clear selection")}
            </button>
            <ConfirmMutation
              className="primary"
              requireConfirmation={false}
              loadingFeedback="button"
              label={
                assignedCount > 0
                  ? tr("Import {count} to pool", { count: assignedCount })
                  : tr("Import to pool")
              }
              title={tr("Import from selection workbench")}
              url={url}
              disabled={assignedCount === 0 || !plan.text}
              onSuccess={() => {
                setSelectedIds([]);
                onFeedback(tr("Beatmap batch imported."));
              }}
              payload={{
                action: "batch_import",
                poolId: pool.id,
                expectedVersion: pool.version,
                confirmed: true,
                text: plan.text,
                category: null,
              }}
            />
          </div>
        </div>
      </section>
    </ReadOnlyFields>
  );
}
