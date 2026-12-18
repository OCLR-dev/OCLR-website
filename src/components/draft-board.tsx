import { useAppTranslations } from "@/i18n/shared";
import type { BroadcastBoard } from "@/lib/draft-types";
import Link from "next/link";
import { Avatar } from "./avatar";
import { DraftOverview } from "./draft-overview";
import {
  DraftResultsExplorer,
  type DraftExplorerRoster,
} from "./draft-results-explorer";
import { DraftRoundResults } from "./draft-round-results";
import { OclrLogo } from "./oclr-logo";

export const draftLabels = {
  setup: "Setup",
  ready: "Waiting to start",
  live: "Live draft",
  paused: "Paused",
  completed: "Draft completed",
  finalized: "Rosters finalized",
  aborted: "Draft stopped",
};

export function DraftBoardView({
  board,
  slug,
  privateTiers,
  presenter = false,
  connection,
  connected = true,
}: {
  board: BroadcastBoard;
  slug: string;
  privateTiers?: ReadonlyMap<number, number>;
  presenter?: boolean;
  connection?: string;
  connected?: boolean;
}) {
  const tr = useAppTranslations();
  const playerHref = (osuId: number) => `/players/${osuId}?edition=${slug}`;

  if (!presenter && !privateTiers) {
    const tiers = new Map<number, number>([
      ...board.rosters.map(({ team }) => [team.captain.osuId, 0] as const),
      ...board.picks.flatMap((pick) =>
        pick.tier === undefined
          ? []
          : [[pick.player.osuId, pick.tier] as const],
      ),
    ]);
    const canLinkTeams = board.state === "finalized";
    const teamHref = (teamId: string) =>
      canLinkTeams ? `/tournaments/${slug}/teams/${teamId}` : undefined;

    const rosters: DraftExplorerRoster[] = board.rosters.map(
      ({ team, players }) => ({
        teamId: team.id,
        teamName: team.name,
        teamHref: teamHref(team.id),
        active: team.id === board.activeTeam?.id,
        members: [
          team.captain,
          ...players.filter((p) => p.osuId !== team.captain.osuId),
        ].map((player) => ({
          osuId: player.osuId,
          username: player.username,
          href: playerHref(player.osuId),
          tier: tiers.get(player.osuId),
        })),
      }),
    );

    const picks = board.picks.map((pick) => ({
      id: pick.id,
      round: pick.roundPosition?.round,
      position: pick.roundPosition?.position ?? pick.turnIndex + 1,
      player: pick.player,
      playerHref: playerHref(pick.player.osuId),
      teamId: pick.team.id,
      teamName: pick.team.name,
      teamHref: teamHref(pick.team.id),
    }));

    const isComplete =
      board.state === "completed" || board.state === "finalized";
    const statusTone =
      board.state === "live"
        ? "live"
        : isComplete
          ? "complete"
          : "pending";

    return (
      <DraftResultsExplorer
        rosters={rosters}
        picks={picks}
        pool={board.pool?.map((p) => ({
          osuId: p.osuId,
          username: p.username,
          href: playerHref(p.osuId),
        }))}
        defaultTab="rosters"
        status={{
          label: tr(draftLabels[board.state]),
          tone: statusTone,
          isActiveTurn: !isComplete,
          turnHeading:
            board.activeTeam?.name ?? tr("Awaiting the next stage."),
          turnCaptain: board.activeTeam?.captain.username,
          turnIndex: board.turnIndex,
          turnCount: board.turnCount,
          connectionText: connection,
          connected,
          recordingUrl: board.recordingUrl ?? undefined,
        }}
      />
    );
  }

  return (
    <>
      <section
        className="draft-turn panel"
        aria-label={tr("Current draft turn")}
      >
        <div>
          <span
            className={`badge ${board.state === "live" ? "status-accepted" : "status-pending"}`}
          >
            {tr(draftLabels[board.state])}
          </span>
          <p className="eyebrow spaced">
            {board.turnCount
              ? tr("Pick {value0} of {value1}", {
                  value0: Math.min(board.turnIndex + 1, board.turnCount),
                  value1: board.turnCount,
                })
              : tr("No picks configured")}
          </p>
          <h2>
            {board.activeTeam?.name ??
              (board.state === "completed" || board.state === "finalized"
                ? tr("The draft is complete.")
                : tr("Awaiting the next stage."))}
          </h2>
          <p className="muted">
            {board.activeTeam
              ? tr("Captain {value0}", {
                  value0: board.activeTeam.captain.username,
                })
              : tr("Follow the published tournament announcements.")}
          </p>
          {board.turnCount > 0 && (
            <div className="draft-turn-progress" aria-hidden="true">
              <div
                style={{
                  width: `${Math.min(
                    100,
                    Math.round(
                      ((board.state === "completed" ||
                      board.state === "finalized"
                        ? board.turnCount
                        : Math.min(board.turnIndex + 1, board.turnCount)) /
                        board.turnCount) *
                        100,
                    ),
                  )}%`,
                }}
              />
            </div>
          )}
        </div>
        <div className="draft-turn-mark">
          <OclrLogo />
        </div>
      </section>
      {privateTiers ? (
        <DraftOverview board={board} tiers={privateTiers} privatePreview />
      ) : (
        <>
          <DraftOverview
            board={board}
            tiers={
              new Map([
                ...board.rosters.map(
                  ({ team }) => [team.captain.osuId, 0] as const,
                ),
                ...board.picks.flatMap((pick) =>
                  pick.tier === undefined
                    ? []
                    : [[pick.player.osuId, pick.tier] as const],
                ),
              ])
            }
            rostersOnly
          />
          <section
            aria-label={tr("Published pick history")}
            aria-live="polite"
            aria-relevant="additions"
          >
            <h2>{tr("Pick history")}</h2>
            {board.picks.length ? (
              <DraftRoundResults
                picks={board.picks.map((pick) => ({
                  id: pick.id,
                  round: pick.roundPosition?.round,
                  position: pick.roundPosition?.position ?? pick.turnIndex + 1,
                  player: pick.player,
                  playerLabel: (
                    <Link
                      className="text-link"
                      href={playerHref(pick.player.osuId)}
                      prefetch={false}
                    >
                      {pick.player.username}
                    </Link>
                  ),
                  teamLabel: pick.team.name,
                }))}
              />
            ) : (
              <p className="muted small">{tr("No picks published yet.")}</p>
            )}
          </section>
        </>
      )}
      {board.pool && (
        <section className="section-space">
          <h2>{tr("Remaining published pool")}</h2>
          <ul className="public-pool" role="list">
            {board.pool.map((p) => (
              <li key={p.osuId}>
                <Avatar osuId={p.osuId} username={p.username} />
                <Link
                  className="text-link"
                  href={playerHref(p.osuId)}
                  prefetch={false}
                >
                  {p.username}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
