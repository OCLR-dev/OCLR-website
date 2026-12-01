"use client";
import {
  useEffect,
  useEffectEvent,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type Ref,
  type RefObject,
} from "react";
import { useRouter } from "next/navigation";
import { useAppTranslations } from "@/i18n/shared";
import type { PracticeWorkspace } from "@/lib/player-workspace";
import { practiceWrite } from "@/lib/player-workspace-contracts";
import {
  defaultFmMods,
  practiceValueSchema,
  fmPracticeMods,
  type FmPracticeMod,
  type PracticeVariant,
  type PracticeFeel,
  type PracticeValue,
} from "@/lib/player-workspace-model";
import {
  compareMappoolSlots,
  fmPolicyName,
  mappoolSlotOrder,
  slotLabel,
} from "@/lib/mappool-model";
import { beatmapLinks } from "@/lib/beatmap-links";
import { slotModInfo } from "@/lib/mod-colors";
import { Avatar } from "./avatar";
import { BeatmapCover } from "./beatmap-cover";
import { EmptyState } from "./ui";
import { SheetIcon } from "./sheet-icon";
import { useUnsavedWorkspace, useWorkspaceSave } from "./player-workspace-save";
import { PracticeMatchImport, type ImportScore } from "./practice-match-import";
import styles from "./player-workspace.module.css";

type Entry = NonNullable<PracticeWorkspace["pool"]>["entries"][number];
type PracticeRecord = Entry["records"][number];
const empty: PracticeValue = { score: null, feel: null, comment: "" };
type ImportEditors = RefObject<Map<string, ImportScore>>;
const autosaveDelay = 750;
const feelOrder: readonly PracticeFeel[] = ["good", "normal", "bad"];

function practiceParticipants(data: PracticeWorkspace) {
  return [
    ...data.participants.filter((player) => player.osuId === data.actorId),
    ...data.participants.filter((player) => player.osuId !== data.actorId),
  ];
}

function hasSubmittedRecord(record: PracticeRecord | undefined): boolean {
  if (!record || record.stale) return false;
  return (
    record.score !== null ||
    record.feel !== null ||
    record.comment.trim().length > 0
  );
}

function PracticeTabs({
  id,
  label,
  items,
  value,
  panel,
  onChange,
  compact = false,
  pill = false,
}: {
  id: string;
  label: string;
  items: {
    id: string;
    label: string;
    accessibleLabel?: string;
    count?: number;
  }[];
  value: string;
  panel: (id: string) => string;
  onChange: (id: string) => void;
  compact?: boolean;
  pill?: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const tabStop = items.some((item) => item.id === focusedId)
    ? focusedId
    : value;
  return (
    <div
      ref={root}
      className={`workspace-tabs ${styles.practiceTabs}${compact ? ` ${styles.variantTabs}` : ""}${pill ? ` ${styles.modPills}` : ""}`}
      role="tablist"
      aria-label={label}
      onKeyDown={(event) => {
        const tabs = [
          ...root.current!.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
        ];
        const index = tabs.indexOf(event.target as HTMLButtonElement);
        if (index < 0) return;
        const next =
          event.key === "ArrowRight"
            ? (index + 1) % tabs.length
            : event.key === "ArrowLeft"
              ? (index + tabs.length - 1) % tabs.length
              : event.key === "Home"
                ? 0
                : event.key === "End"
                  ? tabs.length - 1
                  : null;
        if (next !== null) {
          event.preventDefault();
          tabs[next].focus();
        }
      }}
    >
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          role="tab"
          id={`${id}-${item.id}`}
          aria-label={item.accessibleLabel}
          aria-selected={value === item.id}
          aria-controls={panel(item.id)}
          data-count={item.count !== undefined ? String(item.count) : undefined}
          tabIndex={tabStop === item.id ? 0 : -1}
          onFocus={() => setFocusedId(item.id)}
          onBlur={() => setFocusedId(null)}
          onClick={() => onChange(item.id)}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

function PracticeComment({ comment }: { comment: string }) {
  const tr = useAppTranslations();
  if (comment.length <= 120 && comment.split("\n").length <= 3)
    return (
      <p className={styles.comment} title={comment}>
        {comment}
      </p>
    );
  return (
    <details className={styles.commentDisclosure}>
      <summary role="button" aria-label={tr("Read full comment")}>
        <span className={styles.commentPreview}>{comment}</span>
        <span className={styles.commentExpand}>
          <SheetIcon kind="expand" />
          <span>{tr("Practice comment")}</span>
        </span>
      </summary>
      <p className={styles.comment}>{comment}</p>
    </details>
  );
}

function PracticeEditor({
  importRef,
  entry,
  data,
  slug,
  onDirty,
  variant,
  initialVersion,
  own,
  teammates,
  onSaved,
}: {
  entry: Entry;
  data: PracticeWorkspace;
  slug: string;
  onDirty: (id: string, dirty: boolean) => void;
  variant: PracticeVariant;
  initialVersion: number;
  own: PracticeRecord | undefined;
  teammates: PracticeRecord[];
  onSaved: (variant: PracticeVariant, record: PracticeRecord) => void;
  importRef: Ref<ImportScore>;
}) {
  const tr = useAppTranslations();
  const feelLabels: Record<PracticeFeel, string> = {
    bad: tr("Poor"),
    normal: tr("Okay"),
    good: tr("Good"),
  };
  const fm = entry.category === "FM";
  const initial =
    own && !own.stale
      ? {
          score: own.score,
          feel: own.feel,
          comment: own.comment,
          mods: own.mods,
        }
      : fm
        ? { ...empty, mods: own ? own.mods : defaultFmMods[variant] }
        : empty;
  const [value, setValue] = useState(initial),
    [saved, setSaved] = useState(initial);
  const [version, setVersion] = useState(initialVersion);
  const [stale, setStale] = useState(Boolean(own?.stale));
  const [validation, setValidation] = useState("");
  const [badScoreInput, setBadScoreInput] = useState(false);
  const [pendingSave, setPendingSave] = useState<PracticeValue | null>(null);
  const [composing, setComposing] = useState(false);
  const { save, busy, message, failed } = useWorkspaceSave(practiceWrite, slug);
  const dirty =
    value.score !== saved.score ||
    value.feel !== saved.feel ||
    (value.mods ?? null) !== (saved.mods ?? null) ||
    value.comment.trim() !== saved.comment.trim();
  const unsaved = dirty || pendingSave !== null || busy || badScoreInput;
  const problem = badScoreInput
    ? tr("Enter a valid practice score, feel and comment.")
    : validation;
  const feedback =
    problem || (busy ? tr("Saving…") : failed || !dirty ? message : "");
  const dirtyId = `${entry.id}-${variant}`;
  useEffect(() => {
    onDirty(dirtyId, unsaved);
    return () => onDirty(dirtyId, false);
  }, [dirtyId, unsaved, onDirty]);
  function updateValue(changes: Partial<PracticeValue>) {
    setValidation("");
    setValue((current) => ({ ...current, ...changes }));
  }
  const label = slotLabel(entry.category, entry.position);
  const isTeamBest =
    !dirty &&
    !stale &&
    value.score !== null &&
    teammates.every(
      (record) =>
        record.stale ||
        record.score === null ||
        record.mods !== (value.mods ?? undefined) ||
        value.score! >= record.score,
    );
  async function persist(snapshot: PracticeValue) {
    setValidation("");
    const parsed = practiceValueSchema.safeParse(snapshot);
    if (!parsed.success) {
      setValidation(tr("Enter a valid practice score, feel and comment."));
      return;
    }
    setPendingSave(parsed.data);
    const next = await save({
      ...parsed.data,
      ...(fm ? { variant, mods: parsed.data.mods ?? null } : {}),
      entryId: entry.id,
      expectedContext: entry.context,
      expectedVersion: version,
      action: "save_practice",
    });
    if (next === undefined) return;
    setVersion(next);
    setSaved(parsed.data);
    setPendingSave(null);
    setStale(false);
    onSaved(variant, {
      userId: data.actorId,
      score: parsed.data.score,
      feel: parsed.data.feel ?? null,
      comment: parsed.data.comment,
      ...(parsed.data.mods ? { mods: parsed.data.mods } : {}),
      version: next,
      updatedAt: new Date().toISOString(),
      stale: false,
    });
    return next;
  }
  async function savePractice() {
    if (
      data.readOnly ||
      composing ||
      badScoreInput ||
      busy ||
      (!dirty && !pendingSave)
    )
      return;
    // A failed request may have committed. Confirm the same snapshot on retry.
    await persist(pendingSave ?? value);
  }
  useImperativeHandle(importRef, () => async (candidate) => {
    if (
      data.readOnly ||
      unsaved ||
      composing ||
      version !== candidate.expectedVersion ||
      entry.context !== candidate.expectedContext ||
      (value.score !== null && value.score >= candidate.score)
    )
      return false;
    const imported = {
      ...value,
      score: candidate.score,
      ...(fm ? { mods: candidate.mods } : {}),
    };
    setValue(imported);
    return (await persist(imported)) !== undefined;
  });
  const autosave = useEffectEvent(savePractice);
  useEffect(() => {
    if (!dirty || busy || failed || data.readOnly || composing || badScoreInput)
      return;
    const timer = window.setTimeout(() => void autosave(), autosaveDelay);
    return () => window.clearTimeout(timer);
  }, [value, dirty, busy, failed, data.readOnly, composing, badScoreInput]);

  return (
    <form
      className={styles.practiceForm}
      aria-label={`${tr("My practice")}: ${label}${fm ? ` · ${variant}` : ""}`}
      onCompositionStart={() => setComposing(true)}
      onCompositionEnd={() => setComposing(false)}
      onSubmit={(event) => event.preventDefault()}
    >
      {stale && (
        <p className="notice small">
          {tr(
            "This map or its mod policy changed. Your previous record is shown below; enter a new record for the current map.",
          )}
        </p>
      )}
      <div className={styles.practiceRow}>
        <div className={styles.practiceTopRow}>
          {fm && (
            <label className={`field ${styles.practiceMods}`}>
              <span className="sr-only">{tr("Mod combination")}</span>
              <select
                value={value.mods ?? ""}
                onChange={(event) =>
                  updateValue({
                    mods: (event.target.value || null) as FmPracticeMod | null,
                  })
                }
              >
                <option value="">{tr("Mod combination")}</option>
                {fmPracticeMods.map((mods) => (
                  <option key={mods}>{mods}</option>
                ))}
              </select>
            </label>
          )}
          <label className={`field ${styles.practiceScoreField}`}>
            <span className="sr-only">{tr("Practice score")}</span>
            <input
              className={isTeamBest ? styles.bestScore : undefined}
              type="number"
              inputMode="numeric"
              min={0}
              max={Number.MAX_SAFE_INTEGER}
              step={1}
              placeholder={tr("Score")}
              value={value.score ?? ""}
              aria-invalid={badScoreInput || undefined}
              onChange={(event) => {
                const input = event.currentTarget;
                setBadScoreInput(input.validity.badInput);
                updateValue({
                  score: input.value === "" ? null : Number(input.value),
                });
              }}
            />
            {isTeamBest && (
              <span className={styles.bestStar} aria-hidden="true">
                ★
              </span>
            )}
          </label>
          <div
            className={styles.feelSegment}
            role="group"
            aria-label={tr("Feel")}
          >
            {feelOrder.map((feel) => {
              const pressed = value.feel === feel;
              return (
                <button
                  key={feel}
                  type="button"
                  className={styles.feelButton}
                  data-feel={feel}
                  aria-pressed={pressed}
                  title={`${tr("Feel")}: ${feelLabels[feel]}`}
                  onClick={() =>
                    updateValue({ feel: pressed ? null : feel })
                  }
                >
                  {feelLabels[feel]}
                </button>
              );
            })}
          </div>
        </div>
        <label className={`field ${styles.practiceComment}`}>
          <span className="sr-only">{tr("Practice comment")}</span>
          <textarea
            maxLength={2000}
            rows={1}
            placeholder={tr("Notes")}
            value={value.comment}
            onChange={(event) => updateValue({ comment: event.target.value })}
          />
        </label>
      </div>
      {dirty && !feedback && (
        <span className={styles.draftMark} role="status">
          {tr("Unsaved changes")}
        </span>
      )}
      {feedback && (
        <p
          role={problem || failed ? "alert" : "status"}
          className={problem || failed ? "error-text small" : "muted small"}
        >
          {feedback}
        </p>
      )}
      {failed && pendingSave && (
        <button
          className={`secondary ${styles.practiceRetry}`}
          type="button"
          disabled={composing || badScoreInput}
          onClick={() => void savePractice()}
        >
          {tr("Retry")}
        </button>
      )}
      {stale && own && (
        <details className={styles.previousRecord}>
          <summary>{tr("Previous map context")}</summary>
          <p>
            {own.score?.toLocaleString(tr.locale) ?? "—"}
            {own.feel ? ` · ${feelLabels[own.feel]}` : ""}
            {own.mods ? ` · ${own.mods}` : ""}
          </p>
          {own.comment && <PracticeComment comment={own.comment} />}
        </details>
      )}
    </form>
  );
}

function PracticeEntry({
  importEditors,
  entry,
  data,
  slug,
  onDirty,
  hidden,
  onRecordSaved,
}: {
  entry: Entry;
  data: PracticeWorkspace;
  slug: string;
  onDirty: (id: string, dirty: boolean) => void;
  hidden: boolean;
  importEditors: ImportEditors;
  onRecordSaved: (entryId: string, submitted: boolean) => void;
}) {
  const tr = useAppTranslations();
  const feelLabels = { bad: tr("Poor"), normal: tr("Okay"), good: tr("Good") };
  const links = beatmapLinks(entry.beatmapId, entry.metadata.setId);
  const label = slotLabel(entry.category, entry.position);
  const slotMod = slotModInfo(label);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">(
    "idle",
  );
  useEffect(() => {
    if (copyState !== "copied") return;
    const timer = window.setTimeout(() => setCopyState("idle"), 1600);
    return () => window.clearTimeout(timer);
  }, [copyState]);
  const [selected, setSelected] = useState("1");
  const [saved, setSaved] = useState<
    Partial<Record<PracticeVariant, PracticeRecord>>
  >({});
  const variants = [
    {
      variant: 1 as const,
      records: entry.records,
      ownVersion: entry.ownVersion,
    },
    ...(entry.fmVariants ?? []),
  ];
  const fm = variants.length > 1;
  const current =
    variants.find(({ variant }) => String(variant) === selected) ?? variants[0];
  const entriesForVariant = (variant: typeof current) => {
    const latest = saved[variant.variant];
    return latest && latest.version >= variant.ownVersion
      ? [
          ...variant.records.filter((record) => record.userId !== data.actorId),
          latest,
        ]
      : variant.records;
  };
  const records = entriesForVariant(current);
  const bestScores = new Map<FmPracticeMod | undefined, number>();
  for (const record of records) {
    if (record.score === null || record.stale) continue;
    bestScores.set(
      record.mods,
      Math.max(bestScores.get(record.mods) ?? 0, record.score),
    );
  }
  const tabsId = `practice-variant-${entry.id}`;
  const panelId = (id: string) => `${tabsId}-${id}-panel`;
  return (
    <tbody hidden={hidden} aria-labelledby={`map-${entry.id}`}>
      <tr>
        <th scope="row" className={styles.mapColumn}>
          <div className={styles.mapArtwork} aria-hidden="true">
            <BeatmapCover setId={entry.metadata.setId} compact />
          </div>
          <div className={styles.mapHeading}>
            <div className={styles.mapLine1}>
              <span
                className={styles.slotBadge}
                style={{ background: slotMod.bg, color: slotMod.color }}
              >
                {label}
              </span>
              <h2
                id={`map-${entry.id}`}
                className={styles.mapTitle}
                title={`${entry.metadata.artist} — ${entry.metadata.title}`}
              >
                <a
                  href={links.web ?? undefined}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={tr("Open on osu!")}
                >
                  {entry.metadata.artist} — {entry.metadata.title}
                </a>
              </h2>
              <button
                type="button"
                className={`secondary ${styles.copyButton}`}
                aria-label={`${tr("Copy beatmap ID")}: ${entry.beatmapId}`}
                title={
                  copyState === "failed"
                    ? tr("Could not copy the beatmap ID.")
                    : tr("Copy beatmap ID")
                }
                data-copied={copyState === "copied"}
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(
                      String(entry.beatmapId),
                    );
                    setCopyState("copied");
                  } catch {
                    setCopyState("failed");
                  }
                }}
              >
                <span className={styles.copyValue} aria-hidden="true">
                  {entry.beatmapId}
                </span>
                <SheetIcon kind={copyState === "copied" ? "check" : "copy"} />
              </button>
            </div>
            <div className={styles.mapLine2}>
              <p
                className={styles.mapMetadata}
                title={`${entry.metadata.difficulty} · ${entry.metadata.mapper}`}
              >
                {entry.metadata.difficulty} · {entry.metadata.mapper}
                {entry.category === "FM" && data.pool?.fmMode
                  ? ` · ${fmPolicyName(data.pool.fmMode)}${data.pool.fmRestrictions ? ` (${data.pool.fmRestrictions})` : ""}`
                  : ""}
              </p>
              {fm && (
                <PracticeTabs
                  id={tabsId}
                  label={`${tr("Mod combinations")} · ${label}`}
                  items={variants.map((item) => {
                    const { variant } = item;
                    const own = entriesForVariant(item).find(
                      (record) => record.userId === data.actorId,
                    );
                    const mods = own ? own.mods : defaultFmMods[variant];
                    return {
                      id: String(variant),
                      label: mods ?? String(variant),
                      accessibleLabel: mods
                        ? `${variant} · ${mods}`
                        : String(variant),
                    };
                  })}
                  value={selected}
                  panel={panelId}
                  onChange={setSelected}
                  compact
                />
              )}
            </div>
            {copyState === "copied" && (
              <span className="sr-only" role="status">
                {tr("Copied")}
              </span>
            )}
            {copyState === "failed" && (
              <p className="error-text small" role="alert">
                {tr("Could not copy the beatmap ID.")}
              </p>
            )}
          </div>
        </th>
        {practiceParticipants(data).map((player) => {
          const record = records.find((value) => value.userId === player.osuId);
          const own = player.osuId === data.actorId;
          const bestForMods = record ? bestScores.get(record.mods) : undefined;
          const isBest =
            Boolean(record) &&
            !record!.stale &&
            record!.score !== null &&
            bestForMods !== undefined &&
            record!.score === bestForMods;
          const barPct =
            record &&
            !record.stale &&
            record.score !== null &&
            bestForMods &&
            bestForMods > 0
              ? Math.max(12, Math.round((record.score / bestForMods) * 100))
              : 0;
          const display = record ? (
            <div className={styles.comparisonRecord}>
              {(record.stale || record.mods) && (
                <div className={styles.recordMetaBadges}>
                  {record.stale && (
                    <span className="badge">{tr("Previous map context")}</span>
                  )}
                  {record.mods && (
                    <span className={styles.modMiniBadge}>{record.mods}</span>
                  )}
                </div>
              )}
              <div className={styles.comparisonValues}>
                <strong className={isBest ? styles.bestScore : undefined}>
                  {isBest && (
                    <span className={styles.bestInlineStar} aria-hidden="true">
                      ★
                    </span>
                  )}
                  <span className="sr-only">{tr("Practice score")}: </span>
                  {record.score?.toLocaleString(tr.locale) ?? "—"}
                </strong>
                {record.feel && (
                  <span className={styles.feelPill} data-feel={record.feel}>
                    <span className="sr-only">{tr("Feel")}: </span>
                    {feelLabels[record.feel]}
                  </span>
                )}
              </div>
              {barPct > 0 && (
                <div className={styles.scoreBarTrack} aria-hidden="true">
                  <div
                    className={styles.scoreBarFill}
                    data-best={isBest || undefined}
                    style={{ width: `${barPct}%` }}
                  />
                </div>
              )}
              {record.comment && <PracticeComment comment={record.comment} />}
            </div>
          ) : (
            <span className={styles.noRecord} title={tr("Not submitted")}>
              <span aria-hidden="true">—</span>
              <span className="sr-only">{tr("Not submitted")}</span>
            </span>
          );

          return (
            <td key={player.osuId} data-own={own}>
              {own
                ? variants.map((item) => {
                    const id = String(item.variant);
                    return (
                      <div
                        key={`${id}-${item.ownVersion}`}
                        id={fm ? panelId(id) : undefined}
                        role={fm ? "tabpanel" : undefined}
                        aria-labelledby={fm ? `${tabsId}-${id}` : undefined}
                        hidden={item.variant !== current.variant}
                      >
                        {data.readOnly ? (
                          item.variant === current.variant && display
                        ) : (
                          <PracticeEditor
                            importRef={(apply) => {
                              const key = `${entry.id}-${item.variant}`;
                              if (apply) importEditors.current.set(key, apply);
                              else importEditors.current.delete(key);
                            }}
                            entry={entry}
                            data={data}
                            slug={slug}
                            onDirty={onDirty}
                            variant={item.variant}
                            initialVersion={item.ownVersion}
                            own={item.records.find(
                              (record) => record.userId === data.actorId,
                            )}
                            teammates={item.records.filter(
                              (record) => record.userId !== data.actorId,
                            )}
                            onSaved={(variant, latest) => {
                              setSaved((previous) => {
                                const next = {
                                  ...previous,
                                  [variant]: latest,
                                };
                                const anySubmitted = variants.some((v) => {
                                  const candidate =
                                    next[v.variant] ??
                                    v.records.find(
                                      (r) => r.userId === data.actorId,
                                    );
                                  return hasSubmittedRecord(candidate);
                                });
                                onRecordSaved(entry.id, anySubmitted);
                                return next;
                              });
                            }}
                          />
                        )}
                      </div>
                    );
                  })
                : display}
            </td>
          );
        })}
      </tr>
    </tbody>
  );
}

export function PlayerPractice({
  slug,
  data,
}: {
  slug: string;
  data: PracticeWorkspace;
}) {
  const tr = useAppTranslations(),
    router = useRouter();
  const importEditors = useRef(new Map<string, ImportScore>());
  const [dirtyIds, setDirtyIds] = useState<string[]>([]);
  const [importOpen, setImportOpen] = useState(false);
  const [ownFilledOverrides, setOwnFilledOverrides] = useState<
    Record<string, boolean>
  >({});
  const [onDirty] = useState(
    () => (id: string, dirty: boolean) =>
      setDirtyIds((ids) =>
        dirty
          ? ids.includes(id)
            ? ids
            : [...ids, id]
          : ids.filter((value) => value !== id),
      ),
  );
  const dirty = dirtyIds.length > 0;
  useUnsavedWorkspace(dirty);
  const proceed = () =>
    !dirty || window.confirm(tr("Discard your unsaved changes?"));
  const entries = useMemo(
    () => data.pool?.entries.toSorted(compareMappoolSlots) ?? [],
    [data.pool],
  );
  const mods = mappoolSlotOrder.filter((category) =>
    entries.some((entry) => entry.category === category),
  );
  const filters = [
    { id: "all", label: tr("All beatmaps"), count: entries.length },
    ...mods.map((category) => ({
      id: category,
      label: category,
      count: entries.filter((entry) => entry.category === category).length,
    })),
  ];
  const [selectedMod, setSelectedMod] = useState("all");
  const filter = filters.find((item) => item.id === selectedMod) ?? filters[0];
  const visibleEntries = useMemo(
    () =>
      filter.id === "all"
        ? entries
        : entries.filter((entry) => entry.category === filter.id),
    [entries, filter.id],
  );
  const recordsLabel = `${tr("Team practice records")} · ${filter.label}`;
  const players = practiceParticipants(data);
  const teammateCount = players.filter(
    (player) => player.osuId !== data.actorId,
  ).length;
  const ownWidth =
    teammateCount < players.length ? " + var(--practice-own-width)" : "";
  const poolPanel = useRef<HTMLElement>(null);
  const poolFrame = useRef<HTMLDialogElement>(null);
  const fullscreenButton = useRef<HTMLButtonElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const viewport = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const updateFullscreen = () => {
      const element = document.fullscreenElement;
      setFullscreen(element !== null && element === poolPanel.current);
    };
    document.addEventListener("fullscreenchange", updateFullscreen);
    return () => {
      document.removeEventListener("fullscreenchange", updateFullscreen);
    };
  }, []);

  async function toggleFullscreen() {
    const panel = poolPanel.current;
    const frame = poolFrame.current;
    if (!panel || !frame) return;
    if (frame.open) {
      frame.close();
    } else if (document.fullscreenElement === panel) {
      await document.exitFullscreen();
    } else {
      if (document.fullscreenEnabled && panel.requestFullscreen) {
        try {
          await panel.requestFullscreen();
          return;
        } catch {
          // Embedded previews can deny native fullscreen.
        }
      }
      if (!frame.isConnected || frame.open) return;
      frame.showModal();
      setExpanded(true);
      fullscreenButton.current?.focus();
    }
  }

  const isFullscreen = fullscreen || expanded;
  const fullscreenLabel = isFullscreen
    ? tr("Exit full screen")
    : tr("Full screen");
  const canImport = !data.readOnly && Boolean(data.pool?.entries.length);

  function playerFilledCount(osuId: number) {
    return visibleEntries.filter((entry) => {
      if (osuId === data.actorId && entry.id in ownFilledOverrides) {
        return ownFilledOverrides[entry.id];
      }
      const allRecords = [
        ...entry.records,
        ...(entry.fmVariants?.flatMap((variant) => variant.records) ?? []),
      ];
      return allRecords.some(
        (record) => record.userId === osuId && hasSubmittedRecord(record),
      );
    }).length;
  }

  return (
    <div className={styles.workspace}>
      {/* Strip 1: Pool tabs + compact utility controls */}
      <div className={styles.topStrip}>
        <div className={styles.poolTabs}>
          {data.pools.length ? (
            <PracticeTabs
              id="practice-pool-tab"
              label={tr("Published mappool")}
              items={data.pools.map((pool) => ({
                id: pool.id,
                label:
                  pool.roundName && pool.roundName !== pool.name
                    ? `${pool.roundName} · ${pool.name}`
                    : pool.name,
              }))}
              value={data.pool?.id ?? ""}
              panel={() => "practice-pool-panel"}
              onChange={(id) => {
                if (id !== data.pool?.id && proceed())
                  router.push(
                    `/tournaments/${slug}/player/practice?pool=${id}`,
                  );
              }}
            />
          ) : (
            <p className="muted small">{tr("No published mappools yet")}</p>
          )}
        </div>
        <div className={styles.utilityActions}>
          {data.readOnly ? (
            <span className={styles.readonlyPill}>
              {tr("This player workspace is read-only.")}
            </span>
          ) : (
            <span
              className={styles.autosaveChip}
              title={tr("Practice changes save automatically.")}
            >
              <SheetIcon kind="save" />
              <span>{tr("Practice changes save automatically.")}</span>
            </span>
          )}
          {canImport && (
            <button
              type="button"
              className={`secondary ${styles.importToggleButton}`}
              aria-expanded={importOpen}
              onClick={() => setImportOpen((current) => !current)}
            >
              <SheetIcon kind="download" />
              <span>{tr("Import from osu! match")}</span>
            </button>
          )}
          <button
            type="button"
            className={`secondary ${styles.reloadButton}`}
            aria-label={tr("Reload team records")}
            title={tr("Reload team records")}
            onClick={() => window.location.reload()}
          >
            <SheetIcon kind="reload" />
          </button>
        </div>
      </div>

      {canImport && importOpen && data.pool && (
        <PracticeMatchImport
          key={data.pool.id}
          slug={slug}
          poolId={data.pool.id}
          drawerOnly
          applyScore={async (candidate) => {
            const apply = importEditors.current.get(
              `${candidate.entryId}-${candidate.variant}`,
            );
            return apply ? apply(candidate) : false;
          }}
        />
      )}

      {data.pool?.entries.length ? (
        <dialog
          ref={poolFrame}
          aria-label={tr("Team practice records")}
          className={styles.practiceFrame}
          onClose={() => {
            setExpanded(false);
            fullscreenButton.current?.focus();
          }}
        >
          <section
            ref={poolPanel}
            id="practice-pool-panel"
            role="tabpanel"
            aria-labelledby={`practice-pool-tab-${data.pool.id}`}
            className={styles.practicePool}
          >
            {/* Strip 2: Mod pills + compact shared context & fullscreen */}
            <div className={styles.filterStrip}>
              <div className={styles.poolTabs}>
                <PracticeTabs
                  id="practice-mod-tab"
                  label={tr("Mods")}
                  items={filters}
                  value={filter.id}
                  panel={() => "practice-mod-panel"}
                  onChange={(id) => {
                    setSelectedMod(id);
                    if (viewport.current) viewport.current.scrollTop = 0;
                  }}
                  pill
                />
              </div>
              <div className={styles.filterMeta}>
                <p className={styles.sharedHint}>
                  {data.team
                    ? tr(
                        "Shared with {value0}. Only you can edit your own records.",
                        { value0: data.team.name },
                      )
                    : tr(
                        "You can save practice before joining a team. Your records become visible to your team when assigned.",
                      )}
                </p>
                <div className={styles.feelLegend} aria-hidden="true">
                  <span data-feel="good">{tr("Good")}</span>
                  <span data-feel="normal">{tr("Okay")}</span>
                  <span data-feel="bad">{tr("Poor")}</span>
                </div>
                <button
                  ref={fullscreenButton}
                  type="button"
                  className={`secondary ${styles.iconButton}`}
                  aria-label={fullscreenLabel}
                  title={fullscreenLabel}
                  onClick={toggleFullscreen}
                >
                  <SheetIcon
                    kind={isFullscreen ? "fullscreen-exit" : "fullscreen"}
                  />
                </button>
              </div>
            </div>
            <div
              id="practice-mod-panel"
              role="tabpanel"
              aria-labelledby={`practice-mod-tab-${filter.id}`}
              className={styles.modPanel}
            >
              <div
                ref={viewport}
                className={styles.comparisonViewport}
                role="region"
                aria-label={recordsLabel}
                tabIndex={0}
              >
                <table
                  className={styles.comparisonTable}
                  style={{
                    minWidth: `calc(var(--practice-map-width)${ownWidth} + ${teammateCount} * var(--practice-teammate-width))`,
                  }}
                >
                  <colgroup>
                    <col style={{ width: "var(--practice-map-width)" }} />
                    {players.map((player) => (
                      <col
                        key={player.osuId}
                        style={{
                          width:
                            player.osuId === data.actorId
                              ? "var(--practice-own-width)"
                              : "var(--practice-teammate-width)",
                        }}
                      />
                    ))}
                  </colgroup>
                  <caption className="sr-only">{recordsLabel}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{tr("Beatmap")}</th>
                      {players.map((player) => {
                        const filled = playerFilledCount(player.osuId);
                        const total = visibleEntries.length;
                        const pct = total
                          ? Math.round((filled / total) * 100)
                          : 0;
                        const isOwn = player.osuId === data.actorId;
                        return (
                          <th scope="col" key={player.osuId} data-own={isOwn}>
                            <div className={styles.memberHeading}>
                              <Avatar
                                osuId={player.osuId}
                                username={player.username}
                              />
                              <div className={styles.memberName}>
                                <div className={styles.memberTitleRow}>
                                  <strong title={player.username}>
                                    {player.username}
                                  </strong>
                                  {isOwn && <small>{tr("My practice")}</small>}
                                </div>
                                <div
                                  className={styles.memberProgress}
                                  aria-hidden="true"
                                >
                                  <span className={styles.memberProgressTrack}>
                                    <span
                                      className={styles.memberProgressFill}
                                      style={{ width: `${pct}%` }}
                                    />
                                  </span>
                                  <span className={styles.memberProgressCount}>
                                    {filled}/{total}
                                  </span>
                                </div>
                              </div>
                            </div>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  {entries.map((entry) => (
                    <PracticeEntry
                      importEditors={importEditors}
                      key={`${entry.id}-${entry.context}-${entry.ownVersion}-${entry.fmVariants?.map(({ ownVersion }) => ownVersion).join("-") ?? ""}`}
                      slug={slug}
                      data={data}
                      entry={entry}
                      onDirty={onDirty}
                      onRecordSaved={(entryId, submitted) =>
                        setOwnFilledOverrides((prev) =>
                          prev[entryId] === submitted
                            ? prev
                            : { ...prev, [entryId]: submitted },
                        )
                      }
                      hidden={
                        filter.id !== "all" && entry.category !== filter.id
                      }
                    />
                  ))}
                </table>
              </div>
            </div>
          </section>
        </dialog>
      ) : (
        <EmptyState title={tr("No practice maps yet")}>
          {tr("Published mappool entries will appear here automatically.")}
        </EmptyState>
      )}
    </div>
  );
}
