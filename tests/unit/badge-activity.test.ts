import { describe, expect, it } from "vitest";
import {
  classifyBadgeActivity,
  isGameplayBadge,
} from "../../src/lib/badge-activity";

describe("badge activity classification", () => {
  it("treats a winning team badge as a tournament result", () => {
    expect(classifyBadgeActivity("Winning team of the Closed Invitational")).toBe(
      "gameplay",
    );
    expect(isGameplayBadge("Winning Team of the Closed Invitational")).toBe(
      true,
    );
  });

  it("recognizes named tournament abbreviations without generic terms", () => {
    expect(classifyBadgeActivity("OCNCC S2 Winner")).toBe("gameplay");
    expect(classifyBadgeActivity("ocncc s2 winner")).toBe("gameplay");
    expect(classifyBadgeActivity("OCNCC S2 Staff")).toBe("others");
  });

  it("treats beatmapping contributions as mapping", () => {
    expect(
      classifyBadgeActivity("Contributions to World Cup Beatmapping (1 year)"),
    ).toBe("mapping");
    expect(classifyBadgeActivity("Beatmapping award")).toBe("mapping");
  });

  it("keeps contests and staff badges out of gameplay", () => {
    expect(classifyBadgeActivity("Winning team of the Pending Cup")).toBe(
      "contest",
    );
    expect(classifyBadgeActivity("Winning team staff")).toBe("others");
  });

  it("leaves unknown wording unclassified", () => {
    expect(classifyBadgeActivity("Synthetic community award")).toBe("others");
    expect(classifyBadgeActivity(null)).toBe("others");
  });
});
