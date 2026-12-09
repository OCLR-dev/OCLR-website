import { countLiruCards } from "@/components/liru-card-display";
import styles from "@/components/section-hub.module.css";
import { PageHeading } from "@/components/ui";
import { getAppTranslations } from "@/i18n/server";
import { chessPalette, chessSize } from "@/lib/ocl-chess-model";
import { liruGallery } from "@/lib/wiki-articles";
import Image from "next/image";
import Link from "next/link";

export async function generateMetadata() {
  const tr = await getAppTranslations();
  return { title: tr("Entertainment") };
}

const mascotName = "Liru";

// Decorative 20x7 "OCLR" pixel preview using OCL Chess palette indices (0 = empty).
const pixelPreview = [
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  0, 0, 11, 11, 0, 0, 0, 12, 12, 12, 0, 14, 0, 0, 0, 4, 4, 4, 0, 0,
  0, 11, 0, 0, 11, 0, 12, 0, 0, 0, 0, 14, 0, 0, 0, 4, 0, 0, 4, 0,
  0, 11, 0, 0, 11, 0, 12, 0, 0, 0, 0, 14, 0, 0, 0, 4, 4, 4, 0, 0,
  0, 11, 0, 0, 11, 0, 12, 0, 0, 0, 0, 14, 0, 0, 0, 4, 0, 4, 0, 0,
  0, 0, 11, 11, 0, 0, 0, 12, 12, 12, 0, 14, 14, 14, 0, 4, 0, 0, 4, 0,
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
] as const;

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

export default async function EntertainmentPage() {
  const tr = await getAppTranslations();
  const { gallery } = liruGallery(tr);
  const rarityCounts = countLiruCards(gallery);

  const urCard =
    gallery.find((card) => card.rarity === "UR") ?? gallery[0] ?? null;
  const ssrCard =
    gallery.find((card) => card.rarity === "SSR" && card !== urCard) ??
    gallery[1] ??
    urCard;
  const srCard =
    gallery.find(
      (card) => card.rarity === "SR" && card !== urCard && card !== ssrCard,
    ) ??
    gallery[2] ??
    ssrCard;

  return (
    <div className={`container page ${styles.hubPage}`}>
      <div className={styles.hubHeader}>
        <PageHeading title={tr("Entertainment")} />
      </div>

      <nav className={styles.amusementBento} aria-label={tr("Entertainment")}>
        <Link
          className={`${styles.bentoCardLink} ${styles.featuredCard}`}
          href="/amusement/gallery"
        >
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
                    <rect x="3" y="4" width="14" height="17" rx="2" />
                    <path d="M17 7h2a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H9" />
                  </svg>
                </span>
                <h2 className={styles.cardHeading}>{tr("Liru Gallery")}</h2>
              </div>
              <ArrowIcon />
            </div>

            {urCard && ssrCard && srCard && (
              <div className={styles.cardFanWrap} aria-hidden="true">
                <div className={styles.cardFan}>
                  <div className={`${styles.fanCard} ${styles.fanLeft}`}>
                    <Image
                      src={srCard.previewSrc}
                      alt=""
                      width={srCard.width}
                      height={srCard.height}
                      unoptimized
                    />
                    <span className={styles.fanCardLabel}>{srCard.rarity}</span>
                  </div>
                  <div className={`${styles.fanCard} ${styles.fanRight}`}>
                    <Image
                      src={ssrCard.previewSrc}
                      alt=""
                      width={ssrCard.width}
                      height={ssrCard.height}
                      unoptimized
                    />
                    <span className={styles.fanCardLabel}>
                      {ssrCard.rarity}
                    </span>
                  </div>
                  <div className={`${styles.fanCard} ${styles.fanCenter}`}>
                    <Image
                      src={urCard.previewSrc}
                      alt=""
                      width={urCard.width}
                      height={urCard.height}
                      unoptimized
                    />
                    <span className={styles.fanCardLabel}>{urCard.rarity}</span>
                  </div>
                </div>
              </div>
            )}

            <ul
              className={styles.rarityList}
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
          </Link>

          <Link className={styles.bentoCardLink} href="/amusement/chess">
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
                    <rect x="3" y="3" width="7" height="7" rx="1" />
                    <rect x="14" y="3" width="7" height="7" rx="1" />
                    <rect x="14" y="14" width="7" height="7" rx="1" />
                    <rect x="3" y="14" width="7" height="7" rx="1" />
                  </svg>
                </span>
                <h2 className={styles.cardHeading}>{tr("Chess")}</h2>
              </div>
              <div className={styles.cardHeaderEnd}>
                <span className={styles.specBadge}>
                  {`${chessSize} × ${chessSize}`}
                </span>
                <ArrowIcon />
              </div>
            </div>

            <div className={styles.pixelGridWrap} aria-hidden="true">
              <div className={styles.pixelGrid}>
                {pixelPreview.map((colorIndex, idx) => (
                  <span
                    key={idx}
                    className={
                      colorIndex === 0
                        ? `${styles.pixelCell} ${styles.pixelCellEmpty}`
                        : styles.pixelCell
                    }
                    style={
                      colorIndex === 0
                        ? undefined
                        : { backgroundColor: chessPalette[colorIndex] }
                    }
                  />
                ))}
              </div>
            </div>
          </Link>

        <Link
          className={`${styles.bentoCardLink} ${styles.mascotBar}`}
          href="/amusement/liru"
        >
          <div className={styles.cardTitleGroup}>
            <span className={styles.mascotThumb} aria-hidden="true">
              <Image
                src="/branding/home-hero/liru-chibi-wave-400.webp"
                alt=""
                width={282}
                height={400}
                unoptimized
              />
            </span>
            <h2 className={styles.cardHeading}>{tr("Mascot")}</h2>
            <span className={styles.mascotTag}>{mascotName}</span>
          </div>
          <ArrowIcon />
        </Link>
      </nav>
    </div>
  );
}
