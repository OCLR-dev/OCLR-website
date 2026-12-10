import { useAppTranslations } from "@/i18n/shared";
import { editionArtworkDimensions } from "@/lib/artwork-variants";
import { ResponsiveArtwork } from "./responsive-artwork";
/** Artwork is presentation only; it never publishes an edition or opens entry. */
export function EditionArtwork({
  slug,
  logo,
}: {
  slug: string;
  logo?: string | null;
}) {
  const tr = useAppTranslations();

  const image =
    logo === undefined && slug === "s11" ? "/oclr-s11-square-logo.webp" : logo;
  return (
    <div
      className={`edition-art${image ? " edition-art-branded" : ""}${image === "/oclr-s11-square-logo.webp" ? " edition-art-s11" : ""}`}
      aria-hidden="true"
    >
      {image ? (
        <ResponsiveArtwork
          src={image}
          alt=""
          {...(editionArtworkDimensions.get(image) ?? {
            width: 1200,
            height: 1200,
          })}
          sizes="(max-width: 760px) 240px, 220px"
        />
      ) : (
        <span>
          OCLR<small>{tr("THE ROOKIE STAGE")}</small>
        </span>
      )}
    </div>
  );
}
