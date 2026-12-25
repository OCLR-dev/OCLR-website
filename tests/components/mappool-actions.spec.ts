import { test, expect } from "@playwright/test";
import { NARROW_VIEWPORTS } from "./narrow-width";

test.beforeEach(async ({ page }) => {
  await page.route("**/api/**/replays", (route) => route.fulfill({ json: [] }));
  await page.route("**/api/osu-images/{cover,list}/*", (route) =>
    route.abort(),
  );
});

test("keeps the same staff discussion available in draft and published pools", async ({
  page,
  isMobile,
}) => {
  const comment = {
    id: "shared-comment",
    authorId: 1100,
    authorName: "Synthetic tester",
    body: "From the workbench #101",
    createdAt: "2026-01-01T00:00:00Z",
    version: "1",
  };
  const comments = [comment];
  const slotComment = {
    id: "slot-comment-1",
    authorId: 1100,
    authorName: "Synthetic pooler",
    body: "Keep NM1 around 6 stars",
    createdAt: "2026-01-01T00:00:00Z",
    version: "1",
  };
  const slotComments = [slotComment];
  await page.route(
    "**/mappools/entries/entry-1/beatmaps/101/comments",
    async (route) => {
      if (route.request().method() === "GET") {
        await route.fulfill({ json: comments });
      } else {
        const input = route.request().postDataJSON();
        expect(input).toMatchObject({
          action: "comment",
          body: "Reply from the draft",
        });
        comments.push({ ...comment, id: "draft-reply", body: input.body });
        await route.fulfill({ json: { added: 1, skipped: 0 } });
      }
    },
  );
  await page.route(
    "**/mappools/pools/pool/slots/NM/1/comments",
    async (route) => {
      if (route.request().method() === "GET") {
        await route.fulfill({ json: slotComments });
      } else {
        const input = route.request().postDataJSON();
        expect(input).toMatchObject({
          action: "comment",
          body: "Slot follow-up",
        });
        slotComments.push({
          ...slotComment,
          id: "slot-reply",
          body: input.body,
        });
        await route.fulfill({ json: { added: 1, skipped: 0 } });
      }
    },
  );
  await page.goto(
    `/mappool-actions?discussion&manage&theme=${isMobile ? "dark" : "light"}`,
  );
  const firstRow = page.locator('[data-map-entry="entry-1"]');
  const slotTrigger = firstRow.getByRole("button", {
    name: "Slot comments (1)",
    exact: true,
  });
  const trigger = firstRow.getByRole("button", {
    name: "Map comments (1)",
    exact: true,
  });
  await expect(slotTrigger).toBeVisible();
  await expect(trigger).toBeVisible();
  await expect(
    firstRow.getByRole("button", { name: "Add slot comment", exact: true }),
  ).toBeVisible();
  await expect(
    firstRow.getByRole("button", { name: "Add map comment", exact: true }),
  ).toBeVisible();
  const panel = page.getByRole("complementary", { name: /comments/i });
  const edit = firstRow.getByRole("button", { name: "Edit or replace NM1" });
  await edit.click();
  await expect(panel).toHaveCount(0);
  await edit.click();
  const cover = firstRow.locator(".beatmap-cover");
  await cover.scrollIntoViewIfNeeded();
  if (isMobile) {
    const scroll = await page.evaluate(() => window.scrollY);
    await cover.tap();
    expect(await panel.count()).toBe(0);
    expect(await page.evaluate(() => window.scrollY)).toBe(scroll);
    await cover.tap();
  } else {
    await cover.click();
  }
  await expect(panel.getByText("Keep NM1 around 6 stars")).toBeVisible();
  await panel
    .getByRole("textbox", { name: "Your comment" })
    .fill("Slot follow-up");
  await panel
    .getByRole("button", { name: "Post comment", exact: true })
    .click();
  await expect(panel.getByText("Slot follow-up")).toBeVisible();
  await panel.getByRole("tab", { name: /Map comments/ }).click();
  await expect(
    panel.getByText("From the workbench", { exact: false }),
  ).toBeVisible();
  await panel.getByRole("button", { name: "#101", exact: true }).click();
  await expect(
    page.getByRole("dialog", { name: "Beatmap preview #101" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await panel
    .getByRole("textbox", { name: "Your comment" })
    .fill("Reply from the draft");
  await panel
    .getByRole("button", { name: "Post comment", exact: true })
    .click();
  await expect(panel.getByText("Reply from the draft")).toBeVisible();
  await panel.getByRole("button", { name: "Hide comments" }).click();
  const updatedSlotTrigger = firstRow.getByRole("button", {
    name: "Slot comments (2)",
    exact: true,
  });
  await expect(updatedSlotTrigger).toBeFocused();
  await expect(
    firstRow.getByRole("button", { name: "Map comments (2)", exact: true }),
  ).toBeVisible();
  await updatedSlotTrigger.press("Enter");
  await expect(panel).toBeVisible();
  const mapLink = firstRow.getByRole("link", { name: /Synthetic map 1/ });
  await expect(mapLink).toHaveAttribute(
    "href",
    "https://osu.ppy.sh/beatmaps/101",
  );
  await expect(mapLink).toHaveAttribute("target", "_blank");
  await page.goto("/mappool-actions?discussion&published");
  await expect(firstRow.locator(".mappool-media-tray-card")).toHaveCount(0);
  await firstRow
    .getByRole("button", { name: "Map comments (1)", exact: true })
    .click();
  await expect(panel.getByText("Reply from the draft")).toBeVisible();
  await expect(
    panel.getByRole("textbox", { name: "Your comment" }),
  ).toBeVisible();

  await page.goto("/mappool-actions?discussion&published&readonly");
  await firstRow
    .getByRole("button", { name: "Map comments (1)", exact: true })
    .click();
  await expect(panel.getByText("Reply from the draft")).toBeVisible();
  await expect(
    panel.getByRole("textbox", { name: "Your comment" }),
  ).toHaveCount(0);
});

test("keeps the current Mod identifiable and the map actions within their row", async ({
  page,
  isMobile,
}) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 820 });
  await page.goto(
    `/mappool-actions?published&discussion&playback&manage&theme=${isMobile ? "dark" : "light"}`,
  );
  const mods = page.getByRole("tablist", { name: "Mod categories" });
  const selected = mods.getByRole("tab", { name: "All mods (2)", exact: true });
  await expect(page.getByRole("heading", { name: "NM No Mod" })).toHaveCount(0);
  await expect(selected).toHaveCSS("border-radius", "0px");
  const ink = await selected.evaluate(
    (element) => getComputedStyle(element).color,
  );
  await expect(selected).toHaveCSS("border-bottom-color", ink);
  expect(
    await mods
      .getByRole("tab", { name: "HD (0)", exact: true })
      .evaluate((element) => getComputedStyle(element).color),
  ).not.toBe(ink);
  const entry = page.locator("[data-map-entry]").first();
  const layout = await entry.evaluate((element) => {
    const card = element.getBoundingClientRect();
    const main = element
      .querySelector(".mappool-slot-main")!
      .getBoundingClientRect();
    const tray = element
      .querySelector(".mappool-slot-tray")!
      .getBoundingClientRect();
    const actions = element
      .querySelector(".mappool-replays")!
      .getBoundingClientRect();
    return {
      fits: actions.left >= card.left && actions.right <= card.right,
      trayAlongside: tray.left >= main.right - 1,
    };
  });
  expect(layout).toEqual({ fits: true, trayAlongside: !isMobile });
  const add = page.getByRole("button", {
    name: "Add a NM beatmap",
    exact: true,
  });
  await add.click();
  const form = page.getByRole("region", { name: "Add beatmap", exact: true });
  await expect(form).toBeVisible();
  expect((await form.boundingBox())!.y).toBeLessThan(
    (await entry.boundingBox())!.y,
  );
  await form.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(add).toBeFocused();
});

test("opens a pool and Mod permalink across stages and restores it through history", async ({
  page,
}) => {
  await page.goto("/mappool-actions?anchors#pool-knockout/HR");
  const pool = page.getByRole("region", { name: "Selected mappool" });
  const mods = page.getByRole("tablist", { name: "Mod categories" });
  await expect(pool).toHaveAttribute("id", "pool-knockout");
  await expect(
    page.getByRole("tab", { name: "Knockout Stage" }),
  ).toHaveAttribute("aria-selected", "true");
  await expect(mods.getByRole("tab", { name: "HR (0)" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(mods).toBeInViewport();
  await expect(
    page.getByRole("link", { name: "HR permalink" }),
  ).toHaveAttribute("href", "#pool-knockout/HR");

  await pool.getByRole("link", { name: "Mappool permalink" }).click();
  await expect(page).toHaveURL(/#pool-knockout$/);
  await expect(mods.getByRole("tab", { name: "All mods (0)" })).toHaveAttribute(
    "aria-selected",
    "true",
  );

  await page.getByRole("tab", { name: "Group Stage" }).click();
  await expect(page).toHaveURL(/#pool-pool$/);
  await expect(pool).toHaveAttribute("id", "pool-pool");
  await expect(mods.getByRole("tab", { name: "All mods (2)" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await mods.getByRole("tab", { name: "DT (0)" }).click();
  await expect(page).toHaveURL(/#pool-pool\/DT$/);
  await page.goBack();
  await page.goBack();
  await page.goBack();
  await expect(pool).toHaveAttribute("id", "pool-knockout");
  await expect(mods.getByRole("tab", { name: "HR (0)" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
});

test("Mod row actions follow the selected category and restore its draft order", async ({
  page,
  isMobile,
}) => {
  await page.goto("/mappool-actions");
  const bar = page.locator(".mappool-mod-bar");
  const tabs = bar.getByRole("tablist");
  await tabs.getByRole("tab", { name: "NM (2)" }).click();
  const save = bar.getByRole("button", { name: "Save order", exact: true });
  const reset = bar.getByRole("button", { name: "Reset order", exact: true });
  await expect(save).toBeDisabled();
  if (!isMobile) {
    const strip = (await tabs.boundingBox())!;
    const button = (await save.boundingBox())!;
    expect(button.x).toBeGreaterThanOrEqual(strip.x + strip.width);
    expect(button.y).toBeLessThan(strip.y + strip.height);
    expect(button.y + button.height).toBeGreaterThan(strip.y);
  }
  const handle = page.locator(".mappool-drag-handle").first();
  await handle.press("End");
  await expect(save).toBeEnabled();
  await tabs.getByRole("tab", { name: "HD (0)" }).click();
  await expect(save).toHaveCount(0);
  await tabs.getByRole("tab", { name: "NM (2)" }).click();
  await expect(reset).toBeEnabled();
  await reset.click();
  await expect(save).toBeDisabled();
  await expect(page.locator("[data-map-entry]").first()).toHaveAttribute(
    "data-map-entry",
    "entry-1",
  );
  const firstMap = page.locator('[data-map-entry="entry-1"]');
  await expect(firstMap.getByRole("combobox")).toHaveCount(0);
  await expect(firstMap.locator(".mappool-slot-badge")).toHaveText("NM1");
  await firstMap.locator(".mappool-drag-handle").press("ArrowDown");
  await expect(firstMap.locator(".mappool-slot-badge")).toHaveText("NM2");
});

test("two fingers on separate handles leave the first finger in control", async ({
  page,
  context,
}) => {
  const session = await context.newCDPSession(page);
  await session.send("Emulation.setTouchEmulationEnabled", {
    enabled: true,
    maxTouchPoints: 2,
  });
  await page.goto("/mappool-actions");
  const handles = page.locator(".mappool-drag-handle");
  await expect(handles).toHaveCount(2);
  const [first, second] = await handles.evaluateAll(([a, b]) => {
    const center = (el: Element) => {
      const rect = el.getBoundingClientRect();
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    };
    window.scrollBy(0, (center(a).y + center(b).y - window.innerHeight) / 2);
    return [a, b].map((el, index) => ({ ...center(el), id: index + 1 }));
  });
  const touch = (
    type: "touchStart" | "touchMove" | "touchEnd",
    touchPoints: (typeof first)[],
  ) => session.send("Input.dispatchTouchEvent", { type, touchPoints });
  const order = page.locator("[data-map-entry]").first();
  const save = page.getByRole("button", { name: "Save order", exact: true });

  await touch("touchStart", [first]);
  await touch("touchStart", [first, second]);
  await touch("touchEnd", [first]);
  await touch("touchEnd", []);
  await expect(order).toHaveAttribute("data-map-entry", "entry-1");
  await expect(save).toBeDisabled();

  // Releasing the extra finger also leaves the original drag usable.
  await touch("touchStart", [second]);
  await touch("touchStart", [second, first]);
  await touch("touchEnd", [first]);
  await touch("touchMove", [{ ...first, id: second.id }]);
  await touch("touchEnd", []);
  await expect(order).toHaveAttribute("data-map-entry", "entry-2");
  await expect(save).toBeEnabled();
});

const locale = "en";

const theme = "light";

test(`four compact actions share one row (${locale}, ${theme})`, async ({
  page,
}, info) => {
  if (info.project.name === "mobile")
    await page.setViewportSize({ width: 320, height: 844 });
  await page.goto(`/mappool-actions?locale=${locale}&theme=${theme}`);
  const actions = page
    .locator(".mappool-entry-action-row")
    .first()
    .getByRole("button");
  await expect(actions).toHaveCount(4);
  const boxes = [];
  for (const button of await actions.all()) {
    await expect(button).toHaveAccessibleName(/\S/);
    expect(await button.getAttribute("title")).toBe(
      await button.getAttribute("aria-label"),
    );
    await expect(button.locator("svg")).toHaveCount(1);
    await expect(button).toHaveText("");
    const box = (await button.boundingBox())!;
    const expectedSize = info.project.name === "mobile" ? 44 : 26;
    expect(box.width).toBe(expectedSize);
    expect(box.height).toBe(expectedSize);
    boxes.push(box);
  }
  expect(new Set(boxes.map((box) => box.y)).size).toBe(1);
  expect(boxes[3].x + boxes[3].width).toBeLessThanOrEqual(
    page.viewportSize()!.width,
  );
  await page.screenshot({
    path: info.outputPath(`mappool-actions-${locale}-${theme}.png`),
    fullPage: true,
  });
});

test("icons retain editing, refresh and confirmed removal", async ({
  page,
}) => {
  const writes: Record<string, unknown>[] = [];
  await page.route(
    "**/api/admin/tournaments/synthetic/mappools",
    async (route) => {
      writes.push(route.request().postDataJSON());
      await route.fulfill({ json: {} });
    },
  );
  await page.goto("/mappool-actions");
  const edit = page.getByRole("button", {
    name: "Edit or replace NM1",
    exact: true,
  });
  await edit.focus();
  await page.keyboard.press("Enter");
  const editor = page.getByRole("region", {
    name: "Edit or replace NM1",
    exact: true,
  });
  await expect(editor).toBeVisible();
  await editor.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(edit).toBeFocused();
  await page
    .getByRole("button", { name: "Refresh NM1 metadata", exact: true })
    .click();
  await expect.poll(() => writes.length).toBe(1);
  expect(writes[0]).toMatchObject({
    action: "entry_refresh",
    entryId: "entry-1",
    expectedVersion: 7,
  });
  await page.getByRole("button", { name: "Remove NM1", exact: true }).click();
  const confirm = page.getByRole("dialog", { name: "Remove NM1", exact: true });
  await expect(confirm).toBeVisible();
  expect(writes).toHaveLength(1);
  await confirm.getByRole("button", { name: "Cancel", exact: true }).click();
  expect(writes).toHaveLength(1);
  await page.getByRole("button", { name: "Remove NM1", exact: true }).click();
  await confirm.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect.poll(() => writes.length).toBe(2);
  expect(writes[1]).toMatchObject({
    action: "entry_remove",
    entryId: "entry-1",
    expectedVersion: 7,
    confirmed: true,
  });
});

test("sorting disables edits and leaves replays accessible", async ({
  page,
}) => {
  await page.goto("/mappool-actions");
  await page
    .getByRole("button", { name: "Edit or replace NM1", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Move NM1", exact: true })
    .press("ArrowDown");
  const entry = page.locator('[data-map-entry="entry-1"]');
  for (const button of await entry
    .locator(".mappool-entry-actions")
    .getByRole("button")
    .all()) {
    await expect(button).toBeDisabled();
  }
  await expect(
    entry
      .getByRole("region", { name: "Edit or replace NM1", exact: true })
      .getByRole("button", { name: "Cancel", exact: true }),
  ).toBeDisabled();
  const replay = entry.getByRole("button", { name: /^Replays/ });
  await expect(replay).toBeEnabled();
  await replay.click();
  await expect(
    entry.getByRole("dialog", { name: "Replays for NM1", exact: true }),
  ).toBeVisible();
  await expect(replay).toHaveAccessibleName("Replays");
});

test("saves a promoted backup as a replacement in its own slot", async ({ page }) => {
  const backup = {
    id: "00000000-0000-4000-8000-000000000021",
    beatmapId: 201,
    addedByName: "Synthetic Pooler",
    createdAt: "2026-01-01T00:00:00Z",
    metadata: {
      setId: 0,
      artist: "Synthetic artist",
      title: "Synthetic backup map",
      difficulty: "Extra",
      mapper: "Synthetic mapper",
      stars: 6.01,
      bpm: 185,
      duration: 295,
    },
  };
  await page.route("**/slots/NM/1/backups", (route) =>
    route.fulfill({ json: [backup] }),
  );
  await page.route("**/mappools/preview", (route) =>
    route.fulfill({
      json: {
        ...backup,
        fingerprint: "a".repeat(64),
        fetchedAt: backup.createdAt,
      },
    }),
  );
  const writes: unknown[] = [];
  await page.route("**/api/admin/tournaments/synthetic/mappools", async (route) => {
    writes.push(route.request().postDataJSON());
    await route.fulfill({ json: {} });
  });

  await page.goto("/mappool-actions?backup&discussion");
  await page.getByRole("button", { name: "Backups (1)", exact: true }).click();
  await page.getByRole("button", { name: "Use as official map", exact: true }).click();
  const editor = page.getByRole("region", { name: "Edit or replace NM1" });
  await expect(editor.getByLabel("Beatmap URL or ID")).toHaveValue("201");
  await editor.getByRole("button", { name: "Save map slot" }).click();
  await expect.poll(() => writes).toMatchObject([{
    action: "entry_save",
    entryId: "entry-1",
    category: "NM",
    position: 1,
    beatmap: "201",
    promoteBackupId: backup.id,
  }]);
});

test("editing hides preview details while retaining verified save data", async ({
  page,
}) => {
  const writes: Record<string, unknown>[] = [];
  let releaseLookup!: () => void;
  const pendingLookup = new Promise<void>((resolve) => {
    releaseLookup = resolve;
  });
  await page.route(
    "**/api/admin/tournaments/synthetic/mappools/preview",
    async (route) => {
      await pendingLookup;
      await route.fulfill({
        json: {
          beatmapId: 101,
          fingerprint: "a".repeat(64),
          fetchedAt: "2026-01-01T00:00:00Z",
          metadata: {
            setId: 0,
            artist: "Synthetic artist",
            title: "Synthetic map 1",
            difficulty: "Extra",
            mapper: "Synthetic mapper",
            stars: 6.01,
            bpm: 185,
            duration: 295,
          },
        },
      });
    },
  );
  await page.route(
    "**/api/admin/tournaments/synthetic/mappools",
    async (route) => {
      writes.push(route.request().postDataJSON());
      await route.fulfill({ json: {} });
    },
  );
  await page.goto("/mappool-actions");
  await page
    .getByRole("button", { name: "Edit or replace NM1", exact: true })
    .click();
  const editor = page.getByRole("region", {
    name: "Edit or replace NM1",
    exact: true,
  });
  const save = editor.getByRole("button", {
    name: "Save map slot",
    exact: true,
  });
  await expect(save).toBeDisabled();
  releaseLookup();
  await expect(save).toBeEnabled();
  await expect(
    editor.getByLabel("Beatmap preview", { exact: true }),
  ).toHaveCount(0);
  await expect(
    editor.getByRole("button", { name: "Refresh preview", exact: true }),
  ).toHaveCount(0);
  await save.click();
  await expect.poll(() => writes.length).toBe(1);
  expect(writes[0]).toMatchObject({
    action: "entry_save",
    entryId: "entry-1",
    expectedVersion: 7,
    expectedMetadataFingerprint: "a".repeat(64),
  });
});

for (const state of ["locked", "readonly"]) {
  test(`${state} pool retains replay access without map actions`, async ({
    page,
  }) => {
    await page.goto(`/mappool-actions?${state}=1`);
    await expect(
      page.getByRole("button", { name: "Edit or replace NM1", exact: true }),
    ).toHaveCount(0);
    await page
      .getByRole("button", { name: "Replays", exact: true })
      .first()
      .click();
    await expect(
      page.getByRole("dialog", { name: "Replays for NM1", exact: true }),
    ).toBeVisible();
    await expect(page.locator(".mappool-entry-actions")).toHaveCount(0);
  });
}

test("replay dialog keeps the map row compact and restores focus", async ({
  page,
  isMobile,
}) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("/mappool-actions?manage=1");
  const entry = page.locator('[data-map-entry="entry-1"]');
  await expect(entry.getByText(/BID 101$/)).toBeVisible();
  await expect(
    entry.getByText(
      /Official ruleset attributes.*aim difficulty 3\.152.*speed difficulty 2\.663/,
    ),
  ).toBeVisible();
  const trigger = entry.getByRole("button", { name: /^Upload replays/ });
  await expect(trigger).toHaveText("Upload replays");
  const before = (await entry.boundingBox())!;
  await trigger.click();
  const dialog = entry.getByRole("dialog", {
    name: "Replays for NM1",
    exact: true,
  });
  await expect(dialog).toBeVisible();
  expect((await entry.boundingBox())!.height).toBe(before.height);
  await expect(dialog.getByRole("note")).toHaveCount(0);
  await expect(dialog.getByLabel("Replay file", { exact: true })).toBeEnabled();
  await expect(
    dialog.getByText("No replays attached.", { exact: true }),
  ).toBeVisible();
  const box = (await dialog.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  expect(box.height).toBeLessThanOrEqual(page.viewportSize()!.height - 32);
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();
});

test("the map opens a player dialog with controls in its frame", async ({
  page,
}) => {
  const replayList = Promise.withResolvers<void>();
  await page.route("**/entries/entry-1/replays", async (route) => {
    await replayList.promise;
    await route.fulfill({
      json: [
        ["Keys", "mania"],
        ["Second", "osu"],
        ["First", "osu"],
      ].map(([name, mode]) => ({
        id: name,
        filename: `${name}.osr`,
        preferred: name === "First",
        summary: { mode, beatmapMd5: "a".repeat(32) },
      })),
    });
  });
  await page.route(/\/entries\/entry-1\/replays\/First(?:\/|$)/, (route) =>
    route.request().url().endsWith("/playback/beatmap.osz")
      ? route.fulfill({ status: 404 })
      : route.fulfill({
          contentType: "application/octet-stream",
          body: "synthetic asset",
        }),
  );
  await page.goto("/mappool-actions?playback=1");
  const unavailable = page
    .locator('[data-map-entry="entry-2"]')
    .getByRole("button", { name: "Open replay player" });
  await expect(unavailable).toBeVisible();
  await expect(unavailable).toBeDisabled();
  const entry = page.locator('[data-map-entry="entry-1"]');
  const open = entry.getByRole("button", { name: "Open replay player" });
  await expect(open).toBeEnabled();
  await open.click();

  const viewer = page.getByRole("dialog", { name: "Replay player for NM1" });
  try {
    await expect(
      viewer.getByRole("heading", { name: "Replay player for NM1" }),
    ).toBeFocused();
    await expect(page.locator("dialog:modal")).toHaveCount(1);
    await expect(viewer.getByRole("status")).toHaveCount(0);
  } finally {
    replayList.resolve();
  }
  const frame = viewer.getByRole("group", {
    name: "Replay playback for First.osr",
  });
  await expect(frame.locator("canvas")).toBeVisible();
  await expect(viewer.locator('input[type="file"]')).toHaveCount(0);
  const timeline = frame.getByRole("slider", { name: "Replay progress" });
  const volume = frame.getByRole("slider", { name: "Replay volume" });
  await expect(timeline).toBeVisible();
  await expect(timeline).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(volume).toHaveValue("50");
  await frame.getByRole("slider", { name: "Replay volume" }).press("End");
  await expect(
    frame.getByRole("slider", { name: "Replay volume" }),
  ).toHaveValue("100");

  await Promise.all([
    page.waitForRequest("**/First/playback/beatmap.osz"),
    frame.getByRole("button", { name: "Play replay" }).click(),
  ]);
  await expect(viewer.getByRole("alert")).toHaveText(
    "Could not load the beatmap package. Check the server beatmap cache for this map.",
  );

  const files = viewer.getByRole("combobox", { name: "Replay file" });
  await expect(files.getByRole("option")).toHaveText([
    "Keys.osr",
    "Second.osr",
    "First.osr",
  ]);
  await expect(files).toHaveValue("First");
  await files.selectOption("Keys");
  await expect(viewer.getByRole("status")).toHaveText(
    "Online playback supports only osu!standard. Download Keys.osr from Saved replays.",
  );
  await expect(viewer.getByRole("group")).toHaveCount(0);
  await files.selectOption("Second");
  await expect(
    viewer.getByRole("group", { name: "Replay playback for Second.osr" }),
  ).toBeVisible();
  await expect(frame).toHaveCount(0);
  const box = (await viewer.boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize()!.height);
  await page.keyboard.press("Escape");
  await expect(open).toBeFocused();
  await expect(viewer).toHaveCount(0);
  await open.click();
  await expect(viewer).toBeVisible();
  await viewer.getByRole("button", { name: "Close player" }).click();
  await expect(open).toBeFocused();
  await expect(viewer).toHaveCount(0);
});

test("saved mirror cache reports progress and lets staff replace or remove the package", async ({
  page,
}) => {
  const evaluationViolations: string[] = [];
  await page.exposeFunction("recordEvaluationViolation", (source: string) => {
    evaluationViolations.push(source);
  });
  await page.addInitScript(() => {
    const { recordEvaluationViolation } = window as typeof window & {
      recordEvaluationViolation: (source: string) => void;
    };
    document.addEventListener("securitypolicyviolation", (event) => {
      if (event.blockedURI === "eval")
        recordEvaluationViolation(`${event.sourceFile}:${event.lineNumber}`);
    });
  });
  const requests: string[] = [];
  const cached = {
    source: "mirror",
    size: 1024 ** 2,
    cachedAt: "2026-11-20T00:00:00.000Z",
  };
  let status: {
    version: number;
    mirrors: { id: string; name: string }[];
    package: typeof cached | null;
  } = {
    version: 7,
    mirrors: [{ id: "saved", name: "Saved mirror" }],
    package: null,
  };
  let completeSync: (() => void) | undefined;
  let statusReads = 0;
  await page.route("**/entries/*/beatmap-cache", async (route) => {
    const body = route.request().postData() ?? "";
    if (route.request().method() === "POST") {
      const operation = body.match(/name="action"\r\n\r\n(\w+)/)?.[1];
      requests.push(operation ?? "");
      if (operation === "sync")
        await new Promise<void>((resolve) => {
          completeSync = resolve;
        });
      status = {
        ...status,
        version: status.version + 1,
        package:
          operation === "remove"
            ? null
            : {
                ...cached,
                source: operation === "upload" ? "upload" : "mirror",
              },
      };
    } else statusReads++;
    await route.fulfill({ json: status });
  });
  const response = await page.goto("/mappool-actions?cache&manage&cached");
  const policy = response?.headers()["content-security-policy"] ?? "";
  expect(policy).toMatch(/script-src [^;]*'strict-dynamic'/);
  expect(policy).not.toContain("'unsafe-eval'");
  const entry = page.locator('[data-map-entry="entry-1"]');
  await expect(
    page.locator('[data-map-entry="entry-2"]').getByRole("button", {
      name: "Cached",
      exact: true,
    }),
  ).toBeVisible();
  const trigger = entry.locator(
    ".mappool-entry-action-row button[aria-controls$='-cache']",
  );
  await expect(trigger).toBeVisible();
  await expect(trigger).toHaveAccessibleName("Beatmap cache");
  await entry
    .getByRole("button", { name: "Upload replays", exact: true })
    .click();
  const replays = entry.getByRole("dialog", { name: "Replays for NM1" });
  await expect(replays.getByText("No replays attached.")).toBeVisible();
  await expect(replays.getByText("Server beatmap cache")).toHaveCount(0);
  expect(statusReads).toBe(0);
  await replays.getByRole("button", { name: "Close", exact: true }).click();
  await trigger.click();
  const dialog = entry.getByRole("dialog", { name: "Server beatmap cache" });
  const sources = dialog.getByRole("combobox", { name: "Beatmap mirror" });
  await sources.selectOption({ label: "osu! official download" });
  await expect(
    dialog.getByRole("link", { name: "Download on osu!" }),
  ).toHaveAttribute("href", "https://osu.ppy.sh/beatmaps/101");
  await expect(
    dialog.getByRole("button", { name: "Sync from mirror" }),
  ).toHaveCount(0);
  expect(requests).toEqual([]);
  await sources.selectOption({ label: "Saved mirror" });
  await dialog.getByRole("button", { name: "Sync from mirror" }).click();
  await expect(dialog.getByText("Syncing beatmap package…")).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Close", exact: true }),
  ).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  await expect.poll(() => !!completeSync).toBe(true);
  completeSync?.();
  await expect(dialog.getByText("Cached OSZ · 1.0 MiB")).toBeVisible();
  await expect(trigger).toHaveText("Cached");
  await dialog
    .getByLabel("Beatmap package (.osz)", { exact: true })
    .setInputFiles({
      name: "synthetic.osz",
      mimeType: "application/zip",
      buffer: Buffer.from("synthetic archive"),
    });
  await dialog.getByRole("button", { name: "Upload beatmap package" }).click();
  await expect.poll(() => requests).toEqual(["sync", "upload"]);
  await dialog.getByRole("button", { name: "Remove cached package" }).click();
  await dialog
    .getByRole("button", { name: "Remove cached package", exact: true })
    .click();
  await expect(dialog.getByText("No beatmap package cached.")).toBeVisible();
  await expect(trigger).toHaveText("Beatmap cache");
  expect(requests).toEqual(["sync", "upload", "remove"]);
  expect(evaluationViolations).toEqual([]);
  expect(
    await dialog.evaluate((element) => element.scrollWidth),
  ).toBeLessThanOrEqual(
    await dialog.evaluate((element) => element.clientWidth),
  );
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();
});

test("suggester picker inherits a matching workbench candidate", async ({
  page,
}) => {
  const writes: unknown[] = [];
  await page.route(
    "**/api/admin/tournaments/synthetic/mappools",
    async (route) => {
      writes.push(route.request().postDataJSON());
      await route.fulfill({ json: {} });
    },
  );
  await page.goto("/mappool-actions?suggesters&manage");
  const entry = page.locator('[data-map-entry="entry-1"]');
  const trigger = entry.getByRole("button", { name: "Add suggester" });
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: "Add suggester" });
  const picker = dialog.getByRole("combobox", { name: "Suggester" });
  await expect(
    picker.getByRole("option", { name: "Synthetic Mappooler" }),
  ).toHaveCount(1);
  await picker.selectOption({ label: "Synthetic Candidate Author · NM" });
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  expect(writes).toEqual([
    {
      action: "entry_suggester_set",
      confirmed: true,
      poolId: "pool",
      expectedVersion: 7,
      entryId: "entry-1",
      suggester: {
        source: "workbench",
        candidateId: "5f994ec4-06be-48ab-a56c-5f3fbb5eca0c",
      },
    },
  ]);
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();
  await trigger.click();
  await dialog.getByRole("button", { name: "Enter manually", exact: true }).click();
  await dialog.getByRole("textbox", { name: "Suggester name" }).fill("External Mapper");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  expect(writes[1]).toEqual({
    action: "entry_suggester_set",
    confirmed: true,
    poolId: "pool",
    expectedVersion: 7,
    entryId: "entry-1",
    suggester: {
      source: "manual",
      username: "External Mapper",
    },
  });
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();
});

test("orders Mod tabs and selects or clears all saved maps", async ({
  page,
}) => {
  await page.goto("/mappool-actions");
  const tabs = page.getByRole("tablist", { name: "Mod categories" });
  await expect(tabs.getByRole("tab")).toHaveText([
    "All mods (2)",
    "NM (2)",
    "HD (0)",
    "HR (0)",
    "DT (0)",
    "FM (0)",
    "TB (0)",
  ]);

  await page.getByRole("tab", { name: "Batch edit" }).click();
  const table = page.getByRole("table", { name: "Saved map selection" });
  const selectAll = page.getByRole("button", {
    name: "Select all visible maps",
  });
  const clear = page.getByRole("button", { name: "Clear selection" });
  await selectAll.click();
  await expect(table.getByRole("checkbox", { checked: true })).toHaveCount(2);
  await expect(
    page.getByText("2 maps selected", { exact: true }),
  ).toBeVisible();
  await expect(selectAll).toBeDisabled();

  await clear.click();
  await expect(table.getByRole("checkbox", { checked: true })).toHaveCount(0);
  await expect(
    page.getByText("0 maps selected", { exact: true }),
  ).toBeVisible();
  await expect(selectAll).toBeEnabled();
  await expect(clear).toBeDisabled();
});

test("bulk selection keeps checked maps and caps selection at 50", async ({
  page,
}) => {
  await page.goto("/mappool-actions?large-pool");
  await page.getByRole("tab", { name: "Batch edit" }).click();
  const table = page.getByRole("table", { name: "Saved map selection" });
  const first = table.getByRole("checkbox", {
    name: "Select NM1",
    exact: true,
  });
  const next = table.getByRole("checkbox", {
    name: "Select NM50",
    exact: true,
  });
  const last = table.getByRole("checkbox", {
    name: "Select NM51",
    exact: true,
  });
  await expect(page.getByText(/This pool has 51 maps/)).toBeVisible();
  await last.check();
  await page.getByRole("button", { name: "Select up to 50 maps" }).click();

  await expect(table.getByRole("checkbox", { checked: true })).toHaveCount(50);
  await expect(
    page.getByText("50 maps selected", { exact: true }),
  ).toBeVisible();
  await expect(last).toBeChecked();
  await expect(next).not.toBeChecked();
  await expect(next).toBeDisabled();

  await first.uncheck();
  await expect(next).toBeEnabled();
  await next.check();
  await expect(table.getByRole("checkbox", { checked: true })).toHaveCount(50);
  await expect(
    page.getByText("50 maps selected", { exact: true }),
  ).toBeVisible();
});

test("narrow admin mappool wraps slot identities to two lines instead of single-line clipping at 390px and 360px", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "Narrow-width mappool slot title clamp runs on mobile");
  for (const viewport of NARROW_VIEWPORTS) {
    await page.setViewportSize(viewport);
    await page.goto("/mappool-actions?locale=en&theme=light");
    const label = `${viewport.width}x${viewport.height}`;
    const identity = page.locator(".mappool-slot-identity").first();
    await expect(identity).toBeVisible();
    const styles = await identity.evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        whiteSpace: style.whiteSpace,
        lineClamp: style.webkitLineClamp || style.getPropertyValue("-webkit-line-clamp"),
      };
    });
    expect(styles.whiteSpace, `${label} wrapped identity`).toBe("normal");
    expect(styles.lineClamp, `${label} 2-line clamp`).toBe("2");
  }
});
