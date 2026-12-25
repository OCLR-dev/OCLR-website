"use client";

import controls from "./compact-controls.module.css";
import { rebuildAwardWeeks, type AwardWeekTemplate } from "@/lib/copy-calendar";
import { displayTimeZone } from "@/lib/edition-time";

import { LoadingRegion } from "./loading-region";
import {
  ReadOnlyFields,
  MutationButton,
  useStaffReadOnly,
} from "./staff-read-only";
import { useMemo, useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import { awardTierLabel } from "@/lib/award-tiers";
import type { awardWorkspace } from "@/lib/award-reads";
import {
  defaultAwardThresholds,
  awardValue,
  isMraPolicy,
  type AwardWeek,
  type AwardPolicy as Policy,
} from "@/lib/award-model";
import { MRA_V4_POLICY } from "@/lib/mra-v4";
import { ZonedDateInput } from "./zoned-date-input";
import Link from "./pending-link";
import { Avatar } from "./avatar";
import { AwardPolicy } from "./award-policy";
import { RoundRatings } from "./round-ratings";
import { AwardTable } from "./award-table";
import { ConfirmDialog } from "./confirm-dialog";
import styles from "./award-manager.module.css";

type Data = Awaited<ReturnType<typeof awardWorkspace>>;
type WeekStatus = "published" | "stale" | "issues" | "draft";

function formatWindowRange(
  startsAt: string,
  endsAt: string,
  timeZone: string,
  locale: string,
) {
  const formatter = new Intl.DateTimeFormat(locale, {
    timeZone,
    dateStyle: "medium",
    timeStyle: "short",
  });
  return `${formatter.format(new Date(startsAt))} – ${formatter.format(new Date(endsAt))}`;
}

/** The anchor lives outside the configuration form so a preview cannot save it. */
function CopiedAwardWeeks({
  template,
  timeZone,
  busy,
  onApply,
}: {
  template: AwardWeekTemplate;
  timeZone: string;
  busy: boolean;
  onApply: (weeks: AwardWeek[]) => void;
}) {
  const tr = useAppTranslations();
  const [start, setStart] = useState<string | null>(null);
  const [valid, setValid] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const preview = valid && start ? rebuildAwardWeeks(template, start) : null;
  return (
    <div className={`${styles.template} ${controls.fields}`}>
      <div className={styles.policyBar}>
        <ZonedDateInput
          label={tr("First week of the new season")}
          value={start}
          timeZone={timeZone}
          onChange={setStart}
          onValidityChange={setValid}
          hideEmptyError
        />
        <MutationButton
          type="button"
          className={controls.secondary}
          disabled={!preview || busy}
          onClick={() => setConfirm(true)}
        >
          {tr("Apply copied weeks ({count})", { count: template.length })}
        </MutationButton>
      </div>
      {valid && start && !preview && (
        <p role="alert">
          {tr("Choose a start time that fits all copied weeks.")}
        </p>
      )}
      {preview && (
        <>
          <ol className={styles.templatePreview}>
            {preview.map(({ number, startsAt, endsAt }) => (
              <li key={number}>
                <strong>{tr("Week {value0}", { value0: number })}</strong>{" "}
                {formatWindowRange(startsAt, endsAt, timeZone, tr.locale)}
              </li>
            ))}
          </ol>
          <ConfirmDialog
            open={confirm}
            title={tr("Apply copied weeks ({count})", {
              count: template.length,
            })}
            description={tr(
              "Replace the dates in the editor with this preview? Review the weeks and save the configuration to keep them.",
            )}
            pending={busy}
            onCancel={() => setConfirm(false)}
            onConfirm={() => {
              if (busy) return;
              setConfirm(false);
              setStart(null);
              onApply(preview);
            }}
          />
        </>
      )}
    </div>
  );
}

export function AwardManager({ initial }: { initial: Data }) {
  const readOnly = useStaffReadOnly();
  const tr = useAppTranslations();
  const [data, setData] = useState(initial),
    [weeks, setWeeks] = useState<AwardWeek[]>(initial.weeks);
  const thresholds = data.thresholds ?? defaultAwardThresholds;
  const [limits, setLimits] = useState(thresholds);
  const [policy, setPolicy] = useState<Policy>(initial.policy);
  const [selected, setSelected] = useState(1),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [weekRevision, setWeekRevision] = useState(0);
  const [validity, setValidity] = useState<Record<string, boolean>>({});
  const [activeAction, setActiveAction] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [tierFilter, setTierFilter] = useState("");
  const [publishConfirmOpen, setPublishConfirmOpen] = useState(false);

  const tierByUser = useMemo(
    () => new Map(data.tiers.map((entry) => [entry.userId, entry.tier])),
    [data.tiers],
  );
  const tierParticipants = useMemo(() => {
    // Older saved-read responses only identify players with a known Tier.
    const selectedIds = new Set(data.selectedPlayerIds ?? tierByUser.keys());
    return data.participants.filter(({ userId }) => selectedIds.has(userId));
  }, [data.participants, data.selectedPlayerIds, tierByUser]);
  const tierOptions = useMemo(() => {
    const labels = new Set<string>();
    for (const participant of tierParticipants) {
      labels.add(awardTierLabel(tierByUser.get(participant.userId)));
    }
    return [...labels].sort((a, b) => {
      if (a === "Captain") return -1;
      if (b === "Captain") return 1;
      if (a === "—") return 1;
      if (b === "—") return -1;
      return a.localeCompare(b, "en", { numeric: true });
    });
  }, [tierParticipants, tierByUser]);
  const filteredParticipants = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return tierParticipants.filter((participant) => {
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
  }, [tierParticipants, query, tierByUser, tierFilter]);

  const dirty =
    JSON.stringify(weeks) !== JSON.stringify(data.weeks) ||
    JSON.stringify(limits) !== JSON.stringify(thresholds) ||
    policy !== data.policy;

  const weekMeta = useMemo(() => {
    const releaseByWeek = new Map(data.releases.map((r) => [r.week, r]));
    const reportByWeek = new Map(data.reports.map((r) => [r.number, r]));
    return data.weeks.map((w) => {
      const rep = reportByWeek.get(w.number);
      const rel = releaseByWeek.get(w.number);
      let status: WeekStatus = "draft";
      if (rep && rep.issues.length > 0) status = "issues";
      else if (rel && rep && rel.fingerprint === rep.fingerprint)
        status = "published";
      else if (rel) status = "stale";
      return { week: w, report: rep, release: rel, status };
    });
  }, [data.weeks, data.releases, data.reports]);

  const summary = useMemo(() => {
    let published = 0;
    let stale = 0;
    let withIssues = 0;
    let draft = 0;
    for (const entry of weekMeta) {
      if (entry.status === "published") published++;
      else if (entry.status === "stale") stale++;
      else if (entry.status === "issues") withIssues++;
      else draft++;
    }
    return {
      total: weekMeta.length,
      published,
      stale,
      withIssues,
      draft,
      attention: stale + withIssues,
    };
  }, [weekMeta]);

  const roundRatingSummary = useMemo(() => {
    const complete = data.roundRatings.filter((r) => r.complete).length;
    return { total: data.roundRatings.length, complete };
  }, [data.roundRatings]);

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
        setLimits(result.thresholds ?? defaultAwardThresholds);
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
  const isPublishedCurrent = Boolean(
    release && report && release.fingerprint === report.fingerprint,
  );
  const isStaleRelease = Boolean(
    release && report && release.fingerprint !== report.fingerprint,
  );
  const policyLabel = isMraPolicy(policy)
    ? tr("MRA v4")
    : tr("Legacy relative-score mean");

  const candidatesWithNames = useMemo(
    () =>
      report
        ? report.candidates.map((c) => ({
            ...c,
            username:
              report.identities.find((p) => p.userId === c.userId)?.username ??
              String(c.userId),
          }))
        : [],
    [report],
  );

  const hasAnyTie = Boolean(
    report &&
    (report.mvp.length > 1 ||
      report.mip.length > 1 ||
      report.rookie.length > 1),
  );

  const publishDisabled = Boolean(
    !report || busy || dirty || report.issues.length > 0 || isPublishedCurrent,
  );

  const publishHint = !report
    ? ""
    : dirty
      ? tr(
          "Save pending configuration changes before publishing this week's awards.",
        )
      : report.issues.length > 0
        ? tr(
            "Resolve the blocking issues above before approving and publishing.",
          )
        : isPublishedCurrent
          ? tr(
              "This calculation already matches the currently published public release.",
            )
          : isStaleRelease
            ? tr(
                "Source results changed since the last publication. Review the preview before republishing.",
              )
            : tr(
                "Review the winner preview and candidate standings before publishing to the public results page.",
              );

  return (
    <div className={styles.workspace}>
      {error && (
        <p role="alert" className={`error-text ${styles.feedbackAlert}`}>
          {tr(error)}
        </p>
      )}
      {notice && (
        <p role="status" className={styles.feedbackNotice}>
          {tr(notice)}
        </p>
      )}

      {/* 1. KPI Summary Strip */}
      <section
        className={styles.kpiGrid}
        aria-label={tr("Award status overview")}
      >
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>{tr("Configured weeks")}</span>
          <div className={styles.kpiValue}>{summary.total}</div>
          <span className={styles.kpiSub}>
            {displayTimeZone(data.edition.timeZone)}
          </span>
        </div>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>{tr("Published weeks")}</span>
          <div className={styles.kpiValue}>
            {summary.published} / {summary.total}
          </div>
          <span className={styles.kpiSub}>
            {tr("{value0} unpublished", {
              value0: Math.max(0, summary.total - summary.published),
            })}
          </span>
        </div>
        <div
          className={styles.kpiCard}
          data-tone={summary.attention > 0 ? "attention" : undefined}
        >
          <span className={styles.kpiLabel}>{tr("Attention needed")}</span>
          <div
            className={styles.kpiValue}
            data-tone={summary.attention > 0 ? "warning" : "success"}
          >
            {summary.attention > 0
              ? tr("{value0} weeks", { value0: summary.attention })
              : tr("All clear")}
          </div>
          <span className={styles.kpiSub}>
            {summary.attention > 0
              ? tr("{value0} stale · {value1} with issues", {
                  value0: summary.stale,
                  value1: summary.withIssues,
                })
              : tr("No stale releases or blocking issues")}
          </span>
        </div>
        <div className={styles.kpiCard}>
          <span className={styles.kpiLabel}>{tr("Active rating policy")}</span>
          <div className={styles.kpiValue}>{policyLabel}</div>
          <span className={styles.kpiSub}>
            <span>
              {data.participants.length} {tr("Players")}
            </span>
            {dirty && (
              <span className={styles.summaryBadge} data-tone="warning">
                {tr("Unsaved changes")}
              </span>
            )}
          </span>
        </div>
      </section>

      {/* 2. Primary Weekly Awards Review Console */}
      <section className={`panel ${styles.reviewPanel}`}>
        {busy && activeAction !== "configure" && <LoadingRegion />}
        <div className={styles.reviewTop}>
          {weekMeta.length > 0 && (
            <div
              className={styles.weekRail}
              role="group"
              aria-label={tr("Quick week switcher")}
            >
              {weekMeta.map(({ week, status }) => (
                <button
                  key={week.number}
                  type="button"
                  className={styles.weekPill}
                  data-status={status}
                  aria-pressed={week.number === selected}
                  disabled={busy}
                  onClick={() => setSelected(week.number)}
                >
                  <span className={styles.weekDot} aria-hidden="true" />
                  <span>{tr("Week {value0}", { value0: week.number })}</span>
                </button>
              ))}
            </div>
          )}
          <div className={styles.reviewControls}>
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
                  isPublishedCurrent
                    ? "published"
                    : isStaleRelease
                      ? "stale"
                      : "draft"
                }
              >
                {release
                  ? isPublishedCurrent
                    ? tr("Published")
                    : tr("Source changed; review required.")
                  : tr("Draft")}
              </span>
            )}
          </div>
        </div>

        {report ? (
          <>
            <div className={styles.weekMetaStrip}>
              <div className={styles.weekMetaLeft}>
                <span className={styles.weekWindow}>
                  {formatWindowRange(
                    report.startsAt,
                    report.endsAt,
                    report.timeZone,
                    tr.locale,
                  )}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {report.candidates.length} {tr("Players")}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {report.evidence.length} {tr("Calculation sources")}
                </span>
              </div>
              <span className={styles.fingerprintBadge}>
                <span>{tr("Fingerprint")}</span>
                <code>{report.fingerprint.slice(0, 12)}</code>
              </span>
            </div>

            <div className={styles.reviewBody}>
              {report.issues.length > 0 && (
                <div className={styles.issueCallout}>
                  <span className={styles.issueCalloutTitle}>
                    {tr("Blocking issues before publication")}
                  </span>
                  {report.issues.map((issue) => (
                    <p role="alert" key={issue}>
                      {tr(issue)}
                    </p>
                  ))}
                </div>
              )}

              {isStaleRelease && !report.issues.length && (
                <div className={styles.staleCallout}>
                  <strong>{tr("Source results changed")}</strong>
                  <span>
                    {tr(
                      "Public readers currently see a stale notice until you review and republish this week.",
                    )}
                  </span>
                </div>
              )}

              {/* 3-Column Winner Spotlight Preview */}
              <div className={styles.spotlightSection}>
                <div className={styles.spotlightHead}>
                  <h3>{tr("Winner preview")}</h3>
                  {hasAnyTie && (
                    <span className={styles.summaryBadge}>{tr("Tied")}</span>
                  )}
                </div>
                <div className={styles.winnersGrid}>
                  {(
                    [
                      {
                        kind: "mvp",
                        label: "MVP",
                        requirement: tr("{count}+ appearances", {
                          count: thresholds.mvp,
                        }),
                        ids: report.mvp,
                      },
                      {
                        kind: "mip",
                        label: "MIP",
                        requirement: tr(
                          "Week 2+ · {count}+ both weeks · positive gain",
                          { count: thresholds.mip },
                        ),
                        ids: report.mip,
                      },
                      {
                        kind: "rookie",
                        label: tr("Best Rookie"),
                        requirement: tr(
                          "{count}+ appearances · Tier T{tier}+",
                          {
                            count: thresholds.rookie,
                            tier: thresholds.rookieTier,
                          },
                        ),
                        ids: report.rookie,
                      },
                    ] as const
                  ).map((slot) => {
                    const winners = slot.ids
                      .map((id) =>
                        candidatesWithNames.find((c) => c.userId === id),
                      )
                      .filter(
                        (
                          entry,
                        ): entry is (typeof candidatesWithNames)[number] =>
                          Boolean(entry),
                      );
                    return (
                      <article
                        key={slot.kind}
                        className={styles.winnerCard}
                        data-kind={slot.kind}
                      >
                        <div className={styles.winnerCardHead}>
                          <span className={styles.awardCategory}>
                            {slot.label}
                            {winners.length > 1 ? ` · ${tr("Tied")}` : ""}
                          </span>
                          <span className={styles.awardThreshold}>
                            {slot.requirement}
                          </span>
                        </div>
                        {winners.length > 0 ? (
                          winners.map((winner) => (
                            <div
                              key={winner.userId}
                              className={styles.winnerPerson}
                            >
                              <Avatar
                                osuId={winner.userId}
                                username={winner.username}
                              />
                              <div className={styles.winnerIdentity}>
                                <a
                                  className={styles.winnerName}
                                  href={`https://osu.ppy.sh/users/${winner.userId}`}
                                  target="_blank"
                                  rel="noreferrer"
                                >
                                  {winner.username}
                                </a>
                                <div className={styles.winnerMeta}>
                                  {slot.kind === "mip" &&
                                  winner.improvement !== null &&
                                  winner.previousPerformance !== null ? (
                                    <>
                                      <span className={styles.winnerDelta}>
                                        {isMraPolicy(report.policy)
                                          ? `+${awardValue(winner.improvement, report.policy)}`
                                          : tr("{value0} percentage points", {
                                              value0: `+${(winner.improvement / 10_000_000).toFixed(7)}`,
                                            })}
                                      </span>
                                      <span>
                                        {awardValue(
                                          winner.previousPerformance,
                                          report.policy,
                                        )}{" "}
                                        →{" "}
                                        {awardValue(
                                          winner.performance,
                                          report.policy,
                                        )}
                                      </span>
                                    </>
                                  ) : (
                                    <strong>
                                      {awardValue(
                                        winner.performance,
                                        report.policy,
                                      )}
                                    </strong>
                                  )}
                                  <span>
                                    ·{" "}
                                    {tr("{value0} appearances", {
                                      value0: winner.appearances,
                                    })}
                                  </span>
                                  {winner.tier !== null && (
                                    <span>· {awardTierLabel(winner.tier)}</span>
                                  )}
                                </div>
                              </div>
                            </div>
                          ))
                        ) : (
                          <p className={styles.winnerEmpty}>
                            {slot.kind === "mip" && report.number === 1
                              ? tr("Available starting from week 2.")
                              : tr("No eligible winner.")}
                          </p>
                        )}
                      </article>
                    );
                  })}
                </div>
              </div>

              <AwardTable
                explain
                filterable
                weekNumber={report.number}
                {...report}
                candidates={candidatesWithNames}
              />

              <details className={styles.sourcesDetails}>
                <summary className={styles.sourcesSummary}>
                  <span>{tr("Calculation sources")}</span>
                  <span className={styles.summaryBadge}>
                    {report.evidence.length}
                  </span>
                </summary>
                <ul className={styles.sourcesList}>
                  {report.evidence.map((source) => (
                    <li key={source.gameId} className={styles.sourceChip}>
                      <span>
                        <a
                          href={`/admin/tournaments/${data.edition.slug}/matches/${source.fixtureId}`}
                        >
                          {source.gameId}
                        </a>{" "}
                        · {tr("Revision {value0}", { value0: source.revision })}
                      </span>
                      <code>{source.fingerprint.slice(0, 12)}</code>
                    </li>
                  ))}
                </ul>
              </details>

              <div className={styles.actionBar}>
                <p className={styles.actionHint}>{publishHint}</p>
                <div className={`actions ${styles.actionButtons}`}>
                  {release && (
                    <MutationButton
                      className={controls.danger}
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
                  <MutationButton
                    className={controls.primary}
                    aria-busy={busy && activeAction === "publish"}
                    disabled={publishDisabled}
                    onClick={() => setPublishConfirmOpen(true)}
                  >
                    {tr("Approve & publish weekly awards")}
                  </MutationButton>
                </div>
              </div>
              <ConfirmDialog
                open={publishConfirmOpen}
                title={tr("Approve & publish Week {value0} awards?", {
                  value0: selected,
                })}
                description={tr(
                  "Publish Week {week} awards ({recipients} recipients across {sources} games) on the public tournament awards page.",
                  {
                    week: selected,
                    recipients:
                      report.mvp.length +
                      report.mip.length +
                      report.rookie.length,
                    sources: report.evidence.length,
                  },
                )}
                confirmLabel={tr("Publish Week {value0} awards", {
                  value0: selected,
                })}
                pending={busy}
                onCancel={() => setPublishConfirmOpen(false)}
                onConfirm={() => {
                  setPublishConfirmOpen(false);
                  void send({
                    action: "publish",
                    week: selected,
                    fingerprint: report.fingerprint,
                  });
                }}
              />
            </div>
          </>
        ) : (
          <p className={`muted ${styles.emptyReview}`}>
            {tr("Configure award weeks before reviewing results.")}
          </p>
        )}
      </section>

      {/* 3. Collapsible Configuration Panel (Schedule Save Above Read-only Player Tiers) */}
      <details
        className={`panel ${styles.configPanel}`}
        open={!data.weeks.length}
      >
        <summary className={styles.configSummary}>
          <span>{tr("Weeks and player Tiers")}</span>
          <span className={styles.configSummaryMeta}>
            <span className={styles.summaryBadge}>
              {tr("{value0} weeks", { value0: weeks.length })}
            </span>
            <span className={styles.summaryBadge}>
              {tierParticipants.length} {tr("Players")}
            </span>
            {dirty && (
              <span className={styles.summaryBadge} data-tone="warning">
                {tr("Unsaved changes")}
              </span>
            )}
          </span>
        </summary>
        {data.awardWeekTemplate && !readOnly && (
          <CopiedAwardWeeks
            key={data.version}
            template={data.awardWeekTemplate}
            timeZone={data.edition.timeZone}
            busy={busy}
            onApply={(preview) => {
              setWeeks(preview);
              setValidity({});
              // Also clear incomplete date edits when a resulting instant is unchanged.
              setWeekRevision((revision) => revision + 1);
            }}
          />
        )}
        <form
          className={styles.configBody}
          onSubmit={(e) => {
            e.preventDefault();
            void send({
              action: "configure",
              weeks,
              policy,
              thresholds: limits,
            });
          }}
        >
          {busy && activeAction === "configure" && <LoadingRegion />}
          <div className={`${styles.scheduleZone} ${controls.fields}`}>
            <div className={styles.policyBar}>
              <div className={styles.policyFields}>
                <ReadOnlyFields>
                  <label className={`field ${styles.policyField}`}>
                    <span>{tr("Rating policy")}</span>
                    <select
                      value={policy}
                      onChange={(e) => setPolicy(e.target.value as Policy)}
                    >
                      <option value={MRA_V4_POLICY}>{tr("MRA v4")}</option>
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
                  className={controls.secondary}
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
                  className={controls.danger}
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
            <ReadOnlyFields>
              <div className={styles.thresholds}>
                {(
                  [
                    ["mvp", tr("MVP minimum appearances")],
                    ["mip", tr("MIP minimum per week")],
                    ["rookie", tr("Rookie minimum appearances")],
                    ["rookieTier", tr("First eligible Rookie Tier")],
                  ] as const
                ).map(([field, label]) => (
                  <label className="field" key={field}>
                    <span>{label}</span>
                    <input
                      type="number"
                      min={1}
                      step={1}
                      required
                      disabled={busy}
                      value={limits[field] || ""}
                      onChange={(event) =>
                        setLimits({
                          ...limits,
                          [field]: Number(event.target.value),
                        })
                      }
                    />
                  </label>
                ))}
              </div>
            </ReadOnlyFields>
            {weeks.length > 0 && (
              <div className={styles.weeksGrid} key={weekRevision}>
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
            <div className={styles.inlineSaveBar}>
              <p className={styles.inlineSaveHint}>
                {dirty
                  ? tr("Unsaved award settings.")
                  : tr("Award settings are up to date.")}
              </p>
              <MutationButton
                className={controls.primary}
                aria-busy={busy && activeAction === "configure"}
                disabled={
                  busy || !dirty || Object.values(validity).some((v) => !v)
                }
              >
                {tr("Save configuration")}
              </MutationButton>
            </div>
          </div>

          <div className={styles.playersSection}>
            <p className="muted small">
              {tr(
                "Captains display as Captain (internal Tier 0). Other players receive Tiers from valid draft rounds.",
              )}
            </p>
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
                {filteredParticipants.length} / {tierParticipants.length}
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
        </form>
      </details>

      {/* 4. Collapsible Round MRA Reference Drawer */}
      {data.roundRatings.length > 0 && (
        <details className={`panel ${styles.roundRatingsPanel}`}>
          <summary className={styles.configSummary}>
            <span>{tr("Round MRA")}</span>
            <span className={styles.configSummaryMeta}>
              <span
                className={styles.summaryBadge}
                data-tone={
                  roundRatingSummary.complete === roundRatingSummary.total
                    ? "success"
                    : undefined
                }
              >
                {roundRatingSummary.complete} / {roundRatingSummary.total}{" "}
                {tr("Rating coverage")}
              </span>
            </span>
          </summary>
          <div className={styles.roundRatingsBody}>
            <RoundRatings slug={data.edition.slug} data={data.roundRatings} />
          </div>
        </details>
      )}

      {/* 5. Always-visible Award Policy Reference Strip */}
      <AwardPolicy policy={data.policy} thresholds={thresholds} />
    </div>
  );
}
