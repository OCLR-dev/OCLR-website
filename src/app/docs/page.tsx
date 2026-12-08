import { PageHeading } from "@/components/ui";
import { getAppTranslations } from "@/i18n/server";
import Link from "next/link";

export async function generateMetadata() {
  const tr = await getAppTranslations();
  return { title: tr("Resources") };
}

export default async function ResourcesPage() {
  const tr = await getAppTranslations();
  const pages = [
    { href: "/docs/news", label: tr("Announcements") },
    { href: "/docs/article", label: tr("Articles") },
    { href: "/docs/about", label: tr("About") },
  ];
  return (
    <div className="container page stack">
      <PageHeading title={tr("Resources")} />
      <nav className="stack" aria-label={tr("Resources")}>
        {pages.map(({ href, label }) => (
          <Link className="panel" href={href} key={href}>
            <h2>{label}</h2>
          </Link>
        ))}
      </nav>
    </div>
  );
}
