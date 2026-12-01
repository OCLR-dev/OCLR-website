"use client";

import { displayTimeZone } from "@/lib/edition-time";
import { InfoNote } from "@/components/info-note";

import { LoadingRegion } from "./loading-region";
import {
  ReadOnlyFields,
  MutationButton,
  useStaffReadOnly,
} from "./staff-read-only";
import { useId, useMemo, useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import { awardTierLabel } from "@/lib/award-tiers";
import type { awardWorkspace } from "@/lib/award-reads";
import type { AwardWeek, AwardPolicy as Policy } from "@/lib/award-model";
import { ZonedDateInput } from "./zoned-date-input";
import Link from "./pending-link";
import { Avatar } from "./avatar";
import { AwardPolicy } from "./award-policy";
import { RoundRatings } from "./round-ratings";
import { AwardTable } from "./award-table";
import styles from "./award-manager.module.css";
type Data = Awaited<ReturnType<typeof awardWorkspace>>;
export function AwardManager({ initial }: { initial: Data }) {
  const readOnly = useStaffReadOnly();
  const tr = useAppTranslations();
  const configFormId = useId();
  const [data, setData] = useState(initial),
    [weeks, setWeeks] = useState<AwardWeek[]>(initial.weeks);
  const [policy, setPolicy] = useState<Policy>(initial.policy);
  const [selected, setSelected] = useState(1),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [validity, setValidity] = useState<Record<string, boolean>>({});
  const [activeAction, setActiveAction] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [tierFilter, setTierFilter] = useState("");
  const tierByUser = useMemo(
    () => new Map(data.tiers.map((entry) => [entry.userId, entry.tier])),
    [data.tiers],
  );
  const tierOptions = useMemo(() => {
    const labels = new Set<string>();
    for (const participant of data.participants) {
      labels.add(awardTierLabel(tierByUser.get(participant.userId)));
    }
    return [...labels].sort((a, b) => {
      if (a === "Captain") return -1;
      if (b === "Captain") return 1;
      if (a === "—") return 1;
      if (b === "—") return -1;
      return a.localeCompare(b, "en", { numeric: true });
    });
  }, [data.participants, tierByUser]);
  const filteredParticipants = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return data.participants.filter((participant) => {
      if (
        needle &&
        !`${participant.username} ${participant.userId}`
          .toLowerCase()
          .includes(needle)
      ) {
        return false;
      }
      if (tierFilter) {
        return (
          awardTierLabel(tierByUser.get(participant.userId)) === tierFilter
        );
      }
      return true;
    });
  }, [data.participants, query, tierByUser, tierFilter]);
  const dirty =
    JSON.stringify(weeks) !== JSON.stringify(data.weeks) ||
    policy !== data.policy;
  async function send(command: Record<string, unknown>) {
    if (readOnly || busy) return;
    setActiveAction(String(command.action));
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(
        `/api/admin/tournaments/${data.edition.slug}/awards`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...command,
            expectedVersion: data.version,
            confirmed: true,
          }),
        },
      );
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.error ?? "Unable to save changes.");
      setData(result);
      if (command.action === "configure") {
        setWeeks(result.weeks);
        setPolicy(result.policy);
      }
      setSelected((current) =>
        result.weeks.some((week: AwardWeek) => week.number === current)
          ? current
          : (result.weeks[0]?.number ?? 1),
      );
      setNotice("Saved.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save changes.");
    } finally {
      setBusy(false);
    }
  }
  const report = data.reports.find((r) => r.number === selected),
    release = data.releases.find((r) => r.week === selected);
  return (
    <div className="form-stack">
      <AwardPolicy policy={policy} />
      <RoundRatings slug={data.edition.slug} data={data.roundRatings} />
      {error && (
        <p role="alert" className="error-text">
          {tr(error)}
        </p>
      )}
      {notice && <p role="status">{tr(notice)}</p>}
      <details
        className={`panel ${styles.configPanel}`}
        open={!data.weeks.length}
      >
        <summary className={styles.configSummary}>
          <span>{tr("Weeks and player Tiers")}</span>
          <span className={styles.configSummaryMeta}>
            <span className={styles.summaryBadge}>
              {data.participants.length} {tr("Players")}
            </span>
          </span>
        </summary>
        <div className={styles.configBody}>
          {busy && activeAction === "configure" && <LoadingRegion />}
          <form
            id={configFormId}
            className={styles.configForm}
            onSubmit={(e) => {
              e.preventDefault();
              void send({ action: "configure", weeks, policy });
            }}
          >
            <div className={styles.policyBar}>
              <div className={styles.policyFields}>
                <ReadOnlyFields>
                  <label className={`field ${styles.policyField}`}>
                    <span>{tr("Rating policy")}</span>
                    <select
                      value={policy}
                      onChange={(e) => setPolicy(e.target.value as Policy)}
                    >
                      <option value="yumu-mra-v1">{tr("YumuRating")}</option>
                      <option value="relative-game-mean-v1">
                        {tr("Legacy relative-score mean")}
                      </option>
                    </select>
                  </label>
                </ReadOnlyFields>
                <span className={styles.timeZonePill}>
                  {displayTimeZone(data.edition.timeZone)}
                </span>
              </div>
              <div className={`actions ${styles.weekControls}`}>
                <MutationButton
                  type="button"
                  className="secondary"
                  disabled={busy || weeks.length >= 52}
                  onClick={() =>
                    setWeeks([
                      ...weeks,
                      { number: weeks.length + 1, startsAt: "", endsAt: "" },
                    ])
                  }
                >
                  {tr("Add week")}
                </MutationButton>
                <MutationButton
                  type="button"
                  className="secondary"
                  disabled={busy || !weeks.length}
                  onClick={() => {
                    setWeeks(weeks.slice(0, -1));
                    setValidity({});
                  }}
                >
                  {tr("Remove last week")}
                </MutationButton>
              </div>
            </div>
            {weeks.length > 0 && (
              <div className={styles.weeksGrid}>
                {weeks.map((week, index) => (
                  <ReadOnlyFields key={week.number}>
                    <fieldset className={styles.weekCard}>
                      <legend>
                        {tr("Week {value0}", { value0: week.number })}
                      </legend>
                      <div className="form-grid">
                        {(["startsAt", "endsAt"] as const).map((key) => (
                          <ZonedDateInput
                            key={key}
                            label={
                              key === "startsAt" ? tr("Starts") : tr("Ends")
                            }
                            value={week[key] || null}
                            timeZone={data.edition.timeZone}
                            onChange={(value) =>
                              setWeeks((rows) =>
                                rows.map((r, i) =>
                                  i === index
                                    ? { ...r, [key]: value ?? "" }
                                    : r,
                                ),
                              )
                            }
                            onValidityChange={(valid) =>
                              setValidity((state) =>
                                state[`${index}-${key}`] === valid
                                  ? state
                                  : { ...state, [`${index}-${key}`]: valid },
                              )
                            }
                          />
                        ))}
                      </div>
                    </fieldset>
                  </ReadOnlyFields>
                ))}
              </div>
            )}
          </form>
          <div className={styles.playersSection}>
            <InfoNote>
              <p className="muted small">
                {tr(
                  "Captains display as Captain (internal Tier 0). Other players receive Tiers from valid draft rounds.",
                )}
              </p>
            </InfoNote>
            <div className={styles.playersToolbar}>
              <div className={styles.playersFilters}>
                <label className={`field ${styles.searchField}`}>
                  <span>{tr("Search players")}</span>
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </label>
                {tierOptions.length > 1 && (
                  <label className={`field ${styles.tierField}`}>
                    <span>{tr("Tier")}</span>
                    <select
                      value={tierFilter}
                      onChange={(e) => setTierFilter(e.target.value)}
                    >
                      <option value="">{tr("All")}</option>
                      {tierOptions.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
              <span className={styles.playerCount}>
                {filteredParticipants.length} / {data.participants.length}
              </span>
            </div>
            <div className={styles.playerScroll}>
              <table className={styles.playerTable}>
                <thead>
                  <tr>
                    <th>{tr("Player")}</th>
                    <th>{tr("Tier")}</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredParticipants.map((p) => {
                    const rawTier = tierByUser.get(p.userId);
                    const tierText = awardTierLabel(rawTier);
                    const tierKind =
                      rawTier === 0
                        ? "captain"
                        : rawTier !== undefined && rawTier !== null
                          ? "drafted"
                          : "none";
                    return (
                      <tr key={p.userId}>
                        <th scope="row">
                          <div className={styles.playerRowIdentity}>
                            <Avatar osuId={p.userId} username={p.username} />
                            <div className={styles.playerNameGroup}>
                              <Link
                                className={styles.playerLink}
                                prefetch={false}
                                aria-label={tr("OCLR profile for {username}", {
                                  username: p.username,
                                })}
                                href={`/players/${p.userId}?edition=${data.edition.slug}`}
                              >
                                {p.username}
                              </Link>
                              <a
                                className={styles.osuIdLink}
                                href={`https://osu.ppy.sh/users/${p.userId}`}
                              >
                                {tr("osu! ID ")}
                                {p.userId} ↗
                              </a>
                            </div>
                          </div>
                        </th>
                        <td>
                          <span
                            className={styles.tierBadge}
                            data-tier={tierKind}
                          >
                            {tierText}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
          <div className={styles.saveBar}>
            <MutationButton
              type="submit"
              form={configFormId}
              aria-busy={busy && activeAction === "configure"}
              disabled={
                busy || !dirty || Object.values(validity).some((v) => !v)
              }
            >
              {tr("Save configuration")}
            </MutationButton>
          </div>
        </div>
      </details>
      <section className="panel form-stack">
        {busy && activeAction !== "configure" && <LoadingRegion />}
        <div className={styles.reviewHeader}>
          <label className={`field ${styles.reviewSelect}`}>
            <span>{tr("Review week")}</span>
            <select
              value={selected}
              disabled={busy}
              onChange={(e) => setSelected(Number(e.target.value))}
            >
              {data.weeks.map((w) => (
                <option key={w.number} value={w.number}>
                  {tr("Week {value0}", { value0: w.number })}
                </option>
              ))}
            </select>
          </label>
          {report && (
            <span
              className={styles.reviewStatus}
              data-state={
                release && release.fingerprint === report.fingerprint
                  ? "published"
                  : undefined
              }
            >
              {release
                ? release.fingerprint === report.fingerprint
                  ? tr("Published")
                  : tr("Source changed; review required.")
                : tr("Draft")}
            </span>
          )}
        </div>
        {report ? (
          <>
            {report.issues.map((issue) => (
              <p role="alert" key={issue}>
                {tr(issue)}
              </p>
            ))}
            <details>
              <summary>{tr("Calculation sources")}</summary>
              <ul>
                {report.evidence.map((source) => (
                  <li key={source.gameId}>
                    <a
                      href={`/admin/tournaments/${data.edition.slug}/matches/${source.fixtureId}`}
                    >
                      {source.gameId}
                    </a>{" "}
                    · {tr("Revision {value0}", { value0: source.revision })}{" "}
                    <code>{source.fingerprint.slice(0, 12)}</code>
                  </li>
                ))}
              </ul>
            </details>
            <AwardTable
              explain
              {...report}
              candidates={report.candidates.map((c) => ({
                ...c,
                username: report.identities.find((p) => p.userId === c.userId)!
                  .username,
              }))}
            />
            <div className="actions">
              <MutationButton
                aria-busy={busy && activeAction === "publish"}
                disabled={
                  busy ||
                  dirty ||
                  !!report.issues.length ||
                  release?.fingerprint === report.fingerprint
                }
                onClick={() => {
                  if (
                    window.confirm(
                      tr("Approve and publish this weekly award calculation?"),
                    )
                  )
                    void send({
                      action: "publish",
                      week: selected,
                      fingerprint: report.fingerprint,
                    });
                }}
              >
                {tr("Approve & publish")}
              </MutationButton>
              {release && (
                <MutationButton
                  className="secondary"
                  aria-busy={busy && activeAction === "unpublish"}
                  disabled={busy}
                  onClick={() => {
                    void send({
                      action: "unpublish",
                      week: selected,
                      releaseId: release.id,
                    });
                  }}
                >
                  {tr("Unpublish")}
                </MutationButton>
              )}
            </div>
          </>
        ) : (
          <p className="muted">
            {tr("Configure award weeks before reviewing results.")}
          </p>
        )}
      </section>
    </div>
  );
}
