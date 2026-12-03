import { useAppTranslations } from "@/i18n/shared";
import { MappoolActionIcon } from "./mappool-action-icon";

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
          className="button secondary"
          href={showcaseVodUrl}
          target="_blank"
          rel="noreferrer"
        >
          <MappoolActionIcon kind="play" />
          {tr("Showcase video")}
        </a>
      )}
      {mappackUrl && (
        <a
          className="button secondary"
          href={mappackUrl}
          target="_blank"
          rel="noreferrer"
        >
          <MappoolActionIcon kind="download" />
          {tr("Download Mappack")}
        </a>
      )}
    </>
  );
}
