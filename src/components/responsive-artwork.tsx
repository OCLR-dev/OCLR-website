"use client";

import { useCallback, useState, type CSSProperties } from "react";
import { artworkSrcSet } from "@/lib/artwork-variants";

export function ResponsiveArtwork({
  src,
  sizes,
  width,
  height,
  fill,
  alt = "",
  className,
  style,
  onError,
}: {
  src: string;
  sizes: string;
  width?: number;
  height?: number;
  fill?: boolean;
  alt?: string;
  className?: string;
  style?: CSSProperties;
  onError?: () => void;
}) {
  const [failedVariant, setFailedVariant] = useState<string | null>(null);
  const srcSet = failedVariant !== src ? artworkSrcSet(src) : undefined;
  const handleError = useCallback(() => {
    if (srcSet) setFailedVariant(src);
    else onError?.();
  }, [onError, src, srcSet]);
  const checkImage = useCallback(
    (image: HTMLImageElement | null) => {
      // The browser may reject a server-rendered image before hydration.
      if (image?.complete && image.naturalWidth === 0) handleError();
    },
    [handleError],
  );
  return (
    // eslint-disable-next-line @next/next/no-img-element -- Build-time WebP variants share the canonical static asset origin.
    <img
      key={srcSet ? "responsive" : "original"}
      ref={checkImage}
      sizes={srcSet ? sizes : undefined}
      srcSet={srcSet}
      src={src}
      width={width}
      height={height}
      alt={alt}
      className={className}
      loading="lazy"
      decoding="async"
      style={
        fill
          ? {
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              ...style,
            }
          : style
      }
      onError={handleError}
    />
  );
}
