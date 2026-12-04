"use client";

import { useId, useLayoutEffect, useRef, useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import { practiceSoloScores } from "@/lib/practice-lineup";
import {
  practiceAttemptLimit,
  type PracticeValue,
} from "@/lib/player-workspace-model";
import {
  parsePracticeScore,
  parsePracticeScoreEntries,
} from "@/lib/practice-score-input";
import {
  PracticeModText,
  PracticeScoreValue,
  practiceScoreStyle,
} from "./player-practice-comparison";
import styles from "./player-workspace.module.css";

export function PracticeSoloScores({
  category,
  value,
  onChange,
  composing,
  showAddForm = false,
}: {
  category: string;
  value: PracticeValue;
  onChange: (change: Partial<PracticeValue>) => void;
  composing: boolean;
  showAddForm?: boolean;
}) {
  const tr = useAppTranslations();
  const titleId = useId();
  const addId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const addInput = useRef<HTMLTextAreaElement>(null);
  const editInput = useRef<HTMLInputElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState("");
  const [invalid, setInvalid] = useState<"format" | "limit" | null>(null);
  const [editing, setEditing] = useState<{
    index: number | null;
    text: string;
  } | null>(null);
  const editIndex = editing?.index;
  const scores = practiceSoloScores(value);
  const attempts = value.scoreAttempts ?? [];
  const canAdd = attempts.length < practiceAttemptLimit;
  const showAdd = canAdd && (adding || showAddForm);
  const editableScore = editing ? parsePracticeScore(editing.text) : null;
  const clearLegacyScore = editIndex === null && editing?.text === "";

  useLayoutEffect(() => {
    if (adding) addInput.current?.focus();
  }, [adding]);
  useLayoutEffect(() => {
    if (editIndex !== undefined) {
      editInput.current?.focus();
      editInput.current?.select();
    }
  }, [editIndex]);

  function addScores() {
    const parsed = parsePracticeScoreEntries(
      text,
      category,
      value.mods ?? null,
    );
    if (!parsed || parsed.length + attempts.length > practiceAttemptLimit) {
      setInvalid(parsed ? "limit" : "format");
      return;
    }
    onChange({
      scoreAttempts: [...attempts, ...parsed],
    });
    setText("");
    setAdding(false);
    setInvalid(null);
    if (showAddForm) addInput.current?.focus();
    else addButton.current?.focus();
  }

  function applyEdit() {
    if (!editing || composing) return;
    if (
      editing.index === null &&
      (editableScore !== null || clearLegacyScore)
    ) {
      onChange({ score: editableScore });
    } else if (editableScore !== null) {
      onChange({
        scoreAttempts: attempts.map((attempt, index) =>
          editing.index === index
            ? { ...attempt, score: editableScore }
            : attempt,
        ),
      });
    } else return;
    setEditing(null);
    (showAddForm ? addInput : addButton).current?.focus();
  }

  function removeScore() {
    if (!editing || composing) return;
    onChange(
      editing.index === null
        ? { score: null }
        : {
            scoreAttempts: attempts.filter(
              (_, index) => index !== editing.index,
            ),
          },
    );
    setEditing(null);
    heading.current?.focus();
  }

  return (
    <section
      aria-labelledby={titleId}
      className={styles.soloScores}
      data-solo-scores
    >
      <div className={styles.soloScoresHeading}>
        <h4 id={titleId} ref={heading} tabIndex={-1}>
          {tr("Solo scores")}
        </h4>
        {!showAddForm && (
          <button
            ref={addButton}
            type="button"
            className={`secondary ${styles.addSoloScore}`}
            aria-label={tr("Add Solo scores")}
            aria-expanded={adding}
            aria-controls={adding ? addId : undefined}
            disabled={!canAdd}
            onClick={() => setAdding(!adding)}
          >
            <span aria-hidden="true">+</span>
          </button>
        )}
      </div>
      {showAdd && (
        <div id={addId} className={styles.soloScoreAdd}>
          <label className="field">
            <span>{tr("Multiple scores")}</span>
            <textarea
              ref={addInput}
              rows={2}
              maxLength={2000}
              placeholder={
                category === "FM"
                  ? tr("One score per line, e.g. 88220 +HD")
                  : tr("Enter one score per line")
              }
              value={text}
              aria-invalid={invalid ? true : undefined}
              onChange={(event) => {
                setText(event.target.value);
                setInvalid(null);
              }}
            />
          </label>
          <button
            type="button"
            className={`secondary ${styles.scoreAction}`}
            disabled={!text.trim() || composing}
            onClick={addScores}
          >
            {tr("Add scores")}
          </button>
          {invalid && (
            <p role="alert" className="error-text small">
              {invalid === "format"
                ? tr("Enter whole scores and use a valid Mod suffix.")
                : tr(
                    "Enter whole scores and keep at most {value0} recorded attempts.",
                    { value0: practiceAttemptLimit },
                  )}
            </p>
          )}
        </div>
      )}
      {scores.length > 0 ? (
        <ol className={styles.soloScoreList} role="list">
          {scores.map(({ index, score, mods }, position) => (
            <li key={index ?? "initial"} className={styles.soloScoreItem}>
              <span className={styles.soloScoreIndex} aria-hidden="true">
                {position + 1}
              </span>
              {editIndex === index ? (
                <>
                  <input
                    ref={editInput}
                    className={styles.scoreInput}
                    style={practiceScoreStyle(editableScore)}
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={Number.MAX_SAFE_INTEGER}
                    step={1}
                    aria-label={tr("Solo score {value0}", {
                      value0: position + 1,
                    })}
                    aria-invalid={
                      (editableScore === null && !clearLegacyScore) || undefined
                    }
                    value={editing!.text}
                    onChange={(event) =>
                      setEditing({ index, text: event.target.value })
                    }
                    onKeyDown={(event) => {
                      if (event.key === "Enter" && !composing) {
                        event.preventDefault();
                        applyEdit();
                      }
                    }}
                  />
                  <button
                    type="button"
                    className={`secondary ${styles.scoreAction}`}
                    onClick={applyEdit}
                    disabled={
                      (editableScore === null && !clearLegacyScore) || composing
                    }
                  >
                    {tr("Apply")}
                  </button>
                  <button
                    type="button"
                    className={`secondary ${styles.scoreAction}`}
                    disabled={composing}
                    onClick={removeScore}
                  >
                    {tr("Remove")}
                  </button>
                  <button
                    type="button"
                    className={`secondary ${styles.scoreAction}`}
                    onClick={() => {
                      setEditing(null);
                      (showAddForm ? addInput : addButton).current?.focus();
                    }}
                  >
                    {tr("Cancel")}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className={styles.soloScoreOpen}
                  aria-label={`${tr("Edit Solo score {value0}", { value0: position + 1 })} · ${score.toLocaleString(tr.locale)}${mods ? ` · ${mods}` : ""}`}
                  onClick={() => setEditing({ index, text: String(score) })}
                >
                  <span className={styles.soloScoreWithMod}>
                    <PracticeScoreValue value={score} />
                    {mods !== null && <PracticeModText mods={mods} />}
                  </span>
                </button>
              )}
            </li>
          ))}
        </ol>
      ) : (
        <p className={styles.soloScoresEmpty}>{tr("No Solo scores yet")}</p>
      )}
    </section>
  );
}
