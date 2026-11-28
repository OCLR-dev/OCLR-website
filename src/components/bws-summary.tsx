import { BwsCardNote } from "./bws-card-note";
import {
  CoverPlayerRatings,
  RatingObservation,
} from "./player-profile-ratings";
import { useAppTranslations } from "@/i18n/shared";
import {
  calculateBadgeWeightedPp,
  calculateBws,
  type BwsSummary as Summary,
} from "@/lib/bws-model";
import type { ProfileBadge } from "@/lib/osu-profile-model";
import type { OtrRating } from "@/lib/otr-rating";
import type { ProfileRatings } from "@/lib/profile-ratings-model";
import { isGameplayBadge } from "@/lib/badge-activity";
import { globalRankTier, type GlobalRankTier } from "@/lib/rank-tier";

const BWS_PP_FORMULA = "pp^(1.0063^(badges^2)/1)";

function BwsNote({
  value,
  includePpFormula = true,
}: {
  value: Summary;
  includePpFormula?: boolean;
}) {
  const tr = useAppTranslations();
  return (
    <>
      <p className="small muted">
        <code>{"globalRank ^ (0.9937 ^ (badges ^ 2))"}</code>
      </p>
      {includePpFormula && (
        <p className="small muted">
          <code>{BWS_PP_FORMULA}</code>
        </p>
      )}
      <p className="small muted">
        {value.badgeCount === null
          ? tr("Badge eligibility pending staff review")
          : tr("Eligible tournament badges: {count}", {
              count: value.badgeCount,
            })}
      </p>
      <p className="small muted">
        {tr(
          "Informational for the selected ruleset, not a leaderboard position or registration decision.",
        )}{" "}
        <a
          className="text-link"
          href="https://osu.ppy.sh/wiki/en/Tournaments/Badge-weighted_seeding"
        >
          {tr("BWS formula")}
        </a>
      </p>
      {value.reviewedAt ? (
        <p className="small muted">
          {tr("Staff-reviewed badge classification")} ·{" "}
          <time dateTime={value.reviewedAt}>{value.reviewedAt}</time>
        </p>
      ) : value.badgeCount === 0 ? (
        <p className="small muted">
          {tr("Provider returned no profile badges")}
        </p>
      ) : null}
      <p className="small muted">
        {tr("Profile updated")}{" "}
        <time dateTime={value.fetchedAt}>{value.fetchedAt}</time>
        {value.stale && <> · {tr("Stale snapshot")}</>}
      </p>
    </>
  );
}

function BadgeNote({ badges }: { badges: ProfileBadge[] | null }) {
  const tr = useAppTranslations();
  if (badges === null)
    return (
      <p className="small muted">
        {tr("Badge data is unavailable in this saved profile.")}
      </p>
    );
  if (!badges.length)
    return (
      <p className="small muted">{tr("Provider returned no profile badges")}</p>
    );
  // The ribbons themselves live in the profile body, so the note only explains
  // what the published count means for BWS.
  return (
    <p className="small muted">
      {tr(
        "Total badges published on the osu! profile. BWS counts only staff-reviewed tournament badges.",
      )}
    </p>
  );
}

function RankValue({
  value,
  tier,
}: {
  value: string;
  tier: GlobalRankTier | null;
}) {
  return (
    <strong
      className={
        tier
          ? `bws-value bws-value--rank-tier bws-value--tier-${tier}`
          : "bws-value"
      }
    >
      <span className="bws-value-hash">#</span>
      {value}
    </strong>
  );
}

/**
 * Compact badge-weighted seeding card overlaid on the player cover: BWS, the
 * plain country rank and weighted pp side by side, the original rank/pp in small
 * parentheses, and all explanatory copy behind the `i` trigger (same disclosure
 * pattern as map notes).
 */
function CompactBwsSummary({
  value,
  countryRank,
  globalRankPercent,
  oii,
  otrRating,
  profileRatings,
  badges,
  derivedPp = null,
  fallbackRank = null,
}: {
  value: Summary;
  countryRank: number | null;
  globalRankPercent: number | null;
  oii: number | null;
  otrRating?: OtrRating | null;
  profileRatings?: ProfileRatings | null;
  badges: ProfileBadge[] | null;
  derivedPp?: number | null;
  fallbackRank?: number | null;
}) {
  // The index carries the rank-tier gradient only where it says something:
  // above 1.1 the player is progressing faster than the curve, below 0.9 slower.
  const oiiTier =
    oii !== null && oii > 1.1
      ? " bws-value--oii-up"
      : oii !== null && oii < 0.9
        ? " bws-value--oii-down"
        : "";
  const tier = globalRankTier(globalRankPercent);
  // The leading number counts gameplay results; the total follows after a slash.
  const gameplayBadgeCount =
    badges === null
      ? null
      : badges.filter((badge) => isGameplayBadge(badge.description)).length;
  const tr = useAppTranslations();
  const number = (v: number, digits: number) =>
    new Intl.NumberFormat(tr.locale, {
      maximumFractionDigits: digits,
      notation: v >= 1e12 ? "scientific" : "standard",
    }).format(v);
  // Until staff review badges the weighting is unknown, so the card shows the
  // plain rank and pp instead of a badge-review placeholder. If the profile
  // still carries tournament ribbons, use that automatic count for the
  // weighted values rather than ignoring them.
  const usesAutomaticBadges =
    value.badgeCount === null &&
    gameplayBadgeCount !== null &&
    gameplayBadgeCount > 0;
  // osu! drops inactive accounts from the ranking, so the API reports no current
  // global rank while the profile still carries its last ranked day. Fall back
  // to that last charted rank and weight it with the same badge count.
  const effectiveGlobalRank =
    value.globalRank !== null && value.globalRank > 0
      ? value.globalRank
      : fallbackRank;
  // osu! reports 0 for accounts it leaves outside the ranked population. Use the
  // saved BP estimate only in that case; a real published pp always wins.
  const fallbackPp =
    typeof derivedPp === "number" && Number.isFinite(derivedPp) && derivedPp > 0
      ? derivedPp
      : null;
  const displayPp =
    (value.rawPp === null || value.rawPp <= 0) && fallbackPp !== null
      ? fallbackPp
      : value.rawPp;
  const estimated = displayPp !== value.rawPp;
  const effectiveBadgeCount = usesAutomaticBadges
    ? gameplayBadgeCount
    : value.badgeCount;
  const weightedPp =
    estimated && displayPp !== null
      ? calculateBadgeWeightedPp(displayPp, effectiveBadgeCount)
      : usesAutomaticBadges
        ? calculateBadgeWeightedPp(value.rawPp, gameplayBadgeCount)
        : value.adjustedPp;
  const estimatedMark = estimated ? (
    <span
      className="bws-estimated-mark"
      aria-hidden="true"
      data-estimated="true"
    >
      ?
    </span>
  ) : null;
  const weightedRank = usesAutomaticBadges
    ? calculateBws(effectiveGlobalRank, gameplayBadgeCount)
    : calculateBws(effectiveGlobalRank, value.badgeCount);
  const pending = value.status === "pending" && !usesAutomaticBadges;
  // Zero effective badges make the weighting an identity, so show the plain
  // labels even when staff already confirmed a zero count.
  const unweighted =
    gameplayBadgeCount === 0 &&
    (value.badgeCount === null || value.badgeCount === 0);
  const plainLabels =
    pending ||
    unweighted ||
    (weightedRank === null && effectiveGlobalRank !== null);
  return (
    <section
      className={
        profileRatings === undefined
          ? "bws-card"
          : "bws-card bws-card--with-ratings"
      }
      aria-label={tr("Badge-weighted seeding")}
      role="group"
    >
      <div className="bws-card-metric">
        <div className="bws-card-label-row">
          <span className="bws-card-label">
            {plainLabels ? "pp" : tr("BW-PP")}
          </span>
          <BwsCardNote label={tr("Explanation")}>
            {estimated && displayPp !== null ? (
              <p className="small muted">
                {tr("Derived pp")}: {number(displayPp, 2)}
              </p>
            ) : value.rawPp !== null ? (
              <p className="small muted">
                {tr("Original pp")}: {number(value.rawPp, 2)}
              </p>
            ) : null}
            <p className="small muted">
              <code>{BWS_PP_FORMULA}</code>
            </p>
          </BwsCardNote>
        </div>
        <div className="bws-card-value-row">
          {weightedPp !== null ? (
            <strong className="bws-value">
              {number(Math.floor(weightedPp), 0)}
              {estimatedMark}
            </strong>
          ) : estimated && displayPp !== null ? (
            <strong className="bws-value">
              {number(Math.floor(displayPp), 0)}
              {estimatedMark}
            </strong>
          ) : pending && displayPp !== null ? (
            <strong className="bws-value">
              {number(Math.floor(displayPp), 0)}
            </strong>
          ) : (
            <span className="bws-card-state">
              {value.ppStatus === "pending" && !usesAutomaticBadges
                ? tr("Badge eligibility pending staff review")
                : tr("Weighted pp unavailable (missing data or numeric limit)")}
            </span>
          )}
        </div>
      </div>
      <span className="bws-card-divider" aria-hidden="true" />
      <div className="bws-card-metric">
        <div className="bws-card-label-row">
          <span className="bws-card-label">
            {plainLabels ? tr("Global rank") : tr("BW-rank")}
          </span>
          <BwsCardNote label={tr("Explanation")}>
            <BwsNote value={value} includePpFormula={false} />
          </BwsCardNote>
        </div>
        <div className="bws-card-value-row">
          {weightedRank !== null ? (
            <RankValue value={number(weightedRank, 0)} tier={tier} />
          ) : effectiveGlobalRank !== null ? (
            // Without a usable badge count the weighting is unknown, so the
            // plain fallback rank is shown under the plain label.
            <RankValue value={number(effectiveGlobalRank, 0)} tier={tier} />
          ) : (
            // Neither osu! nor the rank chart carries a rank for this account.
            <RankValue value="0" tier={null} />
          )}
        </div>
      </div>
      <span className="bws-card-divider" aria-hidden="true" />
      <div className="bws-card-metric">
        <span className="bws-card-label">{tr("Country rank")}</span>
        <div className="bws-card-value-row">
          {countryRank !== null ? (
            <RankValue value={number(countryRank, 0)} tier={tier} />
          ) : (
            <RankValue value="0" tier={null} />
          )}
        </div>
      </div>
      <span className="bws-card-divider" aria-hidden="true" />
      <div className="bws-card-metric">
        <div className="bws-card-label-row">
          <span className="bws-card-label">
            {gameplayBadgeCount ? tr("Weighted badge") : tr("Badges")}
          </span>
          <BwsCardNote label={tr("Explanation")}>
            <BadgeNote badges={badges} />
          </BwsCardNote>
        </div>
        <div className="bws-card-value-row">
          {badges !== null && gameplayBadgeCount !== null ? (
            <strong
              className={`bws-value${gameplayBadgeCount === 0 ? " bws-value--empty" : ""}`}
            >
              {number(gameplayBadgeCount, 0)}
              <span className="bws-value-total">
                /{number(badges.length, 0)}
              </span>
            </strong>
          ) : (
            <span className="bws-card-state" role="status">
              —
            </span>
          )}
        </div>
      </div>
      <span className="bws-card-divider" aria-hidden="true" />
      <div className="bws-card-metric">
        <div className="bws-card-label-row">
          <span className="bws-card-label">{tr("OII")}</span>
          <BwsCardNote label={tr("Explanation")}>
            <p className="small muted">
              <code>{"expected play hours / play hours"}</code>
            </p>
            <p className="small muted">
              {tr(
                "OII compares the play time this pp usually needs with the account's actual play time. Above 1.1 means faster than typical, below 0.9 slower.",
              )}
            </p>
          </BwsCardNote>
        </div>
        <div className="bws-card-value-row">
          {oii !== null ? (
            <strong
              className={`bws-value${oiiTier ? ` bws-value--rank-tier${oiiTier}` : ""}`}
            >
              {number(oii, 2)}
            </strong>
          ) : (
            <span className="bws-card-state" role="status">
              —
            </span>
          )}
        </div>
      </div>
      {otrRating !== undefined && (
        <>
          <span className="bws-card-divider" aria-hidden="true" />
          <div className="bws-card-metric">
            <div className="bws-card-label-row">
              <span className="bws-card-label">o!TR</span>
              <BwsCardNote label={tr("About the o!TR rating")}>
                <p className="small muted">
                  {tr("osu!standard tournament rating from o!TR.")}
                </p>
                {otrRating && (
                  <RatingObservation
                    label={tr("Rating fetched")}
                    time={otrRating.fetchedAt}
                  />
                )}
                <p className="small muted">
                  <a
                    className="text-link"
                    href={otrRating?.profileUrl ?? "https://otr.stagec.net"}
                  >
                    {tr("View on o!TR")}
                  </a>
                </p>
              </BwsCardNote>
            </div>
            <div className="bws-card-value-row">
              {otrRating ? (
                <strong className="bws-value">
                  {number(otrRating.value, 2)}
                </strong>
              ) : (
                <span className="bws-card-state">{tr("No rating data")}</span>
              )}
            </div>
          </div>
        </>
      )}
      {profileRatings !== undefined && (
        <CoverPlayerRatings ratings={profileRatings} />
      )}
    </section>
  );
}

export function BwsSummary({
  value,
  variant = "detail",
  countryRank = null,
  globalRankPercent = null,
  oii = null,
  otrRating,
  profileRatings,
  badges = null,
  derivedPp = null,
  fallbackRank = null,
}: {
  value: Summary;
  variant?: "detail" | "compact";
  countryRank?: number | null;
  globalRankPercent?: number | null;
  oii?: number | null;
  otrRating?: OtrRating | null;
  profileRatings?: ProfileRatings | null;
  badges?: ProfileBadge[] | null;
  derivedPp?: number | null;
  fallbackRank?: number | null;
}) {
  const tr = useAppTranslations();
  if (variant === "compact")
    return (
      <CompactBwsSummary
        value={value}
        countryRank={countryRank}
        globalRankPercent={globalRankPercent}
        oii={oii}
        otrRating={otrRating}
        profileRatings={profileRatings}
        badges={badges}
        derivedPp={derivedPp}
        fallbackRank={fallbackRank}
      />
    );
  return (
    <section className="bws-summary" aria-label={tr("Badge-weighted seeding")}>
      <div className="bws-metrics">
        <div>
          <h3>{tr("BW-rank")}</h3>
          {value.value !== null ? (
            <p>
              <strong className="bws-value">
                {new Intl.NumberFormat(tr.locale, {
                  maximumFractionDigits: 0,
                }).format(value.value)}
              </strong>
            </p>
          ) : (
            <p className="muted" role="status">
              {value.status === "unranked"
                ? tr("Unranked / unavailable")
                : tr("Badge eligibility pending staff review")}
            </p>
          )}
        </div>
        <div>
          <h3>{tr("Original pp")}</h3>
          <p>
            <strong>
              {value.rawPp === null
                ? tr("Unavailable")
                : new Intl.NumberFormat(tr.locale, {
                    maximumFractionDigits: 2,
                    notation: value.rawPp >= 1e12 ? "scientific" : "standard",
                  }).format(value.rawPp)}
            </strong>
          </p>
        </div>
        <div>
          <h3>{tr("BW-PP")}</h3>
          {value.adjustedPp !== null ? (
            <p>
              <strong className="bws-value">
                {new Intl.NumberFormat(tr.locale, {
                  maximumFractionDigits: 2,
                  notation:
                    value.adjustedPp >= 1e12 ? "scientific" : "standard",
                }).format(value.adjustedPp)}
              </strong>
            </p>
          ) : (
            <p className="muted" role="status">
              {value.ppStatus === "pending"
                ? tr("Badge eligibility pending staff review")
                : tr("Weighted pp unavailable (missing data or numeric limit)")}
            </p>
          )}
        </div>
      </div>
      <details className="bws-review-details">
        <summary>
          {tr("Explanation")}
          {value.stale && (
            <span className="small muted"> · {tr("Stale snapshot")}</span>
          )}
        </summary>
        <BwsNote value={value} />
      </details>
    </section>
  );
}
