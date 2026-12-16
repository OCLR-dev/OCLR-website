import { expect, test } from "@playwright/test";
import type {
  CaptainStrategyCommand,
  CaptainStrategyWorkspace,
} from "../../src/lib/captain-strategy-model";

const strategy: CaptainStrategyWorkspace = {
  team: { id: "home", name: "Home" },
  roster: [
    { osuId: 401, username: "Rin", tier: 0, isCaptain: true },
    { osuId: 402, username: "Kai", tier: 1, isCaptain: false },
    { osuId: 403, username: "Yuki", tier: 2, isCaptain: false },
  ],
  fixtures: ["A", "B"].map((side) => ({
    id: `match-${side}`,
    label: `M${side}`,
    roundName: "Finals",
    opponentId: side,
    opponentName: `Opponent ${side}`,
    scheduledAt: null,
    mappoolId: "pool",
  })),
  pools: [
    { id: "pool", name: "Final pool", roundId: "round", roundName: "Finals" },
  ],
  fixtureId: "match-A",
  poolId: "pool",
  poolVersion: 2,
  entries: (["NM", "HR"] as const).map((category, index) => ({
    id: category,
    beatmapId: 100 + index,
    category,
    position: 1,
    title: `Map ${category}`,
    artist: "Artist",
    difficulty: "Hard",
    mapper: "Mapper",
  })),
  plan: { version: 0, notes: "", maps: [] },
  readOnly: false,
};

test("saves the whole plan across mod filters and keeps opponents' edits separate", async ({
  page,
}) => {
  await page.addInitScript(
    (initialStrategy) => Object.assign(window, { initialStrategy }),
    strategy,
  );
  const writes: CaptainStrategyCommand[] = [];
  const reads: string[] = [];
  const nextRead = Promise.withResolvers<void>();
  await page.route(
    "**/api/tournaments/synthetic/team/strategy**",
    async (route) => {
      if (route.request().method() === "POST") {
        writes.push(route.request().postDataJSON());
        if (writes.length === 1) return route.abort("failed");
        return route.fulfill({ json: { saved: true, version: 1 } });
      }
      const params = new URL(route.request().url()).searchParams;
      reads.push(params.toString());
      await nextRead.promise;
      return route.fulfill({
        json: {
          ...strategy,
          fixtureId: "match-B",
          plan: {
            version: 1,
            notes: "Opponent B plan",
            maps: [
              {
                entryId: "NM",
                action: "neutral",
                note: "",
                ex: false,
                playerIds: [402],
              },
            ],
          },
        },
      });
    },
  );
  await page.goto("/captain-strategy");
  const radioGroup = (slot: string) =>
    page.getByRole("radiogroup", { name: `${slot} · Strategy` });
  const mapNoteName = "NM1 · Map note";
  const mapNote = page.getByRole("textbox", { name: mapNoteName, exact: true });
  const mapSummary = page.getByRole("button", {
    name: mapNoteName,
    exact: true,
  });
  const matchNoteName = "Match strategy notes";
  const matchNote = page.getByRole("textbox", {
    name: matchNoteName,
    exact: true,
  });
  const matchSummary = page
    .locator("summary")
    .filter({ hasText: matchNoteName });
  await expect(matchNote).toBeHidden();
  await expect(mapNote).toBeHidden();
  const nmAction = radioGroup("NM1");
  const ban = nmAction.getByText("Ban", { exact: true });
  await nmAction.getByText("Pick", { exact: true }).click();
  const lineupToggle = page.getByRole("button", {
    name: "NM1 · Starting lineup",
    exact: true,
  });
  await lineupToggle.click();
  await expect(lineupToggle).toHaveAttribute("aria-expanded", "true");
  const captain = page.getByRole("checkbox", { name: /Rin/ });
  const tierOne = page.getByRole("checkbox", { name: /Kai/ });
  const tierTwo = page.getByRole("checkbox", { name: /Yuki/ });
  const ex = page.getByRole("checkbox", { name: "EX", exact: true });
  await captain.check();
  await tierOne.check();
  await tierTwo.check();
  await ex.check();
  await expect(captain).toBeDisabled();
  await expect(captain).not.toBeChecked();
  await expect(tierOne).toBeDisabled();
  await expect(tierOne).not.toBeChecked();
  await expect(tierTwo).toBeChecked();
  await ban.click();
  await expect(lineupToggle).toBeDisabled();
  await expect(lineupToggle).toHaveAttribute("aria-expanded", "false");
  await expect(ex).toBeHidden();
  await expect(tierTwo).toBeHidden();
  const nmRow = page.getByRole("listitem").filter({ has: nmAction });
  await expect(nmRow).not.toContainText("Yuki", { useInnerText: true });
  await expect(lineupToggle).toHaveText("Starting lineup");
  await mapSummary.press("Enter");
  await mapNote.fill("Opening ban");
  await mapSummary.click();
  await expect(mapNote).toBeHidden();
  await expect(
    page.getByText("Opening ban", { exact: true }).filter({ visible: true }),
  ).toBeVisible();
  await nmAction.getByText("Unmarked", { exact: true }).click();
  await lineupToggle.click();
  await expect(ex).toBeChecked();
  await expect(tierTwo).toBeChecked();
  await ban.click();
  await page.getByRole("tab", { name: "HR", exact: true }).click();
  await radioGroup("HR1").getByText("Pick", { exact: true }).click();
  const selector = page.getByRole("combobox", { name: "Match", exact: true });
  await selector.selectOption("match-B");
  await page
    .getByRole("dialog", { name: "Unsaved changes", exact: true })
    .getByRole("button", { name: "Cancel", exact: true })
    .click();
  await expect(selector).toHaveValue("match-A");
  expect(reads).toEqual([]);

  const save = page.getByRole("button", { name: "Save strategy" });
  await save.click();
  await expect(page.getByRole("status")).toContainText("Could not confirm");
  await save.click();
  await expect(save).toBeDisabled();
  expect(writes).toHaveLength(2);
  expect(writes[0]).toEqual(writes[1]);
  expect(writes[1]).toMatchObject({
    fixtureId: "match-A",
    opponentId: "A",
    poolId: "pool",
    poolVersion: 2,
    expectedVersion: 0,
    includesLineups: true,
    maps: [
      {
        entryId: "NM",
        action: "ban",
        note: "Opening ban",
        ex: true,
        playerIds: [403],
      },
      { entryId: "HR", action: "pick", note: "", ex: false, playerIds: [] },
    ],
  });
  await selector.selectOption("match-B");
  await expect(page.getByRole("button", { name: "Reload" })).toHaveAttribute(
    "aria-busy",
    "true",
  );
  await expect(radioGroup("HR1")).toBeVisible();
  await expect(page.getByText("Loading…", { exact: true })).toBeHidden();
  nextRead.resolve();
  await expect(
    page
      .getByText("Opponent B plan", { exact: true })
      .filter({ visible: true }),
  ).toBeVisible();
  await expect(matchNote).toBeHidden();
  await matchSummary.click();
  await expect(matchNote).toHaveValue("Opponent B plan");
  await expect(
    radioGroup("NM1").getByRole("radio", { name: "Unmarked" }),
  ).toBeChecked();
  await mapSummary.click();
  await expect(mapNote).toHaveValue("");
  await lineupToggle.click();
  await expect(tierOne).toBeChecked();
  await expect(tierTwo).not.toBeChecked();
  await expect(ex).not.toBeChecked();
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <=
        document.documentElement.clientWidth,
    ),
  ).toBe(true);
  expect(reads).toEqual(["fixtureId=match-B"]);
});

for (const removed of ["selected pool", "selected fixture"] as const) {
  test(`reloads the current strategy after the ${removed} becomes unavailable`, async ({
    page,
  }) => {
    const oldPoolId = "00000000-0000-4000-8000-000000000041";
    const newPoolId = "00000000-0000-4000-8000-000000000042";
    const [oldMatch, nextMatch] = strategy.fixtures.map((fixture, index) => ({
      ...fixture,
      id: `00000000-0000-4000-8000-00000000001${index}`,
      mappoolId: newPoolId,
    }));
    const oldPool = {
      ...strategy.pools[0],
      id: oldPoolId,
      name: "Manual pool",
    };
    const newPool = {
      ...strategy.pools[0],
      id: newPoolId,
      name: "Linked pool",
    };
    const initial = {
      ...strategy,
      fixtures: [nextMatch, oldMatch],
      fixtureId: oldMatch.id,
      pools: [oldPool, newPool],
      poolId: oldPool.id,
    };
    await page.addInitScript(
      (initialStrategy) => Object.assign(window, { initialStrategy }),
      initial,
    );
    let fixtures = initial.fixtures;
    let pools = initial.pools;
    let notes = "Original plan";
    const requests: string[] = [];
    await page.route(
      "**/api/tournaments/synthetic/team/strategy**",
      async (route) => {
        expect(route.request().method()).toBe("GET");
        const query = new URL(route.request().url()).searchParams;
        requests.push(query.toString());
        const fixture = query.has("fixtureId")
          ? fixtures.find((f) => f.id === query.get("fixtureId"))
          : fixtures[0];
        if (query.has("fixtureId") && !fixture)
          return route.fulfill({
            status: 404,
            json: { error: "Fixture not found." },
          });
        const selectedPool = query.has("poolId")
          ? pools.find((p) => p.id === query.get("poolId"))
          : fixture && pools.find((p) => p.id === fixture.mappoolId);
        if (query.has("poolId") && !selectedPool)
          return route.fulfill({
            status: 404,
            json: { error: "Published mappool not found." },
          });
        return route.fulfill({
          json: {
            ...initial,
            fixtures,
            pools,
            fixtureId: fixture?.id ?? null,
            poolId: selectedPool?.id ?? null,
            plan: { ...strategy.plan, notes },
          },
        });
      },
    );
    await page.goto("/captain-strategy");
    const reload = page.getByRole("button", { name: "Reload" });
    const match = page.getByRole("combobox", { name: "Match", exact: true });
    const pool = page.getByRole("combobox", { name: "Published mappool" });
    await reload.click();
    const summary = page.locator("summary");
    await expect(summary).toContainText("Original plan");
    await expect(match).toHaveValue(oldMatch.id);
    await expect(pool).toHaveValue(oldPool.id);
    expect(requests).toHaveLength(1);

    if (removed === "selected pool") pools = [newPool];
    else fixtures = [nextMatch];
    notes = "Updated plan";
    await reload.click();
    await expect(reload).toHaveAttribute("aria-busy", "false");
    await expect(page.getByRole("alert")).toHaveCount(0);
    await expect(match).toHaveValue(
      removed === "selected pool" ? oldMatch.id : nextMatch.id,
    );
    await expect(pool).toHaveValue(newPool.id);
    await expect(summary).toContainText("Updated plan");

    if (removed === "selected pool") pools = [];
    else fixtures = [];
    notes = "";
    await reload.click();
    await expect(
      page.getByText(
        removed === "selected pool"
          ? "No published mappools yet"
          : "Your team's matches will appear here once an opponent is confirmed.",
      ),
    ).toBeVisible();
    await expect(match).toHaveValue(
      removed === "selected pool" ? oldMatch.id : "",
    );
    await expect(pool).toHaveValue("");
    await expect(summary).toHaveCount(0);
    await expect(page.getByRole("alert")).toHaveCount(0);
  });
}

test("keeps the draft and selection when reloading fails temporarily", async ({
  page,
}) => {
  await page.addInitScript(
    (initialStrategy) => Object.assign(window, { initialStrategy }),
    strategy,
  );
  const requests: string[] = [];
  await page.route("**/api/tournaments/synthetic/team/strategy**", (route) => {
    const req = route.request();
    requests.push(req.method() + new URL(req.url()).search);
    return route.fulfill({
      status: 503,
      json: { error: "Service unavailable." },
    });
  });
  await page.goto("/captain-strategy");
  await page.locator("summary").click();
  const note = page.getByRole("textbox", {
    name: "Match strategy notes",
    exact: true,
  });
  await note.fill("Unsaved draft");
  const reload = page.getByRole("button", { name: "Reload" });
  await reload.click();
  await page
    .getByRole("dialog", { name: "Unsaved changes", exact: true })
    .getByRole("button", { name: "Cancel", exact: true })
    .click();
  expect(requests).toEqual([]);
  await reload.click();
  await page
    .getByRole("dialog", { name: "Unsaved changes", exact: true })
    .getByRole("button", { name: "Discard changes", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText(
    "Could not load this strategy.",
  );
  await expect(note).toHaveValue("Unsaved draft");
  await expect(
    page.getByRole("combobox", { name: "Match", exact: true }),
  ).toHaveValue(strategy.fixtureId!);
  await expect(
    page.getByRole("combobox", { name: "Published mappool" }),
  ).toHaveValue(strategy.poolId!);
  await expect(
    page.getByRole("button", { name: "Save strategy" }),
  ).toBeEnabled();
  expect(requests).toEqual(["GET?fixtureId=match-A&poolId=pool"]);
});
