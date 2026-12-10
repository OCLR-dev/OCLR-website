import { expect, test } from "@playwright/test";

// The 404 regression needs a browser to verify actual image loading and the
// card's CSS artwork as well as the compact cover and its preview.
test("a reviewed alternative loads across views without changing the original map actions", async ({
  page,
}) => {
  const alternative =
    "https://assets.ppy.sh/beatmaps/743685/covers/fullsize.jpg";
  const artwork = {
    path: "public/archive/beatmaps/2314568/cover.jpg",
    contentType: "image/jpeg",
  };
  await page.route("https://assets.ppy.sh/beatmaps/**", (route) =>
    route.fulfill(
      route.request().url() === alternative ? artwork : { status: 404 },
    ),
  );
  await page.route("**/api/osu-images/{cover,list}/*", async (route) => {
    if (route.request().url().includes("/api/osu-images/cover/743685"))
      await route.fulfill(artwork);
    else await route.fulfill({ status: 404 });
  });
  const url = "/public-mappools?archive&early-season=s1&pool=gs";
  await page.goto(url);
  const card = page.locator("#map-NM3");
  const image = card.locator(".beatmap-cover img:visible");
  await expect(image).toHaveAttribute("src", alternative);
  await expect
    .poll(() =>
      image.evaluate((node) => (node as HTMLImageElement).naturalWidth),
    )
    .toBe(1920);
  await expect(card.locator(".map-card-art")).toHaveCSS(
    "background-image",
    /\/api\/osu-images\/cover\/743685/,
  );
  await expect(
    card.getByRole("link", { name: /Open on osu!/ }),
  ).toHaveAttribute("href", "https://osu.ppy.sh/beatmaps/659750");
  await page.goto(`${url}&compact=true`);
  await expect(image).toHaveAttribute("src", alternative);
  await expect
    .poll(() =>
      image.evaluate((node) => (node as HTMLImageElement).naturalWidth),
    )
    .toBe(1920);
  await expect(
    card.getByRole("link", { name: /Open on osu!/ }),
  ).toHaveAttribute("href", "https://osu.ppy.sh/beatmaps/659750");
  await image.click();
  const detail = page.getByRole("dialog", { name: "Beatmap preview" });
  await expect(detail.locator("img")).toHaveAttribute("src", alternative);
  await expect
    .poll(() =>
      detail
        .locator("img")
        .evaluate((node) => (node as HTMLImageElement).naturalWidth),
    )
    .toBe(1920);
});

// A real browser is needed to verify the recovered JPEG actually loads in each
// shared image consumer. Database writes/identity are covered by integration tests.
for (const entry of [
  {
    season: "s6",
    slot: "NM3",
    bid: 2314568,
    width: 1920,
    query: "s6-file",
    cs: "4",
    ar: "9.5",
    od: "9.1",
  },
  {
    season: "s2",
    slot: "NM2",
    bid: 1009329,
    width: 1366,
    query: "early-season=s2&pool=captain-qualifier",
    cs: "4",
    ar: "9.3",
    od: "8.3",
  },
])
  test(`${entry.season} recovered cover loads in both views and previews the original`, async ({
    page,
  }) => {
    await page.route("**/api/osu-images/{cover,list}/*", (route) =>
      route.fulfill({ status: 404 }),
    );
    const url = `/public-mappools?archive&${entry.query}`;
    await page.goto(url);
    const card = page.locator(`#map-${entry.slot}`);
    const image = card.locator(".beatmap-cover img:visible");
    const original = `/archive/beatmaps/${entry.bid}/cover.jpg`;
    const expectVariant = async (target: typeof image) => {
      await expect(target).toHaveAttribute("src", original);
      await expect
        .poll(() =>
          target.evaluate((node: HTMLImageElement) =>
            node.naturalWidth > 0 ? node.currentSrc : "",
          ),
        )
        .toContain("/branding/responsive-artwork/");
    };
    await expectVariant(image);
    await expectVariant(card.locator(".map-card-art img"));
    await expect(page.locator(`#map-${entry.slot}`)).toContainText(
      `CS ${entry.cs}`,
    );
    await expect(page.locator(`#map-${entry.slot}`)).toContainText(
      `AR ${entry.ar}`,
    );
    await expect(page.locator(`#map-${entry.slot}`)).toContainText(
      `OD ${entry.od}`,
    );
    if (entry.season === "s2") {
      await expect(page.locator(`#map-${entry.slot}`)).toContainText(
        "Yakusoku no Ao",
      );
    }
    await page.goto(`${url}&compact=true`);
    await expectVariant(image);
    await image.click();
    const detail = page.getByRole("dialog", { name: "Beatmap preview" });
    const preview = detail.locator("img");
    await expect(preview).toBeVisible();
    await expect
      .poll(() =>
        preview.evaluate((node) => (node as HTMLImageElement).naturalWidth),
      )
      .toBe(entry.width);
    expect(new URL((await preview.getAttribute("src"))!, page.url()).href).toBe(
      new URL(original, page.url()).href,
    );
    await page.keyboard.press("Escape");
  });
