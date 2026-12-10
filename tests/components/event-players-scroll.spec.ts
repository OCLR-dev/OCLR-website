import { test, expect } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.route("**/api/tournaments/synthetic/players/*/messages", (route) =>
    route.fulfill({ json: [] }),
  );
  await page.route("**/api/osu-images/avatar/*", (route) => route.abort());
});

test("clearing filters keeps a flat directory and its browser history", async ({
  page,
}) => {
  await page.goto("/event-statistics");
  await page.goto("/event-players?theme=light&group=team#players");
  const search = page.getByRole("searchbox", { name: "Search players" });
  const listUrl = "/event-players?theme=light#players";
  await expect(page.getByRole("button", { name: "Team groups" })).toHaveCount(
    0,
  );
  for (const query of ["Subset", "missing-player-name"]) {
    await search.pressSequentially(query);
    await expect(search).toHaveValue(query);
    await expect(page).toHaveURL(
      `/event-players?theme=light&q=${query}#players`,
    );
    const filteredUrl = page.url();
    const clear = page.getByRole("button", { name: "Clear filters" });
    if (query === "Subset") {
      await page.goBack();
      await expect(page).toHaveURL("/event-statistics");
      await page.goForward();
      await expect(page).toHaveURL(filteredUrl);
      await expect(search).toHaveValue(query);
      await clear.click();
    } else {
      await page
        .locator(".notice")
        .getByRole("button", { name: "Clear filters" })
        .click();
    }
    await expect(page).toHaveURL(listUrl);
    await expect(search).toHaveValue("");
    await expect(
      page.getByText("105 / 105 Players", { exact: true }),
    ).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(filteredUrl);
    await expect(search).toHaveValue(query);
    await page.goForward();
    await expect(page).toHaveURL(listUrl);
  }
});

test("registration search ignores legacy team and role filters", async ({
  page,
}) => {
  await page.goto(
    "/event-players?group=team&team=Synthetic%20Team%20B&role=captain&sort=rank-desc",
  );
  const search = page.getByRole("searchbox", { name: "Search players" });
  const names = page.locator(".event-player-row h3");
  const status = page.getByRole("status").filter({ hasText: /Players$/ });
  await expect(search).toHaveAttribute("placeholder", "Username or osu! ID");
  await expect(
    page.getByRole("combobox", { name: /^(Team|Role)$/ }),
  ).toHaveCount(0);
  await expect(status).toHaveText("105 / 105 Players");
  await expect(names.first()).toHaveText("Other Player 105");
  await search.fill("Synthetic Team B");
  await expect(status).toHaveText("0 / 105 Players");
  await search.fill("841002");
  await expect(names).toHaveText(["Subset Player 002"]);
  await search.fill("Subset Player 003");
  await expect(names).toHaveText(["Subset Player 003"]);
  await expect(page).not.toHaveURL(/[?&](team|role|group)=/);
});

test("historical team and role filters share the toolbar on wide screens", async ({
  page,
  isMobile,
}) => {
  await page.goto("/event-players?archive");
  const team = page.getByRole("combobox", { name: "Team", exact: true });
  const role = page.getByRole("combobox", { name: "Role", exact: true });
  const count = page.getByRole("status").filter({ hasText: "6 / 6 Players" });
  await expect(count).toBeVisible();
  if (isMobile) {
    await expect(team).toBeHidden();
    await page.getByRole("button", { name: "Filters (0)" }).click();
    await expect(team).toBeVisible();
    await expect(role).toBeVisible();
  } else {
    const controlBoxes = await Promise.all([
      page.getByRole("searchbox", { name: "Search players" }).boundingBox(),
      page.getByRole("combobox", { name: "Sort players" }).boundingBox(),
      team.boundingBox(),
      role.boundingBox(),
    ]);
    expect(controlBoxes.every((box) => box !== null)).toBe(true);
    const tops = controlBoxes.map((box) => box!.y);
    expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(2);
    const last = controlBoxes.at(-1)!;
    const countBox = (await count.boundingBox())!;
    expect(
      Math.abs(last.x + last.width - countBox.x - countBox.width),
    ).toBeLessThan(2);
  }
  await team.selectOption("team-b");
  await role.selectOption("captain");
  await expect(
    page.getByRole("status").filter({ hasText: "1 / 6 Players" }),
  ).toBeVisible();
});

test("a shared range stays editable when its last digit is erased", async ({
  page,
  isMobile,
}) => {
  await page.goto("/event-players?group=list&rankMin=7");
  const minimum = page.getByRole("textbox", {
    name: "Global rank minimum (number)",
  });
  const advanced = page.getByRole("button", { name: "Advanced filters" });
  const historyLength = await page.evaluate(() => history.length);
  await expect(advanced).toHaveAttribute("aria-expanded", "true");
  const csv = page.getByRole("button", { name: "Export CSV" });
  await expect(csv).toBeVisible();
  if (!isMobile) {
    const rightGap = await advanced.evaluate((button) => {
      const toolbar = button.parentElement!;
      return (
        toolbar.getBoundingClientRect().right -
        button.getBoundingClientRect().right
      );
    });
    expect(Math.abs(rightGap)).toBeLessThan(1);
  }
  await expect(page.getByText(/Ranges include both endpoints/)).toHaveCount(0);
  await csv.focus();
  await page.keyboard.press("Tab");
  await expect(advanced).toBeFocused();
  await minimum.selectText();
  await minimum.press("Backspace");
  await expect(minimum).toBeFocused();
  await expect(page).not.toHaveURL(/rankMin=/);
  await page.keyboard.type("42");
  await expect(minimum).toHaveValue("42");
  await expect(
    page.getByRole("status").filter({ hasText: "64 / 105 Players" }),
  ).toBeVisible();
  await expect(page).toHaveURL(/rankMin=42$/);
  expect(await page.evaluate(() => history.length)).toBe(historyLength);
  await advanced.press("Enter");
  await expect(minimum).toBeHidden();
  await advanced.press("Enter");
  await expect(minimum).toBeVisible();
});

test("a shared range without season data stays available until focus leaves its fields", async ({
  page,
}) => {
  await page.goto("/event-players?unranked=1&rankMin=7");
  const minimum = page.getByRole("textbox", {
    name: "Global rank minimum (number)",
  });
  const maximum = page.getByRole("textbox", {
    name: "Global rank maximum (number)",
  });
  await minimum.selectText();
  await minimum.press("Backspace");
  await expect(minimum).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(maximum).toBeFocused();
  await page.getByRole("searchbox", { name: "Search players" }).focus();
  await expect(minimum).toHaveCount(0);
});

test("a shared rank sort stays selected in a season without ranks", async ({
  page,
}) => {
  await page.goto("/event-players?unranked=1&group=list&sort=pp-desc");
  const sort = page.getByRole("combobox", { name: "Sort players" });
  const rankOptions = sort.locator('option[value^="rank-"]');
  const rows = page.locator(".event-player-row h3");
  await expect(sort).toHaveValue("rank-asc");
  await expect(rankOptions).toHaveCount(1);
  await expect(
    page.getByRole("list", { name: "Applied filters" }),
  ).toContainText("Global rank: best first");
  await expect(rows).toHaveText(["Subset Player 001", "Subset Player 002"]);

  await sort.selectOption("default");
  await expect(rankOptions).toHaveCount(0);
  await expect(page.getByRole("list", { name: "Applied filters" })).toHaveCount(
    0,
  );
  await expect(rows).toHaveText(["Subset Player 002", "Subset Player 001"]);
  await page.goBack();
  await expect(sort).toHaveValue("rank-asc");
  await expect(rows).toHaveText(["Subset Player 001", "Subset Player 002"]);
});

test("scrolling appends player rows and loads message previews near the viewport", async ({
  page,
}) => {
  const messageReads = new Set<string>();
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (
      request.method() === "GET" &&
      /^\/api\/tournaments\/synthetic\/players\/\d+\/messages$/.test(pathname)
    ) {
      messageReads.add(pathname);
    }
  });
  await page.goto("/event-players?group=list&page=2");
  const rows = page.locator(".event-player-row");
  await expect(rows).toHaveCount(40);
  await expect(rows.first()).toContainText("Subset Player 001");
  const offscreen = rows.nth(39);
  await expect(offscreen).toContainText("Subset Player 040");
  await expect(offscreen).not.toBeInViewport();
  const offscreenMessages = "/api/tournaments/synthetic/players/841040/messages";
  await expect.poll(() => messageReads.size).toBeGreaterThan(0);
  expect(messageReads.has(offscreenMessages)).toBe(false);
  await rows.first().evaluate((row) => {
    row.dataset.retained = "yes";
  });
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(rows).toHaveCount(80);
  await expect(rows.first()).toHaveAttribute("data-retained", "yes");
  await offscreen.scrollIntoViewIfNeeded();
  await expect.poll(() => messageReads.has(offscreenMessages)).toBe(true);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(rows).toHaveCount(105);
  await expect(
    page.getByRole("button", { name: "Show more players" }),
  ).toHaveCount(0);
  expect(new Set(await rows.locator("h3").allTextContents()).size).toBe(105);
  await expect(
    page.getByRole("heading", { name: /^Synthetic Team/ }),
  ).toHaveCount(0);
});

test("search and sorting reset the batch while applying to the complete directory", async ({
  page,
}) => {
  await page.goto("/event-players?group=list");
  const rows = page.locator(".event-player-row");
  await expect(rows).toHaveCount(40);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(rows).toHaveCount(80);
  await page.getByRole("searchbox", { name: "Search players" }).fill("Subset");
  await expect(rows).toHaveCount(40);
  await expect(
    page.getByRole("status").filter({ hasText: "65 / 105 Players" }),
  ).toBeVisible();
  await page
    .getByRole("combobox", { name: "Sort players" })
    .selectOption("name-desc");
  await expect(rows.first().locator("h3")).toHaveText("Subset Player 065");
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(rows).toHaveCount(65);
  await expect(
    page.getByRole("button", { name: "Show more players" }),
  ).toHaveCount(0);
  const sort = page.getByRole("combobox", { name: "Sort players" });
  // selectOption also operates off-screen; bring the control into view as a
  // real interaction would before asserting that the visible batch resets.
  await sort.scrollIntoViewIfNeeded();
  await sort.selectOption("name-asc");
  await expect(rows).toHaveCount(40);
  await expect(rows.first().locator("h3")).toHaveText("Subset Player 001");
});

test("the manual button still appends players using the keyboard when automatic observation does not fire", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const Observer = window.IntersectionObserver;
    window.IntersectionObserver = class extends Observer {
      observe(target: Element) {
        if (!target.classList.contains("event-player-more"))
          super.observe(target);
      }
    };
  });
  await page.goto("/event-players?group=list");
  const rows = page.locator(".event-player-row");
  const more = page.getByRole("button", { name: "Show more players" });
  await expect(rows).toHaveCount(40);
  await more.focus();
  await more.press("Enter");
  await expect(rows).toHaveCount(80);
  await expect(more).toBeFocused();
  await more.press("Enter");
  await expect(rows).toHaveCount(105);
  await expect(more).toHaveCount(0);
});

test("preview continues to show every synthetic player at once", async ({
  page,
}) => {
  await page.goto("/event-players?preview&group=list");
  await expect(page.locator(".event-player-row")).toHaveCount(105);
  await expect(
    page.getByRole("button", { name: "Show more players" }),
  ).toHaveCount(0);
});

test("keeps the comment field inset and usable when focused", async ({
  page,
}) => {
  await page.goto("/event-players?signed-in");
  await page
    .getByRole("button", { name: "Message board · Subset Player 001" })
    .click();
  const field = page.getByRole("textbox", {
    name: "Leave a signed message for Subset Player 001",
  });
  await field.focus();
  await expect(field).toBeFocused();
  await expect(field).toHaveCSS("outline-style", "solid");
  const padding = await field.evaluate((input) =>
    Number.parseFloat(getComputedStyle(input).paddingInlineStart),
  );
  expect(padding).toBeGreaterThan(0);
  await field.fill("Synthetic comment");
  await expect(
    page.getByRole("button", { name: "Post message" }),
  ).toBeEnabled();
});
