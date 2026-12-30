import { readFile } from "node:fs/promises";
import { strFromU8, unzipSync } from "fflate";
import { test, expect, type Locator } from "@playwright/test";
import { NARROW_VIEWPORTS, expectNoHorizontalOverflow } from "./narrow-width";

async function expandActions(row: Locator) {
  const details = row.locator(".mappool-mobile-details");
  await expect(row.locator(".beatmap-actions")).toBeHidden();
  await details.locator("summary").click();
  await expect(details.locator(".beatmap-actions")).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.route(
    /\/api\/osu-images\/(cover|list)\/|\/covers\/fullsize\.jpg$/,
    (route) =>
      route.fulfill({
        contentType: "image/svg+xml",
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="180"><rect width="400" height="180" fill="#6b417f"/></svg>',
      }),
  );
});

test("the published replay fits the card and compact table and requests public assets", async ({
  page,
}, info) => {
  const mobile = info.project.name === "mobile";
  await page.setViewportSize({ width: mobile ? 320 : 1071, height: 800 });
  const path =
    "/api/tournaments/synthetic/mappools/pool-1/entries/entry-0-0/replay/public-replay/";
  await page.route(`**${path}*`, (route) =>
    route.fulfill({ status: 404, body: "Synthetic missing asset" }),
  );
  await page.goto(
    `/public-mappools?replay&review&theme=${mobile ? "dark" : "light"}`,
  );
  const card = page.locator("#map-entry-0-0");
  const button = card
    .locator(".beatmap-actions")
    .getByRole("button", { name: "Open replay player · NM1" });
  await expect(
    page.locator("button.mappool-replay-action:enabled"),
  ).toHaveCount(1);
  const unavailable = page
    .locator("button.mappool-replay-action:disabled")
    .first();
  await expect(unavailable).toBeVisible();
  await expect(unavailable).toBeDisabled();
  await expect(button).toBeVisible();
  const bounds = (await button.boundingBox())!;
  const cardBounds = (await card.boundingBox())!;
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(
    cardBounds.x + cardBounds.width,
  );
  await button.click();
  const dialog = page.getByRole("dialog", { name: "Replay player for NM1" });
  const titleOffset = () =>
    dialog.getByRole("heading").evaluate((heading) => {
      const text = document.createRange();
      text.selectNodeContents(heading);
      return (
        text.getBoundingClientRect().left - heading.getBoundingClientRect().left
      );
    });
  await expect(dialog.locator("canvas")).toBeVisible();
  expect(await titleOffset()).toBeCloseTo(0);
  const requested = ["replay.osr", "beatmap.osz", "skin.osk"].map((asset) =>
    page.waitForRequest(`**${path}${asset}`),
  );
  await dialog
    .getByRole("button", { name: "Play replay", exact: true })
    .click();
  await Promise.all(requested);
  await expect(dialog.getByRole("alert")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(button).toBeFocused();

  await page.getByRole("button", { name: "Compact table" }).click();
  const row = page.locator("tr#map-entry-0-0");
  const cell = row.locator(".mappool-actions-cell");
  if (mobile) {
    await expandActions(row);
    await expect(unavailable).toBeHidden();
    await expandActions(page.locator("tr#map-entry-0-1"));
    await expect(unavailable).toBeVisible();
    await expect(unavailable).toBeDisabled();
    const actions = cell.getByRole("button").or(cell.getByRole("link"));
    await expect(actions).toHaveCount(3);
    expect(
      await actions.evaluateAll(
        (nodes) =>
          new Set(nodes.map((n) => n.getBoundingClientRect().top)).size,
      ),
    ).toBe(1);
    expect(
      await page.locator(".mappool-public .table-scroll").evaluate(
        (n) => n.scrollWidth <= n.clientWidth,
      ),
    ).toBe(true);
    expect(
      await actions.evaluateAll((nodes) =>
        nodes.every((node) => {
          const action = node.getBoundingClientRect();
          const td = node.closest("td")!.getBoundingClientRect();
          const scroll = node.closest(".table-scroll")!.getBoundingClientRect();
          return (
            action.width === 44 &&
            action.height === 44 &&
            action.left >= td.left &&
            action.right <= Math.min(td.right, scroll.right)
          );
        }),
      ),
    ).toBe(true);
    const download = cell.getByRole("button", { name: "Download mirror · NM1" });
    await download.click();
    await expect(
      cell.getByRole("link", { name: "osu!direct", exact: true }),
    ).toHaveAttribute("href", "osu://b/880000");
    await page.keyboard.press("Escape");
    const tableButton = cell.getByRole("button", {
      name: "Open replay player · NM1",
    });
    await tableButton.click();
    await expect(dialog).toBeVisible();
    expect(await titleOffset()).toBeCloseTo(0);
    await page.keyboard.press("Escape");
    await expect(tableButton).toBeFocused();
  } else {
    const actions = cell.getByRole("button").or(cell.getByRole("link"));
    await expect(actions).toHaveCount(1);
    const menuTrigger = cell.getByRole("button", {
      name: "Map actions for NM1",
    });
    expect(
      await menuTrigger.evaluate((node) => {
        const action = node.getBoundingClientRect();
        const td = node.closest("td")!.getBoundingClientRect();
        const scroll = node.closest(".table-scroll")!.getBoundingClientRect();
        return (
          action.width === 32 &&
          action.height === 32 &&
          action.left >= td.left &&
          action.right <= Math.min(td.right, scroll.right)
        );
      }),
    ).toBe(true);
    await menuTrigger.click();
    const menu = row.getByRole("menu", { name: "Map actions for NM1" });
    await expect(menu).toBeVisible();
    await expect(
      menu.getByRole("menuitem", { name: "osu!direct", exact: true }),
    ).toHaveAttribute("href", "osu://b/880000");
    await expect(
      menu.getByRole("menuitem", { name: "Review map NM1" }),
    ).toBeVisible();
    await menu
      .getByRole("menuitem", { name: "Open replay player · NM1" })
      .click();
    await expect(menu).toBeHidden();
    await expect(dialog).toBeVisible();
    expect(await titleOffset()).toBeCloseTo(0);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(menuTrigger).toBeFocused();

    const secondTrigger = page
      .locator("tr#map-entry-0-1")
      .getByRole("button", { name: "Map actions for NM2" });
    await secondTrigger.click();
    const unavailableItem = page
      .locator("tr#map-entry-0-1")
      .getByRole("menuitem", { name: "Open replay player · NM2" });
    await expect(unavailableItem).toBeVisible();
    await expect(unavailableItem).toBeDisabled();
    await page.keyboard.press("Escape");
  }
});

test("archive maps keep an unavailable replay action in cards and compact tables", async ({
  page,
  isMobile,
}) => {
  if (isMobile) await page.setViewportSize({ width: 608, height: 820 });
  await page.goto("/public-mappools?archive");
  const replay = page.getByRole("button", { name: "Open replay player · NM1" });
  await expect(replay).toBeVisible();
  await expect(replay).toBeDisabled();
  await expect(replay).toHaveCSS("filter", "grayscale(1)");

  await page.getByRole("button", { name: "Compact table" }).click();
  if (isMobile) {
    await expandActions(page.locator(".mappool-sheet tbody tr").first());
    await expect(
      page.locator(".mappool-actions-cell").getByRole("button", {
        name: "Open replay player · NM1",
      }),
    ).toBeVisible();
    await expect(replay).toBeDisabled();
    await expect(replay).toHaveCSS("filter", "grayscale(1)");
  } else {
    const firstRow = page.locator(".mappool-sheet tbody tr").first();
    await firstRow
      .getByRole("button", { name: "Map actions for NM1" })
      .click();
    const replayItem = firstRow.getByRole("menuitem", {
      name: "Open replay player · NM1",
    });
    await expect(replayItem).toBeVisible();
    await expect(replayItem).toBeDisabled();
    await expect(replayItem).toHaveCSS("filter", "grayscale(1)");
  }
});

test("the review drawer fills its thumbnail and follows the active slot colors", async ({
  page,
  isMobile,
}) => {
  await page.route("**/entries/*/beatmaps/*/reviews", (route) =>
    route.fulfill({ json: [] }),
  );
  await page.goto(
    `/public-mappools?review&theme=${isMobile ? "dark" : "light"}`,
  );
  await page.getByRole("button", { name: "Compact table" }).click();
  const slots = await page.locator("tr .mappool-slot").evaluateAll((nodes) =>
    nodes.map((node) => ({
      slot: node.textContent!.trim(),
      background: getComputedStyle(node).backgroundColor,
      color: getComputedStyle(node).color,
    })),
  );
  expect(slots.map(({ slot }) => slot)).toEqual([
    "NM1",
    "NM2",
    "HD1",
    "DT1",
    "FM1",
    "TB",
  ]);

  if (isMobile) {
    await expandActions(page.locator("tr#map-entry-0-0"));
    await page
      .locator("tr#map-entry-0-0")
      .getByRole("button", { name: "Review map NM1" })
      .click();
  } else {
    const trigger = page
      .locator("tr#map-entry-0-0")
      .getByRole("button", { name: "Map actions for NM1" });
    await trigger.click();
    const menu = page
      .locator("tr#map-entry-0-0")
      .getByRole("menu", { name: "Map actions for NM1" });
    const reviewItem = menu.getByRole("menuitem", { name: "Review map NM1" });
    await expect(reviewItem.locator(".mappool-review-count-badge")).toHaveText(
      "2",
    );
    await expect(menu.locator(".beatmap-menu-rating")).toContainText("★ 3.5");
    expect(
      await reviewItem.evaluate((node) => {
        const box = node.getBoundingClientRect();
        return { width: Math.round(box.width), height: Math.round(box.height) };
      }),
    ).toEqual({ width: 32, height: 32 });
    await reviewItem.click();
    await expect(menu).toBeHidden();
  }
  const drawer = page.locator(".map-review-dialog");
  const thumb = drawer.locator(".map-review-thumb");
  const image = thumb.locator("img");
  await expect(image).toBeVisible();
  await expect
    .poll(() => image.evaluate((node: HTMLImageElement) => node.naturalWidth))
    .toBeGreaterThan(0);
  await expect(image).toHaveCSS("object-fit", "cover");
  expect(
    await thumb.evaluate((node) => {
      const box = node.getBoundingClientRect();
      const artwork = node.querySelector("img")!.getBoundingClientRect();
      return [box.width - artwork.width, box.height - artwork.height];
    }),
  ).toEqual([2, 2]);

  const badge = drawer.locator(".map-review-slot-badge");
  const accent = drawer.locator(".map-review-stat-chip.is-star");
  const next = drawer.getByRole("button", { name: "Next map" });
  const modAccents = new Set<string>();
  for (const [index, { slot, background, color }] of slots.entries()) {
    if (index > 0) await next.click();
    await expect(badge).toHaveText(slot);
    await expect(badge).toHaveCSS("background-color", background);
    await expect(badge).toHaveCSS("color", color);
    if (index === 1) {
      await expect(thumb.getByText("NM2")).toBeVisible();
      await expect(thumb).not.toHaveCSS("background-color", background);
    }
    modAccents.add(
      await accent.evaluate((node) => getComputedStyle(node).color),
    );
  }
  expect(modAccents.size).toBe(slots.length - 1);
  if (!isMobile) {
    await page.keyboard.press("Escape");
    await expect(drawer).toHaveCount(0);
    await expect(
      page
        .locator("tr#map-entry-0-0")
        .getByRole("button", { name: "Map actions for NM1" }),
    ).toBeFocused();
  }
});

test("the card review panel submits a star rating and signed text", async ({
  page,
  isMobile,
}) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 640 });
  const endpoint = "**/entries/entry-0-0/beatmaps/880000/reviews";
  let reads = 0;
  const initialReviews = Promise.withResolvers<void>();
  const saved = {
    id: "28c51437-0e02-403f-9f34-5812bd29e664",
    authorId: 900001,
    author: "Synthetic reviewer",
    createdAt: "2026-11-20T02:00:00Z",
    version: "1",
    rating: 4,
    text: "A fun map for the pool",
  };
  await page.route(endpoint, async (route) => {
    if (route.request().method() === "GET") {
      reads++;
      await initialReviews.promise;
      return route.fulfill({ json: [] });
    }
    expect(route.request().postDataJSON()).toMatchObject({
      rating: 4,
      text: saved.text,
    });
    return route.fulfill({ status: 201, json: saved });
  });
  await page.route(`${endpoint}/${saved.id}`, (route) => {
    expect(route.request().method()).toBe("PATCH");
    expect(route.request().postDataJSON()).toEqual({
      rating: 5,
      text: saved.text,
      version: "1",
    });
    return route.fulfill({ json: { ...saved, version: "2", rating: 5 } });
  });
  await page.goto(
    `/public-mappools?review&theme=${isMobile ? "dark" : "light"}`,
  );
  const opener = page
    .locator("#map-entry-0-0 .map-card-end")
    .getByRole("button", { name: "Review map NM1" });
  await expect(opener).toBeVisible();
  await expect(opener.locator(".mappool-review-count-badge")).toHaveText("2");
  expect(reads).toBe(0);
  await expect(
    page.locator("#map-entry-0-0 .map-card-review-rating"),
  ).toHaveText(/★ 3.5/);
  await opener.click();
  await expect(opener).toHaveClass(/primary/);
  const panel = page.locator("#map-entry-0-0-review");
  await expect(panel.getByText("Average rating: 3.5 out of 5")).toBeVisible();
  await expect(panel.getByText("2 ratings")).toBeVisible();
  const loading = panel.getByRole("status", { name: "Loading…" });
  try {
    await expect.poll(() => reads).toBe(1);
    await expect(
      loading.locator(".event-review-skeleton-card"),
    ).toHaveCount(3);
    await expect(
      loading.locator(".event-review-skeleton-card").first(),
    ).toBeVisible();
    await expect(
      panel.locator(".map-review-bars .map-review-bar-row"),
    ).toHaveCount(5);
    await expect(
      panel.locator(".map-review-bar-count-skeleton"),
    ).toHaveCount(5);
    await expect(
      panel.locator(".map-review-bar-count-skeleton").first(),
    ).toBeVisible();
    await expect(panel.getByText("Loading…", { exact: true })).toHaveCount(0);
    await expect(panel.getByText("No comments yet.")).toHaveCount(0);
  } finally {
    initialReviews.resolve();
  }
  await expect(panel.getByText("No comments yet.")).toBeVisible();
  await expect(loading).toHaveCount(0);
  await expect(panel.locator(".map-review-bar-count-skeleton")).toHaveCount(0);
  await expect(panel.getByLabel("Your review")).toBeFocused();
  const choose = (value: number) =>
    panel
      .locator("label")
      .filter({
        has: page.getByRole("radio", { name: `Rating: ${value} out of 5` }),
      })
      .click();
  await panel.getByLabel("Your review").fill(saved.text);
  await expect(
    panel.getByRole("button", { name: "Post review" }),
  ).toBeDisabled();
  await choose(4);
  await panel.getByRole("button", { name: "Post review" }).click();
  await expect(panel.getByText(saved.text)).toBeVisible();
  await expect(
    panel.getByRole("img", { name: "Rating: 4 out of 5" }),
  ).toBeVisible();
  await panel.getByRole("button", { name: "Edit message" }).click();
  await expect(
    panel.getByRole("radio", { name: "Rating: 4 out of 5" }),
  ).toBeChecked();
  await choose(5);
  await panel.getByRole("button", { name: "Save review" }).click();
  await expect(
    panel.getByRole("img", { name: "Rating: 5 out of 5" }),
  ).toBeVisible();
  await expect(page.locator("#root")).toHaveAttribute("data-refreshes", "2");
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(opener).toBeFocused();
  await expect(opener).toHaveClass(/secondary/);

  await page.getByRole("button", { name: "Compact table" }).click();
  const compactRow = page.locator("tr#map-entry-0-0");
  const returnTrigger = isMobile
    ? compactRow.getByRole("button", { name: "Review map NM1" })
    : compactRow.getByRole("button", { name: "Map actions for NM1" });
  if (isMobile) await expandActions(compactRow);
  await returnTrigger.scrollIntoViewIfNeeded();
  const pageScroll = () => page.evaluate(() => window.scrollY);
  const before = await pageScroll();
  if (isMobile) {
    await expect(
      returnTrigger.locator(".mappool-review-count-badge"),
    ).toHaveCount(0);
    expect(before).toBeGreaterThan(0);
    await returnTrigger.tap();
  } else {
    await returnTrigger.click();
    const menu = compactRow.getByRole("menu", { name: "Map actions for NM1" });
    const reviewItem = menu.getByRole("menuitem", {
      name: "Review map NM1",
    });
    await expect(reviewItem.locator(".mappool-review-count-badge")).toHaveText(
      "2",
    );
    await expect(menu.locator(".beatmap-menu-rating")).toContainText("★ 3.5");
    await reviewItem.click();
  }
  const dialog = page.locator(".map-review-dialog");
  await expect(dialog).toBeVisible();
  await expect.poll(pageScroll).toEqual(before);
  await expect(dialog.getByText("No comments yet.")).toBeVisible();
  await expect(dialog.getByLabel("Your review")).toBeFocused();
  await expect.poll(pageScroll).toEqual(before);
  if (isMobile) {
    await dialog.getByLabel("Your review").tap();
    await expect.poll(pageScroll).toEqual(before);
    await dialog.getByRole("button", { name: "Close", exact: true }).tap();
  } else {
    await page.keyboard.press("Escape");
  }
  await expect(dialog).toHaveCount(0);
  await expect(returnTrigger).toBeFocused();
  await expect.poll(pageScroll).toEqual(before);
});

test("pool queries restore the selected public pool across navigation", async ({
  page,
  isMobile,
}) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 800 });
  const overview = `/public-mappools?duplicates&theme=${isMobile ? "dark" : "light"}`;
  const finalPool = (url: URL) =>
    url.searchParams.get("pool") === "knockout-stage" &&
    !url.searchParams.has("compact") &&
    url.hash === "";
  const groupMap = page.locator("#map-entry-0-0");
  const finalMap = page.locator("#map-entry-1-0");
  const showcase = page.getByRole("link", { name: "Showcase video" });
  const header = page.locator("header").filter({ has: showcase });
  const mappack = header.getByRole("link", { name: "Download Mappack" });

  await page.goto(overview);
  await expect(groupMap).toBeVisible();
  await expect(showcase).toHaveAttribute(
    "href",
    "https://video.example.test/group",
  );
  await expect(
    header.getByText("Released", {
      exact: false,
    }),
  ).toBeVisible();
  await expect(mappack).toHaveAttribute(
    "href",
    "https://files.example.test/group.osz",
  );
  await expect(header.locator("time")).toHaveText("Nov 4, 2026");
  for (const link of [showcase, mappack])
    await expect(link.locator('svg[aria-hidden="true"]')).toBeVisible();
  expect(
    await header.evaluate((node) => node.scrollWidth <= node.clientWidth),
  ).toBe(true);
  await page.evaluate(() => {
    document.documentElement.dataset.mappoolNavigation = "preserved";
  });
  await page.getByRole("tab", { name: /Final round/ }).click();
  await expect(page).toHaveURL(finalPool);
  await expect(finalMap).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute(
    "data-mappool-navigation",
    "preserved",
  );
  await expect(showcase).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "Download Mappack" }),
  ).toHaveCount(0);

  await page.goBack();
  await expect(groupMap).toBeVisible();
  await page.goForward();
  await expect(finalMap).toBeVisible();
  await page.reload();
  await expect(page.getByRole("tab", { name: /Final round/ })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(finalMap).toBeVisible();

  const compact = page.getByRole("button", { name: "Compact table" });
  await page.evaluate(() => {
    document.documentElement.dataset.mappoolNavigation = "preserved";
  });
  await compact.click();
  await expect(page).toHaveURL(
    (url) =>
      url.searchParams.get("compact") === "true" &&
      url.searchParams.get("pool") === "knockout-stage" &&
      url.hash === "",
  );
  await expect(page.locator("html")).toHaveAttribute(
    "data-mappool-navigation",
    "preserved",
  );
  await expect(page.locator("tr#map-entry-1-0")).toBeVisible();
  await page.reload();
  await expect(compact).toHaveAttribute("aria-pressed", "true");
  await page.evaluate(() => {
    document.documentElement.dataset.mappoolNavigation = "preserved";
  });
  await page.getByRole("tab", { name: /Group round/ }).click();
  await expect(page.locator("tr#map-entry-0-0")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute(
    "data-mappool-navigation",
    "preserved",
  );
  await expect(compact).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveURL(
    (url) =>
      url.searchParams.get("compact") === "true" &&
      url.searchParams.get("pool") === "group-stage" &&
      url.hash === "",
  );
  await page.getByRole("tab", { name: /Final round/ }).click();
  await expect(page.locator("tr#map-entry-1-0")).toBeVisible();

  await page.getByRole("button", { name: "Map cards" }).click();
  await expect(page).toHaveURL(
    (url) =>
      !url.searchParams.has("compact") &&
      url.searchParams.get("pool") === "knockout-stage" &&
      url.hash === "",
  );
  await expect(page.locator(".map-card-grid #map-entry-1-0")).toBeVisible();
  await page.goBack();
  await expect(page.locator("tr#map-entry-1-0")).toBeVisible();

  for (const pool of ["", "missing"]) {
    const historyLength = await page.evaluate((pool) => {
      const url = new URL(window.location.href);
      url.searchParams.set("pool", pool);
      url.searchParams.set("compact", "true");
      window.history.pushState(window.history.state, "", url);
      const length = window.history.length;
      window.dispatchEvent(new Event("popstate"));
      return length;
    }, pool);
    await expect(page).toHaveURL(
      (url) =>
        url.pathname === "/public-mappools" &&
        url.searchParams.get("pool") === "group-stage" &&
        url.searchParams.get("compact") === "true" &&
        url.searchParams.has("duplicates") &&
        url.searchParams.get("theme") === (isMobile ? "dark" : "light"),
    );
    await expect(
      page.getByRole("tab", { name: /Group round/ }),
    ).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("tr#map-entry-0-0")).toBeVisible();
    await expect(compact).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("html")).toHaveAttribute(
      "data-mappool-navigation",
      "preserved",
    );
    expect(await page.evaluate(() => window.history.length)).toBe(
      historyLength,
    );
  }

  await page.goto(`${overview}&pool=pool-2&compact=true`);
  await expect(page.locator("tr#map-entry-1-0")).toBeVisible();

  await page.goto("/public-mappools?single#pool-pool-2");
  await expect(groupMap).toBeVisible();
  await expect(finalMap).toHaveCount(0);
});

test("compact song titles scroll on hover and use mod colors for the BID", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "Desktop title hover and keyboard focus");
  await page.goto("/public-mappools#pool-pool-1/compact");
  const table = page.locator(".mappool-sheet");
  const title = table.locator("#map-entry-0-0 .map-open-button");
  const track = title.locator("[data-marquee-track]");
  await expect(track).toHaveAttribute("data-marquee", "true");
  await expect(track).toHaveCSS("animation-name", "none");
  await expect(track).toHaveCSS("text-overflow", "ellipsis");
  await expect(title.locator("strong")).toHaveCSS("font-weight", "750");

  const nmBid = table.getByRole("link", { name: "880000", exact: true });
  const hdBid = table.getByRole("link", { name: "880002", exact: true });
  await expect(nmBid).toBeVisible();
  const nmColor = await nmBid.evaluate((node) => getComputedStyle(node).color);
  await expect(hdBid).not.toHaveCSS("color", nmColor);
  await title.hover();
  await expect(track).not.toHaveCSS("animation-name", "none");
  await hdBid.hover();
  await expect(track).toHaveCSS("animation-name", "none");
  await page.keyboard.press("Tab");
  await title.focus();
  await expect(track).not.toHaveCSS("animation-name", "none");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(track).toHaveCSS("animation-name", "none");
});

test("mirror dropdown fits the compact list and Escape returns focus to its trigger", async ({
  page,
}, info) => {
  const mobile = info.project.name === "mobile";
  const width = mobile ? 320 : 1280;
  await page.setViewportSize({ width, height: 700 });
  await page.goto(
    `/public-mappools?archive&early-season=s2&pool=captain-qualifier&theme=${mobile ? "dark" : "light"}`,
  );
  const row = page.locator("#map-NM2");
  const mirror = row.getByRole("button", { name: "Download mirror · NM2" });
  await expect(mirror).toBeVisible();

  await page.getByRole("button", { name: "Compact table" }).click();
  await expect(page).toHaveURL(
    (url) =>
      url.searchParams.get("compact") === "true" &&
      url.searchParams.get("pool") === "captain-qualifier" &&
      url.hash === "",
  );
  await page.reload();
  await expect(page.locator(".mappool-sheet tbody tr#map-NM2")).toBeVisible();
  const compactTrigger = mobile
    ? row.getByRole("button", { name: "Download mirror · NM2" })
    : row.getByRole("button", { name: "Map actions for NM2" });
  const itemRole = mobile ? "link" : "menuitem";
  if (mobile) await expandActions(row);
  await compactTrigger.click();
  const menu = row.locator(".beatmap-mirror-menu");
  await expect(menu.getByRole(itemRole, { name: "GitHub" })).toBeVisible();
  await expect
    .poll(async () => (await menu.boundingBox())?.x)
    .toBeGreaterThan(0);
  const bounds = (await menu.boundingBox())!;
  expect(bounds.x + bounds.width).toBeLessThan(width);
  await page.getByRole("searchbox").click();
  await expect(menu).toBeHidden();

  await compactTrigger.focus();
  await page.keyboard.press("Enter");
  const savedLink = menu.getByRole(itemRole, { name: "GitHub" });
  await expect(savedLink).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(savedLink).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(savedLink).toBeHidden();
  await expect(compactTrigger).toBeFocused();
  if (mobile) {
    await row.locator("summary").click();
    await expect(compactTrigger).toBeHidden();
  }
});

test("browses pools and S10 cards with keyboard tabs", async ({
  page,
}, info) => {
  await page.setViewportSize({
    width: info.project.name === "mobile" ? 320 : 1280,
    height: 900,
  });
  const writes: string[] = [];
  page.on("request", (request) => {
    if (!["GET", "HEAD"].includes(request.method()))
      writes.push(request.method());
  });
  await page.goto("/public-mappools?locale=zh-Hant&theme=dark");
  const pools = page.getByRole("tablist").first();
  await expect(page.locator(".map-browse-card")).toHaveCount(6);
  await expect(page.locator("#map-entry-1-0")).toHaveCount(0);
  const first = pools.getByRole("tab").first();
  const second = pools.getByRole("tab").nth(1);
  await first.focus();
  await page.keyboard.press("ArrowRight");
  await expect(second).toBeFocused();
  await expect(second).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#map-entry-1-0")).toBeVisible();
  await expect(page.locator("#map-entry-0-0")).toHaveCount(0);
  await page.keyboard.press("Home");
  await expect(first).toBeFocused();
  const mods = page.getByRole("tablist").nth(1);
  await mods.getByRole("tab", { name: "HD", exact: true }).click();
  await expect(page.locator(".map-browse-card")).toHaveCount(1);
  await page.getByRole("searchbox").fill("does not exist");
  await expect(page.locator(".map-browse-card")).toHaveCount(0);
  await page.getByRole("searchbox").fill("");
  await mods.getByRole("tab", { name: "DT", exact: true }).click();
  await mods.getByRole("tab").first().click();
  const card = page.locator(".map-browse-card").first();
  await expect(card.locator(".map-open-button")).toHaveAttribute(
    "href",
    "https://osu.ppy.sh/beatmaps/880000",
  );
  const preview = card.locator(".map-card-cover a");
  await preview.focus();
  await page.keyboard.press("Enter");
  const dialog = page.locator("dialog[data-beatmap-image-preview]");
  await expect(dialog).toBeVisible();
  await expect(dialog.locator("img")).toHaveAttribute(
    "src",
    /\/covers\/fullsize\.jpg$/,
  );
  await page.keyboard.press("Escape");
  await expect(preview).toBeFocused();
  await expect(
    page.locator(
      'a[href="/tournaments/synthetic/mappools?pool=exhibition-1"]',
    ),
  ).toBeVisible();
  const bounds = await card.evaluate((node) => {
    const cover = node
      .querySelector(".map-card-cover")!
      .getBoundingClientRect();
    const copy = node
      .querySelector(".map-card-copy")!
      .getBoundingClientRect();
    return {
      coverRight: cover.right,
      copyLeft: copy.left,
      coverTop: cover.top,
      coverBottom: cover.bottom,
      coverWidth: cover.width,
      coverHeight: cover.height,
      copyTop: copy.top,
      copyBottom: copy.bottom,
    };
  });
  expect(bounds.coverWidth / bounds.coverHeight).toBeCloseTo(16 / 9, 1);
  if (info.project.name === "mobile") {
    expect(bounds.copyTop).toBeGreaterThanOrEqual(bounds.coverBottom - 1);
  } else {
    expect(bounds.copyLeft).toBeGreaterThanOrEqual(bounds.coverRight - 1);
    expect(bounds.coverTop + bounds.coverBottom).toBeCloseTo(
      bounds.copyTop + bounds.copyBottom,
      0,
    );
    expect(bounds.coverWidth).toBeGreaterThanOrEqual(200);
  }
  const coverImage = card.locator(".map-card-cover img");
  await expect(coverImage).toHaveCSS("object-fit", "contain");
  await expect(coverImage).toHaveAttribute(
    "src",
    /\/covers\/fullsize\.jpg$/,
  );
  expect(
    await card.evaluate((node) =>
      parseFloat(getComputedStyle(node, "::before").width),
    ),
  ).toBe(20);
  await expect(card.locator(".map-card-mode")).toHaveCount(0);
  const mobileDifficultyToggle = page
    .locator('[data-mobile-open="false"] > button[aria-expanded]')
    .first();
  if (await mobileDifficultyToggle.isVisible()) {
    await mobileDifficultyToggle.click();
  }
  const toggle = page.getByRole("switch");
  await toggle.check();
  await page.getByRole("button", { name: "HR", exact: true }).click();
  await expect(toggle).toBeChecked();
  await expect(
    page.getByRole("button", { name: "HR", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(page.viewportSize()!.width);
  await toggle.uncheck();
  await page.locator(".mappool-view-toggle button").nth(1).click();
  await expect(page.locator(".mappool-sheet")).toHaveCount(1);
  await expect(
    page.locator(".mappool-sheet tbody[data-category]"),
  ).toHaveCount(5);
  await expect(page.locator(".mappool-base-sr").first()).toContainText(
    "6.5",
  );
  expect(writes).toEqual([]);
});

test("single pool and duplicate authored names retain context", async ({
  page,
}) => {
  await page.goto("/public-mappools?single");
  const singlePool = page.getByRole("tablist", { name: "Mappools" });
  await expect(singlePool.getByRole("tab")).toHaveCount(1);
  await expect(
    singlePool.getByRole("tab", { name: "Exhibition 1", exact: true }),
  ).toBeVisible();
  const attributedCard = page.locator("#map-entry-0-1");
  await expect(attributedCard.locator(".map-card-suggester")).toContainText(
    "Synthetic Suggester",
  );
  await expect(
    page.locator("#map-entry-0-0").locator(".map-card-suggester"),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Compact table" }).click();
  await expect(page.locator(".mappool-sheet thead").first()).not.toContainText(
    "Suggester",
  );
  await expect(page.locator("tr#map-entry-0-1")).not.toContainText(
    "Synthetic Suggester",
  );
  await page.goto("/public-mappools?duplicates");
  const pools = page.getByRole("tablist").first();
  await expect(pools.getByRole("tab").first()).toContainText("Group round");
  await expect(pools.getByRole("tab").nth(1)).toContainText("Final round");
  await pools.getByRole("tab").nth(1).click();
  await expect(page.locator("#map-entry-1-0")).toBeVisible();
});

// Saved UI fixtures exercise selection consistency; provider math, failures and
// cache identity are covered in unit/integration tests without a locale matrix.
test("difficulty choices stay consistent across native/archive cards, tables and details", async ({
  page,
}, info) => {
  await page.setViewportSize({
    width: info.project.name === "mobile" ? 390 : 877,
    height: 819,
  });
  const writes: string[] = [];
  page.on("request", (r) => {
    if (!["GET", "HEAD"].includes(r.method())) writes.push(r.url());
  });
  for (const archive of [false, true]) {
    await page.goto(
      `/public-mappools?difficulty&appearance=skyline-pop&${archive ? "archive" : "detail"}`,
    );
    const summary = page.locator(".pool-summary");
    const toggle = page.getByRole("switch", {
      name: "Enable modded difficulty",
    });
    await expect(toggle).toBeChecked();
    if (!archive)
      await expect(summary).toContainText("6.25 ★ average modded SR");
    await toggle.focus();
    await page.keyboard.press("Space");
    await expect(toggle).not.toBeChecked();
    if (!archive) await expect(summary).toContainText("6 ★ average base SR");
    await page.keyboard.press("Space");
    await expect(toggle).toBeChecked();
    if (!archive)
      await expect(summary).toContainText("6.25 ★ average modded SR");
    const dt = page.locator('.map-browse-card[data-category="DT"]');
    await expect(dt.locator(".map-card-star")).toContainText("7.12");
    await expect(dt.locator(".map-card-values")).toContainText("270");
    const fm = page.locator('.map-browse-card[data-category="FM"]');
    await expect(fm.locator(".map-card-star")).toContainText("5.7");
    const selector = page.getByRole("group", { name: "FM preview" });
    await expect(
      page.locator(".map-browse-settings").getByRole("switch"),
    ).toBeVisible();
    expect(
      (await page.locator(".map-browse-toolbar").boundingBox())!.y,
    ).toBeLessThan((await selector.boundingBox())!.y);
    await expect(selector.locator(".event-pills")).toHaveCount(0);
    const borders = await selector.getByRole("button").evaluateAll((buttons) =>
      buttons.map((button) => {
        const style = getComputedStyle(button);
        return {
          border: style.borderTopWidth,
          radius: style.borderTopLeftRadius,
        };
      }),
    );
    expect(
      borders.every(
        (style) => style.border === "1px" && style.radius === borders[0].radius,
      ),
    ).toBe(true);
    await expect(selector.getByRole("button")).toHaveText(["HD", "HR", "EZ"]);
    await expect(
      page.getByRole("combobox", { name: "FM preview" }),
    ).toHaveCount(0);
    await expect(
      page.getByText("Difficulty preview only.", { exact: false }),
    ).toHaveCount(0);
    await selector.getByRole("button", { name: "HR", exact: true }).click();
    await expect(
      selector.getByRole("button", { name: "HR", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    const selectedColors = await selector
      .getByRole("button", { name: "HR", exact: true })
      .evaluate((button) => ({
        foreground: getComputedStyle(button).color,
        background: getComputedStyle(button).backgroundColor,
      }));
    const idleColors = await selector
      .getByRole("button", { name: "HD", exact: true })
      .evaluate((button) => ({
        foreground: getComputedStyle(button).color,
        background: getComputedStyle(button).backgroundColor,
      }));
    expect(selectedColors.background).not.toBe(idleColors.background);
    expect(selectedColors.foreground).not.toBe(selectedColors.background);
    await page.screenshot({
      path: info.outputPath(
        `difficulty-toolbar-${archive ? "archive" : "native"}.png`,
      ),
    });
    await expect(fm.locator(".map-card-star")).toContainText("6.8");
    await fm.locator(".map-open-button").click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("6.8 ★");
    await expect(dialog).toContainText("10 / 10 / 5.2 / 8.4");
    await page.keyboard.press("Escape");
    await page
      .getByRole("button", { name: "Compact table", exact: true })
      .click();
    const row = page.locator(archive ? "#map-FM1" : "#map-entry-0-4");
    await expect(row).toContainText("6.8");
    await expect(row.getByText(/Official Mod SR/)).toHaveCount(0);
    if (!archive)
      await expect(summary).toContainText("6.44 ★ average modded SR");
    await selector.getByRole("button", { name: "EZ", exact: true }).click();
    await expect(row).toContainText("3.1");
    if (!archive)
      await expect(summary).toContainText("5.82 ★ average modded SR");
    await row.locator(".map-open-button").click();
    await expect(dialog).toContainText("3.1 ★");
    await expect(dialog).not.toContainText("6.8 ★");
    await page.keyboard.press("Escape");
    await toggle.uncheck();
    await expect(row).toContainText("5.7");
    if (!archive) await expect(summary).toContainText("6 ★ average base SR");
    const ez = selector.getByRole("button", { name: "EZ", exact: true });
    await expect(selector.getByRole("button", { pressed: true })).toHaveCount(
      0,
    );
    await toggle.check();
    await expect(ez).toHaveAttribute("aria-pressed", "true");
    await expect(row).toContainText("3.1");
    await toggle.uncheck();
    await ez.click();
    await expect(toggle).toBeChecked();
    await expect(ez).toHaveAttribute("aria-pressed", "true");
    await expect(row).toContainText("3.1");
    await ez.click();
    await expect(toggle).toBeChecked();
    await expect(ez).toHaveAttribute("aria-pressed", "false");
    await expect(row.locator(".mappool-base-sr")).toHaveText("5.7 ★");
    await expect(row.locator(".map-difficulty-status")).toHaveCount(0);
    await expect(row.getByRole("rowheader")).toHaveText("FM1");
    await expect(row.getByText("FM", { exact: true })).toHaveCount(0);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  expect(writes).toEqual([]);
});

test("missing official snapshots do not erase known native or recorded historical values", async ({
  page,
}) => {
  for (const archive of [false, true]) {
    await page.goto(
      `/public-mappools?difficulty&missing-variants&no-snapshot&${archive ? "archive" : "detail"}`,
    );
    const toggle = page.getByRole("switch", {
      name: "Enable modded difficulty",
    });
    await expect(toggle).toBeChecked();
    if (!archive)
      await expect(page.locator(".pool-summary")).not.toContainText("★");
    const dt = page.locator('.map-browse-card[data-category="DT"]');
    await expect(dt.locator(".map-card-values")).toContainText("270");
    await expect(dt.locator(".map-card-star")).toContainText(
      archive ? "8.8" : "—",
    );
    await expect(dt).toContainText(
      archive ? "Recorded historical values" : "Not calculated",
    );
    await dt.locator(".map-open-button").click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText(archive ? "1:20" : "2:09");
    if (archive)
      await expect(dialog).toContainText("Recorded historical values");
    await page.keyboard.press("Escape");
    const selector = page.getByRole("group", { name: "FM preview" });
    for (const mod of ["HR", "EZ", "HD"]) {
      await selector.getByRole("button", { name: mod, exact: true }).click();
      const fm = page.locator('.map-browse-card[data-category="FM"]');
      await expect(fm.locator(".map-card-values")).toContainText(
        archive ? "270" : "180",
      );
      await expect(fm.locator(".map-card-star")).toContainText(
        archive ? "8.8" : "—",
      );
    }
    await page
      .getByRole("button", { name: "Compact table", exact: true })
      .click();
    const row = page.locator(archive ? "#map-DT1" : "#map-entry-0-3");
    await expect(row).toContainText("270");
    await expect(row).toContainText("Not calculated");
    await expect(row).not.toContainText("Recorded historical values");
    await toggle.uncheck();
    await expect(row).toContainText(archive ? "270" : "180");
    if (archive) {
      await expect(row.locator(".mappool-base-sr")).toHaveText("8.8 ★");
      await expect(row.locator(".map-difficulty-status")).toHaveCount(0);
    }
  }
});

test("season appearances preserve the card rail, width and detail focus", async ({
  page,
  isMobile,
}) => {
  const width = isMobile ? 320 : 1280;
  await page.setViewportSize({ width, height: 900 });
  const appearance = isMobile ? "glacier-blue" : "sakura-circuit";
  const theme = isMobile ? "dark" : "light";
  await page.goto(
    `/public-mappools?detail&appearance=${appearance}&theme=${theme}`,
  );
  await expect(page.locator(".map-browse-card")).toHaveCount(6);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(width);

  await page.goto(
    `/public-mappools?archive&appearance=${appearance}&theme=${theme}`,
  );
  const card = page.locator(".map-browse-card");
  await expect(card).toHaveCount(1);
  expect(
    await card.evaluate((node) =>
      parseFloat(getComputedStyle(node, "::before").width),
    ),
  ).toBe(20);
  if (appearance === "glacier-blue")
    await expect(card).toHaveCSS("border-radius", "8px");
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(width);
  const opener = card.locator(".map-open-button");
  const dialog = page.getByRole("dialog");
  await opener.click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();
});

test("public and historical cards share geometry at representative breakpoints", async ({
  page,
  isMobile,
}) => {
  const cases = [
    { width: isMobile ? 390 : 1280, theme: "light", appearance: "default" },
    { width: isMobile ? 320 : 680, theme: "dark", appearance: "skyline-pop" },
  ];
  for (const { width, theme, appearance } of cases) {
    await page.setViewportSize({ width, height: 900 });
    const dimensions = [];
    for (const archive of [false, true]) {
      await page.goto(
        `/public-mappools?locale=zh-Hant&${archive ? "archive&" : ""}appearance=${appearance}&theme=${theme}`,
      );
      const card = page.locator(".map-browse-card").first();
      await expect(card).toBeVisible();
      dimensions.push(
        await card.evaluate((node) => {
          const style = getComputedStyle(node);
          const cover = node.querySelector(".map-card-cover")!;
          const copy = node.querySelector(".map-card-copy")!;
          const title = node.querySelector(".map-card-title")!;
          return {
            columns: style.gridTemplateColumns,
            padding: style.padding,
            minHeight: style.minHeight,
            radius: style.borderRadius,
            railWidth: getComputedStyle(node, "::before").width,
            railContent: getComputedStyle(node, "::before").content,
            coverWidth: cover.getBoundingClientRect().width,
            coverRadius: getComputedStyle(cover).borderRadius,
            imageAspect: getComputedStyle(
              cover.querySelector(".beatmap-cover")!,
            ).aspectRatio,
            copyPadding: getComputedStyle(copy).padding,
            titleSize: getComputedStyle(title).fontSize,
            titleWhiteSpace: getComputedStyle(title).whiteSpace,
            artOpacity: getComputedStyle(node.querySelector(".map-card-art")!)
              .opacity,
            actionPosition: getComputedStyle(
              node.querySelector(".beatmap-actions")!,
            ).position,
          };
        }),
      );
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
    }
    expect(dimensions[0], `${width}px ${theme} ${appearance}`).toEqual(
      dimensions[1],
    );
  }
});

test("downloads the selected current pool beside Mappack and keeps archive browsing free of exports", async ({
  page,
  isMobile,
}) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 710 });
  await page.goto(
    `/public-mappools?duplicates&theme=${isMobile ? "dark" : "light"}`,
  );
  const mappack = page.getByRole("link", { name: "Download Mappack" });
  const header = page.locator("header").filter({ has: mappack });
  const spreadsheet = header.getByRole("button", {
    name: "Download spreadsheet",
  });
  await expect(spreadsheet.locator('svg[aria-hidden="true"]')).toBeVisible();
  await expect(header.locator('a[href$=".osz"] + button')).toHaveAccessibleName(
    "Download spreadsheet",
  );
  const packBox = (await mappack.boundingBox())!;
  const exportBox = (await spreadsheet.boundingBox())!;
  expect(exportBox.x + exportBox.width).toBeLessThanOrEqual(
    await page.evaluate(() => innerWidth),
  );
  if (!isMobile)
    expect(exportBox.x).toBeGreaterThanOrEqual(packBox.x + packBox.width);

  // A filter on the page does not remove maps from the round's download.
  await page.getByRole("searchbox").fill("880000");
  const result = page.waitForEvent("download");
  await spreadsheet.press("Enter");
  const download = await result;
  expect(download.suggestedFilename()).toBe(
    "oclr-synthetic-Shared authored name.xlsx",
  );
  const files = unzipSync(await readFile(await download.path()));
  const worksheet = strFromU8(files["xl/worksheets/sheet1.xml"]);
  const sharedStrings = strFromU8(files["xl/sharedStrings.xml"]);
  expect(worksheet.match(/<row\b/g)).toHaveLength(7);
  expect(worksheet).toContain('<c r="C2"><v>880000</v></c>');
  expect(worksheet).toContain('<c r="C7"><v>880005</v></c>');
  expect(worksheet).not.toContain("880010");
  expect(sharedStrings).toContain("<t>Mod#</t>");
  expect(sharedStrings).toContain("<t>Length (s)</t>");
  expect(sharedStrings).toContain(
    "[Synthetic Expert Difficulty With Long Credits]",
  );

  await page.getByRole("tab", { name: /Final round/ }).click();
  await expect(mappack).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Download spreadsheet" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Spreadsheet", exact: true }),
  ).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Copy table" })).toHaveCount(0);

  await page.goto("/public-mappools?archive&view=spreadsheet");
  await expect(page.getByRole("button", { name: "Map cards" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(
    page.getByRole("button", { name: "Download spreadsheet" }),
  ).toHaveCount(0);
});

test("public mappools collapse difficulty controls and show first map card above the fold at 390px and 360px", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "Narrow-width public mappools check runs on mobile");
  for (const viewport of NARROW_VIEWPORTS) {
    await page.setViewportSize(viewport);
    await page.goto("/public-mappools?difficulty&appearance=default&theme=light");
    const label = `${viewport.width}x${viewport.height}`;
    await expectNoHorizontalOverflow(page, `public-mappools ${label}`);
    const disclosure = page
      .locator("button[aria-expanded]")
      .filter({ hasText: "Enable modded difficulty" });
    await expect(disclosure).toBeVisible();
    await expect(disclosure).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByRole("switch")).toBeHidden();

    const firstCard = page.locator("#map-entry-0-0");
    await expect(firstCard).toBeVisible();
    const cardBox = (await firstCard.boundingBox())!;
    expect(
      cardBox.y,
      `${label} first map card visible above the fold`,
    ).toBeLessThan(viewport.height);

    await disclosure.click();
    await expect(disclosure).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByRole("switch")).toBeVisible();
    await expectNoHorizontalOverflow(page, `public-mappools expanded ${label}`);
  }
});
