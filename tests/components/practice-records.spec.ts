import { test, expect, type Page } from "@playwright/test";
import {
  NARROW_VIEWPORTS,
  expectNoHorizontalOverflow,
  expectReadableTableHeaders,
} from "./narrow-width";

async function openEditor(page: Page, slot: string) {
  const name = `Edit practice record for ${slot}`;
  await page
    .getByRole("button", { name: `Add record · ${slot}`, exact: true })
    .click();
  return page.getByRole("dialog", { name, exact: true });
}

function inlineRecord(page: Page, slot: string) {
  return page.locator('td[data-own="true"]').filter({
    has: page.getByRole("button", {
      name: `Add record · ${slot}`,
      exact: true,
    }),
  });
}

function inlineScore(
  page: Page,
  slot: string,
  name: "Highest score" | "Average score",
) {
  return inlineRecord(page, slot).getByRole("spinbutton", {
    name,
    exact: true,
  });
}

function closeDialog(page: Page) {
  return page
    .getByRole("button", { name: "Close", exact: true })
    .press("Enter");
}

test("Team and Solo stay usable when a map has few or no submitted scores", async ({
  page,
}) => {
  const errors: Error[] = [];
  page.on("pageerror", (error) => errors.push(error));
  await page.goto("/practice-records?strict");
  const partiallyFilled = page.getByRole("rowgroup", {
    name: "Synthetic Artist — NM Signal",
  });
  const empty = page.getByRole("rowgroup", {
    name: "Synthetic Artist — HD Signal",
  });

  for (const row of [partiallyFilled, empty]) {
    await expect(row.getByText("Best of 4", { exact: true })).toBeVisible();
    await expect(row.getByText("No eligible lineup")).toBeVisible();
    await expect(row.locator("[data-lineup-position]")).toHaveCount(0);
  }
  await expect(inlineScore(page, "NM1", "Highest score")).toHaveValue("900000");
  await expect(inlineScore(page, "HD1", "Highest score")).toHaveValue("");
  await expect(
    partiallyFilled.getByRole("button", {
      name: "View practice record for Synthetic Teammate · NM1",
    }),
  ).toContainText("950,000");

  await page
    .getByRole("button", { name: "Toggle EX for the whole pool" })
    .click();
  for (const row of [partiallyFilled, empty]) {
    await expect(row.getByText("Best of 3", { exact: true })).toBeVisible();
    await expect(row.getByText("No eligible lineup")).toBeVisible();
  }

  await page.getByRole("button", { name: "Solo", exact: true }).click();
  await expect(
    partiallyFilled.getByRole("button", { name: /^Solo score 1/ }),
  ).toContainText("900,000");
  await expect(empty.getByRole("button", { name: /^Solo score / })).toHaveCount(
    0,
  );

  const editor = await openEditor(page, "HD1");
  await expect(
    editor.getByRole("heading", { name: "Solo scores" }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test("FM tabs keep edits and save each variant independently", async ({
  page,
}) => {
  const writes: Record<string, unknown>[] = [];
  const renderWarnings: string[] = [];
  page.on("console", (message) => {
    if (
      message.type() === "error" &&
      message.text().includes("Cannot update a component") &&
      message.text().includes("PracticeEntry")
    )
      renderWarnings.push(message.text());
  });
  await page.route(
    "**/api/tournaments/synthetic/player/practice",
    async (route) => {
      const body = route.request().postDataJSON();
      writes.push(body);
      await route.fulfill({
        json: { saved: true, version: body.expectedVersion + 1 },
      });
    },
  );
  await page.goto("/practice-records?fm&strict");
  await page.getByRole("tab", { name: /^FM \d+$/ }).click();
  const rowTabs = page.getByRole("tablist", { name: "Mod combinations · FM1" });
  await expect(rowTabs.getByRole("tab")).toHaveText(["HD", "HR", "NM"]);
  const editor = await openEditor(page, "FM1");
  const tabs = editor.getByRole("tablist", { name: "Mod combinations" });
  const form = editor.getByRole("form", { name: /^My practice: FM1/ });
  const score = form.getByRole("spinbutton", {
    name: "Highest score",
    exact: true,
  });
  const comment = form.getByRole("textbox", {
    name: "Practice comment",
    exact: true,
  });
  const combination = form.getByRole("combobox", {
    name: "Mod combination",
    exact: true,
  });
  await expect(combination).toHaveValue("HD");
  await expect(comment).toBeVisible();
  await score.fill("900000");
  const first = tabs.getByRole("tab", { name: "1 · HD", exact: true });
  const second = tabs.getByRole("tab", { name: "2 · HR", exact: true });
  await first.focus();
  await first.press("ArrowRight");
  await expect(second).toBeFocused();
  await second.press("Enter");
  await expect(score).toHaveValue("");
  await combination.selectOption("HD+EZ");
  await score.fill("800000");
  await expect.poll(() => writes.length).toBe(2);
  expect(writes).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        variant: 1,
        mods: "HD",
        teamScores: { best: 900000, average: null },
        expectedVersion: 0,
      }),
      expect.objectContaining({
        variant: 2,
        mods: "HD+EZ",
        teamScores: { best: 800000, average: null },
        expectedVersion: 0,
      }),
    ]),
  );
  const saveStatus = form.getByRole("status");
  await first.click();
  await expect(score).toHaveValue("900000");
  const progress = page.locator('thead th[data-own="true"]');
  await expect(progress).toContainText("1/1");
  await score.fill("");
  await expect(saveStatus).toHaveText("Saved");
  await expect(progress).toContainText("1/1");
  await tabs.getByRole("tab", { name: "2 · HD+EZ", exact: true }).click();
  await score.fill("");
  await expect(saveStatus).toHaveText("Saved");
  await expect(progress).toContainText("0/1");
  await closeDialog(page);
  const fmSelect = inlineRecord(page, "FM1").getByRole("combobox", {
    name: "Mod combination",
    exact: true,
  });
  await expect(fmSelect.locator("option")).toHaveText([
    "NM",
    "HD",
    "HR",
    "HDHR",
    "EZ",
    "EZHD",
  ]);
  await fmSelect.selectOption("HD+HR");
  await expect
    .poll(() => writes.at(-1))
    .toMatchObject({ variant: 2, mods: "HD+HR" });
  await openEditor(page, "FM1");
  const solo = editor.getByRole("region", { name: "Solo scores" });
  await solo
    .getByRole("textbox", { name: "Multiple scores" })
    .fill("88,220 +hd\n91000+ezhd\n90000");
  await solo.getByRole("button", { name: "Add scores", exact: true }).click();
  await expect(saveStatus).toHaveText("Saved");
  expect(writes.at(-1)).toMatchObject({
    variant: 2,
    mods: "HD+HR",
    scoreAttempts: [
      { score: 88220, mods: "HD" },
      { score: 91000, mods: "HD+EZ" },
      { score: 90000, mods: "HD+HR" },
    ],
  });
  await expect(solo.getByRole("listitem")).toHaveCount(3);
  await expect(solo).toContainText("+EZ");
  expect(renderWarnings).toEqual([]);
});
test("changing FM Mod keeps previous Solo scores under their original Mod", async ({
  page,
}) => {
  const writes: Record<string, unknown>[] = [];
  await page.route("**/api/tournaments/synthetic/player/practice", (route) => {
    writes.push(route.request().postDataJSON());
    return route.fulfill({ json: { saved: true, version: 2 } });
  });
  await page.goto("/practice-records?fm&fm-saved");
  await page.getByRole("tab", { name: /^FM \d+$/ }).click();
  const combination = inlineRecord(page, "FM1").getByRole("combobox", {
    name: "Mod combination",
  });
  const best = inlineScore(page, "FM1", "Highest score");
  await expect(best).toHaveValue("950000");
  await combination.selectOption("EZ");
  await page
    .getByRole("dialog", { name: "Mod combination", exact: true })
    .getByRole("button", { name: "Cancel", exact: true })
    .click();
  await expect(combination).toHaveValue("HD");
  await expect(best).toHaveValue("950000");
  await combination.selectOption("EZ");
  await page
    .getByRole("dialog", { name: "Mod combination", exact: true })
    .getByRole("button", { name: "Confirm", exact: true })
    .click();
  await expect(best).toHaveValue("");
  await expect
    .poll(() => writes)
    .toEqual([
      expect.objectContaining({
        expectedVersion: 1,
        mods: "EZ",
        score: null,
        scoreAttempts: [{ score: 900000, mods: "HD" }],
        teamScores: null,
      }),
    ]);
});

test("MP import saves matching scores across filters and protects a changed record", async ({
  page,
}) => {
  const context = "a".repeat(64);
  const entry = (suffix: number) =>
    `67800000-0000-4000-8000-00000000001${suffix}`;
  const writes: Record<string, unknown>[] = [];
  await page.route(
    "**/api/tournaments/synthetic/player/practice/import",
    async (route) => {
      expect(route.request().postDataJSON()).toEqual({
        poolId: "67800000-0000-4000-8000-000000000001",
        match: "https://osu.ppy.sh/mp/1234",
      });
      await route.fulfill({
        json: {
          candidates: [
            {
              entryId: entry(0),
              variant: 1,
              mods: null,
              score: 980000,
              expectedVersion: 1,
              expectedContext: context,
            },
            {
              entryId: entry(1),
              variant: 1,
              mods: null,
              score: 700000,
              expectedVersion: 2,
              expectedContext: context,
            },
            {
              entryId: entry(4),
              variant: 2,
              mods: "HR",
              score: 880000,
              expectedVersion: 0,
              expectedContext: context,
            },
          ],
        },
      });
    },
  );
  await page.route(
    "**/api/tournaments/synthetic/player/practice",
    async (route) => {
      const body = route.request().postDataJSON();
      writes.push(body);
      await route.fulfill({
        json: { saved: true, version: body.expectedVersion + 1 },
      });
    },
  );
  await page.goto("/practice-records?fm");
  await page.getByRole("tab", { name: /^NM \d+$/ }).click();
  await page.getByText("Import from osu! match", { exact: true }).click();
  await page
    .getByLabel("osu! MP link or match ID")
    .fill("https://osu.ppy.sh/mp/1234");
  await page
    .getByRole("button", { name: "Import scores", exact: true })
    .click();
  await expect(page.getByText("Scores imported: 2.")).toBeVisible();
  await expect(page.getByRole("alert")).toContainText("Could not save 1");
  expect(writes).toHaveLength(2);
  expect(writes[0]).toMatchObject({
    entryId: entry(0),
    score: 980000,
    feel: 5,
    comment: "My saved comment",
    expectedVersion: 1,
  });
  expect(writes[1]).toMatchObject({
    entryId: entry(4),
    variant: 2,
    mods: "HR",
    score: 880000,
    expectedVersion: 0,
  });
  await expect(inlineScore(page, "NM1", "Highest score")).toHaveValue("980000");
  await page.getByRole("tab", { name: /^FM \d+$/ }).click();
  await page.getByRole("tab", { name: "2 · HR", exact: true }).click();
  await expect(inlineScore(page, "FM1", "Highest score")).toHaveValue("880000");
});
test("title opens osu and BID copies the difficulty ID with failure feedback", async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text: string) => {
          if (location.search.includes("copy-fail"))
            throw new Error("Synthetic denial");
          (window as Window & { copiedBID?: string }).copiedBID = text;
        },
      },
    });
  });
  await page.goto("/practice-records?theme=light");
  const own = page.getByRole("rowgroup", {
    name: "Synthetic Artist — NM Signal",
    exact: true,
  });
  await expect(
    own.getByRole("link", {
      name: "Synthetic Artist — NM Signal",
      exact: true,
    }),
  ).toHaveAttribute("href", "https://osu.ppy.sh/beatmaps/100");
  await expect(
    own.locator('a[href="https://osu.ppy.sh/beatmaps/100"]'),
  ).toHaveCount(1);
  await expect(
    own.getByRole("link", {
      name: "osu!direct · NM1 NM Signal",
      exact: true,
    }),
  ).toHaveCount(0);
  await expect(
    own.getByRole("button", { name: /download mirror/i }),
  ).toHaveCount(0);
  const copy = own.getByRole("button", {
    name: "Copy beatmap ID: 100",
    exact: true,
  });
  await expect(copy).toHaveText("100");
  await copy.click();
  await expect(copy).toHaveText("100");
  await expect(own.getByRole("status")).toHaveText("Copied");
  expect(
    await page.evaluate(
      () => (window as Window & { copiedBID?: string }).copiedBID,
    ),
  ).toBe("100");
  await page.goto("/practice-records?theme=light&copy-fail");
  await copy.click();
  await expect(own.getByRole("alert")).toHaveText(
    "Could not copy the beatmap ID.",
  );
});
test("replaced-map history remains available in the record editor", async ({
  page,
}) => {
  await page.route("**/api/tournaments/synthetic/player/practice", (route) =>
    route.fulfill({ json: { saved: true, version: 2 } }),
  );
  await page.goto("/practice-records?theme=dark&stale");
  const own = page.getByRole("rowgroup", {
    name: "Synthetic Artist — NM Signal",
    exact: true,
  });
  const teammate = own.getByRole("button", {
    name: "View practice record for Synthetic Teammate · NM1",
  });
  await expect(teammate).toHaveText("Previous map context");
  await teammate.click();
  await expect(
    page.getByRole("dialog", { name: "NM1 · Synthetic Teammate" }),
  ).toContainText("950,000");
  await closeDialog(page);
  await openEditor(page, "NM1");
  const form = own.getByRole("form");
  await expect(
    form.getByRole("spinbutton", { name: "Highest score", exact: true }),
  ).toHaveValue("");
  const history = form.locator("details");
  await history.locator("summary").click();
  await expect(history).toContainText("900,000");
  await expect(history).toContainText("My saved comment");
  const saveStatus = form.getByRole("status");
  await form
    .getByRole("spinbutton", { name: "Highest score", exact: true })
    .fill("910000");
  await expect(saveStatus).toHaveText("Saved");
  await expect(history).toHaveCount(0);
});
test("owner edits score, feel, and note from the record card", async ({
  page,
  isMobile,
}) => {
  const writes: Record<string, unknown>[] = [];
  await page.route(
    "**/api/tournaments/synthetic/player/practice",
    async (route) => {
      writes.push(route.request().postDataJSON());
      await route.fulfill({ json: { saved: true, version: 2 } });
    },
  );
  await page.setViewportSize({ width: isMobile ? 320 : 719, height: 900 });
  await page.goto("/practice-records?theme=dark&actor-last&long-bid");
  const own = page.getByRole("rowgroup", {
    name: "Synthetic Artist — NM Signal",
    exact: true,
  });
  await expect(inlineScore(page, "NM1", "Average score")).toHaveValue(
    "900000",
  );
  await openEditor(page, "NM1");
  const form = own.getByRole("form", {
    name: "My practice: NM1",
    exact: true,
  });
  await expect(
    form.getByRole("spinbutton", { name: "Average score" }),
  ).toHaveValue("900000");
  await expect(
    form.getByText("Record attempt", { exact: true }),
  ).toHaveCount(0);
  const score = form.getByRole("spinbutton", {
    name: "Highest score",
    exact: true,
  });
  await expect(
    page.getByRole("group", { name: "Practice rating", exact: true }),
  ).toHaveCount(0);
  await expect(page.getByRole("radio")).toHaveCount(0);
  const comment = form.getByRole("textbox", {
    name: "Practice comment",
    exact: true,
  });
  const feelGroup = form.getByRole("group", { name: "Feel", exact: true });
  await expect(
    feelGroup.getByRole("button", {
      name: "Feel 5 out of 10",
      exact: true,
    }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(feelGroup.getByRole("button")).toHaveCount(10);
  const [scoreBox, feelBox, commentBox] = await Promise.all(
    [score, feelGroup, comment].map((control) => control.boundingBox()),
  );
  if (!scoreBox || !feelBox || !commentBox) {
    throw new Error("Expected score, feel toggles, and note to be visible");
  }
  expect(commentBox.y).toBeGreaterThanOrEqual(scoreBox.y + scoreBox.height);
  await expect(own.getByRole("row")).toHaveCount(1);
  await expect(own.locator('td[data-own="true"] form')).toHaveCount(1);
  expect((await own.boundingBox())!.height).toBeLessThan(170);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  const saveStatus = form.getByRole("status");
  await comment.fill("Single-row practice note");
  await feelGroup
    .getByRole("button", { name: "Feel 7 out of 10", exact: true })
    .click();
  await expect(saveStatus).toHaveText("Saved");
  expect(writes.at(-1)).not.toHaveProperty("rating");
  expect(writes.at(-1)).toMatchObject({
    action: "save_practice",
    score: 900000,
    feel: 7,
    comment: "Single-row practice note",
    expectedVersion: 1,
  });
});
test("aligned team comparison and keyboard tabs retain drafts", async ({
  page,
}) => {
  await page.goto("/practice-records?theme=light&long");
  const pools = page.getByRole("tablist", {
    name: "Published mappool",
    exact: true,
  });
  const mods = page.getByRole("tablist", { name: "Mods", exact: true });
  const all = mods.getByRole("tab", { name: /^All beatmaps \d+$/ });
  await expect(all).toHaveAttribute("aria-selected", "true");
  await expect(mods.getByRole("tab")).toHaveText([
    "All beatmaps",
    "NM",
    "HD",
    "HR",
    "DT",
  ]);
  const own = page.getByRole("rowgroup", {
    name: "Synthetic Artist — NM Signal",
    exact: true,
  });
  const teammateNote = own
    .locator('td[data-own="false"]')
    .getByRole("button", { name: "Read full comment" });
  await expect(teammateNote).toContainText("合成測試評論WithALong");
  const collapsedHeight = (await own.boundingBox())!.height;
  await teammateNote.click();
  const noteDialog = page.getByRole("dialog", {
    name: "NM1 · Synthetic Teammate",
  });
  await expect(noteDialog).toContainText("合成測試評論WithALong");
  await closeDialog(page);
  await page.getByRole("button", { name: "Expand all notes" }).click();
  expect((await own.boundingBox())!.height).toBeGreaterThan(collapsedHeight);
  await page.getByRole("button", { name: "Collapse all notes" }).click();
  expect(
    Math.abs((await own.boundingBox())!.height - collapsedHeight),
  ).toBeLessThan(2);
  await expect(
    page.getByRole("textbox", { name: "Practice comment" }),
  ).toHaveCount(0);
  const comparison = page.getByRole("region", {
    name: "Team practice records · All beatmaps",
    exact: true,
  });
  await expect(comparison.locator("tbody h2")).toHaveText([
    "Synthetic Artist — NM Signal",
    "Synthetic Artist — HD Signal",
    "Synthetic Artist — HR Signal",
    "Synthetic Artist — DT Signal",
  ]);
  const mapHeading = comparison.getByRole("columnheader", {
    name: "Beatmap",
    exact: true,
  });
  const before = (await mapHeading.boundingBox())!.x;

  await comparison.evaluate((element) => {
    element.scrollLeft = element.scrollWidth;
  });
  expect(Math.abs((await mapHeading.boundingBox())!.x - before)).toBeLessThan(
    2,
  );

  await comparison.evaluate((element) => {
    element.scrollLeft = 0;
  });
  const nmEditor = await openEditor(page, "NM1");
  await nmEditor
    .getByRole("spinbutton", { name: "Highest score", exact: true })
    .fill("920000");
  await closeDialog(page);
  await mods.getByRole("tab", { name: /^HD \d+$/ }).click();
  const hd = page.getByRole("rowgroup", {
    name: "Synthetic Artist — HD Signal",
    exact: true,
  });
  await openEditor(page, "HD1");
  await hd
    .getByRole("textbox", { name: "Practice comment", exact: true })
    .fill("Unsaved HD comment");
  await closeDialog(page);
  await all.click();
  await openEditor(page, "NM1");
  await expect(
    nmEditor.getByRole("spinbutton", { name: "Highest score", exact: true }),
  ).toHaveValue("920000");
  await closeDialog(page);
  await mods.getByRole("tab", { name: /^NM \d+$/ }).press("ArrowRight");
  const hdTab = mods.getByRole("tab", { name: /^HD \d+$/ });
  await expect(hdTab).toBeFocused();
  await hdTab.press("Enter");
  await openEditor(page, "HD1");
  await expect(
    hd.getByRole("textbox", { name: "Practice comment", exact: true }),
  ).toHaveValue("Unsaved HD comment");
  await closeDialog(page);
  await pools
    .getByRole("tab", { name: "Round 2 · Final Pool", exact: true })
    .click();
  await page
    .getByRole("dialog", { name: "Unsaved changes", exact: true })
    .getByRole("button", { name: "Cancel", exact: true })
    .click();
  await expect(
    pools.getByRole("tab", { name: "Round 1", exact: true }),
  ).toHaveAttribute("aria-selected", "true");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await mods.getByRole("tab", { name: /^NM \d+$/ }).click();
  await pools
    .getByRole("tab", { name: "Round 2 · Final Pool", exact: true })
    .click();
  await page
    .getByRole("dialog", { name: "Unsaved changes", exact: true })
    .getByRole("button", { name: "Discard changes", exact: true })
    .click();
  await expect(all).toHaveAttribute("aria-selected", "true");
  await expect(
    page.getByRole("rowgroup", {
      name: "Synthetic Artist — HR Signal",
      exact: true,
    }),
  ).toBeVisible();
});

test("clears previously saved fields through autosave and omits the editor when read-only", async ({
  page,
}) => {
  const requests: Record<string, unknown>[] = [];
  await page.route(
    "**/api/tournaments/synthetic/player/practice",
    async (route) => {
      requests.push(route.request().postDataJSON());
      await route.fulfill({ json: { saved: true, version: 2 } });
    },
  );
  await page.goto("/practice-records");
  await openEditor(page, "NM1");
  const form = page.getByRole("form", { name: "My practice: NM1" });
  const feelGroup = form.getByRole("group", { name: "Feel", exact: true });
  await expect(form.getByRole("button", { name: "Retry" })).toHaveCount(0);
  await form.getByRole("spinbutton", { name: "Highest score" }).fill("");
  await form.getByRole("spinbutton", { name: "Average score" }).fill("");
  await feelGroup
    .getByRole("button", { name: "Feel 5 out of 10", exact: true })
    .click();
  const saveStatus = form.getByRole("status");
  await form
    .getByRole("textbox", { name: "Practice comment", exact: true })
    .fill("");
  await expect(saveStatus).toHaveText("Saved");
  expect(requests.at(-1)).toMatchObject({
    action: "save_practice",
    score: 900000,
    teamScores: { best: null, average: null },
    feel: null,
    comment: "",
    expectedVersion: 1,
  });
  await expect(form.getByRole("button", { name: "Retry" })).toHaveCount(0);
  await page.goto("/practice-records?readonly");
  await expect(
    page
      .locator('td[data-own="true"]')
      .getByRole("button", { name: "Read full comment" }),
  ).toHaveText("My saved comment");
  await expect(form).toHaveCount(0);
});

test("autosave keeps newer edits across Mods and confirms the same request after a failure", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-11-01T12:00:00Z") });
  await page.clock.pauseAt(new Date("2026-11-01T12:01:00Z"));
  const firstSave = Promise.withResolvers<void>();
  const writes: Record<string, unknown>[] = [];
  await page.route(
    "**/api/tournaments/synthetic/player/practice",
    async (route) => {
      writes.push(route.request().postDataJSON());
      const attempt = writes.length;
      if (attempt === 1) await firstSave.promise;
      if (attempt === 2) await route.abort();
      else
        await route.fulfill({
          json: { saved: true, version: attempt === 1 ? 2 : attempt },
        });
    },
  );
  await page.goto("/practice-records");
  await openEditor(page, "NM1");
  const form = page.getByRole("form", { name: "My practice: NM1" });
  const score = form.getByRole("spinbutton", {
    name: "Highest score",
    exact: true,
  });
  const comment = form.getByRole("textbox", {
    name: "Practice comment",
    exact: true,
  });
  const saveStatus = form.getByRole("status");
  await score.fill("910000");
  await form
    .getByRole("group", { name: "Feel", exact: true })
    .getByRole("button", { name: "Feel 10 out of 10", exact: true })
    .click();
  await comment.fill("First note");
  await expect(saveStatus).toHaveText("Unsaved changes");
  await page.clock.runFor(749);
  expect(writes).toHaveLength(0);
  await page.clock.runFor(1);
  await expect.poll(() => writes.length).toBe(1);
  expect(writes[0]).toMatchObject({
    expectedVersion: 1,
    score: 900000,
    teamScores: { best: 910000, average: 900000 },
    feel: 10,
    comment: "First note",
  });
  await expect(saveStatus).toHaveText("Saving…");

  await comment.fill("Second note");
  await closeDialog(page);
  await page.getByRole("tab", { name: /^HD \d+$/ }).press("Enter");
  await page.clock.runFor(750);
  expect(writes).toHaveLength(1);
  firstSave.resolve();
  await page.getByRole("tab", { name: /^NM \d+$/ }).press("Enter");
  await openEditor(page, "NM1");
  await expect(comment).toHaveValue("Second note");
  await expect(saveStatus).toHaveText("Unsaved changes");
  await page.clock.runFor(750);
  await expect(form.getByRole("alert")).toBeVisible();
  await expect(form.getByRole("button", { name: "Retry" })).toBeVisible();
  expect(writes[1]).toMatchObject({
    expectedVersion: 2,
    comment: "Second note",
  });

  await comment.fill("Latest note");
  await page.clock.runFor(750);
  expect(writes).toHaveLength(2);
  await closeDialog(page);
  const inline = inlineRecord(page, "NM1");
  await expect(inline.getByRole("alert")).toBeVisible();
  await inline.getByRole("button", { name: "Retry" }).press("Enter");
  await expect.poll(() => writes.length).toBe(3);
  expect(writes[2]).toEqual(writes[1]);
  await openEditor(page, "NM1");
  await expect(comment).toHaveValue("Latest note");
  await expect(saveStatus).toHaveText("Unsaved changes");
  await page.clock.runFor(750);
  await expect(saveStatus).toHaveText("Saved");
  await expect(form.getByRole("button", { name: "Retry" })).toHaveCount(0);
  expect(writes[3]).toMatchObject({
    expectedVersion: 3,
    comment: "Latest note",
  });
});

test("leaves the Mod tabs without activating an arrow-focused tab", async ({
  page,
}) => {
  await page.goto("/practice-records?locale=en");
  const mods = page.getByRole("tablist", { name: "Mods" });
  const hd = mods.getByRole("tab", { name: /^HD \d+$/ });
  const nm = mods.getByRole("tab", { name: /^NM \d+$/ });
  await hd.press("Enter");
  await hd.press("ArrowLeft");
  await expect(nm).toBeFocused();
  await expect(hd).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Full screen" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("region", { name: "Team practice records · HD" }),
  ).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(page.getByRole("button", { name: "Full screen" })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(hd).toBeFocused();
});

test("Team scores can be edited inline or filled from saved Solo scores", async ({
  page,
}) => {
  const writes: Record<string, unknown>[] = [];
  await page.route("**/api/tournaments/synthetic/player/practice", (route) => {
    const body = route.request().postDataJSON();
    writes.push(body);
    return route.fulfill({
      json: { saved: true, version: body.expectedVersion + 1 },
    });
  });
  await page.goto("/practice-records");
  await page.getByRole("button", { name: "Solo", exact: true }).click();
  await expect(
    page.getByRole("columnheader", { name: "Solo score 1" }),
  ).toBeVisible();
  const editor = await openEditor(page, "NM1");
  await editor
    .getByRole("textbox", { name: "Multiple scores" })
    .fill("980000\n700000");
  await editor.getByRole("button", { name: "Add scores", exact: true }).click();
  await expect(editor.getByRole("status")).toHaveText("Saved");
  await closeDialog(page);
  await expect(
    page.getByRole("columnheader", { name: "Solo score 3" }),
  ).toBeVisible();
  const attempt = page.getByRole("button", {
    name: "Solo score 2 · 980,000",
    exact: true,
  });
  await attempt.click();
  await expect(
    editor.getByRole("textbox", { name: "Multiple scores" }),
  ).toBeVisible();
  await expect(
    editor.getByRole("spinbutton", { name: "Highest score" }),
  ).toBeVisible();
  await closeDialog(page);
  await page.getByRole("button", { name: "Team", exact: true }).click();
  const best = inlineScore(page, "NM1", "Highest score");
  const average = inlineScore(page, "NM1", "Average score");
  const ownCell = inlineRecord(page, "NM1");
  await expect(best).toHaveValue("980000");
  await expect(average).toHaveValue("860000");
  await expect(average).toHaveCSS("border-style", "solid");
  await average.fill("1000000");
  await expect(average).toHaveAttribute("aria-invalid", "true");
  await expect(
    page.locator('td[data-own="true"]').getByRole("alert"),
  ).toHaveText("Average score cannot exceed highest score.");
  await average.fill("800000");
  await best.fill("950000");
  const feelButton = ownCell.getByRole("button", { name: "Feel", exact: true });
  await feelButton.click();
  const feelPicker = page.getByRole("dialog", { name: "Feel", exact: true });
  const feelSlider = feelPicker.getByRole("slider", {
    name: "Feel",
    exact: true,
  });
  await expect(feelSlider).toHaveValue("5");
  await feelSlider.press("End");
  await feelSlider.press("ArrowLeft");
  await feelSlider.press("ArrowLeft");
  await expect(feelSlider).toHaveValue("8");
  await feelSlider.press("Escape");
  await expect(feelButton).toHaveText("8");
  const noteButton = ownCell.getByRole("button", { name: "Edit note" });
  await noteButton.hover();
  await expect(noteButton).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await noteButton.click();
  const noteEditor = page.getByRole("dialog", {
    name: "Edit note",
    exact: true,
  });
  await noteEditor.getByRole("textbox", { name: "Notes" }).fill("Inline note");
  await noteEditor.getByRole("button", { name: "Close" }).click();
  await best.press("Enter");
  await expect
    .poll(() => writes.at(-1))
    .toMatchObject({
      teamScores: { best: 950000, average: 800000 },
      score: 900000,
      feel: 8,
      comment: "Inline note",
    });
  await openEditor(page, "NM1");
  const soloScores = editor.getByRole("region", { name: "Solo scores" });
  await expect(soloScores.getByRole("listitem")).toHaveCount(3);
  await expect(
    soloScores.getByRole("textbox", { name: "Multiple scores" }),
  ).toBeVisible();
  await expect(
    editor.getByRole("spinbutton", { name: "Average score" }),
  ).toHaveValue("800000");
  await closeDialog(page);
  await expect(best).toHaveValue("950000");
  await expect(average).toHaveValue("800000");
  await page.getByRole("button", { name: "Solo", exact: true }).click();
  const soloCell = inlineRecord(page, "NM1");
  const soloAverage = soloCell.getByRole("button", {
    name: "Average score",
    exact: true,
  });
  await expect(soloAverage).toHaveText("860,000");
  await expect(
    soloCell.getByRole("button", { name: "Highest score", exact: true }),
  ).toHaveText("980,000");
  await soloAverage.click();
  await expect(
    editor.getByRole("textbox", { name: "Multiple scores" }),
  ).toBeVisible();
  await closeDialog(page);
  await soloCell.getByRole("button", { name: "Feel", exact: true }).click();
  await expect(feelSlider).toHaveValue("8");
  await feelSlider.press("Escape");
  await soloCell
    .getByRole("button", { name: "Edit note", exact: true })
    .click();
  await expect(noteEditor.getByRole("textbox", { name: "Notes" })).toHaveValue(
    "Inline note",
  );
  await noteEditor.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Team", exact: true }).click();
  await openEditor(page, "NM1");
  await editor.getByRole("button", { name: "Use Solo scores" }).click();
  await expect(
    editor.getByRole("spinbutton", { name: "Highest score" }),
  ).toHaveValue("980000");
  await expect(
    editor.getByRole("spinbutton", { name: "Average score" }),
  ).toHaveValue("860000");
  await expect(editor.getByRole("status")).toHaveText("Saved");
  expect(writes.at(-1)).toMatchObject({
    teamScores: { best: 980000, average: 860000 },
    score: 900000,
  });
  await closeDialog(page);
  await expect(best).toHaveValue("980000");
  await expect(average).toHaveValue("860000");
  await feelButton.click();
  await feelPicker.getByRole("button", { name: "Clear", exact: true }).click();
  await expect(feelPicker).toBeHidden();
  await expect(feelButton).toHaveText("—");
  await expect.poll(() => writes.at(-1)?.feel).toBeNull();
  await openEditor(page, "NM1");
  await soloScores.getByRole("button", { name: /^Edit Solo score 2/ }).click();
  await soloScores.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(editor.getByRole("status")).toHaveText("Saved");
  await expect(soloScores.getByRole("listitem")).toHaveCount(2);
  expect(writes.at(-1)).toMatchObject({
    score: 900000,
    scoreAttempts: [{ score: 700000, mods: null }],
  });
});

test("expands the same practice table and exits without losing its filter or edits", async ({
  page,
}) => {
  await page.clock.install();
  await page.goto("/practice-records?locale=en");
  const panel = page.locator("#practice-pool-panel");
  const enter = page.getByRole("button", { name: "Full screen", exact: true });
  const exit = page.getByRole("button", {
    name: "Exit full screen",
    exact: true,
  });
  await expect(
    panel.locator('[class*="slotBadge"]').filter({ hasText: /^NM1$/ }),
  ).toHaveCSS("background-color", "rgb(94, 100, 112)");
  await expect(
    panel.locator('[class*="slotBadge"]').filter({ hasText: /^HD1$/ }),
  ).toHaveCSS("background-color", "rgb(147, 105, 0)");
  const hd = panel.getByRole("tab", { name: /^HD \d+$/ });
  await hd.click();
  const editor = await openEditor(page, "HD1");
  const score = editor.getByRole("spinbutton", {
    name: "Highest score",
    exact: true,
  });
  await score.fill("810000");
  await closeDialog(page);
  await enter.click();
  await expect(exit).toBeVisible();
  await expect
    .poll(() =>
      panel.evaluate((element) => document.fullscreenElement === element),
    )
    .toBe(true);
  await expect(hd).toHaveAttribute("aria-selected", "true");
  await openEditor(page, "HD1");
  await expect(score).toHaveValue("810000");
  await closeDialog(page);
  await exit.click();
  await expect(enter).toBeVisible();

  await panel.evaluate((element) => {
    element.requestFullscreen = async () => {
      throw new DOMException("Synthetic fullscreen denial", "NotAllowedError");
    };
  });
  await enter.click();
  const dialog = page.getByRole("dialog", { name: "Team practice records" });
  await expect(dialog).toBeVisible();
  await expect(exit).toBeFocused();
  const bounds = await dialog.boundingBox();
  expect(bounds).toMatchObject({ x: 0, y: 0, ...page.viewportSize() });
  await page.keyboard.press("Escape");
  await expect(enter).toBeFocused();
  await expect(hd).toHaveAttribute("aria-selected", "true");
  await openEditor(page, "HD1");
  await expect(score).toHaveValue("810000");
});

test("practice sheet keeps compact sticky map column and readable headers at 390px and 360px", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "Narrow-width practice sheet check runs on mobile");
  for (const viewport of NARROW_VIEWPORTS) {
    await page.setViewportSize(viewport);
    await page.goto("/practice-records?strict");
    const label = `${viewport.width}x${viewport.height}`;
    const table = page.locator("table").first();
    await expect(table).toBeVisible();
    await expectNoHorizontalOverflow(page, `practice-records ${label}`);
    await expectReadableTableHeaders(table, 72, `practice-records ${label}`);
    const stickyWidth = await table
      .locator("thead th")
      .first()
      .evaluate((th) => th.getBoundingClientRect().width);
    expect(stickyWidth, `${label} compact sticky map column`).toBeLessThanOrEqual(
      125,
    );
  }
});
