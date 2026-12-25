"use client";
import {
  Fragment,
  useEffect,
  useEffectEvent,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type Ref,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { downloadBlob } from "@/lib/browser-download";
import { useAppTranslations } from "@/i18n/shared";
import type { PracticeWorkspace } from "@/lib/player-workspace";
import { practiceWrite } from "@/lib/player-workspace-contracts";
import {
  bestPracticeLineup,
  practiceScoreRanks,
  practiceScoreStats,
  practiceSoloScores,
  practiceTeamScoreStats,
} from "@/lib/practice-lineup";
import {
  defaultFmMods,
  practiceValueSchema,
  fmPracticeMods,
  practiceAttemptLimit,
  practiceFeels,
  validPracticeScoreOrder,
  type PracticeVariant,
  type PracticeValue,
  type PracticeVote,
} from "@/lib/player-workspace-model";
import {
  compareMappoolSlots,
  fmPolicyName,
  mappoolSlotOrder,
  slotLabel,
} from "@/lib/mappool-model";
import { beatmapLinks } from "@/lib/beatmap-links";
import { getModInfo, slotModInfo } from "@/lib/mod-colors";
import { Avatar } from "./avatar";
import { BeatmapCover } from "./beatmap-cover";
import { EmptyState } from "./ui";
import { SheetIcon } from "./sheet-icon";
import { useCopyFeedback } from "./use-copy-feedback";
import { ConfirmDialog } from "./confirm-dialog";
import { useUnsavedWorkspace, useWorkspaceSave } from "./player-workspace-save";
import { PracticeMatchImport, type ImportScore } from "./practice-match-import";
import {
  PracticeDialog,
  PracticeEditableNote,
  PracticeFeelPicker,
  PracticeFeelPill,
  practiceFeelStyle,
  PracticeLineupSummary,
  PracticeMapVotes,
  PracticeModText,
  PracticeNote,
  PracticeScorePair,
  PracticeScoreValue,
  practiceScoreStyle,
  type PracticeVoteRecord,
} from "./player-practice-comparison";
import { PracticeSoloScores } from "./practice-solo-scores";
import styles from "./player-workspace.module.css";

type Entry = NonNullable<PracticeWorkspace["pool"]>["entries"][number];
type PracticeRecord = Entry["records"][number];
type SavedVariants = Partial<Record<PracticeVariant, PracticeRecord>>;
type EditorSaveStatus = {
  unsaved: boolean;
  dirty: boolean;
  busy: boolean;
  failed: boolean;
  saved: boolean;
};
const empty: PracticeValue = { score: null, feel: null, comment: "" };
type ImportEditors = RefObject<Map<string, ImportScore>>;
const autosaveDelay = 750;
const teamScoreFields = ["average", "best"] as const;
type ScoreField = (typeof teamScoreFields)[number];
const inlineFmMods = ["NM", "HD", "HR", "HD+HR", "EZ", "HD+EZ"] as const;

function isValueDirty(value: PracticeValue, saved: PracticeValue): boolean {
  return (
    value.score !== saved.score ||
    JSON.stringify(value.teamScores ?? null) !==
      JSON.stringify(saved.teamScores ?? null) ||
    value.feel !== saved.feel ||
    JSON.stringify(value.scoreAttempts ?? []) !==
      JSON.stringify(saved.scoreAttempts ?? []) ||
    (value.mods ?? null) !== (saved.mods ?? null) ||
    value.comment.trim() !== saved.comment.trim()
  );
}

function practiceParticipants(data: PracticeWorkspace) {
  return [
    ...data.participants.filter((player) => player.osuId === data.actorId),
    ...data.participants.filter((player) => player.osuId !== data.actorId),
  ];
}

function hasSubmittedRecord(
  record: PracticeRecord | undefined,
  solo: boolean,
): boolean {
  if (!record || record.stale) return false;
  const { best, average } = solo
    ? practiceScoreStats(record)
    : practiceTeamScoreStats(record);
  return (
    best !== null ||
    average !== null ||
    record.feel !== null ||
    record.comment.trim().length > 0
  );
}

function practiceVariants(entry: Entry, saved: SavedVariants | undefined) {
  return [
    {
      variant: 1 as const,
      records: entry.records,
      ownVersion: entry.ownVersion,
    },
    ...(entry.fmVariants ?? []),
  ].map((item) => {
    const latest = saved?.[item.variant];
    if (!latest || latest.version <= item.ownVersion) return item;
    return {
      ...item,
      records: [
        ...item.records.filter((record) => record.userId !== latest.userId),
        latest,
      ],
    };
  });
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
    accentColor?: string;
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
          data-mod-pill={item.accentColor ? "true" : undefined}
          style={
            item.accentColor
              ? ({ "--pill-mod": item.accentColor } as CSSProperties)
              : undefined
          }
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

function PracticeEditor({
  importRef,
  entry,
  data,
  slug,
  onStatusChange,
  variant,
  initialVersion,
  own,
  solo,
  inlineScoreTarget,
  onOpenRecord,
  onOpenSoloScores,
  onSaved,
}: {
  entry: Entry;
  data: PracticeWorkspace;
  slug: string;
  onStatusChange: (id: string, status: EditorSaveStatus | null) => void;
  variant: PracticeVariant;
  initialVersion: number;
  own: PracticeRecord | undefined;
  solo: boolean;
  inlineScoreTarget: HTMLDivElement | null;
  onOpenRecord: () => void;
  onOpenSoloScores: () => void;
  onSaved: (variant: PracticeVariant, record: PracticeRecord) => void;
  importRef: Ref<ImportScore>;
}) {
  const tr = useAppTranslations();
  const fm = entry.category === "FM";
  const scoreFieldId = useId();
  const initial: PracticeValue =
    own && !own.stale
      ? {
          score: own.score,
          feel: own.feel,
          comment: own.comment,
          mods: own.mods,
          scoreAttempts: own.scoreAttempts,
          teamScores: own.teamScores,
        }
      : fm
        ? { ...empty, mods: own ? own.mods : defaultFmMods[variant] }
        : empty;
  const [value, setValue] = useState(initial),
    [saved, setSaved] = useState(initial);
  const [version, setVersion] = useState(initialVersion);
  const [stale, setStale] = useState(Boolean(own?.stale));
  const [validation, setValidation] = useState("");
  const [invalidScores, setInvalidScores] = useState({
    best: false,
    average: false,
  });
  const [pendingMod, setPendingMod] = useState<string | null>(null);
  const inlineModSelectRef = useRef<HTMLSelectElement>(null);
  const editorModSelectRef = useRef<HTMLSelectElement>(null);
  const [pendingSave, setPendingSave] = useState<PracticeValue | null>(null);
  const [hasSaved, setHasSaved] = useState(false);
  const [composing, setComposing] = useState(false);
  const { save, busy, message, failed, unconfirmed } = useWorkspaceSave(
    practiceWrite,
    slug,
  );
  const dirty = isValueDirty(value, saved);
  const retrySnapshot = failed && !unconfirmed ? null : pendingSave;
  const badScoreInput = Object.values(invalidScores).some(Boolean);
  const invalidScoreOrder =
    value.teamScores != null && !validPracticeScoreOrder(value.teamScores);
  const unsaved = dirty || retrySnapshot !== null || busy || badScoreInput;
  const problem = badScoreInput
    ? tr("Enter a valid practice score, feel and comment.")
    : invalidScoreOrder
      ? tr("Average score cannot exceed highest score.")
      : validation;
  const errorText = problem || (failed ? message : "");
  const dirtyId = `${entry.id}-${variant}`;
  useEffect(() => {
    onStatusChange(dirtyId, {
      unsaved,
      dirty,
      busy,
      failed: Boolean(problem || failed),
      saved: hasSaved,
    });
  }, [
    dirtyId,
    unsaved,
    dirty,
    busy,
    problem,
    failed,
    hasSaved,
    onStatusChange,
  ]);
  useEffect(
    () => () => onStatusChange(dirtyId, null),
    [dirtyId, onStatusChange],
  );
  function updateValue(
    changes: Partial<PracticeValue>,
    badInput = badScoreInput,
  ) {
    setValidation("");
    const next = { ...value, ...changes };
    setValue(next);
    const nextDirty = isValueDirty(next, saved);
    onStatusChange(dirtyId, {
      unsaved: nextDirty || retrySnapshot !== null || busy || badInput,
      dirty: nextDirty,
      busy,
      failed: Boolean(badInput || failed),
      saved: hasSaved,
    });
  }
  const label = slotLabel(entry.category, entry.position);
  const { best: ownBest, average: soloAverage } = practiceScoreStats(value);
  const teamScores = value.teamScores ?? {
    best: ownBest,
    average: soloAverage,
  };
  const scoreLabels = {
    average: tr("Average score"),
    best: tr("Highest score"),
  };
  const canSave =
    !data.readOnly &&
    !busy &&
    (retrySnapshot !== null ||
      (dirty && !composing && !badScoreInput && !invalidScoreOrder));
  function changeScore(field: ScoreField, input: HTMLInputElement) {
    const nextInvalid = { ...invalidScores, [field]: !input.validity.valid };
    setInvalidScores(nextInvalid);
    const score = input.value === "" ? null : Number(input.value);
    updateValue(
      { teamScores: { ...teamScores, [field]: score } },
      Object.values(nextInvalid).some(Boolean),
    );
  }
  function changeMods(selected: string, confirmed = false) {
    const mods = fmPracticeMods.find((mods) => mods === selected) ?? null;
    const previousMods = value.mods ?? null;
    if (mods === previousMods) return;
    const attempts = value.scoreAttempts ?? [];
    if (value.score !== null && attempts.length >= practiceAttemptLimit) {
      setValidation(tr("Remove a Solo score before changing the Mod."));
      return;
    }
    if (
      !confirmed &&
      (value.teamScores?.best != null || value.teamScores?.average != null)
    ) {
      setPendingMod(selected);
      return;
    }
    setInvalidScores({ best: false, average: false });
    updateValue(
      {
        mods,
        teamScores: null,
        ...(value.score === null
          ? {}
          : {
              score: null,
              scoreAttempts: [
                { score: value.score, mods: previousMods },
                ...attempts,
              ],
            }),
      },
      false,
    );
  }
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
    setHasSaved(true);
    setStale(false);
    onSaved(variant, {
      userId: data.actorId,
      score: parsed.data.score,
      ...(parsed.data.scoreAttempts?.length
        ? { scoreAttempts: parsed.data.scoreAttempts }
        : {}),
      ...(parsed.data.teamScores ? { teamScores: parsed.data.teamScores } : {}),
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
    if (!canSave) return;
    // A failed request may have committed. Confirm the same snapshot on retry.
    await persist(retrySnapshot ?? value);
  }
  function scoreInput(field: ScoreField, inline = false) {
    const score = teamScores[field];
    const input = (
      <input
        id={inline ? undefined : `${scoreFieldId}-${field}`}
        className={styles.scoreInput}
        style={practiceScoreStyle(score)}
        type="number"
        inputMode="numeric"
        min={0}
        max={Number.MAX_SAFE_INTEGER}
        step={1}
        value={score ?? ""}
        aria-label={inline ? scoreLabels[field] : undefined}
        aria-invalid={
          invalidScores[field] ||
          (field === "average" && invalidScoreOrder) ||
          undefined
        }
        onChange={(event) => changeScore(field, event.currentTarget)}
        onKeyDown={
          inline
            ? (event) => {
                if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  void savePractice();
                }
              }
            : undefined
        }
      />
    );
    return inline ? (
      <span className={styles.inlineScoreBox} data-score-kind={field}>
        {input}
        {score !== null && (
          <span className={styles.inlineScoreText} aria-hidden="true">
            <PracticeScoreValue value={score} />
          </span>
        )}
      </span>
    ) : (
      input
    );
  }
  function inlineScore(field: ScoreField) {
    if (!solo) return scoreInput(field, true);
    const scoreId = `${scoreFieldId}-solo-${field}`;
    return (
      <button
        type="button"
        className={`${styles.inlineScoreBox} ${styles.inlineSoloScore}`}
        data-score-kind={field}
        aria-haspopup="dialog"
        aria-label={scoreLabels[field]}
        aria-describedby={scoreId}
        onClick={onOpenRecord}
      >
        <span id={scoreId}>
          <PracticeScoreValue
            value={field === "average" ? soloAverage : ownBest}
          />
        </span>
      </button>
    );
  }
  useImperativeHandle(importRef, () => async (candidate) => {
    if (
      data.readOnly ||
      unsaved ||
      composing ||
      version !== candidate.expectedVersion ||
      entry.context !== candidate.expectedContext ||
      (!candidate.attempts &&
        value.score !== null &&
        value.score >= candidate.score)
    )
      return false;
    const imported = {
      ...value,
      ...(candidate.attempts
        ? {
            scoreAttempts: [
              ...(value.scoreAttempts ?? []),
              ...candidate.attempts,
            ].slice(0, practiceAttemptLimit),
          }
        : { score: candidate.score }),
      ...(fm ? { mods: candidate.mods } : {}),
    };
    setValue(imported);
    return (await persist(imported)) !== undefined;
  });
  const autosave = useEffectEvent(savePractice);
  useEffect(() => {
    if (
      !dirty ||
      busy ||
      failed ||
      data.readOnly ||
      composing ||
      badScoreInput ||
      invalidScoreOrder
    )
      return;
    const timer = window.setTimeout(() => void autosave(), autosaveDelay);
    return () => window.clearTimeout(timer);
  }, [
    value,
    dirty,
    busy,
    failed,
    data.readOnly,
    composing,
    badScoreInput,
    invalidScoreOrder,
  ]);

  const feedback = (inline = false) => (
    <>
      {errorText && (
        <p role="alert" className="error-text small">
          {errorText}
        </p>
      )}
      {failed && retrySnapshot && (
        <button
          className={`secondary ${inline ? styles.scoreAction : styles.practiceRetry}`}
          type="button"
          disabled={!canSave}
          onClick={() => void savePractice()}
        >
          {tr("Retry")}
        </button>
      )}
    </>
  );

  return (
    <form
      className={styles.practiceForm}
      aria-label={`${tr("My practice")}: ${label}${fm ? ` · ${variant}` : ""}`}
      onCompositionStart={() => setComposing(true)}
      onCompositionEnd={() => setComposing(false)}
      onSubmit={(event) => {
        event.preventDefault();
        void savePractice();
      }}
    >
      {pendingMod !== null && (
        <div
          className={styles.modConfirmBanner}
          role="region"
          aria-label={tr("Mod combination")}
        >
          <p className={styles.modConfirmCopy}>
            {tr("Change the Mod and clear its entered Team scores?")}
          </p>
          <div className={styles.modConfirmActions}>
            <button
              type="button"
              className="secondary"
              onClick={() => {
                setPendingMod(null);
                requestAnimationFrame(() =>
                  (
                    editorModSelectRef.current ?? inlineModSelectRef.current
                  )?.focus(),
                );
              }}
            >
              {tr("Keep current Mod")}
            </button>
            <button
              type="button"
              className="secondary destructive-action"
              onClick={() => {
                const next = pendingMod;
                setPendingMod(null);
                changeMods(next, true);
              }}
            >
              {tr("Clear scores & change Mod")}
            </button>
          </div>
        </div>
      )}
      {inlineScoreTarget &&
        createPortal(
          <div className={styles.inlineRecord} data-fm={fm || undefined}>
            <label className={styles.inlineField}>
              <span className={styles.inlineInnerLabel} aria-hidden="true">
                {tr("avg.")}
              </span>
              {inlineScore("average")}
            </label>
            {fm && (
              <select
                ref={inlineModSelectRef}
                className={styles.inlineModSelect}
                data-select-compact=""
                aria-label={tr("Mod combination")}
                value={value.mods ?? ""}
                onChange={(event) => changeMods(event.target.value)}
              >
                {value.mods == null && (
                  <option value="" disabled>
                    {tr("Mods")}
                  </option>
                )}
                {inlineFmMods.map((mods) => (
                  <option key={mods} value={mods}>
                    {mods === "HD+EZ" ? "EZHD" : mods.replace("+", "")}
                  </option>
                ))}
              </select>
            )}
            <div className={styles.inlineFeel}>
              <PracticeFeelPicker
                value={value.feel ?? null}
                onChange={(feel) => updateValue({ feel })}
              />
            </div>
            <label className={styles.inlineField}>
              <span className={styles.inlineInnerLabel} aria-hidden="true">
                {tr("best")}
              </span>
              {inlineScore("best")}
            </label>
            <button
              className={`secondary ${styles.inlineAddRecord}`}
              type="button"
              aria-haspopup="dialog"
              aria-label={`${tr("Add record")} · ${label}`}
              onClick={onOpenSoloScores}
            >
              <span aria-hidden="true">+</span> {tr("Record")}
            </button>
            <div className={styles.inlineComment}>
              <PracticeEditableNote
                comment={value.comment}
                onChange={(comment) => updateValue({ comment })}
              />
            </div>
          </div>,
          inlineScoreTarget,
        )}
      {inlineScoreTarget &&
        errorText &&
        createPortal(
          <div className={styles.inlineSaveFeedback}>{feedback(true)}</div>,
          inlineScoreTarget,
        )}
      {stale && (
        <p className="notice small">
          {tr(
            "This map or its mod policy changed. Your previous record is shown below; enter a new record for the current map.",
          )}
        </p>
      )}
      <div className={styles.practiceRow}>
        <div className={styles.teamScoreEditor}>
          <div className={styles.teamScoreInputs}>
            {teamScoreFields.map((field) => {
              const id = `${scoreFieldId}-${field}`;
              return (
                <Fragment key={field}>
                  <label htmlFor={id}>{scoreLabels[field]}</label>
                  {scoreInput(field)}
                </Fragment>
              );
            })}
          </div>
          <button
            type="button"
            className={`secondary ${styles.scoreAction}`}
            disabled={ownBest === null || composing}
            onClick={() => {
              setInvalidScores({ best: false, average: false });
              updateValue(
                { teamScores: { best: ownBest, average: soloAverage } },
                false,
              );
            }}
          >
            {tr("Use Solo scores")}
          </button>
        </div>
        <div className={styles.feelField}>
          <span>{tr("Feel")}</span>
          <div
            className={styles.feelSegment}
            role="group"
            aria-label={tr("Feel")}
          >
            {practiceFeels.map((feel) => {
              const pressed = value.feel === feel;
              const label = tr("Feel {value0} out of 10", { value0: feel });
              return (
                <button
                  key={feel}
                  type="button"
                  className={styles.feelButton}
                  data-feel={feel}
                  style={practiceFeelStyle(feel)}
                  aria-pressed={pressed}
                  aria-label={label}
                  title={label}
                  onClick={() => updateValue({ feel: pressed ? null : feel })}
                >
                  {feel}
                </button>
              );
            })}
          </div>
        </div>
        <div className={styles.practiceBottomRow}>
          <label className={`field ${styles.practiceComment}`}>
            <span>{tr("Practice comment")}</span>
            <textarea
              maxLength={2000}
              rows={3}
              placeholder={tr("Notes")}
              value={value.comment}
              onChange={(event) => updateValue({ comment: event.target.value })}
            />
          </label>
          {fm && (
            <label className={`field ${styles.practiceMods}`}>
              <span className="sr-only">{tr("Mod combination")}</span>
              <select
                ref={editorModSelectRef}
                data-select-compact=""
                value={value.mods ?? ""}
                onChange={(event) => changeMods(event.target.value)}
              >
                <option value="">{tr("Mod combination")}</option>
                {fmPracticeMods.map((mods) => (
                  <option key={mods}>{mods}</option>
                ))}
              </select>
            </label>
          )}
        </div>
      </div>
      {feedback()}
      {stale && own && (
        <details className={styles.previousRecord}>
          <summary>{tr("Previous map context")}</summary>
          <PracticeScorePair record={own} team />
          {(own.feel !== null || own.mods) && (
            <p>
              {own.feel !== null && <PracticeFeelPill feel={own.feel} />}
              {own.mods ? ` ${own.mods}` : ""}
            </p>
          )}
          {own.comment && (
            <p className={styles.fullPracticeNote}>{own.comment}</p>
          )}
        </details>
      )}
      <PracticeSoloScores
        category={entry.category}
        value={value}
        onChange={updateValue}
        composing={composing}
        showAddForm={inlineScoreTarget !== null}
      />
      <div className={styles.recordSave}>
        <span role="status">
          {busy
            ? tr("Saving…")
            : dirty
              ? tr("Unsaved changes")
              : hasSaved
                ? tr("Saved")
                : ""}
        </span>
        <button type="submit" disabled={!canSave}>
          {tr("Save")}
        </button>
      </div>
    </form>
  );
}

function PracticeEntry({
  importEditors,
  entry,
  data,
  slug,
  onStatusChange,
  hidden,
  variants,
  lineup,
  votes,
  onVote,
  onToggleEx,
  onRecordSaved,
  solo,
  soloScoreColumns,
  notesExpanded,
}: {
  entry: Entry;
  data: PracticeWorkspace;
  slug: string;
  onStatusChange: (id: string, status: EditorSaveStatus | null) => void;
  hidden: boolean;
  importEditors: ImportEditors;
  variants: ReturnType<typeof practiceVariants>;
  lineup: ReturnType<typeof bestPracticeLineup>;
  votes: readonly PracticeVoteRecord[];
  onVote: (vote: PracticeVote | null) => void;
  onToggleEx: () => void;
  onRecordSaved: (variant: PracticeVariant, record: PracticeRecord) => void;
  solo: boolean;
  soloScoreColumns: readonly number[];
  notesExpanded: boolean;
}) {
  const tr = useAppTranslations();
  const links = beatmapLinks(entry.beatmapId, entry.metadata.setId);
  const label = slotLabel(entry.category, entry.position);
  const slotMod = slotModInfo(label);
  const { copyState, copyText } = useCopyFeedback({
    keepFailure: true,
    nativeOnly: true,
  });
  const [selected, setSelected] = useState("1");
  const editDialog = useRef<HTMLDialogElement>(null);
  const [inlineScoreTarget, setInlineScoreTarget] =
    useState<HTMLDivElement | null>(null);
  const readDialog = useRef<HTMLDialogElement>(null);
  const [reading, setReading] = useState<{
    username: string;
    record?: PracticeRecord;
    noteOnly: boolean;
  } | null>(null);
  function openEditor(showSoloScores = false) {
    const dialog = editDialog.current;
    if (!dialog) return;
    dialog.showModal();
    dialog.scrollTop = 0;
    if (showSoloScores) {
      const scores = Array.from(
        dialog.querySelectorAll<HTMLElement>("[data-solo-scores]"),
      ).find((section) => !section.closest("[hidden]"));
      const header = dialog.querySelector("header");
      if (scores && header) {
        dialog.scrollTop =
          scores.getBoundingClientRect().top -
          header.getBoundingClientRect().bottom;
      }
    }
  }
  useLayoutEffect(() => {
    if (reading && !readDialog.current?.open) readDialog.current?.showModal();
  }, [reading]);
  const fm = variants.length > 1;
  const current =
    variants.find(({ variant }) => String(variant) === selected) ?? variants[0];
  const records = current.records;
  const soloRecord = solo
    ? records.find(({ userId }) => userId === data.actorId)
    : undefined;
  const soloScores =
    soloRecord && !soloRecord.stale ? practiceSoloScores(soloRecord) : [];
  const teamPlayers = practiceParticipants(data);
  const players = solo
    ? teamPlayers.filter((player) => player.osuId === data.actorId)
    : teamPlayers;
  const names = new Map(
    teamPlayers.map((player) => [player.osuId, player.username]),
  );
  const lineupPositions = new Map(
    lineup.lineup.map(({ userId }, index) => [userId, index + 1]),
  );
  const ranks = solo ? undefined : practiceScoreRanks(records);
  const tabsId = `practice-variant-${entry.id}`;
  const panelId = (id: string) => `${tabsId}-${id}-panel`;
  const editTabsId = `${tabsId}-editor`;
  const variantItems = variants.map(({ variant, records }) => {
    const own = records.find((record) => record.userId === data.actorId);
    const mods = own ? own.mods : defaultFmMods[variant];
    return {
      id: String(variant),
      label: mods ?? String(variant),
      accessibleLabel: mods ? `${variant} · ${mods}` : String(variant),
    };
  });
  return (
    <tbody
      hidden={hidden}
      data-category={entry.category}
      aria-labelledby={`map-${entry.id}`}
    >
      <tr>
        <th
          scope="row"
          className={styles.mapColumn}
          style={{ "--row-mod-color": slotMod.bg } as CSSProperties}
        >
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
            </div>
            <div className={styles.mapLine3}>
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
                onClick={() => void copyText(String(entry.beatmapId))}
              >
                <span className={styles.copyValue} aria-hidden="true">
                  {entry.beatmapId}
                </span>
                <SheetIcon kind={copyState === "copied" ? "check" : "copy"} />
              </button>
              {fm && (
                <PracticeTabs
                  id={tabsId}
                  label={`${tr("Mod combinations")} · ${label}`}
                  items={variantItems}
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
          <PracticeDialog
            dialogRef={readDialog}
            title={reading ? `${label} · ${reading.username}` : label}
          >
            {reading && (
              <>
                {!reading.noteOnly &&
                  (reading.record ? (
                    <>
                      <PracticeScorePair record={reading.record} team={!solo} />
                      {reading.record.mods && (
                        <PracticeModText mods={reading.record.mods} />
                      )}
                      {reading.record.feel && (
                        <PracticeFeelPill feel={reading.record.feel} />
                      )}
                      {reading.record.stale && (
                        <p>{tr("Previous map context")}</p>
                      )}
                      {solo && !reading.record.stale && (
                        <>
                          <h4 className={styles.soloReadTitle}>
                            {tr("Solo scores")}
                          </h4>
                          <ol className={styles.soloScoreList} role="list">
                            {practiceSoloScores(reading.record).map(
                              ({ index, score, mods }) => (
                                <li key={index ?? "initial"}>
                                  <span className={styles.soloScoreWithMod}>
                                    <PracticeScoreValue value={score} />
                                    {mods !== null && (
                                      <PracticeModText mods={mods} />
                                    )}
                                  </span>
                                </li>
                              ),
                            )}
                          </ol>
                        </>
                      )}
                    </>
                  ) : (
                    <p>{tr("Not submitted")}</p>
                  ))}
                {reading.record?.comment && (
                  <p className={styles.fullPracticeNote}>
                    {reading.record.comment}
                  </p>
                )}
              </>
            )}
          </PracticeDialog>
        </th>
        {!solo && (
          <>
            <td>
              <PracticeMapVotes
                slug={slug}
                entryId={entry.id}
                context={entry.context}
                votes={votes}
                actorId={data.actorId}
                canVote={Boolean(data.team && !data.readOnly)}
                onChange={onVote}
              />
            </td>
            <td>
              <PracticeLineupSummary
                result={lineup}
                names={names}
                tiebreaker={entry.category === "TB"}
                onToggleEx={onToggleEx}
              />
            </td>
          </>
        )}
        {players.map((player) => {
          const record = records.find((value) => value.userId === player.osuId);
          const own = player.osuId === data.actorId;
          const canEdit = own && !data.readOnly;
          const rank = ranks?.get(player.osuId);
          const rankId =
            rank !== undefined && !canEdit
              ? `practice-rank-${entry.id}-${player.osuId}`
              : undefined;
          function openRead(noteOnly: boolean) {
            setReading({ username: player.username, record, noteOnly });
          }
          const editLabel = tr("Edit practice record for {value0}", {
            value0: label,
          });

          return (
            <td
              key={player.osuId}
              data-own={own}
              data-lineup-position={
                solo ? undefined : lineupPositions.get(player.osuId)
              }
            >
              <div
                className={`${styles.recordCard}${canEdit ? "" : ` ${styles.compactRecordCard}`}`}
                id={own && fm ? panelId(String(current.variant)) : undefined}
                role={own && fm ? "tabpanel" : undefined}
                aria-labelledby={
                  own && fm ? `${tabsId}-${current.variant}` : undefined
                }
              >
                {canEdit ? (
                  <div ref={setInlineScoreTarget} />
                ) : (
                  <button
                    type="button"
                    className={styles.recordOpen}
                    aria-haspopup="dialog"
                    aria-describedby={rankId}
                    aria-label={tr("View practice record for {value0}", {
                      value0: `${player.username} · ${label}`,
                    })}
                    onClick={() => openRead(false)}
                  >
                    {record?.stale ? (
                      <small className={styles.stalePracticeRecord}>
                        {tr("Previous map context")}
                      </small>
                    ) : (
                      <PracticeScorePair
                        record={record ?? empty}
                        rank={rank}
                        rankId={rankId}
                        team={!solo}
                        compact
                        feel={record?.feel}
                        mods={
                          fm && record?.mods !== "NM" ? record?.mods : undefined
                        }
                      />
                    )}
                  </button>
                )}
                {!canEdit && !record?.stale && record?.comment && (
                  <PracticeNote
                    comment={record.comment}
                    expanded={notesExpanded}
                    onOpen={() => openRead(true)}
                  />
                )}
              </div>
              {own &&
                fm &&
                variants
                  .filter((variant) => variant.variant !== current.variant)
                  .map(({ variant }) => (
                    <span
                      key={variant}
                      id={panelId(String(variant))}
                      role="tabpanel"
                      aria-labelledby={`${tabsId}-${variant}`}
                      hidden
                    />
                  ))}
              {canEdit && (
                <PracticeDialog dialogRef={editDialog} title={editLabel}>
                  <p className={styles.recordDialogMap}>
                    {entry.metadata.artist} — {entry.metadata.title}
                  </p>
                  {fm && (
                    <PracticeTabs
                      id={editTabsId}
                      label={tr("Mod combinations")}
                      items={variantItems}
                      value={selected}
                      panel={(id) => `${editTabsId}-${id}-panel`}
                      onChange={setSelected}
                      compact
                    />
                  )}
                  {variants.map((item) => {
                    const ownRecord = item.records.find(
                      (record) => record.userId === data.actorId,
                    );
                    return (
                      <div
                        key={`${item.variant}-${item.ownVersion}`}
                        id={
                          fm ? `${editTabsId}-${item.variant}-panel` : undefined
                        }
                        role={fm ? "tabpanel" : undefined}
                        aria-labelledby={
                          fm ? `${editTabsId}-${item.variant}` : undefined
                        }
                        hidden={item.variant !== current.variant}
                      >
                        <PracticeEditor
                          importRef={(apply) => {
                            const key = `${entry.id}-${item.variant}`;
                            if (apply) importEditors.current.set(key, apply);
                            else importEditors.current.delete(key);
                          }}
                          entry={entry}
                          data={data}
                          slug={slug}
                          onStatusChange={onStatusChange}
                          variant={item.variant}
                          initialVersion={Math.max(
                            item.ownVersion,
                            ownRecord?.version ?? 0,
                          )}
                          own={ownRecord}
                          solo={solo}
                          inlineScoreTarget={
                            item.variant === current.variant
                              ? inlineScoreTarget
                              : null
                          }
                          onOpenRecord={() => openEditor()}
                          onOpenSoloScores={() => openEditor(true)}
                          onSaved={onRecordSaved}
                        />
                      </div>
                    );
                  })}
                </PracticeDialog>
              )}
            </td>
          );
        })}
        {soloScoreColumns.map((index) => {
          const attempt = soloScores[index];
          return (
            <td key={index} className={styles.soloScoreCell}>
              {!attempt ? (
                <span className={styles.noRecord}>—</span>
              ) : (
                <button
                  type="button"
                  className={styles.soloScoreOpen}
                  aria-haspopup="dialog"
                  aria-label={`${tr("Solo score {value0}", { value0: index + 1 })} · ${attempt.score.toLocaleString(tr.locale)}${attempt.mods ? ` · ${attempt.mods}` : ""}`}
                  onClick={() => {
                    if (data.readOnly) {
                      setReading({
                        username: players[0]?.username ?? "",
                        record: soloRecord,
                        noteOnly: false,
                      });
                    } else {
                      openEditor();
                    }
                  }}
                >
                  <span className={styles.soloScoreWithMod}>
                    <PracticeScoreValue value={attempt.score} />
                    {attempt.mods !== null && (
                      <PracticeModText mods={attempt.mods} />
                    )}
                  </span>
                </button>
              )}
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
  const [editorStatuses, setEditorStatuses] = useState<
    Record<string, EditorSaveStatus>
  >({});
  const [importOpen, setImportOpen] = useState(false);
  const [mode, setMode] = useState<"team" | "solo">("team");
  const [notesExpanded, setNotesExpanded] = useState(false);
  const solo = mode === "solo";
  const [savedRecords, setSavedRecords] = useState<
    Record<string, SavedVariants>
  >({});
  const [ownVotes, setOwnVotes] = useState<
    Partial<Record<string, PracticeVote | null>>
  >({});
  const [exChoices, setExChoices] = useState<Partial<Record<string, boolean>>>(
    {},
  );
  const [exportFailed, setExportFailed] = useState(false);
  const [onStatusChange] = useState(
    () => (id: string, status: EditorSaveStatus | null) =>
      setEditorStatuses((current) => {
        const existing = current[id];
        if (status === null) {
          if (!existing) return current;
          const next = { ...current };
          delete next[id];
          return next;
        }
        if (
          existing &&
          existing.unsaved === status.unsaved &&
          existing.dirty === status.dirty &&
          existing.busy === status.busy &&
          existing.failed === status.failed &&
          existing.saved === status.saved
        )
          return current;
        return { ...current, [id]: status };
      }),
  );
  const statusValues = Object.values(editorStatuses);
  const dirty = statusValues.some((status) => status.unsaved);
  const anyBusy = statusValues.some((status) => status.busy);
  const anyDirty = statusValues.some((status) => status.dirty);
  const anyFailed = statusValues.some((status) => status.failed);
  const anySaved = statusValues.some((status) => status.saved);
  const saveState: "idle" | "unsaved" | "saving" | "saved" = anyBusy
    ? "saving"
    : anyDirty
      ? "unsaved"
      : anySaved && !anyFailed
        ? "saved"
        : "idle";
  const saveStatusText =
    saveState === "saving"
      ? tr("Saving…")
      : saveState === "unsaved"
        ? tr("Unsaved changes")
        : saveState === "saved"
          ? tr("Saved")
          : tr("Auto-saved");
  const { confirmDiscard, discardDialog } = useUnsavedWorkspace(dirty);
  const entries = useMemo(
    () => data.pool?.entries.toSorted(compareMappoolSlots) ?? [],
    [data.pool],
  );
  const practiceEntries = useMemo(
    () =>
      entries.map((entry) => {
        const key = `${data.actorId}-${entry.id}-${entry.context}`;
        const variants = practiceVariants(entry, savedRecords[key]);
        const previousVotes = entry.votes ?? [];
        const ownVote = ownVotes[key];
        const votes =
          ownVote === undefined
            ? previousVotes
            : [
                ...previousVotes.filter((vote) => vote.userId !== data.actorId),
                ...(ownVote ? [{ userId: data.actorId, vote: ownVote }] : []),
              ];
        return {
          entry,
          key,
          variants,
          votes,
          lineup: bestPracticeLineup(
            data.participants,
            variants,
            entry.category,
            exChoices[key] ?? false,
          ),
        };
      }),
    [
      data.actorId,
      data.participants,
      entries,
      savedRecords,
      ownVotes,
      exChoices,
    ],
  );
  const poolExKeys = practiceEntries
    .filter(({ entry }) => entry.category !== "TB")
    .map(({ key }) => key);
  const poolExCount = poolExKeys.filter((key) => exChoices[key]).length;
  const poolExPressed =
    poolExCount > 0 ? poolExCount === poolExKeys.length || "mixed" : false;

  function togglePoolEx() {
    setExChoices((previous) => {
      const enabled = !poolExKeys.every((key) => previous[key]);
      return {
        ...previous,
        ...Object.fromEntries(poolExKeys.map((key) => [key, enabled])),
      };
    });
  }

  const mods = mappoolSlotOrder.filter((category) =>
    entries.some((entry) => entry.category === category),
  );
  const filters = [
    { id: "all", label: tr("All beatmaps"), count: entries.length },
    ...mods.map((category) => ({
      id: category,
      label: category,
      count: entries.filter((entry) => entry.category === category).length,
      accentColor: getModInfo(category).bg,
    })),
  ];
  const [selectedMod, setSelectedMod] = useState("all");
  const filter = filters.find((item) => item.id === selectedMod) ?? filters[0];
  const visibleEntries = useMemo(
    () =>
      filter.id === "all"
        ? practiceEntries
        : practiceEntries.filter(({ entry }) => entry.category === filter.id),
    [practiceEntries, filter.id],
  );
  const soloScoreCount = solo
    ? Math.max(
        0,
        ...visibleEntries.flatMap(({ variants }) =>
          variants.map(({ records }) => {
            const own = records.find(({ userId }) => userId === data.actorId);
            return own && !own.stale ? practiceSoloScores(own).length : 0;
          }),
        ),
      )
    : 0;
  const soloScoreColumns = Array.from(
    { length: soloScoreCount },
    (_, index) => index,
  );
  const recordsLabel = `${solo ? tr("Solo practice records") : tr("Team practice records")} · ${filter.label}`;
  const teamPlayers = practiceParticipants(data);
  const players = solo
    ? teamPlayers.filter((player) => player.osuId === data.actorId)
    : teamPlayers;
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

  async function exportWorkbook() {
    if (!data.pool) return;
    setExportFailed(false);
    try {
      const { makePracticeWorkbook } = await import("@/lib/practice-workbook");
      const names = new Map(
        players.map((player) => [player.osuId, player.username]),
      );
      const mapCells = (entry: Entry) => [
        slotLabel(entry.category, entry.position),
        `${entry.metadata.artist} - ${entry.metadata.title} [${entry.metadata.difficulty}]`,
        entry.beatmapId,
      ];
      const identityHeaders = [tr("Slot"), tr("Beatmap"), "BID"];
      const zipped = makePracticeWorkbook([
        {
          name: tr("Mappool"),
          rows: [
            [...identityHeaders, tr("Mapper"), "BPM"],
            ...practiceEntries.map(({ entry }) => [
              ...mapCells(entry),
              entry.metadata.mapper,
              entry.metadata.bpm ?? null,
            ]),
          ],
        },
        {
          name: tr("Practice sheet"),
          rows: [
            [
              ...identityHeaders,
              tr("Mod combination"),
              ...players.flatMap(({ username }) => [
                `${username} · ${tr("Best")}`,
                `${username} · ${tr("Avg.")}`,
                `${username} · ${tr("Mods")}`,
              ]),
            ],
            ...practiceEntries.flatMap(({ entry, variants }) =>
              variants.map(({ variant, records }) => [
                ...mapCells(entry),
                entry.category === "FM" ? variant : entry.category,
                ...players.flatMap(({ osuId }) => {
                  const record = records.find(
                    (item) => item.userId === osuId && !item.stale,
                  );
                  if (!record) return [null, null, null];
                  const { best, average } = solo
                    ? practiceScoreStats(record)
                    : practiceTeamScoreStats(record);
                  return [best, average, record.mods ?? null];
                }),
              ]),
            ),
          ],
        },
        ...(!solo
          ? [
              {
                name: tr("Lineup"),
                rows: [
                  [
                    ...identityHeaders,
                    "EX",
                    tr("Players"),
                    tr("Lineup score"),
                    tr("Average lineup score"),
                    "Ban",
                    "Pick",
                    tr("Lineup"),
                  ],
                  ...practiceEntries.map(({ entry, votes, lineup }) => [
                    ...mapCells(entry),
                    lineup.activeEx ? 1 : 0,
                    lineup.required,
                    lineup.total,
                    lineup.average,
                    votes.filter((item) => item.vote === "ban").length,
                    votes.filter((item) => item.vote === "pick").length,
                    lineup.lineup
                      .map(({ userId, mods, score }) =>
                        [names.get(userId), mods, score]
                          .filter((value) => value != null)
                          .join(" · "),
                      )
                      .join(", "),
                  ]),
                ],
              },
            ]
          : []),
      ]);
      const file = new Blob([new Uint8Array(zipped)], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      downloadBlob(file, `oclr-${slug}-${mode}-practice.xlsx`, 1000);
    } catch {
      setExportFailed(true);
    }
  }

  function playerFilledCount(osuId: number) {
    return visibleEntries.filter(({ variants }) =>
      variants.some(({ records }) =>
        records.some(
          (record) =>
            record.userId === osuId && hasSubmittedRecord(record, solo),
        ),
      ),
    ).length;
  }

  const ownPoolFilledCount = practiceEntries.filter(({ variants }) =>
    variants.some(({ records }) =>
      records.some(
        (record) =>
          record.userId === data.actorId && hasSubmittedRecord(record, solo),
      ),
    ),
  ).length;
  const zhMapUnit =
    tr.locale === "zh-Hans" ? "张" : tr.locale === "zh-Hant" ? "張" : null;

  return (
    <div
      className={`${styles.workspace} ${styles.practiceSheet}`}
      data-mode={mode}
      data-notes-expanded={notesExpanded || undefined}
    >
      <ConfirmDialog {...discardDialog} />
      {(data.team || data.pool) && (
        <div className={styles.summaryBar}>
          {data.team && (
            <span className={styles.metaPill}>
              <span className={styles.metaStatusDot} aria-hidden="true" />
              <span>{tr("Team")}</span>
              <strong>{data.team.name}</strong>
              <span aria-hidden="true">·</span>
              <span>
                {tr("{count} members", { count: data.participants.length })}
              </span>
            </span>
          )}
          {data.pool && (
            <span className={styles.metaPill}>
              <span>{tr("Filled in pool")}</span>
              <strong>
                {ownPoolFilledCount} / {practiceEntries.length}
              </strong>
              <span>{tr("maps")}</span>
            </span>
          )}
          {!solo && data.pool && (
            <span className={styles.metaPill}>
              <span>{tr("EX enabled")}</span>
              <strong>{poolExCount}</strong>
              {zhMapUnit && <span>{zhMapUnit}</span>}
            </span>
          )}
        </div>
      )}
      {/* Strip 1: Pool tabs + compact utility controls */}
      <div className={styles.topStrip}>
        <div
          className={styles.modeSwitch}
          role="group"
          aria-label={tr("Practice view")}
        >
          <button
            type="button"
            aria-pressed={!solo}
            onClick={() => setMode("team")}
          >
            {tr("Team")}
          </button>
          <button
            type="button"
            aria-pressed={solo}
            onClick={() => setMode("solo")}
          >
            {tr("Solo")}
          </button>
        </div>
        <span className={styles.stripDivider} aria-hidden="true" />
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
                if (id === data.pool?.id) return;
                confirmDiscard(() =>
                  router.push(
                    `/tournaments/${slug}/player/practice?pool=${id}`,
                  ),
                );
              }}
            />
          ) : (
            <p className="muted small">{tr("No published mappools yet")}</p>
          )}
        </div>
        <div className={styles.utilityActions}>
          <button
            type="button"
            className={`secondary ${styles.importToggleButton}`}
            aria-pressed={notesExpanded}
            onClick={() => setNotesExpanded((value) => !value)}
          >
            <SheetIcon kind="comment" />
            <span>
              {notesExpanded
                ? tr("Collapse all notes")
                : tr("Expand all notes")}
            </span>
          </button>
          {data.readOnly && (
            <span className={styles.readonlyPill}>
              {tr("This player workspace is read-only.")}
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
          {data.pool && (
            <button
              className={`secondary ${styles.importToggleButton}`}
              type="button"
              onClick={() => void exportWorkbook()}
            >
              <SheetIcon kind="export" />
              <span>{tr("Export Excel")}</span>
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
      {exportFailed && (
        <p className="error-text small" role="alert">
          {tr("Could not export the workbook.")}
        </p>
      )}

      {canImport && importOpen && data.pool && (
        <PracticeMatchImport
          key={data.pool.id}
          slug={slug}
          poolId={data.pool.id}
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
            {/* Strip 2: Mod filters, scale, save status and fullscreen */}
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
                <div className={styles.feelLegend} aria-hidden="true">
                  <span>{tr("Feel")}</span>
                  <span>1</span>
                  <span className={styles.feelScale} />
                  <span>10</span>
                </div>
                {!data.readOnly && (
                  <span
                    role="status"
                    className={styles.autosaveChip}
                    data-state={saveState}
                    title={tr("Practice changes save automatically.")}
                  >
                    <SheetIcon
                      kind={
                        saveState === "saving"
                          ? "reload"
                          : saveState === "unsaved"
                            ? "save"
                            : "check"
                      }
                    />
                    <span>{saveStatusText}</span>
                  </span>
                )}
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
                    minWidth: `calc(var(--practice-map-width)${solo ? ` + ${soloScoreCount} * var(--practice-solo-width)` : " + var(--practice-vote-width) + var(--practice-lineup-width)"}${ownWidth} + ${teammateCount} * var(--practice-teammate-width))`,
                  }}
                >
                  <colgroup>
                    <col style={{ width: "var(--practice-map-width)" }} />
                    {!solo && (
                      <>
                        <col style={{ width: "var(--practice-vote-width)" }} />
                        <col
                          style={{ width: "var(--practice-lineup-width)" }}
                        />
                      </>
                    )}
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
                    {soloScoreColumns.map((index) => (
                      <col
                        key={index}
                        style={{ width: "var(--practice-solo-width)" }}
                      />
                    ))}
                  </colgroup>
                  <caption className="sr-only">{recordsLabel}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{tr("Beatmap")}</th>
                      {!solo && (
                        <>
                          <th scope="col">{tr("Ban / Pick votes")}</th>
                          <th scope="col">
                            <div className={styles.teamScoreHeading}>
                              <span>{tr("Team score")}</span>
                              <button
                                type="button"
                                className={`secondary ${styles.exButton}`}
                                aria-label={tr("Toggle EX for the whole pool")}
                                title={tr("Toggle EX for the whole pool")}
                                aria-pressed={poolExPressed}
                                disabled={poolExKeys.length === 0}
                                onClick={togglePoolEx}
                              >
                                EX
                              </button>
                            </div>
                          </th>
                        </>
                      )}
                      {players.map((player) => {
                        const filled = playerFilledCount(player.osuId);
                        const total = visibleEntries.length;
                        const pct = total
                          ? Math.round((filled / total) * 100)
                          : 0;
                        const isOwn = player.osuId === data.actorId;
                        const tierBadge =
                          player.tier === 0
                            ? "Captain"
                            : player.tier !== undefined
                              ? `T${player.tier}`
                              : null;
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
                                  {isOwn ? (
                                    <small>{tr("My record")}</small>
                                  ) : (
                                    tierBadge && (
                                      <span className={styles.memberTierTag}>
                                        {tierBadge}
                                      </span>
                                    )
                                  )}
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
                      {soloScoreColumns.map((index) => (
                        <th
                          key={index}
                          scope="col"
                          className={styles.soloScoreHeading}
                        >
                          {tr("Solo score {value0}", { value0: index + 1 })}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  {practiceEntries.map(
                    ({ entry, key, variants, votes, lineup }, index) => {
                      const prevCategory =
                        index > 0
                          ? practiceEntries[index - 1]?.entry.category
                          : null;
                      const showCategoryDivider =
                        filter.id === "all" &&
                        mods.length > 1 &&
                        entry.category !== prevCategory;
                      const categoryMod = showCategoryDivider
                        ? getModInfo(entry.category)
                        : null;
                      const categoryCount = showCategoryDivider
                        ? entries.filter((e) => e.category === entry.category)
                            .length
                        : 0;
                      const totalColumnCount =
                        1 +
                        (solo ? soloScoreColumns.length : 2) +
                        players.length;
                      return (
                        <Fragment
                          key={`${key}-${variants.map(({ ownVersion }) => ownVersion).join("-")}`}
                        >
                          {showCategoryDivider && categoryMod && (
                            <tbody
                              className={styles.categoryDividerGroup}
                              aria-hidden="true"
                            >
                              <tr
                                className={styles.categoryDividerRow}
                                style={
                                  {
                                    "--cat-color": categoryMod.bg,
                                  } as CSSProperties
                                }
                              >
                                <td colSpan={totalColumnCount}>
                                  <span className={styles.categoryDividerInner}>
                                    <span
                                      className={styles.categoryChip}
                                      style={{
                                        background: categoryMod.bg,
                                        color: categoryMod.color,
                                      }}
                                    >
                                      {entry.category}
                                    </span>
                                    <span className={styles.categoryName}>
                                      {categoryMod.name}
                                    </span>
                                    <span className={styles.categoryCount}>
                                      · {categoryCount}
                                    </span>
                                  </span>
                                </td>
                              </tr>
                            </tbody>
                          )}
                          <PracticeEntry
                            importEditors={importEditors}
                            slug={slug}
                            data={data}
                            entry={entry}
                            variants={variants}
                            solo={solo}
                            soloScoreColumns={soloScoreColumns}
                            notesExpanded={notesExpanded}
                            votes={votes}
                            lineup={lineup}
                            onVote={(vote) =>
                              setOwnVotes((previous) => ({
                                ...previous,
                                [key]: vote,
                              }))
                            }
                            onToggleEx={() =>
                              setExChoices((previous) => ({
                                ...previous,
                                [key]: !previous[key],
                              }))
                            }
                            onStatusChange={onStatusChange}
                            onRecordSaved={(variant, record) =>
                              setSavedRecords((previous) => {
                                const saved = previous[key];
                                if (
                                  (saved?.[variant]?.version ?? 0) >=
                                  record.version
                                )
                                  return previous;
                                return {
                                  ...previous,
                                  [key]: { ...saved, [variant]: record },
                                };
                              })
                            }
                            hidden={
                              filter.id !== "all" &&
                              entry.category !== filter.id
                            }
                          />
                        </Fragment>
                      );
                    },
                  )}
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
