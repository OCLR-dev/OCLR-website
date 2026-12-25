import { test, expect, type Locator } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";
import { fixedDecimal } from "../../src/lib/decimal-format";
import { historicalArchiveSchema } from "../../src/lib/historical-archive";
import { closeDb } from "../../src/db";
import { seedSession } from "./session";
import { seedEditions } from "../fixtures/editions";
import { edition } from "../fixtures/edition";
import { historicalArchive } from "../fixtures/historical-archive";
import { historicalSourceDetails } from "../fixtures/historical-source-details";
import { expectWorkflowFits } from "./responsive";

async function expectDirectoryArt(
  card: Locator,
  src: string,
  width: number,
  height: number,
) {
  await card.scrollIntoViewIfNeeded();
  const image = card.locator("img");
  await expect(image).toHaveAttribute("src", src);
  await expect(image).toHaveAttribute("width", String(width));
  await expect(image).toHaveAttribute("height", String(height));
  await expect
    .poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
  const current = await image.evaluate(
    (img: HTMLImageElement) => new URL(img.currentSrc).pathname,
  );
  expect(current).toMatch(
    new RegExp(
      "^/branding/responsive-artwork" +
        src.replace(".", "\\.") +
        "/(?:256|384|640|768)\\.webp$",
    ),
  );
}

test.describe("historical archive browser workflow", () => {
  test.skip(!process.env.TEST_DATABASE_URL, "Requires isolated PostgreSQL");
  test.setTimeout(120000);
  test.afterAll(async () => closeDb());
  test("confirms a historical substitute with unknown Tier and literal source", async ({
    page,
    context,
    isMobile,
  }) => {
    const slug = `substitute-test-${isMobile ? "mobile" : "desktop"}-${Date.now()}`;
    await seedEditions([
      {
        ...edition,
        slug,
        name: "Synthetic substitute archive",
        published: true,
        status: "completed",
        registration: null,
        archive: {
          ...historicalArchive,
          editionSlug: slug,
          formatVersion: 2,
          draftMode: "final-tiers",
          picks: [],
        },
      },
    ]);
    await context.addCookies([await seedSession(isMobile ? 70001 : 60001)]);
    await page.goto(`/admin/tournaments/${slug}/archive`);
    await page
      .locator("summary")
      .filter({ hasText: /^Confirm historical substitute$/ })
      .click();
    const form = page
      .locator("details")
      .filter({ has: page.getByLabel("Historical username", { exact: true }) });
    await expect(
      form.getByRole("button", {
        name: "Confirm historical substitute",
        exact: true,
      }),
    ).toBeDisabled();
    await form
      .getByLabel("Historical username", { exact: true })
      .fill("Synthetic substitute");
    await form.getByLabel("osu! ID", { exact: true }).fill("91991");
    await form.getByLabel("Team", { exact: true }).selectOption("alpha");
    await form.getByLabel("Roster source", { exact: true }).fill("TEAM!L42");
    await form
      .getByLabel("Identity confirmation source", { exact: true })
      .fill("Synthetic organizer approval");
    for (const theme of ["light", "dark"]) {
      await context.addCookies([
        { name: "oclr-theme", value: theme, domain: "127.0.0.1", path: "/" },
      ]);
      // Reopen the form after each independently rendered theme.
      await page.reload();
      await page
        .locator("summary")
        .filter({ hasText: /^Confirm historical substitute$/ })
        .click();
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(page.viewportSize()!.width);
    }
    await form
      .getByLabel("Historical username", { exact: true })
      .fill("Synthetic substitute");
    await form.getByLabel("osu! ID", { exact: true }).fill("91991");
    await form.getByLabel("Team", { exact: true }).selectOption("alpha");
    await form.getByLabel("Roster source", { exact: true }).fill("TEAM!L42");
    await form
      .getByLabel("Identity confirmation source", { exact: true })
      .fill("Synthetic organizer approval");
    await form
      .getByRole("button", {
        name: "Confirm historical substitute",
        exact: true,
      })
      .click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("91991");
    await expect(dialog).toContainText("revalidated unchanged");
    await dialog.getByRole("button", { name: "Confirm", exact: true }).click();
    await expect(dialog).not.toBeVisible();
    await page.reload();
    const saved = (
      await (await context.request.get(`/api/admin/tournaments/${slug}`)).json()
    ).edition;
    expect(saved.archive.players.at(-1)).toEqual({
      osuId: 91991,
      username: "Synthetic substitute",
      teamId: "alpha",
      role: "player",
      tier: null,
      source: "TEAM!L42",
    });
    expect(saved.archive.rosterReplacements).toBeUndefined();
    expect(saved.archive.matches).toEqual(historicalArchive.matches);
    await context.clearCookies();
    await page.goto(`/players/91991?edition=${slug}`);
    await expect(
      page.getByRole("heading", { name: "Synthetic substitute", exact: true }),
    ).toBeVisible();
    await expect(
      page
        .getByRole("heading", { name: "Synthetic substitute", exact: true })
        .getByRole("link"),
    ).toHaveAttribute("href", "https://osu.ppy.sh/users/91991/osu");
  });
  test("resolves a published unknown identity without reimporting competition history", async ({
    page,
    context,
    isMobile,
  }) => {
    const slug = `identity-test-${isMobile ? "mobile" : "desktop"}-${Date.now()}`;
    const archive = historicalSourceDetails(slug);
    await seedEditions([
      {
        ...edition,
        slug,
        name: "Synthetic identity archive",
        published: true,
        status: "completed",
        registration: null,
        archive,
      },
    ]);
    await context.addCookies([await seedSession(isMobile ? 70001 : 60001)]);
    await page.goto(`/admin/tournaments/${slug}/archive`);
    await expect(
      page.getByRole("button", {
        name: "Resolve archive identity",
        exact: true,
      }),
    ).toBeDisabled();
    await page
      .getByRole("textbox", { name: "osu! ID", exact: true })
      .fill("91991");
    await page
      .getByRole("textbox", {
        name: "Identity confirmation source",
        exact: true,
      })
      .fill("Synthetic organizer confirmation");
    for (const theme of ["light", "dark"]) {
      await context.addCookies([
        { name: "oclr-theme", value: theme, domain: "127.0.0.1", path: "/" },
      ]);
      await page.reload();
      await page
        .getByRole("textbox", { name: "osu! ID", exact: true })
        .fill("91991");
      await page
        .getByRole("textbox", {
          name: "Identity confirmation source",
          exact: true,
        })
        .fill("Synthetic organizer confirmation");
      expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(page.viewportSize()!.width);
      await page
        .getByRole("textbox", {
          name: "Identity confirmation source",
          exact: true,
        })
        .blur();
      await page.evaluate(() => window.scrollTo(0, 0));
    }
    await page
      .getByRole("button", { name: "Resolve archive identity", exact: true })
      .click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("Synthetic unknown captain · 91991");
    await dialog.getByRole("button", { name: "Confirm", exact: true }).click();
    await expect(dialog).not.toBeVisible();
    await page.reload();
    await expect(
      page.getByRole("heading", {
        name: "Resolve archive identity",
        exact: true,
      }),
    ).toHaveCount(0);
    const saved = (
      await (await context.request.get(`/api/admin/tournaments/${slug}`)).json()
    ).edition;
    expect(saved.published).toBe(true);
    expect(saved.archive.matches).toEqual(archive.matches);
    expect(
      saved.archive.players.find((p: { osuId: number }) => p.osuId === 91991),
    ).toMatchObject({
      username: "Synthetic unknown captain",
      teamId: "beta",
      role: "captain",
      tier: 0,
    });
    await context.clearCookies();
    await page.goto(`/tournaments/${slug}/players`);
    await expect(
      page.locator(`a[href="/players/91991?edition=${slug}"]`).first(),
    ).toBeVisible();
    await expect(
      page.getByText("Synthetic organizer confirmation", { exact: true }),
    ).toHaveCount(0);
  });
  test("approves a historical draw without selecting a winning team", async ({
    page,
    context,
    isMobile,
  }) => {
    const slug = `draw-test-${isMobile ? "mobile" : "desktop"}-${Date.now()}`;
    const archive = historicalSourceDetails(slug);
    archive.matches = [archive.matches[0]];
    archive.matches[0].review!.workingScore = [5, 5];
    await context.addCookies([await seedSession(isMobile ? 70001 : 60001)]);
    await seedEditions([
      {
        ...edition,
        slug,
        name: "Synthetic draw archive",
        published: false,
        status: "completed",
        registration: null,
        archive,
      },
    ]);
    await page.goto(`/admin/tournaments/${slug}/archive`);
    await page
      .getByRole("button", { name: "Approve reviewed matches", exact: true })
      .click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Confirm", exact: true })
      .click();
    await expect
      .poll(
        async () =>
          (
            await (
              await context.request.get(`/api/admin/tournaments/${slug}`)
            ).json()
          ).edition.archive.matches[0].review.status,
      )
      .toBe("approved");
    const saved = await (
      await context.request.get(`/api/admin/tournaments/${slug}`)
    ).json();
    expect(saved.edition.published).toBe(false);
    expect(saved.edition.archive.matches[0].score).toEqual([5, 5]);
    await page.goto(
      `/admin/tournaments/${slug}/archive/preview?section=match&id=${archive.matches[0].id}`,
    );
    await expect(page.locator('[data-winner="true"]')).toHaveCount(0);
    await page.goto(`/admin/tournaments/${slug}/settings`);
    await page.getByRole("tab", { name: "Publication", exact: true }).click();
    await page
      .getByRole("button", { name: "Publish tournament", exact: true })
      .click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Publish tournament", exact: true })
      .click();
    await expect
      .poll(
        async () =>
          (
            await (
              await context.request.get(`/api/admin/tournaments/${slug}`)
            ).json()
          ).edition.published,
      )
      .toBe(true);
    await context.clearCookies();
    for (const section of ["schedule", "bracket"]) {
      await page.goto(`/tournaments/${slug}/${section}`);
      await expect(page.locator('[data-winner="true"]')).toHaveCount(0);
      if (section === "schedule")
        await expect(page.locator(".event-score")).toContainText("5:5");
    }
  });
  for (const season of [3, 4])
    test(`shows S${season} original artwork and the saved four rule sections publicly`, async ({
      page,
      context,
      isMobile,
      baseURL,
    }) => {
      const slug = `s${season}-content-${isMobile ? "mobile" : "desktop"}-test`;
      const sections = JSON.parse(
        readFileSync(`docs/imports/s${season}-rules.json`, "utf8"),
      ).map((s: { title: string; content: string }) => ({
        heading: s.title,
        body: s.content,
      }));
      await seedEditions([
        {
          ...edition,
          slug,
          name: `S${season} public content verification`,
          season: String(season),
          status: "completed",
          published: true,
          registration: null,
          branding: { logo: null, keyVisual: null, background: null },
          archive: {
            ...historicalArchive,
            formatVersion: 2,
            editionSlug: slug,
            sourceUrl:
              season === 3
                ? "https://docs.google.com/spreadsheets/d/1o4asx7nZQTAWwNjK_TyB_aq2ZWD471BHAxcdLp-TPAo"
                : "https://docs.google.com/spreadsheets/d/1QqF8leIqov2l3loi92hFHu82HEuplb9Iau2zPNUcySk",
            sourceFacts: [
              {
                category: "review",
                label: "Private source",
                text: "Synthetic private appendix sentinel",
                source: "Synthetic evidence",
              },
            ],
          },
          rules: {
            version: `Synthetic S${season} saved version`,
            sections,
          },
        },
      ]);
      for (const theme of ["light", "dark"]) {
        await context.addCookies([
          { name: "oclr-theme", value: theme, url: baseURL! },
        ]);
        await page.goto("/tournaments");
        const card = page
          .locator(".edition-card")
          .filter({ has: page.locator(`a[href="/tournaments/${slug}"]`) });
        const width = season === 3 ? 994 : 1728;
        const height = season === 3 ? 621 : 1080;
        await expectDirectoryArt(
          card,
          `/archive/s${season}/key-visual.avif`,
          width,
          height,
        );
        await page.goto(`/tournaments/${slug}`);
        const visual = page.locator(".archive-key-visual img");
        await expect(visual).toHaveJSProperty("naturalWidth", width);
        await expect(visual).toHaveAttribute("height", String(height));
        await expect(
          page.getByText("Synthetic private appendix sentinel", {
            exact: true,
          }),
        ).toHaveCount(0);
        await expect(page.locator(".rules-article > section")).toHaveCount(4);
        expect(
          (
            await page
              .locator(
                ".rules-article > section h2, .rules-article > section h3",
              )
              .allTextContents()
          ).map((text) => text.replace(/^\d{2}/, "")),
        ).toEqual(sections.map((s: { heading: string }) => s.heading));
        for (let i = 0; i < sections.length; i++)
          expect(
            (
              await page
                .locator(".rules-article > section")
                .nth(i)
                .locator(".preserve-lines")
                .textContent()
            )?.trim(),
          ).toBe(sections[i].body);
        const pdf = await page.request.get(`/archive/s${season}/rules.pdf`);
        expect(pdf.ok()).toBe(true);
        expect((await pdf.body()).subarray(0, 4).toString()).toBe("%PDF");
        await expectWorkflowFits(page);
      }
    });
  test("shows S6 source artwork in the directory and its configured rule sections", async ({
    page,
    context,
    isMobile,
  }) => {
    const slug = `s6-rules-${isMobile ? "mobile" : "desktop"}-test-${Date.now()}`;
    const archive = historicalArchiveSchema.parse({
      ...JSON.parse(
        readFileSync("docs/imports/s6-confirmed-archive.json", "utf8"),
      ),
      editionSlug: slug,
    });
    const rules = JSON.parse(
      readFileSync("docs/imports/s6-configured-rules.json", "utf8"),
    );
    const summary =
      "osu! Chinese League Rookie — Season 6. 2021 年歷史賽事歸檔。";
    await context.addCookies([await seedSession(isMobile ? 70001 : 60001)]);
    await context.addCookies([
      { name: "oclr-theme", value: "dark", domain: "127.0.0.1", path: "/" },
      {
        name: "oclr-appearance",
        value: "default",
        domain: "127.0.0.1",
        path: "/",
      },
    ]);
    await seedEditions([
      {
        ...edition,
        slug,
        name: "S6 card and rules verification",
        season: "6",
        summary,
        branding: { logo: null, keyVisual: null, background: null },
        status: "completed",
        registration: null,
        published: true,
        archive,
        rules,
      },
    ]);
    await page.goto(`/admin/tournaments/${slug}/archive`);
    await page
      .getByRole("button", { name: "Approve reviewed matches", exact: true })
      .click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Confirm", exact: true })
      .click();
    await expect(page.getByRole("dialog")).not.toBeVisible();
    await expect(
      page.getByRole("button", {
        name: "Approve reviewed matches",
        exact: true,
      }),
    ).toHaveCount(0);
    const approved = await (
      await context.request.get(`/api/admin/tournaments/${slug}`)
    ).json();
    expect(approved.edition.published).toBe(true);
    expect(approved.edition.rules).toEqual(rules);
    expect(
      approved.edition.archive.matches.filter(
        (m: { score: unknown }) => m.score,
      ),
    ).toHaveLength(33);
    expect(
      approved.edition.archive.matches.flatMap(
        (m: { review: { games: unknown[] } }) => m.review.games,
      ),
    ).toEqual(archive.matches.flatMap((m) => m.review!.games));
    await page.locator("[data-archive-appendix] > summary").click();
    await expect(page.locator("[data-archive-appendix]")).toContainText("348");
    await page.goto("/tournaments");
    const card = page.locator(".edition-card").filter({
      has: page.locator(`a[href="/tournaments/${slug}"]`),
    });
    expect(approved.edition.summary).toBe(summary);
    await expectDirectoryArt(card, "/archive/s6/key-visual.webp", 1920, 1080);
    await expect(card.getByRole("heading")).toHaveText("Season 6");
    await expect(card.getByRole("link", { name: "Schedule" })).toHaveAttribute(
      "href",
      `/tournaments/${slug}/schedule`,
    );
    await card.getByRole("link", { name: /^View tournament: / }).click();
    await expect(page.locator(".rules-article > section")).toHaveCount(4);
    for (const section of rules.sections)
      await expect(page.locator(".rules-article")).toContainText(section.body);
    await expect(page.locator(".rules-article")).toContainText(
      "【已废止的原提案；原规则文档中已划除】",
    );
    await expectWorkflowFits(page);
    await expect(
      page.getByRole("heading", { name: "Review source records" }),
    ).toHaveCount(0);
    await page.goto(`/tournaments/${slug}/schedule`);
    await expect(
      page.getByText("No recorded matches.", { exact: true }),
    ).toHaveCount(0);
    await expect(page.locator(".event-matches tbody tr")).toHaveCount(33);
    await expect(
      page.locator('.event-matches tr[data-recorded="true"]'),
    ).toHaveCount(33);
    await expect(page.locator("#row-mp-84398168 .event-score")).toContainText(
      "3:5",
    );
    await expect(page.locator("#row-mp-85503945 .event-score")).toContainText(
      "2:6",
    );
    await expect(page.locator("#row-mp-85503945")).toContainText(
      "MP room opened",
    );
    await expect(page.locator("#row-mp-85503945")).not.toContainText(
      "Unconfirmed records",
    );
    await page
      .getByRole("heading", { name: "Match information", exact: true })
      .scrollIntoViewIfNeeded();
    await expectWorkflowFits(page);
    await page.goto(`/tournaments/${slug}/results`);
    await expect(page).toHaveURL(new RegExp(`/schedule\\?status=recorded$`));
    await expect(page.locator(".event-matches tbody tr")).toHaveCount(33);
    await page.goto(`/tournaments/${slug}/matches/mp-85503945`);
    await expect(page.locator(".archive-score-team strong")).toHaveText([
      "2",
      "6",
    ]);
    await expect(
      page.getByRole("heading", { name: "Review source records" }),
    ).toHaveCount(0);
    await expect(
      page.locator('.archive-score-team[data-winner="true"]'),
    ).toHaveCount(1);
    await expect(
      page.getByText("All import fields", { exact: true }),
    ).toHaveCount(0);
    const guest = await context.browser()!.newContext();
    const guestPage = await guest.newPage();
    await guestPage.goto(
      `${new URL(page.url()).origin}/tournaments/${slug}/schedule`,
    );
    await expect(guestPage.locator(".event-matches tbody tr")).toHaveCount(33);
    await guest.close();
    await page.goto(`/admin/tournaments/${slug}/settings`);
    await expect(
      page
        .getByLabel("Square logo")
        .locator('option[value="/archive/s6/key-visual.webp"]'),
    ).toHaveCount(1);
    await expect(
      page
        .getByLabel("Key visual")
        .locator('option[value="/archive/s6/key-visual.webp"]'),
    ).toHaveCount(1);
  });
  test("imports the complete S6 review package privately without resolving pending interpretations", async ({
    page,
    context,
    isMobile,
  }) => {
    const slug = `s6-${isMobile ? "mobile" : "desktop"}-test-${Date.now()}`;
    const archive = historicalArchiveSchema.parse({
      ...JSON.parse(readFileSync("docs/imports/s6-archive.json", "utf8")),
      editionSlug: slug,
    });
    await context.addCookies([await seedSession(isMobile ? 70001 : 60001)]);
    await seedEditions([
      {
        ...edition,
        slug,
        name: "S6 private import verification",
        season: "6",
        published: false,
        status: "completed",
        registration: null,
      },
    ]);
    await page.goto(`/admin/tournaments/${slug}/archive`);
    await page.getByLabel("Archive JSON file", { exact: true }).setInputFiles({
      name: "s6-archive.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(archive, null, 2)),
    });
    await page
      .getByRole("button", { name: "Validate and review archive" })
      .click();
    await expect(
      page.getByRole("heading", { name: "Review source records" }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Save archive draft", exact: true })
      .click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Confirm", exact: true })
      .click();
    await expect(page.getByRole("status")).toContainText("Archive draft saved");
    const saved = await (
      await context.request.get(`/api/admin/tournaments/${slug}`)
    ).json();
    expect(saved.edition.published).toBe(false);
    expect(saved.edition.archive).toEqual(archive);
    await page.goto(
      `/admin/tournaments/${slug}/archive/preview?section=match&id=mp-84398168`,
    );
    await expect(
      page.getByText("Unconfirmed records · 3 : 5", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Review source records" }),
    ).toHaveCount(0);
    await page.goto(
      `/admin/tournaments/${slug}/archive/preview?section=match&id=mp-85503945`,
    );
    await expect(
      page.getByText("Unconfirmed records · 2 : 5", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Review source records" }),
    ).toHaveCount(0);
    await page.goto(`/admin/tournaments/${slug}/archive`);
    await page.locator("[data-archive-appendix] > summary").click();
    await expect(page.locator("[data-archive-appendix]")).toContainText(
      "實際可能為 2:6，待確認",
    );
    await expectWorkflowFits(page);
    await page.goto(`/admin/tournaments/${slug}/archive/preview?section=teams`);
    await expect(page.getByText("Fushimi Rio", { exact: true })).toBeVisible();
    await expect(page.getByText("VICE", { exact: true })).toHaveCount(12);
    // Both team K identities are confirmed in the source package (#629).
    for (const [name, id] of [
      ["Name-Less-", 8425774],
      ["PhantoMPainN", 14947596],
    ] as const) {
      await expect(
        page.getByRole("link", { name: `OCLR profile: ${name}`, exact: true }),
      ).toHaveAttribute(
        "href",
        `/admin/tournaments/${slug}/archive/preview?section=players&id=${id}`,
      );
    }
    await expect(page.getByRole("link", { name: /Fushimi Rio/ })).toHaveCount(
      0,
    );
    await page.goto(
      `/admin/tournaments/${slug}/archive/preview?section=pool&id=es`,
    );
    await expect(page.locator(".archive-map-item")).toHaveCount(19);
    await expect(page.locator(".map-open-button").first()).toHaveText(
      "Not recorded",
    );
    const guest = await context.browser()!.newContext();
    expect(
      (
        await guest.request.get(
          `${new URL(page.url()).origin}/tournaments/${slug}`,
        )
      ).status(),
    ).toBe(404);
    await guest.close();
  });
  test("preserves unknown identities, replacement evidence and pending scores in a private draft", async ({
    page,
    context,
    isMobile,
  }) => {
    const slug = `source-${isMobile ? "mobile" : "desktop"}-test-${Date.now()}`;
    const archive = historicalSourceDetails(slug);
    await context.addCookies([await seedSession(isMobile ? 70001 : 60001)]);
    await seedEditions([
      {
        ...edition,
        slug,
        name: "Synthetic source archive",
        season: "6",
        published: false,
        status: "completed",
        registration: null,
      },
    ]);
    await page.goto(`/admin/tournaments/${slug}/archive`);
    await page.getByLabel("Archive JSON file", { exact: true }).setInputFiles({
      name: "source-archive.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(archive)),
    });
    await page
      .getByRole("button", { name: "Validate and review archive" })
      .click();
    await expect(
      page.getByRole("heading", { name: "Review source records" }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Save archive draft", exact: true })
      .click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Confirm", exact: true })
      .click();
    await expect(page.getByRole("status")).toContainText("Archive draft saved");
    const saved = await (
      await context.request.get(`/api/admin/tournaments/${slug}`)
    ).json();
    expect(saved.edition.published).toBe(false);
    expect(saved.edition.archive).toEqual(archive);
    await page.goto(`/admin/tournaments/${slug}/archive/preview`);
    await expect(
      page.getByText("Private archive preview", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("Synthetic raw qualifier", { exact: true }),
    ).toHaveCount(0);
    await page.goto(`/admin/tournaments/${slug}/archive/preview?section=teams`);
    await expect(
      page.getByText("Synthetic unknown captain", { exact: true }),
    ).toBeVisible();
    await expect(page.getByText("VICE", { exact: true })).toBeVisible();
    await expect(
      page.getByText(
        "Synthetic replacement history; dates and membership are unknown.",
      ),
    ).toBeVisible();
    expect(
      await page
        .locator('a[href*="91005"],a[href*="91006"],a[href*="null"]')
        .count(),
    ).toBe(0);
    await page.goto(
      `/admin/tournaments/${slug}/archive/preview?section=match&id=${archive.matches[0].id}`,
    );
    await expect(
      page.getByText("Unconfirmed records · 3 : 5", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText(
        "Synthetic post-match TB hypothesis, awaiting confirmation.",
        { exact: true },
      ),
    ).toHaveCount(0);
    await page.goto(`/admin/tournaments/${slug}/archive`);
    await page.locator("[data-archive-appendix] > summary").click();
    await page.getByText("Synthetic raw qualifier", { exact: true }).click();
    await expect(
      page.getByRole("cell", { name: "1234567", exact: true }),
    ).toBeVisible();
    await expect(page.locator("[data-archive-appendix]")).toContainText(
      "Synthetic post-match TB hypothesis, awaiting confirmation.",
    );
    await page.goto(
      `/admin/tournaments/${slug}/archive/preview?section=mappools`,
    );
    const unknown = page.locator("#map-NM1");
    await expect(unknown.getByRole("heading")).toHaveText("Not recorded");
    await expect(
      unknown.getByRole("link", {
        name: "Open on osu! · NM1: Not recorded",
        exact: true,
      }),
    ).toHaveAttribute("href", "https://osu.ppy.sh/beatmaps/123456");
    const guest = await context.browser()!.newContext();
    expect(
      (
        await guest.request.get(
          `${new URL(page.url()).origin}/tournaments/${slug}`,
        )
      ).status(),
    ).toBe(404);
    expect(
      (
        await guest.request.get(
          `${new URL(page.url()).origin}/admin/tournaments/${slug}/archive/preview`,
          { maxRedirects: 0 },
        )
      ).status(),
    ).not.toBe(200);
    await guest.close();
    await expectWorkflowFits(page);
  });
  test("reviews private import, explicitly publishes, and keeps every detail in its edition", async ({
    page,
    context,
    isMobile,
  }) => {
    const slug = `history-${isMobile ? "mobile" : "desktop"}-test-${Date.now()}`;
    const archive = { ...historicalArchive, editionSlug: slug };
    await context.addCookies([await seedSession(isMobile ? 70001 : 60001)]);
    await seedEditions([
      {
        ...edition,
        slug,
        name: "Synthetic historical season",
        season: "9",
        published: false,
        status: "completed",
        registration: null,
      },
    ]);
    const endpoint = `/api/admin/tournaments/${slug}`;
    await page.goto(`/admin/tournaments/${slug}/archive`);
    await page.getByLabel("Archive JSON file", { exact: true }).setInputFiles({
      name: "synthetic-archive.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(archive)),
    });
    await page
      .getByRole("button", { name: "Validate and review archive" })
      .click();
    await expect(
      page.getByRole("heading", { name: "Review source records" }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: "Save archive draft", exact: true })
      .click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Confirm", exact: true })
      .click();
    await expect(page.getByRole("status")).toContainText("Archive draft saved");
    const saved = await (await context.request.get(endpoint)).json();
    expect(saved.edition.published).toBe(false);
    expect(saved.edition.archive).toEqual(archive);
    await page
      .getByRole("link", { name: "Open saved archive preview" })
      .click();
    await expect(
      page.getByText("Private archive preview", { exact: true }),
    ).toBeVisible();
    await expect(page.locator(".historical-archive")).not.toContainText(
      "Sources and coverage",
    );
    await expect(
      page.locator(`.historical-archive a[href="${archive.sourceUrl}"]`),
    ).toHaveCount(0);
    await page.getByRole("link", { name: "Staff", exact: true }).click();
    await expect(page).toHaveURL(/archive\/preview\?section=staff$/);
    await expect(page.locator(".archive-staff")).toContainText(
      "Historical Host",
    );
    await expect(page.locator(".archive-staff")).not.toContainText("Staff!A2");
    await page
      .getByRole("link", { name: "Archive overview", exact: true })
      .click();
    await page.getByRole("link", { name: "Teams", exact: true }).last().click();
    await page
      .getByRole("link", { name: "Synthetic Alpha", exact: true })
      .first()
      .click();
    await expect(
      page
        .getByRole("heading", { name: "Synthetic Alpha", exact: true })
        .first(),
    ).toBeVisible();
    await expect(page).toHaveURL(
      new RegExp(`/admin/tournaments/${slug}/archive/preview`),
    );
    await page.goto(
      `/admin/tournaments/${slug}/archive/preview?section=players`,
    );
    await page
      .getByRole("searchbox", { name: "Search players", exact: true })
      .fill("91003");
    await expect(page.locator(".archive-player-card")).toHaveCount(1);
    await expect(
      page.getByRole("link", {
        name: "OCLR profile: Historical Player",
        exact: true,
      }),
    ).toHaveAttribute(
      "href",
      `/admin/tournaments/${slug}/archive/preview?section=players&id=91003`,
    );
    await page.goto(
      `/admin/tournaments/${slug}/archive/preview?section=mappools`,
    );
    await expect(page.locator(".archive-map-item")).toHaveCount(2);
    await page
      .getByRole("navigation", { name: "Mappool stages" })
      .getByRole("button")
      .click();
    await expect(page).toHaveURL(
      (url) =>
        url.pathname === `/admin/tournaments/${slug}/archive/preview` &&
        url.searchParams.get("section") === "mappools" &&
        url.searchParams.get("pool") === "final",
    );
    await expect(page.locator(".archive-map-item")).toHaveCount(2);
    await page.goto(
      `/admin/tournaments/${slug}/archive/preview?section=schedule`,
    );
    await page
      .getByLabel("Match status", { exact: true })
      .selectOption("unconfirmed");
    await expect(page.locator(".event-matches tbody tr")).toHaveCount(1);
    await expect(
      page
        .locator(".event-matches")
        .getByText("Unconfirmed alternative", { exact: true }),
    ).toBeVisible();
    const guest = await context.browser()!.newContext();
    expect(
      (
        await guest.request.get(
          `${new URL(page.url()).origin}/tournaments/${slug}/staff`,
        )
      ).status(),
    ).toBe(404);
    expect(
      (
        await guest.request.get(
          `${new URL(page.url()).origin}/tournaments/${slug}`,
        )
      ).status(),
    ).toBe(404);
    expect(
      (
        await guest.request.get(
          `${new URL(page.url()).origin}/api/admin/tournaments/${slug}`,
        )
      ).ok(),
    ).toBe(false);
    await guest.close();
    const denied = await context.request.post(endpoint, {
      data: {
        action: "publication",
        expectedRevision: 1,
        confirmed: true,
        published: true,
      },
      headers: { Origin: "https://wrong.example" },
    });
    expect(denied.status()).toBe(403);
    await page.goto(`/admin/tournaments/${slug}/settings?tab=publication`);
    await page.getByRole("tab", { name: "Publication", exact: true }).click();
    await page
      .getByRole("button", { name: "Publish tournament", exact: true })
      .click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Publish tournament", exact: true })
      .click();
    await expect
      .poll(
        async () =>
          (await (await context.request.get(endpoint)).json()).edition
            .published,
      )
      .toBe(true);
    await context.clearCookies();
    await context.addCookies([
      { name: "oclr-locale", value: "en", domain: "127.0.0.1", path: "/" },
    ]);
    await page.goto("/tournaments");
    await expect(
      page.getByRole("heading", { name: "Historical seasons" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Current tournaments" }),
    ).toBeVisible();
    await page.goto(`/tournaments/${slug}`);
    if (isMobile)
      await page.getByRole("button", { name: /Tournament menu/ }).click();
    await page
      .getByRole("navigation", { name: "Tournament navigation" })
      .getByRole("link", { name: "Staff", exact: true })
      .click();
    await expect(page).toHaveURL(new RegExp(`/tournaments/${slug}/staff$`));
    await expect(
      page.getByRole("heading", { name: "Staff", exact: true }),
    ).toBeVisible();
    if (isMobile)
      await page.getByRole("button", { name: /Tournament menu/ }).click();
    await expect(
      page
        .getByRole("navigation", { name: "Tournament navigation" })
        .getByRole("link", { name: "Staff", exact: true }),
    ).toHaveAttribute("aria-current", "page");
    await expect(
      page.getByRole("link", { name: "Historical Host", exact: true }),
    ).toHaveAttribute("href", "https://osu.ppy.sh/users/91005");
    await expect(
      page.getByRole("link", {
        name: "OCLR profile for Historical Host",
        exact: true,
      }),
    ).toHaveAttribute("href", "/players/91005#historical-staff-history");
    expect(
      (await context.request.get("/tournaments/test-cup/staff")).status(),
    ).toBe(404);
    for (const appearance of ["default", "cute-pastel", "swiss-minimal"]) {
      for (const theme of ["light", "dark"]) {
        await context.addCookies([
          {
            name: "oclr-appearance",
            value: appearance,
            domain: "127.0.0.1",
            path: "/",
          },
          { name: "oclr-theme", value: theme, domain: "127.0.0.1", path: "/" },
        ]);
        await page.goto(`/tournaments/${slug}`);
        await expect(
          page.getByRole("heading", {
            name: "Synthetic historical season",
            exact: true,
          }),
        ).toBeVisible();
        await expect(
          page.locator(`.historical-archive a[href="${archive.sourceUrl}"]`),
        ).toHaveCount(0);
        await expect(page.locator(".historical-archive")).not.toContainText(
          "Sources and coverage",
        );
        expect((await new AxeBuilder({ page }).analyze()).violations).toEqual(
          [],
        );
      }
    }
    const staffLink = page
      .getByRole("navigation", { name: "Tournament navigation" })
      .getByRole("link", { name: "Staff", exact: true });
    if (isMobile)
      await page.getByRole("button", { name: /Tournament menu/ }).click();
    await expect(staffLink).toHaveAttribute(
      "href",
      `/tournaments/${slug}/staff`,
    );
    await staffLink.click();
    if (isMobile)
      await page.getByRole("button", { name: /Tournament menu/ }).click();
    await expect(staffLink).toHaveAttribute("aria-current", "page");
    await expect(page.locator(".archive-staff")).toContainText(
      "Historical Host",
    );
    await page.goto(`/tournaments/${slug}`);
    await expectWorkflowFits(page);
    await page.goto(`/tournaments/${slug}/teams/alpha`);
    await expect(page.locator(".historical-archive")).not.toContainText(
      archive.teams[0].source,
    );
    const profile = page.getByRole("link", {
      name: "OCLR profile: Historical Player",
      exact: true,
    });
    await expect(profile).toHaveAttribute(
      "href",
      `/players/91003?edition=${slug}`,
    );
    await profile.focus();
    await profile.press("Enter");
    await expect(page).toHaveURL(
      new RegExp(`/players/91003\\?edition=${slug}$`),
    );
    await expect(page.getByText("Tier 1", { exact: true })).toBeVisible();
    await expect(page.getByRole("main")).not.toContainText(
      archive.players.find((p) => p.osuId === 91003)!.source,
    );
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto(`/tournaments/${slug}/players`);
    const coachCard = page
      .locator('.archive-player-card[data-role="coach"]')
      .first();
    await expect(coachCard).toContainText("Coach");
    await expect(coachCard.locator(".archive-player-name a")).toHaveAttribute(
      "href",
      /^https:\/\/osu\.ppy\.sh\/users\/\d+\/osu$/,
    );
    await expect(
      coachCard.locator(".archive-player-avatar > a"),
    ).toHaveAttribute("href", /^https:\/\/osu\.ppy\.sh\/users\/\d+\/osu$/);
    const idBadge = coachCard.locator(".archive-player-id");
    await expect(idBadge).toContainText(/#\d+/);
    await expect(idBadge).toHaveJSProperty("tagName", "BUTTON");
    await idBadge.click();
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toBe(String(archive.players.find((p) => p.role === "coach")!.osuId));
    await expect(idBadge).toHaveClass(/profile-id-badge--copied/);
    await expect(page).toHaveURL(new RegExp(`/tournaments/${slug}/players$`));
    await expect(
      coachCard.locator(".archive-player-card-link"),
    ).toHaveAttribute("href", new RegExp(`/players/\\d+\\?edition=${slug}$`));
    await expect(
      page.locator(".archive-player-card img").first(),
    ).toHaveAttribute("src", /\/api\/osu-images\/avatar\/91001/);
    await expectWorkflowFits(page);
    await page.goto(`/tournaments/${slug}/results`);
    await expect(page).toHaveURL(new RegExp(`/schedule\\?status=recorded$`));
    await expect(
      page.getByText("Unconfirmed alternative", { exact: true }),
    ).toHaveCount(0);
    await page
      .locator(".event-matches")
      .getByRole("link", { name: "Historical Final", exact: true })
      .click();
    await expect(page.getByRole("link", { name: "MP 1" })).toHaveAttribute(
      "href",
      "https://osu.ppy.sh/community/matches/123456",
    );
    await page.goto(`/tournaments/${slug}/schedule`);
    await expect(page.locator(".event-matches tbody tr")).toHaveCount(1);
    await expect(
      page.getByRole("button", { name: /Unconfirmed records/ }),
    ).toHaveCount(0);
    await expect(
      page.getByText("Unconfirmed alternative", { exact: true }),
    ).toHaveCount(0);
    await page.getByLabel("Rounds", { exact: true }).selectOption("Final");
    await expect(page.locator(".event-matches tbody tr")).toHaveCount(1);
    await expectWorkflowFits(page);
    await page.goto(`/tournaments/${slug}/draft`);
    await expect(
      page.getByRole("heading", { name: "Round 1", exact: true }),
    ).toBeVisible();
    await expect(page.locator(".archive-draft-picks li")).toHaveCount(1);
    await expectWorkflowFits(page);
    await page.goto(`/tournaments/${slug}/bracket`);
    await page.getByRole("button", { name: "Knockout", exact: true }).click();
    await expect(page.locator(".bracket-round")).toHaveCount(1);
    await expect(
      page.locator('.bracket-frame [data-match-id="one"]'),
    ).toBeVisible();
    await expect(
      page.locator('.bracket-frame [data-match-id="alternative"]'),
    ).toHaveCount(0);
    await expectWorkflowFits(page);
    await page.goto(`/tournaments/${slug}/mappools/final`);
    await expect(page.locator(".map-card-values").first()).toContainText(
      "2:03",
    );
    await page.getByRole("tab", { name: "TB", exact: true }).click();
    const unresolved = page.locator(".archive-map-item");
    await expect(unresolved).toHaveCount(1);
    await expect(unresolved.locator(".map-card-id")).toHaveCount(0);
    await expect(
      unresolved.getByRole("button", { name: "Open replay player · TB1" }),
    ).toBeDisabled();
    await unresolved
      .getByRole("button", { name: "Download mirror · TB1" })
      .click();
    const mirrors = unresolved.locator(".beatmap-actions").getByRole("link");
    await expect(mirrors).toHaveCount(3);
    expect(
      await mirrors.evaluateAll((links) =>
        links.map((link) => link.getAttribute("href")),
      ),
    ).toEqual([
      "https://beatconnect.io/?q=Conflicting+source+entry",
      "https://osu.sayobot.cn/home?search=Conflicting+source+entry",
      "https://catboy.best/search",
    ]);
    await page.keyboard.press("Escape");
    await expect(unresolved.locator(".beatmap-mirror-menu")).toBeHidden();
    await expect(unresolved.locator(".map-card-star")).toHaveText("— ★");
    await expect(unresolved.locator(".map-card-values")).toContainText("— BPM");
    for (const label of ["CS", "AR", "OD"])
      await expect(unresolved.locator(".map-card-values")).toContainText(
        `${label} —`,
      );
    await expect(unresolved.getByRole("heading")).toHaveText(
      "Conflicting source entry",
    );
    await expect(unresolved.locator(".map-open-button")).toHaveCount(0);
    await page
      .getByRole("button", { name: "Compact table", exact: true })
      .click();
    const unresolvedRow = page.locator(".mappool-sheet tbody tr");
    await expect(unresolvedRow).toHaveCount(1);
    await expect(unresolvedRow).toContainText("Beatmap ID unresolved");
    await expect(unresolvedRow.locator(".mappool-extra")).toHaveText([
      "— ★",
      "—",
      "—",
      "—",
      "—",
      "—",
    ]);
    await expect(unresolvedRow.locator(".map-open-button")).toHaveCount(0);
    await page.getByRole("tab", { name: "All mods", exact: true }).click();
    await expectWorkflowFits(page);
    for (const path of ["bracket", "draft", "rules", "awards"]) {
      expect(
        (
          await page.goto(
            path === "rules"
              ? `/tournaments/${slug}#rules`
              : `/tournaments/${slug}/${path}`,
          )
        )?.status(),
      ).toBe(200);
    }
    // A legacy pool path redirects to the selector. An unknown pool falls
    // back to the edition's first published pool and repairs the address.
    const missingPool = `/tournaments/${slug}/mappools/missing`;
    const redirect = await context.request.get(missingPool, {
      maxRedirects: 0,
    });
    expect(redirect.status()).toBe(307);
    expect(new URL(redirect.headers().location, page.url()).href).toBe(
      new URL(`/tournaments/${slug}/mappools?pool=missing`, page.url()).href,
    );
    await page.goto(missingPool);
    await expect(page).toHaveURL(
      `/tournaments/${slug}/mappools?pool=historical-final-pool`,
    );
    await expect(
      page.getByRole("button", { name: "Historical Final Pool", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".archive-map-item")).toHaveCount(2);
    for (const path of [
      "teams/missing",
      "matches/missing",
      "matches/alternative",
    ]) {
      expect((await page.goto(`/tournaments/${slug}/${path}`))?.status()).toBe(
        404,
      );
    }
    for (const locale of ["zh-Hans", "zh-Hant"]) {
      await context.addCookies([
        { name: "oclr-locale", value: locale, domain: "127.0.0.1", path: "/" },
      ]);
      await page.goto(`/tournaments/${slug}/players`);
      await expect(
        page.getByText(locale === "zh-Hant" ? "歷史歸檔" : "历史归档", {
          exact: true,
        }),
      ).toBeVisible();
      await expect(
        page
          .locator(".archive-player-card")
          .getByText("Captain", { exact: true }),
      ).toHaveCount(2);
      const search = page.getByRole("searchbox", {
        name: locale === "zh-Hant" ? "搜尋選手" : "搜索选手",
        exact: true,
      });
      await search.fill("91003");
      await expect(page.locator(".archive-player-card")).toHaveCount(1);
      await page.goto(`/tournaments/${slug}/staff`);
      await expect(
        page.getByRole("heading", {
          name: locale === "zh-Hant" ? "工作人員" : "工作人员",
          exact: true,
        }),
      ).toBeVisible();
      await expect(page.locator(".archive-staff")).toContainText(
        "Historical Host",
      );
    }
  });
  test("renders the complete S9 archive across appearances without inventing results", async ({
    page,
    context,
    isMobile,
  }) => {
    const slug = `s9-design-${isMobile ? "mobile" : "desktop"}-${Date.now()}`;
    const archive = historicalArchiveSchema.parse({
      ...JSON.parse(readFileSync("docs/imports/s9-archive.json", "utf8")),
      editionSlug: slug,
    });
    await seedEditions([
      {
        ...edition,
        slug,
        name: "S9 archive design verification",
        branding: { ...edition.branding, logo: "/archive/s9/thumbnail.webp" },
        season: "9",
        published: true,
        status: "completed",
        registration: null,
        archive,
      },
    ]);
    await page.setViewportSize({ width: isMobile ? 390 : 1440, height: 1000 });
    for (const appearance of ["default", "cute-pastel", "swiss-minimal"])
      for (const theme of ["light", "dark"]) {
        await context.addCookies([
          {
            name: "oclr-appearance",
            value: appearance,
            domain: "127.0.0.1",
            path: "/",
          },
          { name: "oclr-theme", value: theme, domain: "127.0.0.1", path: "/" },
        ]);
        await page.goto("/tournaments");
        const card = page
          .locator(".edition-card")
          .filter({ has: page.locator(`a[href="/tournaments/${slug}"]`) });
        await card.scrollIntoViewIfNeeded();
        const thumbnail = card.locator(".edition-art img");
        await expect(thumbnail).toHaveAttribute(
          "src",
          "/archive/s9/thumbnail.webp",
        );
        await expect
          .poll(() =>
            thumbnail.evaluate((element) => {
              const image = element as HTMLImageElement;
              return image.naturalWidth
                ? new URL(image.currentSrc).pathname
                : null;
            }),
          )
          .toMatch(
            /^\/branding\/responsive-artwork\/archive\/s9\/thumbnail\.webp\/\d+\.webp$/,
          );
        const bounds = await thumbnail.boundingBox();
        expect(bounds!.width / bounds!.height).toBeCloseTo(16 / 9, 2);
        for (const path of [
          "schedule",
          "players",
          "draft",
          "bracket",
          "mappools",
          "staff",
          "rules",
        ]) {
          await page.goto(
            path === "rules"
              ? `/tournaments/${slug}#rules`
              : `/tournaments/${slug}/${path}`,
          );
          if (path === "schedule") {
            await expect(page.locator(".event-matches tbody tr")).toHaveCount(
              22,
            );
            await expect(
              page.getByRole("button", { name: /Unconfirmed records/ }),
            ).toHaveCount(0);
          } else if (path === "rules") {
            await expect(page.locator(".rules-article > section")).toHaveCount(
              8,
            );
            await expect(page.locator(".rules-illustration img")).toHaveCount(
              2,
            );
            await expect(page.locator(".rules-version")).toContainText("v1.2");
            await expect(page.locator(".rules-article")).toContainText(
              "没有总决赛reset！",
            );
            await expect(page.locator(".rules-article")).not.toContainText(
              "Synthetic rules",
            );
            for (const image of await page
              .locator(".rules-illustration img")
              .all()) {
              await image.scrollIntoViewIfNeeded();
              await expect
                .poll(() =>
                  image.evaluate(
                    (img) => (img as HTMLImageElement).naturalWidth,
                  ),
                )
                .toBeGreaterThan(0);
            }
            await page
              .locator(".rules-article h2")
              .first()
              .scrollIntoViewIfNeeded();
          } else if (path === "players") {
            const morePlayers = page.getByRole("button", {
              name: "Show more players",
            });
            await expect(page.locator(".archive-player-card")).toHaveCount(40);
            await morePlayers.click();
            await expect(page.locator(".archive-player-card")).toHaveCount(76);
            await expect(morePlayers).toHaveCount(0);
            await expect(page.locator('[data-role="coach"]')).toHaveCount(8);
            const search = page.getByRole("searchbox", {
              name: "Search players",
              exact: true,
            });
            await search.fill("  VIALVISTAS  ");
            await expect(page.locator(".archive-player-card")).toHaveCount(1);
            await expect(page.locator(".archive-player-card")).toContainText(
              "9697708",
            );
            await search.fill("9697708");
            await expect(page.locator(".archive-player-card")).toHaveCount(1);
            await search.fill(archive.teams[0].name);
            await expect(page.locator(".archive-player-card")).toHaveCount(9);
            await search.fill("missing synthetic identity");
            await expect(page.locator(".archive-player-card")).toHaveCount(0);
            await expect(
              page.getByText("No players match your search.", { exact: true }),
            ).toBeVisible();
            await search.fill("");
            await expect(page.locator(".archive-player-card")).toHaveCount(40);
            await morePlayers.click();
            await expect(page.locator(".archive-player-card")).toHaveCount(76);
          } else if (path === "draft") {
            await expect(page.locator(".archive-draft-round")).toHaveCount(7);
            await expect(page.locator(".archive-draft-picks li")).toHaveCount(
              56,
            );
          } else if (path === "staff") {
            await expect(page.locator(".archive-staff section")).toHaveCount(8);
            await expect(
              page.locator(".archive-staff .public-staff-list > li"),
            ).toHaveCount(19);
            for (const person of archive.staff) {
              await expect(
                page
                  .locator(".archive-staff")
                  .getByRole("link", { name: person.username, exact: true }),
              ).toHaveAttribute(
                "href",
                `https://osu.ppy.sh/users/${person.osuId}`,
              );
              await expect(page.locator(".archive-staff")).not.toContainText(
                person.source,
              );
            }
          } else if (path === "mappools") {
            await expect(page.locator(".archive-map-item")).toHaveCount(19);
            await expect(
              page
                .getByRole("navigation", { name: "Mappool stages" })
                .getByRole("button"),
            ).toHaveCount(4);
            await expect(page.locator(".archive-pool-source")).toHaveCount(0);
          } else {
            await page
              .getByRole("button", { name: "Knockout", exact: true })
              .click();
            await expect(page.locator(".bracket-archive-notice")).toHaveText(
              "Recorded appearance only (unconfirmed progression)",
            );
            const canvas = page.getByRole("region", {
              name: "Match path bracket; scroll horizontally",
            });
            await expect(canvas).toBeVisible();
            await expect(canvas.locator(".match-card")).toHaveCount(10);
            for (const match of archive.matches.slice(12)) {
              const card = canvas.locator(`[data-match-id="${match.id}"]`);
              // An unscored alternative must not become a fabricated result.
              if (!match.score) {
                await expect(card).toHaveCount(0);
                continue;
              }
              await expect(card).toHaveCount(1);
              await expect(card.getByRole("heading")).toHaveText(match.label);
              await expect(
                card.getByRole("link", { name: "Match details", exact: true }),
              ).toHaveAttribute(
                "href",
                `/tournaments/${slug}/matches/${match.label}`,
              );
              await expect(card.locator(".match-score")).toHaveText(
                match.score.map(String),
              );
            }
            await expect(canvas.locator("svg path").first()).toBeVisible();
            await expect(page.locator(".bracket-source-details")).toHaveCount(
              0,
            );
            const track = page.getByRole("combobox", { name: "Track team" });
            const team = archive.teams[0];
            await track.selectOption({ label: team.name });
            const active = canvas.locator('.match-card[data-active="true"]');
            await expect(active.locator("h3")).toHaveText(["14", "18"]);
            await expect(canvas.locator('[data-team-focus="true"]')).toHaveText(
              [new RegExp(team.name), new RegExp(team.name)],
            );
            await expect(
              canvas.locator('.bracket-connector-path[data-active="true"]'),
            ).toHaveCount(1);
            await expect(canvas.locator(".match-card")).toHaveCount(10);
            await track.selectOption({ label: "All teams" });
            await expect(active).toHaveCount(0);
            await expect(canvas.locator("svg path").first()).toBeVisible();
            await page
              .getByRole("button", { name: "GROUP STAGE", exact: true })
              .click();
            for (const label of ["A", "B"]) {
              await page
                .getByRole("button", { name: label, exact: true })
                .click();
              const cards = page.locator(".bracket-group-grid .match-card");
              await expect(cards).toHaveCount(6);
              if (appearance === "default")
                expect(
                  (await new AxeBuilder({ page }).analyze()).violations,
                ).toEqual([]);
              await expect(page.locator(".bracket-connectors")).toHaveCount(0);
              const first = await cards.nth(0).boundingBox();
              const second = await cards.nth(1).boundingBox();
              expect(first).not.toBeNull();
              expect(second).not.toBeNull();
              if (isMobile) expect(second!.y).toBeGreaterThan(first!.y);
              else {
                expect(Math.abs(first!.y - second!.y)).toBeLessThan(1);
                expect(second!.x).toBeGreaterThan(first!.x);
              }
            }
            await page
              .getByRole("button", { name: "Knockout", exact: true })
              .click();
          }
          // S8 and S10 already audit the shared schedule, pool and rule
          // templates in every appearance. Keep both brightness modes here.
          if (
            appearance === "default" ||
            ["players", "draft", "bracket", "staff"].includes(path)
          )
            expect(
              (await new AxeBuilder({ page }).analyze()).violations,
            ).toEqual([]);
          expect(
            await page.evaluate(() => document.documentElement.scrollWidth),
          ).toBeLessThanOrEqual(isMobile ? 390 : 1440);
        }
      }
    await page.goto(`/tournaments/${slug}`);
    await expect(page.locator("#rules .rules-article > section")).toHaveCount(
      8,
    );
    await expect(page.locator("#rules .rules-version")).toContainText("v1.2");
    await expect(page.locator("#rules .rules-article")).toContainText(
      "没有总决赛reset！",
    );
    await expect(page.locator("#rules .rules-illustration img")).toHaveCount(2);
    await page.goto(`/tournaments/${slug}/rules`);
    if (isMobile) await page.locator(".rules-mobile-contents summary").click();
    const contents = page.locator(
      isMobile ? ".rules-mobile-contents nav" : ".rules-desktop-contents nav",
    );
    await contents.getByRole("link", { name: "EX模式", exact: true }).click();
    await expect(page.locator(".rules-article h2").last()).toBeInViewport();
    if (isMobile)
      await expect(page.locator(".rules-mobile-contents")).not.toHaveAttribute(
        "open",
        "",
      );
    for (const unplayed of archive.matches.filter((m) => m.score === null)) {
      expect(
        (
          await context.request.get(
            `/tournaments/${slug}/matches/${unplayed.id}`,
          )
        ).status(),
      ).toBe(404);
    }
    await page.goto(`/tournaments/${slug}/mappools`);
    const stageNav = page.getByRole("navigation", { name: "Mappool stages" });
    await expect(
      page.locator(".archive-map-cards .archive-map-item"),
    ).toHaveCount(19);
    const cards = page.locator(".archive-map-item");
    for (const [index, name] of ["Gunjou Infinity", "Pure Ruby"].entries()) {
      const map = archive.pools[0].maps[index];
      const title = cards.nth(index).getByRole("link", {
        name: `Open on osu! · ${map.slot}: ${name}`,
        exact: true,
      });
      await expect(title).toHaveAttribute(
        "href",
        `https://osu.ppy.sh/beatmaps/${map.beatmapId}`,
      );
      await expect(title).toHaveAttribute("target", "_blank");
      await title.focus();
      await expect(title).toBeFocused();
    }

    // S9 stores its titles as "Artist - Song [Difficulty]".
    const song = (title: string | null) =>
      title?.split(" - ")[1]?.split(" [")[0] ?? "Not recorded";
    const stageNames = ["Group Stage", "Semi-Finals", "Finals", "Grand Finals"];
    for (const [index, pool] of archive.pools.entries()) {
      const stageName = stageNames[index];
      const poolName = pool.name.toLowerCase().replaceAll(" ", "-");
      const compact = new URL(page.url()).searchParams.get("compact");
      await stageNav
        .getByRole("button", { name: stageName, exact: true })
        .click();
      await expect(page).toHaveURL(
        (url) =>
          url.pathname === `/tournaments/${slug}/mappools` &&
          url.searchParams.get("pool") === poolName &&
          url.searchParams.get("compact") === compact,
      );
      await page
        .getByRole("button", { name: "Compact table", exact: true })
        .click();
      await expect(page).toHaveURL(
        (url) =>
          url.pathname === `/tournaments/${slug}/mappools` &&
          url.searchParams.get("pool") === poolName &&
          url.searchParams.get("compact") === "true",
      );
      await page
        .getByLabel(`Sort ${stageName}`, { exact: true })
        .selectOption("title");
      const titleOrder = [...pool.maps].sort((a, b) =>
        song(b.title).localeCompare(song(a.title), "en", {
          sensitivity: "base",
        }),
      );
      await expect(page.locator(".mappool-sheet .mappool-slot")).toHaveText(
        titleOrder.map((m) => m.slot),
      );
      await expect(
        page.locator(".mappool-sheet .map-open-button").first(),
      ).toHaveAccessibleName(
        `Open on osu! · ${titleOrder[0].slot}: ${song(titleOrder[0].title)}`,
      );
      await page
        .getByLabel(`Sort ${stageName}`, { exact: true })
        .selectOption("slot");
      await expect(page.locator(".mappool-sheet tbody tr")).toHaveCount(19);
      await expect(stageNav.locator('[aria-pressed="true"]')).toContainText(
        stageName,
      );
      await expect
        .poll(() =>
          stageNav.locator('[aria-pressed="true"]').evaluate((el) => {
            const a = el.getBoundingClientRect(),
              b = el.parentElement!.getBoundingClientRect();
            return a.left >= b.left - 1 && a.right <= b.right + 1;
          }),
        )
        .toBe(true);
      await page.getByRole("tab", { name: "TB", exact: true }).click();
      const tb = pool.maps.find((m) => m.slot === "TB1")!;
      await expect(page.locator(".mappool-sheet tbody tr")).toHaveCount(1);
      await expect(
        page.locator(
          '.mappool-sheet a.map-open-button[href^="https://osu.ppy.sh/"]',
        ),
      ).toHaveAttribute("href", `https://osu.ppy.sh/beatmaps/${tb.beatmapId}`);
      await page.getByRole("tab", { name: "TB", exact: true }).press("Home");
      await expect(
        page.getByRole("tab", { name: "All mods", exact: true }),
      ).toBeFocused();
      await expect(page.locator(".mappool-sheet tbody tr")).toHaveCount(19);
      await page
        .getByRole("tab", { name: "All mods", exact: true })
        .press("ArrowRight");
      await expect(
        page.getByRole("tab", { name: "NM", exact: true }),
      ).toHaveAttribute("aria-selected", "true");
      const first = pool.maps[0];
      await page
        .getByRole("searchbox", { name: "Search maps", exact: true })
        .fill(String(first.beatmapId));
      await expect(page.locator(".mappool-sheet tbody tr")).toHaveCount(1);
      await expect(
        page.locator(".mappool-sheet .map-open-button"),
      ).toHaveAccessibleName(
        `Open on osu! · ${first.slot}: ${song(first.title)}`,
      );
      await expect(page.locator(".mappool-base-sr").first()).toContainText(
        first.stars === undefined || first.stars === null
          ? "—"
          : fixedDecimal(first.stars),
      );
      await page
        .getByRole("searchbox", { name: "Search maps", exact: true })
        .fill("nonexistent synthetic song");
      await expect(
        page.getByText("No maps match these filters.", { exact: true }),
      ).toBeVisible();
      await page
        .getByRole("searchbox", { name: "Search maps", exact: true })
        .fill("");
      await page.getByRole("tab", { name: "All mods", exact: true }).click();
      await expect(page.locator(".historical-archive")).not.toContainText(
        pool.source,
      );
    }
    await page.goBack();
    await expect(stageNav.locator('[aria-pressed="true"]')).toHaveText(
      "Finals",
    );
    await expect(page).toHaveURL(
      (url) =>
        url.pathname === `/tournaments/${slug}/mappools` &&
        url.searchParams.get("pool") === "finals" &&
        url.searchParams.get("compact") === "true",
    );
    await page.goForward();
    await expect(stageNav.locator('[aria-pressed="true"]')).toHaveText(
      "Grand Finals",
    );
    await expect(page).toHaveURL(
      (url) =>
        url.pathname === `/tournaments/${slug}/mappools` &&
        url.searchParams.get("pool") === "grand-finals" &&
        url.searchParams.get("compact") === "true",
    );
    for (const [locale, searchLabel] of [
      ["zh-Hans", "搜索谱面"],
      ["zh-Hant", "搜尋圖譜"],
    ]) {
      await context.addCookies([
        { name: "oclr-locale", value: locale, domain: "127.0.0.1", path: "/" },
      ]);
      await page.reload();
      await expect(
        page.getByRole("searchbox", { name: searchLabel, exact: true }),
      ).toBeVisible();
      await expect(page.locator(".mappool-sheet tbody tr")).toHaveCount(19);
      const first = archive.pools[3].maps[0];
      if (first.title)
        await expect(
          page.locator(".mappool-sheet .map-open-button").first(),
        ).toHaveAttribute(
          "aria-label",
          expect.stringContaining(song(first.title)),
        );
    }
  });
});
