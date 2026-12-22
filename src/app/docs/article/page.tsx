import { featuredEdition } from "@/lib/featured-edition";
import { frontendTournaments } from "@/lib/frontend-data";
import { remotePage } from "@/lib/remote-page";
import { WikiDocument } from "@/components/wiki-document";
import { wikiArticles } from "@/lib/wiki-articles";
import { getAppTranslations } from "@/i18n/server";
export async function generateMetadata() {
  const tr = await getAppTranslations();
  return { title: tr("OCLR Wiki") };
}
export default async function Page() {
  const tr = await getAppTranslations();
  return remotePage(async () => {
    const selected = featuredEdition(await frontendTournaments());
    return (
      <WikiDocument
        article={wikiArticles(tr, selected?.slug, selected?.community)[0]}
      />
    );
  });
}
