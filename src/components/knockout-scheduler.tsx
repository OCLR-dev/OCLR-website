"use client";

import { useId, useState, type FormEvent } from "react";
import { useAppTranslations } from "@/i18n/shared";
import type { FixtureWorkspace } from "@/lib/fixture-reads";
import type { KnockoutPreview } from "@/lib/fixture-write-contracts";
import { knockoutWaveCount } from "@/lib/knockout-model";
import { KnockoutDelete } from "./knockout-delete";
import { ConfirmMutation } from "./confirm-mutation";
import { jsonMutationRequest } from "./json-mutation-request";
import { PendingButtonLabel } from "./pending-button-label";
import styles from "./knockout-scheduler.module.css";

export function KnockoutScheduler({
  slug,
  data,
}: {
  slug: string;
  data: FixtureWorkspace;
}) {
  const tr = useAppTranslations();
  const sourceStages = data.stages.filter(
    ({ groupsPublishedAt, groupConfiguration, kind }) =>
      kind === "group" &&
      groupsPublishedAt &&
      [2, 4].includes(groupConfiguration?.groups.length ?? 0) &&
      groupConfiguration!.groups.every((group) => group.teamIds.length >= 3),
  );
  const rounds = data.rounds
    .filter((item) => item.stage === "knockout")
    .map(({ round }) => round);
  const planned = [
    ...new Set(
      data.fixtures.flatMap((f) =>
        f.groupSeeds &&
        f.status === "scheduled" &&
        !f.homeTeamId &&
        !f.awayTeamId &&
        !f.homeSourceId &&
        !f.awaySourceId
          ? rounds.filter((r) => r.id === f.roundId).map((r) => r.stageId)
          : [],
      ),
    ),
  ];
  const url = `/api/admin/tournaments/${slug}/matches`;
  return (
    <div className={styles.tools}>
      <details className={`panel ${styles.panel}`}>
        <summary>{tr("Automatic knockout allocation")}</summary>
        {sourceStages.length && rounds.length ? (
          <KnockoutForm
            url={url}
            sourceStages={sourceStages}
            rounds={rounds}
            teams={data.teams}
          />
        ) : (
          <p className="muted small">
            {tr(
              "Publish two or four groups of at least three teams and configure knockout rounds.",
            )}
          </p>
        )}
      </details>
      <KnockoutDelete data={data} url={url} />
      {planned.map((stageId, index) => (
        <ConfirmMutation
          key={stageId}
          label={
            planned.length === 1
              ? tr("Apply group rankings")
              : tr("Apply group rankings to bracket {value0}", {
                  value0: index + 1,
                })
          }
          title={tr("Apply group rankings")}
          description={tr(
            "Fill the seeded slots using the final published group rankings.",
          )}
          url={url}
          payload={{
            action: "resolve_knockout_seeds",
            knockoutStageId: stageId,
            confirmed: true,
          }}
        />
      ))}
    </div>
  );
}

function KnockoutForm({
  url,
  sourceStages,
  rounds,
  teams,
}: {
  url: string;
  sourceStages: FixtureWorkspace["stages"];
  rounds: FixtureWorkspace["rounds"][number]["round"][];
  teams: FixtureWorkspace["teams"];
}) {
  const tr = useAppTranslations();
  const id = useId();
  const [sourceId, setSource] = useState(sourceStages[0].id);
  const [pairing, setPairing] = useState(0);
  const [drawnPairing, setDrawnPairing] = useState("");
  const [targetId, setTarget] = useState(rounds[0].stageId);
  const [overrides, setOverrides] = useState<string[]>([]);
  const [pending, setPending] = useState(false);
  const [preview, setPreview] = useState<KnockoutPreview>();
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const source =
    sourceStages.find((stage) => stage.id === sourceId) ?? sourceStages[0];
  const groups = source.groupConfiguration!.groups;
  const groupPairs =
    groups.length === 4
      ? [
          [
            [0, 1],
            [2, 3],
          ],
          [
            [0, 2],
            [1, 3],
          ],
          [
            [0, 3],
            [1, 2],
          ],
        ]
      : [[[0, 1]]];
  const pairingLabels = groupPairs.map((choice) =>
    choice
      .map(([a, b]) => `${groups[a].name} ${tr("vs")} ${groups[b].name}`)
      .join(" · "),
  );
  const availableRounds = rounds
    .filter((r) => r.stageId === targetId)
    .toSorted((a, b) => a.position - b.position);
  const destinations = Array.from(
    { length: knockoutWaveCount(groups.length / 2) },
    (_, index) =>
      overrides[index] ||
      availableRounds[Math.min(index, availableRounds.length - 1)]?.id ||
      "",
  );
  const pairs = groupPairs[pairing].map(([a, b]) => [
    groups[a].key,
    groups[b].key,
  ]);
  const fields = { stageId: source.id, pairs, roundIds: destinations };

  function invalidate() {
    setPreview(undefined);
    setError("");
    setSaved(false);
    setDrawnPairing("");
  }
  async function requestPreview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    invalidate();
    setPending(true);
    try {
      const res = await jsonMutationRequest(url, {
        ...fields,
        action: "preview_knockout",
      });
      const result = await res.json();
      if (!res.ok) throw new Error(result.error);
      setPreview(result);
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "The action could not be completed.",
      );
    } finally {
      setPending(false);
    }
  }
  function slotLabel(slot: KnockoutPreview["matches"][number]["home"]) {
    if ("match" in slot)
      return slot.outcome === "winner"
        ? tr("Winner of match {value0}", { value0: slot.match })
        : tr("Loser of match {value0}", { value0: slot.match });
    return (
      teams.find((t) => t.id === slot.teamId)?.name ??
      tr("{group} · Rank {rank}", { group: slot.groupName, rank: slot.rank })
    );
  }
  return (
    <div className={styles.body}>
      <form className={styles.body} onSubmit={requestPreview}>
        <fieldset className={styles.fields} disabled={pending}>
          {sourceStages.length > 1 && (
            <label className="field">
              <span>{tr("Group Stage")}</span>
              <select
                value={source.id}
                onChange={(e) => {
                  setSource(e.target.value);
                  setPairing(0);
                  invalidate();
                }}
              >
                {sourceStages.map((stage) => (
                  <option key={stage.id} value={stage.id}>
                    {stage.groupConfiguration?.groups
                      .map((group) => group.name)
                      .join(" / ")}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className={groupPairs.length > 1 ? styles.pairing : undefined}>
            <label className="field">
              <span>{tr("Group pairings")}</span>
              <select
                value={pairing}
                onChange={(e) => {
                  setPairing(Number(e.target.value));
                  invalidate();
                }}
              >
                {pairingLabels.map((label, index) => (
                  <option key={index} value={index}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            {groupPairs.length > 1 && (
              <>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => {
                    const index = Math.floor(Math.random() * groupPairs.length);
                    setPairing(index);
                    invalidate();
                    setDrawnPairing(pairingLabels[index]);
                  }}
                >
                  {tr("Randomize group pairings")}
                </button>
                <output className="sr-only">
                  {drawnPairing &&
                    tr("Drawn group pairings {pairings}", {
                      pairings: drawnPairing,
                    })}
                </output>
              </>
            )}
          </div>
          {availableRounds.length !== rounds.length && (
            <label className="field">
              <span>{tr("Knockout Stage")}</span>
              <select
                value={targetId}
                onChange={(e) => {
                  setTarget(e.target.value);
                  setOverrides([]);
                  invalidate();
                }}
              >
                {[...new Set(rounds.map((r) => r.stageId))].map((stageId) => (
                  <option key={stageId} value={stageId}>
                    {rounds
                      .filter((r) => r.stageId === stageId)
                      .map((r) => r.name)
                      .join(" / ")}
                  </option>
                ))}
              </select>
            </label>
          )}
          {destinations.map((roundId, index) => (
            <label className="field" key={index}>
              <span>{tr("Knockout wave {value0}", { value0: index + 1 })}</span>
              <select
                value={roundId}
                onChange={(e) => {
                  setOverrides(
                    destinations.map((value, i) =>
                      i === index ? e.target.value : value,
                    ),
                  );
                  invalidate();
                }}
              >
                {availableRounds.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </fieldset>
        <div className="actions">
          <button
            type="submit"
            className="secondary"
            disabled={pending || destinations.some((round) => !round)}
          >
            <PendingButtonLabel pending={pending}>
              {tr("Preview knockout fixtures")}
            </PendingButtonLabel>
          </button>
        </div>
      </form>
      {error && (
        <p className="notice error-text" role="alert">
          {tr(error)}
        </p>
      )}
      {saved && <p role="status">{tr("Knockout fixtures created.")}</p>}
      {preview && (
        <section aria-labelledby={id} className={styles.body}>
          <h3 id={id}>{tr("Preview knockout fixtures")}</h3>
          <ol className={styles.preview}>
            {preview.matches.map((m) => (
              <li key={m.label}>
                <span className="muted small">
                  {m.label} · {rounds.find((r) => r.id === m.roundId)?.name}
                </span>
                <strong>
                  {slotLabel(m.home)} {tr("vs")} {slotLabel(m.away)}
                </strong>
              </li>
            ))}
          </ol>
          <div className="actions">
            <ConfirmMutation
              key={preview.fingerprint}
              className="primary"
              label={tr("Create knockout fixtures")}
              title={tr("Create knockout fixtures")}
              description={tr("Create these fixtures as unpublished drafts.")}
              url={url}
              payload={{
                ...fields,
                action: "create_knockout",
                confirmed: true,
                expectedFingerprint: preview.fingerprint,
              }}
              onSuccess={() => {
                setPreview(undefined);
                setSaved(true);
              }}
            />
          </div>
        </section>
      )}
    </div>
  );
}
