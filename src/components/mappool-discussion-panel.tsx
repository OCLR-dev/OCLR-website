"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { useAppTranslations } from "@/i18n/shared";
import { baseDifficulty, displayDifficulty } from "@/lib/difficulty-display";
import { createUtcOffsetFormatter } from "@/lib/edition-time";
import {
  formatBeatmapDuration,
  formatBeatmapNumber,
  type BeatmapMetadata,
} from "@/lib/mappool-model";
import {
  candidateDifficultyConfigurations,
  candidateFreeMods,
  commentLength,
  commentLimit,
  type CandidateCategory,
} from "@/lib/mappool-workbench-model";
import type { CandidateComments } from "@/lib/mappool-workbench-reads";
import { Avatar } from "./avatar";
import { BeatmapCover } from "./beatmap-cover";
import { CommentBodyWithBids } from "./comment-bid-preview";
import { MappoolActionIcon } from "./mappool-action-icon";
import styles from "./mappool-workbench.module.css";

export async function request<T>(url: string, data?: unknown): Promise<T> {
  const response = await fetch(
    url,
    data
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }
      : { cache: "no-store" },
  ).catch(() => null);
  if (!response)
    throw new Error("This request could not be completed. Please try again.");
  const result = await response.json().catch(() => null);
  if (!result)
    throw new Error("This request could not be completed. Please try again.");
  if (!response.ok)
    throw new Error(
      result.error || "This request could not be completed. Please try again.",
    );
  return result as T;
}

const subscribeToLocalTime = () => () => {};
const browserTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

export function Stamp({ value }: { value: string | Date }) {
  const tr = useAppTranslations();
  const date = new Date(value);
  const timeZone = useSyncExternalStore(
    subscribeToLocalTime,
    browserTimeZone,
    () => "UTC",
  );
  return (
    <time dateTime={date.toISOString()}>
      {new Intl.DateTimeFormat(tr.locale, {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone,
      }).format(date)}{" "}
      {createUtcOffsetFormatter(timeZone)(date)}
    </time>
  );
}

function drawerMapDifficulties(
  beatmapId: number,
  category: CandidateCategory,
  metadata: BeatmapMetadata,
) {
  const input = {
    beatmapId,
    category,
    base: baseDifficulty(metadata),
    ruleset: metadata.mode,
    checksum: metadata.checksum,
    attributes: metadata.attributes,
    snapshot: metadata.difficultySnapshot,
  };
  const adjusted = candidateDifficultyConfigurations(category).length > 0;
  const variants = (
    category === "FM" ? candidateFreeMods : ([""] as const)
  ).map((fm) => displayDifficulty(input, { adjusted, fm }));
  const adjustedCombo = variants.find(
    ({ attributes }) => attributes?.maxCombo != null,
  )?.attributes?.maxCombo;
  const baseCombo = metadata.maxCombo ?? null;
  const sameCombo = variants[0].ruleset === "osu";
  return {
    variants,
    maxCombo:
      category === "FM"
        ? (baseCombo ?? (sameCombo ? adjustedCombo : null))
        : (adjustedCombo ?? (!adjusted || sameCombo ? baseCombo : null)),
    freeModBase:
      category === "FM"
        ? displayDifficulty(input, { adjusted: false, fm: "" })
        : undefined,
  };
}

function DrawerMapStats({
  beatmapId,
  category,
  metadata,
}: {
  beatmapId: number;
  category: CandidateCategory;
  metadata: BeatmapMetadata;
}) {
  const tr = useAppTranslations();
  const { variants, freeModBase, maxCombo } = drawerMapDifficulties(
    beatmapId,
    category,
    metadata,
  );
  const [first] = variants;
  const timing = (freeModBase ?? first).values;

  return (
    <div
      className={styles.drawerStatsStrip}
      data-free-mod={freeModBase ? "" : undefined}
    >
      {freeModBase ? (
        <>
          <span className={styles.drawerStatPill} data-stat-tone="FM">
            <span>FM</span>
            <strong
              title={
                freeModBase.status === "missing"
                  ? tr("Not calculated")
                  : tr("Base SR")
              }
            >
              {formatBeatmapNumber(freeModBase.values.stars, 2)} ★
            </strong>
          </span>
          {variants.map((item) => (
            <span
              key={item.configuration}
              className={styles.drawerStatPill}
              data-stat-tone={item.configuration}
            >
              <span>{item.configuration}</span>
              <strong
                title={
                  item.status === "missing" ? tr("Not calculated") : undefined
                }
              >
                {formatBeatmapNumber(item.values.stars, 2)} ★
              </strong>
            </span>
          ))}
        </>
      ) : (
        <span className={styles.drawerStatPill} data-stat-tone={category}>
          <span>
            {first.status !== "base" ? first.configuration : tr("SR")}
          </span>
          <strong
            title={
              first.status === "missing" ? tr("Not calculated") : undefined
            }
          >
            {formatBeatmapNumber(first.values.stars, 2)} ★
          </strong>
        </span>
      )}
      <span className={styles.drawerTimingChip}>
        <span>
          {formatBeatmapNumber(timing.bpm)} {tr("BPM")}
        </span>
        <span aria-hidden="true">·</span>
        <span>{formatBeatmapDuration(timing.duration)}</span>
        {maxCombo != null && (
          <>
            <span aria-hidden="true">·</span>
            <span title={tr("Max combo")}>
              <span className="sr-only">{tr("Max combo")} </span>
              {`${formatBeatmapNumber(maxCombo)}×`}
            </span>
          </>
        )}
      </span>
    </div>
  );
}

function DrawerBidButton({ beatmapId }: { beatmapId: number }) {
  const tr = useAppTranslations();
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={`secondary ${styles.drawerBidPill}`}
      title={tr("Copy beatmap ID: {id}", { id: beatmapId })}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(String(beatmapId));
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1100);
        } catch {
          // Clipboard unavailable in restricted contexts
        }
      }}
    >
      {copied ? tr("Copied") : `${tr("BID")} ${beatmapId}`}
    </button>
  );
}

function CommentItem({
  comment: c,
  isOwn,
  canManage,
  writeUrl,
  candidateId,
  backupBeatmapIds,
  onChange,
  onSelectBid,
}: {
  comment: CandidateComments[number];
  isOwn: boolean;
  canManage: boolean;
  writeUrl: string;
  candidateId?: string;
  backupBeatmapIds?: ReadonlySet<number>;
  onChange: (deleted: boolean) => Promise<void>;
  onSelectBid: (beatmapId: number, anchor: HTMLButtonElement) => void;
}) {
  const tr = useAppTranslations();
  const [mode, setMode] = useState<"edit" | "delete" | null>(null);
  const [target, setTarget] = useState(c);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);
  const editor = useRef<HTMLTextAreaElement>(null);
  const editTrigger = useRef<HTMLButtonElement>(null);
  const deleteTrigger = useRef<HTMLButtonElement>(null);
  const deleteConfirmation = useRef<HTMLButtonElement>(null);
  const previousMode = useRef(mode);
  useEffect(() => {
    if (busy) return;
    if (mode === "edit") editor.current?.focus();
    else if (mode === "delete") deleteConfirmation.current?.focus();
    else if (previousMode.current === "edit") editTrigger.current?.focus();
    else if (previousMode.current === "delete") deleteTrigger.current?.focus();
    previousMode.current = mode;
  }, [mode, busy]);
  async function save(action: "comment_edit" | "comment_delete") {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      await request(writeUrl, {
        action,
        candidateId,
        commentId: target.id,
        version: target.version,
        ...(action === "comment_edit" ? { body: draft.trim() } : {}),
      });
      setMode(null);
      await onChange(action === "comment_delete");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  function begin(next: "edit" | "delete") {
    setTarget(c);
    setDraft(c.body);
    setError("");
    setMode(next);
  }
  const itemClasses = [
    styles.commentCard,
    isOwn ? styles.commentCardOwn : "",
    mode === "edit" ? styles.commentCardEditing : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <li className={itemClasses}>
      <div className={styles.commentAvatar}>
        <Avatar osuId={c.authorId} username={c.authorName} />
      </div>
      <div className={styles.commentContent}>
        <div className={styles.commentHeading}>
          <div className={styles.commentMetaLeft}>
            <a
              className={styles.commentAuthor}
              href={`https://osu.ppy.sh/users/${c.authorId}`}
              target="_blank"
              rel="noreferrer"
            >
              {c.authorName}
            </a>
            {isOwn && <span className={styles.commentYouTag}>{tr("You")}</span>}
            <span className={styles.commentTime}>
              <Stamp value={c.createdAt} />
            </span>
          </div>
          {canManage && mode === null && (
            <div className={styles.commentActions}>
              <button
                type="button"
                className="secondary mappool-icon-action"
                disabled={busy}
                aria-label={tr("Edit")}
                title={tr("Edit")}
                ref={editTrigger}
                onClick={() => begin("edit")}
              >
                <MappoolActionIcon kind="edit" />
              </button>
              <button
                type="button"
                className={`secondary mappool-icon-action ${styles.commentDeleteIconBtn}`}
                disabled={busy}
                aria-label={tr("Delete")}
                title={tr("Delete")}
                ref={deleteTrigger}
                onClick={() => begin("delete")}
              >
                <MappoolActionIcon kind="remove" />
              </button>
            </div>
          )}
        </div>
        {mode === "edit" ? (
          <form
            className={styles.commentEditForm}
            onSubmit={(event) => {
              event.preventDefault();
              void save("comment_edit");
            }}
          >
            <label className={`field ${styles.commentEditField}`}>
              <span className="sr-only">{tr("Edit comment")}</span>
              <textarea
                ref={editor}
                value={draft}
                disabled={busy}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (
                    (event.metaKey || event.ctrlKey) &&
                    event.key === "Enter" &&
                    !busy &&
                    draft.trim()
                  ) {
                    event.preventDefault();
                    void save("comment_edit");
                  }
                }}
                required
                maxLength={commentLength}
                rows={3}
              />
            </label>
            <div className={styles.commentEditActions}>
              <button
                type="button"
                className="secondary"
                disabled={busy}
                onClick={() => {
                  setMode(null);
                  setError("");
                }}
              >
                {tr("Cancel")}
              </button>
              <button disabled={busy || !draft.trim()}>{tr("Save")}</button>
            </div>
          </form>
        ) : (
          <CommentBodyWithBids
            body={c.body}
            onSelectBid={onSelectBid}
            backupBeatmapIds={backupBeatmapIds}
          />
        )}
        {mode === "delete" && (
          <div
            className={styles.commentDeleteConfirm}
            role="group"
            aria-label={tr("Delete this comment?")}
          >
            <p>{tr("Delete this comment?")}</p>
            <div className={styles.commentDeleteActions}>
              <button
                type="button"
                className="secondary"
                disabled={busy}
                onClick={() => {
                  setMode(null);
                  setError("");
                }}
              >
                {tr("Cancel")}
              </button>
              <button
                type="button"
                className={styles.commentDeleteConfirmBtn}
                disabled={busy}
                ref={deleteConfirmation}
                onClick={() => void save("comment_delete")}
              >
                {tr("Confirm delete")}
              </button>
            </div>
          </div>
        )}
        {busy && (
          <p className={styles.commentStatus} role="status">
            {tr("Working…")}
          </p>
        )}
        {error && (
          <p className="error" role="alert">
            {tr(error)}
          </p>
        )}
      </div>
    </li>
  );
}

export function DiscussionDrawer({
  id,
  map,
  emptyMapHeader,
  badge,
  title,
  countLabel,
  headerTabs,
  scopeNote,
  emptyTitle,
  limitHintText,
  readUrl,
  writeUrl,
  candidateId,
  summary,
  writable,
  viewerId,
  draft,
  slideOver = false,
  focusComposerTick = 0,
  backupBeatmapIds,
  customBody,
  customFooter,
  hideRefresh = false,
  onDraftChange,
  onChange,
  onCountChange,
  onCommentsChange,
  onStep,
  onClose,
  onSelectBid,
}: {
  id: string;
  map: {
    beatmapId: number;
    metadata: BeatmapMetadata;
    commentCount?: number;
    category?: CandidateCategory;
  } | null;
  emptyMapHeader?: ReactNode;
  badge?: { label: string; category: CandidateCategory };
  title?: string;
  countLabel?: string;
  headerTabs?: ReactNode;
  scopeNote?: ReactNode;
  emptyTitle?: string;
  limitHintText?: string;
  readUrl: string | null;
  writeUrl: string | null;
  candidateId?: string;
  summary?: ReactNode;
  writable: boolean;
  viewerId: number;
  draft: string;
  slideOver?: boolean;
  focusComposerTick?: number;
  backupBeatmapIds?: ReadonlySet<number>;
  customBody?: ReactNode;
  customFooter?: ReactNode;
  hideRefresh?: boolean;
  onDraftChange: (value: string) => void;
  onChange?: () => Promise<void>;
  onCountChange?: (beatmapId: number, count: number) => void;
  onCommentsChange?: (comments: CandidateComments) => void;
  onStep?: (delta: -1 | 1) => void;
  onClose: () => void;
  onSelectBid: (beatmapId: number, anchor: HTMLButtonElement) => void;
}) {
  const tr = useAppTranslations();
  const hintId = useId();
  const composer = useRef<HTMLTextAreaElement>(null);
  const refreshTrigger = useRef<HTMLButtonElement>(null);
  const [loaded, setLoaded] = useState<{
    url: string;
    rows: CandidateComments;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorState, setErrorState] = useState<{
    url: string;
    message: string;
  } | null>(null);
  const readGeneration = useRef(0);
  const pending = useRef(false);
  const submission = useRef<{ url: string; body: string; id: string } | null>(
    null,
  );
  const comments = readUrl && loaded?.url === readUrl ? loaded.rows : null;
  const error = readUrl && errorState?.url === readUrl ? errorState.message : "";

  useEffect(() => {
    const input = composer.current;
    if (!input) return;
    input.style.height = "auto";
    input.style.height = `${Math.min(input.scrollHeight, 140)}px`;
  }, [draft]);

  useEffect(() => {
    if (!focusComposerTick || !writable) return;
    composer.current?.focus({ preventScroll: true });
  }, [focusComposerTick, writable]);

  useEffect(() => {
    if (!slideOver) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (
        document.querySelector(
          "dialog[open], [role='dialog'], [popover]:popover-open",
        )
      ) {
        return;
      }
      event.preventDefault();
      onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [slideOver, onClose]);

  const load = useCallback(async () => {
    if (!readUrl) return;
    const generation = ++readGeneration.current;
    const rows = await request<CandidateComments>(readUrl);
    if (generation === readGeneration.current) {
      setLoaded({ url: readUrl, rows });
      setErrorState(null);
    }
  }, [readUrl]);

  useEffect(() => {
    if (!readUrl) return;
    let active = true;
    const generation = ++readGeneration.current;
    request<CandidateComments>(readUrl)
      .then((rows) => {
        if (active && generation === readGeneration.current) {
          setLoaded({ url: readUrl, rows });
          setErrorState(null);
        }
      })
      .catch((e: Error) => {
        if (active && generation === readGeneration.current)
          setErrorState({ url: readUrl, message: e.message });
      });
    return () => {
      active = false;
    };
  }, [readUrl]);

  useEffect(() => {
    if (comments !== null) {
      if (map) onCountChange?.(map.beatmapId, comments.length);
      onCommentsChange?.(comments);
    }
  }, [comments, map, onCountChange, onCommentsChange]);

  async function refresh() {
    if (!readUrl || pending.current) return;
    pending.current = true;
    setBusy(true);
    setErrorState(null);
    try {
      await load();
    } catch (e) {
      setErrorState({ url: readUrl, message: (e as Error).message });
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  const displayedComments = comments ?? [];
  const count = customBody !== undefined ? undefined : (comments?.length ?? map?.commentCount);
  const heading = title ?? tr("Comments");
  const label =
    countLabel ??
    (count == null ? heading : tr("Comments ({count})", { count }));
  const effectiveCategory = badge?.category ?? map?.category;
  const fullHintText =
    limitHintText ??
    tr(
      "Use #BID (e.g. #4512389) for clickable beatmap previews. Up to {count} characters per comment; {limit} comments per map.",
      { count: commentLength, limit: commentLimit },
    );
  const fullMapLabel = map
    ? map.metadata.difficulty
      ? `${map.metadata.title} [${map.metadata.difficulty}]`
      : map.metadata.title
    : "";

  const aside = (
    <aside
      id={id}
      tabIndex={-1}
      className={
        slideOver
          ? `${styles.discussionDrawer} ${styles.discussionDrawerSlideOver}`
          : styles.discussionDrawer
      }
      aria-label={label}
    >
      <div className={styles.drawerHeader}>
        <div className={styles.drawerTopRow}>
          <div className={styles.drawerTitleWrap}>
            <h3>{heading}</h3>
            {count != null && (
              <span className={styles.drawerCountPill} aria-hidden="true">
                {count}
              </span>
            )}
          </div>
          <div className={styles.drawerNav}>
            {onStep && (
              <div
                className={styles.drawerStepGroup}
                role="group"
                aria-label={tr("Switch map")}
              >
                <button
                  type="button"
                  className={`secondary ${styles.drawerNavBtn}`}
                  aria-label={tr("Previous candidate")}
                  title={tr("Previous candidate")}
                  onClick={() => onStep(-1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className={`secondary ${styles.drawerNavBtn}`}
                  aria-label={tr("Next candidate")}
                  title={tr("Next candidate")}
                  onClick={() => onStep(1)}
                >
                  ↓
                </button>
              </div>
            )}
            {!hideRefresh && readUrl && (
              <button
                type="button"
                className="secondary mappool-icon-action"
                aria-label={tr("Refresh comments")}
                title={tr("Refresh comments")}
                disabled={busy}
                ref={refreshTrigger}
                onClick={() => void refresh()}
              >
                <MappoolActionIcon kind="refresh" />
              </button>
            )}
            <button
              type="button"
              className={`secondary ${styles.drawerNavBtn}`}
              aria-label={tr("Hide comments")}
              title={tr("Hide comments")}
              onClick={onClose}
            >
              ×
            </button>
          </div>
        </div>
        {headerTabs}
        {map ? (
          <div className={styles.drawerMapCard}>
            <div className={styles.drawerMapSummary}>
              <div className={styles.drawerMapCover}>
                <BeatmapCover setId={map.metadata.setId} compact />
              </div>
              <div className={styles.drawerMapMeta}>
                <div className={styles.drawerMapBadges}>
                  {badge && (
                    <span
                      className={styles.drawerModPill}
                      data-category={badge.category}
                    >
                      {badge.label}
                    </span>
                  )}
                  <DrawerBidButton beatmapId={map.beatmapId} />
                </div>
                <a
                  className={styles.drawerMapTitle}
                  href={`https://osu.ppy.sh/beatmaps/${map.beatmapId}`}
                  target="_blank"
                  rel="noreferrer"
                  title={fullMapLabel}
                >
                  {map.metadata.title}
                  {map.metadata.difficulty ? (
                    <>
                      {" "}
                      <span className={styles.drawerMapDiff}>
                        [{map.metadata.difficulty}]
                      </span>
                    </>
                  ) : null}
                </a>
              </div>
            </div>
            {summary ??
              (effectiveCategory ? (
                <DrawerMapStats
                  beatmapId={map.beatmapId}
                  category={effectiveCategory}
                  metadata={map.metadata}
                />
              ) : null)}
          </div>
        ) : (
          emptyMapHeader
        )}
        {scopeNote && <p className={styles.drawerScopeNote}>{scopeNote}</p>}
      </div>

      {customBody !== undefined ? (
        customBody
      ) : (
        <div
          className={styles.drawerThread}
          aria-busy={comments === null && !error}
        >
          {comments?.length === 0 && (
            <div className={styles.drawerEmpty}>
              <div className={styles.drawerEmptyIcon} aria-hidden="true">
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none">
                  <path
                    d="M5 6.5A2.5 2.5 0 0 1 7.5 4h9A2.5 2.5 0 0 1 19 6.5v7A2.5 2.5 0 0 1 16.5 16H10l-4.2 3.15A.5.5 0 0 1 5 18.75V6.5Z"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
              <strong>{emptyTitle ?? tr("No comments yet.")}</strong>
              {writable && (
                <p>
                  {tr(
                    "Share your notes below. Mention #BID (e.g. #4512389) for a clickable beatmap preview.",
                  )}
                </p>
              )}
            </div>
          )}
          <ol className={styles.comments} tabIndex={0} aria-label={label}>
            {displayedComments.map((c) => {
              const isOwn = viewerId === c.authorId;
              return (
                <CommentItem
                  key={c.id}
                  comment={c}
                  isOwn={isOwn}
                  canManage={writable && isOwn}
                  writeUrl={writeUrl ?? ""}
                  candidateId={candidateId}
                  backupBeatmapIds={backupBeatmapIds}
                  onSelectBid={onSelectBid}
                  onChange={async (deleted) => {
                    await load();
                    await onChange?.();
                    if (deleted) refreshTrigger.current?.focus();
                  }}
                />
              );
            })}
          </ol>
          {busy && (
            <p className={styles.drawerStatus} role="status">
              {tr("Working…")}
            </p>
          )}
          {error && (
            <p className="error" role="alert">
              {tr(error)}
            </p>
          )}
        </div>
      )}

      {customFooter !== undefined ? (
        customFooter
      ) : writable && writeUrl ? (
        <div className={styles.drawerComposerWrap}>
          <form
            className={styles.composerForm}
            onSubmit={async (event) => {
              event.preventDefault();
              if (pending.current) return;
              pending.current = true;
              setBusy(true);
              setErrorState(null);
              if (
                !submission.current ||
                submission.current.url !== writeUrl ||
                submission.current.body !== draft.trim()
              )
                submission.current = {
                  url: writeUrl,
                  body: draft.trim(),
                  id: crypto.randomUUID(),
                };
              try {
                await request(writeUrl, {
                  action: "comment",
                  candidateId,
                  requestId: submission.current.id,
                  body: submission.current.body,
                });
                onDraftChange("");
                submission.current = null;
                await load();
                await onChange?.();
              } catch (e) {
                setErrorState({
                  url: readUrl ?? writeUrl,
                  message: (e as Error).message,
                });
              } finally {
                pending.current = false;
                setBusy(false);
              }
            }}
          >
            <div className={styles.composerShell}>
              <label className={`field ${styles.composerField}`}>
                <span className="sr-only">{tr("Your comment")}</span>
                <textarea
                  ref={composer}
                  placeholder={tr("Your comment")}
                  aria-describedby={hintId}
                  value={draft}
                  disabled={busy}
                  onChange={(event) => onDraftChange(event.target.value)}
                  onKeyDown={(event) => {
                    if (
                      (event.metaKey || event.ctrlKey) &&
                      event.key === "Enter" &&
                      !busy &&
                      draft.trim()
                    ) {
                      event.preventDefault();
                      event.currentTarget.form?.requestSubmit();
                    }
                  }}
                  required
                  maxLength={commentLength}
                  rows={2}
                />
              </label>
              <div className={styles.composerFoot}>
                <div className={styles.composerMeta}>
                  <span className={styles.composerHintTag} title={fullHintText}>
                    {"#BID"}
                  </span>
                  <span className={styles.composerCounter}>
                    {`${draft.length} / ${commentLength} · ⌘/Ctrl + Enter`}
                  </span>
                  <span id={hintId} className="sr-only">
                    {fullHintText}
                  </span>
                </div>
                <button
                  type="submit"
                  className={styles.composerSubmit}
                  disabled={busy || !draft.trim()}
                >
                  {busy ? tr("Working…") : tr("Post comment")}
                </button>
              </div>
            </div>
          </form>
        </div>
      ) : (
        <div className={styles.drawerComposerWrap}>
          <p className={styles.drawerReadonlyBar}>
            {tr("Read-only mode. Comments cannot be posted or edited.")}
          </p>
        </div>
      )}
    </aside>
  );

  if (!slideOver) return aside;
  return (
    <>
      <div
        className={styles.drawerBackdrop}
        onClick={onClose}
        aria-hidden="true"
      />
      {aside}
    </>
  );
}
