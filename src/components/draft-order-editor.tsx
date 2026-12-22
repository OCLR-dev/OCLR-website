"use client";
import controls from "./compact-controls.module.css";
import { ReadOnlyFields } from "./staff-read-only";

import { useAppTranslations } from "@/i18n/shared";

import { useState } from "react";
import type { StaffDraft } from "@/lib/draft-reads";
import {
  copiedOrderProblem,
  copiedTurnSequence,
  generateTurnSequence,
  initialDraftOrderMode,
  maxDraftTurns,
  turnSequenceStructureProblem,
  type DraftOrderMode,
} from "@/lib/draft-order";
import { ConfirmMutation } from "./confirm-mutation";
export function DraftOrderEditor({
  slug,
  data,
}: {
  slug: string;
  data: StaffDraft;
}) {
  const tr = useAppTranslations();

  const teamIds = data.teams.map((t) => t.team.id);
  const saved = data.session?.turnSequence ?? [];
  const preset =
    !saved.length && (!data.session || data.session.state === "setup")
      ? data.draftPreset
      : undefined;
  const [usePreset, setUsePreset] = useState(Boolean(preset));
  const applying = usePreset ? preset : undefined;
  const [mode, setMode] = useState<DraftOrderMode>(() =>
    !saved.length && data.draftPreset
      ? data.draftPreset.mode
      : initialDraftOrderMode(teamIds, saved),
  );
  const [custom, setCustom] = useState(saved);
  const capacities = data.teams.map((t) =>
    t.team.capacity === null ? null : t.team.capacity - 1,
  );
  const approvedRounds =
    capacities.length &&
    capacities.every((n) => n !== null && n === capacities[0] && n > 0)
      ? capacities[0]
      : null;
  const [rounds, setRounds] = useState(
    saved.length && teamIds.length && saved.length % teamIds.length === 0
      ? String(saved.length / teamIds.length)
      : !saved.length && data.draftPreset
        ? String(data.draftPreset.rounds)
        : approvedRounds
          ? String(approvedRounds)
          : "",
  );
  let sequence = custom,
    generationError = "";
  if (applying || mode !== "custom") {
    try {
      if (applying) sequence = copiedTurnSequence(applying, teamIds);
      else if (mode !== "custom")
        sequence = generateTurnSequence(teamIds, Number(rounds), mode);
    } catch (error) {
      sequence = [];
      generationError = (error as Error).message;
    }
  }
  const committed = data.session?.turnIndex ?? 0;
  const poolSize = data.setupPoolSize ?? data.availablePool.length;
  const problem =
    sequence.length < committed ||
    sequence.slice(0, committed).some((id, i) => id !== saved[i])
      ? "Confirmed turns cannot be reassigned or removed. Edit future turns, or explicitly reset the draft."
      : generationError ||
        (applying
          ? copiedOrderProblem(
              applying,
              sequence,
              data.teams.map(({ team }) => ({
                id: team.id,
                capacity: team.capacity,
                members: data.members.filter(
                  (m) => m.membership.teamId === team.id,
                ).length,
              })),
              poolSize,
            )
          : turnSequenceStructureProblem(
              sequence,
              data.teams.map((t) => t.team),
            ));
  const sameSaved = JSON.stringify(sequence) === JSON.stringify(saved);
  const version = data.session?.version ?? 0;
  const url = `/api/admin/tournaments/${slug}/draft`;
  const groups = Array.from(
    { length: Math.ceil(sequence.length / Math.max(teamIds.length, 1)) },
    (_, i) => sequence.slice(i * teamIds.length, (i + 1) * teamIds.length),
  );
  return (
    <ReadOnlyFields>
      <div className={`draft-order-setup ${controls.fields}`}>
        <section className="draft-order-card">
          <h3>{tr("Pick order")}</h3>
          <ol
            className="draft-captain-order"
            aria-label={tr("Reviewed captain order")}
          >
            {data.teams.map(({ team, captainName }, index) => (
              <li key={team.id}>
                <span className="draft-order-position" aria-hidden="true">
                  {index + 1}
                </span>
                <div>
                  <strong>{team.name}</strong>
                  <span className="muted small">
                    {tr("Captain ")}
                    {captainName}
                  </span>
                </div>
              </li>
            ))}
          </ol>
        </section>
        {preset && (
          <label className="check-field">
            <input
              type="checkbox"
              checked={usePreset}
              onChange={(event) => {
                if (applying && !event.target.checked) {
                  setCustom(sequence);
                  setMode(applying.mode);
                  setRounds(String(applying.rounds));
                }
                setUsePreset(event.target.checked);
              }}
            />
            <span>
              {tr("Use the copied draft order")}
              {preset.mode === "custom" &&
                ` · ${tr("{count} captain teams", { count: preset.teamCount })}`}
            </span>
          </label>
        )}
        {!applying && (
          <div className="draft-order-fields">
            <label className="field">
              <span>{tr("Order mode")}</span>
              <select
                value={mode}
                onChange={(e) => {
                  const next = e.target.value as DraftOrderMode;
                  if (next === "custom") setCustom(sequence);
                  setMode(next);
                }}
              >
                <option value="snake">{tr("Snake")}</option>
                <option value="forward">{tr("Repeat forward")}</option>
                <option value="custom">{tr("Custom")}</option>
              </select>
            </label>
            {mode !== "custom" && (
              <label className="field">
                <span>{tr("Pick rounds")}</span>
                <input
                  type="number"
                  min={1}
                  max={Math.floor(maxDraftTurns / Math.max(teamIds.length, 1))}
                  value={rounds}
                  onChange={(e) => setRounds(e.target.value)}
                />
              </label>
            )}
          </div>
        )}
        {!applying && mode === "custom" && (
          <>
            <ol className="turn-editor">
              {custom.map((teamId, i) => (
                <li key={i}>
                  <label className="field">
                    <span>
                      {tr("Turn ")}
                      {i + 1}
                    </span>
                    <select
                      disabled={i < committed}
                      value={teamId}
                      onChange={(e) =>
                        setCustom(
                          custom.map((id, n) =>
                            n === i ? e.target.value : id,
                          ),
                        )
                      }
                    >
                      {data.teams.map(({ team, captainName }) => (
                        <option key={team.id} value={team.id}>
                          {team.name} — {captainName}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    className={`${controls.danger} ${controls.icon}`}
                    aria-label={tr("Remove turn {value0}", { value0: i + 1 })}
                    disabled={i < committed}
                    onClick={() => setCustom(custom.filter((_, n) => n !== i))}
                  >
                    ×
                  </button>
                </li>
              ))}
            </ol>
            <button
              className={controls.secondary}
              disabled={
                !teamIds.length ||
                custom.length + teamIds.length > maxDraftTurns
              }
              onClick={() => setCustom([...custom, ...teamIds])}
            >
              {tr("Append captain order")}
            </button>
          </>
        )}
        <div className="draft-order-summary">
          <h3>{tr("Sequence preview")}</h3>
          <span className="muted small">
            {sequence.length} {tr(" picks · ")}
            {data.setupPoolSize ?? data.availablePool.length}{" "}
            {tr(" eligible players")}
          </span>
        </div>
        {sequence.length > 0 && (
          <div
            className="draft-order-preview"
            role="region"
            aria-label={tr("Full turn sequence preview")}
            tabIndex={0}
          >
            <ol>
              {groups.map((group, i) => (
                <li key={i}>
                  <span className="muted small">
                    {(applying?.mode ?? mode) === "custom"
                      ? tr("Turns {value0}–{value1}", {
                          value0: i * teamIds.length + 1,
                          value1: i * teamIds.length + group.length,
                        })
                      : tr("Round {value0}", { value0: i + 1 })}
                  </span>
                  <ol>
                    {group.map((id, j) => {
                      const t = data.teams.find((t) => t.team.id === id);
                      return (
                        <li key={j}>
                          <span className="eyebrow">
                            {i * teamIds.length + j + 1}
                          </span>
                          <span>
                            {t?.team.name ?? tr("Unknown team")}
                            <small className="muted">{t?.captainName}</small>
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                </li>
              ))}
            </ol>
          </div>
        )}
        {problem && (
          <p className="muted small" role="status">
            {problem ===
            "The copied order requires the same number of captain teams."
              ? tr(
                  "The copied order requires the same number of captain teams.",
                )
              : tr(problem)}
          </p>
        )}
        {!applying && sequence.length - committed > poolSize && (
          <p className="notice small">
            {tr(
              "Planned turns exceed the current pool. You can save and start; each pick requires an available player.",
            )}
          </p>
        )}
        <div className="actions">
          <ConfirmMutation
            loadingFeedback="button"
            requireConfirmation={Boolean(applying)}
            className={controls.secondary}
            label={tr("Save draft configuration")}
            title={tr("Save draft configuration")}
            description={
              applying
                ? tr(
                    "Confirm the order against the new captain positions before saving.",
                  )
                : tr("Save the reviewed explicit sequence.")
            }
            disabled={Boolean(problem) || sameSaved}
            url={url}
            payload={{
              expectedVersion: version,
              confirmed: true,
              command: {
                action: "configure",
                ...(applying && { useCopiedOrder: true }),
                turnSequence: sequence,
                expectedSetupVersion: data.edition?.setupVersion ?? 0,
              },
            }}
          />
          <ConfirmMutation
            className={controls.primary}
            loadingFeedback="button"
            requireConfirmation={false}
            label={
              data.session?.state === "paused"
                ? tr("Resume draft")
                : tr("Start draft")
            }
            title={tr("Start draft")}
            description={tr(
              "Start the saved turn order. Public release remains separate.",
            )}
            disabled={!data.session || !sameSaved || Boolean(problem)}
            url={url}
            payload={{
              expectedVersion: version,
              confirmed: true,
              command: {
                action: data.session?.state === "paused" ? "resume" : "start",
              },
            }}
          />
        </div>
      </div>
    </ReadOnlyFields>
  );
}
