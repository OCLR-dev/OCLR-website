import { randomInt } from "node:crypto";
import Link from "next/link";
import {
  countLiruCards,
  LiruGalleryPanel,
} from "@/components/liru-card-display";
import { LiruGacha } from "@/components/liru-gacha";
import { LiruGalleryCatalog } from "@/components/liru-gallery-catalog";
import { SignedMessageBoard } from "@/components/player-message-board";
import { WikiGallery } from "@/components/wiki-gallery";
import { getAppTranslations } from "@/i18n/server";
import { currentUser } from "@/lib/auth/user";
import { remoteMode } from "@/lib/data-source";
import { publicLiruCollectionAuthors } from "@/lib/liru-collection";
import { remotePage } from "@/lib/remote-page";
import { liruGallery } from "@/lib/wiki-articles";
import "../../community-interactions.css";
import "../../tournaments/[edition]/information.css";
import "../../docs/article/wiki.css";
import styles from "./gallery.module.css";

export async function generateMetadata() {
  const tr = await getAppTranslations();
  return { title: tr("Liru Gallery") };
}

async function GalleryPage() {
  const tr = await getAppTranslations();
  const { title, gallery, collection } = liruGallery(tr);
  const rarityCounts = countLiruCards(gallery);
  const remote = remoteMode();
  const [viewer, collectionAuthorIds] = remote
    ? [null, undefined]
    : await Promise.all([
        currentUser().catch(() => null),
        publicLiruCollectionAuthors(collection).catch(() => []),
      ]);
  const profileHref = viewer
    ? `/players/${viewer.osuId}#liru-collection`
    : undefined;

  return (
    <div className="container page wiki-page information-page">
      <article
        className="information-document document-typeset"
        aria-labelledby="liru-gallery-title"
      >
        <header className={styles.masthead}>
          <div className={styles.mastheadTop}>
            <div className={styles.mastheadCopy}>
              <span className={styles.eyebrow} aria-hidden="true">
                ✦ {tr("OCLR MASCOT GALLERY")}
              </span>
              <h1 id="liru-gallery-title" className={styles.mastheadTitle}>
                {title}
              </h1>
              <p className={styles.mastheadSubtitle}>
                {tr(
                  "Explore {count} illustrated Liru outfit cards, claim your daily ten-pull, and download transparent artwork or framed PNG cards.",
                  { count: gallery.length },
                )}
              </p>
            </div>
            <div className={styles.mastheadActions}>
              {profileHref && (
                <Link
                  className={styles.mastheadLink}
                  href={profileHref}
                  prefetch={false}
                >
                  {tr("View my Liru gallery")} <span aria-hidden="true">↗</span>
                </Link>
              )}
              <Link className={styles.mastheadLink} href="/amusement/liru">
                {tr("Liru profile")} <span aria-hidden="true">↗</span>
              </Link>
            </div>
          </div>

          <div className={styles.mastheadBottom}>
            <nav
              className={styles.quickNav}
              aria-label={tr("Gallery sections")}
            >
              {!remote && (
                <a className={styles.quickNavLink} href="#liru-daily-draw">
                  <span aria-hidden="true">✦</span> {tr("Liru daily draw")}
                </a>
              )}
              <a className={styles.quickNavLink} href="#liru-card-showcase">
                <span aria-hidden="true">✦</span> {tr("Liru Card Showcase")}
              </a>
              <a className={styles.quickNavLink} href="#liru-card-catalog">
                <span aria-hidden="true">✦</span> {tr("Full card catalog")}
              </a>
              <a className={styles.quickNavLink} href="#wiki-gallery-comments">
                <span aria-hidden="true">✦</span> {tr("Message board")}
              </a>
            </nav>
            <ul
              className={styles.rarityStats}
              role="list"
              aria-label={tr("Gallery rarity breakdown")}
            >
              {Object.entries(rarityCounts).map(([rarity, count]) => (
                <li
                  key={rarity}
                  className={styles.rarityChip}
                  data-rarity={rarity}
                >
                  <span>{rarity}</span>
                  <strong>{count}</strong>
                </li>
              ))}
            </ul>
          </div>
        </header>

        {!remote && (
          <LiruGacha
            id="liru-daily-draw"
            key={viewer?.osuId}
            profileHref={profileHref}
            figures={collection}
          />
        )}
        <WikiGallery
          id="liru-card-showcase"
          title={tr("Liru Card Showcase")}
          figures={gallery}
          initialIndex={randomInt(gallery.length)}
          showAnotherLabel={tr("Show another look")}
        />
        <LiruGalleryCatalog id="liru-card-catalog" figures={gallery} />
        <LiruGalleryPanel
          className="wiki-gallery-comments"
          id="wiki-gallery-comments-panel"
          headingId="wiki-gallery-comments"
          title={tr("Message board")}
        >
          <div className="wiki-gallery-comment-board">
            <SignedMessageBoard
              endpoint="/api/wiki/liru-gallery/messages"
              name={title}
              signedIn={!!viewer}
              viewerId={viewer?.osuId}
              readOnly={remote}
              collectionAuthorIds={collectionAuthorIds}
              showAll
            />
          </div>
        </LiruGalleryPanel>
      </article>
    </div>
  );
}

export default function Page() {
  return remotePage(GalleryPage);
}
