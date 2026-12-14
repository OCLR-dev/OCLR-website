import { expect, type Locator, type Page } from "@playwright/test";

export const NARROW_VIEWPORTS = [
  { width: 390, height: 844 },
  { width: 360, height: 800 },
] as const;

export async function expectNoHorizontalOverflow(page: Page, label?: string) {
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(
    scrollWidth,
    label ? `${label} horizontal overflow` : "document horizontal overflow",
  ).toBeLessThanOrEqual(innerWidth);
}

export async function expectNoOverlappingButtons(
  container: Locator,
  label?: string,
) {
  const overlaps = await container.evaluate((root) => {
    const items = [
      ...root.querySelectorAll<HTMLElement>("button, a[href]"),
    ].filter((el) => {
      const style = getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      return (
        style.display !== "none" &&
        style.visibility !== "hidden" &&
        rect.width > 0 &&
        rect.height > 0
      );
    });
    const found: string[] = [];
    for (let i = 0; i < items.length; i++) {
      const a = items[i].getBoundingClientRect();
      for (let j = i + 1; j < items.length; j++) {
        if (items[i].contains(items[j]) || items[j].contains(items[i])) {
          continue;
        }
        const b = items[j].getBoundingClientRect();
        const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (overlapX > 1 && overlapY > 1) {
          found.push(
            `${items[i].textContent?.trim() || items[i].getAttribute("aria-label") || i} <-> ${items[j].textContent?.trim() || items[j].getAttribute("aria-label") || j} (${Math.round(overlapX)}x${Math.round(overlapY)})`,
          );
        }
      }
    }
    return found;
  });
  expect(overlaps, label ?? "overlapping interactive controls").toEqual([]);
}

export async function expectReadableTableHeaders(
  container: Locator,
  maxHeight = 72,
  label?: string,
) {
  const tallHeaders = await container.evaluate((root, limit) => {
    return [...root.querySelectorAll<HTMLElement>("thead th")]
      .filter((th) => {
        const style = getComputedStyle(th);
        const rect = th.getBoundingClientRect();
        return (
          style.display !== "none" &&
          style.visibility !== "hidden" &&
          rect.width > 0 &&
          rect.height > 0
        );
      })
      .map((th) => ({
        text: th.textContent?.trim() ?? "",
        height: Math.round(th.getBoundingClientRect().height),
      }))
      .filter((entry) => entry.height > limit);
  }, maxHeight);
  expect(tallHeaders, label ?? "tall vertically wrapped table headers").toEqual(
    [],
  );
}
