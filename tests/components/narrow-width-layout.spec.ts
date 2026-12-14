import { expect, test } from "@playwright/test";
import {
  NARROW_VIEWPORTS,
  expectNoHorizontalOverflow,
  expectReadableTableHeaders,
} from "./narrow-width";

test("shared tables, cards and toolbars hold narrow-width boundaries at 390px and 360px", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "Narrow-width boundary regression runs on mobile");
  for (const viewport of NARROW_VIEWPORTS) {
    await page.setViewportSize(viewport);
    await page.goto("/narrow-width-layout?theme=light");
    const label = `${viewport.width}x${viewport.height}`;

    await expectNoHorizontalOverflow(page, label);

    for (const boundary of ["event-matches", "info-table", "match-scores"]) {
      const section = page.locator(`[data-boundary="${boundary}"]`);
      await expectReadableTableHeaders(section, 72, `${label} ${boundary}`);
    }

    // #2 & #4: schedule and 2-col info tables fit inside their cards cleanly.
    const scheduleOverflow = await page
      .locator('[data-boundary="event-matches"] table')
      .evaluate((table) => {
        const card = table.closest("section")!.getBoundingClientRect();
        return table.getBoundingClientRect().width <= card.width + 1;
      });
    expect(scheduleOverflow, `${label} schedule table fits card`).toBe(true);

    const infoOverflow = await page
      .locator('[data-boundary="info-table"] table')
      .evaluate((table) => {
        const card = table.closest("section")!.getBoundingClientRect();
        return table.getBoundingClientRect().width <= card.width + 1;
      });
    expect(infoOverflow, `${label} info table fits card`).toBe(true);

    // #3: match score table unsticks trailing grade column and keeps score visible.
    const scoreGeometry = await page
      .locator('[data-boundary="match-scores"]')
      .evaluate((section) => {
        const scroll = section.querySelector(".table-scroll")!;
        const player = section.querySelector("tbody th")!;
        const score = section.querySelector('tbody td[data-col="score"]')!;
        const gradeHead = section.querySelector("thead th:last-child")!;
        const gradeCell = section.querySelector("tbody td:last-child")!;
        const scrollRect = scroll.getBoundingClientRect();
        const playerRect = player.getBoundingClientRect();
        const scoreRect = score.getBoundingClientRect();
        return {
          gradeHeadPosition: getComputedStyle(gradeHead).position,
          gradeCellPosition: getComputedStyle(gradeCell).position,
          playerPosition: getComputedStyle(player).position,
          playerWidth: playerRect.width,
          scoreVisibleInScrollport:
            scoreRect.left >= playerRect.right - 1 &&
            scoreRect.right <= scrollRect.right + 1,
        };
      });
    expect(scoreGeometry.gradeHeadPosition).toBe("static");
    expect(scoreGeometry.gradeCellPosition).toBe("static");
    expect(scoreGeometry.playerPosition).toBe("sticky");
    expect(scoreGeometry.playerWidth).toBeLessThanOrEqual(155);
    expect(scoreGeometry.scoreVisibleInScrollport).toBe(true);

    // #6 & #10: admin teams and registrations stack without horizontal overflow.
    const registrationFits = await page
      .locator('[data-boundary="admin-registrations"] table')
      .evaluate((table) => {
        const card = table.closest("section")!.getBoundingClientRect();
        return table.getBoundingClientRect().width <= card.width + 1;
      });
    expect(registrationFits, `${label} registration card fits viewport`).toBe(
      true,
    );

    const teamRowTracks = await page
      .locator('[data-boundary="admin-teams"] > div > div')
      .evaluate((row) => getComputedStyle(row).gridTemplateColumns.split(" ").length);
    expect(teamRowTracks, `${label} team row uses 2-track stacked grid`).toBe(2);

    // #5: profile BWS card uses 2-column grid on mobile.
    const bwsColumns = await page
      .locator('[data-boundary="profile-bws"] .bws-card')
      .evaluate((grid) => getComputedStyle(grid).gridTemplateColumns.split(" ").length);
    expect(bwsColumns, `${label} profile BWS 2-column grid`).toBe(2);

    // #12, #14, #15: empty bracket toolbar group hidden, tracker single-row,
    // light-theme empty state uses theme tokens, and wrapped meta dot hidden.
    const misc = await page
      .locator('[data-boundary="bracket-and-empty"]')
      .evaluate((section) => {
        const emptyGroup = section.querySelector(".bracket-toolbar-group")!;
        const tracker = section.querySelector(".bracket-team-tracker")!;
        const emptyState = section.querySelector(".empty-state")!;
        const metaDot = section.querySelector(
          '[data-boundary="dashboard-meta"] span[aria-hidden="true"]',
        )!;
        const trackerBox = tracker.getBoundingClientRect();
        const sectionBox = section.getBoundingClientRect();
        return {
          emptyGroupDisplay: getComputedStyle(emptyGroup).display,
          trackerWidthRatio: trackerBox.width / sectionBox.width,
          emptyStateBg: getComputedStyle(emptyState).backgroundColor,
          metaDotDisplay: getComputedStyle(metaDot).display,
        };
      });
    expect(misc.emptyGroupDisplay).toBe("none");
    expect(misc.trackerWidthRatio).toBeGreaterThan(0.8);
    expect(misc.emptyStateBg).not.toBe("rgba(19, 22, 37, 0.5)");
    expect(misc.metaDotDisplay).toBe("none");
  }
});
