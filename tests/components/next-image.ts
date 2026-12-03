import { Image } from "next/dist/client/image-component";
import type { ImageProps } from "next/image";
import { createElement } from "react";

// The component server has no Next image optimization endpoint.
export default function FixtureImage(props: ImageProps) {
  return createElement(Image, { ...props, unoptimized: true });
}
