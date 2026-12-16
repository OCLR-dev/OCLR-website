import { bpSyncSource } from "../../src/lib/referee-sync";
import { test, expect, type Locator } from "@playwright/test";
import { db, closeDb } from "../../src/db";
import { eq } from "drizzle-orm";
import {
  matchResults,
  staffRoles,
  users,
  tournamentRounds,
} from "../../src/db/schema";
import { createSession } from "../../src/lib/auth/sessions";
import {
  seedRefereeFixture,
  refereeTestAdmin,
  refereeTestUser,
} from "../fixtures/referee";
import { seedBrowserEditions } from "./setup";
import { assertTestDatabase } from "../database";
import { appearances } from "../../src/lib/preferences";
import { englishStorage } from "../fixtures/preferences";
import type { RefereeWorkspace } from "../../src/lib/referee-workspace";

async function clickBetweenPinnedControls(control: Locator) {
  // Position the control using the page's scroll margins before testing a real click.
  await control.evaluate((element) =>
    element.scrollIntoView({ block: "center", behavior: "instant" }),
  );
  await control.click();
}

async function seed() {
  assertTestDatabase(process.env.TEST_DATABASE_URL);
  if (
    new URL(process.env.TEST_DATABASE_URL!).pathname === "/oclr_frontend_test"
  )
    throw new Error("Never run against the local preview database.");
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  await seedBrowserEditions();
  const fixture = await seedRefereeFixture();
  await db()
    .insert(staffRoles)
    .values({
      userId: refereeTestAdmin.osuId,
      editionSlug: "test-cup",
      role: "admin",
      grantedBy: refereeTestAdmin.osuId,
    })
    .onConflictDoNothing();
  const session = await createSession(refereeTestUser.osuId);
  return {
    ...fixture,
    cookie: {
      name: "oclr_session",
      value: session.token,
      domain: "127.0.0.1",
      path: "/",
      httpOnly: true,
      sameSite: "Lax" as const,
      secure: false,
    },
  };
}

test.describe("referee command workspace", () => {
  test.skip(!process.env.TEST_DATABASE_URL, "Requires isolated PostgreSQL");
  test.afterAll(async () => closeDb());
  test("declares EX in the referee panel before play and persists it for scoring", async ({
    page,
    context,
    baseURL,
  }) => {
    const seeded = await seed();
    await context.addCookies([seeded.cookie]);
    const endpoint = `/api/admin/tournaments/test-cup/matches/${seeded.fixtureId}/referee`;
    await db()
      .update(tournamentRounds)
      .set({
        scoringRules: { ...seeded.workspace.rules!, exPlayersPerTeam: 1 },
      })
      .where(eq(tournamentRounds.id, seeded.workspace.fixture.roundId));
    const read = async (): Promise<RefereeWorkspace> =>
      (await context.request.get(endpoint)).json();
    async function action(change: Record<string, unknown>) {
      const state = await read();
      const response = await context.request.patch(endpoint, {
        headers: { Origin: baseURL! },
        data: {
          ...change,
          requestKey: crypto.randomUUID(),
          expectedRevision: state.session?.revision ?? 0,
          dependencyFingerprint: state.dependencyFingerprint,
        },
      });
      expect(response.status()).toBe(200);
    }
    await action({ action: "reconfirm_dependencies" });
    const state = await read();
    await action({
      action: "set_order",
      firstBanTeamId: state.teams[0].id,
      firstPickTeamId: state.teams[1].id,
    });
    await action({
      action: "record_selection",
      entryId: state.maps.find((m) => m.beatmapId === 10001)!.id,
    });
    await action({
      action: "record_selection",
      entryId: state.maps.find((m) => m.beatmapId === 10002)!.id,
    });
    await page.goto(
      `/admin/tournaments/test-cup/matches/${seeded.fixtureId}/referee`,
    );
    await page.getByRole("button", { name: "Declare EX", exact: true }).click();
    await expect
      .poll(async () =>
        (await read()).projection.activeSelections.some((p) => p.exMode),
      )
      .toBe(true);
    await page.reload();
    await expect(
      page.getByRole("button", { name: "Cancel EX", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    const current = await read();
    const pickId = current.projection.lastSelectionId!;
    await action({ action: "start_attempt", pickId });
    await page.reload();
    await expect(
      page.getByRole("button", { name: /^(Declare|Cancel) EX$/ }),
    ).toHaveCount(0);
    const started = await read();
    const late = await context.request.patch(endpoint, {
      headers: { Origin: baseURL! },
      data: {
        action: "declare_ex",
        pickId,
        enabled: false,
        requestKey: crypto.randomUUID(),
        expectedRevision: started.session!.revision,
        dependencyFingerprint: started.dependencyFingerprint,
      },
    });
    expect(late.status()).toBe(409);

    await action({
      action: "resolve_attempt",
      pickId,
      status: "completed",
      winnerTeamId: state.teams[0].id,
    });
    const match = `/admin/tournaments/test-cup/matches/${seeded.fixtureId}`;
    await page.goto(match);
    await page
      .getByRole("combobox", { name: "Result source" })
      .selectOption("referee");
    await page
      .getByRole("button", { name: "Submit proposed result", exact: true })
      .click();
    await page.getByRole("button", { name: "Confirm", exact: true }).click();
    await expect(page).toHaveURL(
      `/admin/tournaments/test-cup/matches?submitted=${seeded.fixtureId}#match-${seeded.fixtureId}`,
    );
    const submitted = page.locator(
      `article[aria-labelledby="match-${seeded.fixtureId}"]`,
    );
    await expect(submitted.getByRole("status")).toHaveText(
      "Result submitted successfully.",
    );
    const review = await (
      await context.request.get(`/api${match}/results`)
    ).json();
    expect(review.context.result.state).toBe("submitted");
    expect(review.current.proposal.referee).toBeTruthy();
  });
  test("keeps unpaired IRC disconnected and preserves authorized saved records", async ({
    page,
    context,
    browser,
    isMobile,
    baseURL,
  }) => {
    test.setTimeout(120000);
    const seeded = await seed();
    await context.addCookies([seeded.cookie]);
    if (isMobile) await page.setViewportSize({ width: 320, height: 844 });
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          writeText: async (text: string) => {
            (window as unknown as { lastCopied: string }).lastCopied = text;
          },
        },
      });
    });
    const path = `/admin/tournaments/test-cup/matches/${seeded.fixtureId}/referee`;
    const api = `/api/admin/tournaments/test-cup/matches/${seeded.fixtureId}/referee`;
    const officialResult = () =>
      db()
        .select({
          version: matchResults.version,
          publishedRevision: matchResults.publishedRevision,
        })
        .from(matchResults)
        .where(eq(matchResults.fixtureId, seeded.fixtureId));
    const officialBefore = await officialResult();

    const read = async () =>
      (await (await context.request.get(api)).json()) as RefereeWorkspace;
    await page.goto("/admin/tournaments/test-cup/matches");
    await page
      .getByRole("link", { name: "Referee panel", exact: true })
      .click();
    await expect(page).toHaveURL(new RegExp(`${seeded.fixtureId}/referee$`));
    await expect(
      page.getByRole("heading", { name: "Command list", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("IRC not connected", { exact: true }),
    ).toBeVisible();
    const [home, away] = seeded.workspace.teams;
    const firstBan = page.getByLabel("First Ban team", { exact: true });
    const firstPick = page.getByLabel("First Pick team", { exact: true });
    const originalPick = await firstPick.inputValue();
    await firstBan.selectOption(home.id);
    await expect(firstPick).toHaveValue(originalPick);
    await firstPick.selectOption(home.id);
    await expect(firstBan).toHaveValue(home.id);
    // Clearing one choice must not clear the independently chosen other order.
    await firstBan.selectOption("");
    await expect(firstPick).toHaveValue(home.id);
    await firstBan.selectOption(home.id);
    await firstPick.selectOption("");
    await expect(firstBan).toHaveValue(home.id);
    await firstPick.selectOption(home.id);
    await page
      .getByRole("button", { name: "Apply order", exact: true })
      .click();
    await expect
      .poll(async () => (await read()).session?.firstPickTeamId)
      .toBe(home.id);
    await expect(firstBan).toHaveValue(home.id);
    await expect(firstPick).toHaveValue(home.id);
    // The other team can still be selected independently before BP starts.
    await firstPick.selectOption(away.id);
    await expect(firstBan).toHaveValue(home.id);
    await page
      .getByRole("button", { name: "Apply order", exact: true })
      .click();
    await expect
      .poll(async () => (await read()).session?.firstBanTeamId)
      .toBe(home.id);
    await expect
      .poll(async () => (await read()).session?.firstPickTeamId)
      .toBe(away.id);
    const beforePrepare = (await read()).events.length;
    const commandList = page.getByRole("region", {
      name: "Command list",
      exact: true,
    });
    const ircCommand = page.getByLabel("IRC command", { exact: true });
    await commandList
      .getByRole("button", { name: "Copy Create room", exact: true })
      .click();
    await expect
      .poll(() =>
        page.evaluate(
          () => (window as unknown as { lastCopied: string }).lastCopied,
        ),
      )
      .toBe(`!mp make ${seeded.workspace.defaultSettings.roomName}`);
    await expect(ircCommand).toHaveValue(
      `!mp make ${seeded.workspace.defaultSettings.roomName}`,
    );

    const captain = home.captainUsername!;
    await commandList
      .getByRole("button", {
        name: `Copy Invite captain: ${home.name} · ${captain}`,
        exact: true,
      })
      .click();
    await expect
      .poll(() =>
        page.evaluate(
          () => (window as unknown as { lastCopied: string }).lastCopied,
        ),
      )
      .toBe(`!mp invite ${captain.replace(/\s+/gu, "_")}`);
    await expect(ircCommand).toHaveValue(
      `!mp invite ${captain.replace(/\s+/gu, "_")}`,
    );
    await expect(
      page.getByRole("button", { name: "Send to local IRC", exact: true }),
    ).toBeDisabled();
    expect((await read()).events).toHaveLength(beforePrepare);
    // The independent saved-record API is still authorized and persistent; the
    // disconnected IRC UI must never pretend it acknowledged these commands.
    async function record(entryId: string) {
      const workspace = await read();
      const response = await context.request.patch(api, {
        headers: { Origin: baseURL! },
        data: {
          action: "record_selection",
          entryId,
          requestKey: crypto.randomUUID(),
          expectedRevision: workspace.session?.revision ?? 0,
          dependencyFingerprint: workspace.dependencyFingerprint,
        },
      });
      expect(response.status()).toBe(200);
    }
    await record(seeded.workspace.maps.find((m) => m.beatmapId === 10001)!.id);
    await record(seeded.workspace.maps.find((m) => m.beatmapId === 10002)!.id);
    await page.reload();
    const summary = page.getByRole("region", {
      name: "Referee records",
      exact: true,
    });
    await expect(summary).toContainText("BAN NM1");
    await expect(summary).toContainText("PICK NM2");
    await expect(
      summary.getByRole("button", {
        name: "Withdraw last Ban / Pick",
        exact: true,
      }),
    ).toBeEnabled();
    await expect(
      summary.getByRole("button", { name: "Automatic sync", exact: true }),
    ).toBeDisabled();
    const records = page.locator("#referee-record-editor");
    const pick = records.getByRole("button", { name: /PICK NM2/ });
    await clickBetweenPinnedControls(pick);
    await clickBetweenPinnedControls(
      records.getByRole("button", { name: "Record win: Red team", exact: true }),
    );
    await expect
      .poll(async () => (await read()).projection.score[home.id])
      .toBe(1);
    const redScore = summary.locator('div[data-team="red"]');
    await expect(redScore.locator("span")).toHaveText(home.name);
    await expect(redScore.locator("strong")).toHaveText("1");
    await expect(pick).toHaveAttribute("aria-expanded", "false");
    await clickBetweenPinnedControls(pick);
    await clickBetweenPinnedControls(
      records.getByRole("button", { name: "Record replay", exact: true }),
    );
    await expect
      .poll(async () => (await read()).projection.score[home.id])
      .toBe(0);
    await expect(summary).toContainText("Replays used: 1");
    await page.reload();
    await expect(summary).toContainText("Replays used: 1");
    expect((await read()).projection.activeSelections[1].attempts).toHaveLength(
      2,
    );
    expect(await officialResult()).toEqual(officialBefore);
    const guest = await browser.newContext({
      storageState: englishStorage,
      baseURL,
    });
    expect((await guest.request.get(api)).status()).toBe(401);
    const outsiderId = 891099;
    await db()
      .insert(users)
      .values({ osuId: outsiderId, username: "Synthetic Unassigned Referee" })
      .onConflictDoNothing();
    await db()
      .insert(staffRoles)
      .values({
        userId: outsiderId,
        editionSlug: "test-cup",
        role: "referee",
        grantedBy: refereeTestAdmin.osuId,
      })
      .onConflictDoNothing();
    const outsider = await createSession(outsiderId);
    await guest.addCookies([{ ...seeded.cookie, value: outsider.token }]);
    expect((await guest.request.get(api)).status()).toBe(403);
    const deniedPage = await guest.newPage();
    expect((await deniedPage.goto(path))?.status()).toBe(404);
    await guest.close();
  });
  test("records BP on click and keeps later IRC receipts independent", async ({
    page,
    context,
    isMobile,
  }) => {
    const seeded = await seed();
    await context.addCookies([seeded.cookie]);
    const api = `/api/admin/tournaments/test-cup/matches/${seeded.fixtureId}/referee`;
    const commands: {
      id: string;
      requestKey: string;
      text: string;
      target: string;
      status: string;
      recordError: null;
      createdAt: string;
    }[] = [];
    let selection:
      | {
          entryId: string;
          expectedRevision: number;
          dependencyFingerprint: string;
        }
      | undefined;
    await page.addInitScript(() => localStorage.setItem("oclr.irc.transport","https"));
    await page.route(`**${api}/irc`, async (route) => {
      const request = route.request();
      const workspace = await (await context.request.get(api)).json();
      if (request.method() === "POST") {
        const body = request.postDataJSON();
        expect(body.action).toBe("sync_selection");
        const source = bpSyncSource(workspace, body.eventId)!;
        selection = body.selection;
        commands.push({
          id: crypto.randomUUID(),
          requestKey: body.eventId,
          text: source.text,
          target: "#mp_12345",
          status: "queued",
          recordError: null,
          createdAt: new Date().toISOString(),
        });
      }
      await route.fulfill({
        json: {
          connection: {
            id: crypto.randomUUID(),
            roomId: 12345,
            ircUsername: "TestRef",
            status: "connected",
            lastSeenAt: new Date().toISOString(),
            connected: true,
            bpSync: true,
          },
          messages: [],
          commands,
          workspace,
        },
      });
    });
    await page.goto(
      `/admin/tournaments/test-cup/matches/${seeded.fixtureId}/referee`,
    );
    await expect(
      page.getByText("IRC connected", { exact: true }),
    ).toBeVisible();
    await page
      .getByLabel("First Ban team", { exact: true })
      .selectOption(seeded.workspace.teams[0].id);
    await page
      .getByLabel("First Pick team", { exact: true })
      .selectOption(seeded.workspace.teams[1].id);
    await page
      .getByRole("button", { name: "Apply order", exact: true })
      .click();
    await expect
      .poll(async () => (await (await context.request.get(api)).json()).session)
      .toMatchObject({
        firstBanTeamId: seeded.workspace.teams[0].id,
        firstPickTeamId: seeded.workspace.teams[1].id,
      });
    await expect(
      page.getByRole("button", { name: "Apply order", exact: true }),
    ).toBeDisabled();
    const pool = page.getByRole("region", {
      name: "Round mappool",
      exact: true,
    });
    const map = seeded.workspace.maps.find((entry) => entry.category !== "TB")!;
    await clickBetweenPinnedControls(
      pool.getByRole("button", {
        name: `${map.category}${map.position}`,
        exact: true,
      }),
    );
    await clickBetweenPinnedControls(
      pool.getByRole("button", { name: "Red team BAN", exact: true }).first(),
    );
    await expect
      .poll(
        async () =>
          (await (await context.request.get(api)).json()).projection
            .activeSelections.length,
      )
      .toBe(1);
    if (isMobile) {
      await page
        .getByRole("button", { name: "Expand IRC console", exact: true })
        .click();
    }
    const log = page.getByRole("log", {
      name: "IRC room projection",
      exact: true,
    });
    await expect(
      log.getByText("Accepted by desktop IRC", { exact: true }),
    ).toBeVisible();
    expect(commands).toHaveLength(1);
    expect(selection).toBeUndefined();
    const summary = page.getByRole("region", {
      name: "Referee records",
      exact: true,
    });
    await expect(summary).toContainText("BAN NM1");
    commands[0].status = "notified";
    await expect(
      log.getByText("BP notification sent to local IRC", { exact: true }),
    ).toBeVisible();
    await expect(summary).toContainText("BAN NM1");
    expect(
      (await (await context.request.get(api)).json()).projection
        .activeSelections,
    ).toHaveLength(1);
    commands[0].status = "confirmed";
    await expect(
      log.getByText("Confirmed by IRC", { exact: true }),
    ).toBeVisible();
    await expect(summary).toContainText("BAN NM1");
    expect(
      (await (await context.request.get(api)).json()).projection
        .activeSelections,
    ).toHaveLength(1);
  });
  test("keeps every appearance usable in light/dark and all locales @full", async ({
    page,
    context,
    isMobile,
    baseURL,
  }) => {
    test.setTimeout(180000);
    const seeded = await seed();
    await context.addCookies([seeded.cookie]);
    const path = `/admin/tournaments/test-cup/matches/${seeded.fixtureId}/referee`;
    const width = isMobile ? 320 : 1440;
    await page.setViewportSize({ width, height: 900 });
    for (const appearance of appearances)
      for (const theme of ["light", "dark"]) {
        await context.addCookies([
          {
            name: "oclr-appearance",
            value: appearance,
            url: baseURL!,
          },
          { name: "oclr-theme", value: theme, url: baseURL! },
        ]);
        await page.goto(path);
        await expect(
          page.getByRole("heading", { name: "Command list", exact: true }),
        ).toBeVisible();
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth),
          `${appearance} ${theme} ${width}`,
        ).toBeLessThanOrEqual(width);
      }
    for (const locale of ["zh-Hans", "zh-Hant", "en"]) {
      await context.addCookies([
        { name: "oclr-locale", value: locale, url: baseURL! },
      ]);
      await page.goto(path);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
    }
  });
});
