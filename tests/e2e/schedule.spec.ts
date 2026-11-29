import { randomUUID } from "node:crypto";
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { db, closeDb } from "../../src/db";
import {
  captains,
  fixtures,
  memberships,
  registrations,
  staffRoles,
  teams,
  tournamentRounds,
  tournamentStages,
} from "../../src/db/schema";
import { seedEditions } from "../fixtures/editions";
import { edition } from "../fixtures/edition";
import { seedSession } from "./session";
import { englishStorage } from "../fixtures/preferences";
test.describe("Schedule requests #591", () => {
  test.skip(!process.env.TEST_DATABASE_URL, "Requires isolated PostgreSQL");
  test.afterAll(async () => closeDb());
  test("captains use the season timetable and obtain independent staff approval", async ({
    page,
    context,
    browser,
    isMobile,
    baseURL,
  }) => {
    test.setTimeout(150000);
    const actorBase = 59100000000 + parseInt(randomUUID().slice(0, 8), 16) * 10,
      adminId = actorBase + 3;
    const [playerCookie, aCookie, bCookie, adminCookie] = await Promise.all(
      [actorBase, actorBase + 1, actorBase + 2, adminId].map(seedSession),
    );
    const slug = `schedule-${isMobile ? "mobile" : "desktop"}-${randomUUID().slice(0, 8)}-test`;
    await seedEditions([{ ...edition, slug }]);
    await db().insert(registrations).values({
      editionSlug: slug,
      userId: actorBase,
      status: "accepted",
      answers: {},
    });
    await db().insert(staffRoles).values({
      userId: adminId,
      role: "admin",
      editionSlug: slug,
      grantedBy: adminId,
    });
    await db()
      .insert(captains)
      .values([
        {
          editionSlug: slug,
          userId: actorBase + 1,
          position: 1,
          published: true,
        },
        {
          editionSlug: slug,
          userId: actorBase + 2,
          position: 2,
          published: true,
        },
      ]);
    const teamRows = await db()
      .insert(teams)
      .values(
        [1, 2].map((n) => ({
          editionSlug: slug,
          captainId: actorBase + n,
          name: `Synthetic team ${n} ${"Long name 中文隊伍 ".repeat(5)}`,
          identityPublished: true,
          rosterPublished: true,
          finalizedAt: new Date(),
        })),
      )
      .returning();
    await db()
      .insert(memberships)
      .values(
        [0, 1, 2].map((n) => ({
          editionSlug: slug,
          teamId: teamRows[n === 2 ? 1 : 0].id,
          userId: actorBase + n,
          origin: "draft",
        })),
      );
    const [stage] = await db()
      .insert(tournamentStages)
      .values({ editionSlug: slug, kind: "group" })
      .returning();
    const [round] = await db()
      .insert(tournamentRounds)
      .values({
        editionSlug: slug,
        stageId: stage.id,
        name: "Schedule test round",
        position: 1,
      })
      .returning();
    const [f] = await db()
      .insert(fixtures)
      .values({
        editionSlug: slug,
        roundId: round.id,
        label: "Synthetic schedule fixture",
        homeTeamId: teamRows[0].id,
        awayTeamId: teamRows[1].id,
        timeZone: "Asia/Taipei",
        scheduledAt: new Date("2090-01-01T12:00:00Z"),
        position: 1,
        publishedAt: new Date(),
      })
      .returning();
    await context.addCookies([playerCookie]);
    const route = `/tournaments/${slug}/schedule/requests`,
      endpoint = `/api/tournaments/${slug}/schedule/requests`;
    const b = await browser.newContext({
        baseURL,
        storageState: englishStorage,
      }),
      staff = await browser.newContext({
        baseURL,
        storageState: englishStorage,
      }),
      guest = await browser.newContext({ baseURL });
    await b.addCookies([bCookie]);
    await staff.addCookies([adminCookie]);
    try {
      expect((await guest.request.get(endpoint)).status()).toBe(401);
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(route);
      await page.getByText("Schedule calendar", { exact: true }).click();
      await expect(page.locator(".schedule-calendar-root")).toBeVisible();
      const timeGrid = page.locator(".schedule-time-scroller");
      await expect(timeGrid).toBeVisible();
      const scrollBefore = await timeGrid.evaluate((el) => el.scrollTop);
      await timeGrid.focus();
      await page.keyboard.press("PageUp");
      await expect
        .poll(() => timeGrid.evaluate((el) => el.scrollTop))
        .toBeLessThan(scrollBefore);
      const intervals = [
        { start: "2090-01-02T11:00:00.000Z", end: "2090-01-02T14:00:00.000Z" },
        {
          start: "2090-01-02T15:30:00.000Z",
          end: "2090-01-02T17:00:00.000Z",
          status: "unsure",
        },
      ];
      const save = await page.request.post(
        `/api/tournaments/${slug}/player/availability`,
        {
          headers: { origin: baseURL! },
          data: {
            action: "save_availability",
            expectedVersion: 0,
            requestKey: randomUUID(),
            intervals,
          },
        },
      );
      expect(save.status()).toBe(200);
      await page
        .getByRole("button", { name: "Reload schedule", exact: true })
        .click();
      const personal = page.getByRole("region", { name: "My availability" });
      await expect(personal.getByText("Unsure", { exact: true })).toBeVisible();
      await expect(
        personal.getByRole("link", { name: "Season timetable" }),
      ).toHaveAttribute("href", `/tournaments/${slug}/player/availability`);
      await expect(
        page.getByRole("button", { name: "Send time proposal", exact: true }),
      ).toHaveCount(0);
      const rival = await (await b.request.get(endpoint)).json();
      expect(JSON.stringify(rival.timetable)).not.toContain(intervals[0].start);
      await context.addCookies([aCookie]);
      await page.goto(route);
      await expect(
        page.getByRole("heading", { name: "Team availability", exact: true }),
      ).toBeVisible();
      await expect(
        page
          .getByRole("region", { name: "Team availability" })
          .getByText("Unsure", { exact: true }),
      ).toBeVisible();
      await page
        .getByLabel("Proposed start: date", { exact: true })
        .fill("2090-01-02");
      await page
        .getByLabel("Proposed start: time (HH:mm)", { exact: true })
        .fill("20:00");
      await page
        .getByRole("button", { name: "Send time proposal", exact: true })
        .click();
      await page
        .getByRole("dialog")
        .getByRole("button", { name: "Confirm", exact: true })
        .click();
      await expect(page.locator(".schedule-proposal-box .badge")).toBeVisible();
      const before = await (await staff.request.get(endpoint)).json();
      expect(before.fixtures[0].scheduledAt).toBe("2090-01-01T12:00:00.000Z");
      const rivalPage = await b.newPage();
      await rivalPage.goto(route);
      await rivalPage
        .getByRole("button", { name: "Agree and submit to staff", exact: true })
        .click();
      await rivalPage
        .getByRole("dialog")
        .getByRole("button", { name: "Confirm", exact: true })
        .click();
      await expect(
        rivalPage.locator(".schedule-proposal-box .badge"),
      ).toHaveText("Awaiting staff review");
      const staffPage = await staff.newPage();
      await staffPage.goto(
        `/admin/tournaments/${slug}/matches/schedule-requests`,
      );
      await staffPage
        .getByRole("button", { name: "Approve schedule change", exact: true })
        .click();
      const approvalReply = staffPage.waitForResponse(
        (r) => r.url().endsWith(endpoint) && r.request().method() === "POST",
      );
      await staffPage
        .getByRole("dialog")
        .getByRole("button", { name: "Confirm", exact: true })
        .click();
      expect((await approvalReply).status()).toBe(200);
      await staffPage
        .getByLabel("Request status", { exact: true })
        .selectOption("all");
      await expect(
        staffPage
          .locator(
            ".schedule-editor details:not(.schedule-calendar-disclosure) summary",
          )
          .first(),
      ).toBeVisible();
      const final = await (await staff.request.get(endpoint)).json();
      expect(final.fixtures[0].scheduledAt).toBe("2090-01-02T12:00:00.000Z");
      expect(final.requests[0].status).toBe("approved");
      await page.reload();
      await page.locator(".schedule-calendar-disclosure > summary").click();
      await expect(page.locator(".schedule-calendar-root")).toBeVisible();
      for (const theme of ["light", "dark"]) {
        await page.evaluate(
          (t) => (document.documentElement.dataset.theme = t),
          theme,
        );
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        ).toBe(true);
        await page.evaluate(() => window.scrollTo(0, 0));
      }
      for (const locale of ["zh-Hans", "zh-Hant"]) {
        await context.addCookies([
          {
            name: "oclr-locale",
            value: locale,
            domain: "127.0.0.1",
            path: "/",
          },
        ]);
        await page.reload();
        await page.locator(".schedule-calendar-disclosure > summary").click();
        await expect(page.locator(".schedule-calendar-root")).toBeVisible();
        if (isMobile) await page.setViewportSize({ width: 320, height: 844 });
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        ).toBe(true);
        await page.evaluate(() => window.scrollTo(0, 0));
      }
      const a11y = await new AxeBuilder({ page })
        .include(".schedule-tool")
        .disableRules(["color-contrast"])
        .analyze();
      expect(a11y.violations).toEqual([]);
      expect(errors).toEqual([]);
      const csrf = await page.request.post(endpoint, {
        headers: { origin: "https://invalid.example" },
        data: { action: "propose", fixtureId: f.id, requestKey: randomUUID() },
      });
      expect(csrf.status()).toBe(403);
    } finally {
      await b.close();
      await staff.close();
      await guest.close();
    }
  });
});
