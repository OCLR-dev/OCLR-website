import { PageHeading } from "@/components/ui";
import styles from "@/components/section-hub.module.css";
import { getAppTranslations } from "@/i18n/server";
import { publicNews } from "@/lib/public-news";
import {
  publicNewsDate,
  publicNewsDateTime,
  publicNewsKind,
} from "@/lib/public-news-model";
import { remotePage } from "@/lib/remote-page";
import { wikiArticles, wikiHref } from "@/lib/wiki-articles";
import Link from "next/link";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const tr = await getAppTranslations();
  return { title: tr("Resources") };
}

function ArrowIcon() {
  return (
    <svg
      className={styles.arrowIcon}
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5 12h14" />
      <path d="m12 5 7 7-7 7" />
    </svg>
  );
}

async function ResourcesHubPage() {
  const tr = await getAppTranslations();
  const [announcements, articles] = await Promise.all([
    publicNews(undefined, tr),
    Promise.resolve(wikiArticles(tr)),
  ]);
  const latestAnnouncements = announcements.slice(0, 4);

  return (
    <div className={`container page ${styles.hubPage}`}>
      <div className={styles.hubHeader}>
        <PageHeading title={tr("Resources")} />
        <div className={styles.hubHeaderMeta}>
          {announcements.length > 0 && (
            <span className={styles.metaPill}>
              {tr("{count} announcements", { count: announcements.length })}
            </span>
          )}
          <span className={styles.metaPill}>
            {tr("{count} articles", { count: articles.length })}
          </span>
        </div>
      </div>

      <nav className={styles.docsBento} aria-label={tr("Resources")}>
        <section
          className={styles.bentoPanel}
          aria-labelledby="announcements-heading"
        >
          <Link className={styles.cardHeader} href="/docs/news">
            <div className={styles.cardTitleGroup}>
              <span className={styles.iconBadge} aria-hidden="true">
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="m3 11 18-5v12L3 13v-2Z" />
                  <path d="M11.6 16.8a3 3 0 1 1-5.8-1.6" />
                </svg>
              </span>
              <h2 className={styles.cardHeading} id="announcements-heading">
                {tr("Announcements")}
              </h2>
            </div>
            <ArrowIcon />
          </Link>

          {latestAnnouncements.length > 0 ? (
            <ul className={styles.newsFeed}>
              {latestAnnouncements.map((item, index) => (
                <li key={item.slug} className={styles.newsItem}>
                  <div className={styles.newsRow}>
                    <div className={styles.newsMeta}>
                      <span
                        className={`${styles.kindBadge}${
                          index === 0 ? ` ${styles.kindBadgeAccent}` : ""
                        }`}
                      >
                        {publicNewsKind(item, tr)}
                      </span>
                      <time
                        className={styles.newsDate}
                        dateTime={publicNewsDateTime(item)}
                      >
                        {item.future ? tr("Scheduled for ") : ""}
                        {publicNewsDate(item, tr.locale)}
                      </time>
                    </div>
                    <h3 className={styles.newsTitle}>
                      <Link
                        className={styles.newsTitleLink}
                        href={`/docs/news/${item.slug}`}
                      >
                        {item.title}
                      </Link>
                    </h3>
                    {index === 0 && item.summary && (
                      <p className={styles.newsSummary}>{item.summary}</p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className={styles.emptyNote}>{tr("No announcements yet.")}</p>
          )}
        </section>

        <div className={styles.docsSideStack}>
          <section
            className={styles.bentoPanel}
            aria-labelledby="articles-heading"
          >
            <Link className={styles.cardHeader} href="/docs/article">
              <div className={styles.cardTitleGroup}>
                <span className={styles.iconBadge} aria-hidden="true">
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20" />
                  </svg>
                </span>
                <h2 className={styles.cardHeading} id="articles-heading">
                  {tr("Articles")}
                </h2>
              </div>
              <ArrowIcon />
            </Link>

            <ul className={styles.articleList}>
              {articles.map((article) => (
                <li key={article.slug} className={styles.articleItem}>
                  <span className={styles.articleCategory}>
                    {article.category}
                  </span>
                  <Link
                    className={styles.articleTitleLink}
                    href={wikiHref(article.slug)}
                  >
                    {article.title}
                  </Link>
                </li>
              ))}
            </ul>
          </section>

          <Link className={styles.bentoCardLink} href="/docs/about">
            <div className={styles.cardHeader}>
              <div className={styles.cardTitleGroup}>
                <span className={styles.iconBadge} aria-hidden="true">
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                    <circle cx="9" cy="7" r="4" />
                    <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
                    <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                  </svg>
                </span>
                <h2 className={styles.cardHeading}>{tr("About")}</h2>
              </div>
              <ArrowIcon />
            </div>
          </Link>
        </div>
      </nav>
    </div>
  );
}

export default function ResourcesPage() {
  return remotePage(() => ResourcesHubPage());
}
