import type { ReactNode } from "react";
import Link from "next/link";
import { useAppTranslations } from "@/i18n/shared";
import type { TeamRosterProfile } from "@/lib/team-roster-profiles";
import { Avatar } from "./avatar";
import { CountryFlag } from "./country-flag";
import { DraftTierBadge } from "./draft-tier-badge";
import { PlayerIdBadge } from "./player-id-badge";
import { Badge } from "./ui";

/** Shared roster card; callers supply only identities and roles they may show. */
export function PlayerCard({
  osuId,
  username,
  profileHref,
  roleLabel,
  roleCode,
  draftTier,
  profile,
  team,
  prefetch = false,
}: {
  osuId: number;
  username: string;
  profileHref: string;
  roleLabel?: string;
  roleCode?: string;
  draftTier?: number;
  profile?: TeamRosterProfile;
  team?: ReactNode;
  prefetch?: false;
}) {
  const tr = useAppTranslations();
  return (
    <li className="archive-player-card" data-role={roleCode}>
      {/* Keep the osu! profile, copy action and team above the card's OCLR link. */}
      <Link
        className="archive-player-card-link"
        href={profileHref}
        prefetch={prefetch}
        aria-label={`${tr("OCLR profile")}: ${username}`}
      />
      <div className="archive-player-avatar">
        <a
          href={`https://osu.ppy.sh/users/${osuId}/osu`}
          rel="noreferrer"
          tabIndex={-1}
          aria-hidden="true"
        >
          <Avatar osuId={osuId} username={username} />
        </a>
        <PlayerIdBadge
          osuId={osuId}
          palette={null}
          className="archive-player-id"
        />
      </div>
      <div className="archive-player-copy">
        <div className="archive-player-name">
          <span className="archive-player-name-label">
            {profile?.countryCode && (
              <CountryFlag code={profile.countryCode} size="small" />
            )}
            <a href={`https://osu.ppy.sh/users/${osuId}/osu`} rel="noreferrer">
              {username}
            </a>
          </span>
          {draftTier !== undefined && <DraftTierBadge tier={draftTier} />}
          {roleLabel && <Badge>{roleLabel}</Badge>}
        </div>
        {profile && (
          <dl className="archive-player-metrics">
            <div>
              <dt>{tr("Global rank")}</dt>
              <dd>
                {profile.globalRank === null
                  ? "—"
                  : `#${profile.globalRank.toLocaleString(tr.locale)}`}
              </dd>
            </div>
            <div>
              <dt>PP</dt>
              <dd>
                {profile.pp?.toLocaleString(tr.locale, {
                  maximumFractionDigits: 2,
                }) ?? "—"}
              </dd>
            </div>
          </dl>
        )}
        {team && <span className="archive-player-team">{team}</span>}
      </div>
    </li>
  );
}
