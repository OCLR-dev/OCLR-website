"use client";

import {
  useId,
  useRef,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";
import { useAppTranslations } from "@/i18n/shared";
import { getModInfo } from "@/lib/mod-colors";
import { practiceWrite } from "@/lib/player-workspace-contracts";
import {
  practiceScoreStats,
  practiceTeamScoreStats,
  type bestPracticeLineup,
} from "@/lib/practice-lineup";
import {
  practiceFeels,
  practiceVotes,
  type FmPracticeMod,
  type PracticeFeel,
  type PracticeVote,
} from "@/lib/player-workspace-model";
import { Avatar } from "./avatar";
import { useWorkspaceSave } from "./player-workspace-save";
import { SheetIcon } from "./sheet-icon";
import styles from "./player-workspace.module.css";

export function practiceFeelStyle(feel: PracticeFeel): CSSProperties {
  const from = feel <= 5 ? "bad" : "normal";
  const to = feel <= 5 ? "normal" : "good";
  const weight = feel <= 5 ? (feel - 1) * 25 : (feel - 5) * 20;
  const mix = (channel: "bg" | "ink" | "border") =>
    `color-mix(in oklab, var(--feel-${from}-${channel}), var(--feel-${to}-${channel}) ${weight}%)`;
  return {
    "--feel-score-bg": mix("bg"),
    "--feel-score-ink": mix("ink"),
    "--feel-score-border": mix("border"),
  } as CSSProperties;
}

function feelShortLabel(locale: string, feelLabel: string): string {
  return locale.startsWith("zh") ? "感" : feelLabel;
}

export function PracticeFeelPill({ feel }: { feel: PracticeFeel }) {
  const tr = useAppTranslations();
  return (
    <span
      className={styles.feelPill}
      data-feel={feel}
      style={practiceFeelStyle(feel)}
      title={tr("Feel {value0} out of 10", { value0: feel })}
    >
      <span className={styles.feelPillLabel} aria-hidden="true">
        {feelShortLabel(tr.locale, tr("Feel"))}
      </span>
      {feel}
    </span>
  );
}

const soloScoreMaximum = 1_000_000;

export function practiceScoreStyle(
  score: number | bigint | null,
  players = 1,
): CSSProperties | undefined {
  if (score === null) return;
  const ratio = Math.max(
    0,
    Math.min(1, Number(score) / (soloScoreMaximum * players)),
  );
  const [from, to, weight] =
    ratio < 0.5
      ? ["low", "mid", ratio * 200]
      : ["mid", "high", (ratio - 0.5) * 200];
  return {
    "--practice-score-color": `color-mix(in oklch shorter hue, var(--practice-score-${from}), var(--practice-score-${to}) ${weight}%)`,
  } as CSSProperties;
}

export function PracticeScoreValue({
  value,
  players,
}: {
  value: number | bigint | null;
  players?: number;
}) {
  const tr = useAppTranslations();
  return value === null ? (
    "—"
  ) : (
    <span
      className={styles.scoreValue}
      style={practiceScoreStyle(value, players)}
    >
      {value.toLocaleString(tr.locale)}
    </span>
  );
}

function PracticeScoreRank({ rank, id }: { rank?: number; id?: string }) {
  const tr = useAppTranslations();
  if (rank === undefined) return null;
  const label = tr("Rank {value0}", { value0: rank });
  return (
    <span className={styles.lineupRank} data-rank={rank} title={label}>
      <span aria-hidden="true">#{rank}</span>
      <span className="sr-only" id={id}>
        {label}
      </span>
    </span>
  );
}

export function PracticeModText({ mods }: { mods: FmPracticeMod }) {
  return (
    <span className={styles.modText}>
      {mods.split("+").map((mod) => (
        <span
          key={mod}
          style={
            { "--practice-mod-color": getModInfo(mod).bg } as CSSProperties
          }
        >
          {mod === "NM" ? mod : `+${mod}`}
        </span>
      ))}
    </span>
  );
}

function PracticeScoreLine({
  kind,
  value,
  players,
  mods,
}: {
  kind: "average" | "best";
  value: number | bigint | null;
  players?: number;
  mods?: FmPracticeMod | null;
}) {
  const tr = useAppTranslations();
  const average = kind === "average";
  return (
    <span
      className={styles.scoreLine}
      data-score-kind={kind}
      data-with-mod={Boolean(mods) || undefined}
    >
      <span className={styles.scoreLabel} aria-hidden="true">
        {average ? tr("avg.") : tr("best")}
      </span>
      <span className={styles.scoreFigure}>
        <span className="sr-only">
          {average ? tr("Average score") : tr("Highest score")}{" "}
        </span>
        <PracticeScoreValue value={value} players={players} />
      </span>
      {mods && (
        <span
          className={styles.scoreMod}
          data-empty={value === null || undefined}
          aria-hidden={value === null || undefined}
        >
          <PracticeModText mods={mods} />
        </span>
      )}
    </span>
  );
}

export function PracticeScorePair({
  record,
  rank,
  rankId,
  compact,
  feel,
  mods,
  team,
}: {
  record: Parameters<typeof practiceScoreStats>[0];
  rank?: number;
  rankId?: string;
  compact?: boolean;
  feel?: PracticeFeel | null;
  mods?: FmPracticeMod | null;
  team?: boolean;
}) {
  const tr = useAppTranslations();
  const { best, average, count } = team
    ? practiceTeamScoreStats(record)
    : practiceScoreStats(record);
  if (compact) {
    const hasBadges = rank !== undefined || feel != null;
    return (
      <>
        {hasBadges && (
          <span className={styles.tmBadges}>
            <span className={styles.tmBadgesLeft}>
              <PracticeScoreRank rank={rank} id={rankId} />
            </span>
            {feel != null && <PracticeFeelPill feel={feel} />}
          </span>
        )}
        <span className={styles.tmScores}>
          <PracticeScoreLine kind="average" value={average} mods={mods} />
          <PracticeScoreLine kind="best" value={best} mods={mods} />
        </span>
      </>
    );
  }
  return (
    <PracticeScoreNumbers
      best={best}
      average={average}
      title={
        count === null ? undefined : tr("{count} recorded attempts", { count })
      }
    />
  );
}

function PracticeScoreNumbers({
  best,
  average,
  players,
  title,
}: {
  best: number | bigint | null;
  average: number | bigint | null;
  players?: number;
  title?: string;
}) {
  return (
    <span className={styles.scorePair} title={title}>
      <PracticeScoreLine kind="average" value={average} players={players} />
      <PracticeScoreLine kind="best" value={best} players={players} />
    </span>
  );
}

export function PracticeDialog({
  dialogRef,
  title,
  children,
}: {
  dialogRef: RefObject<HTMLDialogElement | null>;
  title: string;
  children: ReactNode;
}) {
  const tr = useAppTranslations();
  const titleId = useId();
  return (
    <dialog
      ref={dialogRef}
      className={styles.recordDialog}
      aria-labelledby={titleId}
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
    >
      <header className={styles.recordDialogHeader}>
        <h3 id={titleId}>{title}</h3>
        <button
          type="button"
          className={`secondary ${styles.recordDialogClose}`}
          aria-label={tr("Close")}
          onClick={() => dialogRef.current?.close()}
        >
          <span aria-hidden="true">×</span>
        </button>
      </header>
      <div className={styles.recordDialogBody}>{children}</div>
    </dialog>
  );
}

export function PracticeNote({
  comment,
  expanded,
  onOpen,
}: {
  comment: string;
  expanded: boolean;
  onOpen: () => void;
}) {
  const tr = useAppTranslations();
  const tip = useRef<HTMLSpanElement>(null);
  function show(element: HTMLButtonElement) {
    const tooltip = tip.current;
    if (expanded || !tooltip || tooltip.matches(":popover-open")) return;
    tooltip.showPopover();
    positionByTrigger(tooltip, element);
  }
  function hide() {
    if (tip.current?.matches(":popover-open")) tip.current.hidePopover();
  }
  return (
    <div className={styles.recordNote} data-expanded={expanded}>
      <button
        type="button"
        className={styles.noteOpen}
        aria-label={tr("Read full comment")}
        onMouseEnter={(event) => show(event.currentTarget)}
        onMouseLeave={hide}
        onFocus={(event) => show(event.currentTarget)}
        onBlur={hide}
        onClick={() => {
          hide();
          onOpen();
        }}
      >
        <SheetIcon kind="comment" />
        <span>{comment}</span>
      </button>
      <span
        ref={tip}
        popover="manual"
        role="tooltip"
        className={styles.noteTooltip}
      >
        {comment}
      </span>
    </div>
  );
}

function positionByTrigger(panel: HTMLElement, trigger: HTMLElement) {
  const anchor = trigger.getBoundingClientRect();
  const { width, height } = panel.getBoundingClientRect();
  const left = Math.max(
    8,
    Math.min(anchor.left, window.innerWidth - width - 8),
  );
  const top =
    anchor.bottom + height + 8 < window.innerHeight
      ? anchor.bottom + 6
      : Math.max(8, anchor.top - height - 6);
  panel.style.left = `${left}px`;
  panel.style.top = `${top}px`;
}

export function PracticeFeelPicker({
  value,
  onChange,
}: {
  value: PracticeFeel | null;
  onChange: (feel: PracticeFeel | null) => void;
}) {
  const tr = useAppTranslations();
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  const slider = useRef<HTMLInputElement>(null);
  const displayValue = value ?? 5;
  const feelStyle = practiceFeelStyle(displayValue);
  function selectFeel(input: HTMLInputElement) {
    const feel = practiceFeels[Number(input.value) - 1];
    if (feel !== undefined && feel !== value) onChange(feel);
  }

  return (
    <>
      <button
        ref={button}
        type="button"
        className={styles.inlineFeelOpen}
        style={value === null ? undefined : feelStyle}
        data-feel-prefix={feelShortLabel(tr.locale, tr("Feel"))}
        popoverTarget={id}
        aria-haspopup="dialog"
        aria-label={tr("Feel")}
        title={
          value === null
            ? undefined
            : tr("Feel {value0} out of 10", { value0: value })
        }
      >
        {value ?? "—"}
      </button>
      <div
        id={id}
        ref={popover}
        popover="auto"
        role="dialog"
        aria-label={tr("Feel")}
        className={styles.inlineFeelPopover}
        onToggle={(event) => {
          if (event.newState !== "open" || !button.current) return;
          positionByTrigger(event.currentTarget, button.current);
          slider.current?.focus({ preventScroll: true });
        }}
      >
        <div className={styles.feelRangeRow}>
          <span aria-hidden="true">1</span>
          <input
            ref={slider}
            className={styles.feelRange}
            style={feelStyle}
            type="range"
            min={1}
            max={10}
            step={1}
            value={displayValue}
            aria-label={tr("Feel")}
            aria-valuetext={tr("Feel {value0} out of 10", {
              value0: displayValue,
            })}
            onChange={(event) => selectFeel(event.currentTarget)}
            onPointerUp={(event) => selectFeel(event.currentTarget)}
          />
          <span aria-hidden="true">10</span>
        </div>
        <div className={styles.feelRangeFooter}>
          <span
            className={styles.feelRangeValue}
            style={value === null ? undefined : feelStyle}
          >
            {value ?? "—"}
          </span>
          <button
            type="button"
            className={`secondary ${styles.scoreAction}`}
            disabled={value === null}
            onClick={() => {
              popover.current?.hidePopover();
              onChange(null);
            }}
          >
            {tr("Clear")}
          </button>
        </div>
      </div>
    </>
  );
}

export function PracticeEditableNote({
  comment,
  onChange,
}: {
  comment: string;
  onChange: (next: string) => void;
}) {
  const tr = useAppTranslations();
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  return (
    <>
      <button
        ref={button}
        type="button"
        className={styles.inlineNoteOpen}
        popoverTarget={id}
        aria-haspopup="dialog"
        aria-label={tr("Edit note")}
      >
        <SheetIcon kind="comment" />
        <span className={styles.inlineNoteText}>{comment || "—"}</span>
      </button>
      <div
        id={id}
        popover="auto"
        role="dialog"
        aria-label={tr("Edit note")}
        className={styles.inlineNotePopover}
        onToggle={(event) => {
          if (event.newState !== "open" || !button.current) return;
          positionByTrigger(event.currentTarget, button.current);
          field.current?.focus({ preventScroll: true });
        }}
      >
        <textarea
          ref={field}
          aria-label={tr("Notes")}
          value={comment}
          maxLength={2000}
          rows={4}
          onChange={(event) => onChange(event.target.value)}
        />
        <button
          type="button"
          className={`secondary ${styles.scoreAction}`}
          popoverTarget={id}
          popoverTargetAction="hide"
        >
          {tr("Close")}
        </button>
      </div>
    </>
  );
}

export type PracticeVoteRecord = { userId: number; vote: PracticeVote };

export function PracticeMapVotes({
  slug,
  entryId,
  context,
  votes,
  actorId,
  canVote,
  onChange,
}: {
  slug: string;
  entryId: string;
  context: string;
  votes: readonly PracticeVoteRecord[];
  actorId: number;
  canVote: boolean;
  onChange: (vote: PracticeVote | null) => void;
}) {
  const tr = useAppTranslations();
  const { save, busy, failed, message, unconfirmed } = useWorkspaceSave(
    practiceWrite,
    slug,
  );
  const own = votes.find((vote) => vote.userId === actorId)?.vote;
  const labels = { ban: "Ban", pick: "Pick" };
  async function cast(vote: PracticeVote | null) {
    const receipt = await save({
      action: "vote_practice",
      entryId,
      expectedContext: context,
      vote,
    });
    if (receipt !== undefined) onChange(vote);
  }
  return (
    <div
      className={styles.voteCell}
      role="group"
      aria-label={tr("Ban / Pick votes")}
    >
      {practiceVotes.map((vote) => {
        const count = votes.filter((item) => item.vote === vote).length;
        return (
          <button
            className={`secondary ${styles.voteButton}`}
            key={vote}
            type="button"
            disabled={!canVote || busy || Boolean(unconfirmed)}
            aria-pressed={own === vote}
            data-vote={vote}
            onClick={() => void cast(own === vote ? null : vote)}
          >
            {labels[vote]} <strong>{count}</strong>
          </button>
        );
      })}
      {failed && (
        <p className={styles.voteError} role="alert">
          {message}
        </p>
      )}
      {unconfirmed?.action === "vote_practice" && (
        <button
          className="secondary"
          type="button"
          disabled={busy}
          onClick={() => void cast(unconfirmed.vote)}
        >
          {tr("Retry")}
        </button>
      )}
    </div>
  );
}

export function PracticeLineupSummary({
  result,
  names,
  tiebreaker,
  onToggleEx,
}: {
  result: ReturnType<typeof bestPracticeLineup>;
  names: ReadonlyMap<number, string>;
  tiebreaker: boolean;
  onToggleEx: () => void;
}) {
  const tr = useAppTranslations();
  return (
    <div className={styles.lineupSummary}>
      <div>
        <span>{tr("Best of {count}", { count: result.required })}</span>
        <button
          type="button"
          className={`secondary ${styles.exButton}`}
          aria-pressed={result.activeEx}
          disabled={tiebreaker}
          title={
            tiebreaker
              ? tr("EX is unavailable on tiebreakers")
              : tr("EX excludes the captain and Tier 1 players.")
          }
          onClick={onToggleEx}
        >
          EX
        </button>
      </div>
      <PracticeScoreNumbers
        best={result.total}
        average={result.average}
        players={result.required}
        title={result.lineup
          .map(({ userId, mods }) =>
            [names.get(userId), mods].filter(Boolean).join(" · "),
          )
          .join(", ")}
      />
      {result.lineup.length > 0 && (
        <div
          className={styles.lineupAvatars}
          aria-hidden="true"
          title={result.lineup
            .map(({ userId, mods }) =>
              [names.get(userId), mods].filter(Boolean).join(" · "),
            )
            .join(", ")}
        >
          {result.lineup.map(({ userId }) => {
            const username = names.get(userId) ?? String(userId);
            return (
              <span
                key={userId}
                className={styles.lineupAvatar}
                title={username}
              >
                <Avatar osuId={userId} username={username} />
              </span>
            );
          })}
        </div>
      )}
      {result.total === null && (
        <span className={styles.lineupIncomplete}>
          {tr("No eligible lineup")}
        </span>
      )}
    </div>
  );
}
