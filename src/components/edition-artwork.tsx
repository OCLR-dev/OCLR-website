import { useAppTranslations } from "@/i18n/shared";
import Image from "next/image";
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
  const landscape =
    image === "/archive/s1/key-visual.webp" ||
    image === "/archive/s2/key-visual.avif" ||
    image === "/archive/s3/key-visual.avif" ||
    image === "/archive/s4/key-visual.avif" ||
    image === "/archive/s5/key-visual.webp" ||
    image === "/archive/s6/key-visual.webp" ||
    image === "/archive/s9/thumbnail.webp" ||
    image === "/archive/s8/thumbnail.webp" ||
    image === "/archive/s7/key-visual.jpg";
  const bundledArchiveArtwork =
    landscape || image === "/archive/s10/thumbnail.webp";
  return (
    <div
      className={`edition-art${image ? " edition-art-branded" : ""}${image === "/oclr-s11-square-logo.webp" ? " edition-art-s11" : ""}`}
      aria-hidden="true"
    >
      {image ? (
        <Image
          src={image}
          unoptimized={!bundledArchiveArtwork}
          overrideSrc={image}
          alt=""
          width={
            image === "/archive/s2/key-visual.avif"
              ? 1379
              : image === "/archive/s3/key-visual.avif"
                ? 995
                : image === "/archive/s4/key-visual.avif" ||
                    image === "/archive/s1/key-visual.webp"
                  ? 1728
                  : landscape
                    ? 1920
                    : 1200
          }
          height={
            image === "/archive/s2/key-visual.avif"
              ? 862
              : image === "/archive/s3/key-visual.avif"
                ? 621
                : landscape
                  ? 1080
                  : 1200
          }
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
