import { useAppTranslations } from "@/i18n/shared";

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
          {tr("Watch Showcase recording")}
        </a>
      )}
      {mappackUrl && (
        <a
          className="button secondary"
          href={mappackUrl}
          target="_blank"
          rel="noreferrer"
        >
          {tr("Download Mappack")}
        </a>
      )}
    </>
  );
}
