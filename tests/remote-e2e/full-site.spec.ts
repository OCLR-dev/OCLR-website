import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { closeDb } from "../../src/db";
import { createSession } from "../../src/lib/auth/sessions";
import { waitForRemoteRateWindow } from "../fixtures/remote-rate-window";
import {
  seedRemoteSite,
  remoteBusinessState,
  remoteFileState,
} from "../fixtures/remote-site";
import matrix from "../../docs/remote-coverage.json" with { type: "json" };
import { wikiArticles } from "../../src/lib/wiki-articles";
import { english } from "../../src/i18n/translate";
import { historicalArchive } from "../fixtures/historical-archive";
const local = "http://127.0.0.1:31470",
  backend = "http://127.0.0.1:3100";
test.afterAll(async () => closeDb());
test("renders the complete saved-read page and GET matrix without a frontend database", async ({
  page,
  context,
  browser,
  isMobile,
}, info) => {
  test.setTimeout(600000);
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  const fixture = await seedRemoteSite(isMobile ? 2716000 : 2715000);
  const signed = await browser.newContext({ baseURL: backend });
  const parent = await createSession(fixture.owner);
  await signed.addCookies([
    {
      name: "oclr_session",
      value: parent.token,
      domain: "127.0.0.1",
      path: "/",
      httpOnly: true,
      sameSite: "Lax",
      secure: false,
    },
  ]);
  const issued = await signed.request.post("/api/developer/tokens", {
    headers: { Origin: backend },
    data: {
      origin: local,
      scopes: [
        "identity:read",
        "tournaments:read",
        "tournaments:private:read",
        "profiles:read",
      ],
    },
  });
  expect(issued.status()).toBe(201);
  let credential = await issued.json();
  await waitForRemoteRateWindow(page);
  expect(
    (
      await context.request.post("/api/remote/connection", {
        headers: { Origin: local },
        data: { mode: "developer", token: credential.token },
      })
    ).status(),
  ).toBe(201);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await context.route("https://a.ppy.sh/**", (r) => r.abort());
  await context.route("https://assets.ppy.sh/**", (r) => r.abort());
  const news = await signed.request.get("/api/v1/site/news?locale=en", {
    headers: { Origin: local, Authorization: `Bearer ${credential.token}` },
  });
  expect(news.status()).toBe(200);
  const newsSlug = (await news.json()).data.items[0].slug;
  let navigationCount = 0;
  const issuedAt = [Date.now()];
  async function rotateForWorkload() {
    if (navigationCount++ % 9 !== 8) return;
    // Respect the backend's issuance window. Page loading and compilation
    // already consume part of it, especially on the first desktop run.
    if (issuedAt.length === 4) {
      const remaining = issuedAt.shift()! + 61_000 - Date.now();
      if (remaining > 0) await page.waitForTimeout(remaining);
    }
    await signed.request.delete(
      "/api/developer/tokens/" + credential.access.id,
      { headers: { Origin: backend } },
    );
    const next = await signed.request.post("/api/developer/tokens", {
      headers: { Origin: backend },
      data: {
        origin: local,
        scopes: [
          "identity:read",
          "tournaments:read",
          "tournaments:private:read",
          "profiles:read",
        ],
      },
    });
    expect(next.status()).toBe(201);
    credential = await next.json();
    issuedAt.push(Date.now());
    expect(
      (
        await context.request.post("/api/remote/connection", {
          headers: { Origin: local },
          data: { mode: "developer", token: credential.token },
        })
      ).status(),
    ).toBe(201);
  }
  async function visitSavedPage(path: string) {
    const legacyRules = /^\/tournaments\/[^/]+\/rules$/.test(path);
    const response = await page.goto(path, {
      waitUntil: legacyRules ? "commit" : "load",
    });
    expect(response?.status(), path).toBe(200);
    if (legacyRules) {
      await expect(page).toHaveURL(local + path.replace(/\/rules$/, "#rules"));
      await expect(page.locator("#rules")).toBeVisible();
    }
    return response!;
  }
  const evidence: { file: string; path: string; status: number }[] = [];
  const before = await remoteBusinessState();
  const files = await remoteFileState();
  for (const row of matrix.rows.filter((r) => r.kind === "page")) {
    let path =
      row.file.replace(/^src\/app/, "").replace(/\/page\.tsx$/, "") || "/";
    let edition = "test-cup";
    if (
      path.includes("/archive") ||
      path === "/admin/tournaments/[edition]/statistics"
    )
      edition = "s9";
    if (path.includes("/draft/captain")) edition = "remote-draft";
    const historicalStaff = path === "/tournaments/[edition]/staff";
    if (historicalStaff) edition = "s9";
    path = path
      .replace("[edition]", edition)
      .replace("[fixtureId]", fixture.fixtureId)
      .replace("[poolId]", fixture.poolId!)
      .replace("[teamId]", fixture.home.teamId)
      .replace("[osuId]", String(fixture.owner))
      .replace("[id]", fixture.registrationId)
      .replace("[slug]", newsSlug)
      .replace(
        "[article]",
        wikiArticles(english).find((a) => a.slug !== "introduction")!.slug,
      );
    await rotateForWorkload();
    const response = await visitSavedPage(path);
    await expect(page.locator("body")).not.toContainText(
      "The remote backend is unavailable or returned invalid data.",
    );
    const unsupported =
      "This page or feature is not supported in remote development yet.";
    if (row.authority === "denied") {
      await expect(page, path).toHaveURL(local + "/remote/unsupported");
      await expect(
        page.getByRole("status").filter({ hasText: unsupported }),
        path,
      ).toBeVisible();
    } else if (path !== "/remote/unsupported") {
      await expect(page.locator("body"), path).not.toContainText(unsupported);
    }
    if (
      row.authority !== "denied" &&
      !["/remote", "/remote/unsupported", "/login", "/developer"].includes(path)
    )
      await expect(
        page.getByRole("heading", {
          name: "Remote frontend development",
          exact: true,
        }),
      ).toHaveCount(0);
    expect(await page.content()).not.toContain(credential.token);
    evidence.push({ file: row.file, path, status: response!.status() });
  }
  // Historical deep links reuse the complete archive view, without present-day profile overlays.
  for (const section of [
    "",
    "rules",
    "players",
    "teams",
    "draft",
    "mappools",
    "schedule",
    "bracket",
    "results",
    "awards",
    "staff",
    "statistics",
    `teams/${historicalArchive.teams[0].id}`,
    `mappools/${historicalArchive.pools[0].id}`,
    `matches/${historicalArchive.matches[0].id}`,
  ]) {
    await rotateForWorkload();
    await visitSavedPage("/tournaments/s9/" + section);
    await expect(page.locator("body")).not.toContainText(
      "The remote backend is unavailable or returned invalid data.",
    );
  }
  for (const row of matrix.rows.filter(
    (r) =>
      r.kind === "read-route" &&
      !r.file.includes("/api/v1/") &&
      !r.file.includes("/api/remote/read/"),
  )) {
    // Denied and backend-only API requests stop at the frontend proxy.
    if (row.authority !== "denied" && row.authority !== "backend-only")
      await rotateForWorkload();
    let path = row.file
      .replace(/^src\/(?:app|pages)/, "")
      .replace(/(?:\/route)?\.ts$/, "");
    const image = path === "/api/osu-images/[variant]/[id]";
    const edition = path.includes("/statistics")
      ? "s9"
      : path.endsWith("/draft/captain")
        ? "remote-draft"
        : "test-cup";
    path = path
      .replace("[edition]", edition)
      .replace("[fixtureId]", fixture.fixtureId)
      .replace("[poolId]", fixture.poolId!)
      .replace("[teamId]", fixture.home.teamId)
      .replace("[entryId]", fixture.entryId)
      .replace("[candidateId]", fixture.candidateId)
      .replace("[replayId]", fixture.replayId)
      .replace("[osuId]", String(fixture.owner))
      .replace("[variant]", "avatar")
      .replace("[id]", image ? String(fixture.owner) : fixture.registrationId)
      .replace("[beatmapId]", "123")
      .replace("[asset]", "audio")
      .replace("[category]", "NM")
      .replace("[position]", "1");
    expect(path).not.toContain("[");
    if (path === "/api/players" || path.startsWith("/api/players/"))
      path += "?edition=test-cup";
    if (path.includes("/admin/tournaments/s9/statistics"))
      path += "?fixture=one";
    const result = await context.request.get(
      path,
      image ? { maxRedirects: 0 } : {},
    );
    if (image) {
      expect(result.status(), path).toBe(307);
      expect(result.headers().location).toBe(
        `https://a.ppy.sh/${fixture.owner}`,
      );
    } else if (row.authority === "backend-only") {
      expect(result.status(), path).toBe(404);
    } else {
      expect(result.status(), path).toBe(
        row.authority === "denied" ? 403 : 200,
      );
    }
    evidence.push({ file: row.file, path, status: result.status() });
  }
  expect(await remoteBusinessState()).toEqual(before);
  expect(await remoteFileState()).toEqual(files);
  expect(readFileSync(process.env.OCLR_TEST_NO_DB_ATTEMPTS!, "utf8")).toBe("");
  expect(errors).toEqual([]);
  await info.attach("remote-page-matrix", {
    body: JSON.stringify(evidence, null, 2),
    contentType: "application/json",
  });
  await signed.close();
});
