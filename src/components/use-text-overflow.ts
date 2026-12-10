import { useEffect, useRef, useState } from "react";

const measurements = new Map<Element, () => void>();
let textObserver: ResizeObserver | undefined;

export function useTextOverflow<T extends HTMLElement>(text: string) {
  const viewportRef = useRef<HTMLSpanElement>(null);
  const textRef = useRef<T>(null);
  const [overflow, setOverflow] = useState(0);

  useEffect(() => {
    const viewport = viewportRef.current;
    const label = textRef.current;
    if (!viewport || !label) return;

    const measure = () => {
      setOverflow(Math.max(0, label.scrollWidth - viewport.clientWidth));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;

    const observer = (textObserver ??= new ResizeObserver((entries) => {
      // Both the name and its viewport can resize in the same batch.
      const changed = new Set(
        entries.map(({ target }) => measurements.get(target)),
      );
      for (const measure of changed) measure?.();
    }));
    measurements.set(viewport, measure);
    measurements.set(label, measure);
    observer.observe(viewport);
    observer.observe(label);
    return () => {
      for (const target of [viewport, label]) {
        measurements.delete(target);
        observer.unobserve(target);
      }
      if (!measurements.size) {
        observer.disconnect();
        textObserver = undefined;
      }
    };
  }, [text]);

  return { viewportRef, textRef, overflow };
}
