import { PageHeading } from "@/components/ui";
import { getAppTranslations } from "@/i18n/server";
import Link from "next/link";

export async function generateMetadata() {
  const tr = await getAppTranslations();
  return { title: tr("Entertainment") };
}

export default async function EntertainmentPage() {
  const tr = await getAppTranslations();
  const pages = [
    { href: "/amusement/liru", label: tr("Mascot") },
    { href: "/amusement/gallery", label: tr("Gallery") },
    { href: "/amusement/chess", label: tr("Chess") },
  ];
  return (
    <div className="container page stack">
      <PageHeading title={tr("Entertainment")} />
      <nav className="stack" aria-label={tr("Entertainment")}>
        {pages.map(({ href, label }) => (
          <Link className="panel" href={href} key={href}>
            <h2>{label}</h2>
          </Link>
        ))}
      </nav>
    </div>
  );
}
