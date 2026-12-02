import Link from "next/link";
import { useAppTranslations } from "@/i18n/shared";
import {
  archiveCounts,
  type HistoricalArchive,
} from "@/lib/historical-archive";
import { SheetIcon } from "./sheet-icon";
import { WorkbenchActionIcon } from "./workbench-action-icon";
import styles from "./archive-overview.module.css";

export function ArchiveRecordCounts({
  counts,
  extra = [],
}: {
  counts: ReturnType<typeof archiveCounts>;
  extra?: [string, number][];
}) {
  const tr = useAppTranslations();
  const groups: { name?: string; metrics: [string, number][] }[] = [
    {
      name: tr("Participants"),
      metrics: [
        [tr("Teams"), counts.teams],
        [tr("Players & coaches"), counts.players],
        [tr("Draft picks"), counts.picks],
      ],
    },
    {
      name: tr("Matches & results"),
      metrics: [
        [tr("Recorded results"), counts.results],
        [tr("Unconfirmed records"), counts.incomplete],
      ],
    },
    {
      name: tr("Mappools"),
      metrics: [
        [tr("Mappools"), counts.pools],
        [tr("Maps"), counts.maps],
      ],
    },
  ];
  if (extra.length) groups.push({ metrics: extra });
  return (
    <div className={styles.recordCounts}>
      <div className={styles.metrics}>
        {groups.map(({ name, metrics }) => (
          <dl
            key={name ?? "extra"}
            aria-label={name}
            className={name ? styles.metricGroup : styles.extra}
          >
            {metrics.map(([label, value]) => (
              <div key={label} className={styles.metric}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        ))}
      </div>
    </div>
  );
}

export function ArchiveOverview({
  slug,
  archive,
  published,
  eligible,
  readOnly,
}: {
  slug: string;
  archive?: HistoricalArchive;
  published: boolean;
  eligible: boolean;
  readOnly: boolean;
}) {
  const tr = useAppTranslations();
  const base = `/admin/tournaments/${slug}`;
  const counts = archive && archiveCounts(archive);
  return (
    <section className={styles.overview} aria-label={tr("Archive overview")}>
      <div className={styles.header}>
        <div className={styles.identity}>
          <span className={styles.mark} aria-hidden="true">
            <WorkbenchActionIcon kind="history" />
          </span>
          <div className={styles.copy}>
            <div className={styles.title}>
              <h2>{archive ? tr("Saved archive") : tr("No saved archive")}</h2>
              {archive && (
                <span className={styles.status} data-published={published}>
                  {published ? tr("Published") : tr("Unpublished")}
                </span>
              )}
            </div>
            {(!eligible || published) && (
              <p>
                {tr(
                  "Import archives into an unpublished, completed tournament without registration.",
                )}
              </p>
            )}
            {!archive && eligible && !published && !readOnly && (
              <p>{tr("Ready for archive import")}</p>
            )}
          </div>
        </div>
        <div className={styles.actions}>
          {archive && (
            <Link className="button secondary" href={`${base}/archive/preview`}>
              {tr("Open saved archive preview")}
            </Link>
          )}
          {archive && !readOnly && (
            <a
              className={`text-link ${styles.textAction}`}
              href={`/api${base}/archive-json`}
              download
            >
              <SheetIcon kind="download" />
              {tr("Download historical season JSON")}
            </a>
          )}
          <Link
            className={`text-link ${styles.textAction}`}
            href={`${base}/settings`}
          >
            {tr("Tournament settings")}
          </Link>
        </div>
      </div>
      {counts && <ArchiveRecordCounts counts={counts} />}
    </section>
  );
}
