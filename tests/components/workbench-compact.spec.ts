import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test.beforeEach(async ({ page }) => {
  await page.route("**/api/**/comments", (route) =>
    route.fulfill({ json: [] }),
  );
  await page.route("**/api/**/mappools", (route) =>
    route.fulfill({ json: { rounds: [], pools: [], entries: [] } }),
  );
  await page.route("**/api/osu-images/{cover,list}/*", (route) =>
    route.abort(),
  );
});

test("opens all mods with jump links and keeps the BID beside the beatmap identity", async ({
  page,
}) => {
  await page.goto("/workbench-compact?locale=en&mixedMods");
  const first = page.getByRole("article", { name: "BID 5722291" });
  const second = page.getByRole("article", { name: "BID 5722292" });
  await expect(first).toBeVisible();
  await expect(second).toBeVisible();
  const firstCardGap = (card: typeof first) =>
    card.evaluate(
      (element) =>
        element.getBoundingClientRect().top -
        element.closest('[role="tabpanel"]')!.getBoundingClientRect().top,
    );
  const allModsCardGap = await firstCardGap(first);
  await expect(first.getByTitle("Max combo")).toContainText("1150×");
  await expect(second.getByTitle("Max combo")).toContainText("1200×");
  const allMods = page.getByRole("tab", { name: "All mods (2)", exact: true });
  await expect(allMods).toHaveAttribute("aria-selected", "true");
  const jumpButton = page.getByRole("button", { name: "Jump to Mod" });
  const jump = page.getByRole("navigation", { name: "Jump to Mod" });
  await expect(jumpButton).toHaveCSS("position", "fixed");
  await expect(jump).toBeHidden();
  await jumpButton.click();
  await expect(jump).toBeVisible();
  await jump.getByRole("link", { name: "HD", exact: true }).focus();
  await page.keyboard.press("Escape");
  await expect(jump).toBeHidden();
  await expect(jumpButton).toBeFocused();
  await jumpButton.click();
  await jump.getByRole("link", { name: "HD", exact: true }).click();
  await expect(jump).toBeHidden();
  await expect(page).toHaveURL(/#candidate-mod-hd$/);
  const hdHeading = page.getByRole("heading", { name: "HD", exact: true });
  await expect(hdHeading).toBeInViewport();
  const hdSelector = second.getByRole("combobox", { name: "Mod category" });
  await expect(hdSelector).toHaveValue("HD");
  const hdColor = await hdSelector.evaluate(
    (selector) => getComputedStyle(selector.parentElement!).backgroundColor,
  );
  await expect(hdHeading).toHaveCSS("background-color", hdColor);
  await expect(
    page.getByRole("heading", { name: "Unassigned", exact: true }),
  ).not.toHaveCSS("background-color", hdColor);
  await expect(allMods).toHaveAttribute("aria-selected", "true");
  await expect(first).toBeVisible();
  const title = second.getByRole("link", {
    name: /^Crywolf – Decensus Ad Nihilum/,
  });
  const bid = second.getByRole("button", { name: "Copy beatmap ID: 5722292" });
  await expect(title).toBeVisible();
  await expect(bid).toBeVisible();
  expect(
    await title.evaluate(
      (element) => element.parentElement!.parentElement!.textContent,
    ),
  ).toContain(
    `Crywolf – Decensus Ad Nihilum (feat. kahoca from Empty old City) [Crystal's "Ex Nihilo Ad Nihilum"] · Super Creek`,
  );
  expect(
    await bid.evaluate((element) =>
      element.parentElement!.contains(
        element.parentElement!.querySelector("a"),
      ),
    ),
  ).toBe(true);

  await page.getByRole("tab", { name: "HD (1)", exact: true }).click();
  await expect(page).toHaveURL(/#candidate-mods-HD$/);
  await expect(first).toHaveCount(0);
  await expect(second).toBeVisible();
  expect(await firstCardGap(second)).toBeCloseTo(allModsCardGap, 0);
  await expect(jumpButton).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(/#candidate-mod-hd$/);
  await expect(allMods).toHaveAttribute("aria-selected", "true");
  await expect(first).toBeVisible();
  await page.goto("/workbench-compact?locale=en&mixedMods#candidate-mods-HD");
  await expect(
    page.getByRole("tab", { name: "HD (1)", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  await expect(first).toHaveCount(0);
});

test("keeps search and sorting usable in an empty mod category", async ({
  page,
}) => {
  await page.goto("/workbench-compact?locale=en&mixedMods");
  const filter = page.getByRole("region", { name: "Filter and sort" });
  const search = filter.getByRole("searchbox");
  const sort = filter.getByRole("combobox", { name: "Sort candidates" });
  await expect(search).toBeVisible();

  await page.getByRole("tab", { name: "TB (0)", exact: true }).click();
  await expect(page.getByText("No candidate maps yet.")).toBeVisible();
  await search.fill("5722292");
  await sort.selectOption("sr_desc");

  await page.getByRole("tab", { name: "All mods (2)", exact: true }).click();
  await expect(search).toHaveValue("5722292");
  await expect(sort).toHaveValue("sr_desc");
  await expect(page.getByRole("article", { name: "BID 5722292" })).toBeVisible();
  await expect(page.getByRole("article", { name: "BID 5722291" })).toHaveCount(0);
});

test("renders uniform mod-tinted stat tiles and compares FM base stats with HD and HR", async ({
  page,
}) => {
  await page.goto("/workbench-compact?locale=en&adjusted");
  const fm = page.getByRole("article", { name: "BID 5722291" });
  const fmStats = fm.getByRole("group", { name: "Beatmap stats" });
  await expect(fmStats.getByText("155", { exact: true })).toHaveCount(1);
  await expect(fmStats.getByText("3:22", { exact: true })).toHaveCount(1);
  await expect(fm.getByTitle("Max combo")).toContainText("1150×");
  await expect(fmStats.getByText("HP", { exact: true })).toHaveCount(0);
  const fmBaseRow = fmStats.locator('[data-stat-tone="FM"]').first();
  await expect(fmBaseRow.getByTitle("Base SR")).toContainText("6.9");
  await expect(fmBaseRow).toContainText("4.4");
  await expect(fmBaseRow).toContainText("9.6");
  await expect(fmBaseRow).toContainText("9.3");
  const hdRow = fmStats.locator('[data-stat-tone="HD"]').first();
  await expect(hdRow).toContainText("7.1");
  await expect(hdRow).toContainText("4.4");
  await expect(hdRow).toContainText("9.6");
  await expect(hdRow).toContainText("9.3");
  const hrRow = fmStats.locator('[data-stat-tone="HR"]').first();
  await expect(hrRow).toContainText("7.6");
  await expect(hrRow).toContainText("5.72");
  await expect(hrRow).toContainText("10");

  await fm.getByRole("button", { name: "Comments (0)", exact: true }).click();
  const discussion = page.getByRole("complementary", { name: "Comments (0)" });
  await expect(discussion).toBeVisible();
  await expect(discussion.getByTitle("Base SR")).toHaveText("6.9 ★");
  await expect(discussion.getByText("155 BPM", { exact: true })).toHaveCount(1);
  await expect(discussion.getByText("3:22", { exact: true })).toHaveCount(1);
  await expect(
    discussion.getByRole("searchbox", { name: "Search comments" }),
  ).toHaveCount(0);
  await discussion.getByRole("button", { name: "Hide comments" }).click();
  await expect(discussion).toHaveCount(0);

  const dt = page.getByRole("article", { name: "BID 5722292" });
  const dtStats = dt.getByRole("group", { name: "Beatmap stats" });
  await expect(dtStats.getByText("232.5", { exact: true })).toBeVisible();
  await expect(dtStats.getByText("2:14", { exact: true })).toBeVisible();
  await expect(dt.getByTitle("Max combo")).toContainText("—");
  const dtRow = dtStats.locator('[data-stat-tone="DT"]').first();
  await expect(dtRow).toContainText("4.4");
  await expect(dtRow).toContainText("10.73");
  await expect(dtRow).toContainText("10.64");
  await expect(dt.getByTitle("Not calculated")).toBeVisible();
});

test("slides the toolbar discussion in and out and respects reduced motion", async ({
  page,
}) => {
  await page.goto("/workbench-compact?locale=en");
  const toggle = page.getByRole("button", { name: "Show comments" });
  const drawer = page.getByRole("complementary", { name: "Comments (0)" });
  const slide = await toggle.evaluate(async (button: HTMLButtonElement) => {
    button.click();
    await new Promise(requestAnimationFrame);
    const panel = document.querySelector("[data-drawer-open='true'] aside");
    const motion = panel?.getAnimations()[0];
    if (!panel || !motion)
      throw new Error("Discussion entrance did not animate.");

    motion.currentTime = 0;
    const start = panel.getBoundingClientRect().left;
    motion.finish();
    const settled = panel.getBoundingClientRect();
    return { distance: start - settled.left, width: settled.width };
  });

  expect(slide.distance).toBeCloseTo(slide.width);
  await expect(drawer).toBeInViewport();
  await drawer.getByRole("button", { name: "Next candidate" }).click();
  await expect(drawer.getByText("BID 5722292", { exact: true })).toBeVisible();
  expect(
    await drawer.evaluate((element) => element.getAnimations().length),
  ).toBe(0);

  const exit = await drawer
    .getByRole("button", { name: "Hide comments" })
    .evaluate((button: HTMLButtonElement) => {
      const panel = button.closest("aside")!;
      button.click();
      const motion = panel.getAnimations()[0];
      if (!motion) throw new Error("Discussion exit did not animate.");

      motion.currentTime = 0;
      const start = panel.getBoundingClientRect();
      motion.finish();
      return {
        distance: panel.getBoundingClientRect().left - start.left,
        width: start.width,
      };
    });
  expect(exit.distance).toBeCloseTo(exit.width);
  await expect(page.locator("[data-drawer-open] aside")).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await toggle.click();
  await expect(drawer).toBeInViewport();
  expect(
    await drawer.evaluate((element) => element.getAnimations().length),
  ).toBe(0);
  await drawer.getByRole("button", { name: "Hide comments" }).click();
  await expect(page.locator("[data-drawer-open] aside")).toHaveCount(0);
});

test("opens slide-over discussion drawer without scrolling on card or comment tray activation", async ({
  page,
}, info) => {
  const secondThread = Promise.withResolvers<void>();
  await page.route("**/candidate-2/comments", async (route) => {
    await secondThread.promise;
    await route.fulfill({ json: [] });
  });
  await page.goto("/workbench-compact?locale=en");
  const first = page.getByRole("article", { name: "BID 5722291" });
  const second = page.getByRole("article", { name: "BID 5722292" });
  const drawer = page.getByRole("complementary", { name: "Comments (0)" });
  await expect(drawer).toHaveCount(0);

  const stamp = second.locator("time");
  await stamp.scrollIntoViewIfNeeded();
  const originalScroll = await page.evaluate(() => window.scrollY);
  if (info.project.name === "mobile") await stamp.tap();
  else await stamp.click();
  await expect(drawer.getByText("BID 5722292", { exact: true })).toBeVisible();
  try {
    await expect(drawer.locator('[aria-busy="true"]')).toHaveCount(1);
    await expect(drawer.getByText("Loading…", { exact: true })).toHaveCount(0);
    await expect(drawer.getByText("No comments yet.")).toHaveCount(0);
  } finally {
    secondThread.resolve();
  }
  await expect(drawer.getByText("No comments yet.")).toBeVisible();
  await expect(
    second.getByRole("button", { name: "Comments (0)" }),
  ).toHaveAttribute("aria-pressed", "true");
  const scrollAfterSelection = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        requestAnimationFrame(() =>
          requestAnimationFrame(() => resolve(window.scrollY)),
        );
      }),
  );
  expect(scrollAfterSelection).toBe(originalScroll);

  await page.keyboard.press("Escape");
  await expect(drawer).toHaveCount(0);

  await first.getByRole("button", { name: "Edit tags", exact: true }).click();
  await expect(
    page.getByRole("dialog", { name: "Edit skillset tags" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  const comments = first.getByRole("button", { name: "Comments (0)" });
  if (info.project.name === "mobile") await comments.tap();
  else await comments.press("Enter");
  await expect(drawer.getByText("BID 5722291", { exact: true })).toBeVisible();
});

test("adds candidates in one submit, keeps invalid rows and excludes exhibition from import", async ({
  page,
}, info) => {
  const lookup = Promise.withResolvers<void>();
  const writes: unknown[] = [];
  await page.route(
    "**/api/admin/tournaments/synthetic/mappool-workbench",
    async (route) => {
      const request = route.request();
      if (request.method() === "GET") {
        await route.fulfill({ json: { rounds: [], candidates: [] } });
        return;
      }
      const input = request.postDataJSON();
      writes.push(input);
      if (input.action === "preview") {
        await lookup.promise;
        await route.fulfill({
          json: {
            rows: [
              {
                line: 1,
                input: "75",
                status: "ready",
                snapshot: { beatmapId: 75, fingerprint: "saved" },
              },
              { line: 2, input: "invalid", status: "invalid" },
              { line: 3, input: "5722291", status: "duplicate" },
            ],
          },
        });
      } else {
        await route.fulfill({ json: { added: 1, skipped: 0 } });
      }
    },
  );
  await page.goto("/workbench-compact?locale=en&exhibitionRound");
  const importer = page.getByRole("region", { name: /Add candidate maps/ });
  const importMod = importer.getByRole("combobox", { name: "Import category" });
  await expect(importMod).toHaveValue("unassigned");
  await importMod.selectOption("HR");
  await expect(page.getByRole("tab", { name: /All mods/ })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  const rounds = importer.getByRole("group", {
    name: "Intended rounds (multiple)",
  });
  await expect(
    rounds.getByRole("checkbox", { name: /Exhibition/ }),
  ).toHaveCount(0);
  await rounds.getByRole("checkbox", { name: /Grand Final/ }).check();
  const input = importer.getByRole("textbox", {
    name: "Beatmap IDs or difficulty URLs",
  });
  await expect(input).toHaveAccessibleDescription(
    /One BID or official difficulty URL per line/,
  );
  const inputBox = (await input.boundingBox())!;
  const roundsBox = (await rounds.boundingBox())!;
  if (info.project.name === "mobile") {
    expect(roundsBox.y).toBeGreaterThan(inputBox.y + inputBox.height);
  } else {
    expect(Math.abs(roundsBox.y - inputBox.y)).toBeLessThan(1);
    expect(Math.abs(roundsBox.height - inputBox.height)).toBeLessThan(1);
  }
  const submit = importer.getByRole("button", {
    name: "Add candidate maps",
    exact: true,
  });
  await input.fill("75\ninvalid\n5722291");
  await submit.click();
  try {
    await expect(submit).toBeDisabled();
    await expect(
      importer.getByText("Candidate preview", { exact: true }),
    ).toHaveCount(0);
  } finally {
    lookup.resolve();
  }
  await expect(
    page.getByText("Added 1 maps; skipped 1 existing maps."),
  ).toBeVisible();
  await expect(importer.getByText(/Row 2 · Invalid BID/)).toBeVisible();
  await expect(input).toHaveValue("invalid");
  expect(writes).toEqual([
    { action: "preview", category: "HR", text: "75\ninvalid\n5722291" },
    {
      action: "add",
      category: "HR",
      roundIds: ["round"],
      rows: [{ beatmapId: 75, fingerprint: "saved" }],
    },
  ]);
});

test("keeps search and filters on one desktop row and wraps them on mobile", async ({
  page,
}, info) => {
  await page.goto("/workbench-compact?locale=en");
  const filter = page.getByRole("region", { name: "Filter and sort" });
  const yPositions = await filter
    .getByRole("combobox")
    .evaluateAll((selects) =>
      selects.map((select) => select.getBoundingClientRect().top),
    );
  expect(yPositions).toHaveLength(4);
  expect(new Set(yPositions).size).toBe(info.project.name === "mobile" ? 2 : 1);
  const search = filter.getByRole("searchbox");
  const searchY = (await search.boundingBox())!.y;
  if (info.project.name === "mobile")
    expect(searchY).toBeLessThan(yPositions[0]);
  else expect(searchY).toBe(yPositions[0]);
  const filterBounds = (await filter.boundingBox())!;
  const tabs = page.getByRole("tablist", { name: "Mod category" });
  expect((await tabs.boundingBox())!.y).toBeGreaterThanOrEqual(
    filterBounds.y + filterBounds.height,
  );
  await search.fill("5722292");
  await expect(page.getByRole("article", { name: /^BID / })).toHaveCount(1);
  await expect(
    page.getByRole("article", { name: "BID 5722292" }),
  ).toBeVisible();
});

test.describe("device time zone", () => {
  test.use({ timezoneId: "Asia/Taipei" });

  test("shows candidate and discussion timestamps in local time", async ({
    page,
  }) => {
    await page.route("**/api/**/comments", (route) =>
      route.fulfill({
        json: [
          {
            id: "local-time-comment",
            authorId: 1,
            authorName: "Test",
            body: "Local time sample",
            version: "1",
            createdAt: "2026-01-01T19:15:00.000Z",
          },
        ],
      }),
    );
    await page.goto("/workbench-compact?locale=en");
    const candidateTime = page
      .getByRole("article", { name: "BID 5722291" })
      .locator("time");
    await expect(candidateTime).toHaveAttribute(
      "datetime",
      "2025-12-31T10:25:00.000Z",
    );
    await expect(candidateTime).toHaveText(/6:25\sPM UTC\+8/);

    await page
      .getByRole("article", { name: "BID 5722291" })
      .getByRole("button", { name: "Comments (0)", exact: true })
      .click();
    const commentTime = page
      .getByRole("complementary", { name: "Comments (1)" })
      .locator("time");
    await expect(commentTime).toHaveAttribute(
      "datetime",
      "2026-01-01T19:15:00.000Z",
    );
    await expect(commentTime).toHaveText(/Jan 2, 2026.*3:15\sAM UTC\+8/);
  });
});

test("keeps long candidate titles on one scrollable line and separates uploader and time", async ({
  page,
}) => {
  await page.goto("/workbench-compact?locale=en&narrow");
  const row = page.getByRole("article", { name: "BID 5722291" });
  const title = row.getByRole("link", {
    name: /^Crywolf – Decensus.*Super Creek$/,
  });
  await expect(title).toBeVisible();
  const titleLayout = await title.evaluate((element) => ({
    nowrap: getComputedStyle(element).whiteSpace === "nowrap",
    overflows: element.scrollWidth > element.clientWidth,
  }));
  expect(titleLayout).toEqual({ nowrap: true, overflows: true });
  if (await page.evaluate(() => matchMedia("(hover: hover)").matches)) {
    await title.hover();
    await expect
      .poll(() =>
        title
          .locator(":scope > span")
          .evaluate(
            (track) =>
              new DOMMatrixReadOnly(getComputedStyle(track).transform).m41,
          ),
      )
      .toBeLessThan(-2);
  } else {
    expect(
      await title.evaluate((element) => {
        element.scrollLeft = element.scrollWidth;
        return element.scrollLeft;
      }),
    ).toBeGreaterThan(0);
  }
  const uploader = row.getByRole("link", {
    name: "Synthetic Pooler With A Long Name",
  });
  const stamp = row.locator("time");
  expect((await stamp.boundingBox())!.y).toBeGreaterThan(
    (await uploader.boundingBox())!.y,
  );
});

test("expands and collapses skillset tags for only the selected row in read-only view", async ({
  page,
}) => {
  await page.goto("/workbench-compact?locale=en&extraSkillsets&readOnly");
  const row = page.getByRole("article", { name: "BID 5722291" });
  const other = page.getByRole("article", { name: "BID 5722292" });
  const extraTag = row.getByText("Stamina", { exact: true });
  const expand = row.getByRole("button", { name: "Expand skillset tags" });
  await expect(expand).toHaveText("+1");
  await expect(extraTag).toHaveCount(0);
  await expand.click();
  const collapse = row.getByRole("button", { name: "Collapse skillset tags" });
  await expect(collapse).toHaveAttribute("aria-expanded", "true");
  await expect(extraTag).toBeVisible();
  await expect(other.getByText("Stamina", { exact: true })).toHaveCount(0);
  await collapse.press("Enter");
  await expect(expand).toBeFocused();
  await expect(expand).toHaveAttribute("aria-expanded", "false");
  await expect(extraTag).toHaveCount(0);
});

test("restores newest-first order after refreshing and switching sort", async ({
  page,
}) => {
  const candidates = [
    { beatmapId: 203, createdAt: "2026-01-01T10:00:00Z", stars: 4 },
    { beatmapId: 101, createdAt: "2026-01-01T11:00:00Z", stars: 6 },
    { beatmapId: 202, createdAt: "2026-01-02T09:00:00Z", stars: 5 },
  ].map(({ beatmapId, createdAt, stars }) => ({
    id: `candidate-${beatmapId}`,
    beatmapId,
    createdAt,
    metadataFetchedAt: createdAt,
    category: "unassigned",
    authorId: 1,
    authorName: "Synthetic Pooler",
    roundIds: [],
    skillsetTags: [],
    skillsetVersion: 1,
    commentCount: 0,
    metadata: {
      setId: beatmapId,
      title: `Song ${beatmapId}`,
      artist: "Test",
      mapper: "Test",
      difficulty: "Hard",
      stars,
      bpm: 150,
      duration: 90,
    },
  }));
  await page.route(
    "**/api/admin/tournaments/synthetic/mappool-workbench",
    (route) =>
      route.fulfill({
        json: {
          archived: false,
          asOf: "2026-01-03T00:00:00Z",
          rounds: [],
          candidates,
        },
      }),
  );
  await page.goto("/workbench-compact?locale=en");
  await page.getByRole("button", { name: "Refresh list" }).click();
  const cards = page.getByRole("article", { name: /^BID / });
  await expect(cards).toHaveCount(3);
  const order = () =>
    cards.evaluateAll((rows) =>
      rows.map((row) => row.getAttribute("aria-label")),
    );
  const sort = page.getByRole("combobox", { name: "Sort candidates" });
  await expect(sort).toHaveValue("recent");
  await expect.poll(order).toEqual(["BID 202", "BID 101", "BID 203"]);
  await sort.selectOption("sr_asc");
  await expect.poll(order).toEqual(["BID 203", "BID 202", "BID 101"]);
  await sort.selectOption("recent");
  await expect.poll(order).toEqual(["BID 202", "BID 101", "BID 203"]);
});

test("looks up a deduplicated history batch from the importer and confirms candidate deletion", async ({
  page,
}) => {
  const writes: unknown[] = [];
  const reads: string[] = [];
  await page.route(
    "**/api/admin/tournaments/synthetic/mappool-workbench*",
    async (route) => {
      const request = route.request();
      if (request.method() === "POST") {
        writes.push(request.postDataJSON());
        await route.fulfill({ json: { added: 0, skipped: 0 } });
        return;
      }
      const bid = new URL(request.url()).searchParams.get("beatmap");
      expect(["75", "456"]).toContain(bid);
      reads.push(bid!);
      await route.fulfill({ json: { beatmapId: Number(bid), matches: [] } });
    },
  );
  await page.goto("/workbench-compact?locale=en");
  const importer = page.getByRole("region", { name: /Add candidate maps/ });
  const input = importer.getByRole("textbox", {
    name: "Beatmap IDs or difficulty URLs",
  });
  const batch =
    "75\nhttps://osu.ppy.sh/beatmaps/456\nhttps://osu.ppy.sh/beatmaps/75\ninvalid";
  await input.fill(batch);
  await importer.getByRole("button", { name: "Check history" }).click();
  const history = page.getByRole("dialog", {
    name: "Historical mappool usage",
  });
  await expect(history.getByRole("heading", { name: "BID 75" })).toBeVisible();
  await expect(history.getByRole("heading", { name: "BID 456" })).toBeVisible();
  await expect(history.getByText("No historical records found.")).toHaveCount(
    2,
  );
  await expect(history.getByText("Invalid BID", { exact: true })).toBeVisible();
  await history.getByRole("button", { name: "Close" }).click();
  await expect(input).toHaveValue(batch);
  expect(reads.sort()).toEqual(["456", "75"]);
  expect(writes).toEqual([]);

  const candidate = page.getByRole("article", { name: "BID 5722291" });
  await candidate.getByRole("button", { name: "Delete candidate" }).click();
  const confirmation = page.getByRole("dialog", { name: "Delete candidate" });
  await confirmation.getByRole("button", { name: "Cancel" }).click();
  await expect(candidate).toBeVisible();
  expect(writes).toEqual([]);
  await candidate.getByRole("button", { name: "Delete candidate" }).click();
  await confirmation
    .getByRole("button", { name: "Delete candidate", exact: true })
    .click();
  await expect(candidate).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Refresh list" }),
  ).toBeFocused();
  expect(writes).toEqual([
    {
      action: "delete",
      candidateId: "candidate-1",
      confirmed: true,
      expectedCategory: "unassigned",
      expectedCommentCount: 0,
    },
  ]);
});

test("skillset dialog keeps drafts local and submits a versioned multi-selection", async ({
  page,
}) => {
  const writes: Record<string, unknown>[] = [];
  await page.route(
    "**/api/admin/tournaments/synthetic/mappool-workbench",
    async (route) => {
      writes.push(route.request().postDataJSON());
      await route.fulfill({
        status: 400,
        json: { error: "Enter a valid selection workbench change." },
      });
    },
  );
  await page.goto("/workbench-compact?locale=en");
  const row = page.getByRole("article", { name: "BID 5722291", exact: true });
  const edit = row.getByRole("button", { name: "Edit tags", exact: true });
  await edit.click();
  const dialog = page.getByRole("dialog", {
    name: "Edit skillset tags",
    exact: true,
  });
  await expect(dialog.getByRole("button", { pressed: true })).toHaveCount(2);
  await dialog.getByRole("button", { name: "Stream", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(edit).toBeFocused();
  expect(writes).toHaveLength(0);
  await edit.click();
  await expect(
    dialog.getByRole("button", { name: "Stream", exact: true }),
  ).toHaveAttribute("aria-pressed", "false");
  const clear = dialog
    .locator("footer")
    .getByRole("button", { name: "Clear selection", exact: true });
  await expect(clear).toHaveText("");
  await expect(clear).toHaveAttribute("title", "Clear selection");
  await expect(clear.locator("svg")).toHaveCount(1);
  await clear.click();
  await expect(clear).toBeDisabled();
  await expect(dialog.getByRole("button", { pressed: true })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await edit.click();
  await dialog.getByRole("button", { name: "Stream", exact: true }).click();
  await dialog.getByRole("button", { name: "Apply tags", exact: true }).click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  expect(writes).toEqual([
    {
      action: "skillsets",
      candidateId: "candidate-1",
      tags: ["jump", "stream", "tech"],
      expectedVersion: 1,
    },
  ]);
});
for (const theme of ["light", "dark"]) {
  test(`dense workbench row, inline skillsets, and docked comments (${theme})`, async ({
    page,
  }, info) => {
    const widths =
      info.project.name === "mobile" ? [390, 320] : [1440, 1024, 768];
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/workbench-compact?theme=${theme}`);
      const listRefresh = page.getByRole("button", {
        name: "重新整理列表",
        exact: true,
      });
      await expect(listRefresh).toHaveText("");
      await expect(listRefresh).toHaveAttribute("title", "重新整理列表");
      await expect(listRefresh.locator("svg")).toHaveCount(1);

      const row = page.getByRole("article", {
        name: "BID 5722291",
        exact: true,
      });
      await row.scrollIntoViewIfNeeded();
      await expect(row.locator(".map-browse-card--band")).toHaveCount(0);

      const mod = row.getByRole("combobox", {
        name: "模組類別",
        exact: true,
      });
      const bid = row.getByRole("button", {
        name: "複製圖譜 ID: 5722291",
        exact: true,
      });
      await expect(mod).toBeVisible();
      await expect(bid).toBeVisible();

      const tags = row.getByRole("group", {
        name: "Skillset Tags",
        exact: true,
      });
      await expect(tags).toBeVisible();
      await expect(
        tags.getByRole("button", { name: "編輯標籤" }),
      ).toBeVisible();

      const trayMore = row.getByRole("button", {
        name: "評論（0）",
        exact: true,
      });
      await expect(trayMore).toBeVisible();
      await expect(
        row.getByRole("button", { name: "新增評論", exact: true }),
      ).toBeVisible();

      const rowBox = (await row.boundingBox())!;
      expect(rowBox.height).toBeLessThan(width <= 900 ? 320 : 180);

      await trayMore.click();
      const discussion = page.locator("aside[aria-label='評論（0）']");
      await expect(discussion).toBeVisible();
      await expect(
        discussion.getByText("尚無評論。", { exact: true }),
      ).toBeVisible();

      const composer = discussion.getByRole("textbox", {
        name: "你的評論",
        exact: true,
      });
      await expect(composer).toBeVisible();
      await composer.fill("Synthetic unsaved comment");
      await expect(
        discussion.getByRole("button", { name: "發表評論", exact: true }),
      ).toBeEnabled();
      await page.keyboard.press("Escape");
      await expect(discussion).toHaveCount(0);

      const rounds = row.getByRole("button", { name: /^指定輪次:/ });
      const promotion = row.getByRole("button", {
        name: "加入正式圖池",
        exact: true,
      });
      await expect(rounds).toBeVisible();
      await expect(promotion).toBeVisible();

      const height = (await row.boundingBox())!.height;
      await rounds.click();
      const popup = page.locator("[popover]:popover-open");
      await expect(popup).toBeVisible();
      expect((await row.boundingBox())!.height).toBe(height);
      await page.keyboard.press("Escape");
      await expect(rounds).toBeFocused();
      await promotion.click();
      await expect(popup).toBeVisible();
      await expect(popup.getByRole("combobox").first()).toBeVisible();
      expect((await row.boundingBox())!.height).toBe(height);
      await page.keyboard.press("Escape");
      await expect(promotion).toBeFocused();
      await trayMore.click();
      await expect(
        page
          .locator("aside[aria-label='評論（0）']")
          .getByRole("textbox", { name: "你的評論", exact: true }),
      ).toHaveValue("Synthetic unsaved comment");
      await page.keyboard.press("Escape");
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      const violations = (
        await new AxeBuilder({ page })
          .include('article[aria-label="BID 5722291"]')
          .analyze()
      ).violations;
      expect(violations).toEqual([]);
      await row.screenshot({
        path: info.outputPath(`workbench-${theme}-${width}.png`),
      });
    }
  });
}

test("populated comments scroll in slide-over drawer and #bid opens floating preview card", async ({
  page,
}) => {
  let count = 8;
  await page.route("**/api/**/comments", (route) =>
    route.fulfill({
      json: Array.from({ length: count }, (_, index) => ({
        id: `comment-${index}`,
        authorId: 1,
        authorName: "Synthetic Pooler",
        body:
          index === 0
            ? "Compare this with #5722291 before finalizing."
            : "Synthetic feedback with a long phrase. ".repeat(5),
        version: "1",
        createdAt: "2026-01-01T00:00:00.000Z",
      })),
    }),
  );
  await page.goto("/workbench-compact?locale=en");
  await page
    .getByRole("article", { name: "BID 5722291", exact: true })
    .getByRole("button", { name: "Comments (0)", exact: true })
    .click();
  const discussion = page.locator("aside[aria-label='Comments (8)']");
  await expect(discussion).toBeVisible();
  const comments = discussion.getByRole("list", {
    name: "Comments (8)",
    exact: true,
  });
  await expect(comments.getByRole("listitem")).toHaveCount(8);

  // Clicking #5722291 opens the floating beatmap preview card
  await comments.getByRole("button", { name: "#5722291", exact: true }).click();
  const previewCard = page.getByRole("dialog", {
    name: "Beatmap preview #5722291",
    exact: true,
  });
  await expect(previewCard).toBeVisible();
  await expect(previewCard).toContainText("In workbench");
  await page.keyboard.press("Escape");
  await expect(previewCard).toHaveCount(0);

  const composer = discussion.getByRole("textbox", {
    name: "Your comment",
    exact: true,
  });
  await composer.fill("Preserved comment draft");
  const first = comments.getByRole("listitem").first();
  for (const name of ["Edit", "Delete"]) {
    const action = first.getByRole("button", { name, exact: true });
    await expect(action).toHaveText("");
    await expect(action).toHaveAttribute("title", name);
    await expect(action.locator("svg")).toHaveCount(1);
  }
  await first.getByRole("button", { name: "Edit", exact: true }).click();
  await first
    .getByRole("textbox", { name: "Edit comment", exact: true })
    .fill("Unsaved edit");
  await first.getByRole("button", { name: "Cancel", exact: true }).click();
  await first.getByRole("button", { name: "Delete", exact: true }).click();
  await first
    .getByRole("group", { name: "Delete this comment?", exact: true })
    .getByRole("button", { name: "Cancel", exact: true })
    .click();
  await expect(composer).toHaveValue("Preserved comment draft");
  await expect(
    discussion.getByRole("button", { name: "Post comment", exact: true }),
  ).toBeEnabled();
  await expect(
    first.getByRole("button", { name: "Delete", exact: true }),
  ).toBeFocused();
  count = 1;
  await discussion
    .getByRole("button", { name: "Refresh comments", exact: true })
    .click();
  const single = page.locator("aside[aria-label='Comments (1)']");
  await expect(single).toBeVisible();
  await expect(
    single.getByRole("textbox", { name: "Your comment", exact: true }),
  ).toHaveValue("Preserved comment draft");
});
