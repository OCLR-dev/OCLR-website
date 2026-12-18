"use client";

import { ReadOnlyFields } from "./staff-read-only";
import { useEffect, useRef, useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import type { MatchImportPreviewResponse } from "@/lib/match-result-write-contracts";
import { formatDate } from "@/lib/editions";
import { ConfirmMutation } from "./confirm-mutation";
import styles from "./match-source-completion.module.css";

export function MatchSourceCompletion({
  slug,
  fixtureId,
  canManage,
}: {
  slug: string;
  fixtureId: string;
  canManage: boolean;
}) {
  const tr = useAppTranslations();
  const [match, setMatch] = useState("");
  const [data, setData] = useState<MatchImportPreviewResponse | null>(null);
  const [home, setHome] = useState(""),
    [away, setAway] = useState("");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [requestKey, setKey] = useState(() => crypto.randomUUID());
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const url = `/api/admin/tournaments/${slug}/matches/${fixtureId}/imports`;
  async function preview() {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError("");
    setData(null);
    try {
      const response = await fetch(`${url}/preview`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ match }),
        signal: controller.signal,
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.error ?? "The action could not be completed.");
      if (controller.signal.aborted) return;
      setData(result);
      setHome(result.suggested.homeTeamId ?? "");
      setAway(result.suggested.awayTeamId ?? "");
      setKey(crypto.randomUUID());
    } catch (e) {
      if (!controller.signal.aborted)
        setError(
          e instanceof Error ? e.message : "The action could not be completed.",
        );
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  return (
    <ReadOnlyFields>
      <section
        className={`match-source-completion ${styles.root}`}
        aria-label={tr("MP source preview")}
      >
        <p className={styles.helperLine}>
          {tr(
            "MP data is a completion preview only. Confirm teams, then submit for review and Admin approval before publication.",
          )}{" "}
          {tr("Reporting needs two finalized, published teams.")}
        </p>
        <form
          className={styles.lookupForm}
          onSubmit={(e) => {
            e.preventDefault();
            void preview();
          }}
        >
          <label className="field">
            <span>{tr("osu! MP link or match ID")}</span>
            <input
              maxLength={250}
              value={match}
              placeholder="https://osu.ppy.sh/community/matches/…"
              onChange={(e) => {
                request.current?.abort();
                setMatch(e.target.value);
                setData(null);
                setBusy(false);
                setError("");
              }}
            />
          </label>
          <button
            type="submit"
            className="primary"
            disabled={busy || !match.trim()}
          >
            {busy ? tr("Loading…") : tr("Preview MP source")}
          </button>
        </form>
        {error && (
          <p role="alert" className="notice error-text">
            {tr(error)}
          </p>
        )}
        {data && (
          <div className={styles.previewCard}>
            <div className={styles.previewHead}>
              <h2>{data.source.match.title || `MP #${data.source.match.id}`}</h2>
              <a
                className={styles.mpLink}
                href={`https://osu.ppy.sh/community/matches/${data.source.match.id}`}
                target="_blank"
                rel="noreferrer"
              >
                {tr("MP #")}
                {data.source.match.id} {"↗"}
              </a>
            </div>
            <dl className={`source-match-facts ${styles.factsGrid}`}>
              <div>
                <dt>{tr("Fixture label")}</dt>
                <dd>{data.fixture.label}</dd>
              </div>
              <div>
                <dt>{tr("Scheduled date and time")}</dt>
                <dd>
                  {tr(
                    formatDate(
                      data.fixture.scheduledAt,
                      data.fixture.timeZone,
                      tr.locale,
                    ),
                  )}
                </dd>
              </div>
              <div>
                <dt>{tr("Actual match starts")}</dt>
                <dd>
                  {tr(
                    formatDate(
                      data.source.match.startTime,
                      data.fixture.timeZone,
                      tr.locale,
                    ),
                  )}
                </dd>
              </div>
              <div>
                <dt>{tr("Actual match ends")}</dt>
                <dd>
                  {tr(
                    formatDate(
                      data.source.match.endTime,
                      data.fixture.timeZone,
                      tr.locale,
                    ),
                  )}
                </dd>
              </div>
            </dl>
            <p className={styles.helperLine}>
              {tr("Actual match times do not overwrite the scheduled time.")}
            </p>
            {data.source.warnings.map((warning, i) => (
              <p className={styles.warnAlert} key={i}>
                {warning}
              </p>
            ))}
            {!data.unique && (
              <p className={styles.warnAlert}>
                {tr(
                  "Team matching is ambiguous. Select teams explicitly and review unmatched players.",
                )}
              </p>
            )}
            <div className={styles.teamGrid}>
              {(["home", "away"] as const).map((side) => (
                <div className={styles.teamCard} data-side={side} key={side}>
                  <label className="field">
                    <span>
                      {side === "home" ? tr("Home team") : tr("Away team")}
                    </span>
                    <select
                      aria-label={
                        side === "home" ? tr("Home team") : tr("Away team")
                      }
                      value={side === "home" ? home : away}
                      disabled={
                        !canManage ||
                        Boolean(
                          side === "home"
                            ? data.fixture.homeTeamId
                            : data.fixture.awayTeamId,
                        )
                      }
                      onChange={(e) =>
                        (side === "home" ? setHome : setAway)(e.target.value)
                      }
                    >
                      <option value="">{tr("Team TBD")}</option>
                      {data.teams.map((team) => (
                        <option key={team.id} value={team.id}>
                          {team.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              ))}
            </div>

            <details className={styles.drawer}>
              <summary>{tr("Players and game scores")}</summary>
              <div className={styles.drawerBody}>
                <div className={`table-scroll ${styles.tableWrap}`}>
                  <table>
                    <thead>
                      <tr>
                        <th>{tr("Player")}</th>
                        <th>{tr("Teams")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.attribution.map((p) => (
                        <tr key={p.osuId}>
                          <th>{p.osuId}</th>
                          <td>
                            {p.teamIds
                              .map(
                                (id) =>
                                  data.teams.find((t) => t.id === id)?.name,
                              )
                              .join(", ") || "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {data.source.games.map((game) => (
                  <div
                    key={game.id}
                    className={`source-game ${styles.sourceGame}`}
                  >
                    <h3>
                      #{game.id} ·{" "}
                      {game.beatmap?.title ?? game.beatmapId ?? "—"}
                    </h3>
                    {game.problems.length > 0 && (
                      <p className={styles.helperLine}>
                        {game.problems.join(" · ")}
                      </p>
                    )}
                    <div className={`table-scroll ${styles.tableWrap}`}>
                      <table>
                        <thead>
                          <tr>
                            <th>{tr("Player")}</th>
                            <th className={styles.numCol}>{tr("Score")}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {game.scores.map((s, i) => (
                            <tr key={i}>
                              <th>{s.osuId ?? "—"}</th>
                              <td className={styles.numCol}>
                                {s.total !== null && s.total !== undefined
                                  ? s.total.toLocaleString("en-US")
                                  : "—"}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </div>
            </details>
            {canManage && (
              <div className={styles.confirmRow}>
                <ConfirmMutation
                  loadingFeedback="button"
                  className="primary"
                  label={tr("Confirm teams & import source")}
                  title={tr("Confirm teams & import source")}
                  description={tr(
                    "MP data is a completion preview only. Confirm teams, then submit for review and Admin approval before publication.",
                  )}
                  url={url}
                  canConfirm={Boolean(home && away && home !== away)}
                  payload={{
                    match,
                    requestKey,
                    expectedVersion: data.expectedVersion,
                    expectedFixtureVersion: data.expectedFixtureVersion,
                    confirmed: true,
                    completion: {
                      homeTeamId: home,
                      awayTeamId: away,
                      sourceFingerprint: data.source.fingerprint,
                    },
                  }}
                  onError={setError}
                >
                  <p>{data.fixture.label}</p>
                  <p>
                    {data.teams.find((t) => t.id === home)?.name ??
                      tr("Team TBD")}{" "}
                    {tr(" vs")}{" "}
                    {data.teams.find((t) => t.id === away)?.name ??
                      tr("Team TBD")}
                  </p>
                </ConfirmMutation>
              </div>
            )}
          </div>
        )}
      </section>
    </ReadOnlyFields>
  );
}
