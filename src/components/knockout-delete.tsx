"use client";

import { useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import type { FixtureWorkspace } from "@/lib/fixture-reads";
import { knockoutDeletionLimit } from "@/lib/request-body-limits";
import { ConfirmMutation } from "./confirm-mutation";
import styles from "./knockout-scheduler.module.css";

type Fixture = FixtureWorkspace["fixtures"][number];
type Props = { data: FixtureWorkspace; url: string };

export function KnockoutDelete({ data, url }: Props) {
  const tr = useAppTranslations();
  const [notice, setNotice] = useState("");
  const rounds = data.rounds
    .filter((r) => r.stage === "knockout")
    .map((r) => r.round);
  const stages = new Map(rounds.map((r) => [r.id, r.stageId]));
  const stageIds = [...new Set(stages.values())];
  return (
    <>
      {stageIds.map((stageId) => {
        const matches = data.fixtures.filter(
          (f) => stages.get(f.roundId) === stageId,
        );
        if (!matches.length) return null;
        // A live refresh must never silently replace the versions being confirmed.
        const snapshot = matches.map((f) => [
          f.id,
          f.version,
          f.assignmentRevision,
          f.status,
          f.result?.version,
          f.publishedAt,
        ]);
        return (
          <details
            key={stageId}
            className={`panel ${styles.panel} ${styles.dangerPanel}`}
          >
            <summary className={styles.danger}>
              {tr("Delete knockout fixtures")}
              {stageIds.length > 1 &&
                " · " +
                  rounds
                    .filter((r) => r.stageId === stageId)
                    .map((r) => r.name)
                    .join(" / ")}
            </summary>
            <DeleteSelection
              key={JSON.stringify(snapshot)}
              data={data}
              url={url}
              stageId={stageId}
              matches={matches}
              onDeleted={(count) =>
                setNotice(tr("Deleted {count} knockout fixtures.", { count }))
              }
            />
          </details>
        );
      })}
      {notice && <p role="status">{notice}</p>}
    </>
  );
}

function DeleteSelection({
  data,
  url,
  stageId,
  matches,
  onDeleted,
}: Props & {
  stageId: string;
  matches: Fixture[];
  onDeleted: (count: number) => void;
}) {
  const tr = useAppTranslations();
  const [selection, setSelection] = useState<string[]>([]);
  function blocker(f: Fixture) {
    if (f.publishedAt) return tr("Published");
    if (f.result) return tr("Has result records");
    if (f.status === "in_progress") return tr("In progress");
    if (f.status === "ended") return tr("Ended");
  }
  const eligible = matches.filter((f) => !blocker(f));
  const selected = eligible.filter((f) => selection.includes(f.id));
  const ids = new Set(selected.map((f) => f.id));
  const overLimit = selected.length > knockoutDeletionLimit;
  const dependent = data.fixtures.find(
    (f) =>
      !ids.has(f.id) &&
      ((f.homeSourceId && ids.has(f.homeSourceId)) ||
        (f.awaySourceId && ids.has(f.awaySourceId))),
  );
  const rounds = new Map(
    data.rounds.map(({ round }) => [round.id, round.name]),
  );
  const name = (f: Fixture) =>
    `${rounds.get(f.roundId)} · #${f.position} · ${f.label}`;
  const all = selected.length === eligible.length;
  const label = tr("Delete selected fixtures ({count})", {
    count: selected.length,
  });
  return (
    <div className={styles.body}>
      <div className={styles.dangerZone}>
        <p className="small muted">
          {tr(
            "Only unused, unpublished fixtures can be deleted. Include any later matches that depend on them.",
          )}
        </p>
        <div className={styles.preview}>
          {matches.map((f) => {
            const reason = blocker(f);
            return (
              <label key={f.id} className={styles.choice}>
                <input
                  type="checkbox"
                  checked={ids.has(f.id)}
                  disabled={!!reason}
                  onChange={(e) =>
                    setSelection(
                      e.target.checked
                        ? [...selection, f.id]
                        : selection.filter((id) => id !== f.id),
                    )
                  }
                />
                <span className={styles.choiceText}>
                  <span>{name(f)}</span>
                  {reason && <span className={styles.blockerPill}>{reason}</span>}
                </span>
              </label>
            );
          })}
        </div>
        {overLimit && (
          <p className="notice error-text" role="alert">
            {tr(
              "Select up to {limit} fixtures at a time, starting with the last round.",
              { limit: knockoutDeletionLimit },
            )}
          </p>
        )}
        {dependent && (
          <p className="notice error-text" role="alert">
            {tr(
              "Match {match} depends on your selection. Include it or change its source first.",
              { match: name(dependent) },
            )}
          </p>
        )}
        <div className="actions">
          <button
            type="button"
            className="secondary"
            disabled={!eligible.length}
            onClick={() => setSelection(all ? [] : eligible.map((f) => f.id))}
          >
            {all && eligible.length
              ? tr("Clear selection")
              : tr("Select all unused fixtures")}
          </button>
          <ConfirmMutation
            label={label}
            title={label}
            className="secondary destructive-action"
            description={tr(
              "This permanently deletes the listed fixtures and their referee assignments. Rounds and group matches are kept.",
            )}
            disabled={!selected.length || overLimit || !!dependent}
            confirmLabel={tr("Delete")}
            url={url}
            payload={{
              action: "delete_knockout",
              knockoutStageId: stageId,
              confirmed: true,
              targets: selected.map((f) => ({
                fixtureId: f.id,
                expectedVersion: f.version,
                expectedAssignmentRevision: f.assignmentRevision,
              })),
            }}
            onSuccess={() => {
              onDeleted(selected.length);
              setSelection([]);
            }}
          >
            <ul className={styles.confirmList}>
              {selected.map((f) => (
                <li key={f.id}>{name(f)}</li>
              ))}
            </ul>
          </ConfirmMutation>
        </div>
      </div>
    </div>
  );
}
