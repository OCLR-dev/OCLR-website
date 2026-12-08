"use client";
import { Avatar } from "./avatar";
import { LoadingRegion } from "./loading-region";
import { Spinner } from "./spinner";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import Link from "next/link";
import { useAppTranslations } from "@/i18n/shared";
import { reviewRatingVars } from "@/lib/beatmap-star-color";
import { copyTextToClipboard } from "@/lib/clipboard";
import type { PostLiruGalleryMessageInput } from "@/lib/liru-gallery-message-write-contract";
import type { LiruGalleryMessage as Message } from "@/lib/player-message-model";
import type {
  DeletePlayerMessageInput,
  EditPlayerMessageInput,
} from "@/lib/player-message-write-contract";

export type SignedMessage = Message & { rating?: number };
type MessageChange = (rows: SignedMessage[]) => SignedMessage[];

const recentMessageLimit = 20;

function limitHistory(rows: SignedMessage[], showAll: boolean) {
  return showAll ? rows : rows.slice(0, recentMessageLimit);
}

export function PlayerMessageObserver({
  edition,
  playerId,
  enabled,
  alreadyLoaded,
  onLoaded,
  className,
  children,
}: {
  edition: string;
  playerId: number;
  enabled: boolean;
  alreadyLoaded: boolean;
  onLoaded: (playerId: number, rows: SignedMessage[]) => void;
  className?: string;
  children: ReactNode;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const onLoadedRef = useRef(onLoaded);
  useEffect(() => {
    onLoadedRef.current = onLoaded;
  }, [onLoaded]);

  useEffect(() => {
    if (!enabled || alreadyLoaded) return;
    const node = hostRef.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const controller = new AbortController();
    const endpoint = `/api/tournaments/${encodeURIComponent(edition)}/players/${playerId}/messages`;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        void fetch(endpoint, { signal: controller.signal })
          .then((response) => (response.ok ? response.json() : null))
          .then((rows: SignedMessage[] | null) => {
            if (!controller.signal.aborted && Array.isArray(rows)) {
              onLoadedRef.current(playerId, rows);
            }
          })
          .catch(() => {});
      },
      { rootMargin: "200px" },
    );
    observer.observe(node);
    return () => {
      observer.disconnect();
      controller.abort();
    };
  }, [edition, playerId, enabled, alreadyLoaded]);

  return (
    <div ref={hostRef} className={className}>
      {children}
    </div>
  );
}

export function PlayerMessageBoard({
  edition,
  playerId,
  name,
  signedIn,
  viewerId,
  showAll = false,
  pinnedComposer = false,
  headerSlot,
  initialMessages,
  onMessagesChange,
}: {
  edition: string;
  playerId: number;
  name: string;
  signedIn: boolean;
  viewerId?: number;
  showAll?: boolean;
  pinnedComposer?: boolean;
  headerSlot?: ReactNode;
  initialMessages?: SignedMessage[];
  onMessagesChange?: (rows: SignedMessage[]) => void;
}) {
  return (
    <SignedMessageBoard
      endpoint={`/api/tournaments/${edition}/players/${playerId}/messages`}
      name={name}
      signedIn={signedIn}
      viewerId={viewerId}
      showAll={showAll}
      pinnedComposer={pinnedComposer}
      headerSlot={headerSlot}
      allowReplies={false}
      initialMessages={initialMessages}
      onMessagesChange={onMessagesChange}
    />
  );
}

function ReviewSkeleton({ label }: { label: string }) {
  return (
    <div className="event-review-skeleton" role="status" aria-label={label}>
      {[0, 1, 2].map((row) => (
        <div
          key={row}
          className="event-review-skeleton-card"
          aria-hidden="true"
        >
          <span className="event-review-skeleton-avatar" />
          <span className="event-review-skeleton-copy">
            <span className="event-review-skeleton-meta">
              <span className="event-review-skeleton-name" />
              <span className="event-review-skeleton-stars" />
            </span>
            <span className="event-review-skeleton-line" />
            <span className="event-review-skeleton-line is-short" />
          </span>
        </div>
      ))}
    </div>
  );
}

function ReviewScore({ rating }: { rating: number }) {
  return (
    <>
      <span className="map-review-score-value" aria-hidden="true">
        {"★ "}
        {rating}
        {" / 5"}
      </span>
      <span className="map-review-score" aria-hidden="true">
        <span className="map-review-score-stars">
          {[1, 2, 3, 4, 5].map((star) => (
            <span key={star} style={{ opacity: star <= rating ? 1 : 0.2 }}>
              {"★"}
            </span>
          ))}
        </span>
      </span>
    </>
  );
}

export function SignedMessageBoard({
  endpoint,
  name,
  signedIn,
  viewerId,
  readOnly = false,
  showAll = false,
  pinnedComposer = false,
  splitLayout = false,
  headerSlot,
  allowReplies = true,
  collectionAuthorIds,
  review = false,
  autoFocusComposer = false,
  shareHref,
  initialMessages,
  onMessagesChange,
  onChange,
}: {
  endpoint: string;
  name: string;
  signedIn: boolean;
  viewerId?: number;
  readOnly?: boolean;
  showAll?: boolean;
  pinnedComposer?: boolean;
  /** Place the summary beside the review list and the composer beneath both. */
  splitLayout?: boolean;
  headerSlot?: ReactNode;
  allowReplies?: boolean;
  collectionAuthorIds?: number[];
  review?: boolean;
  /** Focus the new-review composer once reviews load and the input enables. */
  autoFocusComposer?: boolean;
  /** Public page that reopens this thread; copied by the share action. */
  shareHref?: string;
  initialMessages?: SignedMessage[];
  onMessagesChange?: (rows: SignedMessage[]) => void;
  onChange?: () => void;
}) {
  const tr = useAppTranslations();
  const id = useId();
  const [messages, setMessages] = useState<SignedMessage[]>(
    initialMessages ?? [],
  );
  const [currentId, setCurrentId] = useState<string | null>(
    initialMessages?.[0]?.id ?? null,
  );
  const [loaded, setLoaded] = useState(initialMessages !== undefined);
  const onMessagesChangeRef = useRef(onMessagesChange);
  useEffect(() => {
    onMessagesChangeRef.current = onMessagesChange;
  }, [onMessagesChange]);
  useEffect(() => {
    if (loaded) onMessagesChangeRef.current?.(messages);
  }, [loaded, messages]);
  const [text, setText] = useState("");
  const [editText, setEditText] = useState("");
  const [replyText, setReplyText] = useState("");
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<SignedMessage | null>(null);
  const [stars, setStars] = useState(0);
  const [recovery, setRecovery] = useState<{
    draft: string;
    latest: SignedMessage | null;
    rating?: number;
  } | null>(null);
  const [editConflict, setEditConflict] = useState(false);
  const [deleting, setDeleting] = useState<SignedMessage | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const pending = busy || reloading;
  useEffect(() => {
    if (!shareCopied) return;
    const timer = window.setTimeout(() => setShareCopied(false), 1600);
    return () => window.clearTimeout(timer);
  }, [shareCopied]);
  const region = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const autoFocusHandled = useRef(false);
  const requestId = useRef<string | null>(null);
  const replyRequestId = useRef<string | null>(null);
  const pendingRead = useRef<MessageChange[] | null>(null);
  const loadError = tr(
    "Messages could not be loaded. Please refresh to try again.",
  );
  const receive = useCallback((rows: SignedMessage[]) => {
    setMessages(rows);
    setCurrentId((previous) =>
      rows.some((m) => m.id === previous)
        ? previous
        : (rows[Math.floor(Math.random() * rows.length)]?.id ?? null),
    );
    setLoaded(true);
  }, []);
  const load = useCallback(
    async (signal?: AbortSignal): Promise<SignedMessage[] | null> => {
      // Keep confirmed writes made after this read started. A newer read
      // replaces the list of changes and supersedes this request.
      const changes: MessageChange[] = [];
      pendingRead.current = changes;
      try {
        const response = await fetch(endpoint, { signal });
        if (!response.ok) throw new Error();
        const rows: SignedMessage[] = await response.json();
        if (signal?.aborted || pendingRead.current !== changes) return null;
        const history = limitHistory(
          changes.reduce((list, change) => change(list), rows),
          showAll,
        );
        receive(history);
        return history;
      } catch {
        if (
          !signal?.aborted &&
          pendingRead.current === changes &&
          !changes.length
        )
          setError(loadError);
        return null;
      } finally {
        if (pendingRead.current === changes) pendingRead.current = null;
      }
    },
    [endpoint, receive, loadError, showAll],
  );
  useEffect(() => {
    const controller = new AbortController();
    const node = region.current;
    if (!node) return;
    // All identities render immediately; fetch messages only near the viewport.
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        void load(controller.signal);
      },
      { rootMargin: "200px" },
    );
    observer.observe(node);
    return () => {
      observer.disconnect();
      controller.abort();
    };
  }, [load, receive, loadError]);
  useEffect(() => {
    if (open) input.current?.focus();
  }, [open, editing]);
  const index = Math.max(
    0,
    messages.findIndex((m) => m.id === currentId),
  );
  const current = messages[index];
  const draft = editing ? editText : replyTo ? replyText : text;
  const drawerMode = showAll && pinnedComposer;
  const hasOwnReview =
    review &&
    viewerId !== undefined &&
    messages.some((message) => message.authorId === viewerId);
  const composing =
    open || (drawerMode && !review) || (review && !hasOwnReview);
  useEffect(() => {
    if (!autoFocusComposer || autoFocusHandled.current) return;
    if (!signedIn || (review && !loaded)) return;
    autoFocusHandled.current = true;
    if (hasOwnReview || editing || replyTo || deleting) return;
    const target = input.current;
    if (!target || target.disabled) return;
    target.focus({ preventScroll: true });
  }, [
    autoFocusComposer,
    signedIn,
    review,
    loaded,
    hasOwnReview,
    editing,
    replyTo,
    deleting,
  ]);
  function close(messageId = editing?.id ?? deleting?.id ?? replyTo) {
    setOpen(false);
    setEditing(null);
    setReplyTo(null);
    setEditConflict(false);
    setDeleting(null);
    setError("");
    requestAnimationFrame(() => {
      const row =
        showAll && messageId
          ? document.getElementById(`${id}-message-${messageId}`)
          : null;
      (row ?? trigger.current ?? (review ? input.current : null))?.focus();
    });
  }
  function applyConfirmedChange(change: MessageChange) {
    pendingRead.current?.push(change);
    setMessages((rows) => limitHistory(change(rows), showAll));
    setLoaded(true);
    onChange?.();
  }
  function showMessage(message: SignedMessage) {
    applyConfirmedChange((rows) => {
      if (rows.some((row) => row.id === message.id))
        return rows.map((row) => (row.id === message.id ? message : row));
      return [message, ...rows];
    });
    setCurrentId(message.id);
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending || editConflict || (review && (!loaded || !stars))) return;
    setBusy(true);
    setError("");
    const postId = replyTo ? replyRequestId : requestId;
    const payload = editing
      ? ({
          text: editText,
          version: editing.version,
        } satisfies EditPlayerMessageInput)
      : ({
          text: draft,
          requestId: (postId.current ??= crypto.randomUUID()),
          ...(replyTo ? { parentId: replyTo } : {}),
        } satisfies PostLiruGalleryMessageInput);
    try {
      const response = await fetch(
        editing ? `${endpoint}/${editing.id}` : endpoint,
        {
          method: editing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            review ? { ...payload, rating: stars } : payload,
          ),
        },
      );
      const result = await response.json();
      if (!response.ok) {
        setError(result.error);
        if (editing && (response.status === 409 || response.status === 404))
          setEditConflict(true);
        return;
      }
      const message = result as SignedMessage;
      showMessage(message);
      if (review) setStars(0);
      if (!editing) {
        if (replyTo) setReplyText("");
        else setText("");
        postId.current = null;
      }
      close(review ? message.id : undefined);
    } catch {
      setError(tr("This request could not be completed. Please try again."));
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (pending || !deleting) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`${endpoint}/${deleting.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          version: deleting.version,
        } satisfies DeletePlayerMessageInput),
      });
      if (!response.ok) {
        const result = await response.json();
        setError(result.error);
        return;
      }
      const deletedIndex = messages.findIndex((m) => m.id === deleting.id);
      const remaining = messages.filter((m) => m.id !== deleting.id);
      const nextId =
        remaining[Math.min(deletedIndex, remaining.length - 1)]?.id ?? null;
      applyConfirmedChange((rows) =>
        rows
          .filter((m) => m.id !== deleting.id)
          .map((m) =>
            m.parentId === deleting.id ? { ...m, parentId: undefined } : m,
          ),
      );
      setCurrentId(nextId);
      if (review) setStars(0);
      close(nextId);
      if (showAll ? !deleting.parentId : messages.length === recentMessageLimit)
        await load();
    } catch {
      setError(tr("This request could not be completed. Please try again."));
    } finally {
      setBusy(false);
    }
  }
  async function shareThread() {
    if (!shareHref) return;
    try {
      const url = new URL(shareHref, window.location.origin).toString();
      await copyTextToClipboard(url);
      setShareCopied(true);
    } catch {
      // Sharing is optional; a denied clipboard leaves the page unchanged.
    }
  }
  async function reload() {
    if (pending) return;
    setReloading(true);
    try {
      const rows = await load();
      if (!rows) return;
      if (editing) {
        const latest =
          rows.find(
            (message) =>
              message.id === editing.id && message.authorId === viewerId,
          ) ?? null;
        // End the old edit session. A new version is only used after the user
        // explicitly reviews the latest message and chooses to edit it.
        setRecovery({
          draft: editText,
          latest,
          rating: review ? stars : undefined,
        });
        setEditing(null);
        setEditConflict(false);
        setOpen(false);
        if (latest) setCurrentId(latest.id);
      }
      if (replyTo && !rows.some((message) => message.id === replyTo)) {
        setRecovery({ draft: replyText, latest: null });
        setReplyTo(null);
        setOpen(false);
      }
      setDeleting(null);
      setError("");
    } catch {
      setError(loadError);
    } finally {
      setReloading(false);
    }
  }
  const navigation = !showAll && messages.length > 1 && (
    <div
      className="player-message-navigation"
      role="group"
      aria-label={tr("Message navigation")}
    >
      <button
        type="button"
        disabled={pending || open || !!deleting}
        aria-label={tr("Previous message")}
        onClick={() =>
          setCurrentId(
            messages[(index - 1 + messages.length) % messages.length].id,
          )
        }
      >
        ←
      </button>
      <span className="small muted">
        {tr("Recent message {current} of {count}", {
          current: index + 1,
          count: messages.length,
        })}
      </span>
      <button
        type="button"
        disabled={pending || open || !!deleting}
        aria-label={tr("Next message")}
        onClick={() => setCurrentId(messages[(index + 1) % messages.length].id)}
      >
        →
      </button>
    </div>
  );
  const compose =
    signedIn && !review ? (
      <button
        ref={trigger}
        type="button"
        className="secondary"
        aria-expanded={open}
        aria-controls={`${id}-form`}
        disabled={pending || open || !!deleting || (showAll && !loaded)}
        onClick={() => {
          setEditing(null);
          setEditConflict(false);
          setOpen(true);
          setError("");
        }}
      >
        {tr("Leave a message")}
      </button>
    ) : !signedIn && !readOnly ? (
      <Link className="text-link small" href="/login">
        {review
          ? tr("Sign in with osu! to review this map")
          : tr("Sign in with osu! to leave a signed message")}
      </Link>
    ) : null;

  function messageActions(message: SignedMessage) {
    return (
      signedIn &&
      viewerId !== undefined &&
      message.authorId === viewerId &&
      !open &&
      !deleting && (
        <>
          <button
            type="button"
            className="secondary"
            aria-label={tr("Edit message")}
            disabled={pending}
            onClick={() => {
              setEditing(message);
              setEditConflict(false);
              setEditText(message.text);
              if (review) setStars(message.rating ?? 0);
              setOpen(true);
              setError("");
            }}
          >
            {tr("Edit")}
          </button>
          <button
            type="button"
            className="secondary"
            aria-label={tr("Delete message")}
            disabled={pending}
            onClick={() => {
              setDeleting(message);
              setError("");
            }}
          >
            {tr("Delete")}
          </button>
        </>
      )
    );
  }

  const confirmation = deleting && (
    <div
      className="player-message-confirm"
      role="group"
      aria-label={tr("Delete this message?")}
    >
      {busy && <LoadingRegion />}
      <p>{tr("Delete this message?")}</p>
      <div className="player-message-controls">
        <button
          type="button"
          disabled={pending}
          aria-busy={busy}
          onClick={remove}
        >
          {tr("Confirm delete")}
        </button>
        <button
          type="button"
          className="secondary"
          disabled={pending}
          onClick={() => close()}
        >
          {tr("Cancel")}
        </button>
      </div>
    </div>
  );
  const form = signedIn && composing && (
    <form
      id={`${id}-form`}
      className={
        drawerMode && !editing && !replyTo
          ? "player-message-form event-composer-shell"
          : "player-message-form"
      }
      onSubmit={submit}
    >
      {review && (
        <fieldset
          className={
            drawerMode && !editing && !replyTo
              ? "map-review-stars map-review-stars-inline"
              : "map-review-stars"
          }
          disabled={pending || !loaded}
        >
          <legend>{tr("Map rating")}</legend>
          <div className="map-review-star-options">
            {[1, 2, 3, 4, 5].map((value) => (
              <label key={value} data-selected={value <= stars}>
                <input
                  className="sr-only"
                  type="radio"
                  name={`${id}-rating`}
                  checked={stars === value}
                  aria-label={tr("Rating: {value0} out of 5", {
                    value0: value,
                  })}
                  onChange={() => {
                    setStars(value);
                    if (!editing) requestId.current = null;
                  }}
                />
                <span aria-hidden="true">{value <= stars ? "★" : "☆"}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <label
        className={drawerMode || !review ? "sr-only" : undefined}
        htmlFor={id}
      >
        {review
          ? tr("Your review")
          : editing
            ? tr("Edit message")
            : replyTo
              ? tr("Reply")
              : tr("Leave a signed message for {name}", { name })}
      </label>
      <textarea
        ref={input}
        id={id}
        value={draft}
        placeholder={
          drawerMode && !editing && !replyTo
            ? review
              ? tr("Your review")
              : tr("Leave a signed message for {name}", { name })
            : undefined
        }
        onChange={(e) => {
          if (editing) setEditText(e.target.value);
          else if (replyTo) {
            setReplyText(e.target.value);
            replyRequestId.current = null;
          } else {
            setText(e.target.value);
            requestId.current = null;
          }
        }}
        onKeyDown={
          drawerMode && !editing && !replyTo
            ? (e) => {
                if (
                  (e.metaKey || e.ctrlKey) &&
                  e.key === "Enter" &&
                  draft.trim() &&
                  (!review || (loaded && stars > 0))
                ) {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }
              }
            : undefined
        }
        maxLength={1000}
        rows={2}
        required
        disabled={pending || (review && !loaded)}
      />
      <div
        className={
          drawerMode && !editing && !replyTo
            ? "player-message-controls event-composer-foot"
            : "player-message-controls"
        }
      >
        {drawerMode && !editing && !replyTo && (
          <span className="event-composer-hint">{draft.length} / 1000</span>
        )}
        <button
          className={drawerMode ? "primary" : undefined}
          disabled={
            pending ||
            editConflict ||
            !draft.trim() ||
            (review && (!loaded || !stars))
          }
        >
          {busy
            ? tr("Saving…")
            : review
              ? editing
                ? tr("Save review")
                : tr("Post review")
              : editing
                ? tr("Save message")
                : replyTo
                  ? tr("Reply")
                  : tr("Post message")}
        </button>
        {((!review && !drawerMode) || editing || replyTo) && (
          <button
            type="button"
            className="secondary"
            disabled={pending}
            onClick={() => close()}
          >
            {tr("Cancel")}
          </button>
        )}
      </div>
    </form>
  );
  const draftRecovery = recovery && (
    <div className="player-message-form" role="status">
      <p>
        {recovery.latest
          ? tr("Review the latest message before applying your saved draft.")
          : tr(
              "This message is no longer available. Your unsaved draft is kept below for you to copy.",
            )}
      </p>
      {recovery.latest && (
        <div>
          <strong>{tr("Latest message")}</strong>
          <p className="preserve-lines">{recovery.latest.text}</p>
        </div>
      )}
      <label htmlFor={`${id}-draft`}>{tr("Your unsaved draft")}</label>
      <textarea id={`${id}-draft`} readOnly value={recovery.draft} rows={2} />
      <div className="player-message-controls">
        {recovery.latest && (
          <button
            type="button"
            disabled={pending || open || !!deleting}
            onClick={() => {
              setEditing(recovery.latest);
              setEditText(recovery.draft);
              if (review)
                setStars(recovery.rating ?? recovery.latest?.rating ?? 0);
              setEditConflict(false);
              setOpen(true);
              setRecovery(null);
              setError("");
            }}
          >
            {tr("Edit latest message with this draft")}
          </button>
        )}
        <button
          type="button"
          className="secondary"
          disabled={pending}
          onClick={() => setRecovery(null)}
        >
          {tr("Discard draft")}
        </button>
      </div>
    </div>
  );
  const errorPanel = error && (
    <div role="alert" className="small error-text">
      <p>{tr(error)}</p>
      <button
        type="button"
        className="secondary"
        disabled={pending}
        onClick={reload}
      >
        {reloading ? tr("Loading…") : tr("Reload messages")}
      </button>
    </div>
  );
  const repliesByParent = new Map<string, SignedMessage[]>();
  const visibleMessages: SignedMessage[] = [];
  if (showAll) {
    const rootIds = new Set(
      messages
        .filter((message) => !message.parentId)
        .map((message) => message.id),
    );
    for (const message of messages) {
      if (message.parentId && rootIds.has(message.parentId)) {
        const replies = repliesByParent.get(message.parentId);
        if (replies) replies.push(message);
        else repliesByParent.set(message.parentId, [message]);
      } else visibleMessages.push(message);
    }
  } else if (current) visibleMessages.push(current);

  const publicCollectionAuthors = new Set(collectionAuthorIds);
  function renderMessage(message: SignedMessage, replies?: ReactNode) {
    const isEditing = editing?.id === message.id;
    const isDeleting = deleting?.id === message.id;
    const isReplying = replyTo === message.id;
    const isOwn =
      signedIn && viewerId !== undefined && message.authorId === viewerId;
    if (drawerMode) {
      const rating = message.rating;
      const formattedTime = new Date(message.createdAt).toLocaleString(
        tr.locale,
        {
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        },
      );
      return (
        <article
          key={message.id}
          className="event-message-entry is-threaded"
          data-own={isOwn ? "true" : undefined}
          data-editing={isEditing ? "true" : undefined}
          id={`${id}-message-${message.id}`}
          tabIndex={-1}
        >
          <a
            className="event-message-avatar-link"
            href={`https://osu.ppy.sh/users/${message.authorId}`}
            tabIndex={-1}
            aria-hidden="true"
          >
            <Avatar osuId={message.authorId} username={message.author} />
          </a>
          <div className="event-message-content">
            <div className="event-message-meta">
              <div className="event-message-meta-left">
                <a
                  className="event-message-author-link"
                  href={`https://osu.ppy.sh/users/${message.authorId}`}
                >
                  <strong>{message.author}</strong>
                </a>
                {isOwn && (
                  <span className="event-message-you">{tr("You")}</span>
                )}
                <time
                  className="event-message-time"
                  dateTime={message.createdAt}
                >
                  {formattedTime}
                </time>
              </div>
              <div className="event-message-meta-right">
                {review && rating !== undefined && (
                  <span
                    className="map-review-score-cluster"
                    role="img"
                    aria-label={tr("Rating: {value0} out of 5", {
                      value0: rating,
                    })}
                    style={reviewRatingVars(rating) as CSSProperties}
                  >
                    <ReviewScore rating={rating} />
                  </span>
                )}
                {isOwn && !open && !deleting && (
                  <div className="event-message-inline-actions">
                    {messageActions(message)}
                  </div>
                )}
              </div>
            </div>
            {!isEditing && <p className="preserve-lines">{message.text}</p>}
            {isEditing && form}
            {isDeleting && confirmation}
            {(isEditing || isDeleting) && errorPanel}
          </div>
          {replies}
        </article>
      );
    }
    const canOpenCollection =
      collectionAuthorIds !== undefined &&
      (message.authorId === viewerId ||
        publicCollectionAuthors.has(message.authorId));
    const collectionLabel = canOpenCollection
      ? `${tr("OCLR profile for {username}", { username: message.author })} · ${tr("Liru Gallery")}`
      : undefined;
    const authorLink = (
      <a href={`https://osu.ppy.sh/users/${message.authorId}`}>
        {showAll && !review && (
          <Avatar osuId={message.authorId} username={message.author} />
        )}
        <strong>{message.author}</strong>
      </a>
    );
    const meta = (
      <>
        {showAll ? (
          <div className="event-message-author">
            {authorLink}
            {collectionLabel && (
              <Link
                className="event-message-collection-link"
                href={`/players/${message.authorId}#liru-collection`}
                prefetch={false}
                aria-label={collectionLabel}
                title={collectionLabel}
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                  focusable="false"
                >
                  <rect x="2.5" y="5" width="19" height="14" rx="2.5" />
                  <circle cx="8.25" cy="10.5" r="1.8" />
                  <path d="M5.25 15.5a3 3 0 0 1 6 0M14 10h4.5M14 14h4.5" />
                </svg>
              </Link>
            )}
          </div>
        ) : (
          authorLink
        )}
        <time className="small muted" dateTime={message.createdAt}>
          {new Date(message.createdAt).toLocaleString(tr.locale)}
        </time>
      </>
    );
    const rating = message.rating;
    const score = review && rating !== undefined && (
      <span
        className="map-review-score-cluster"
        role="img"
        aria-label={tr("Rating: {value0} out of 5", { value0: rating })}
        style={reviewRatingVars(rating) as CSSProperties}
      >
        <ReviewScore rating={rating} />
      </span>
    );
    return (
      <div
        key={message.id}
        className={showAll ? "event-message-entry" : undefined}
        id={showAll ? `${id}-message-${message.id}` : undefined}
        tabIndex={showAll ? -1 : undefined}
      >
        {review ? (
          <div className="map-review-meta">
            <Avatar osuId={message.authorId} username={message.author} />
            <div>{meta}</div>
            {score}
          </div>
        ) : showAll ? (
          <div className="event-message-meta">{meta}</div>
        ) : (
          meta
        )}
        <p className="preserve-lines">{message.text}</p>
        {showAll && (
          <>
            <div className="player-message-controls">
              {allowReplies &&
                !review &&
                signedIn &&
                !message.parentId &&
                !open &&
                !deleting && (
                  <button
                    className="secondary"
                    type="button"
                    disabled={pending}
                    onClick={() => {
                      setReplyTo(message.id);
                      setReplyText("");
                      replyRequestId.current = null;
                      setError("");
                      setOpen(true);
                    }}
                  >
                    {tr("Reply")}
                  </button>
                )}
              {messageActions(message)}
            </div>
            {(isEditing || isReplying) && form}
            {isDeleting && confirmation}
            {(isEditing || isDeleting || isReplying) && errorPanel}
          </>
        )}
        {replies}
      </div>
    );
  }

  const composer = (
    <>
      {compose && <div className="player-message-controls">{compose}</div>}
      {!editing && !replyTo && form}
      {draftRecovery}
      {!editing && !deleting && !replyTo && errorPanel}
    </>
  );
  if (drawerMode) {
    const showBottomForm = signedIn && !editing && !replyTo && composing;
    const showSignedOut = !signedIn && !readOnly;
    const showDrawerComposer =
      showBottomForm ||
      showSignedOut ||
      Boolean(draftRecovery) ||
      Boolean(!editing && !deleting && !replyTo && errorPanel);
    const threadHead = (
      <div className="event-thread-head">
        <div className="event-thread-title">
          <h3>{review ? tr("Map reviews") : tr("Message board")}</h3>
          <span className="event-thread-count">{messages.length}</span>
        </div>
        {loaded && (
          <div className="event-thread-actions">
            {shareHref && (
              <button
                type="button"
                className="secondary event-thread-share"
                onClick={() => void shareThread()}
                aria-label={tr("Copy URL")}
                title={shareCopied ? tr("Copied") : tr("Copy URL")}
              >
                {shareCopied ? (
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                    focusable="false"
                  >
                    <path d="M4 12.5 9.5 18 20 6.5" />
                  </svg>
                ) : (
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                    focusable="false"
                  >
                    <circle cx="18" cy="5" r="2.5" />
                    <circle cx="6" cy="12" r="2.5" />
                    <circle cx="18" cy="19" r="2.5" />
                    <path d="m8.2 10.8 7.6-4.6m-7.6 7 7.6 4.6" />
                  </svg>
                )}
              </button>
            )}
            <button
              type="button"
              className="secondary event-thread-refresh"
              disabled={pending}
              onClick={reload}
              aria-label={tr("Reload messages")}
              title={tr("Reload messages")}
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                focusable="false"
              >
                <path d="M20 7v5h-5M4 17v-5h5" />
                <path d="M6 6a8 8 0 0 1 13 3l1 3M4 12l1 3a8 8 0 0 0 13 3" />
              </svg>
            </button>
          </div>
        )}
      </div>
    );
    const messageList = (
      <div
        ref={region}
        className="event-message-list"
        role="region"
        aria-label={tr("Messages for {name}", { name })}
      >
        {visibleMessages.length > 0 ? (
          visibleMessages.map((message) => {
            const replies = repliesByParent.get(message.id);
            return renderMessage(
              message,
              replies && (
                <div className="event-message-replies">
                  {replies.toReversed().map((reply) => renderMessage(reply))}
                </div>
              ),
            );
          })
        ) : loaded ? (
          <div className="event-empty-board">
            <p>{tr("No comments yet.")}</p>
          </div>
        ) : !review ? (
          <p className="small muted">{tr("Loading…")}</p>
        ) : !error ? (
          <ReviewSkeleton label={tr("Loading…")} />
        ) : null}
      </div>
    );
    const drawerComposer = showDrawerComposer && (
      <div className="event-drawer-composer">
        {draftRecovery}
        {!editing && !deleting && !replyTo && errorPanel}
        {showBottomForm ? (
          form
        ) : showSignedOut ? (
          <div className="event-signed-out-bar">
            <Link className="text-link small" href="/login">
              {review
                ? tr("Sign in with osu! to review this map")
                : tr("Sign in with osu! to leave a signed message")}
            </Link>
          </div>
        ) : null}
      </div>
    );
    if (splitLayout) {
      return (
        <div className="event-drawer-board">
          <div className="map-review-split-body">
            {headerSlot ? (
              <div className="map-review-split-summary">{headerSlot}</div>
            ) : null}
            <div className="map-review-split-reviews">
              {threadHead}
              {messageList}
            </div>
          </div>
          {drawerComposer}
        </div>
      );
    }
    return (
      <div className="event-drawer-board">
        <div className="event-drawer-scroll">
          {headerSlot}
          {threadHead}
          {messageList}
        </div>
        {drawerComposer}
      </div>
    );
  }
  return (
    <>
      {showAll && !review && composer}
      {review && (
        <h3 className="map-review-comments-heading">{tr("Map reviews")}</h3>
      )}
      <div
        ref={region}
        className={showAll ? "event-message-list" : "event-message-scroll"}
        tabIndex={showAll && !review ? undefined : 0}
        role="region"
        aria-label={tr("Messages for {name}", { name })}
        aria-live={showAll ? undefined : "polite"}
      >
        {visibleMessages.length > 0 ? (
          visibleMessages.map((message) => {
            const replies = repliesByParent.get(message.id);
            return renderMessage(
              message,
              replies && (
                <div className="event-message-replies">
                  {replies.toReversed().map((reply) => renderMessage(reply))}
                </div>
              ),
            );
          })
        ) : loaded ? (
          <p>{showAll ? tr("No comments yet.") : "—"}</p>
        ) : !review ? (
          <p>{tr("Loading…")}</p>
        ) : !error ? (
          <p role="status" aria-label={tr("Loading…")}>
            <Spinner compact />
          </p>
        ) : null}
      </div>
      {review &&
        (compose ||
          (!editing && !replyTo && form) ||
          draftRecovery ||
          (!editing && !deleting && !replyTo && errorPanel)) && (
          <div className="map-review-composer">{composer}</div>
        )}
      {!showAll && (
        <>
          <div className="player-message-controls">
            {navigation}
            {compose}
            {current && messageActions(current)}
          </div>
          {confirmation}
          {form}
          {draftRecovery}
          {errorPanel}
        </>
      )}
    </>
  );
}
