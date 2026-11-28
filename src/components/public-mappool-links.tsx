import { useAppTranslations } from "@/i18n/shared";

export function PublicMappoolLinks({
  showcaseVodUrl,
}: {
  showcaseVodUrl?: string;
}) {
  const tr = useAppTranslations();
  return showcaseVodUrl ? (
    <a
      className="button secondary"
      href={showcaseVodUrl}
      target="_blank"
      rel="noreferrer"
    >
      {tr("Watch Showcase recording")}
    </a>
  ) : null;
}
