"use client";
import Image from "next/image";
import { useAppTranslations } from "@/i18n/shared";

import {
  memo,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type {
  BroadcastBoard,
  DraftBoard,
  DraftIdentity,
} from "@/lib/draft-types";
import { Avatar } from "./avatar";
import {
  captureBroadcastScene,
  captureClosingScene,
  createBroadcastMotion,
  finalPickHold,
} from "./broadcast-pick-transition";
import { DraftTierBadge } from "./draft-tier-badge";
import {
  BroadcastRatingRadars,
  sameBroadcastRadarValues,
} from "./player-rating-radar";
import { RemoteReadOnlyContext } from "./staff-read-only";
import { usePoll } from "./use-poll";
import styles from "./broadcast-draft.module.css";

const liruPoses = [
  "01-wave",
  "02-ready",
  "03-wink",
  "04-cheer",
  "05-thumbs-up",
  "06-listen",
  "07-surprise",
  "08-think",
  "09-high-five",
  "10-bow",
];

const LiruRotation = memo(function LiruRotation({
  position,
}: {
  position: "header" | "selection";
}) {
  const [pose, setPose] = useState({ current: 0, advancing: false });
  const next = (pose.current + 1) % liruPoses.length;
  useEffect(() => {
    const preference = matchMedia("(prefers-reduced-motion: reduce)");
    let interval: number | undefined;
    let timeout: number | undefined;
    const promote = () =>
      setPose((current) =>
        current.advancing
          ? {
              current: (current.current + 1) % liruPoses.length,
              advancing: false,
            }
          : current,
      );
    const reset = () => {
      window.clearInterval(interval);
      window.clearTimeout(timeout);
      promote();
      if (!preference.matches) {
        interval = window.setInterval(() => {
          setPose((current) => ({ ...current, advancing: true }));
          timeout = window.setTimeout(promote, 400);
        }, 6000);
      }
    };
    reset();
    preference.addEventListener("change", reset);
    return () => {
      window.clearInterval(interval);
      window.clearTimeout(timeout);
      preference.removeEventListener("change", reset);
    };
  }, []);
  return (
    <div
      className={styles.liruRotation}
      data-liru-position={position}
      aria-hidden="true"
    >
      {[pose.current, next].map((index) => (
        <Image
          key={liruPoses[index]}
          src={`/mascot/liru/draft/${liruPoses[index]}.png`}
          alt=""
          fill
          sizes={
            position === "header"
              ? "(max-width: 733px) 44px, 6vw"
              : "(max-width: 600px) 45vw, 30vw"
          }
          unoptimized
          loading="eager"
          data-visible={index === (pose.advancing ? next : pose.current)}
        />
      ))}
    </div>
  );
});

// Retractions always clear the display. A delayed older snapshot must not rewind it.
export function acceptBroadcastSnapshot(
  current: DraftBoard | null,
  next: DraftBoard | null,
) {
  return (
    !current ||
    !next ||
    current.sessionId !== next.sessionId ||
    next.version >= current.version
  );
}

export function sameBroadcastSnapshot(
  previous: BroadcastBoard | null,
  next: BroadcastBoard | null,
) {
  if (previous === next) return true;
  if (
    !previous ||
    !next ||
    previous.sessionId !== next.sessionId ||
    previous.version !== next.version ||
    previous.state !== next.state ||
    previous.turnIndex !== next.turnIndex ||
    previous.turnCount !== next.turnCount ||
    previous.activeTeam?.id !== next.activeTeam?.id ||
    previous.activeTeam?.name !== next.activeTeam?.name ||
    previous.activeRound?.round !== next.activeRound?.round ||
    previous.activeRound?.position !== next.activeRound?.position
  )
    return false;

  // Earlier picks still participate in reveal/correction detection.
  if (!samePublishedPicks(previous, next)) return false;

  if (
    !previous.picks.slice(-5).every((pick, index) => {
      const candidate = next.picks[Math.max(next.picks.length - 5, 0) + index];
      return (
        pick.player.username === candidate.player.username &&
        pick.player.profile?.avatarUrl ===
          candidate.player.profile?.avatarUrl &&
        pick.team.name === candidate.team.name
      );
    })
  )
    return false;

  const before = previous.picks.at(-1);
  const after = next.picks.at(-1);
  return (
    before?.roundPosition?.round === after?.roundPosition?.round &&
    before?.roundPosition?.position === after?.roundPosition?.position &&
    before?.careerAppearance === after?.careerAppearance &&
    before?.player.profile?.status === after?.player.profile?.status &&
    before?.player.profile?.globalRank === after?.player.profile?.globalRank &&
    before?.player.profile?.pp === after?.player.profile?.pp &&
    before?.ratings?.otr === after?.ratings?.otr &&
    before?.ratings?.sip === after?.ratings?.sip &&
    before?.ratings?.etx === after?.ratings?.etx &&
    sameBroadcastRadarValues(before?.ratings, after?.ratings)
  );
}

export function shouldRevealPick(
  previous: DraftBoard | null,
  next: DraftBoard | null,
) {
  return newPublishedPicks(previous, next).length > 0;
}

function isDraftComplete(board: DraftBoard | null) {
  return board?.state === "completed" || board?.state === "finalized";
}

function samePublishedPick(
  pick: BroadcastBoard["picks"][number],
  next: BroadcastBoard["picks"][number] | undefined,
) {
  return (
    next?.id === pick.id &&
    next.turnIndex === pick.turnIndex &&
    next.player.osuId === pick.player.osuId &&
    next.team.id === pick.team.id &&
    next.tier === pick.tier
  );
}

function samePublishedPicks(previous: BroadcastBoard, next: BroadcastBoard) {
  return (
    previous.picks.length === next.picks.length &&
    previous.picks.every((pick, index) =>
      samePublishedPick(pick, next.picks[index]),
    )
  );
}

export function draftClosingAction(
  previous: BroadcastBoard | null,
  next: BroadcastBoard | null,
  allowMotion: boolean,
) {
  if (next?.state !== "finalized") return null;
  if (
    !allowMotion ||
    !previous ||
    previous.sessionId !== next.sessionId ||
    previous.state === "finalized" ||
    next.version <= previous.version ||
    next.turnCount < 1 ||
    next.turnIndex !== next.turnCount ||
    next.picks.at(-1)?.turnIndex !== next.turnCount - 1
  )
    return "direct";

  if (samePublishedPicks(previous, next)) return "curtain";
  return newPublishedPicks(previous, next).length ? "reveal" : "direct";
}

/** A correction/retraction is never a reveal. Require a monotonic append of
 * unique pick IDs, not merely a changed latest player or version. */
export function newPublishedPicks(
  previous: DraftBoard | null,
  next: DraftBoard | null,
) {
  if (
    !previous ||
    !next ||
    previous.sessionId !== next.sessionId ||
    next.version <= previous.version ||
    next.state === "aborted" ||
    next.picks.length <= previous.picks.length ||
    new Set(next.picks.map((p) => p.id)).size !== next.picks.length ||
    !previous.picks.every((pick, index) =>
      samePublishedPick(pick, next.picks[index]),
    )
  )
    return [];
  return next.picks.slice(previous.picks.length);
}

function Portrait({
  player,
  featured = false,
}: {
  player: DraftIdentity;
  featured?: boolean;
}) {
  return (
    <div
      className={featured ? styles.portrait : styles.smallPortrait}
      data-feature-part={featured ? "portrait" : undefined}
    >
      <Avatar
        key={`${player.osuId}:${player.profile?.avatarUrl ?? "default"}`}
        osuId={player.osuId}
        username={player.username}
        avatarUrl={player.profile?.avatarUrl ?? undefined}
      />
      {featured && (
        <span
          className={styles.partGlow}
          data-part-glow="portrait"
          aria-hidden="true"
        />
      )}
    </div>
  );
}
const format = (value: number | null | undefined) =>
  value == null
    ? "—"
    : new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(
        value,
      );

function StatRoll({ id, text }: { id: string; text: string }) {
  return (
    <dd className={styles.statRoll}>
      <span data-motion-number={id}>{text}</span>
    </dd>
  );
}

export function BroadcastDraft({
  slug,
  editionName,
  logo,
  numbered,
  initial,
  available,
  background,
}: {
  slug: string;
  editionName: string;
  logo: string | null;
  numbered: boolean;
  initial: BroadcastBoard | null;
  available: boolean;
  background: "opaque" | "transparent";
}) {
  const tr = useAppTranslations();
  const remote = useContext(RemoteReadOnlyContext);

  const {
    value: board,
    connected,
    received,
  } = usePoll<BroadcastBoard>(
    `/api/tournaments/${slug}/draft?overlay=1`,
    initial,
    {
      accept: acceptBroadcastSnapshot,
      equal: sameBroadcastSnapshot,
      credentials: remote ? "same-origin" : "omit",
      initiallyConnected: available,
      refreshBroadcastProfile: true,
    },
  );
  const [logoFailed, setLogoFailed] = useState(false);
  const branded = logo !== null && !logoFailed;
  const complete = isDraftComplete(board);
  const endsWithClosing = branded && board?.state === "finalized";
  const [closing, setClosing] = useState<"direct" | "transition" | null>(() =>
    branded && initial?.state === "finalized" ? "direct" : null,
  );
  if (!endsWithClosing && closing !== null) setClosing(null);
  const showClosing = endsWithClosing && closing !== null;
  const wasShowingClosing = useRef(showClosing);
  const closingScene =
    useRef<ReturnType<typeof captureClosingScene>>(undefined);
  const scheduledClosing = useRef<(() => void) | undefined>(undefined);
  const cancelClosing = useCallback(() => {
    scheduledClosing.current?.();
    scheduledClosing.current = undefined;
  }, []);
  const previous = useRef(initial);
  const wasConnected = useRef(available);
  const wasReceived = useRef(false);
  const seen = useRef(new Set(initial?.picks.map((p) => p.id)));
  const root = useRef<HTMLDivElement>(null);
  const scene = useRef<ReturnType<typeof captureBroadcastScene>>(undefined);
  const sceneLocale = useRef("");
  const [motion] = useState(createBroadcastMotion);
  const suspended = useRef(false);
  const locale = tr.locale;
  useEffect(() => {
    const overlay = root.current;
    if (!overlay) return;
    const preference = matchMedia("(prefers-reduced-motion: reduce)");
    const settle = () => {
      if (scheduledClosing.current) {
        cancelClosing();
        setClosing("direct");
      }
      motion.stop(overlay);
      motion.sync(overlay);
    };
    const visibility = () => {
      if (document.hidden) {
        suspended.current = true;
        settle();
      }
    };
    const reduce = () => {
      if (preference.matches) settle();
    };
    document.addEventListener("visibilitychange", visibility);
    preference.addEventListener("change", reduce);
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      preference.removeEventListener("change", reduce);
      cancelClosing();
      motion.stop(overlay);
    };
  }, [cancelClosing, motion]);
  useLayoutEffect(() => {
    const overlay = root.current;
    if (!overlay) return;
    const old = previous.current;
    const continuous =
      connected &&
      wasConnected.current &&
      received &&
      wasReceived.current &&
      !suspended.current &&
      !document.hidden;
    const sameSession = old && board && old.sessionId === board.sessionId;
    if (!sameSession && board) seen.current.clear();
    const allowMotion =
      continuous && !matchMedia("(prefers-reduced-motion: reduce)").matches;
    const additions =
      !showClosing && allowMotion
        ? newPublishedPicks(old, board).filter(
            (pick) => !seen.current.has(pick.id),
          )
        : [];
    const keepClosing =
      scheduledClosing.current &&
      endsWithClosing &&
      allowMotion &&
      sameSession &&
      samePublishedPicks(old, board);
    const closingAction =
      endsWithClosing && !showClosing && !keepClosing
        ? draftClosingAction(old, board, allowMotion)
        : null;
    const revealFinalPick = closingAction === "reveal" && additions.length > 0;
    const closeDirectly =
      endsWithClosing &&
      !showClosing &&
      !keepClosing &&
      !revealFinalPick &&
      closingAction !== "curtain";
    if (!keepClosing) cancelClosing();
    // Read the new layout before stopping or starting any DOM effects.
    const nextScene = keepClosing
      ? scene.current
      : showClosing || closeDirectly || closingAction === "curtain" || !board
        ? undefined
        : board !== old || !scene.current || sceneLocale.current !== locale
          ? captureBroadcastScene(
              overlay,
              sameSession ? scene.current : undefined,
            )
          : scene.current;
    const beginCurtain = () => {
      closingScene.current = captureClosingScene(overlay);
      setClosing("transition");
    };

    if (keepClosing) {
      if (board !== old) motion.refresh(overlay);
    } else if (showClosing) {
      if (
        !wasShowingClosing.current ||
        !allowMotion ||
        !sameSession ||
        !samePublishedPicks(old, board)
      ) {
        motion.stop(overlay);
        motion.sync(overlay);
        if (
          !wasShowingClosing.current &&
          closing === "transition" &&
          allowMotion &&
          sameSession &&
          closingScene.current
        )
          motion.revealClosing(overlay, closingScene.current);
        closingScene.current = undefined;
      }
    } else if (closingAction === "curtain") {
      beginCurtain();
    } else if (closeDirectly) {
      motion.stop(overlay);
      motion.sync(overlay);
      setClosing("direct");
    } else if (additions.length && board) {
      const previousPick = old?.picks.at(-1);
      motion.reveal(
        overlay,
        scene.current,
        nextScene,
        previousPick?.tier === board.picks.at(-1)?.tier,
        old?.activeTeam?.id === board.activeTeam?.id,
      );
      if (revealFinalPick) {
        const timer = window.setTimeout(() => {
          scheduledClosing.current = undefined;
          beginCurtain();
        }, finalPickHold);
        scheduledClosing.current = () => window.clearTimeout(timer);
      }
    } else if (
      !continuous ||
      !sameSession ||
      old.version !== board.version ||
      !board ||
      !motion.running
    ) {
      motion.stop(overlay);
      motion.sync(overlay);
    } else if (nextScene !== scene.current) {
      motion.refresh(overlay);
    }
    wasShowingClosing.current = showClosing;
    scene.current = nextScene;
    sceneLocale.current = locale;
    board?.picks.forEach((pick) => seen.current.add(pick.id));
    previous.current = board;
    wasConnected.current = connected;
    wasReceived.current = received;
    if (connected && received && board !== old && !document.hidden)
      suspended.current = false;
  }, [
    board,
    cancelClosing,
    closing,
    connected,
    endsWithClosing,
    received,
    locale,
    motion,
    showClosing,
  ]);
  const latest = showClosing ? undefined : board?.picks.at(-1);
  const waitingForFirstPick = !latest && board?.state === "live";
  const showStageHeadline = showClosing || (branded && waitingForFirstPick);
  const showHeaderLiru =
    branded &&
    latest !== undefined &&
    (board?.state === "live" || board?.state === "paused" || complete);
  const ratings = latest?.ratings;
  const ratingNumber = new Intl.NumberFormat(tr.locale, {
    maximumFractionDigits: 2,
  });
  const etxNumber = new Intl.NumberFormat(tr.locale, {
    maximumFractionDigits: 2,
  });
  const order = board?.turnCount
    ? Math.min(board.turnIndex + (complete ? 0 : 1), board.turnCount)
    : null;
  const awaitingFinalization = branded && complete && !showClosing;
  const showPickingIndicator =
    connected &&
    (awaitingFinalization ||
      (board?.state === "live" && board.activeTeam != null));
  const turnTeam = awaitingFinalization ? latest?.team : board?.activeTeam;
  const turnRound = awaitingFinalization
    ? latest?.roundPosition
    : board?.activeRound;
  return (
    <div
      className={styles.broadcast}
      ref={root}
      data-broadcast
      data-background={background}
    >
      {background === "opaque" && (
        <div className={styles.starlight} aria-hidden="true" />
      )}
      <header className={styles.header}>
        <div className={styles.branding}>
          <div className={styles.brand}>
            {branded ? (
              <>
                <Image
                  src={logo}
                  onError={() => setLogoFailed(true)}
                  alt={numbered ? editionName : ""}
                  width={1200}
                  height={490}
                  unoptimized
                />
                {!numbered && (
                  <span className={styles.editionName}>{editionName}</span>
                )}
              </>
            ) : (
              <>
                OCLR<span>osu! Chinese League Rookie</span>
              </>
            )}
          </div>
          <h1>{tr("Draft Day")}</h1>
        </div>
        <section
          className={styles.streamChat}
          data-stream-chat
          aria-label={tr("Live stream chat")}
        >
          {showHeaderLiru && <LiruRotation position="header" />}
          <div className={styles.streamChatSlot} data-stream-chat-slot />
        </section>
      </header>

      <div className={styles.stage}>
        <section
          className={styles.selection}
          data-featured
          data-stage-headline={
            showClosing ? "closing" : showStageHeadline ? "opening" : undefined
          }
          aria-label={
            showClosing
              ? tr("Draft complete!")
              : tr("Latest published selection")
          }
        >
          <span
            className={styles.borderGlow}
            data-border-glow
            aria-hidden="true"
          />
          <span
            className={styles.starSweep}
            data-star-sweep
            aria-hidden="true"
          />
          <div className={styles.featureViewport}>
            <div data-pick-feature>
              {!showStageHeadline && (
                <div className={styles.selectionHeading}>
                  <p
                    className={styles.stageLabel}
                    data-feature-part={latest ? "heading" : undefined}
                  >
                    {latest
                      ? latest.roundPosition
                        ? tr(
                            "Round {round} · Pick {position} · Overall pick {overall}",
                            {
                              ...latest.roundPosition,
                              overall: latest.turnIndex + 1,
                            },
                          )
                        : tr("Overall pick {overall}", {
                            overall: latest.turnIndex + 1,
                          })
                      : tr("Latest published selection")}
                  </p>
                  {latest?.tier ? (
                    <div className={styles.tierFrame} data-feature-tier>
                      <DraftTierBadge
                        tier={latest.tier}
                        className={styles.featuredTier}
                      />
                      <span
                        className={styles.partGlow}
                        data-part-glow="tier"
                        aria-hidden="true"
                      />
                    </div>
                  ) : null}
                </div>
              )}
              <div
                className={styles.featured}
                aria-live="polite"
                aria-atomic="true"
              >
                {latest && <Portrait player={latest.player} featured />}
                <div className={styles.identity}>
                  <h2
                    data-feature-part={latest ? "name" : undefined}
                    data-closing-title={showClosing || undefined}
                    className={
                      showStageHeadline ? styles.stageHeadline : undefined
                    }
                  >
                    {latest?.player.username ??
                      (showClosing
                        ? tr("Draft complete!")
                        : showStageHeadline
                          ? tr("Starting soon...")
                          : tr("No picks published yet."))}
                  </h2>
                  {latest ? (
                    <>
                      {latest.careerAppearance && (
                        <p
                          className={styles.appearance}
                          data-feature-part="appearance"
                        >
                          {latest.careerAppearance === 1
                            ? tr("First OCLR appearance")
                            : tr("OCLR appearance {count}", {
                                count: latest.careerAppearance,
                              })}
                        </p>
                      )}
                      <dl
                        className={styles.statistics}
                        data-profile-status={
                          latest.player.profile?.status ?? "loading"
                        }
                      >
                        <div>
                          <dt>PP</dt>
                          <StatRoll
                            id="pp"
                            text={format(latest.player.profile?.pp)}
                          />
                        </div>
                        <div>
                          <dt>
                            {tr("Global rank")}
                            {latest.player.profile?.status !== "fresh" && (
                              <small className={styles.profileNotice}>
                                {latest.player.profile?.status === "unavailable"
                                  ? tr("Unavailable")
                                  : tr("Loading…")}
                              </small>
                            )}
                          </dt>
                          <StatRoll
                            id="rank"
                            text={
                              latest.player.profile?.globalRank == null
                                ? "—"
                                : `#${format(latest.player.profile.globalRank)}`
                            }
                          />
                        </div>
                        <div>
                          <dt>o!TR</dt>
                          <StatRoll
                            id="otr"
                            text={
                              ratings?.otr == null
                                ? "—"
                                : ratingNumber.format(ratings.otr)
                            }
                          />
                        </div>
                        <div>
                          <dt>{tr("SIP")}</dt>
                          <StatRoll
                            id="sip"
                            text={
                              ratings?.sip == null
                                ? "—"
                                : ratingNumber.format(ratings.sip)
                            }
                          />
                        </div>
                        <div>
                          <dt>{tr("ETX")}</dt>
                          <StatRoll
                            id="etx"
                            text={
                              ratings?.etx == null
                                ? "—"
                                : etxNumber.format(ratings.etx)
                            }
                          />
                        </div>
                      </dl>
                      <p
                        className={styles.destination}
                        data-feature-part="team"
                      >
                        {latest.team.name}
                        <span
                          className={styles.partGlow}
                          data-part-glow="team"
                          aria-hidden="true"
                        />
                      </p>
                    </>
                  ) : null}
                </div>
              </div>
            </div>
          </div>
          {showStageHeadline && <LiruRotation position="selection" />}
        </section>
        <section
          className={styles.turn}
          data-turn-card
          data-state={board?.state ?? "waiting"}
          aria-label={tr("Current published captain turn")}
        >
          <div className={styles.turnHeading} data-turn-heading>
            <div className={styles.turnLine}>
              <p className={styles.stageLabel} data-turn-label>
                {awaitingFinalization
                  ? tr("Awaiting roster confirmation")
                  : complete
                    ? tr("DRAFT COMPLETE")
                    : board?.state === "paused"
                      ? tr("ON HOLD")
                      : tr("Next pick")}
              </p>
            </div>
            {showPickingIndicator && (
              <span
                className={styles.pickingStatus}
                data-picking-status
                role="img"
                aria-label={
                  awaitingFinalization
                    ? tr("Awaiting roster confirmation")
                    : tr("Captain is picking")
                }
              >
                <span className={styles.pickingIndicator} aria-hidden="true" />
                <span
                  className={styles.pickingPulse}
                  data-picking-pulse
                  aria-hidden="true"
                />
              </span>
            )}
          </div>
          <div className={styles.turnContent}>
            <div data-turn-info>
              <div className={styles.turnLine}>
                <span
                  className={styles.turnTeamGlow}
                  data-turn-team-glow
                  aria-hidden="true"
                />
                <h2 data-turn-team>
                  {turnTeam?.name ??
                    (complete
                      ? tr("Teams assembled.")
                      : tr("Waiting for the next stage."))}
                </h2>
              </div>
              {turnRound && (
                <div className={styles.turnLine}>
                  <p className={styles.round} data-turn-round>
                    {tr("Round {round} · Pick {position}", turnRound)}
                  </p>
                </div>
              )}
            </div>
            <div className={styles.progress}>
              <span className={styles.turnValue}>
                {order === null ? (
                  "—"
                ) : (
                  <>
                    <span
                      className={styles.turnDigit}
                      style={{
                        minInlineSize: `${String(board?.turnCount).length}ch`,
                      }}
                    >
                      <span data-turn-digit>{order}</span>
                    </span>
                    {" / "}
                    {board?.turnCount}
                  </>
                )}
              </span>
              <p>{tr("Overall pick order")}</p>
            </div>
          </div>
        </section>
      </div>

      <div className={styles.details}>
        <section
          className={styles.ratings}
          data-ratings
          data-draft-closing={showClosing || undefined}
          aria-labelledby="broadcast-ratings-heading"
        >
          {showClosing ? (
            <>
              <span
                className={styles.ratingsGlow}
                data-ratings-glow
                aria-hidden="true"
              />
              <h2
                id="broadcast-ratings-heading"
                className={styles.closingMessage}
                data-closing-message
              >
                {tr(
                  "Captains, gather your teams.\nLiru wishes you success in {edition}!",
                  { edition: editionName },
                )}
              </h2>
            </>
          ) : (
            <div className={styles.ratingDisplay} data-rating-display>
              <h2 id="broadcast-ratings-heading">{tr("Player ratings")}</h2>
              {latest ? (
                <BroadcastRatingRadars ratings={ratings} />
              ) : (
                <p className={styles.caption}>
                  {waitingForFirstPick
                    ? tr("Waiting...")
                    : tr("No rating data")}
                </p>
              )}
            </div>
          )}
        </section>
        <section
          className={styles.history}
          data-history
          aria-labelledby="broadcast-results-heading"
          tabIndex={0}
        >
          <h2 id="broadcast-results-heading">{tr("Recent draft results")}</h2>
          {board?.picks.length ? (
            <ol>
              {board.picks
                .slice(-5)
                .reverse()
                .map((pick) => (
                  <li key={pick.id} data-history-pick={pick.id}>
                    <span
                      className={styles.historyGlow}
                      data-history-glow
                      aria-hidden="true"
                    />
                    <span className={styles.pickNumber}>
                      {String(pick.turnIndex + 1).padStart(2, "0")}
                    </span>
                    <Portrait player={pick.player} />
                    <div>
                      <strong>{pick.player.username}</strong>
                      <p>{pick.team.name}</p>
                    </div>
                    {pick.tier ? <DraftTierBadge tier={pick.tier} /> : null}
                  </li>
                ))}
            </ol>
          ) : (
            <p className={styles.caption}>
              {waitingForFirstPick
                ? tr("Waiting...")
                : tr("No selections published yet.")}
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
