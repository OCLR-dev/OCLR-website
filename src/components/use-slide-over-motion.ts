"use client";

import { useCallback, useLayoutEffect, useRef } from "react";

const reducedMotion = "(prefers-reduced-motion: reduce)";

export function useSlideOverMotion(
  drawerId: string,
  open: boolean,
  onClose: () => void,
) {
  const motionRef = useRef<Animation | null>(null);
  const closingRef = useRef(false);

  useLayoutEffect(() => {
    if (!open) return;

    const drawer = document.getElementById(drawerId);
    if (drawer?.animate && !matchMedia(reducedMotion).matches) {
      motionRef.current = drawer.animate(
        [{ transform: "translateX(100%)" }, { transform: "translateX(0)" }],
        { duration: 220, easing: "ease-out" },
      );
    }

    return () => {
      motionRef.current?.cancel();
      motionRef.current = null;
      closingRef.current = false;
    };
  }, [drawerId, open]);

  return useCallback(() => {
    if (closingRef.current) return;

    const drawer = document.getElementById(drawerId);
    if (!drawer?.animate || matchMedia(reducedMotion).matches) {
      onClose();
      return;
    }

    const transform = getComputedStyle(drawer).transform;
    motionRef.current?.cancel();
    closingRef.current = true;
    drawer.inert = true;
    const motion = drawer.animate(
      [{ transform }, { transform: "translateX(100%)" }],
      { duration: 180, easing: "ease-in", fill: "forwards" },
    );
    motionRef.current = motion;
    motion.onfinish = () => {
      if (motionRef.current === motion) onClose();
    };
  }, [drawerId, onClose]);
}
