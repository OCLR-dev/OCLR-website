"use client";
import { playoffFormat, type PlayoffVersion } from "@/lib/playoff-format";

import Link from "next/link";
import { useId, useMemo } from "react";
import { useAppTranslations } from "@/i18n/shared";
import { beatmapListCoverUrl } from "@/lib/beatmap-artwork";
import { competitionStageLabel } from "@/lib/competition-stage";
import { findMappoolDeepLinkTarget } from "@/lib/mappool-deep-link";
import { mappoolDisplayName } from "@/lib/mappool-label";
import { cachedImageUrl } from "@/lib/osu-image-urls";
import type { publicMappools } from "@/lib/mappool-reads";
import type { MappoolReviewSummaries } from "@/lib/mappool-reviews";
import type { PublicMappoolReplays } from "@/lib/public-mappool-replays";
import {
  publicMappoolHref,
  publicMappoolReferences,
} from "@/lib/public-url-aliases";
import {
  ArchivePoolStage,
  useArchivePoolStageFrames,
} from "./archive-pool-stage";
import { MappoolBrowser } from "./mappool-browser";
import { MappoolSpreadsheetDownload } from "./mappool-spreadsheet-download";
import {
  MappoolViewToggle,
  mappoolViewHref,
  selectMappool,
  useMappoolSelection,
  useMappoolView,
} from "./mappool-view-toggle";
import type { MappoolReviewViewer } from "./mappool-review-button";
import { PublicMappoolLinks } from "./public-mappool-links";
import { PageHeading } from "./ui";
import stageCards from "./player-participated-tournaments.module.css";
import styles from "./public-mappools.module.css";

type Pool = Awaited<ReturnType<typeof publicMappools>>[number];

/** Unique list covers for the pool's stage card, in saved map order. */
function poolStageArtwork(pool: Pool) {
  return [
    ...new Set(
      pool.entries.flatMap((entry) => {
        const url = beatmapListCoverUrl(entry.metadata.setId);
        return url ? [cachedImageUrl(url)] : [];
      }),
    ),
  ];
}

/** Only published snapshots cross this boundary; changing a tab is a local read. */
export function PublicMappools({
  pools: published,
  playoffPools = {},
  playoffs,
  initialPoolId,
  initialBid,
  initialSlot,
  initialComment,
  slug,
  replays,
  reviewViewer,
  reviewSummaries,
}: {
  pools: Pool[];
  playoffs?: PlayoffVersion;
  playoffPools?: Record<string, string>;
  initialPoolId?: string;
  initialBid?: string;
  initialSlot?: string;
  initialComment?: boolean;
  slug: string;
  replays?: PublicMappoolReplays;
  reviewViewer?: MappoolReviewViewer;
  reviewSummaries?: MappoolReviewSummaries;
}) {
  const tr = useAppTranslations();
  const id = useId();
  const mapped = new Set(Object.values(playoffPools));
  const complete = playoffFormat(slug, playoffs)?.pools.every((name) =>
    mapped.has(name),
  );
  const pools = (["group", "knockout", "exhibition"] as const).flatMap(
    (stage) =>
      published.filter(
        (pool) =>
          pool.stage === stage &&
          (stage !== "knockout" || !complete || !!playoffPools[pool.id]),
      ),
  );
  const references = publicMappoolReferences(pools);
  const requestedPoolId = initialPoolId
    ? references.resolve(initialPoolId)
    : undefined;
  const deepLink = findMappoolDeepLinkTarget(
    pools,
    { bid: initialBid, slot: initialSlot, comment: initialComment },
    requestedPoolId,
  );
  const selectedPool = useMappoolSelection(
    pools.map((pool) => pool.id),
    references,
    requestedPoolId ? initialPoolId : deepLink?.poolId,
  );
  const active = pools.find((pool) => pool.id === selectedPool) ?? pools[0];
  const view = useMappoolView(active?.id ?? "");
  const stageSources = useMemo(
    () =>
      published.map((pool) => ({
        id: pool.id,
        name: "",
        artwork: poolStageArtwork(pool),
      })),
    [published],
  );
  const stageFrames = useArchivePoolStageFrames(stageSources);
  if (!active) return null;
  const focusedEntryId =
    deepLink?.poolId === active.id ? deepLink.entryId : undefined;
  const activeReference = references.referenceFor(active.id);
  const poolLabel = (pool: Pool) => {
    if (playoffPools[pool.id])
      return mappoolDisplayName(tr, playoffPools[pool.id]);
    const name = mappoolDisplayName(tr, pool.name, pool.id);
    return pools.filter((other) => other.name === pool.name).length > 1
      ? [
          ...new Set([
            tr(competitionStageLabel(pool.stage)),
            pool.roundName,
            name,
          ]),
        ].join(" · ")
      : name;
  };
  return (
    <>
      <div className={styles.heading}>
        <PageHeading
          title={tr("Mappools")}
          info={
            <MappoolViewToggle
              highlightActive
              className={styles.headingView}
              poolReference={activeReference}
              name={poolLabel(active)}
              view={view}
            />
          }
        />
      </div>
      <nav
        className={`archive-pool-stages ${stageCards.row} ${styles.stageSwitch}`}
        role="tablist"
        aria-label={tr("Mappools")}
        data-filtered
      >
        {pools.map((pool, index) => (
          <ArchivePoolStage
            key={pool.id}
            name={poolLabel(pool)}
            frame={stageFrames.get(pool.id)}
            current={pool.id === active.id}
            onSelect={() =>
              selectMappool(references.referenceFor(pool.id), view)
            }
            tab={{
              id: `${id}-${pool.id}`,
              controls: `${id}-panel`,
              tabIndex: pool.id === active.id ? 0 : -1,
              onKeyDown: (event) => {
                const next =
                  event.key === "ArrowRight"
                    ? (index + 1) % pools.length
                    : event.key === "ArrowLeft"
                      ? (index + pools.length - 1) % pools.length
                      : event.key === "Home"
                        ? 0
                        : event.key === "End"
                          ? pools.length - 1
                          : null;
                if (next === null) return;
                event.preventDefault();
                selectMappool(references.referenceFor(pools[next].id), view);
                document.getElementById(`${id}-${pools[next].id}`)?.focus();
              },
            }}
          />
        ))}
      </nav>
      <div className={styles.collection}>
        <header className={styles.context}>
          <div className={styles.contextIdentity}>
            <span className={styles.stage}>
              {tr(competitionStageLabel(active.stage))}
            </span>
            {active.roundName !== active.name && (
              <span className={styles.round}>{active.roundName}</span>
            )}
            {active.publishedAt && (
              <p className={styles.published}>
                {tr("Released")} ·{" "}
                <time dateTime={active.publishedAt.toISOString()}>
                  {new Intl.DateTimeFormat(tr.locale, {
                    timeZone: "UTC",
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  }).format(active.publishedAt)}
                </time>
              </p>
            )}
          </div>
          <div className={styles.poolMeta}>
            <div className={styles.resourceGroup}>
              <PublicMappoolLinks
                showcaseVodUrl={active.showcaseVodUrl}
                mappackUrl={active.mappackUrl}
              />
              <MappoolSpreadsheetDownload
                key={active.id}
                slug={slug}
                pool={active}
              />
            </div>
            <Link
              className={styles.poolLink}
              href={mappoolViewHref(
                publicMappoolHref(slug, activeReference),
                view,
              )}
              prefetch={false}
              onNavigate={(event) => {
                event.preventDefault();
                selectMappool(activeReference, view);
              }}
              aria-label={`${tr("Mappool")}: ${active.name} ↗`}
              title={`${tr("Mappool")}: ${active.name}`}
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                aria-hidden="true"
                focusable="false"
              >
                <path d="M14 3h7v7m0-7L11 13M10 5H4v15h15v-6" />
              </svg>
            </Link>
          </div>
        </header>
        <section
          id={`${id}-panel`}
          role="tabpanel"
          aria-labelledby={`${id}-${active.id}`}
        >
          <MappoolBrowser
            key={active.id}
            slug={slug}
            pool={active}
            focusEntryId={focusedEntryId}
            openReviewInitially={focusedEntryId ? deepLink?.comment : undefined}
            replays={replays}
            reviewViewer={reviewViewer}
            reviewSummaries={reviewSummaries}
          />
        </section>
      </div>
    </>
  );
}
