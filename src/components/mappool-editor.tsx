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
import type { MappoolSuggesterEditorData } from "@/lib/mappool-suggesters";
import {
  mappoolSlotOrder,
  difficultyConfigurations,
  type DifficultyConfiguration,
  type MappoolCategory,
  categoryNames,
  fmModeNames,
  slotLabel,
  parseBeatmapId,
  type BeatmapSnapshot,
} from "@/lib/mappool-model";
import { ConfirmMutation } from "./confirm-mutation";
import { PublicLinkSettings, RecordingSettings } from "./recording-settings";
import { MappoolOrder } from "./mappool-order";
import { MappoolBatch } from "./mappool-batch";
import { BeatmapPreview } from "./beatmap-preview";
import { MappoolReplays } from "./mappool-replays";
import { MappoolReplayViewer } from "./mappool-replay-viewer";
import { MappoolSuggester } from "./mappool-suggester";
import { MappoolActionIcon } from "./mappool-action-icon";
import { Avatar } from "./avatar";
import {
  DraftMappoolDiscussion,
  type DraftDiscussionAccess,
} from "./draft-mappool-discussion";
import showcaseStyles from "./mappool-showcase-access.module.css";
import "./mappool-editor.css";
type Pool = MappoolWorkspace["pools"][number];
type Entry = MappoolWorkspace["entries"][number];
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
  const [fmMode, setFmMode] = useState<string>(pool.fmMode ?? "");
  const [fmRestrictions, setRestrictions] = useState(pool.fmRestrictions);
  return (
    <ReadOnlyFields>
      <div className="form-stack mappool-settings-card">
        <div className="mappool-form-grid">
          <label className="field">
            <span>{tr("Pool name")}</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={80}
            />
          </label>
          <label className="field">
            <span>{tr("FM policy")}</span>
            <select value={fmMode} onChange={(e) => setFmMode(e.target.value)}>
              <option value="">{tr("Disabled")}</option>
              <option value="free_mod">{fmModeNames.free_mod}</option>
              <option value="force_mod">{fmModeNames.force_mod}</option>
            </select>
          </label>
        </div>
        {(fmMode || fmRestrictions) && (
          <label className="field">
            <span>{tr("Approved FM restrictions")}</span>
            <textarea
              value={fmRestrictions}
              onChange={(e) => setRestrictions(e.target.value)}
              maxLength={2000}
            />
          </label>
        )}
        <div className="mappool-form-footer">
          <Save
            change={change}
            className="primary"
            label={tr("Save pool settings")}
            payload={{
              action: "pool_settings",
              poolId: pool.id,
              expectedVersion: pool.version,
              name,
              fmMode: fmMode || null,
              fmRestrictions,
            }}
          />
        </div>
      </div>
    </ReadOnlyFields>
  );
}
export function EntryForm({
  change,
  pool,
  category,
  entry,
  entries = [],
  candidateBeatmapId,
  onSuccess,
}: {
  change: Change;
  pool: Pool;
  category: string;
  entry?: Entry;
  entries?: Entry[];
  candidateBeatmapId?: number;
  onSuccess?: () => void;
}) {
  const readOnly = useStaffReadOnly();
  const tr = useAppTranslations();

  const [difficultyConfiguration, setDifficultyConfiguration] =
    useState<DifficultyConfiguration | null>(
      entry?.metadata.attributes?.configuration ?? null,
    );
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
  }, []);
  const [beatmap, setBeatmap] = useState(
    entry
      ? String(entry.beatmapId)
      : candidateBeatmapId
        ? String(candidateBeatmapId)
        : "",
  );
  const id = parseBeatmapId(beatmap);
  const [downloadMirror, setDownloadMirror] = useState(
    entry?.downloadMirror ?? "",
  );
  const [preview, setPreview] = useState<BeatmapSnapshot | null>(null);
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
    String(entry?.position ?? nextPosition(category)),
  );
  return (
    <ReadOnlyFields>
      <div className="form-stack mappool-entry-form">
        <div className="mappool-entry-grid-top">
          <label className="field">
            <span>{tr("Beatmap URL or ID")}</span>
            <input
              ref={input}
              value={beatmap}
              readOnly={candidateBeatmapId !== undefined}
              onChange={(e) => {
                const next = e.target.value;
                if (parseBeatmapId(next) !== id) {
                  setPreview(null);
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
              min={1}
              max={999}
              value={position}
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
        <div className="mappool-entry-grid-meta">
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
          <fieldset className="mappool-attributes">
            <legend>{tr("Official mod attributes")}</legend>
            <label className="field">
              <span>{tr("Difficulty calculation mods")}</span>
              <select
                aria-label={tr("Difficulty calculation mods")}
                value={difficultyConfiguration ?? ""}
                onChange={(e) => {
                  setPreview(null);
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
            </label>
          </fieldset>
        </div>
        {id && !readOnly && (
          <BeatmapPreview
            key={`${id}-${difficultyConfiguration}`}
            difficultyConfiguration={difficultyConfiguration}
            showDetails={!entry}
            id={id}
            url={`${change.url}/preview`}
            onReady={setPreview}
          />
        )}
        <div className="mappool-form-footer">
          <Save
            change={change}
            className="primary"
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
              beatmap,
              category: mod,
              position: Number(position),
            }}
          />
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
  open,
  onOpen,
  onClose,
  disabled,
  mediaActions,
  suggesterTrigger,
}: {
  change: Change;
  pool: Pool;
  category: string;
  entry: Entry;
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  disabled: boolean;
  mediaActions: ReactNode;
  suggesterTrigger?: ReactNode;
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
            id={id}
            aria-label={tr("Edit or replace {slot}", { slot })}
          >
            <div className="mappool-inline-heading">
              <h4>{tr("Edit or replace {slot}", { slot })}</h4>
              <button type="button" className="secondary" onClick={close}>
                {tr("Cancel")}
              </button>
            </div>
            <EntryForm
              change={change}
              pool={pool}
              category={category}
              entry={entry}
              onSuccess={close}
            />
          </section>
        </fieldset>
      )}
    </>
  );
}
type Task = "maps" | "import" | "batch" | "settings";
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
  const [selected, setSelected] = useState("");
  const grants = pool.showcaseGrants ?? [];
  const available = streamers.filter(
    ({ osuId }) => !grants.some((grant) => grant.osuId === osuId),
  );
  const target = available.find(({ osuId }) => String(osuId) === selected);
  return (
    <details className={showcaseStyles.panel}>
      <summary className={showcaseStyles.summary}>
        <span>{tr("Showcase access")}</span>
        <span className="badge">{grants.length}</span>
      </summary>
      <div className={showcaseStyles.body}>
        {grants.length > 0 && (
          <ul className={showcaseStyles.grants} role="list">
            {grants.map((grant) => (
              <li className={showcaseStyles.grant} key={grant.osuId}>
                <span>{grant.username}</span>
                <ConfirmMutation
                  className={`secondary ${showcaseStyles.action}`}
                  label={tr("Withdraw Showcase access")}
                  title={tr("Withdraw Showcase access")}
                  description={grant.username}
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
        )}
        {available.length ? (
          <div className={showcaseStyles.controls}>
            <label className={`field ${showcaseStyles.field}`}>
              <span>{tr("Streamer")}</span>
              <select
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
            </label>
            <ConfirmMutation
              className={showcaseStyles.action}
              label={tr("Allow Showcase access")}
              title={tr("Allow Showcase access")}
              description={target?.username}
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
  draftDiscussion,
}: {
  slug: string;
  data: MappoolWorkspace;
  readOnlyMaps?: boolean;
  canManageReplays?: boolean;
  canPlayReplays?: boolean;
  canConfigureShowcase?: boolean;
  suggesters?: MappoolSuggesterEditorData | null;
  draftDiscussion?: DraftDiscussionAccess;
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
        draftDiscussion={draftDiscussion}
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
  draftDiscussion,
}: {
  slug: string;
  data: MappoolWorkspace;
  canManageReplays: boolean;
  canPlayReplays: boolean;
  canConfigureShowcase: boolean;
  suggesters?: MappoolSuggesterEditorData | null;
  draftDiscussion?: DraftDiscussionAccess;
}) {
  const readOnly = useStaffReadOnly();
  const tr = useAppTranslations();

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
  const [editingEntry, setEditingEntry] = useState<string | null>(null);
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
  const [discussionTarget, setDiscussionTarget] = useState<string | null>(null);
  const [focusComposerTick, setFocusComposerTick] = useState(0);
  const [discussionDrafts, setDiscussionDrafts] = useState<
    Record<number, string>
  >({});
  const [discussionCounts, setDiscussionCounts] = useState<
    Record<number, number>
  >({});
  const setDiscussionCount = useCallback((beatmapId: number, count: number) => {
    setDiscussionCounts((previous) =>
      previous[beatmapId] === count
        ? previous
        : { ...previous, [beatmapId]: count },
    );
  }, []);
  const focusDiscussion = useCallback(() => {
    const drawer = document.getElementById(discussionId);
    drawer?.focus({ preventScroll: true });
  }, [discussionId]);
  useEffect(() => {
    if (discussionTarget) focusDiscussion();
  }, [discussionTarget, focusDiscussion]);
  const [feedback, updateFeedback] = useState("");
  const [feedbackFailed, setFeedbackFailed] = useState(false);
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
  const category: ModView = linkedRound ? (linkedMod ?? "NM") : "NM";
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
    if (previousLocation.poolId !== pool?.id) resetContext();
    else if (target) {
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
  const settingsAvailable =
    editable || Boolean(pool?.publishedAt && !pool.lockedAt);
  const activeTask =
    editable || (task === "settings" && settingsAvailable) ? task : "maps";
  const taskTabs: { value: Task; label: string }[] = [
    { value: "maps", label: "Maps" },
  ];
  if (editable)
    taskTabs.push(
      { value: "import", label: "Bulk import" },
      { value: "batch", label: "Batch edit" },
    );
  if (settingsAvailable)
    taskTabs.push({ value: "settings", label: "Pool settings" });
  const visibleOrderedEntries = mappoolSlotOrder.flatMap((mod) =>
    category === "all" || category === mod
      ? poolEntries
          .filter((entry) => entry.category === mod)
          .sort((a, b) => a.position - b.position)
      : [],
  );
  const discussionEntry =
    draftDiscussion && !pool?.publishedAt && activeTask === "maps"
      ? visibleOrderedEntries.find((entry) => entry.id === discussionTarget)
      : undefined;
  function openDiscussion(
    entryId: string,
    trigger: HTMLButtonElement | null,
    { focusComposer = false } = {},
  ) {
    discussionTrigger.current = trigger;
    if (discussionTarget === entryId) {
      if (!focusComposer) focusDiscussion();
    } else {
      setDiscussionTarget(entryId);
    }
    if (focusComposer) setFocusComposerTick((tick) => tick + 1);
  }
  function openDiscussionFromRow(
    entry: Entry,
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
    openDiscussion(
      entry.id,
      row.querySelector<HTMLButtonElement>(".mappool-draft-comment-button"),
    );
  }
  function closeDiscussion() {
    setDiscussionTarget(null);
    discussionTrigger.current?.focus({ preventScroll: true });
    discussionTrigger.current = null;
  }
  const selectedCategory = category;
  const hasTaskTabs = taskTabs.length > 1;
  const canAdd =
    editable &&
    !readOnly &&
    activeTask === "maps" &&
    (addCategory !== "FM" || Boolean(pool?.fmMode));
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
      return count > 0 ? `${c} ${count}` : null;
    })
    .filter((value): value is string => value !== null);
  const hasResourceActions = Boolean(pool?.publishedAt || !readOnly);
  const hasPublishActions = Boolean(
    pool &&
    ((canConfigureShowcase && !pool.publishedAt && !pool.lockedAt) ||
      !pool.lockedAt ||
      stage === "exhibition"),
  );
  function resetContext() {
    setReplayTarget(null);
    setDiscussionTarget(null);
    setTask("maps");
    setCreatingPool(false);
    setEditingEntry(null);
    setFeedback("");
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
                <span className="muted small mappool-count-tag">
                  {poolEntries.length}{" "}
                  {poolEntries.length === 1 ? tr("map") : tr("maps")}
                </span>
              </h2>
              {((!pool.lockedAt && pool.publishedAt) ||
                poolSummaryParts.length > 0) && (
                <div className="mappool-pool-submeta small muted">
                  {!pool.lockedAt && pool.publishedAt && (
                    <span>{tr("Public changes appear on Save.")}</span>
                  )}
                  {!pool.lockedAt &&
                    pool.publishedAt &&
                    poolSummaryParts.length > 0 && (
                      <span aria-hidden="true">·</span>
                    )}
                  {poolSummaryParts.length > 0 && (
                    <span className="mappool-mod-distribution">
                      {poolSummaryParts.join(" · ")}
                    </span>
                  )}
                </div>
              )}
            </div>
            {(hasResourceActions || hasPublishActions) && (
              <div className="actions mappool-pool-actions">
                {hasResourceActions && (
                  <div className="mappool-action-group mappool-resource-actions">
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
                          label={tr("Lock map selection")}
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
                        label={tr("Publish pool")}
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
          {canConfigureShowcase &&
            pool.selectionLockedAt &&
            !pool.publishedAt &&
            data.showcaseStreamers && (
              <div className="mappool-pool-banner">
                <ShowcasePoolAccess
                  key={`${pool.id}:${pool.version}`}
                  pool={pool}
                  streamers={data.showcaseStreamers}
                  url={change.url}
                />
              </div>
            )}
          {pool.lockedAt && (
            <div className="mappool-pool-banner">
              <p className="mappool-lock-notice">
                {tr(
                  "This pool is referenced by a completed fixture. Map changes are locked; create a new pool for later matches.",
                )}
              </p>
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
                  onClick={() =>
                    setEditingEntry(editingEntry === "new" ? null : "new")
                  }
                >
                  {tr("Add beatmap")}
                </button>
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
                      label: `${tr("All mods")} (${poolEntries.length})`,
                      literal: true,
                      empty: poolEntries.length === 0,
                    },
                    ...mappoolSlotOrder.map((c) => {
                      const count = poolEntries.filter(
                        (e) => e.category === c,
                      ).length;
                      return {
                        value: c,
                        label: `${c} (${count})`,
                        literal: true,
                        empty: count === 0,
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
                {editable &&
                  !readOnly &&
                  editingEntry === "new" &&
                  (addCategory !== "FM" || pool.fmMode) && (
                    <section
                      id={`${id}-add-${addCategory}`}
                      className="mappool-inline-editor mappool-add-editor"
                      aria-label={tr("Add beatmap")}
                    >
                      <div className="mappool-inline-heading">
                        <h4>
                          {tr("Add a {category} beatmap", {
                            category: addCategory,
                          })}
                        </h4>
                        <button
                          type="button"
                          className="secondary"
                          onClick={() => {
                            setEditingEntry(null);
                            addButton.current?.focus();
                          }}
                        >
                          {tr("Cancel")}
                        </button>
                      </div>
                      <EntryForm
                        key={`${pool.id}-${addCategory}-${pool.version}`}
                        change={change}
                        pool={pool}
                        category={addCategory}
                        entries={poolEntries}
                        onSuccess={() => {
                          setEditingEntry(null);
                          setFeedback(tr("Map slot saved."));
                          requestAnimationFrame(() =>
                            addButton.current?.focus(),
                          );
                        }}
                      />
                    </section>
                  )}
                {selectedCategory === "all" && poolEntries.length === 0 && (
                  <p className="notice spaced">
                    {tr("No map slots configured yet.")}
                  </p>
                )}
                {mappoolSlotOrder.map((mod) => {
                  const entries = poolEntries
                    .filter((e) => e.category === mod)
                    .sort((a, b) => a.position - b.position);
                  const isAllView = selectedCategory === "all";
                  const active = isAllView
                    ? entries.length > 0
                    : selectedCategory === mod;
                  const modCategory = mod;
                  const isDraftTray = Boolean(
                    draftDiscussion && !pool.publishedAt,
                  );
                  return (
                    <div
                      key={mod}
                      hidden={!active}
                      className={
                        isAllView ? "mappool-all-mod-group" : undefined
                      }
                    >
                      {isAllView && entries.length > 0 && (
                        <div className="mappool-mod-group-head">
                          <h4
                            className="mappool-mod-group-pill"
                            data-category={modCategory}
                          >
                            {modCategory} · {entries.length}
                          </h4>
                        </div>
                      )}
                      {entries.length > 0 && (
                        <MappoolOrder
                          key={`${pool.id}-${modCategory}`}
                          url={change.url}
                          pool={pool}
                          category={modCategory}
                          entries={entries}
                          editable={editable && !readOnly}
                          actionsHost={
                            !isAllView && active ? orderActionsHost : null
                          }
                          fmModeLabel={
                            modCategory === "FM" && pool.fmMode
                              ? fmModeNames[pool.fmMode]
                              : null
                          }
                          trayKind={isDraftTray ? "draft" : "published"}
                          onFeedback={setFeedback}
                          onEntryClick={
                            isDraftTray ? openDiscussionFromRow : undefined
                          }
                          renderNote={(entry) => {
                            const saved = suggesters?.saved.find(
                              ({ entryId }) => entryId === entry.id,
                            );
                            return (
                              saved && (
                                <p className="mappool-suggester-tag small mb-0">
                                  {tr("Suggester")} · {saved.username}
                                </p>
                              )
                            );
                          }}
                          renderTray={(entry) => {
                            const saved = suggesters?.saved.find(
                              ({ entryId }) => entryId === entry.id,
                            );
                            if (isDraftTray && draftDiscussion) {
                              const selected = discussionEntry?.id === entry.id;
                              const commentCount =
                                discussionCounts[entry.beatmapId] ??
                                draftDiscussion.counts[entry.beatmapId] ??
                                0;
                              const recentLimit = modCategory === "FM" ? 2 : 1;
                              const recent = (
                                draftDiscussion.recent?.[entry.beatmapId] ?? []
                              ).slice(0, recentLimit);
                              return (
                                <div className="mappool-slot-tray">
                                  <div className="mappool-tray-comments">
                                    {recent.length > 0 ? (
                                      recent.map((comment) => (
                                        <button
                                          key={comment.id}
                                          type="button"
                                          className="secondary mappool-tray-comment-card"
                                          title={`${comment.authorName}: ${comment.body}`}
                                          onClick={(event) =>
                                            openDiscussion(
                                              entry.id,
                                              event.currentTarget,
                                            )
                                          }
                                        >
                                          <span className="mappool-tray-avatar">
                                            <Avatar
                                              osuId={comment.authorId}
                                              username={comment.authorName}
                                            />
                                          </span>
                                          <span className="mappool-tray-body">
                                            <span className="mappool-tray-author">
                                              {comment.authorName}
                                            </span>
                                            <span className="mappool-tray-text">
                                              {comment.body}
                                            </span>
                                          </span>
                                        </button>
                                      ))
                                    ) : (
                                      <button
                                        type="button"
                                        className="secondary mappool-tray-empty"
                                        onClick={(event) =>
                                          openDiscussion(
                                            entry.id,
                                            event.currentTarget,
                                            {
                                              focusComposer: commentCount === 0,
                                            },
                                          )
                                        }
                                      >
                                        {commentCount > 0
                                          ? tr("Show comments")
                                          : tr("No comments yet.")}
                                      </button>
                                    )}
                                  </div>
                                  <div className="mappool-tray-foot">
                                    <button
                                      type="button"
                                      className="secondary mappool-draft-comment-button mappool-tray-more"
                                      aria-expanded={selected}
                                      aria-controls={
                                        selected ? discussionId : undefined
                                      }
                                      onClick={(event) => {
                                        if (selected) closeDiscussion();
                                        else
                                          openDiscussion(
                                            entry.id,
                                            event.currentTarget,
                                          );
                                      }}
                                    >
                                      {tr("Comments ({count})", {
                                        count: commentCount,
                                      })}
                                      <span aria-hidden="true">{" ›"}</span>
                                    </button>
                                    {draftDiscussion.writable && (
                                      <button
                                        type="button"
                                        className="secondary mappool-tray-plus"
                                        aria-label={tr("Add comment")}
                                        title={tr("Add comment")}
                                        onClick={(event) =>
                                          openDiscussion(
                                            entry.id,
                                            event.currentTarget,
                                            { focusComposer: true },
                                          )
                                        }
                                      >
                                        <span aria-hidden="true">{"＋"}</span>
                                      </button>
                                    )}
                                  </div>
                                </div>
                              );
                            }
                            const replayCount = entry.replayCount ?? 0;
                            return (
                              <div className="mappool-slot-tray is-media">
                                <div className="mappool-tray-comments">
                                  <div className="mappool-media-tray-card">
                                    <span className="mappool-media-tray-label">
                                      <strong>{tr("Replays")}</strong>
                                      <span>
                                        {replayCount > 0
                                          ? tr("{count} replays", {
                                              count: replayCount,
                                            })
                                          : tr("No replays attached.")}
                                      </span>
                                    </span>
                                    <span
                                      className={`mappool-mini-status${replayCount > 0 ? " is-ok" : " is-warn"}`}
                                    >
                                      {replayCount > 0 ? replayCount : "0"}
                                    </span>
                                  </div>
                                  <div className="mappool-media-tray-card">
                                    <span className="mappool-media-tray-label">
                                      <strong>{tr("Beatmap cache")}</strong>
                                      <span>
                                        {entry.beatmapCached
                                          ? tr("Cached")
                                          : tr("No beatmap package cached.")}
                                      </span>
                                    </span>
                                    <span
                                      className={`mappool-mini-status${entry.beatmapCached ? " is-ok" : " is-warn"}`}
                                    >
                                      {entry.beatmapCached ? "✓" : "—"}
                                    </span>
                                  </div>
                                </div>
                                <div className="mappool-tray-foot is-media">
                                  <span>
                                    {entry.downloadMirror
                                      ? tr("Download mirror")
                                      : tr("osu! official download")}
                                  </span>
                                  {saved && <span>{saved.username}</span>}
                                </div>
                              </div>
                            );
                          }}
                          renderActions={(entry, disabled) => {
                            const saved = suggesters?.saved.find(
                              ({ entryId }) => entryId === entry.id,
                            );
                            return (
                              <MappoolReplays
                                key={entry.id}
                                slug={slug}
                                pool={pool}
                                entry={entry}
                                canManage={canManageReplays}
                                canPlay={canPlayReplays}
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
                                      open={editingEntry === entry.id}
                                      onOpen={() => setEditingEntry(entry.id)}
                                      onClose={() => setEditingEntry(null)}
                                      disabled={disabled}
                                      mediaActions={mediaActions}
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
                                    </div>
                                  )
                                }
                              />
                            );
                          }}
                        />
                      )}
                      {!isAllView && !entries.length && (
                        <p className="notice spaced">
                          {tr("No ")}
                          {modCategory} {tr(" slots configured.")}
                        </p>
                      )}
                      {!isAllView && modCategory === "FM" && !pool.fmMode && (
                        <p className="muted">
                          {tr(
                            "Choose Free Mod or Force Mod in pool settings to enable FM.",
                          )}
                        </p>
                      )}
                    </div>
                  );
                })}
                {discussionEntry && draftDiscussion && (
                  <DraftMappoolDiscussion
                    key={`${discussionEntry.id}:${discussionEntry.beatmapId}`}
                    id={discussionId}
                    slug={slug}
                    entry={discussionEntry}
                    entries={poolEntries}
                    access={draftDiscussion}
                    draft={discussionDrafts[discussionEntry.beatmapId] ?? ""}
                    slideOver
                    focusComposerTick={focusComposerTick}
                    onDraftChange={(value) =>
                      setDiscussionDrafts((previous) => ({
                        ...previous,
                        [discussionEntry.beatmapId]: value,
                      }))
                    }
                    onCountChange={setDiscussionCount}
                    onStep={
                      visibleOrderedEntries.length > 1
                        ? (delta) => {
                            const index = visibleOrderedEntries.findIndex(
                              ({ id }) => id === discussionEntry.id,
                            );
                            const next =
                              visibleOrderedEntries[
                                (index + delta + visibleOrderedEntries.length) %
                                  visibleOrderedEntries.length
                              ];
                            setDiscussionTarget(next.id);
                          }
                        : undefined
                    }
                    onClose={closeDiscussion}
                  />
                )}
              </div>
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
            <div
              className="mappool-settings"
              hidden={activeTask !== "settings"}
            >
              <h3>{tr("Pool name and FM policy")}</h3>
              <PoolSettings
                key={`${pool.id}-${pool.version}`}
                change={change}
                pool={pool}
              />
            </div>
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
