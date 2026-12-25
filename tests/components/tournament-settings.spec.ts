import { expect, test } from "@playwright/test";

test("narrowing the settings strip keeps the selected tab in view", async ({
  page,
}) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto("/tournament-settings?section=publication");
  const tab = page.getByRole("tab", { name: "Publication", exact: true });
  await expect(tab).toHaveAttribute("aria-selected", "true");
  await expect(tab).toBeInViewport({ ratio: 0.99 });
  const scrollY = await page.evaluate(() => window.scrollY);
  await page.setViewportSize({ width: 320, height: 844 });
  await expect(tab).toBeInViewport({ ratio: 0.99 });
  expect(await page.evaluate(() => window.scrollY)).toBe(scrollY);
});

test("confirming input method text leaves the time zone choice open", async ({
  page,
}) => {
  await page.goto("/tournament-settings?locale=en");
  const trigger = page.getByRole("button", { name: "Time zone", exact: true });
  await trigger.click();
  const search = page.getByRole("combobox", { name: "Search time zones" });
  await search.fill("Tokyo");
  for (const composition of [{ isComposing: true }, { keyCode: 229 }]) {
    await search.dispatchEvent("keydown", { key: "Enter", ...composition });
    await expect(search).toBeFocused();
    await expect(trigger).toContainText("Asia/Taipei");
  }
  await search.press("Enter");
  await expect(trigger).toBeFocused();
  await expect(trigger).toContainText("Asia/Tokyo");

  await trigger.click();
  await search.fill("Etc/GMT-5");
  await expect(
    page.getByRole("option", { name: "UTC+5", exact: true }),
  ).toBeVisible();
  await search.press("Enter");
  await expect(trigger).toContainText("UTC+5");
});

test("conflict refresh retains the name draft and adopts the saved coaching setting", async ({
  page,
}) => {
  const writes: Record<string, unknown>[] = [];
  await page.route("**/api/admin/tournaments/test-cup", async (route) => {
    const body = route.request().postDataJSON();
    writes.push(body);
    await page.evaluate(
      (fields) =>
        window.dispatchEvent(
          new CustomEvent("synthetic-settings-saved", { detail: fields }),
        ),
      writes.length === 1
        ? { ...body, name: "Synthetic test edition", coachesEnabled: true }
        : body,
    );
    await route.fulfill(
      writes.length === 1
        ? { status: 409, json: { error: "The action could not be completed." } }
        : { json: {} },
    );
  });
  await page.goto("/tournament-settings");
  const general = page.locator(".general-settings");
  const name = general.getByLabel("Tournament name", { exact: true });
  const coaches = general.getByLabel("Enable coaches for this tournament", {
    exact: true,
  });
  const save = general.getByRole("button", {
    name: "Save general settings",
    exact: true,
  });
  await expect(coaches).not.toBeChecked();
  await name.fill("My name draft");
  await save.click();
  await expect(general.getByRole("alert")).toHaveText(
    "The action could not be completed.",
  );
  await expect(name).toHaveValue("My name draft");
  await expect(coaches).toBeChecked();
  await save.click();
  await expect(general.getByRole("alert")).toHaveCount(0);
  expect(writes).toHaveLength(2);
  expect(writes[0]).toMatchObject({
    expectedRevision: 4,
    name: "My name draft",
    coachesEnabled: false,
  });
  expect(writes[1]).toMatchObject({
    expectedRevision: 5,
    name: "My name draft",
    coachesEnabled: true,
  });
  // A later deliberate coaching edit must still be submitted.
  await coaches.uncheck();
  await save.click();
  await expect(save).toBeEnabled();
  await expect(coaches).not.toBeChecked();
  expect(writes[2]).toMatchObject({
    expectedRevision: 6,
    coachesEnabled: false,
  });
});

test("save row aligns status and action across locales, themes and appearances", async ({
  page,
  isMobile,
}, info) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 844 });
  for (const [locale, appearance] of [
    ["en", "default"],
    ["zh-Hans", "cute-pastel"],
    ["zh-Hant", "swiss-minimal"],
  ]) {
    for (const theme of ["light", "dark"]) {
      await page.goto(
        `/tournament-settings?locale=${locale}&theme=${theme}&appearance=${appearance}`,
      );
      const bar = page.locator(".general-settings .settings-save");
      const status = bar.locator("p").first();
      const button = bar.getByRole("button");
      await expect(status).toHaveText(/\S/);
      await expect(button).toBeEnabled();
      await expect(button).toHaveAccessibleName(/\S/);
      await bar.scrollIntoViewIfNeeded();
      const row = (await bar.boundingBox())!;
      const text = (await status.boundingBox())!;
      const action = (await button.boundingBox())!;
      expect(action.height).toBeGreaterThanOrEqual(44);
      if (isMobile) {
        expect(action.y).toBeGreaterThanOrEqual(text.y + text.height);
        expect(Math.abs(action.width - row.width)).toBeLessThanOrEqual(1);
      } else {
        expect(
          Math.abs(text.y + text.height / 2 - (action.y + action.height / 2)),
        ).toBeLessThanOrEqual(1);
        expect(
          Math.abs(action.x + action.width - (row.x + row.width)),
        ).toBeLessThanOrEqual(1);
      }
      expect(
        await bar.evaluate(
          (element) => element.scrollWidth <= element.clientWidth,
        ),
      ).toBe(true);
      await bar.screenshot({
        path: info.outputPath(`settings-save-${locale}-${theme}.png`),
        animations: "disabled",
      });
    }
  }
});

test("general settings preserve unsaved state on failure and save the current revision", async ({
  page,
}) => {
  const writes: Record<string, unknown>[] = [];
  await page.route("**/api/admin/tournaments/test-cup", async (route) => {
    const body = route.request().postDataJSON();
    writes.push(body);
    if (writes.length === 1)
      await route.fulfill({
        status: 409,
        json: { error: "The action could not be completed." },
      });
    else {
      await page.evaluate(
        (fields) =>
          window.dispatchEvent(
            new CustomEvent("synthetic-settings-saved", { detail: fields }),
          ),
        body,
      );
      await route.fulfill({ json: {} });
    }
  });
  await page.goto("/tournament-settings");
  const general = page.locator(".general-settings");
  const bar = general.locator(".settings-save");
  await expect(bar.locator("p").first()).toHaveText("Saved settings");
  await general
    .getByRole("textbox", { name: "Tournament name", exact: true })
    .fill("Updated synthetic edition");
  const zone = general.getByRole("button", { name: "Time zone", exact: true });
  await zone.click();
  const search = general.getByRole("combobox", { name: "Search time zones" });
  await search.fill("Hongkong");
  const alias = general.getByRole("option", {
    name: "Hongkong — Hongkong",
    exact: true,
  });
  const city = general.getByRole("option", {
    name: "Hong Kong — Asia/Hong_Kong",
    exact: true,
  });
  await expect(alias).toBeVisible();
  await expect(search).toHaveAttribute(
    "aria-activedescendant",
    (await alias.getAttribute("id"))!,
  );
  await search.press("ArrowUp");
  await expect(search).toHaveAttribute(
    "aria-activedescendant",
    (await city.getAttribute("id"))!,
  );
  await search.fill("US/Eastern");
  await expect(
    general.getByRole("option", { name: /US\/Eastern/ }),
  ).toBeVisible();
  await search.press("Enter");
  await expect(zone).toContainText("US/Eastern");
  await expect(bar.locator("p").first()).toHaveText("Unsaved changes");
  const save = bar.getByRole("button", {
    name: "Save general settings",
    exact: true,
  });
  await save.click();
  await expect(bar.getByRole("alert")).toHaveText(
    "The action could not be completed.",
  );
  expect(
    await bar.evaluate((element) => element.scrollWidth <= element.clientWidth),
  ).toBe(true);
  await expect(bar.locator("p").first()).toHaveText("Unsaved changes");
  await save.click();
  await expect(bar.locator("p").first()).toHaveText("Saved settings");
  expect(writes).toHaveLength(2);
  for (const body of writes)
    expect(body).toMatchObject({
      action: "general",
      expectedRevision: 4,
      confirmed: true,
      name: "Updated synthetic edition",
      timeZone: "US/Eastern",
      branding: {
        logo: "/oclr-s11-square-logo.webp",
        background: "/oclr-s11-website-background.webp",
        keyVisual: "/oclr-s11-key-visual.webp",
      },
    });
});

test("current S11 artwork loads through the existing branding choices", async ({
  page,
}, info) => {
  await page.goto("/tournament-settings");
  const artwork = page.locator(".settings-artwork-grid");
  const images = artwork.locator("img");
  await expect(images).toHaveCount(3);
  for (const [index, dimensions] of [
    [0, [1200, 1200]],
    [1, [3840, 1800]],
    [2, [1920, 1080]],
  ] as const) {
    const image = images.nth(index);
    await expect
      .poll(() =>
        image.evaluate((element: HTMLImageElement) => [
          element.naturalWidth,
          element.naturalHeight,
        ]),
      )
      .toEqual(dimensions);
    await expect(image).toHaveCSS("object-fit", "contain");
    expect(
      await image.evaluate((element) => {
        const frame = element.parentElement!;
        const imageBox = element.getBoundingClientRect();
        const frameBox = frame.getBoundingClientRect();
        const left = frameBox.left + frame.clientLeft;
        const top = frameBox.top + frame.clientTop;
        return (
          imageBox.left >= left - 1 &&
          imageBox.top >= top - 1 &&
          imageBox.right <= left + frame.clientWidth + 1 &&
          imageBox.bottom <= top + frame.clientHeight + 1
        );
      }),
    ).toBe(true);
  }
  await artwork.screenshot({
    path: info.outputPath("settings-artwork.png"),
    animations: "disabled",
  });
  const background = page.getByRole("combobox", {
    name: "Website background",
    exact: true,
  });
  await expect(background).toHaveValue("/oclr-s11-website-background.webp");
  await background.selectOption("");
  await expect(images).toHaveCount(2);
  await background.selectOption("/oclr-s11-website-background.webp");
  await expect(images).toHaveCount(3);
});

test("aligns the optional dates in registration and milestones", async ({
  page,
  isMobile,
}) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 844 });

  for (const [section, field] of [
    ["registration", "Withdrawal deadline"],
    ["schedule", "Milestone 1 time"],
  ]) {
    await page.goto(`/tournament-settings?section=${section}&dated-milestone`);
    const date = page.getByLabel(`${field}: date`, { exact: true });
    const time = page.getByLabel(`${field}: time (HH:mm)`, { exact: true });
    const clear = page.getByRole("button", {
      name: `Clear ${field}`,
      exact: true,
    });
    await expect(date).toBeVisible();
    const [dateBox, timeBox, clearBox] = await Promise.all([
      date.boundingBox(),
      time.boundingBox(),
      clear.boundingBox(),
    ]);
    expect(Math.abs(dateBox!.y - timeBox!.y)).toBeLessThanOrEqual(1);
    expect(timeBox!.x).toBeGreaterThanOrEqual(dateBox!.x + dateBox!.width);
    expect(clearBox!.x + clearBox!.width).toBeLessThanOrEqual(
      await page.evaluate(() => innerWidth),
    );
    await clear.click();
    await expect(date).toHaveValue("");
    await expect(time).toHaveValue("");
  }
});

test("keeps the team and statistics cards aligned in the general settings", async ({
  page,
  isMobile,
}) => {
  await page.goto("/tournament-settings");
  const teams = await page
    .getByRole("group", { name: "Teams", exact: true })
    .boundingBox();
  const stats = await page
    .getByRole("group", { name: "Statistics", exact: true })
    .boundingBox();
  if (isMobile) {
    expect(stats!.y).toBeGreaterThanOrEqual(teams!.y + teams!.height);
  } else {
    expect(Math.abs(stats!.y - teams!.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(stats!.height - teams!.height)).toBeLessThanOrEqual(1);
  }
});

test("confirms ending a paused registration window and hides the action after its cutoff", async ({
  page,
}) => {
  await page.goto("/tournament-settings?section=registration&paused");
  await expect(page.getByText("Paused", { exact: true })).toBeVisible();
  const trigger = page.getByRole("button", {
    name: "End registration now",
    exact: true,
  });
  await trigger.click();
  const dialog = page.getByRole("dialog", {
    name: "End registration now",
    exact: true,
  });
  await expect(dialog).toBeVisible();
  const writes: unknown[] = [];
  await page.route("**/api/admin/tournaments/test-cup", async (route) => {
    writes.push(route.request().postDataJSON());
    await route.fulfill({ json: {} });
  });
  await dialog
    .getByRole("button", { name: "End registration now", exact: true })
    .click();
  await expect(
    page.getByRole("status").filter({ hasText: "Registration closed" }),
  ).toBeVisible();
  expect(writes).toEqual([
    { action: "end-registration", expectedRevision: 4, confirmed: true },
  ]);

  await page.goto("/tournament-settings?section=registration&paused&ended");
  await expect(
    page.getByText("Registration closed", { exact: true }),
  ).toBeVisible();
  await expect(trigger).toHaveCount(0);
});

test("read-only save row keeps the action disabled", async ({ page }) => {
  await page.goto("/tournament-settings?readonly");
  await expect(
    page.locator(".general-settings .settings-save").getByRole("button"),
  ).toBeDisabled();
});

test("sends the edition FM policy with General settings", async ({ page }) => {
  await page.route("**/api/admin/tournaments/test-cup", (route) =>
    route.fulfill({ json: {} }),
  );
  await page.goto("/tournament-settings");
  const mode = page.getByRole("combobox", { name: /^FM mode/ });
  await expect(mode).toHaveValue("free_mod");
  await mode.selectOption("force_mod");
  await page.getByLabel("FM restrictions (optional)").fill("HD or HR");
  const [request] = await Promise.all([
    page.waitForRequest(
      (r) =>
        r.url().endsWith("/api/admin/tournaments/test-cup") &&
        r.method() === "POST",
    ),
    page
      .getByRole("button", { name: "Save general settings", exact: true })
      .click(),
  ]);
  expect(request.postDataJSON()).toMatchObject({
    action: "general",
    expectedRevision: 4,
    fmPolicy: { fmMode: "force_mod", fmRestrictions: "HD or HR" },
  });
});

test("keeps delivery details closed while showing the attention count", async ({
  page,
}) => {
  await page.goto("/tournament-settings?section=discord&deliveries");
  const summary = page
    .locator("summary")
    .filter({ hasText: "Recent Discord deliveries" });
  const delivery = page.getByRole("link", { name: /Synthetic delivery/ });
  await expect(summary).toContainText("1 Discord deliveries need review");
  await expect(delivery).toBeHidden();
  await summary.press("Enter");
  await expect(delivery).toBeVisible();
});
