"use client";
import { LoadingRegion } from "./loading-region";
import { ReadOnlyFields, MutationButton } from "./staff-read-only";
import { useRef, useState } from "react";
import Link from "next/link";
import { useAppTranslations } from "@/i18n/shared";
import type { StatisticsWorkspace } from "@/lib/archive-statistics-reads";
import { canExcludeStatisticsScore } from "@/lib/archive-statistics-model";
import { fixedDecimal } from "@/lib/decimal-format";
import { ConfirmMutation } from "./confirm-mutation";
import styles from "./statistics-manager.module.css";
type Review = StatisticsWorkspace["reviews"][number];
type ExclusionReason = NonNullable<Review["excludedGames"]>[number]["reason"];
export function SourceReview({
  review,
  pools,
  busy,
  saving,
  canReviewExceptions,
  save,
}: {
  review: Review;
  pools: StatisticsWorkspace["pools"];
  busy: boolean;
  saving: boolean;
  canReviewExceptions: boolean;
  save: (body: Record<string, unknown>) => Promise<void>;
}) {
  const tr = useAppTranslations();
  const [poolId, setPool] = useState(review.poolId);
  const [included, setIncluded] = useState(
    review.games.filter((g) => g.included).map((g) => g.game.id),
  );
  const [allowUnlistedMaps, setAllowUnlisted] = useState(
    review.allowUnlistedMaps,
  );
  const [excludedScores, setExcludedScores] = useState(review.excludedScores);
  const [rosterTeamGames, setRosterTeamGames] = useState(
    review.rosterTeamGames,
  );
  const [technicalAdjudication, setTechnicalAdjudication] = useState(
    review.technicalAdjudication,
  );
  const [reasons, setReasons] = useState<Record<number, ExclusionReason>>(
    Object.fromEntries(
      (review.excludedGames ?? []).map((g) => [g.gameId, g.reason]),
    ),
  );
  const [evidenceUrl, setEvidenceUrl] = useState(review.evidenceUrl ?? "");
  const [adjudicationNote, setAdjudicationNote] = useState(
    review.adjudication?.note ?? "",
  );
  const [adjudicationEvidence, setAdjudicationEvidence] = useState(
    review.adjudication?.evidenceUrl ?? "",
  );
  const exclusionsChanged =
    JSON.stringify(excludedScores) !== JSON.stringify(review.excludedScores);
  const poolChanged =
    poolId !== review.poolId ||
    allowUnlistedMaps !== review.allowUnlistedMaps ||
    exclusionsChanged ||
    JSON.stringify(rosterTeamGames) !==
      JSON.stringify(review.rosterTeamGames) ||
    technicalAdjudication !== review.technicalAdjudication;
  return (
    <ReadOnlyFields>
      <section className={`statistics-review ${styles.reviewCard}`}>
        <div className={styles.reviewHead}>
          <h3>
            {review.offline
              ? tr("Offline source") + " · " + review.mpId
              : "MP " + review.mpId}
          </h3>
          {!review.offline && (
            <a
              className={styles.publicLinkBtn}
              href={"https://osu.ppy.sh/community/matches/" + review.mpId}
            >
              {tr("Open MP history")}
            </a>
          )}
        </div>
        {review.offline && (
          <>
            <p className="muted">
              {tr(
                "This source was reconstructed from organizer evidence. It is not an osu! MP response.",
              )}
            </p>
            {review.sourceEvidence && (
              <p>
                {tr("Offline evidence")}: {review.sourceEvidence}
                {review.sourceLabel ? " · " + review.sourceLabel : ""}
                {review.sourceCapturedOn ? " · " + review.sourceCapturedOn : ""}
              </p>
            )}
            <p>
              {tr("Covered MP links")}: {review.coveredMpIds.join(", ")}
            </p>
            {review.sourceNote && <p className="muted">{review.sourceNote}</p>}
          </>
        )}
        {!review.complete && (
          <p className="notice">
            {tr("Complete, closed MP history is required.")}
          </p>
        )}
        {review.warnings.map((w) => (
          <p className="muted" key={w}>
            {tr(w)}
          </p>
        ))}
        <label className="field">
          <span>{tr("Recorded mappool")}</span>
          <select
            aria-label={tr("Recorded mappool")}
            value={poolId}
            disabled={busy}
            onChange={(e) => {
              setPool(e.target.value);
              setIncluded([]);
            }}
          >
            <option value="">
              {tr("MP beatmaps; historical mappool unavailable")}
            </option>
            {pools.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label className="checkbox-field">
          <input
            type="checkbox"
            checked={allowUnlistedMaps}
            disabled={busy}
            onChange={(e) => {
              setAllowUnlisted(e.target.checked);
              setIncluded([]);
            }}
          />
          {tr(
            "I reviewed the MP beatmaps because the historical mappool is incomplete.",
          )}
        </label>
        {(canReviewExceptions || review.technicalAdjudication) && (
          <label className="checkbox-field">
            <input
              type="checkbox"
              checked={technicalAdjudication}
              disabled={busy || !canReviewExceptions}
              onChange={(e) => {
                setTechnicalAdjudication(e.target.checked);
                setIncluded([]);
              }}
            />
            {tr(
              "Organizer confirmed technical adjudication. Keep the recorded series score; statistics use only actual MP scores.",
            )}
          </label>
        )}
        <label className="field">
          <span>{tr("Evidence URL")}</span>
          <input
            type="url"
            value={evidenceUrl}
            disabled={busy}
            onChange={(e) => setEvidenceUrl(e.target.value)}
          />
        </label>
        {technicalAdjudication && (
          <>
            <label className="field">
              <span>{tr("Adjudication note")}</span>
              <textarea
                value={adjudicationNote}
                disabled={busy || !canReviewExceptions}
                onChange={(e) => setAdjudicationNote(e.target.value)}
              />
            </label>
            <label className="field">
              <span>{tr("Adjudication evidence URL")}</span>
              <input
                type="url"
                value={adjudicationEvidence}
                disabled={busy || !canReviewExceptions}
                onChange={(e) => setAdjudicationEvidence(e.target.value)}
              />
            </label>
          </>
        )}
        {poolChanged && (
          <p role="status">
            {tr("Save review settings before choosing games.")}
          </p>
        )}
        <p className="muted">
          {tr(
            "Select official scoring games only. Exclude warmups, aborted games and superseded replays.",
          )}
        </p>
        <p className="muted">
          {tr(
            "Exclude zero-score lobby records only after confirming that the user did not play. Keep genuine failed scores.",
          )}
        </p>
        <div className={styles.commandActions}>
          <MutationButton
            type="button"
            className={`secondary ${styles.secondaryBtn}`}
            disabled={busy || poolChanged}
            onClick={() =>
              setIncluded(
                review.games
                  .filter((g) => !g.issues.length)
                  .map((g) => g.game.id),
              )
            }
          >
            {tr("Select eligible games")}
          </MutationButton>
          <MutationButton
            className={`secondary ${styles.secondaryBtn}`}
            type="button"
            disabled={busy}
            onClick={() => setIncluded([])}
          >
            {tr("Clear selection")}
          </MutationButton>
        </div>
        <div
          className={`table-scroll ${styles.tableScroll}`}
          tabIndex={0}
          role="region"
          aria-label={tr("Review MP games")}
        >
          <table>
            <thead>
              <tr>
                <th scope="col">{tr("Include")}</th>
                <th scope="col">{tr("Game")}</th>
                <th scope="col">{tr("Beatmap")}</th>
                <th scope="col">{tr("Score records")}</th>
              </tr>
            </thead>
            <tbody>
              {review.games.map(({ game, issues, nonParticipantIds }) => (
                <tr key={game.id}>
                  <td>
                    <input
                      type="checkbox"
                      aria-label={tr("Include game") + " " + game.id}
                      checked={included.includes(game.id)}
                      disabled={busy || poolChanged || issues.length > 0}
                      onChange={(e) =>
                        setIncluded(
                          e.target.checked
                            ? [...included, game.id]
                            : included.filter((id) => id !== game.id),
                        )
                      }
                    />
                    {!included.includes(game.id) && (
                      <label className="field">
                        <span>{tr("Exclusion reason")}</span>
                        <select
                          aria-label={tr("Exclusion reason") + " " + game.id}
                          value={reasons[game.id] ?? "unknown"}
                          disabled={busy}
                          onChange={(e) =>
                            setReasons({
                              ...reasons,
                              [game.id]: e.target.value as ExclusionReason,
                            })
                          }
                        >
                          <option value="unknown">{tr("Unknown")}</option>
                          <option value="warmup">{tr("Warmup")}</option>
                          <option value="aborted">{tr("Aborted")}</option>
                          <option value="superseded-replay">
                            {tr("Superseded replay")}
                          </option>
                          <option value="post-match">
                            {tr("Post-match game")}
                          </option>
                          <option value="outside-pool">
                            {tr("Outside mappool")}
                          </option>
                          <option value="other">{tr("Other")}</option>
                        </select>
                      </label>
                    )}
                  </td>
                  <td>
                    {game.id}
                    <br />
                    <small>{game.startTime}</small>
                    {canReviewExceptions &&
                      (rosterTeamGames.includes(game.id) ||
                        issues.includes(
                          "Team colors do not identify both recorded teams.",
                        )) && (
                        <label className="checkbox-field">
                          <input
                            type="checkbox"
                            disabled={busy}
                            aria-label={
                              tr("Use verified roster teams") + " " + game.id
                            }
                            checked={rosterTeamGames.includes(game.id)}
                            onChange={(e) => {
                              setRosterTeamGames(
                                e.target.checked
                                  ? [...rosterTeamGames, game.id]
                                  : rosterTeamGames.filter(
                                      (id) => id !== game.id,
                                    ),
                              );
                              setIncluded([]);
                            }}
                          />
                          {tr(
                            "I verified team membership by UID despite incorrect lobby colors.",
                          )}
                        </label>
                      )}
                  </td>
                  <td>
                    {game.beatmap?.artist} {game.beatmap?.title}
                    <br />
                    <a href={"https://osu.ppy.sh/beatmaps/" + game.beatmapId}>
                      #{game.beatmapId}
                    </a>
                    {issues.map((s) => (
                      <p className="muted" key={s}>
                        {tr(s)}
                      </p>
                    ))}
                  </td>
                  <td>
                    <details className={styles.scoreDetails}>
                      <summary>
                        {game.scores.length} · {tr("Players")}
                      </summary>
                      {game.scores.map((s, i) => (
                        <p className="statistics-game-score" key={i}>
                          <span>
                            {tr("osu! ID")} {s.osuId ?? "—"}
                          </span>
                          <span>{s.team ?? "—"}</span>
                          <span>{s.total?.toLocaleString() ?? "—"}</span>
                          <span>
                            {s.accuracy === null
                              ? "—"
                              : fixedDecimal(s.accuracy * 100) + "%"}
                          </span>
                          <span>{s.mods.join(" ") || "NM"}</span>
                          {(canExcludeStatisticsScore(s) ||
                            (canReviewExceptions &&
                              nonParticipantIds.includes(s.osuId!))) && (
                            <label className="checkbox-field">
                              <input
                                type="checkbox"
                                aria-label={
                                  tr("Exclude score") +
                                  " " +
                                  game.id +
                                  " · " +
                                  s.osuId
                                }
                                checked={excludedScores.some(
                                  (e) =>
                                    e.gameId === game.id && e.osuId === s.osuId,
                                )}
                                disabled={busy}
                                onChange={(e) => {
                                  setExcludedScores(
                                    e.target.checked
                                      ? [
                                          ...excludedScores,
                                          {
                                            gameId: game.id,
                                            osuId: s.osuId!,
                                            ...(!canExcludeStatisticsScore(s)
                                              ? {
                                                  reason:
                                                    "non-participant" as const,
                                                }
                                              : {}),
                                          },
                                        ]
                                      : excludedScores.filter(
                                          (v) =>
                                            v.gameId !== game.id ||
                                            v.osuId !== s.osuId,
                                        ),
                                  );
                                  setIncluded([]);
                                }}
                              />
                              {canExcludeStatisticsScore(s)
                                ? tr("Exclude score")
                                : tr(
                                    "I verified this user did not play for either team. Exclude this lobby record.",
                                  )}
                            </label>
                          )}
                        </p>
                      ))}
                    </details>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <MutationButton
          type="button"
          className={styles.primaryBtn}
          aria-busy={saving}
          disabled={busy}
          onClick={() =>
            void save({
              action: "review",
              mpId: review.mpId,
              expectedVersion: review.version,
              poolId,
              included,
              allowUnlistedMaps,
              excludedScores,
              rosterTeamGames,
              adjudication: technicalAdjudication
                ? {
                    kind: "technical",
                    ...(adjudicationNote.trim()
                      ? { note: adjudicationNote.trim() }
                      : {}),
                    ...(adjudicationEvidence.trim()
                      ? { evidenceUrl: adjudicationEvidence.trim() }
                      : {}),
                  }
                : null,
              evidenceUrl: evidenceUrl.trim() || null,
              excludedGames: review.games
                .filter(({ game }) => !included.includes(game.id))
                .map(({ game }) => ({
                  gameId: game.id,
                  reason: reasons[game.id] ?? "unknown",
                })),
            })
          }
        >
          {tr("Save statistics review")}
        </MutationButton>
      </section>
    </ReadOnlyFields>
  );
}
export function StatisticsManager({
  initial,
}: {
  initial: StatisticsWorkspace;
}) {
  const tr = useAppTranslations();
  // Selection and loaded reviews commit together; a failed switch keeps the
  // previous complete context, including its title, draft and write targets.
  const [selection, setSelection] = useState({ data: initial, fixtureId: "" });
  const { data, fixtureId } = selection;
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState(""),
    [errors, setErrors] = useState<string[]>([]);
  const [activeAction, setActiveAction] = useState<string | null>(null);
  const stop = useRef(false);
  const url = "/api/admin/tournaments/" + data.slug + "/statistics";
  async function load(id: string) {
    const response = await fetch(url + "?fixture=" + encodeURIComponent(id));
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    setSelection({ data: result, fixtureId: id });
    return result as StatisticsWorkspace;
  }
  async function post(body: Record<string, unknown>, commit = true) {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    if (commit) setSelection((current) => ({ ...current, data: result }));
    return result as StatisticsWorkspace;
  }
  async function save(body: Record<string, unknown>) {
    if (busy) return;
    setActiveAction("review:" + body.mpId);
    setBusy(true);
    setErrors([]);
    setMessage("");
    try {
      await post(body);
      setMessage(tr("Statistics draft saved."));
    } catch (e) {
      setErrors([(e as Error).message]);
    } finally {
      setBusy(false);
    }
  }
  async function importSources(ids: number[]) {
    if (busy) return;
    setActiveAction("import");
    setBusy(true);
    setErrors([]);
    stop.current = false;
    let current = data;
    const failures: string[] = [];
    try {
      for (const [i, mpId] of ids.entries()) {
        if (stop.current) break;
        setMessage(
          tr("Importing MP") +
            " " +
            mpId +
            " · " +
            (i + 1) +
            " / " +
            ids.length,
        );
        try {
          current = await post(
            {
              action: "import",
              mpId,
              expectedVersion:
                current.summaries.find((s) => s.mpId === mpId)?.version ?? 0,
            },
            false,
          );
        } catch (e) {
          failures.push("MP " + mpId + ": " + tr((e as Error).message));
        }
      }
      setMessage(
        stop.current
          ? tr("Import stopped. Saved progress is retained.")
          : tr("Import complete. Review each match before publishing."),
      );
      await load(fixtureId);
    } catch {
      failures.push(tr("Connection interrupted. Reload before retrying."));
    } finally {
      setBusy(false);
      setErrors(failures);
    }
  }
  async function importOffline(body: Record<string, unknown>) {
    if (busy) return;
    setActiveAction("offline-import");
    setBusy(true);
    setErrors([]);
    setMessage("");
    try {
      await post(body);
      setMessage(
        tr(
          "Offline source imported. Review its games before publishing statistics.",
        ),
      );
      await load(fixtureId);
    } catch (e) {
      setErrors([(e as Error).message]);
    } finally {
      setBusy(false);
    }
  }
  const fixture = data.fixtures.find((f) => f.id === fixtureId);
  const versions = Object.fromEntries(
    data.summaries
      .filter((s) => s.fixtureId === fixtureId)
      .map((s) => [String(s.mpId), s.version]),
  );
  const covered = new Set(
    data.summaries.filter((s) => !s.stale).flatMap((s) => s.coveredMpIds),
  );
  const missing = data.fixtures
    .flatMap((f) => f.mpIds)
    .filter((id) => !covered.has(id));
  return (
    <div className={`statistics-workspace ${styles.workspace}`}>
      {busy &&
        activeAction !== "import" &&
        activeAction !== "publication-load" && <LoadingRegion />}
      <section className={styles.commandCard}>
        <div className={styles.commandTop}>
          <p className={styles.commandLead}>
            {tr(
              "Import MP history into a private statistics draft, review scoring games, then approve and publish. Existing match results stay unchanged.",
            )}
          </p>
          <div className={styles.commandActions}>
            <Link
              className={styles.publicLinkBtn}
              href={"/tournaments/" + data.slug + "/statistics"}
            >
              {tr("Open public statistics")}
            </Link>
            <MutationButton
              type="button"
              className={styles.primaryBtn}
              disabled={busy || !missing.length}
              onClick={() => void importSources(missing)}
            >
              {tr("Import missing MP histories")} ({missing.length})
            </MutationButton>
            {busy && (
              <MutationButton
                type="button"
                className={`secondary ${styles.secondaryBtn}`}
                onClick={() => {
                  stop.current = true;
                }}
              >
                {tr("Stop after current MP")}
              </MutationButton>
            )}
          </div>
        </div>
        <label className={`field ${styles.matchField}`}>
          <span>{tr("Match")}</span>
          <select
            aria-label={tr("Match")}
            value={fixtureId}
            disabled={busy}
            onChange={(e) => {
              const id = e.target.value;
              setErrors([]);
              setMessage("");
              setActiveAction("load");
              setBusy(true);
              void load(id)
                .catch((error) => setErrors([error.message]))
                .finally(() => setBusy(false));
            }}
          >
            <option value="">{tr("Select a match")}</option>
            {data.fixtures.map((f) => (
              <option key={f.id} value={f.id}>
                {f.stage} · {f.label} · {f.teams.join(" / ")} ·{" "}
                {f.score?.join(" : ")}
              </option>
            ))}
          </select>
        </label>
        <p role="status" className={styles.statusText}>
          {message}
        </p>
        {errors.length > 0 && (
          <ul role="alert" className="notice">
            {errors.map((e) => (
              <li key={e}>{tr(e)}</li>
            ))}
          </ul>
        )}
      </section>
      <div className={styles.tableCard}>
        <div
          className={`table-scroll ${styles.tableScroll}`}
          tabIndex={0}
          role="region"
          aria-label={tr("MP import coverage")}
        >
          <table>
            <thead>
              <tr>
                <th scope="col">{tr("Round")}</th>
                <th scope="col">{tr("Match")}</th>
                <th scope="col">{tr("MP link")}</th>
                <th scope="col">{tr("Import status")}</th>
                <th scope="col">{tr("Publication")}</th>
                <th scope="col">{tr("Actions")}</th>
              </tr>
            </thead>
            <tbody>
              {data.fixtures.flatMap((f) =>
                f.mpIds.map((mpId) => {
                  const s = data.summaries.find((s) => s.mpId === mpId);
                  const covering = data.summaries.find(
                    (candidate) =>
                      candidate.mpId !== mpId &&
                      candidate.coveredMpIds.includes(mpId),
                  );
                  const importTone = s
                    ? s.stale
                      ? "warn"
                      : s.offline
                        ? "accent"
                        : "ok"
                    : covering
                      ? "accent"
                      : undefined;
                  return (
                    <tr key={mpId}>
                      <td>{f.stage}</td>
                      <td>{f.label}</td>
                      <td>
                        <a
                          className={styles.mpLink}
                          href={"https://osu.ppy.sh/community/matches/" + mpId}
                        >
                          {mpId}
                        </a>
                      </td>
                      <td>
                        <span className={styles.pill} data-tone={importTone}>
                          {s
                            ? s.stale
                              ? tr("Archive changed")
                              : s.offline
                                ? tr("Offline source") +
                                  (s.sourceLabel ? " · " + s.sourceLabel : "")
                                : tr("Imported")
                            : covering
                              ? tr("Covered by offline source") +
                                " · MP " +
                                covering.mpId
                              : tr("Not imported")}
                        </span>
                      </td>
                      <td>
                        <div className={styles.pubCell}>
                          <span
                            className={styles.pill}
                            data-tone={s?.publishedAt ? "ok" : undefined}
                          >
                            {s?.publishedAt
                              ? tr("Published")
                              : tr("Unpublished")}
                          </span>
                          {s?.publishedAt && s.changes && (
                            <span className={styles.pill} data-tone="warn">
                              {tr("Unpublished changes")}
                            </span>
                          )}
                        </div>
                      </td>
                      <td>
                        <MutationButton
                          className={`secondary ${styles.rowBtn}`}
                          type="button"
                          disabled={busy || Boolean(covering)}
                          onClick={() => void importSources([mpId])}
                        >
                          {s ? tr("Refresh MP") : tr("Import MP")}
                        </MutationButton>
                      </td>
                    </tr>
                  );
                }),
              )}
            </tbody>
          </table>
        </div>
      </div>
      {fixture && (
        <section className={styles.fixtureSection}>
          <h2 className={styles.fixtureTitle}>
            {fixture.label} · {fixture.teams.join(" / ")} ·{" "}
            {fixture.score?.join(" : ")}
          </h2>
          <OfflineImport
            key={fixture.id}
            fixture={fixture}
            versions={versions}
            busy={busy}
            importOffline={importOffline}
          />
          {data.reviews.map((review) => (
            <SourceReview
              key={review.mpId + ":" + review.version}
              review={review}
              pools={data.pools}
              busy={busy}
              saving={busy && activeAction === "review:" + review.mpId}
              canReviewExceptions={data.canPublish}
              save={save}
            />
          ))}
          {data.blockers.length > 0 && (
            <ul className="notice">
              {data.blockers.map((s) => (
                <li key={s}>{tr(s)}</li>
              ))}
            </ul>
          )}
          {data.canPublish && (
            <div className={styles.pubBar}>
              <ConfirmMutation
                className={styles.primaryBtn}
                loadingFeedback="button"
                label={tr("Approve & publish statistics")}
                confirmLabel={tr("Approve & publish statistics")}
                title={tr("Approve & publish statistics")}
                description={tr(
                  "Publish reviewed scoring games. Every MP link must be imported. Keep the recorded result, including any explicitly confirmed technical adjudication.",
                )}
                url={url}
                payload={{
                  action: "publish",
                  fixtureId,
                  expectedVersions: versions,
                  confirmed: true,
                }}
                disabled={busy || data.blockers.length > 0}
                onSuccess={async () => {
                  setBusy(true);
                  setActiveAction("publication-load");
                  setMessage("");
                  try {
                    await load(fixtureId);
                  } catch (error) {
                    setErrors([(error as Error).message]);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <dl className="detail-list">
                  <div>
                    <dt>{tr("Match")}</dt>
                    <dd>
                      {fixture.label} · {fixture.teams.join(" / ")}
                    </dd>
                  </div>
                  {fixture.score && (
                    <div>
                      <dt>{tr("Score")}</dt>
                      <dd>{fixture.score.join(" : ")}</dd>
                    </div>
                  )}
                </dl>
              </ConfirmMutation>
              <ConfirmMutation
                className={styles.dangerBtn}
                destructive
                loadingFeedback="button"
                label={tr("Withdraw statistics")}
                confirmLabel={tr("Withdraw statistics")}
                title={tr("Withdraw statistics")}
                description={tr(
                  "Hide this match's published statistics. Its historical result remains visible.",
                )}
                url={url}
                payload={{
                  action: "withdraw",
                  fixtureId,
                  expectedVersions: versions,
                  confirmed: true,
                }}
                disabled={
                  busy ||
                  !data.summaries.some(
                    (s) => s.fixtureId === fixtureId && s.publishedAt,
                  )
                }
                onSuccess={async () => {
                  setBusy(true);
                  setActiveAction("publication-load");
                  setMessage("");
                  try {
                    await load(fixtureId);
                  } catch (error) {
                    setErrors([(error as Error).message]);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <dl className="detail-list">
                  <div>
                    <dt>{tr("Match")}</dt>
                    <dd>
                      {fixture.label} · {fixture.teams.join(" / ")}
                    </dd>
                  </div>
                  {fixture.score && (
                    <div>
                      <dt>{tr("Score")}</dt>
                      <dd>{fixture.score.join(" : ")}</dd>
                    </div>
                  )}
                </dl>
              </ConfirmMutation>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function OfflineImport({
  fixture,
  versions,
  busy,
  importOffline,
}: {
  fixture: StatisticsWorkspace["fixtures"][number];
  versions: Record<string, number>;
  busy: boolean;
  importOffline: (body: Record<string, unknown>) => Promise<void>;
}) {
  const tr = useAppTranslations();
  const [mpId, setMpId] = useState(String(fixture.mpIds[0] ?? ""));
  const [covered, setCovered] = useState<number[]>(fixture.mpIds.slice(0, 1));
  const [record, setRecord] = useState("");
  const [evidenceUrl, setEvidenceUrl] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const selected = Number(mpId);
  return (
    <details className={`statistics-review ${styles.disclosure}`}>
      <summary>{tr("Import offline source")}</summary>
      <div className={styles.disclosureBody}>
        <p className="muted">
          {tr(
            "Use a reviewed organizer record when the recorded MP room is unavailable. The source stays marked as offline evidence and is never presented as an osu! response.",
          )}
        </p>
        <label className="field">
          <span>{tr("MP link")}</span>
          <select
            aria-label={tr("MP link")}
            value={mpId}
            disabled={busy}
            onChange={(event) => {
              const next = Number(event.target.value);
              setMpId(event.target.value);
              setCovered((current) =>
                current.includes(next) ? current : [...current, next],
              );
            }}
          >
            {fixture.mpIds.map((id) => (
              <option key={id} value={id}>
                {id}
              </option>
            ))}
          </select>
        </label>
        <fieldset className="field">
          <legend>{tr("Covered MP links")}</legend>
          {fixture.mpIds.map((id) => (
            <label className="checkbox-field" key={id}>
              <input
                type="checkbox"
                checked={covered.includes(id)}
                disabled={busy || id === selected}
                onChange={(event) =>
                  setCovered(
                    event.target.checked
                      ? [...covered, id]
                      : covered.filter((value) => value !== id),
                  )
                }
              />
              {id}
            </label>
          ))}
        </fieldset>
        <label className="field">
          <span>{tr("Offline match record (JSON)")}</span>
          <input
            type="file"
            accept="application/json,.json"
            disabled={busy}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              void file.text().then(setRecord);
            }}
          />
          <textarea
            value={record}
            disabled={busy}
            placeholder={tr("Paste the organizer match record here.")}
            onChange={(event) => setRecord(event.target.value)}
          />
        </label>
        <label className="field">
          <span>{tr("Evidence URL")}</span>
          <input
            type="url"
            value={evidenceUrl}
            disabled={busy}
            onChange={(event) => setEvidenceUrl(event.target.value)}
          />
        </label>
        <label className="field">
          <span>{tr("Offline source note")}</span>
          <textarea
            value={note}
            disabled={busy}
            onChange={(event) => setNote(event.target.value)}
          />
        </label>
        {error && <p role="alert">{tr(error)}</p>}
        <div>
          <MutationButton
            type="button"
            className={styles.primaryBtn}
            disabled={busy || !record.trim() || !selected}
            onClick={() => {
              let parsed: unknown;
              try {
                parsed = JSON.parse(record);
              } catch {
                setError("The offline record is not valid JSON.");
                return;
              }
              setError("");
              void importOffline({
                action: "importOffline",
                fixtureId: fixture.id,
                mpId: selected,
                coveredMpIds: covered,
                expectedVersion: versions[String(selected)] ?? 0,
                record: parsed,
                evidenceUrl: evidenceUrl.trim() || null,
                ...(note.trim() ? { note: note.trim() } : {}),
                confirmed: true,
              });
            }}
          >
            {tr("Import offline source")}
          </MutationButton>
        </div>
      </div>
    </details>
  );
}
