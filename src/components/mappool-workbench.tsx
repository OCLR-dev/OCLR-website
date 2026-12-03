"use client";
import { competitionStageLabel } from "@/lib/competition-stage";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useAppTranslations } from "@/i18n/shared";
import type {
  CandidateComments,
  SelectionWorkspace,
} from "@/lib/mappool-workbench-reads";
import type { CandidatePreview } from "@/lib/mappool-write-contracts";
import { createUtcOffsetFormatter } from "@/lib/edition-time";
import {
  baseDifficulty,
  displayDifficulty,
  type DifficultyDisplay,
} from "@/lib/difficulty-display";
import type { BeatmapMetadata } from "@/lib/mappool-model";
import {
  formatBeatmapDuration,
  formatBeatmapNumber,
  slotLabel,
} from "@/lib/mappool-model";
import {
  candidateCategories,
  candidateDifficultyConfigurations,
  candidateFreeMods,
  type CandidateCategory,
  candidateLimit,
  commentLength,
  commentLimit,
} from "@/lib/mappool-workbench-model";
import { hasCommentBidRef } from "@/lib/comment-bid-refs";
import { skillsetLabels, type SkillsetTag } from "@/lib/mappool-skillsets";
import type { MappoolWorkspace } from "@/lib/mappool-reads";
import { EntryForm } from "./mappool-editor";
import { WorkspaceTabs } from "./workspace-tabs";
import { selectFragment, useUrlFragment } from "./url-fragment";
import { WorkbenchActionIcon } from "./workbench-action-icon";
import { MappoolActionIcon } from "./mappool-action-icon";
import { CandidateHistory } from "./candidate-history";
import { ConfirmMutation } from "./confirm-mutation";
import { CandidateSkillsets } from "./candidate-skillsets";
import { BeatmapCover } from "./beatmap-cover";
import { BeatmapActions } from "./beatmap-actions";
import {
  BidPreviewPopover,
  CommentBodyWithBids,
  type BidPreviewData,
  type BidPreviewState,
} from "./comment-bid-preview";
import styles from "./mappool-workbench.module.css";

type Candidate = SelectionWorkspace["candidates"][number];

function candidateDifficulties(candidate: Candidate) {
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
  const adjusted = candidateDifficultyConfigurations(category).length > 0;
  const variants = (
    category === "FM" ? candidateFreeMods : ([""] as const)
  ).map((fm) => displayDifficulty(input, { adjusted, fm }));
  const adjustedCombo = variants.find(
    ({ attributes }) => attributes?.maxCombo != null,
  )?.attributes?.maxCombo;
  const baseCombo = metadata.maxCombo ?? null;
  // Standard osu! HD, HR and DT leave the number of combo-bearing objects unchanged.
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

type CandidateDifficulty = ReturnType<typeof candidateDifficulties>;

function CandidateStats({
  difficulty,
  compact = false,
}: {
  difficulty: CandidateDifficulty;
  compact?: boolean;
}) {
  const tr = useAppTranslations();
  const { variants, freeModBase, maxCombo } = difficulty;
  const [first] = variants;
  const timing = (freeModBase ?? first).values;
  const stars = ({ values, status }: DifficultyDisplay, label?: string) => (
    <span
      className={styles.denseSr}
      title={status === "missing" ? tr("Not calculated") : label}
    >
      {formatBeatmapNumber(values.stars, 2)} ★
    </span>
  );
  return (
    <div
      className={styles.denseStatSet}
      data-free-mod={freeModBase ? "" : undefined}
    >
      <div className={styles.denseStatTop}>
        {compact && freeModBase ? (
          <>
            <span className={styles.denseStatMod}>FM</span>
            {stars(freeModBase, tr("Base SR"))}
          </>
        ) : (
          compact && (
            <>
              {first.status !== "base" && (
                <span className={styles.denseStatMod}>
                  {first.configuration}
                </span>
              )}
              {stars(first)}
            </>
          )
        )}
        <span title={tr("Max combo")}>
          <span className="sr-only">{tr("Max combo")} </span>
          {maxCombo == null ? "—" : `${formatBeatmapNumber(maxCombo)}×`}
        </span>
        <span>
          {formatBeatmapNumber(timing.bpm)} {tr("BPM")}
        </span>
        <span>{formatBeatmapDuration(timing.duration)}</span>
      </div>
      {compact ? (
        freeModBase && (
          <div className={styles.denseStatTop}>
            {variants.map((difficulty) => (
              <span key={difficulty.configuration}>
                <span className={styles.denseStatMod}>
                  {difficulty.configuration}
                </span>{" "}
                {stars(difficulty)}
              </span>
            ))}
          </div>
        )
      ) : (
        <table aria-label={tr("Beatmap stats")}>
          <thead>
            <tr>
              <th scope="col">
                <span className="sr-only">{tr("Mod category")}</span>
              </th>
              <th scope="col">{tr("SR")}</th>
              <th scope="col">{tr("CS")}</th>
              <th scope="col">{tr("AR")}</th>
              <th scope="col">{tr("OD")}</th>
            </tr>
          </thead>
          <tbody>
            {(freeModBase ? [freeModBase, ...variants] : variants).map(
              (difficulty) => {
                const { configuration, values } = difficulty;
                const isFreeModBase = difficulty === freeModBase;
                return (
                  <tr key={isFreeModBase ? "FM" : configuration}>
                    <th scope="row">{isFreeModBase ? "FM" : configuration}</th>
                    <td>
                      {stars(
                        difficulty,
                        isFreeModBase ? tr("Base SR") : undefined,
                      )}
                    </td>
                    <td>{formatBeatmapNumber(values.cs)}</td>
                    <td>{formatBeatmapNumber(values.ar)}</td>
                    <td>{formatBeatmapNumber(values.od)}</td>
                  </tr>
                );
              },
            )}
          </tbody>
        </table>
      )}
    </div>
  );
}

async function request<T>(url: string, data?: unknown): Promise<T> {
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

function Stamp({ value }: { value: string | Date }) {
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

function MapIdentity({
  id,
  metadata: m,
}: {
  id: number;
  metadata: BeatmapMetadata;
}) {
  const tr = useAppTranslations();
  return (
    <div className={styles.identity}>
      <BeatmapCover setId={m.setId} compact />
      <div>
        <a
          className="text-link"
          href={`https://osu.ppy.sh/beatmaps/${id}`}
          target="_blank"
          rel="noreferrer"
        >
          <strong>
            {m.artist} — {m.title}
          </strong>{" "}
          ↗
        </a>
        <p className="small muted">
          {m.difficulty} · {m.mapper}
        </p>
        <span className="small muted">
          {tr("BID")} {id}
        </span>
        <BeatmapActions
          beatmapId={id}
          setId={m.setId}
          searchTitle={m.title}
          showWeb={false}
        />
      </div>
    </div>
  );
}

function Parameters({ m }: { m: BeatmapMetadata }) {
  const tr = useAppTranslations();
  return (
    <div className={styles.parameters}>
      <p>
        <strong>
          {formatBeatmapNumber(m.stars, 2)} {tr("★ base")}
        </strong>
        <span>
          {formatBeatmapNumber(m.bpm)} {tr("BPM")}
        </span>
        <span>{formatBeatmapDuration(m.duration)}</span>
      </p>
      <p className="muted small">
        <span>
          {tr("AR")} {formatBeatmapNumber(m.ar)}
        </span>
        <span>
          {tr("OD")} {formatBeatmapNumber(m.od)}
        </span>
        <span>
          {tr("CS")} {formatBeatmapNumber(m.cs)}
        </span>
        <span>
          {tr("HP")} {formatBeatmapNumber(m.hp)}
        </span>
      </p>
    </div>
  );
}

function BidCopyButton({ beatmapId }: { beatmapId: number }) {
  const tr = useAppTranslations();
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={`secondary ${styles.bidCopyBtn}`}
      aria-label={tr("Copy beatmap ID: {id}", { id: beatmapId })}
      title={tr("Copy beatmap ID: {id}", { id: beatmapId })}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(String(beatmapId));
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1100);
        } catch {
          // Clipboard unavailable
        }
      }}
    >
      {copied ? "✓" : beatmapId}
    </button>
  );
}

function CommentItem({
  comment: c,
  canManage,
  base,
  candidateId,
  onChange,
  onSelectBid,
}: {
  comment: CandidateComments[number];
  canManage: boolean;
  base: string;
  candidateId: string;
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
      await request(base, {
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

function DiscussionDrawer({
  id,
  slug,
  candidate,
  difficulty,
  writable,
  viewerId,
  draft,
  onDraftChange,
  onChange,
  onStep,
  canStep,
  onClose,
  onSelectBid,
}: {
  id: string;
  slug: string;
  candidate: Candidate;
  difficulty: CandidateDifficulty;
  writable: boolean;
  viewerId: number;
  draft: string;
  onDraftChange: (value: string) => void;
  onChange: () => Promise<void>;
  onStep: (delta: -1 | 1) => void;
  canStep: boolean;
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
  const base = `/api/admin/tournaments/${slug}/mappool-workbench`;

  useEffect(() => {
    const input = composer.current;
    if (!input) return;
    input.style.height = "auto";
    input.style.height = `${input.scrollHeight + 2}px`;
  }, [draft]);

  const load = useCallback(async () => {
    const generation = ++readGeneration.current;
    const rows = await request<CandidateComments>(
      `${base}/${candidate.id}/comments`,
    );
    if (generation === readGeneration.current) setComments(rows);
  }, [base, candidate.id]);

  useEffect(() => {
    let active = true;
    const generation = ++readGeneration.current;
    request<CandidateComments>(`${base}/${candidate.id}/comments`)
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
  }, [base, candidate.id]);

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

  const totalCount = comments?.length ?? candidate.commentCount;

  return (
    <aside
      id={id}
      tabIndex={-1}
      className={styles.discussionDrawer}
      aria-label={tr("Comments ({count})", { count: totalCount })}
    >
      <div className={styles.drawerHeader}>
        <div className={styles.drawerTopRow}>
          <h3>{tr("Comments ({count})", { count: totalCount })}</h3>
          <div className={styles.drawerNav}>
            {canStep && (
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
            <BeatmapCover setId={candidate.metadata.setId} compact />
          </div>
          <div className={styles.drawerMapMeta}>
            <a
              className={styles.drawerMapTitle}
              href={`https://osu.ppy.sh/beatmaps/${candidate.beatmapId}`}
              target="_blank"
              rel="noreferrer"
            >
              {candidate.metadata.title} [{candidate.metadata.difficulty}]
            </a>
            <p className={styles.drawerMapStats}>
              {tr("BID")} {candidate.beatmapId}
            </p>
            <CandidateStats difficulty={difficulty} compact />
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

      <div className={styles.drawerThread}>
        {comments === null && !error && (
          <p className="muted small">{tr("Loading…")}</p>
        )}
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
        <ol
          className={styles.comments}
          tabIndex={0}
          aria-label={tr("Comments ({count})", { count: totalCount })}
        >
          {filteredComments.map((c) => (
            <CommentItem
              key={c.id}
              comment={c}
              canManage={writable && viewerId === c.authorId}
              base={base}
              candidateId={candidate.id}
              onSelectBid={onSelectBid}
              onChange={async (deleted) => {
                await load();
                await onChange();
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
                await request(base, {
                  action: "comment",
                  candidateId: candidate.id,
                  requestId: submission.current.id,
                  body: submission.current.body,
                });
                onDraftChange("");
                submission.current = null;
                await load();
                await onChange();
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

function RoundChoices({
  rounds,
  value,
  onChange,
  disabled,
  showClear = true,
}: {
  rounds: SelectionWorkspace["rounds"];
  value: string[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
  showClear?: boolean;
}) {
  const tr = useAppTranslations();
  return (
    <fieldset className={styles.roundChoices} disabled={disabled}>
      <legend>{tr("Intended rounds (multiple)")}</legend>
      {!rounds.length && (
        <p className="small muted">{tr("No rounds configured.")}</p>
      )}
      <div className={styles.roundOptions}>
        {rounds.map((round) => (
          <label key={round.id}>
            <input
              type="checkbox"
              checked={value.includes(round.id)}
              onChange={(event) =>
                onChange(
                  event.target.checked
                    ? [...value, round.id]
                    : value.filter((id) => id !== round.id),
                )
              }
            />
            <span>
              {round.name}{" "}
              <span className="small muted">
                · {tr(competitionStageLabel(round.stage))}
              </span>
            </span>
          </label>
        ))}
      </div>
      {showClear && value.length > 0 && (
        <button
          className="secondary"
          type="button"
          onClick={() => onChange([])}
        >
          {tr("Clear selection")}
        </button>
      )}
    </fieldset>
  );
}

function CandidateRounds({
  candidate,
  rounds,
  writable,
  base,
  onChange,
}: {
  candidate: SelectionWorkspace["candidates"][number];
  rounds: SelectionWorkspace["rounds"];
  writable: boolean;
  base: string;
  onChange: () => Promise<void>;
}) {
  const tr = useAppTranslations();
  const pickerId = useId();
  const [editing, setEditing] = useState(false),
    [draft, setDraft] = useState(candidate.roundIds),
    [expected, setExpected] = useState(candidate.roundIds);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const pending = useRef(false);
  const restoreFocus = useRef(false);
  const picker = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const roundNames = candidate.roundIds.length
    ? candidate.roundIds
        .map((id) => rounds.find((r) => r.id === id)?.name)
        .filter(Boolean)
        .join(" · ")
    : tr("Unassigned");
  useEffect(() => {
    if (!editing) return;
    function position() {
      const panel = picker.current;
      const button = trigger.current;
      if (!panel || !button) return;
      const rect = button.getBoundingClientRect();
      const width = window.innerWidth;
      const height = window.innerHeight;
      panel.style.width = `${Math.min(360, width - 24)}px`;
      panel.style.left = `${Math.max(12, Math.min(rect.left, width - panel.offsetWidth - 12))}px`;
      const below = height - rect.bottom - 12;
      const above = rect.top - 12;
      const opensBelow =
        below >= Math.min(panel.scrollHeight, 240) || below >= above;
      panel.style.maxHeight = `${Math.max(0, Math.min(360, opensBelow ? below : above))}px`;
      panel.style.top = `${opensBelow ? rect.bottom + 4 : Math.max(12, rect.top - panel.offsetHeight - 4)}px`;
    }
    position();
    picker.current
      ?.querySelector<HTMLElement>("input, button")
      ?.focus({ preventScroll: true });
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position);
    return () => {
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position);
    };
  }, [editing]);
  useEffect(() => {
    if (!editing && !busy && restoreFocus.current) {
      trigger.current?.focus({ preventScroll: true });
      restoreFocus.current = false;
    }
  }, [editing, busy]);
  function close() {
    restoreFocus.current = true;
    picker.current?.hidePopover();
    setEditing(false);
  }
  return (
    <div
      role="group"
      className={styles.candidateRounds}
      aria-label={tr("Intended rounds")}
    >
      {writable ? (
        <>
          <button
            ref={trigger}
            type="button"
            className={`secondary ${styles.iconButton}`}
            popoverTarget={pickerId}
            aria-label={`${tr("Intended rounds")}: ${roundNames}`}
            aria-haspopup="dialog"
            aria-expanded={editing}
            aria-controls={pickerId}
            title={`${tr("Intended rounds")}: ${roundNames}`}
            disabled={busy}
            onClick={() => {
              if (picker.current?.matches(":popover-open")) return;
              setDraft(candidate.roundIds);
              setExpected(candidate.roundIds);
              setError("");
            }}
          >
            <WorkbenchActionIcon kind="rounds" />
          </button>
          <div
            ref={picker}
            id={pickerId}
            popover="auto"
            role="dialog"
            aria-label={tr("Intended rounds (multiple)")}
            className={styles.roundPopover}
            onToggle={(event) =>
              setEditing(event.currentTarget.matches(":popover-open"))
            }
          >
            {editing && (
              <form
                onSubmit={async (event) => {
                  event.preventDefault();
                  if (pending.current) return;
                  pending.current = true;
                  setBusy(true);
                  setError("");
                  try {
                    await request(base, {
                      action: "assign_rounds",
                      candidateId: candidate.id,
                      roundIds: draft,
                      expectedRoundIds: expected,
                    });
                    await onChange();
                    close();
                  } catch (e) {
                    setError((e as Error).message);
                  } finally {
                    pending.current = false;
                    setBusy(false);
                  }
                }}
              >
                <div className={styles.roundPopoverOptions}>
                  <RoundChoices
                    rounds={rounds}
                    value={draft}
                    onChange={setDraft}
                    disabled={busy}
                    showClear={false}
                  />
                </div>
                <div className={styles.commentActions}>
                  <button
                    type="button"
                    className={`secondary ${styles.iconButton} ${styles.clearSelection}`}
                    aria-label={tr("Clear selection")}
                    title={tr("Clear selection")}
                    disabled={busy || !draft.length}
                    onClick={() => setDraft([])}
                  >
                    <WorkbenchActionIcon kind="clear" />
                  </button>
                  <button disabled={busy}>{tr("Save")}</button>
                  <button
                    type="button"
                    className="secondary"
                    disabled={busy}
                    onClick={close}
                  >
                    {tr("Cancel")}
                  </button>
                </div>
                {busy && <p role="status">{tr("Working…")}</p>}
                {error && (
                  <p className="error" role="alert">
                    {tr(error)}
                  </p>
                )}
              </form>
            )}
          </div>
        </>
      ) : (
        <span className="small" title={roundNames}>
          {roundNames}
        </span>
      )}
    </div>
  );
}

const categoryTabs = ["all", ...candidateCategories] as const;
const categoryTabsId = "candidate-mods";

function categoryTabFragment(category: (typeof categoryTabs)[number]) {
  return `#${categoryTabsId}-${category}`;
}

function categoryAnchor(category: CandidateCategory) {
  return `candidate-mod-${category.toLowerCase()}`;
}

type WorkbenchSort = "recent" | "sr_desc" | "sr_asc" | "comments_desc";

export function SelectionWorkbench({
  slug,
  initialData,
  writable,
  viewerId,
  officialPools,
}: {
  slug: string;
  initialData: SelectionWorkspace;
  officialPools: MappoolWorkspace | null;
  writable: boolean;
  viewerId: number;
}) {
  const tr = useAppTranslations();
  const discussionId = useId();
  const [data, setData] = useState(initialData);
  const fragment = useUrlFragment();
  const category =
    categoryTabs.find((tab) => categoryTabFragment(tab) === fragment) ?? "all";
  const [previousCategory, setPreviousCategory] = useState(category);
  const importCategory = category === "all" ? "unassigned" : category;
  const [importOverride, setImportOverride] = useState<boolean | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [roundFilter, setRoundFilter] = useState("");
  const [skillsetFilter, setSkillsetFilter] = useState("");
  const [authorFilter, setAuthorFilter] = useState("");
  const [sortBy, setSortBy] = useState<WorkbenchSort>("recent");
  const [text, setText] = useState("");
  const [preview, setPreview] = useState<CandidatePreview | null>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const [importRoundIds, setImportRoundIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [activeCandidateId, setActiveCandidateId] = useState<string | null>(
    null,
  );
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [draftsByCandidate, setDraftsByCandidate] = useState<
    Record<string, string>
  >({});
  const [bidPopoverAnchor, setBidPopoverAnchor] = useState<HTMLElement | null>(
    null,
  );
  const [bidPopoverState, setBidPopoverState] =
    useState<BidPreviewState | null>(null);
  const bidLookupCache = useRef(new Map<number, BidPreviewData>());
  const bidLookupGeneration = useRef(0);
  const pending = useRef(false);
  const listRefresh = useRef<HTMLButtonElement>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  if (previousCategory !== category) {
    setPreviousCategory(category);
    setImportOverride(null);
    setPreview(null);
    setSelected([]);
    setNotice("");
  }
  const base = `/api/admin/tournaments/${slug}/mappool-workbench`;
  const reload = async () => setData(await request<SelectionWorkspace>(base));
  const states: Record<string, string> = {
    ready: tr("Ready"),
    duplicate: tr("Duplicate"),
    invalid: tr("Invalid BID"),
    failed: tr("Lookup failed"),
  };

  const categoryCandidates = data.candidates.filter(
    (c) => category === "all" || c.category === category,
  );
  const importerOpen =
    writable &&
    (importOverride ?? (categoryCandidates.length === 0 || Boolean(preview)));
  const capacityPct = Math.min(
    100,
    Math.round((data.candidates.length / Math.max(1, candidateLimit)) * 100),
  );

  const skillsetCounts = new Map<SkillsetTag, number>();
  const authorCounts = new Map<number, { name: string; count: number }>();
  for (const c of categoryCandidates) {
    for (const tag of c.skillsetTags ?? []) {
      skillsetCounts.set(tag, (skillsetCounts.get(tag) ?? 0) + 1);
    }
    const existing = authorCounts.get(c.authorId);
    if (existing) existing.count += 1;
    else authorCounts.set(c.authorId, { name: c.authorName, count: 1 });
  }
  const availableSkillsets = [...skillsetCounts.entries()].sort((a, b) =>
    skillsetLabels[a[0]].localeCompare(skillsetLabels[b[0]]),
  );
  const availableAuthors = [...authorCounts.entries()].sort((a, b) =>
    a[1].name.localeCompare(b[1].name),
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const activeRoundFilter =
    roundFilter &&
    roundFilter !== "__unassigned__" &&
    !data.rounds.some((r) => r.id === roundFilter)
      ? ""
      : roundFilter;
  const activeSkillsetFilter =
    skillsetFilter && !skillsetCounts.has(skillsetFilter as SkillsetTag)
      ? ""
      : skillsetFilter;
  const activeAuthorFilter =
    authorFilter && !authorCounts.has(Number(authorFilter)) ? "" : authorFilter;
  const hasActiveFilters = Boolean(
    normalizedQuery ||
    activeRoundFilter ||
    activeSkillsetFilter ||
    activeAuthorFilter,
  );

  function matchesFilters(
    c: SelectionWorkspace["candidates"][number],
  ): boolean {
    if (category !== "all" && c.category !== category) return false;
    if (normalizedQuery) {
      const haystack = [
        c.metadata.title,
        c.metadata.artist,
        c.metadata.difficulty,
        c.metadata.mapper,
        String(c.beatmapId),
        c.authorName,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(normalizedQuery)) return false;
    }
    if (activeRoundFilter === "__unassigned__") {
      if (c.roundIds.length > 0) return false;
    } else if (activeRoundFilter) {
      if (!c.roundIds.includes(activeRoundFilter)) return false;
    }
    if (activeSkillsetFilter) {
      if (!(c.skillsetTags ?? []).includes(activeSkillsetFilter as SkillsetTag))
        return false;
    }
    if (activeAuthorFilter) {
      if (c.authorId !== Number(activeAuthorFilter)) return false;
    }
    return true;
  }

  const stats = useMemo(
    () =>
      new Map(
        data.candidates.map((candidate) => {
          const difficulty = candidateDifficulties(candidate);
          const stars = Math.max(
            ...difficulty.variants.map(({ values }) => values.stars ?? -1),
          );
          return [
            candidate.id,
            { difficulty, stars: stars < 0 ? null : stars },
          ];
        }),
      ),
    [data.candidates],
  );

  const orderedCandidates = [...data.candidates].sort((a, b) => {
    if (category === "all" && a.category !== b.category)
      return (
        candidateCategories.indexOf(a.category) -
        candidateCategories.indexOf(b.category)
      );
    if (sortBy === "recent")
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    if (sortBy === "sr_desc")
      return (stats.get(b.id)?.stars ?? -1) - (stats.get(a.id)?.stars ?? -1);
    if (sortBy === "sr_asc")
      return (
        (stats.get(a.id)?.stars ?? Number.MAX_VALUE) -
        (stats.get(b.id)?.stars ?? Number.MAX_VALUE)
      );
    return b.commentCount - a.commentCount;
  });

  const visibleCandidates = orderedCandidates.filter(matchesFilters);
  const visibleCount = visibleCandidates.length;
  const groupStarts = new Map<CandidateCategory, string>();
  for (const candidate of visibleCandidates) {
    if (!groupStarts.has(candidate.category))
      groupStarts.set(candidate.category, candidate.id);
  }
  const categoryName = (value: CandidateCategory | "all") =>
    value === "all"
      ? tr("All mods")
      : value === "unassigned"
        ? tr("Unassigned")
        : value;

  const activeCandidate =
    visibleCandidates.find((c) => c.id === activeCandidateId) ??
    visibleCandidates[0] ??
    null;
  const showDrawer = drawerOpen && Boolean(activeCandidate);

  function openCandidateDiscussion(
    candidateId: string,
    { revealDrawer = false } = {},
  ) {
    setActiveCandidateId(candidateId);
    setDrawerOpen(true);
    if (!revealDrawer) return;
    requestAnimationFrame(() => {
      const drawer = document.getElementById(discussionId);
      if (drawer && getComputedStyle(drawer).position === "static") {
        drawer.focus({ preventScroll: true });
        drawer.scrollIntoView({ block: "start" });
      }
    });
  }

  function clearFilters() {
    setSearchQuery("");
    setRoundFilter("");
    setSkillsetFilter("");
    setAuthorFilter("");
  }

  const closeBidPopover = useCallback(() => {
    setBidPopoverAnchor(null);
    setBidPopoverState(null);
  }, []);

  const handleSelectBid = useCallback(
    async (beatmapId: number, anchor: HTMLButtonElement) => {
      setBidPopoverAnchor(anchor);

      const localCandidate = data.candidates.find(
        (c) => c.beatmapId === beatmapId,
      );
      if (localCandidate) {
        const roundNames = data.rounds
          .filter((r) => localCandidate.roundIds.includes(r.id))
          .map((r) => r.name);
        setBidPopoverState({
          status: "ready",
          data: {
            beatmapId,
            metadata: localCandidate.metadata,
            context: {
              kind: "workbench",
              candidateId: localCandidate.id,
              category: localCandidate.category,
              roundNames,
            },
          },
        });
        return;
      }

      const officialEntry = officialPools?.entries.find(
        (entry) => entry.beatmapId === beatmapId,
      );
      if (officialEntry) {
        setBidPopoverState({
          status: "ready",
          data: {
            beatmapId,
            metadata: officialEntry.metadata,
            context: {
              kind: "official",
              slotLabel: slotLabel(
                officialEntry.category,
                officialEntry.position,
              ),
            },
          },
        });
        return;
      }

      const cached = bidLookupCache.current.get(beatmapId);
      if (cached) {
        setBidPopoverState({ status: "ready", data: cached });
        return;
      }

      if (!writable) {
        setBidPopoverState({
          status: "error",
          beatmapId,
          message: tr(
            "This beatmap is not in the workbench, and live lookup is unavailable in read-only mode.",
          ),
        });
        return;
      }

      const generation = ++bidLookupGeneration.current;
      setBidPopoverState({ status: "loading", beatmapId });
      try {
        const result = await request<CandidatePreview>(base, {
          action: "preview",
          category: importCategory,
          text: String(beatmapId),
        });
        if (generation !== bidLookupGeneration.current) return;
        const row = result.rows[0];
        if (row?.snapshot) {
          const resolved: BidPreviewData = {
            beatmapId: row.snapshot.beatmapId,
            metadata: row.snapshot.metadata,
            context: { kind: "external" },
          };
          bidLookupCache.current.set(beatmapId, resolved);
          setBidPopoverState({ status: "ready", data: resolved });
        } else {
          setBidPopoverState({
            status: "error",
            beatmapId,
            message: row?.error
              ? tr(row.error)
              : tr("Could not load beatmap metadata from osu! at this time."),
          });
        }
      } catch (e) {
        if (generation !== bidLookupGeneration.current) return;
        setBidPopoverState({
          status: "error",
          beatmapId,
          message:
            e instanceof Error
              ? tr(e.message)
              : tr("Could not load beatmap metadata from osu! at this time."),
        });
      }
    },
    [
      base,
      importCategory,
      data.candidates,
      data.rounds,
      officialPools,
      tr,
      writable,
    ],
  );

  function jumpToCandidate(candidateId: string) {
    const target = data.candidates.find((c) => c.id === candidateId);
    if (!target) return;
    closeBidPopover();
    if (category !== "all" && category !== target.category)
      selectFragment(categoryTabFragment(target.category));
    clearFilters();
    setActiveCandidateId(target.id);
    setDrawerOpen(true);
    setHighlightedId(target.id);
    requestAnimationFrame(() => {
      document
        .getElementById(`candidate-row-${target.id}`)
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
    window.setTimeout(() => {
      setHighlightedId((current) => (current === target.id ? null : current));
    }, 1800);
  }

  function fillImporterWithBid(beatmapId: number) {
    closeBidPopover();
    setImportOverride(true);
    setPreview(null);
    setText((current) => {
      const trimmed = current.trim();
      return trimmed ? `${trimmed}\n${beatmapId}` : String(beatmapId);
    });
  }

  function stepActiveCandidate(delta: -1 | 1) {
    if (!visibleCandidates.length || !activeCandidate) return;
    const index = visibleCandidates.findIndex(
      (c) => c.id === activeCandidate.id,
    );
    const next =
      visibleCandidates[
        (index + delta + visibleCandidates.length) % visibleCandidates.length
      ];
    if (next) setActiveCandidateId(next.id);
  }

  const importCategoryLabel =
    importCategory === "unassigned" ? tr("Unassigned") : importCategory;

  return (
    <div className={`mappool-selection-workbench ${styles.workbench}`}>
      <section className={styles.commandCard}>
        <div className={styles.commandTop}>
          <div className={styles.commandIntro}>
            <div className={styles.commandMeta}>
              <span className={styles.privateBadge}>
                {tr("Internal workspace")}
              </span>
              <span className={styles.capacityMeter}>
                <span>
                  {tr("{count} / {limit} maps", {
                    count: data.candidates.length,
                    limit: candidateLimit,
                  })}
                </span>
                <span className={styles.capacityTrack} aria-hidden="true">
                  <span style={{ width: `${capacityPct}%` }} />
                </span>
              </span>
            </div>
            <p className={`muted small ${styles.introCopy}`}>
              {tr(
                "Collect candidate maps and discuss test feedback. Candidates and comments remain private to authorized staff.",
              )}
            </p>
          </div>
          <div className={styles.commandActions}>
            <CandidateHistory slug={slug} />
            {writable && (
              <button
                type="button"
                className={importerOpen ? "secondary" : "primary"}
                aria-expanded={importerOpen}
                aria-controls="candidate-import-panel"
                onClick={() => setImportOverride(!importerOpen)}
              >
                {importerOpen
                  ? tr("Hide importer")
                  : `+ ${tr("Add candidate maps")}`}
              </button>
            )}
          </div>
        </div>
        {!writable && (
          <div className={styles.commandNotice}>
            <p className="notice">
              {data.archived
                ? tr(
                    "Historical archives are read-only in the selection workbench.",
                  )
                : tr("This workbench is read-only.")}
            </p>
          </div>
        )}
        {writable && (
          <section
            id="candidate-import-panel"
            className={styles.importer}
            aria-labelledby="candidate-import-heading"
            hidden={!importerOpen}
          >
            <div className={styles.importerHeader}>
              <h2 id="candidate-import-heading">
                <span>{tr("Add candidate maps")}</span>
                <span
                  className={styles.targetCategoryBadge}
                  data-category={importCategory}
                >
                  {importCategoryLabel}
                </span>
              </h2>
            </div>
            <form
              className={styles.importerForm}
              onSubmit={async (event) => {
                event.preventDefault();
                if (pending.current) return;
                pending.current = true;
                setBusy(true);
                setError("");
                setNotice("");
                setPreview(null);
                try {
                  const result = await request<CandidatePreview>(base, {
                    action: "preview",
                    category: importCategory,
                    text,
                  });
                  setPreview(result);
                  setSelected(
                    result.rows
                      .filter((r) => r.status === "ready")
                      .map((r) => r.line),
                  );
                } catch (e) {
                  setError((e as Error).message);
                } finally {
                  pending.current = false;
                  setBusy(false);
                }
              }}
            >
              <div className={styles.importerInputCol}>
                <label className="field">
                  <span>{tr("Beatmap IDs or difficulty URLs")}</span>
                  <textarea
                    rows={4}
                    required
                    maxLength={16000}
                    value={text}
                    disabled={busy}
                    onChange={(e) => {
                      setText(e.target.value);
                      setPreview(null);
                    }}
                    placeholder={"4184799\nhttps://osu.ppy.sh/beatmaps/75"}
                    aria-describedby="candidate-input-help"
                  />
                </label>
                <p className="small muted" id="candidate-input-help">
                  {tr(
                    "One BID or official difficulty URL per line, up to 50 maps. Blank lines are ignored; set-only URLs are not supported.",
                  )}
                </p>
              </div>
              <div className={styles.importerSideCol}>
                <RoundChoices
                  rounds={data.rounds}
                  value={importRoundIds}
                  onChange={setImportRoundIds}
                  disabled={busy}
                />
                <div className={styles.importerSubmitRow}>
                  <button className="primary" disabled={busy || !text.trim()}>
                    {tr("Preview candidates")}
                  </button>
                </div>
              </div>
            </form>
            {preview && (
              <div className={styles.preview}>
                <div className={styles.previewHeading}>
                  <h3>{tr("Candidate preview")}</h3>
                  <button
                    type="button"
                    className="primary"
                    disabled={busy || !selected.length}
                    onClick={async () => {
                      if (pending.current) return;
                      pending.current = true;
                      setBusy(true);
                      setError("");
                      const chosen = preview.rows.filter(
                        (r) =>
                          selected.includes(r.line) &&
                          r.status === "ready" &&
                          r.snapshot,
                      );
                      try {
                        const result = await request<{
                          added: number;
                          skipped: number;
                        }>(base, {
                          action: "add",
                          roundIds: importRoundIds,
                          category: importCategory,
                          rows: chosen.map((r) => ({
                            beatmapId: r.beatmapId,
                            fingerprint: r.snapshot!.fingerprint,
                          })),
                        });
                        setNotice(
                          tr(
                            "Added {count} maps; skipped {skipped} existing maps.",
                            { count: result.added, skipped: result.skipped },
                          ),
                        );
                        const done = new Set(chosen.map((r) => r.line));
                        const remainingText = preview.rows
                          .filter(
                            (r) =>
                              !done.has(r.line) && r.status !== "duplicate",
                          )
                          .map((r) => r.input)
                          .join("\n");
                        setText(remainingText);
                        setPreview(null);
                        setSelected([]);
                        setImportOverride(Boolean(remainingText.trim()));
                        await reload();
                      } catch (e) {
                        setError((e as Error).message);
                      } finally {
                        pending.current = false;
                        setBusy(false);
                      }
                    }}
                  >
                    {tr("Add selected candidates ({count})", {
                      count: selected.length,
                    })}
                  </button>
                </div>
                <ul className={styles.previewList}>
                  {preview.rows.map((r) => (
                    <li key={r.line} data-status={r.status}>
                      <label className={styles.choice}>
                        <input
                          type="checkbox"
                          aria-label={tr("Include row {count}", {
                            count: r.line,
                          })}
                          checked={selected.includes(r.line)}
                          disabled={busy || r.status !== "ready"}
                          onChange={(e) =>
                            setSelected((old) =>
                              e.target.checked
                                ? [...old, r.line]
                                : old.filter((n) => n !== r.line),
                            )
                          }
                        />
                        <span className="small">
                          {tr("Row {count}", { count: r.line })} ·{" "}
                          <span
                            className={styles.statusPill}
                            data-status={r.status}
                          >
                            {states[r.status]}
                          </span>{" "}
                          · {r.input}
                        </span>
                      </label>
                      {r.snapshot && (
                        <div className={styles.previewMap}>
                          <MapIdentity
                            id={r.snapshot.beatmapId}
                            metadata={r.snapshot.metadata}
                          />
                          <Parameters m={r.snapshot.metadata} />
                        </div>
                      )}
                      {r.error && <p className="small error">{tr(r.error)}</p>}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}
      </section>

      {busy && <p role="status">{tr("Working…")}</p>}
      {notice && (
        <p role="status" className={styles.statusNotice}>
          {notice}
        </p>
      )}
      {error && (
        <p className="error" role="alert">
          {tr(error)}
        </p>
      )}

      <div className={styles.workbenchSplit} data-drawer-open={showDrawer}>
        <section className={styles.workspaceFrame}>
          <div className={styles.modStrip}>
            <WorkspaceTabs
              id={categoryTabsId}
              label="Mod category"
              appearance="line"
              items={categoryTabs.map((value) => {
                const count =
                  value === "all"
                    ? data.candidates.length
                    : data.candidates.filter((c) => c.category === value)
                        .length;
                return {
                  value,
                  label: `${categoryName(value)} (${count})`,
                  literal: true,
                  empty: count === 0,
                };
              })}
              value={category}
              onChange={(next) => {
                if (busy) return;
                selectFragment(categoryTabFragment(next));
              }}
            />
            <div className={styles.listHeading}>
              <h2 id="candidate-list-heading">
                {tr("Candidate maps ({count})", {
                  count: categoryCandidates.length,
                })}
              </h2>
              {visibleCount > 0 && (
                <button
                  type="button"
                  className={`secondary ${styles.drawerToggleBtn}`}
                  aria-pressed={showDrawer}
                  onClick={() => setDrawerOpen((open) => !open)}
                >
                  {showDrawer ? tr("Hide comments") : tr("Show comments")}
                </button>
              )}
              <button
                ref={listRefresh}
                type="button"
                className="secondary mappool-icon-action"
                aria-label={tr("Refresh list")}
                title={tr("Refresh list")}
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setError("");
                  try {
                    await reload();
                  } catch (e) {
                    setError((e as Error).message);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <MappoolActionIcon kind="refresh" />
              </button>
            </div>
          </div>

          <div
            role="tabpanel"
            id={`${categoryTabsId}-panel`}
            aria-labelledby={`${categoryTabsId}-${category}`}
            className={styles.panelBody}
          >
            {categoryCandidates.length > 0 && (
              <div
                className={styles.filterBar}
                role="region"
                aria-label={tr("Filter and sort")}
              >
                <input
                  type="search"
                  className={styles.filterSearch}
                  aria-label={tr("Search title, artist, mapper, BID…")}
                  placeholder={tr("Search title, artist, mapper, BID…")}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
                <select
                  className={styles.filterSelect}
                  aria-label={tr("Filter by round")}
                  value={activeRoundFilter}
                  onChange={(e) => setRoundFilter(e.target.value)}
                >
                  <option value="">{tr("All rounds")}</option>
                  <option value="__unassigned__">{tr("Unassigned")}</option>
                  {data.rounds.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
                <select
                  className={styles.filterSelect}
                  aria-label={tr("Filter by skillset")}
                  value={activeSkillsetFilter}
                  disabled={availableSkillsets.length === 0}
                  onChange={(e) => setSkillsetFilter(e.target.value)}
                >
                  <option value="">{tr("All skillset tags")}</option>
                  {availableSkillsets.map(([tag, count]) => (
                    <option key={tag} value={tag}>
                      {skillsetLabels[tag]} ({count})
                    </option>
                  ))}
                </select>
                <select
                  className={styles.filterSelect}
                  aria-label={tr("Filter by contributor")}
                  value={activeAuthorFilter}
                  disabled={availableAuthors.length === 0}
                  onChange={(e) => setAuthorFilter(e.target.value)}
                >
                  <option value="">{tr("All contributors")}</option>
                  {availableAuthors.map(([authorId, info]) => (
                    <option key={authorId} value={String(authorId)}>
                      {info.name} ({info.count})
                    </option>
                  ))}
                </select>
                <select
                  className={styles.filterSelect}
                  aria-label={tr("Sort candidates")}
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as WorkbenchSort)}
                >
                  <option value="recent">{tr("Newest first")}</option>
                  <option value="sr_desc">{tr("Stars: high to low")}</option>
                  <option value="sr_asc">{tr("Stars: low to high")}</option>
                  <option value="comments_desc">{tr("Most comments")}</option>
                </select>
                {hasActiveFilters && (
                  <div className={styles.filterMeta}>
                    <span className="small muted">
                      {tr("Showing {shown} of {total}", {
                        shown: visibleCount,
                        total: categoryCandidates.length,
                      })}
                    </span>
                    <button
                      type="button"
                      className={`secondary ${styles.filterClearBtn}`}
                      onClick={clearFilters}
                    >
                      {tr("Clear filters")}
                    </button>
                  </div>
                )}
              </div>
            )}

            <section
              aria-labelledby="candidate-list-heading"
              className={styles.listCanvas}
            >
              <div className={styles.listSubbar}>
                <p className={`small muted ${styles.limitNote}`}>
                  {tr(
                    "Up to {count} candidates per edition. Adding candidates does not change or publish an official pool.",
                    { count: candidateLimit },
                  )}
                </p>
              </div>

              {category === "all" && groupStarts.size > 1 && (
                <nav
                  className={styles.modAnchors}
                  aria-label={tr("Jump to Mod")}
                >
                  <span aria-hidden="true">{tr("Jump to Mod")}</span>
                  {[...groupStarts.keys()].map((mod) => (
                    <a key={mod} href={`#${categoryAnchor(mod)}`}>
                      {categoryName(mod)}
                    </a>
                  ))}
                </nav>
              )}

              {visibleCount > 0 && (
                <div className={styles.colHeader} aria-hidden="true">
                  <span>{tr("Beatmap · Rounds · Skillset")}</span>
                  <span className={styles.colRight}>{tr("Beatmap stats")}</span>
                  <span className={styles.colRight}>
                    {tr("Comments & actions")}
                  </span>
                </div>
              )}

              {categoryCandidates.length === 0 && (
                <p className={`empty ${styles.emptyState}`}>
                  {tr("No candidate maps yet.")}
                </p>
              )}
              {categoryCandidates.length > 0 && visibleCount === 0 && (
                <div className={styles.emptyState}>
                  <p className="muted">
                    {tr("No candidate maps match the current filters.")}
                  </p>
                  <button
                    type="button"
                    className="secondary"
                    onClick={clearFilters}
                  >
                    {tr("Clear filters")}
                  </button>
                </div>
              )}

              <ul className={styles.candidates}>
                {orderedCandidates.flatMap((c) => {
                  const isVisible = matchesFilters(c);
                  const isSelected = showDrawer && activeCandidate?.id === c.id;
                  const assignedRounds = data.rounds.filter((round) =>
                    c.roundIds.includes(round.id),
                  );
                  const row = (
                    <li key={c.id} hidden={!isVisible}>
                      <article
                        id={`candidate-row-${c.id}`}
                        className={styles.denseRow}
                        data-category={c.category}
                        data-selected={isSelected || undefined}
                        data-highlighted={highlightedId === c.id || undefined}
                        aria-label={`BID ${c.beatmapId}`}
                        onClick={(event) => {
                          const { currentTarget, target } = event;
                          if (
                            event.defaultPrevented ||
                            !(target instanceof Element) ||
                            !currentTarget.contains(target) ||
                            target.closest(
                              "a, button, input, select, textarea, label, summary, dialog, [contenteditable]",
                            )
                          )
                            return;
                          const selection = window.getSelection();
                          if (
                            selection?.anchorNode &&
                            !selection.isCollapsed &&
                            currentTarget.contains(selection.anchorNode)
                          )
                            return;
                          openCandidateDiscussion(c.id);
                        }}
                      >
                        <div className={styles.denseCover}>
                          <BeatmapCover setId={c.metadata.setId} compact />
                        </div>

                        <div className={styles.denseLine1}>
                          {writable ? (
                            <span className={styles.modSelectWrap}>
                              <select
                                aria-label={tr("Mod category")}
                                className={styles.modSelector}
                                data-select-compact=""
                                value={c.category}
                                disabled={busy}
                                onChange={async (event) => {
                                  setBusy(true);
                                  setError("");
                                  try {
                                    await request(base, {
                                      action: "classify",
                                      candidateId: c.id,
                                      category: event.target.value,
                                      expectedCategory: c.category,
                                    });
                                    await reload();
                                  } catch (e) {
                                    setError((e as Error).message);
                                  } finally {
                                    setBusy(false);
                                  }
                                }}
                              >
                                {candidateCategories.map((value) => (
                                  <option key={value} value={value}>
                                    {value === "unassigned"
                                      ? tr("Unassigned")
                                      : value}
                                  </option>
                                ))}
                              </select>
                              <svg
                                className={styles.modCaret}
                                viewBox="0 0 12 12"
                                aria-hidden="true"
                                focusable="false"
                              >
                                <path
                                  d="m3 4.5 3 3 3-3"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="1.5"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                />
                              </svg>
                            </span>
                          ) : (
                            <span className={styles.modStaticPill}>
                              {c.category === "unassigned"
                                ? tr("Unassigned")
                                : c.category}
                            </span>
                          )}
                          <BidCopyButton beatmapId={c.beatmapId} />
                          <a
                            className={styles.denseIdentity}
                            href={`https://osu.ppy.sh/beatmaps/${c.beatmapId}`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            <span className={styles.denseIdentityTrack}>
                              {c.metadata.artist && (
                                <span className={styles.denseTitleArtist}>
                                  {c.metadata.artist} –{" "}
                                </span>
                              )}
                              <strong>
                                {c.metadata.title ?? `BID ${c.beatmapId}`}
                              </strong>
                              {c.metadata.difficulty && (
                                <span className={styles.denseDiff}>
                                  {" "}
                                  [{c.metadata.difficulty}]
                                </span>
                              )}
                              {c.metadata.mapper && (
                                <span className={styles.denseMapper}>
                                  {" · "}
                                  {c.metadata.mapper}
                                </span>
                              )}
                            </span>
                          </a>
                        </div>

                        <div className={styles.denseInfo}>
                          <div className={styles.denseLine2}>
                            <div className={styles.assignedRounds}>
                              {assignedRounds.length > 0 ? (
                                assignedRounds.map((round) => (
                                  <span
                                    key={round.id}
                                    className={styles.assignedRound}
                                  >
                                    {round.name}
                                  </span>
                                ))
                              ) : (
                                <span>{tr("Unassigned")}</span>
                              )}
                            </div>
                            <CandidateSkillsets
                              key={`${c.id}:${writable}`}
                              candidateId={c.id}
                              title={c.metadata.title ?? `BID ${c.beatmapId}`}
                              tags={c.skillsetTags ?? []}
                              version={c.skillsetVersion}
                              url={base}
                              writable={writable}
                              inline
                              onChange={reload}
                            />
                          </div>

                          <div className={styles.denseMetaLine}>
                            <span>
                              {tr("Added by")}{" "}
                              <a
                                className="text-link"
                                href={`https://osu.ppy.sh/users/${c.authorId}`}
                              >
                                <strong>{c.authorName}</strong>
                              </a>
                            </span>
                            <Stamp value={c.createdAt} />
                          </div>
                        </div>

                        <div className={styles.denseStats}>
                          <CandidateStats
                            difficulty={stats.get(c.id)!.difficulty}
                          />
                        </div>

                        <div className={styles.denseActions}>
                          <button
                            type="button"
                            className={`secondary ${styles.commentTrigger}`}
                            aria-pressed={isSelected}
                            onClick={() =>
                              openCandidateDiscussion(c.id, {
                                revealDrawer: true,
                              })
                            }
                          >
                            {tr("Comments ({count})", {
                              count: c.commentCount,
                            })}
                          </button>

                          <div className={styles.denseActionIcons}>
                            <BeatmapActions
                              beatmapId={c.beatmapId}
                              setId={c.metadata.setId}
                              searchTitle={c.metadata.title}
                              compact
                              showWeb={false}
                            />
                            <CandidateHistory slug={slug} candidate={c} />
                            {writable && (
                              <CandidateRounds
                                candidate={c}
                                rounds={data.rounds}
                                writable={writable}
                                base={base}
                                onChange={reload}
                              />
                            )}
                            {officialPools && (
                              <PromoteCandidate
                                slug={slug}
                                candidate={c}
                                initialPools={officialPools}
                              />
                            )}
                            {writable &&
                              (c.authorId === viewerId || officialPools) && (
                                <ConfirmMutation
                                  label={tr("Delete candidate")}
                                  title={tr("Delete candidate")}
                                  description={tr(
                                    "This will remove the candidate and its comments from the workbench.",
                                  )}
                                  className={`secondary ${styles.iconButton} ${styles.deleteButton}`}
                                  icon={<MappoolActionIcon kind="remove" />}
                                  disabled={busy}
                                  url={base}
                                  payload={{
                                    action: "delete",
                                    confirmed: true,
                                    candidateId: c.id,
                                    expectedCategory: c.category,
                                    expectedCommentCount: c.commentCount,
                                  }}
                                  onSuccess={() => {
                                    setData((current) => ({
                                      ...current,
                                      candidates: current.candidates.filter(
                                        (candidate) => candidate.id !== c.id,
                                      ),
                                    }));
                                    setNotice(tr("Candidate deleted."));
                                    requestAnimationFrame(() =>
                                      listRefresh.current?.focus(),
                                    );
                                  }}
                                >
                                  <p>
                                    {c.metadata.title} · {tr("BID")}{" "}
                                    {c.beatmapId}
                                  </p>
                                </ConfirmMutation>
                              )}
                          </div>
                        </div>
                      </article>
                    </li>
                  );
                  if (
                    category !== "all" ||
                    groupStarts.get(c.category) !== c.id
                  )
                    return row;
                  return [
                    <li key={c.category} className={styles.modHeading}>
                      <h3 id={categoryAnchor(c.category)} tabIndex={-1}>
                        {categoryName(c.category)}
                      </h3>
                    </li>,
                    row,
                  ];
                })}
              </ul>
            </section>
          </div>
        </section>

        {showDrawer && activeCandidate && (
          <DiscussionDrawer
            key={activeCandidate.id}
            id={discussionId}
            slug={slug}
            candidate={activeCandidate}
            difficulty={stats.get(activeCandidate.id)!.difficulty}
            writable={writable}
            viewerId={viewerId}
            draft={draftsByCandidate[activeCandidate.id] ?? ""}
            onDraftChange={(value) =>
              setDraftsByCandidate((prev) => ({
                ...prev,
                [activeCandidate.id]: value,
              }))
            }
            onChange={reload}
            onStep={stepActiveCandidate}
            canStep={visibleCandidates.length > 1}
            onClose={() => setDrawerOpen(false)}
            onSelectBid={handleSelectBid}
          />
        )}
      </div>

      <BidPreviewPopover
        anchor={bidPopoverAnchor}
        state={bidPopoverState}
        writable={writable}
        onClose={closeBidPopover}
        onJumpToCandidate={jumpToCandidate}
        onFillImporter={fillImporterWithBid}
      />
    </div>
  );
}

function PromoteCandidate({
  slug,
  candidate,
  initialPools,
}: {
  slug: string;
  candidate: SelectionWorkspace["candidates"][number];
  initialPools: MappoolWorkspace;
}) {
  const tr = useAppTranslations();
  const pickerId = useId();
  const picker = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const refreshing = useRef(false);
  const [open, setOpen] = useState(false);
  const [data, setData] = useState(initialPools);
  const [roundId, setRoundId] = useState("");
  const [poolId, setPoolId] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const endpoint = `/api/admin/tournaments/${slug}/mappools`;
  const pool = data.pools.find((p) => p.id === poolId && p.roundId === roundId);
  const available = data.pools.filter(
    (p) => p.roundId === roundId && !p.lockedAt && !p.selectionLockedAt,
  );
  useEffect(() => {
    if (!open) return;
    function position() {
      const panel = picker.current;
      const button = trigger.current;
      if (!panel || !button || !panel.matches(":popover-open")) return;
      const rect = button.getBoundingClientRect();
      const width = window.innerWidth;
      const height = window.innerHeight;
      panel.style.width = `${Math.min(520, width - 24)}px`;
      panel.style.left = `${Math.max(12, Math.min(rect.right - panel.offsetWidth, width - panel.offsetWidth - 12))}px`;
      const below = height - rect.bottom - 12;
      const above = rect.top - 12;
      const opensBelow =
        below >= Math.min(panel.scrollHeight, 640) || below >= above;
      panel.style.maxHeight = `${Math.max(0, Math.min(640, height - 24, opensBelow ? below : above))}px`;
      const top = opensBelow
        ? rect.bottom + 4
        : rect.top - panel.offsetHeight - 4;
      panel.style.top = `${Math.max(12, Math.min(top, height - panel.offsetHeight - 12))}px`;
    }
    position();
    const observer = new ResizeObserver(position);
    if (picker.current) observer.observe(picker.current);
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position);
    };
  }, [open]);
  useEffect(() => {
    if (!open) return;
    if (saved || busy) closeButton.current?.focus({ preventScroll: true });
    else
      picker.current
        ?.querySelector<HTMLSelectElement>("select")
        ?.focus({ preventScroll: true });
  }, [open, busy, saved]);
  function close() {
    picker.current?.hidePopover();
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }
  async function refresh() {
    if (refreshing.current) return;
    refreshing.current = true;
    setBusy(true);
    setError("");
    try {
      const next = await request<MappoolWorkspace>(endpoint);
      setData(next);
      if (!next.rounds.some((r) => r.id === roundId)) {
        setRoundId("");
        setPoolId("");
      } else if (
        !next.pools.some(
          (p) =>
            p.id === poolId &&
            p.roundId === roundId &&
            !p.lockedAt &&
            !p.selectionLockedAt,
        )
      )
        setPoolId("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      refreshing.current = false;
      setBusy(false);
    }
  }
  return (
    <div className={styles.promotion}>
      <button
        ref={trigger}
        type="button"
        className={`secondary ${styles.iconButton} ${styles.promoteButton}`}
        aria-label={tr("Add to official pool")}
        title={tr("Add to official pool")}
        popoverTarget={pickerId}
        aria-haspopup="dialog"
        aria-controls={pickerId}
        aria-expanded={open}
        onClick={() => {
          if (picker.current?.matches(":popover-open")) return;
          setSaved(false);
          void refresh();
        }}
      >
        <WorkbenchActionIcon kind="pool" />
      </button>
      <div
        ref={picker}
        id={pickerId}
        popover="auto"
        role="dialog"
        aria-labelledby={`${pickerId}-title`}
        className={styles.promotionPopover}
        onToggle={(event) =>
          setOpen(event.currentTarget.matches(":popover-open"))
        }
      >
        {open && (
          <>
            <div className={styles.promotionHeading}>
              <h3 id={`${pickerId}-title`}>{tr("Add to official pool")}</h3>
              <button
                ref={closeButton}
                type="button"
                className="secondary"
                onClick={close}
              >
                {tr("Close")}
              </button>
            </div>
            <div className={styles.promotionContent} aria-busy={busy}>
              {saved && (
                <p role="status">
                  {tr("Candidate added to the official pool.")}
                </p>
              )}
              <div className={styles.promotionForm}>
                <label className="field">
                  <span>{tr("Target round")}</span>
                  <select
                    value={roundId}
                    disabled={busy}
                    onChange={(event) => {
                      setRoundId(event.target.value);
                      setPoolId("");
                      setSaved(false);
                    }}
                  >
                    <option value="">{tr("Choose a round")}</option>
                    {data.rounds.map((round) => (
                      <option key={round.id} value={round.id}>
                        {round.name} · {tr(competitionStageLabel(round.stage))}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>{tr("Target pool")}</span>
                  <select
                    value={poolId}
                    disabled={busy || !roundId}
                    onChange={(event) => {
                      setPoolId(event.target.value);
                      setSaved(false);
                    }}
                  >
                    <option value="">{tr("Choose a pool")}</option>
                    {available.map((p) => (
                      <option key={p.id} value={p.id}>
                        {data.rounds.find((r) => r.id === p.roundId)?.name} ·{" "}
                        {p.name}
                        {p.publishedAt ? ` · ${tr("Published")}` : ""}
                      </option>
                    ))}
                  </select>
                </label>
                {(roundId || !data.rounds.length) && !available.length && (
                  <p className="muted small">
                    {tr(
                      "No editable pools. Create a pool in mappool management first.",
                    )}
                  </p>
                )}
                <button
                  type="button"
                  className="secondary"
                  disabled={busy}
                  onClick={() => void refresh()}
                >
                  {tr("Refresh list")}
                </button>
                {error && (
                  <p role="alert" className="error">
                    {tr(error)}
                  </p>
                )}
                {!busy &&
                  !error &&
                  !saved &&
                  pool &&
                  !pool.lockedAt &&
                  !pool.selectionLockedAt && (
                    <>
                      {pool.publishedAt && (
                        <p className="notice">
                          {tr(
                            "This pool is public. Added maps will be visible immediately.",
                          )}
                        </p>
                      )}
                      <EntryForm
                        key={`${pool.id}-${pool.version}-${candidate.category}`}
                        change={{ url: endpoint }}
                        pool={pool}
                        category={
                          candidate.category === "unassigned"
                            ? "NM"
                            : candidate.category
                        }
                        candidateBeatmapId={candidate.beatmapId}
                        entries={data.entries.filter(
                          (e) => e.poolId === pool.id,
                        )}
                        onSuccess={() => {
                          setSaved(true);
                          void refresh();
                        }}
                      />
                    </>
                  )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
