import { test, expect } from "@playwright/test";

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
  await page.goto(`/public-mappools?replay&review&theme=${mobile ? "dark" : "light"}`);
  const card = page.locator("#map-entry-0-0");
  const button = card
    .locator(".beatmap-actions")
    .getByRole("button", { name: "Open replay player · NM1" });
  await expect(
    page.locator("button.mappool-replay-action:enabled"),
  ).toHaveCount(1);
  const unavailable = page.locator("button.mappool-replay-action:disabled").first();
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
  await expect(unavailable).toBeVisible();
  await expect(unavailable).toBeDisabled();
  const row = page.locator("tr#map-entry-0-0");
  const cell = row.locator(".mappool-actions-cell");
  const actions = cell.getByRole("button").or(cell.getByRole("link"));
  await expect(actions).toHaveCount(3);
  expect(
    await actions.evaluateAll(
      (nodes, size) =>
        nodes.every((node) => {
          const action = node.getBoundingClientRect();
          const cell = node.closest("td")!.getBoundingClientRect();
          const scroll = node.closest(".table-scroll")!.getBoundingClientRect();
          return (
            action.width === size &&
            action.height === size &&
            action.left >= cell.left &&
            action.right <= Math.min(cell.right, scroll.right)
          );
        }),
      mobile ? 44 : 32,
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
});

test("archive maps keep an unavailable replay action in cards and compact tables", async ({
  page,
}) => {
  await page.goto("/public-mappools?archive");
  const replay = page.getByRole("button", { name: "Open replay player · NM1" });
  await expect(replay).toBeVisible();
  await expect(replay).toBeDisabled();
  await expect(replay).toHaveCSS("filter", "grayscale(1)");

  await page.getByRole("button", { name: "Compact table" }).click();
  await expect(
    page.locator(".mappool-actions-cell").getByRole("button", {
      name: "Open replay player · NM1",
    }),
  ).toBeVisible();
  await expect(replay).toBeDisabled();
  await expect(replay).toHaveCSS("filter", "grayscale(1)");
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

  await page
    .locator("tr#map-entry-0-0")
    .getByRole("button", { name: "Review map NM1" })
    .click();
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
});

test("the map review dialog submits a star rating and signed text", async ({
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
  expect(reads).toBe(0);
  await expect(
    page.locator("#map-entry-0-0 .map-card-review-rating"),
  ).toHaveText(/★ 3.5/);
  await opener.click();
  const dialog = page
    .locator(".map-review-dialog")
    .and(page.getByRole("dialog", { name: /^Synthetic 1:/ }));
  await expect(dialog.getByText("Average rating: 3.5 out of 5")).toBeVisible();
  await expect(dialog.getByText("2 ratings")).toBeVisible();
  const loading = dialog.getByRole("status", { name: "Loading…" });
  try {
    await expect.poll(() => reads).toBe(1);
    await expect(loading.locator("[data-spinner]")).toHaveCSS("opacity", "1");
    await expect(dialog.getByText("Loading…", { exact: true })).toHaveCount(0);
    await expect(dialog.getByText("No comments yet.")).toHaveCount(0);
  } finally {
    initialReviews.resolve();
  }
  await expect(dialog.getByText("No comments yet.")).toBeVisible();
  await expect(loading).toHaveCount(0);
  const choose = (value: number) =>
    dialog
      .locator("label")
      .filter({
        has: page.getByRole("radio", { name: `Rating: ${value} out of 5` }),
      })
      .click();
  await dialog.getByLabel("Your review").fill(saved.text);
  await expect(
    dialog.getByRole("button", { name: "Post review" }),
  ).toBeDisabled();
  await choose(4);
  await dialog.getByRole("button", { name: "Post review" }).click();
  await expect(dialog.getByText(saved.text)).toBeVisible();
  await expect(
    dialog.getByRole("img", { name: "Rating: 4 out of 5" }),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Edit message" }).click();
  await expect(
    dialog.getByRole("radio", { name: "Rating: 4 out of 5" }),
  ).toBeChecked();
  await choose(5);
  await dialog.getByRole("button", { name: "Save review" }).click();
  await expect(
    dialog.getByRole("img", { name: "Rating: 5 out of 5" }),
  ).toBeVisible();
  await expect(page.locator("#root")).toHaveAttribute("data-refreshes", "2");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();

  await page.getByRole("button", { name: "Compact table" }).click();
  const reviewTrigger = page
    .locator("tr#map-entry-0-0")
    .getByRole("button", { name: "Review map NM1" });
  await reviewTrigger.scrollIntoViewIfNeeded();
  const pageScroll = () => page.evaluate(() => window.scrollY);
  const before = await pageScroll();
  if (isMobile) {
    expect(before).toBeGreaterThan(0);
    await reviewTrigger.tap();
  } else {
    await reviewTrigger.click();
  }
  await expect(dialog).toBeVisible();
  await expect.poll(pageScroll).toEqual(before);
  if (isMobile) {
    await expect(dialog.getByText("No comments yet.")).toBeVisible();
    await dialog.getByLabel("Your review").tap();
    await expect.poll(pageScroll).toEqual(before);
    await dialog.getByRole("button", { name: "Close", exact: true }).tap();
  } else {
    await page.keyboard.press("Escape");
  }
  await expect(dialog).toHaveCount(0);
  await expect(reviewTrigger).toBeFocused();
  await expect.poll(pageScroll).toEqual(before);
});

test("pool queries restore the selected public pool across navigation", async ({
  page,
  isMobile,
}) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 800 });
  const overview = `/public-mappools?duplicates&theme=${isMobile ? "dark" : "light"}`;
  const finalPool = (url: URL) =>
    url.searchParams.get("pool") === "pool-2" &&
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
      url.searchParams.get("pool") === "pool-2" &&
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
      url.searchParams.get("pool") === "pool-1" &&
      url.hash === "",
  );
  await page.getByRole("tab", { name: /Final round/ }).click();
  await expect(page.locator("tr#map-entry-1-0")).toBeVisible();

  await page.getByRole("button", { name: "Map cards" }).click();
  await expect(page).toHaveURL(
    (url) =>
      !url.searchParams.has("compact") &&
      url.searchParams.get("pool") === "pool-2" &&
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
        url.searchParams.get("pool") === "pool-1" &&
        url.searchParams.get("compact") === "true" &&
        url.searchParams.has("duplicates") &&
        url.searchParams.get("theme") === (isMobile ? "dark" : "light"),
    );
    await expect(page.getByRole("tab", { name: /Group round/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(page.locator("tr#map-entry-0-0")).toBeVisible();
    await expect(compact).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("html")).toHaveAttribute(
      "data-mappool-navigation",
      "preserved",
    );
    expect(await page.evaluate(() => window.history.length)).toBe(historyLength);
  }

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

test("mirror dropdown fits the compact list and Escape dismisses it inside Details", async ({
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
  await mirror.click();
  const menu = row.locator(".beatmap-mirror-menu");
  await expect(menu.getByRole("link", { name: "GitHub" })).toBeVisible();
  await expect
    .poll(async () => (await menu.boundingBox())?.x)
    .toBeGreaterThan(0);
  const bounds = (await menu.boundingBox())!;
  expect(bounds.x + bounds.width).toBeLessThan(width);
  await page.getByRole("searchbox").click();
  await expect(menu).toBeHidden();

  await row.locator(".map-open-button").click();
  const details = page.getByRole("dialog");
  const detailsMirror = details.getByRole("button", {
    name: "Download mirror",
  });
  await detailsMirror.focus();
  await page.keyboard.press("Enter");
  const savedLink = details.getByRole("link", { name: "GitHub" });
  await expect(savedLink).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(savedLink).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(savedLink).toBeHidden();
  await expect(detailsMirror).toBeFocused();
});

for (const locale of ["en", "zh-Hans", "zh-Hant"]) {
  for (const theme of ["light", "dark"]) {
    test(`one pool, S10 cards and keyboard tabs (${locale}, ${theme})`, async ({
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
      await page.goto(`/public-mappools?locale=${locale}&theme=${theme}`);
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
        page.locator('a[href="/tournaments/synthetic/mappools?pool=pool-1"]'),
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
      await page.screenshot({
        path: info.outputPath(`public-pool-${locale}-${theme}.png`),
        fullPage: true,
      });
      await toggle.uncheck();
      await page.locator(".map-view-control button").nth(1).click();
      await expect(page.locator(".mappool-sheet")).toHaveCount(1);
      await expect(
        page.locator(".mappool-sheet tbody[data-category]"),
      ).toHaveCount(5);
      await expect(page.locator(".mappool-base-sr").first()).toContainText(
        "6.50",
      );
      expect(writes).toEqual([]);
    });
  }
}

test("single pool and duplicate authored names retain context", async ({
  page,
}) => {
  await page.goto("/public-mappools?single");
  await expect(page.getByRole("tablist")).toHaveCount(1);
  await expect(
    page.getByRole("heading", { name: "Exhibition 1", exact: true }),
  ).toBeVisible();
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
    if (!archive) await expect(summary).toContainText("6.00 ★ average base SR");
    const toggle = page.getByRole("switch", {
      name: "Enable modded difficulty",
    });
    await toggle.focus();
    await page.keyboard.press("Space");
    await expect(toggle).toBeChecked();
    if (!archive) await expect(summary).toContainText("6.25 ★ average modded SR");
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
    await expect(dialog).toContainText("6.80 ★");
    await expect(dialog).toContainText("10 / 10 / 5.2 / 8.4");
    await page.keyboard.press("Escape");
    await page
      .getByRole("button", { name: "Compact table", exact: true })
      .click();
    const row = page.locator(archive ? "#map-FM1" : "#map-entry-0-4");
    await expect(row).toContainText("6.8");
    await expect(row.getByText(/Official Mod SR/)).toHaveCount(0);
    if (!archive) await expect(summary).toContainText("6.44 ★ average modded SR");
    await selector.getByRole("button", { name: "EZ", exact: true }).click();
    await expect(row).toContainText("3.1");
    if (!archive) await expect(summary).toContainText("5.82 ★ average modded SR");
    await row.locator(".map-open-button").click();
    await expect(dialog).toContainText("3.10 ★");
    await expect(dialog).not.toContainText("6.80 ★");
    await page.keyboard.press("Escape");
    await toggle.uncheck();
    await expect(row).toContainText("5.7");
    if (!archive) await expect(summary).toContainText("6.00 ★ average base SR");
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
    await expect(row.locator(".mappool-base-sr")).toHaveText("5.70 ★");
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
    await toggle.check();
    if (!archive) await expect(page.locator(".pool-summary")).not.toContainText("★");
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
      await expect(row.locator(".mappool-base-sr")).toHaveText("8.80 ★");
      await expect(row.locator(".map-difficulty-status")).toHaveCount(0);
    }
  }
});

test("pool detail and historical cards retain season appearance boundaries", async ({
  page,
}, info) => {
  await page.setViewportSize({
    width: info.project.name === "mobile" ? 320 : 1280,
    height: 900,
  });
  for (const appearance of [
    "default",
    "skyline-pop",
    "glacier-blue",
    "sakura-circuit",
  ]) {
    for (const theme of ["light", "dark"]) {
      await page.goto(
        `/public-mappools?detail&appearance=${appearance}&theme=${theme}`,
      );
      await expect(page.locator(".map-browse-card")).toHaveCount(6);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(page.viewportSize()!.width);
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
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(page.viewportSize()!.width);
      await card.locator(".map-open-button").click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(card.locator(".map-open-button")).toBeFocused();
    }
  }
});

test("public cards match the S10 archive card geometry at each breakpoint", async ({
  page,
}, info) => {
  const widths = info.project.name === "mobile" ? [390, 320] : [1280, 680];
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    for (const theme of ["light", "dark"]) {
      for (const appearance of ["default", "skyline-pop"]) {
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
                artOpacity: getComputedStyle(
                  node.querySelector(".map-card-art")!,
                ).opacity,
                actionPosition: getComputedStyle(
                  node.querySelector(".beatmap-actions")!,
                ).position,
              };
            }),
          );
          expect(
            await page.evaluate(() => document.documentElement.scrollWidth),
          ).toBeLessThanOrEqual(width);
          if (!archive && appearance === "default" && theme === "light") {
            await page.screenshot({
              path: info.outputPath(`s11-s10-card-${width}.png`),
            });
          }
        }
        expect(dimensions[0], `${width}px ${theme} ${appearance}`).toEqual(
          dimensions[1],
        );
      }
    }
  }
});

test("copies the filtered spreadsheet as HTML and tab-separated text", async ({
  page,
  context,
}, info) => {
  const mobile = info.project.name === "mobile";
  if (mobile) await page.setViewportSize({ width: 320, height: 710 });
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(`/public-mappools?difficulty&theme=${mobile ? "dark" : "light"}`);
  await page.getByRole("button", { name: "Spreadsheet" }).press("Enter");
  await expect(page).toHaveURL(
    (url) => url.searchParams.get("view") === "spreadsheet",
  );
  const table = page.getByRole("table", { name: "Exhibition 1" });
  const scroll = page.getByRole("region", { name: "Spreadsheet" });
  expect(
    await scroll.evaluate(
      (element) => element.getBoundingClientRect().right <= innerWidth,
    ),
  ).toBe(true);
  if (mobile) {
    expect(
      await scroll.evaluate(
        (element) => element.scrollWidth > element.clientWidth,
      ),
    ).toBe(true);
  }

  await page.getByRole("switch", { name: "Enable modded difficulty" }).click();
  await page
    .getByRole("combobox", { name: "Sort Exhibition 1" })
    .selectOption("stars");
  await page
    .getByRole("searchbox", { name: "Search Exhibition 1" })
    .fill("Synthetic 1 song");
  await expect(table.getByRole("row").nth(1).getByRole("rowheader")).toHaveText(
    "DT1",
  );
  const copy = page.getByRole("button", { name: "Copy table" });
  await copy.press("Enter");
  await expect(page.getByText("Copied", { exact: true })).toBeVisible();
  await expect(copy).toBeFocused();

  const clipboard = await page.evaluate(async () => {
    const [item] = await navigator.clipboard.read();
    const html = await (await item.getType("text/html")).text();
    const plain = await (await item.getType("text/plain")).text();
    const document = new DOMParser().parseFromString(html, "text/html");
    return {
      plain: plain.split(/\r?\n/).map((row) => row.split("\t")),
      rows: Array.from(document.querySelectorAll("tr"), (row) =>
        Array.from(row.cells, (cell) => cell.textContent),
      ),
    };
  });
  expect(clipboard.rows).toEqual(clipboard.plain);
  expect(clipboard.plain.map((row) => row[0])).toEqual([
    "Mod#",
    "DT1",
    "HD1",
    "NM2",
    "FM1",
    "TB",
  ]);
  expect(clipboard.plain[1].slice(0, 7)).toEqual([
    "DT1",
    "Synthetic artist with a long authored name - Synthetic 1 song 4 [Synthetic Expert Difficulty With Long Credits]",
    "880003",
    "Synthetic mapper with a long authored name",
    "7.12",
    "270",
    "129.33",
  ]);

  await page.evaluate(() => {
    Object.defineProperty(navigator.clipboard, "write", { value: undefined });
  });
  await page.getByRole("tab", { name: "DT", exact: true }).click();
  await copy.press("Enter");
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toBe(
      clipboard.plain.slice(0, 2).map((row) => row.join("\t")).join("\n"),
    );
});

test("an archive spreadsheet link preserves the archived title and leaves the absent HP blank", async ({
  page,
}) => {
  await page.goto("/public-mappools?archive&view=spreadsheet");
  const table = page.getByRole("table", { name: "Synthetic archive" });
  const cells = table.getByRole("row").nth(1).getByRole("cell");
  await expect(cells.nth(0)).toHaveText(
    "Synthetic artist - Synthetic archive song [Expert]",
  );
  await expect(cells.nth(1)).toHaveText("880000");
  await expect(cells.nth(9)).toBeEmpty();
});
