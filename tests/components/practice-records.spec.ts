import { test, expect } from "@playwright/test";
test("FM tabs keep edits and save each variant independently", async ({
  page,
}) => {
  const writes: Record<string, unknown>[] = [];
  await page.route(
    "**/api/tournaments/synthetic/player/practice",
    async (route) => {
      writes.push(route.request().postDataJSON());
      await route.fulfill({ json: { saved: true, version: 1 } });
    },
  );
  await page.goto("/practice-records?fm");
  await page.getByRole("tab", { name: "FM", exact: true }).click();
  const tabs = page.getByRole("tablist", { name: "Mod combinations · FM1" });
  await expect(tabs.getByRole("tab")).toHaveText(["HD", "HR", "NM"]);
  const form = page.getByRole("form", { name: /^My practice: FM1/ });
  const score = form.getByLabel("Practice score", { exact: true });
  const combination = form.getByRole("combobox", {
    name: "Mod combination",
    exact: true,
  });
  await expect(combination).toHaveValue("HD");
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
        score: 900000,
        expectedVersion: 0,
      }),
      expect.objectContaining({
        variant: 2,
        mods: "HD+EZ",
        score: 800000,
        expectedVersion: 0,
      }),
    ]),
  );
  await first.click();
  await expect(score).toHaveValue("900000");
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
  await page.getByRole("tab", { name: "NM", exact: true }).click();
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
    feel: "normal",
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
  await expect(
    page.getByRole("spinbutton", { name: "Practice score" }),
  ).toHaveValue("980000");
  await page.getByRole("tab", { name: "FM", exact: true }).click();
  await page.getByRole("tab", { name: "2 · HR", exact: true }).click();
  await expect(
    page.getByRole("spinbutton", { name: "Practice score" }),
  ).toHaveValue("880000");
});
for (const theme of ["light", "dark"]) {
  test(`${theme}: title opens osu and BID copies the difficulty ID with failure feedback`, async ({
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
    await page.goto(`/practice-records?theme=${theme}`);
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
    await page.goto(`/practice-records?theme=${theme}&copy-fail`);
    await copy.click();
    await expect(own.getByRole("alert")).toHaveText(
      "Could not copy the beatmap ID.",
    );
  });
  test(`${theme}: replaced-map history remains available beside the new inline form`, async ({
    page,
  }) => {
    await page.route("**/api/tournaments/synthetic/player/practice", (route) =>
      route.fulfill({ json: { saved: true, version: 2 } }),
    );
    await page.goto(`/practice-records?theme=${theme}&stale`);
    const own = page.getByRole("rowgroup", {
      name: "Synthetic Artist — NM Signal",
      exact: true,
    });
    const form = own.getByRole("form");
    await expect(
      form.getByLabel("Practice score", { exact: true }),
    ).toHaveValue("");
    const history = form.locator("details");
    await history.locator("summary").click();
    await expect(history).toContainText("900,000");
    await expect(history).toContainText("My saved comment");
    await form.getByLabel("Practice score", { exact: true }).fill("910000");
    await expect(form.getByRole("status")).toHaveText("Saved");
    await expect(history).toHaveCount(0);
  });
  test(`${theme}: owner edits compact score, feel toggles, and note in one record column`, async ({
    page,
  }) => {
    const writes: Record<string, unknown>[] = [];
    await page.route(
      "**/api/tournaments/synthetic/player/practice",
      async (route) => {
        writes.push(route.request().postDataJSON());
        await route.fulfill({ json: { saved: true, version: 2 } });
      },
    );
    for (const width of [719, 320]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/practice-records?theme=${theme}&actor-last&long-bid`);
      const own = page.getByRole("rowgroup", {
        name: "Synthetic Artist — NM Signal",
        exact: true,
      });
      const form = own.getByRole("form", {
        name: "My practice: NM1",
        exact: true,
      });
      const score = form.getByRole("spinbutton", {
        name: "Practice score",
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
        feelGroup.getByRole("button", { name: "Okay", exact: true }),
      ).toHaveAttribute("aria-pressed", "true");
      await expect(feelGroup.getByRole("button")).toHaveCount(3);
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
      expect((await form.boundingBox())!.height).toBeLessThan(150);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await comment.fill("Single-row practice note");
      await feelGroup
        .getByRole("button", { name: "Good", exact: true })
        .click();
      await expect(form.getByRole("status")).toHaveText("Saved");
      expect(writes.at(-1)).not.toHaveProperty("rating");
      expect(writes.at(-1)).toMatchObject({
        action: "save_practice",
        score: 900000,
        feel: "good",
        comment: "Single-row practice note",
        expectedVersion: 1,
      });
    }
  });
  test(`${theme}: aligned team comparison and keyboard tabs retain drafts`, async ({
    page,
  }, info) => {
    await page.goto(`/practice-records?theme=${theme}&long`);
    const pools = page.getByRole("tablist", {
      name: "Published mappool",
      exact: true,
    });
    const mods = page.getByRole("tablist", { name: "Mods", exact: true });
    const all = mods.getByRole("tab", { name: "All beatmaps", exact: true });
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
    await expect(own.getByText("Visible teammate comment")).toHaveCount(0);
    const disclosure = own.locator("details");
    await expect(
      disclosure.locator("summary").getByText(/合成測試評論WithALong/),
    ).toBeVisible();
    const collapsedHeight = (await own.boundingBox())!.height;
    await disclosure
      .getByRole("button", { name: "Read full comment", exact: true })
      .click();
    await expect(disclosure.locator("p")).toContainText(
      "合成測試評論WithALong",
    );
    expect((await own.boundingBox())!.height).toBeGreaterThan(collapsedHeight);
    await disclosure
      .getByRole("button", { name: "Read full comment", exact: true })
      .click();
    expect(
      Math.abs((await own.boundingBox())!.height - collapsedHeight),
    ).toBeLessThan(2);
    await expect(page.getByText("Accuracy (%)", { exact: true })).toHaveCount(
      0,
    );
    await expect(
      own.getByRole("textbox", { name: "Practice comment", exact: true }),
    ).toHaveAttribute("rows", "1");
    expect(
      (await own
        .getByRole("textbox", { name: "Practice comment", exact: true })
        .boundingBox())!.height,
    ).toBeLessThan(80);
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
    await own.getByLabel("Practice score", { exact: true }).fill("920000");
    await mods.getByRole("tab", { name: "HD", exact: true }).click();
    const hd = page.getByRole("rowgroup", {
      name: "Synthetic Artist — HD Signal",
      exact: true,
    });
    await hd
      .getByRole("textbox", { name: "Practice comment", exact: true })
      .fill("Unsaved HD comment");
    await all.click();
    await expect(own.getByLabel("Practice score", { exact: true })).toHaveValue(
      "920000",
    );
    await mods.getByRole("tab", { name: "NM", exact: true }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(
      mods.getByRole("tab", { name: "HD", exact: true }),
    ).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(
      hd.getByRole("textbox", { name: "Practice comment", exact: true }),
    ).toHaveValue("Unsaved HD comment");
    page.once("dialog", (dialog) => dialog.dismiss());
    await pools
      .getByRole("tab", { name: "Round 2 · Final Pool", exact: true })
      .click();
    await expect(
      pools.getByRole("tab", { name: "Round 1", exact: true }),
    ).toHaveAttribute("aria-selected", "true");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await mods.getByRole("tab", { name: "NM", exact: true }).click();
    await page.screenshot({
      path: info.outputPath(`practice-${theme}.png`),
      fullPage: true,
    });
    page.once("dialog", (dialog) => dialog.accept());
    await pools
      .getByRole("tab", { name: "Round 2 · Final Pool", exact: true })
      .click();
    await expect(all).toHaveAttribute("aria-selected", "true");
    await expect(
      page.getByRole("rowgroup", {
        name: "Synthetic Artist — HR Signal",
        exact: true,
      }),
    ).toBeVisible();
  });
}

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
  const form = page.getByRole("form", { name: "My practice: NM1" });
  const feelGroup = form.getByRole("group", { name: "Feel", exact: true });
  await expect(form.getByRole("button", { name: "Retry" })).toHaveCount(0);
  await form.getByRole("spinbutton", { name: "Practice score" }).fill("");
  await feelGroup.getByRole("button", { name: "Okay", exact: true }).click();
  await form
    .getByRole("textbox", { name: "Practice comment", exact: true })
    .fill("");
  await expect(form.getByRole("status")).toHaveText("Saved");
  expect(requests.at(-1)).toMatchObject({
    action: "save_practice",
    score: null,
    feel: null,
    comment: "",
    expectedVersion: 1,
  });
  await expect(form.getByRole("button", { name: "Retry" })).toHaveCount(0);
  await page.goto("/practice-records?readonly");
  await expect(
    page.getByText("My saved comment", { exact: true }),
  ).toBeVisible();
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
  const form = page.getByRole("form", { name: "My practice: NM1" });
  const score = form.getByLabel("Practice score", { exact: true });
  const comment = form.getByRole("textbox", {
    name: "Practice comment",
    exact: true,
  });
  await score.fill("910000");
  await form
    .getByRole("group", { name: "Feel", exact: true })
    .getByRole("button", { name: "Good", exact: true })
    .click();
  await comment.fill("First note");
  await expect(form.getByRole("status")).toHaveText("Unsaved changes");
  await page.clock.runFor(749);
  expect(writes).toHaveLength(0);
  await page.clock.runFor(1);
  await expect.poll(() => writes.length).toBe(1);
  expect(writes[0]).toMatchObject({
    expectedVersion: 1,
    score: 910000,
    feel: "good",
    comment: "First note",
  });
  await expect(form.getByRole("status")).toHaveText("Saving…");

  await comment.fill("Second note");
  await page.getByRole("tab", { name: "HD", exact: true }).press("Enter");
  await page.clock.runFor(750);
  expect(writes).toHaveLength(1);
  firstSave.resolve();
  await page.getByRole("tab", { name: "NM", exact: true }).press("Enter");
  await expect(comment).toHaveValue("Second note");
  await expect(form.getByRole("status")).toHaveText("Unsaved changes");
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
  await form.getByRole("button", { name: "Retry" }).press("Enter");
  await expect.poll(() => writes.length).toBe(3);
  expect(writes[2]).toEqual(writes[1]);
  await expect(comment).toHaveValue("Latest note");
  await expect(form.getByRole("status")).toHaveText("Unsaved changes");
  await page.clock.runFor(750);
  await expect(form.getByRole("status")).toHaveText("Saved");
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
  const hd = mods.getByRole("tab", { name: "HD", exact: true });
  const nm = mods.getByRole("tab", { name: "NM", exact: true });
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
  await expect(panel.getByText("NM1", { exact: true })).toHaveCSS(
    "background-color",
    "rgb(34, 172, 56)",
  );
  await expect(panel.getByText("HD1", { exact: true })).toHaveCSS(
    "background-color",
    "rgb(248, 181, 81)",
  );
  const hd = panel.getByRole("tab", { name: "HD", exact: true });
  await hd.click();
  const score = panel.getByRole("spinbutton", {
    name: "Practice score",
    exact: true,
  });
  await score.fill("810000");
  await enter.click();
  await expect(exit).toBeVisible();
  await expect
    .poll(() =>
      panel.evaluate((element) => document.fullscreenElement === element),
    )
    .toBe(true);
  await expect(hd).toHaveAttribute("aria-selected", "true");
  await expect(score).toHaveValue("810000");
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
  await expect(score).toHaveValue("810000");
});
