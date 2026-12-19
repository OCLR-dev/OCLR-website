import { PageHeading } from "@/components/ui";
import { getAppTranslations } from "@/i18n/server";
import { publicNewsItem } from "@/lib/public-news";
import { withFrontendReadRequest } from "@/lib/next-frontend-request";
import {
  publicNewsDate,
  publicNewsDateTime,
  publicNewsKind,
} from "@/lib/public-news-model";
import { remotePage } from "@/lib/remote-page";
import Link from "next/link";
import { notFound } from "next/navigation";
import styles from "./news-detail.module.css";
export const dynamic = "force-dynamic";
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const tr = await getAppTranslations();
  const { slug } = await params;
  const item = await withFrontendReadRequest(() =>
    publicNewsItem(slug, undefined, tr),
  );
  return {
    title: item?.title ?? tr("Announcement"),
    description: item?.summary,
  };
}
async function Issue271Page({ params }: { params: Promise<{ slug: string }> }) {
  const tr = await getAppTranslations();

  const { slug } = await params;
  const item = await publicNewsItem(slug, undefined, tr);
  if (!item) notFound();
  return (
    <article className="container page prose">
      <Link href="/docs/news" className="context-link">
        {tr("← All announcements")}
      </Link>
      <div className="spaced">
        <p className={`eyebrow news-kind ${styles.kindBadge}`}>
          {publicNewsKind(item, tr)}
        </p>
        <PageHeading
          eyebrow={
            <>
              {item.future ? tr("Scheduled for ") : ""}
              <time dateTime={publicNewsDateTime(item)}>
                {publicNewsDate(item, tr.locale)}
              </time>
            </>
          }
          title={item.title}
        >
          {item.summary}
        </PageHeading>
      </div>
      {item.source && (
        <p className={styles.sourceRow}>
          <Link
            className={`button secondary ${styles.sourceBtn}`}
            href={item.source.url}
          >
            {tr("View ")}
            {item.source.label}
          </Link>
        </p>
      )}
      {item.sections.map((s, i) => (
        <section key={i} className={styles.sectionCard}>
          <h2>{s.heading}</h2>
          <p className="preserve-lines">{s.body}</p>
        </section>
      ))}
    </article>
  );
}

export default function Page(props: Parameters<typeof Issue271Page>[0]) {
  return remotePage(() => Issue271Page(props));
}
