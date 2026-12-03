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
import { createUtcOffsetFormatter } from "@/lib/edition-time";
import { hasCommentBidRef } from "@/lib/comment-bid-refs";
import type { BeatmapMetadata } from "@/lib/mappool-model";
import { commentLength, commentLimit } from "@/lib/mappool-workbench-model";
import type { CandidateComments } from "@/lib/mappool-workbench-reads";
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

function CommentItem({
  comment: c,
  canManage,
  writeUrl,
  candidateId,
  onChange,
  onSelectBid,
}: {
  comment: CandidateComments[number];
  canManage: boolean;
  writeUrl: string;
  candidateId?: string;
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
  return (
    <li>
      <div className={styles.commentHeading}>
        <p className="small">
          <a
            className="text-link"
            href={`https://osu.ppy.sh/users/${c.authorId}`}
          >
            <strong>{c.authorName}</strong>
          </a>{" "}
          <span className="muted">
            · <Stamp value={c.createdAt} />
          </span>
        </p>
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
              className="secondary mappool-icon-action"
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
          onSubmit={(event) => {
            event.preventDefault();
            void save("comment_edit");
          }}
        >
          <label className="field">
            <span>{tr("Edit comment")}</span>
            <textarea
              ref={editor}
              value={draft}
              disabled={busy}
              onChange={(event) => setDraft(event.target.value)}
              required
              maxLength={commentLength}
              rows={3}
            />
          </label>
          <div className={styles.commentActions}>
            <button disabled={busy || !draft.trim()}>{tr("Save")}</button>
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
          </div>
        </form>
      ) : (
        <CommentBodyWithBids body={c.body} onSelectBid={onSelectBid} />
      )}
      {mode === "delete" && (
        <div role="group" aria-label={tr("Delete this comment?")}>
          <p>{tr("Delete this comment?")}</p>
          <div className={styles.commentActions}>
            <button
              type="button"
              disabled={busy}
              ref={deleteConfirmation}
              onClick={() => void save("comment_delete")}
            >
              {tr("Confirm delete")}
            </button>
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
          </div>
        </div>
      )}
      {busy && <p role="status">{tr("Working…")}</p>}
      {error && (
        <p className="error" role="alert">
          {tr(error)}
        </p>
      )}
    </li>
  );
}

export function DiscussionDrawer({
  id,
  map,
  readUrl,
  writeUrl,
  candidateId,
  summary,
  writable,
  viewerId,
  draft,
  onDraftChange,
  onChange,
  onCountChange,
  onStep,
  onClose,
  onSelectBid,
}: {
  id: string;
  map: { beatmapId: number; metadata: BeatmapMetadata; commentCount?: number };
  readUrl: string;
  writeUrl: string;
  candidateId?: string;
  summary?: ReactNode;
  writable: boolean;
  viewerId: number;
  draft: string;
  onDraftChange: (value: string) => void;
  onChange?: () => Promise<void>;
  onCountChange?: (beatmapId: number, count: number) => void;
  onStep?: (delta: -1 | 1) => void;
  onClose: () => void;
  onSelectBid: (beatmapId: number, anchor: HTMLButtonElement) => void;
}) {
  const tr = useAppTranslations();
  const hintId = useId();
  const composer = useRef<HTMLTextAreaElement>(null);
  const refreshTrigger = useRef<HTMLButtonElement>(null);
  const [comments, setComments] = useState<CandidateComments | null>(null);
  const [commentQuery, setCommentQuery] = useState("");
  const [onlyBids, setOnlyBids] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const readGeneration = useRef(0);
  const pending = useRef(false);
  const submission = useRef<{ body: string; id: string } | null>(null);

  useEffect(() => {
    const input = composer.current;
    if (!input) return;
    input.style.height = "auto";
    input.style.height = `${input.scrollHeight + 2}px`;
  }, [draft]);

  const load = useCallback(async () => {
    const generation = ++readGeneration.current;
    const rows = await request<CandidateComments>(readUrl);
    if (generation === readGeneration.current) setComments(rows);
  }, [readUrl]);

  useEffect(() => {
    let active = true;
    const generation = ++readGeneration.current;
    request<CandidateComments>(readUrl)
      .then((rows) => {
        if (active && generation === readGeneration.current) setComments(rows);
      })
      .catch((e: Error) => {
        if (active && generation === readGeneration.current)
          setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [readUrl]);

  useEffect(() => {
    if (comments !== null) onCountChange?.(map.beatmapId, comments.length);
  }, [comments, map.beatmapId, onCountChange]);

  async function refresh() {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  const normalizedQuery = commentQuery.trim().toLowerCase();
  const filteredComments = (comments ?? []).filter((c) => {
    if (onlyBids && !hasCommentBidRef(c.body)) return false;
    if (
      normalizedQuery &&
      !`${c.authorName} ${c.body}`.toLowerCase().includes(normalizedQuery)
    ) {
      return false;
    }
    return true;
  });

  const count = comments?.length ?? map.commentCount;
  const label =
    count == null ? tr("Comments") : tr("Comments ({count})", { count });

  return (
    <aside
      id={id}
      tabIndex={-1}
      className={styles.discussionDrawer}
      aria-label={label}
    >
      <div className={styles.drawerHeader}>
        <div className={styles.drawerTopRow}>
          <h3>{label}</h3>
          <div className={styles.drawerNav}>
            {onStep && (
              <>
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
              </>
            )}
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
        <div className={styles.drawerMapSummary}>
          <div className={styles.drawerMapCover}>
            <BeatmapCover setId={map.metadata.setId} compact />
          </div>
          <div className={styles.drawerMapMeta}>
            <a
              className={styles.drawerMapTitle}
              href={`https://osu.ppy.sh/beatmaps/${map.beatmapId}`}
              target="_blank"
              rel="noreferrer"
            >
              {map.metadata.title} [{map.metadata.difficulty}]
            </a>
            <p className={styles.drawerMapStats}>
              {tr("BID")} {map.beatmapId}
            </p>
            {summary}
          </div>
        </div>
      </div>

      <div className={styles.drawerTools}>
        <input
          type="search"
          className={styles.drawerSearch}
          aria-label={tr("Search comments")}
          placeholder={tr("Search comments")}
          value={commentQuery}
          onChange={(event) => setCommentQuery(event.target.value)}
        />
        <button
          type="button"
          className={`secondary ${styles.bidFilterBtn}`}
          aria-pressed={onlyBids}
          onClick={() => setOnlyBids((value) => !value)}
        >
          {tr("#BID only")}
        </button>
      </div>

      <div
        className={styles.drawerThread}
        aria-busy={comments === null && !error}
      >
        {comments?.length === 0 && (
          <p className="muted small">{tr("No comments yet.")}</p>
        )}
        {comments !== null &&
          comments.length > 0 &&
          filteredComments.length === 0 && (
            <p className="muted small">
              {tr("No comments match the current filter.")}
            </p>
          )}
        <ol className={styles.comments} tabIndex={0} aria-label={label}>
          {filteredComments.map((c) => (
            <CommentItem
              key={c.id}
              comment={c}
              canManage={writable && viewerId === c.authorId}
              writeUrl={writeUrl}
              candidateId={candidateId}
              onSelectBid={onSelectBid}
              onChange={async (deleted) => {
                await load();
                await onChange?.();
                if (deleted) refreshTrigger.current?.focus();
              }}
            />
          ))}
        </ol>
        {busy && <p role="status">{tr("Working…")}</p>}
        {error && (
          <p className="error" role="alert">
            {tr(error)}
          </p>
        )}
      </div>

      {writable && (
        <div className={styles.drawerComposerWrap}>
          <form
            className={styles.composer}
            onSubmit={async (event) => {
              event.preventDefault();
              if (pending.current) return;
              pending.current = true;
              setBusy(true);
              setError("");
              if (
                !submission.current ||
                submission.current.body !== draft.trim()
              )
                submission.current = {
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
                setError((e as Error).message);
              } finally {
                pending.current = false;
                setBusy(false);
              }
            }}
          >
            <label className={`field ${styles.composerField}`}>
              <span className="sr-only">{tr("Your comment")}</span>
              <textarea
                ref={composer}
                placeholder={tr("Your comment")}
                aria-describedby={hintId}
                value={draft}
                disabled={busy}
                onChange={(event) => onDraftChange(event.target.value)}
                required
                maxLength={commentLength}
                rows={2}
              />
            </label>
            <button disabled={busy || !draft.trim()}>
              {busy ? tr("Working…") : tr("Post comment")}
            </button>
            <p id={hintId} className={`small muted ${styles.composerHint}`}>
              {tr(
                "Use #BID (e.g. #4512389) for clickable beatmap previews. Up to {count} characters per comment; {limit} comments per map.",
                { count: commentLength, limit: commentLimit },
              )}
            </p>
          </form>
        </div>
      )}
    </aside>
  );
}
