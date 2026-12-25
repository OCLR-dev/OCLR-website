import { Avatar } from "@/components/avatar";
import { BwsReview } from "@/components/bws-review";
import { EligibilitySummary } from "@/components/eligibility-summary";
import { RegistrationRemoval } from "@/components/registration-removal";
import { ReviewForm } from "@/components/review-form";
import detailStyles from "@/components/registration-detail.module.css";
import { getAppTranslations } from "@/i18n/server";
import { applicationAnswers } from "@/lib/application-answers";
import { authorizedPage } from "@/lib/auth/page";
import { hasCapability, isDeveloper, staffAccess } from "@/lib/auth/staff";
import { requireStaff } from "@/lib/auth/staff-request";
import { formatDate } from "@/lib/editions";
import { cachedOsuUserProfile, getOsuUserProfile } from "@/lib/osu-profiles";
import { remotePage } from "@/lib/remote-page";
import { applicationDetails } from "@/lib/staff-registration-reads";
import { readTournament } from "@/lib/tournament-reads";
import Link from "next/link";
import { notFound } from "next/navigation";
async function Issue271Page({
  params,
}: {
  params: Promise<{ id: string; edition: string }>;
}) {
  const tr = await getAppTranslations();

  return authorizedPage(async () => {
    const actor = await requireStaff();
    const { id, edition: slug } = await params;
    const data = await applicationDetails(actor, id);
    if (data.registration.editionSlug !== slug) notFound();
    const { registration: r, username } = data;
    const developer =
      isDeveloper(await staffAccess(actor)) &&
      !(await hasCapability(actor, "manage_registrations", slug));
    const [record, snapshot] = await Promise.all([
      readTournament(r.editionSlug),
      (developer ? cachedOsuUserProfile : getOsuUserProfile)(
        r.userId,
        "osu",
      ).catch(() => null),
    ]);
    const edition = record?.edition;
    const profile = snapshot?.profile;
    const stats = profile?.statistics;
    const number = new Intl.NumberFormat(tr.locale, {
      maximumFractionDigits: 2,
    });
    return (
      <div className={detailStyles.workspace}>
        <Link
          className={detailStyles.backLink}
          href={`/admin/tournaments/${slug}/registrations`}
        >
          ← {tr("View registrations")}
        </Link>
        <div className={`application-heading ${detailStyles.topBar}`}>
          <div className={detailStyles.applicantIdentity}>
            <div className={detailStyles.applicantAvatar}>
              <Avatar osuId={r.userId} username={username} />
            </div>
            <div className={detailStyles.applicantHeadingWrap}>
              <p className={detailStyles.eyebrow}>
                {edition?.name ?? r.editionSlug}
              </p>
              <div className={detailStyles.applicantTitleRow}>
                <h1 className={detailStyles.applicantName}>{username}</h1>
                <span className={`badge status-${r.status}`}>
                  {tr(r.status)}
                </span>
              </div>
              <div className={detailStyles.applicantSubRow}>
                <span>
                  {tr("Private individual application · osu! ID ")}
                  {r.userId}
                </span>
                <span aria-hidden="true">·</span>
                <a
                  className={detailStyles.profileLink}
                  href={`https://osu.ppy.sh/users/${r.userId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {tr("osu! profile")} ↗
                </a>
              </div>
            </div>
          </div>
          <div
            className={`application-profile-summary ${detailStyles.profileStats}`}
          >
            <dl className={detailStyles.statTiles}>
              <div className={detailStyles.statTile}>
                <dt>{tr("Global rank")}</dt>
                <dd>
                  {stats?.globalRank != null && stats.globalRank > 0
                    ? `#${number.format(stats.globalRank)}`
                    : tr("Unavailable")}
                </dd>
              </div>
              <div className={detailStyles.statTile}>
                <dt>PP</dt>
                <dd>
                  {stats?.pp != null
                    ? number.format(stats.pp)
                    : tr("Unavailable")}
                </dd>
              </div>
            </dl>
            <div className={detailStyles.statMeta}>
              <span>{"osu!standard"}</span>
              {snapshot?.stale && (
                <span className="badge">{tr("SAVED SNAPSHOT")}</span>
              )}
              <span>
                {profile
                  ? tr("Updated {value0}{value1}", {
                      value0: formatDate(profile.fetchedAt, "UTC", tr.locale),
                      value1: "",
                    })
                  : tr("osu! statistics are temporarily unavailable.")}
              </span>
            </div>
          </div>
        </div>
        <div className={detailStyles.detailGrid}>
          <div className={detailStyles.mainCol}>
            <section className={`panel ${detailStyles.card}`}>
              <div className={detailStyles.cardHead}>
                <h2>{tr("Registration")}</h2>
                <span className={`badge status-${r.status}`}>
                  {tr(r.status)}
                </span>
              </div>
              {r.status === "withdrawn" &&
                data.lastOperation === "staff_remove" && (
                  <p role="status" className="notice small">
                    {tr(
                      "Registration removed by staff. Its history is retained.",
                    )}
                  </p>
                )}
              {r.status === "pending" &&
                data.lastOperation === "staff_restore" && (
                  <p role="status" className="notice small">
                    {tr(
                      "Registration restored for review. No new player acknowledgments were recorded.",
                    )}
                  </p>
                )}
              <dl className={detailStyles.metaList}>
                <div className={detailStyles.metaItem}>
                  <dt>{tr("Submitted")}</dt>
                  <dd>{tr(formatDate(r.createdAt, "UTC", tr.locale))}</dd>
                </div>
                <div className={detailStyles.metaItem}>
                  <dt>{tr("Registration source")}</dt>
                  <dd>
                    {r.source === "staff"
                      ? tr("Staff-assisted entry")
                      : tr("Player submission")}
                  </dd>
                </div>
                <div className={detailStyles.metaItem}>
                  <dt>{tr("Rules acknowledged")}</dt>
                  <dd>
                    {r.rulesVersion ??
                      (r.source === "staff"
                        ? tr("Not acknowledged by the player")
                        : tr("No rules configured at submission"))}
                  </dd>
                </div>
              </dl>
              {(applicationAnswers(r.answers, data.acknowledgedConfiguration)
                .length > 0 ||
                r.statusReason) && (
                <dl className={detailStyles.qaList}>
                  {applicationAnswers(
                    r.answers,
                    data.acknowledgedConfiguration,
                  ).map(({ id, label, value }) => (
                    <div className={detailStyles.qaItem} key={id}>
                      <dt>{label}</dt>
                      <dd className="preserve-lines">
                        {value || tr("No answer")}
                      </dd>
                    </div>
                  ))}
                  {r.statusReason && (
                    <div className={detailStyles.qaItem}>
                      <dt>{tr("Explanation")}</dt>
                      <dd>{r.statusReason}</dd>
                    </div>
                  )}
                </dl>
              )}
            </section>
            {r.eligibilityVerification && (
              <EligibilitySummary
                value={r.eligibilityVerification}
                currentRevision={record?.revision}
              />
            )}
            {r.status !== "withdrawn" && (
              <BwsReview key={r.id} slug={slug} id={r.id} />
            )}
            {data.attempts.length > 0 && (
              <details
                className={`application-history ${detailStyles.historyDetails}`}
              >
                <summary>{tr("Previous applications")}</summary>
                <div className={detailStyles.historyBody}>
                  {data.attempts.map((attempt) => (
                    <section
                      className={`panel ${detailStyles.card}`}
                      key={attempt.attempt}
                    >
                      <h2>
                        {tr("Application {number}", {
                          number: attempt.attempt,
                        })}
                      </h2>
                      <p className="muted small">
                        {tr(
                          formatDate(
                            attempt.snapshot.createdAt,
                            "UTC",
                            tr.locale,
                          ),
                        )}{" "}
                        · {tr(attempt.snapshot.status)} ·{" "}
                        {attempt.snapshot.source === "staff"
                          ? tr("Staff-assisted entry")
                          : tr("Player submission")}
                      </p>
                      <dl className="detail-list">
                        <div>
                          <dt>{tr("Rules acknowledged")}</dt>
                          <dd>
                            {attempt.snapshot.rulesVersion ??
                              tr("Not acknowledged by the player")}
                          </dd>
                        </div>
                        {applicationAnswers(
                          attempt.snapshot.answers,
                          attempt.configuration,
                        ).map((answer) => (
                          <div key={answer.id}>
                            <dt>{answer.label}</dt>
                            <dd className="preserve-lines">
                              {answer.value || tr("No answer")}
                            </dd>
                          </div>
                        ))}
                      </dl>
                    </section>
                  ))}
                </div>
              </details>
            )}
          </div>
          <div className={detailStyles.sideCol}>
            {["pending", "deferred"].includes(r.status) && (
              <ReviewForm
                key={r.updatedAt.toISOString()}
                id={r.id}
                status={r.status as "pending" | "deferred"}
                updatedAt={r.updatedAt.toISOString()}
                summary={{
                  userId: r.userId,
                  username,
                  rankLabel: [
                    stats?.globalRank != null && stats.globalRank > 0
                      ? `#${number.format(stats.globalRank)}`
                      : tr("Rank unavailable"),
                    stats?.pp != null ? `${number.format(stats.pp)} PP` : null,
                  ]
                    .filter(Boolean)
                    .join(" · "),
                  eligibilityLabel: r.eligibilityVerification
                    ? tr(
                        r.eligibilityVerification.status === "pass"
                          ? "Pass"
                          : r.eligibilityVerification.status === "fail"
                            ? "Does not meet"
                            : r.eligibilityVerification.status ===
                                "staff_override"
                              ? "Staff override"
                              : "Unable to verify",
                      )
                    : undefined,
                  eligibilityTone:
                    r.eligibilityVerification?.status === "pass"
                      ? "ok"
                      : r.eligibilityVerification?.status === "fail"
                        ? "danger"
                        : r.eligibilityVerification
                          ? "warn"
                          : undefined,
                }}
              />
            )}
            <RegistrationRemoval
              id={r.id}
              slug={slug}
              tournament={edition?.name ?? slug}
              username={username}
              osuId={r.userId}
              status={r.status}
              updatedAt={r.updatedAt.toISOString()}
              staffRemoved={data.lastOperation === "staff_remove"}
            />
          </div>
        </div>
      </div>
    );
  });
}

export default function Page(props: Parameters<typeof Issue271Page>[0]) {
  return remotePage(() => Issue271Page(props));
}
