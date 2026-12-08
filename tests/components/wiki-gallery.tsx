import { createRoot } from "react-dom/client";
import { NextIntlClientProvider } from "next-intl";
import { WikiGallery } from "../../src/components/wiki-gallery";
import { LiruProfileCollection } from "../../src/components/liru-profile-collection";
import { liruGallery } from "../../src/lib/wiki-articles";
import { english } from "../../src/i18n/translate";
import en from "../../messages/en";
import "../../src/app/globals.css";
import "../../src/app/public-tournament.css";
import "../../src/app/community-interactions.css";
import "../../src/app/tournaments/[edition]/information.css";
import "../../src/app/docs/article/wiki.css";

document.documentElement.dataset.theme =
  new URLSearchParams(location.search).get("theme") || "light";
const figures = liruGallery(english).gallery.slice(0, 2);

createRoot(document.getElementById("root")!).render(
  <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
    <main className="themed-site">
      <div className="container page wiki-page information-page">
        <article className="information-document document-typeset">
          {new URLSearchParams(location.search).has("collection") ? (
            <LiruProfileCollection
              cards={[
                { figure: figures[0], count: 1 },
                { figure: { ...figures[0], rarity: "SR" }, count: 1 },
              ]}
            />
          ) : (
            <WikiGallery
              title={english("Liru Card Showcase")}
              figures={figures}
              initialIndex={0}
              showAnotherLabel="Show another look"
            />
          )}
        </article>
      </div>
    </main>
  </NextIntlClientProvider>,
);
