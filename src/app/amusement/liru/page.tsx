import { featuredEdition } from "@/lib/featured-edition";
import { frontendTournaments } from "@/lib/frontend-data";
import { seasonNumber } from "@/lib/player-timeline";
import { WikiDocument } from "@/components/wiki-document";
import { getAppTranslations } from "@/i18n/server";
import { remotePage } from "@/lib/remote-page";
import { mascotArticle } from "@/lib/wiki-articles";
import { notFound } from "next/navigation";
import "../../community-interactions.css";
import "../../tournaments/[edition]/information.css";
import "../../docs/article/wiki.css";

export async function generateMetadata() {
  const tr = await getAppTranslations();
  return { title: tr("Mascot") };
}

async function MascotPage() {
  const tr = await getAppTranslations();
  const article = mascotArticle(
    tr,
    seasonNumber(featuredEdition(await frontendTournaments())?.season),
  );
  if (!article) notFound();
  return (
    <WikiDocument
      article={article}
      navigation={false}
      eyebrow={tr("Entertainment")}
    />
  );
}

export default function Page() {
  return remotePage(MascotPage);
}
