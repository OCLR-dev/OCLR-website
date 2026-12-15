"use client";
import { useMemo } from "react";
import Link from "./pending-link";
import {
  DoubleEliminationBracket,
  createTheme,
} from "@cm3tahkuh/react-tournament-brackets";
import type { MatchComponentProps } from "@cm3tahkuh/react-tournament-brackets/dist/src/types";
import { useAppTranslations } from "@/i18n/shared";
import type { ResolvedBracket } from "@/lib/bracket-model";
import {
  doubleBracketMatches,
  type LibraryMatch,
} from "@/lib/double-bracket-adapter";
import { TeamAvatar } from "./team-avatar";
import { BracketColumns } from "./bracket-columns";
import { displayStatusLabel } from "@/lib/match-status-label";

// The canvas background and connectors follow the active MainSheet tokens in
// globals.css, which matches these exact stroke values; keep them in sync.
const connectorColor = "#b5a0c9",
  connectorColorHighlight = "#edc4ff";
const theme = createTheme({
  textColor: { main: "#4b315b", highlighted: "#754099", dark: "#222" },
  matchBackground: { wonColor: "#ede5f4", lostColor: "#ffffff" },
  border: { color: "#d9cce5", highlightedColor: "#b785d2" },
  connectorColor,
  connectorColorHighlight,
});

export function BracketCanvas({
  group,
  editionSlug,
  teamUrls,
  captainIds,
}: {
  group: ResolvedBracket["groups"][number];
  editionSlug: string;
  teamUrls?: Record<string, string>;
  captainIds?: ReadonlyMap<string, number>;
}) {
  const tr = useAppTranslations();
  // Recorded appearances are not a conventional double-elimination tree.
  // The library can accept these graphs but omit disconnected branches and
  // cross-bracket links. Render every recorded match in chronological columns.
  const historical = group.rounds.some((r) =>
    r.matches.some((m) =>
      m.slots.some((s) => s.kind === "team" && s.sourceMatchId),
    ),
  );
  const data = useMemo(
    () => (historical ? null : doubleBracketMatches(group)),
    [group, historical],
  );
  const sources = group.rounds.flatMap((round) =>
    round.matches.flatMap((match) =>
      match.slots.filter((slot) => slot.sourceMatchId),
    ),
  );
  // A valid bracket need not fit the double-elimination library. Keep explicit
  // winner/loser routes in the existing column renderer; historical appearance
  // references retain their partial paths in the fallback below.
  if (
    !data &&
    sources.length > 0 &&
    sources.every((slot) => slot.kind === "winner" || slot.kind === "loser")
  )
    return (
      <BracketColumns
        bracket={{ editionSlug, groups: [group] }}
        teamUrls={teamUrls}
        captainIds={captainIds}
        hideGroupTabs
      />
    );
  if (!data)
    return (
      <div className={historical ? "bracket-library-references" : undefined}>
        {!historical && (
          <p className="bracket-archive-notice">
            {tr(
              "Some bracket sources are missing. Recorded matches are shown without invented advancement links.",
            )}
          </p>
        )}
        {historical && (
          <p className="bracket-archive-notice">
            {tr("Recorded appearance only (unconfirmed progression)")}
          </p>
        )}
        <BracketColumns
          bracket={{ editionSlug, groups: [group] }}
          teamUrls={teamUrls}
          captainIds={captainIds}
          hideGroupTabs
        />
      </div>
    );
  function MatchCard({
    match: value,
    topParty,
    bottomParty,
    onMouseEnter,
    onMouseLeave,
  }: MatchComponentProps) {
    const match = value as LibraryMatch;
    const hasBothTeams = match.original.slots.every(
      (slot) => slot.kind === "team",
    );
    const statusTone =
      match.original.status === "completed"
        ? "completed"
        : hasBothTeams
          ? "pending"
          : "scheduled";
    const statusLabel =
      match.original.status === "completed"
        ? tr("Completed")
        : hasBothTeams
          ? tr("Pending")
          : tr("Scheduled");
    return (
      <article
        className="match-card"
        data-match-id={match.id}
        data-details={Boolean(match.original.detailsUrl)}
        data-clickable={match.original.detailsUrl ? "true" : undefined}
        aria-labelledby={`match-${match.id}`}
      >
        {match.original.detailsUrl && (
          <Link
            className="match-card-link"
            href={match.original.detailsUrl}
            aria-label={match.original.label}
          />
        )}
        <div className="match-meta">
          <div className="match-meta-title">
            <h3 title={match.original.label} id={`match-${match.id}`}>
              {match.original.label}
            </h3>
          </div>
          <span
            className="match-status"
            data-status-tone={statusTone}
            title={statusLabel}
          >
            {displayStatusLabel(statusLabel, statusTone, tr.locale)}
          </span>
        </div>
        {[topParty, bottomParty].map((party, row) => {
          const slotIndex = Number(party.originalSlot ?? row),
            slot = match.original.slots[slotIndex];
          return (
            <div
              key={row}
              data-bracket-slot
              data-original-slot={slotIndex}
              className={`match-slot ${party.isWinner ? "match-winner" : "match-loser"}`}
              onMouseEnter={() => onMouseEnter(party.id)}
              onMouseLeave={onMouseLeave}
            >
              <span className="match-slot-identity" title={slot.label}>
                {slot.teamId ? (
                  <>
                    <Link
                      className="match-team-avatar-link"
                      href={
                        teamUrls?.[slot.teamId] ??
                        `/tournaments/${editionSlug}/teams/${slot.teamId}`
                      }
                      aria-label={slot.label}
                    >
                      <TeamAvatar
                        team={{
                          id: slot.teamId,
                          name: slot.label,
                          avatarKey: captainIds ? undefined : slot.avatarKey,
                          captainId: captainIds?.get(slot.teamId),
                        }}
                      />
                    </Link>
                    <span className="match-team-name">{slot.label}</span>
                  </>
                ) : (
                  slot.label
                )}
                {party.isWinner && (
                  <span className="sr-only">{tr(" (winner)")}</span>
                )}
              </span>
              <strong
                className="match-score"
                aria-label={tr("Score {value0}", {
                  value0: party.resultText ?? "unreported",
                })}
              >
                {party.resultText ?? "—"}
              </strong>
            </div>
          );
        })}
        {match.original.detailsUrl && (
          <p className="match-note">
            <Link className="text-link" href={match.original.detailsUrl}>
              {tr("Match details")}
            </Link>
          </p>
        )}
      </article>
    );
  }
  return (
    <>
      <h2 className="sr-only">{group.label}</h2>
      <div
        className={`bracket-library-scroll${historical ? " bracket-library-references" : ""}`}
        role="region"
        aria-label={tr("{value0} bracket; scroll horizontally", {
          value0: group.label,
        })}
        tabIndex={0}
      >
        <DoubleEliminationBracket
          matches={data}
          matchComponent={MatchCard}
          theme={theme}
          options={{
            style: {
              width: 224,
              boxHeight: 180,
              canvasPadding: 16,
              spaceBetweenColumns: 40,
              spaceBetweenRows: 24,
              connectorColor,
              connectorColorHighlight,
              roundHeader: { isShown: false, height: 0, marginBottom: 0 },
            },
          }}
        />
      </div>
    </>
  );
}
