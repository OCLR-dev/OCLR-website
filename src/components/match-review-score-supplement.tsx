"use client";

import { useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import { supplementalMatchScoreSchema } from "@/lib/match-model";
import type { MatchReview } from "@/lib/result-review";
import { ConfirmMutation } from "./confirm-mutation";
import { ModPillPicker } from "./mod-pill-picker";
import styles from "./match-review.module.css";

const emptyScore = {
  gameId: "",
  osuId: "",
  total: "",
  team: "",
  slot: "",
  accuracy: "",
  combo: "",
  passed: "",
  mods: "",
  great: "",
  ok: "",
  meh: "",
  miss: "",
  evidence: "",
};
const optionalNumber = (value: string) => (value === "" ? null : Number(value));

export function MatchScoreSupplement({
  data,
  url,
}: {
  data: MatchReview;
  url: string;
}) {
  const tr = useAppTranslations();
  const [draft, setDraft] = useState(emptyScore);
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID());
  const { context, current, published, scoreSupplementGames: games } = data;
  const active = current?.proposal?.scoreSupplement;
  const state = context.result;
  const selectedGame = games?.find(
    (game) => game.gameId === Number(draft.gameId),
  );
  const roster = published?.proposal?.rosterSnapshot ?? [];
  const availableTeams = context.teams.map((team) => ({
    ...team,
    members: team.members.filter(
      (member) =>
        roster.some(
          (group) =>
            group.teamId === team.id && group.osuIds.includes(member.osuId),
        ) && !selectedGame?.scoredOsuIds.includes(member.osuId),
    ),
  }));
  const accuracy = optionalNumber(draft.accuracy);
  const hitCounts = {
    great: optionalNumber(draft.great),
    ok: optionalNumber(draft.ok),
    meh: optionalNumber(draft.meh),
    miss: optionalNumber(draft.miss),
  };
  const parsed = supplementalMatchScoreSchema.safeParse({
    gameId: Number(draft.gameId),
    osuId: Number(draft.osuId),
    total: optionalNumber(draft.total),
    team: draft.team,
    slot: optionalNumber(draft.slot),
    accuracy: accuracy === null ? null : accuracy / 100,
    combo: optionalNumber(draft.combo),
    passed: draft.passed === "" ? null : draft.passed === "passed",
    mods:
      draft.mods.trim().toUpperCase() === "NM"
        ? []
        : [
            ...new Set(
              draft.mods
                .toUpperCase()
                .split(/[\s,]+/)
                .filter(Boolean),
            ),
          ],
    ...(Object.values(hitCounts).some((count) => count !== null)
      ? { hitCounts }
      : {}),
    evidence: draft.evidence,
  });
  const canPropose =
    !!games?.length &&
    context.canRecord &&
    context.fixture.status !== "cancelled" &&
    state &&
    published &&
    (state.currentRevision === published.revision || state.state === "draft");
  const update = (field: keyof typeof emptyScore, value: string) => {
    setDraft((previous) => ({
      ...previous,
      [field]: value,
      ...(field === "gameId" ? { osuId: "" } : {}),
    }));
    setRequestKey(crypto.randomUUID());
  };
  const numberField = (
    field: keyof typeof emptyScore,
    label: string,
    max?: number,
    step = "1",
  ) => (
    <label className="field" key={field}>
      {label}
      <input
        type="number"
        min="0"
        max={max}
        step={step}
        required={field === "total"}
        value={draft[field]}
        onChange={(event) => update(field, event.target.value)}
      />
    </label>
  );
  return (
    <>
      {active && state?.state !== "draft" && (
        <details
          className={styles.supplementDrawer}
          open={current?.revision !== published?.revision || undefined}
        >
          <summary>
            <span className={styles.drawerTitleGroup}>
              <span>{tr("Supplemental player scores")}</span>
              <span className={styles.drawerCount}>{active.scores.length}</span>
            </span>
          </summary>
          <ul className={styles.supplementList}>
            {active.scores.map((score) => {
              const player = context.teams
                .flatMap((team) => team.members)
                .find((member) => member.osuId === score.osuId);
              return (
                <li
                  key={`${score.gameId}:${score.osuId}`}
                  className={styles.supplementCard}
                >
                  <div className={styles.supplementCardHead}>
                    <div className={styles.supplementIdentity}>
                      <strong>{player?.username ?? score.osuId}</strong>
                      <span
                        className={styles.sideTag}
                        data-side={score.team}
                      >
                        {score.team === "red"
                          ? tr("Red team")
                          : tr("Blue team")}
                      </span>
                      <span className={styles.codeChip}>
                        {score.mods.join(" ") || "NM"}
                      </span>
                      <span
                        className={styles.passTag}
                        data-pass={
                          score.passed === null
                            ? "unknown"
                            : score.passed
                              ? "pass"
                              : "fail"
                        }
                      >
                        {score.passed === null
                          ? tr("Not recorded")
                          : score.passed
                            ? tr("Pass")
                            : tr("Fail")}
                      </span>
                    </div>
                    <strong className={styles.supplementScoreValue}>
                      {score.total.toLocaleString(tr.locale)}
                    </strong>
                  </div>
                  <div className={styles.supplementMetrics}>
                    <span>{tr("Game {value0}", { value0: score.gameId })}</span>
                    <span>
                      {tr("Lobby slot")} {score.slot ?? "—"}
                    </span>
                    <span>
                      {tr("Accuracy")}{" "}
                      {score.accuracy === null
                        ? "—"
                        : (score.accuracy * 100).toLocaleString(tr.locale, {
                            maximumFractionDigits: 4,
                          }) + "%"}
                    </span>
                    <span>
                      {tr("Combo")} {score.combo ?? "—"}
                    </span>
                    <span>
                      {[
                        score.hitCounts?.great,
                        score.hitCounts?.ok,
                        score.hitCounts?.meh,
                        score.hitCounts?.miss,
                      ]
                        .map((count) => count ?? "—")
                        .join(" / ")}
                    </span>
                  </div>
                  <p className={styles.supplementEvidence}>{score.evidence}</p>
                </li>
              );
            })}
          </ul>
        </details>
      )}
      {canPropose && (
        <ConfirmMutation
          className={`secondary ${styles.supplementBtn}`}
          label={tr("Supplement player score")}
          title={tr("Supplement player score")}
          description={tr(
            "Add a missing score from referee evidence. Review and publish the new revision to show it publicly.",
          )}
          confirmLabel={tr("Submit proposed result")}
          canConfirm={
            parsed.success &&
            !!draft.mods.trim() &&
            availableTeams.some((team) =>
              team.members.some((player) => player.osuId === parsed.data.osuId),
            )
          }
          url={url}
          payload={{
            action: "submit_score_supplement",
            requestKey,
            confirmed: true,
            expectedVersion: state.version,
            expectedFixtureVersion: context.fixture.version,
            publishedRevision: published.revision,
            score: parsed.data,
          }}
          onSuccess={() => {
            setDraft(emptyScore);
            setRequestKey(crypto.randomUUID());
          }}
        >
          <div className="form-stack">
            <label className="field">
              {tr("Game")}
              <select
                required
                value={draft.gameId}
                onChange={(event) => update("gameId", event.target.value)}
              >
                <option value="">{tr("Select a game")}</option>
                {games.map((game) => (
                  <option key={game.gameId} value={game.gameId}>
                    {game.title ? `${game.title} · ` : ""}
                    {game.gameId}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              {tr("Player")}
              <select
                required
                value={draft.osuId}
                disabled={!selectedGame}
                onChange={(event) => update("osuId", event.target.value)}
              >
                <option value="">{tr("Select player")}</option>
                {availableTeams.map(
                  (team) =>
                    team.members.length > 0 && (
                      <optgroup key={team.id} label={team.name}>
                        {team.members.map((player) => (
                          <option key={player.osuId} value={player.osuId}>
                            {player.username}
                          </option>
                        ))}
                      </optgroup>
                    ),
                )}
              </select>
            </label>
            <div className={styles.supplementFieldGrid}>
              {numberField("total", tr("Score"))}
              <label className="field">
                {tr("Lobby side")}
                <select
                  required
                  value={draft.team}
                  onChange={(event) => update("team", event.target.value)}
                >
                  <option value="">{tr("Select a side")}</option>
                  <option value="red">{tr("Red team")}</option>
                  <option value="blue">{tr("Blue team")}</option>
                </select>
              </label>
              {numberField("slot", tr("Lobby slot"), 15)}
              <div className={`field ${styles.supplementModsField}`}>
                <span>{tr("Mods")}</span>
                <ModPillPicker
                  mods={
                    draft.mods.trim().toUpperCase() === "NM"
                      ? []
                      : draft.mods
                          .toUpperCase()
                          .split(/[\s,]+/)
                          .filter(Boolean)
                  }
                  onChange={(next) =>
                    update("mods", next.length ? next.join(", ") : "NM")
                  }
                  ariaLabel={tr("Mods")}
                />
                <label className="field">
                  {tr("Mod codes")}
                  <input
                    maxLength={100}
                    value={draft.mods}
                    onChange={(event) => update("mods", event.target.value)}
                  />
                </label>
              </div>
              <label className="field">
                {tr("Status")}
                <select
                  value={draft.passed}
                  onChange={(event) => update("passed", event.target.value)}
                >
                  <option value="">{tr("Not recorded")}</option>
                  <option value="passed">{tr("Pass")}</option>
                  <option value="failed">{tr("Fail")}</option>
                </select>
              </label>
              {numberField("accuracy", tr("Accuracy (%)"), 100, "any")}
              {numberField("combo", tr("Combo"))}
              {(
                [
                  ["great", "300"],
                  ["ok", "100"],
                  ["meh", "50"],
                  ["miss", tr("Miss")],
                ] as const
              ).map(([field, label]) => numberField(field, label))}
            </div>
            <label className="field">
              {tr("Referee evidence (staff only)")}
              <textarea
                required
                maxLength={1000}
                value={draft.evidence}
                onChange={(event) => update("evidence", event.target.value)}
              />
            </label>
          </div>
        </ConfirmMutation>
      )}
    </>
  );
}
