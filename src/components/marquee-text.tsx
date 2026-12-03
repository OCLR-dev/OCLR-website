"use client";

import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import styles from "./marquee-text.module.css";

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
  const viewportRef = useRef<HTMLSpanElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);
  const [overflow, setOverflow] = useState(0);

  useEffect(() => {
    const viewport = viewportRef.current;
    const label = textRef.current;
    if (!viewport || !label) return;
    const measure = () => {
      const next = Math.max(
        0,
        Math.ceil(label.scrollWidth - viewport.clientWidth),
      );
      setOverflow((prev) => (prev === next ? prev : next));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    observer.observe(label);
    return () => observer.disconnect();
  }, [text]);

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
