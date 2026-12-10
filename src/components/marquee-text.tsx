"use client";

import type { CSSProperties, ReactNode } from "react";
import styles from "./marquee-text.module.css";
import { useTextOverflow } from "./use-text-overflow";

export function MarqueeText({
  text,
  className,
  children,
  hoverOnly = false,
}: {
  text: string;
  className?: string;
  children?: ReactNode;
  hoverOnly?: boolean;
}) {
  const { viewportRef, textRef, overflow } =
    useTextOverflow<HTMLSpanElement>(text);
  const marquee = overflow > 0;
  return (
    <span
      ref={viewportRef}
      className={[styles.viewport, className].filter(Boolean).join(" ")}
      data-marquee={marquee ? "true" : undefined}
      data-hover-only={hoverOnly || undefined}
      title={marquee ? text : undefined}
    >
      <span
        ref={textRef}
        className={styles.track}
        data-marquee-track=""
        data-marquee={marquee ? "true" : undefined}
        style={
          marquee
            ? ({
                "--marquee-offset": `${-overflow}px`,
                "--marquee-duration": `${Math.max(3, overflow / 28 + 1.5)}s`,
              } as CSSProperties)
            : undefined
        }
      >
        {children ?? text}
      </span>
    </span>
  );
}
