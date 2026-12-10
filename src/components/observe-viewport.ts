const visibilityCallbacks = new Map<Element, (visible: boolean) => void>();
let viewportObserver: IntersectionObserver | undefined;

export function observeViewport(
  target: Element,
  onVisibility: (visible: boolean) => void,
) {
  if (typeof IntersectionObserver === "undefined") return;
  const observer = (viewportObserver ??= new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries)
      visibilityCallbacks.get(target)?.(isIntersecting);
  }));
  visibilityCallbacks.set(target, onVisibility);
  observer.observe(target);
  return () => {
    if (visibilityCallbacks.get(target) !== onVisibility) return;
    visibilityCallbacks.delete(target);
    observer.unobserve(target);
    if (!visibilityCallbacks.size) {
      observer.disconnect();
      viewportObserver = undefined;
    }
  };
}

export function observeViewportMotion(target: HTMLElement | null) {
  if (!target) return;
  const stop = observeViewport(target, (visible) => {
    target.toggleAttribute("data-motion-visible", visible);
  });
  if (!stop) target.setAttribute("data-motion-visible", "");
  return () => {
    stop?.();
    target.removeAttribute("data-motion-visible");
  };
}
