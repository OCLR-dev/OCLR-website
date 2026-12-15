import { useAppTranslations } from "@/i18n/shared";
import { MappoolActionIcon } from "./mappool-action-icon";
import styles from "./public-mappool-links.module.css";

export function PublicMappoolLinks({
  showcaseVodUrl,
  mappackUrl,
}: {
  showcaseVodUrl?: string;
  mappackUrl?: string;
}) {
  const tr = useAppTranslations();
  return (
    <>
      {showcaseVodUrl && (
        <a
          className={`button secondary ${styles.link}`}
          href={showcaseVodUrl}
          target="_blank"
          rel="noreferrer"
          aria-label={tr("Showcase video")}
        >
          <MappoolActionIcon kind="play" />
          {tr("Showcase")}
        </a>
      )}
      {mappackUrl && (
        <a
          className={`button secondary ${styles.link}`}
          href={mappackUrl}
          target="_blank"
          rel="noreferrer"
          aria-label={tr("Download Mappack")}
        >
          <MappoolActionIcon kind="download" />
          {tr("Mappack")}
        </a>
      )}
    </>
  );
}
