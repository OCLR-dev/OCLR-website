import { Avatar } from "./avatar";
import type { DraftDiscussionRecentComment } from "./draft-mappool-discussion";
import styles from "./mappool-comment-tray.module.css";

type CommentTrayProps = {
  recent: readonly DraftDiscussionRecentComment[];
  count: number;
  writable: boolean;
  selected: boolean;
  label: string;
  addLabel: string;
  emptyLabel: string;
  onOpen: (trigger: HTMLButtonElement, focusComposer: boolean) => void;
} & (
  | { scope: "candidate" }
  | { scope: "slot" | "map"; discussionId: string; onClose: () => void }
);

export function MappoolCommentTray(props: CommentTrayProps) {
  const { scope, selected, onOpen, recent } = props;
  const candidate = scope === "candidate";
  const triggerClass =
    scope === "slot"
      ? "mappool-slot-comment-button"
      : scope === "map"
        ? "mappool-draft-comment-button"
        : "";
  const actions = (
    <div className={candidate ? styles.foot : styles.head}>
      <button
        type="button"
        className={`secondary ${styles.more} ${triggerClass}`}
        aria-pressed={candidate ? selected : undefined}
        aria-expanded={candidate ? undefined : selected}
        aria-controls={!candidate && selected ? props.discussionId : undefined}
        onClick={(event) => {
          if (!candidate && selected) props.onClose();
          else onOpen(event.currentTarget, false);
        }}
      >
        {props.label}
        <span aria-hidden="true">{" ›"}</span>
      </button>
      {props.writable && (
        <button
          type="button"
          className={`secondary ${styles.plus}`}
          aria-label={props.addLabel}
          title={props.addLabel}
          onClick={(event) => onOpen(event.currentTarget, true)}
        >
          <span aria-hidden="true">{"＋"}</span>
        </button>
      )}
    </div>
  );
  const comments = (
    <div className={styles.comments}>
      {recent.length > 0 ? (
        recent.map((comment) => (
          <button
            key={comment.id}
            type="button"
            className={`secondary ${styles.card}`}
            title={`${comment.authorName}: ${comment.body}`}
            onClick={(event) => onOpen(event.currentTarget, false)}
          >
            <span className={styles.avatar}>
              <Avatar osuId={comment.authorId} username={comment.authorName} />
            </span>
            <span className={styles.body}>
              <span className={styles.author}>{comment.authorName}</span>
              <span className={styles.text}>{comment.body}</span>
            </span>
          </button>
        ))
      ) : (
        <button
          type="button"
          className={`secondary ${styles.empty}`}
          onClick={(event) => onOpen(event.currentTarget, props.count === 0)}
        >
          {props.emptyLabel}
        </button>
      )}
    </div>
  );

  return candidate ? (
    <div className={styles.candidate}>
      {comments}
      {actions}
    </div>
  ) : (
    <div className="mappool-tray-section" data-comment-scope={scope}>
      {actions}
      {comments}
    </div>
  );
}
