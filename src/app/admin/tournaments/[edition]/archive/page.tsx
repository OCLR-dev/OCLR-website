import { ArchiveImporter } from "@/components/archive-importer";
import { ArchiveSourceRecords } from "@/components/archive-source-records";
import { SheetIcon } from "@/components/sheet-icon";
import { PageHeading } from "@/components/ui";
import { getAppTranslations } from "@/i18n/server";
import { authorizedPage } from "@/lib/auth/page";
import { requireStaff } from "@/lib/auth/staff-request";
import { remotePage } from "@/lib/remote-page";
import { tournamentForAdmin } from "@/lib/tournament-reads";
import styles from "./archive-appendix.module.css";
import recordStyles from "@/components/archive-records.module.css";
async function Issue271Page({
  params,
}: {
  params: Promise<{ edition: string }>;
}) {
  return authorizedPage(async () => {
    const tr = await getAppTranslations();
    const data = await tournamentForAdmin(
      await requireStaff(),
      (await params).edition,
    );
    return (
      <>
        <PageHeading title={tr("Historical archive")} />
        <ArchiveImporter
          slug={data.edition.slug}
          revision={data.revision}
          published={data.edition.published}
          eligible={
            data.edition.status === "completed" && !data.edition.registration
          }
          archive={data.edition.archive}
        />
        {data.edition.archive && (
          <details data-archive-appendix className={styles.appendix}>
            <summary className={styles.heading}>
              <h2>
                {tr("Historical source appendix")}
                <SheetIcon kind="expand" />
              </h2>
            </summary>
            <div className={styles.records}>
              <ArchiveSourceRecords archive={data.edition.archive} />
              <details className={recordStyles.drawer}>
                <summary>{tr("All import fields")}</summary>
                <div className={recordStyles.drawerBody}>
                  <pre
                    className={styles.json}
                    role="region"
                    aria-label={tr("All import fields")}
                    tabIndex={0}
                  >
                    {JSON.stringify(data.edition.archive, null, 2)}
                  </pre>
                </div>
              </details>
            </div>
          </details>
        )}
      </>
    );
  });
}

export default function Page(props: Parameters<typeof Issue271Page>[0]) {
  return remotePage(() => Issue271Page(props));
}
