import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "../../src/lib/http";
import { roundKeyRulesWrite } from "../../src/lib/fixture-write-contracts";
import {
  REFEREE_KEY_RULE_CONTENT_MAX,
  REFEREE_KEY_RULE_MAX_ITEMS,
  REFEREE_KEY_RULE_TITLE_MAX,
  createDefaultRefereeKeyRulesTemplate,
  formatRefereeKeyRuleCopyText,
  refereeKeyRuleItemsSchema,
  reorderRefereeKeyRuleItems,
} from "../../src/lib/referee-key-rules-model";

const mocks = vi.hoisted(() => ({
  user: vi.fn(),
  save: vi.fn(),
  saveTemplate: vi.fn(),
}));
vi.mock("../../src/lib/auth/user", () => ({ requireUser: mocks.user }));
vi.mock("../../src/lib/round-key-rules", () => ({
  saveRoundKeyRules: mocks.save,
  saveOrganizerKeyRulesTemplate: mocks.saveTemplate,
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { POST } from "../../src/app/api/admin/tournaments/[edition]/rounds/[roundId]/key-rules/route";
import { POST as postTemplate } from "../../src/app/api/admin/tournaments/[edition]/key-rules-template/route";

describe("referee key rules model", () => {
  it("provides the 7 organizer default template items as fresh editable clones", () => {
    const first = createDefaultRefereeKeyRulesTemplate();
    const second = createDefaultRefereeKeyRulesTemplate();
    expect(first).toHaveLength(7);
    expect(first.map((item) => item.title)).toEqual([
      "Timer",
      "重賽",
      "Roll",
      "Ban",
      "FM",
      "暫停",
      "EX",
    ]);
    expect(refereeKeyRuleItemsSchema.safeParse(first).success).toBe(true);
    first[0]!.title = "Changed";
    expect(second[0]!.title).toBe("Timer");
  });

  it("validates item lengths, uniqueness, and allows clearing to an empty list", () => {
    expect(refereeKeyRuleItemsSchema.safeParse([]).success).toBe(true);
    expect(
      refereeKeyRuleItemsSchema.safeParse([
        { id: "a", title: "  ", content: "Text" },
      ]).success,
    ).toBe(false);
    expect(
      refereeKeyRuleItemsSchema.safeParse([
        { id: "a", title: "Timer", content: "   " },
      ]).success,
    ).toBe(false);
    expect(
      refereeKeyRuleItemsSchema.safeParse([
        { id: "dup", title: "A", content: "One" },
        { id: "dup", title: "B", content: "Two" },
      ]).success,
    ).toBe(false);
    expect(
      refereeKeyRuleItemsSchema.safeParse([
        {
          id: "long-title",
          title: "x".repeat(REFEREE_KEY_RULE_TITLE_MAX + 1),
          content: "ok",
        },
      ]).success,
    ).toBe(false);
    expect(
      refereeKeyRuleItemsSchema.safeParse([
        {
          id: "long-content",
          title: "ok",
          content: "x".repeat(REFEREE_KEY_RULE_CONTENT_MAX + 1),
        },
      ]).success,
    ).toBe(false);
    expect(
      refereeKeyRuleItemsSchema.safeParse(
        Array.from({ length: REFEREE_KEY_RULE_MAX_ITEMS + 1 }, (_, i) => ({
          id: `r-${i}`,
          title: `Rule ${i}`,
          content: "Detail",
        })),
      ).success,
    ).toBe(false);
  });

  it("reorders items safely without mutating the source array", () => {
    const items = [
      { id: "1", title: "Timer" },
      { id: "2", title: "Roll" },
      { id: "3", title: "FM" },
    ];
    expect(reorderRefereeKeyRuleItems(items, 2, 0).map((i) => i.id)).toEqual([
      "3",
      "1",
      "2",
    ]);
    expect(reorderRefereeKeyRuleItems(items, 0, 2).map((i) => i.id)).toEqual([
      "2",
      "3",
      "1",
    ]);
    expect(reorderRefereeKeyRuleItems(items, -1, 1).map((i) => i.id)).toEqual([
      "1",
      "2",
      "3",
    ]);
    expect(items.map((i) => i.id)).toEqual(["1", "2", "3"]);
  });

  it("formats single-item copy text cleanly", () => {
    expect(
      formatRefereeKeyRuleCopyText({
        title: " FM ",
        content: " 至少 1 HD 和 1 HR。 ",
      }),
    ).toBe("FM：至少 1 HD 和 1 HR。");
  });

  it("validates roundKeyRulesWrite request and response contracts", () => {
    const items = createDefaultRefereeKeyRulesTemplate();
    expect(
      roundKeyRulesWrite.request.safeParse({ expectedRevision: 0, items })
        .success,
    ).toBe(true);
    expect(
      roundKeyRulesWrite.request.safeParse({
        expectedRevision: -1,
        items,
      }).success,
    ).toBe(false);
    expect(
      roundKeyRulesWrite.response.safeParse({ revision: 1, items }).success,
    ).toBe(true);
  });
});

describe("round key rules API route", () => {
  const roundId = "00000000-0000-4000-8000-000000000002";
  const actor = { osuId: 1, username: "Synthetic Admin" };
  const command = {
    expectedRevision: 0,
    items: [{ id: "timer", title: "Timer", content: "Ban 60s" }],
  };
  const context = {
    params: Promise.resolve({ edition: "synthetic", roundId }),
  };
  const makeRequest = (origin: string) =>
    new Request(
      `http://localhost:3000/api/admin/tournaments/synthetic/rounds/${roundId}/key-rules`,
      {
        method: "POST",
        headers: { Origin: origin, "Content-Type": "application/json" },
        body: JSON.stringify(command),
      },
    );

  beforeEach(() => {
    vi.stubEnv("APP_URL", "http://localhost:3000");
    mocks.user.mockResolvedValue(actor);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetAllMocks();
  });

  it("rejects cross-origin writes before authorization or persistence", async () => {
    expect(
      (await POST(makeRequest("https://other.example"), context)).status,
    ).toBe(403);
    expect(mocks.user).not.toHaveBeenCalled();
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it("binds a valid save to the signed-in actor, edition and round", async () => {
    mocks.save.mockResolvedValue({ revision: 1, items: command.items });
    const response = await POST(makeRequest("http://localhost:3000"), context);
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(mocks.save).toHaveBeenCalledWith(
      actor,
      "synthetic",
      roundId,
      command,
    );
  });

  it("accepts organizer template updates only from the same origin", async () => {
    const payload = { ...command, confirmed: true };
    const templateContext = { params: Promise.resolve({ edition: "synthetic" }) };
    const templateRequest = (origin: string) =>
      new Request("http://localhost:3000/api/admin/tournaments/synthetic/key-rules-template", {
        method: "POST",
        headers: { Origin: origin, "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
    const forbidden = await postTemplate(templateRequest("https://other.example"), templateContext);
    expect(forbidden.status).toBe(403);
    expect(mocks.user).not.toHaveBeenCalled();

    mocks.saveTemplate.mockResolvedValue({ revision: 1, items: command.items });
    const response = await postTemplate(
      templateRequest("http://localhost:3000"),
      templateContext,
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(mocks.saveTemplate).toHaveBeenCalledExactlyOnceWith(actor, "synthetic", payload);
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it("preserves permission failures and version conflicts", async () => {
    for (const status of [403, 409]) {
      mocks.save.mockRejectedValue(new HttpError(status, "Synthetic error"));
      expect(
        (await POST(makeRequest("http://localhost:3000"), context)).status,
      ).toBe(status);
    }
  });
});
