"use client";

import Link from "next/link";
import { useId } from "react";
import { useAppTranslations } from "@/i18n/shared";
import { competitionStageLabel } from "@/lib/competition-stage";
import { findMappoolDeepLinkTarget } from "@/lib/mappool-deep-link";
import type { publicMappools } from "@/lib/mappool-reads";
import type { MappoolReviewSummaries } from "@/lib/mappool-reviews";
import type { PublicMappoolReplays } from "@/lib/public-mappool-replays";
import {
  publicMappoolHref,
  publicMappoolReferences,
} from "@/lib/public-url-aliases";
import { MappoolBrowser } from "./mappool-browser";
import { MappoolSpreadsheetDownload } from "./mappool-spreadsheet-download";
import {
  mappoolViewHref,
  selectMappool,
  useMappoolSelection,
  useMappoolView,
} from "./mappool-view-toggle";
import type { MappoolReviewViewer } from "./mappool-review-button";
import { PublicMappoolLinks } from "./public-mappool-links";
import { WorkspaceTabs } from "./workspace-tabs";
import styles from "./public-mappools.module.css";

type Pool = Awaited<ReturnType<typeof publicMappools>>[number];

/** Only published snapshots cross this boundary; changing a tab is a local read. */
export function PublicMappools({
  pools: published,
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
  const pools = (["group", "knockout", "exhibition"] as const).flatMap(
    (stage) => published.filter((pool) => pool.stage === stage),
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
  if (!active) return null;
  const focusedEntryId =
    deepLink?.poolId === active.id ? deepLink.entryId : undefined;
  const activeReference = references.referenceFor(active.id);
  const poolLabel = (pool: Pool) =>
    pools.filter((other) => other.name === pool.name).length > 1
      ? [
          ...new Set([
            tr(competitionStageLabel(pool.stage)),
            pool.roundName,
            pool.name,
          ]),
        ].join(" · ")
      : pool.name;
  return (
    <div className={styles.collection}>
      <header className={styles.context}>
        <div>
          <span className={styles.stage}>
            {tr(competitionStageLabel(active.stage))}
          </span>
          {active.roundName !== active.name && (
            <span className={styles.round}>{active.roundName}</span>
          )}
        </div>
        <div className={styles.poolMeta}>
          {active.publishedAt && (
            <p>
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
          <PublicMappoolLinks
            showcaseVodUrl={active.showcaseVodUrl}
            mappackUrl={active.mappackUrl}
          />
          <MappoolSpreadsheetDownload
            key={active.id}
            slug={slug}
            pool={active}
          />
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
      {pools.length > 1 ? (
        <WorkspaceTabs
          id={id}
          label={tr("Mappools")}
          appearance="line"
          value={active.id}
          onChange={(poolId) =>
            selectMappool(references.referenceFor(poolId), view)
          }
          items={pools.map((pool) => ({
            value: pool.id,
            label: `${poolLabel(pool)} · ${pool.entries.length}`,
            literal: true,
          }))}
        />
      ) : (
        <h2 id={`${id}-name`} className={styles.singleName}>
          {active.name}
        </h2>
      )}
      <section
        id={`${id}-panel`}
        role={pools.length > 1 ? "tabpanel" : undefined}
        aria-labelledby={pools.length > 1 ? `${id}-${active.id}` : `${id}-name`}
      >
        <MappoolBrowser
          key={active.id}
          slug={slug}
          pool={active}
          poolReference={activeReference}
          focusEntryId={focusedEntryId}
          openReviewInitially={focusedEntryId ? deepLink?.comment : undefined}
          replays={replays}
          reviewViewer={reviewViewer}
          reviewSummaries={reviewSummaries}
        />
      </section>
    </div>
  );
}
