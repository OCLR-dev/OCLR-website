import { describe, expect, it } from "vitest";
import { changeMappoolWrite } from "../../src/lib/mappool-write-contracts";
import { auditActionTone } from "../../src/components/audit-log-view";

const poolId = "11111111-1111-4111-8111-111111111111";

describe("draft mappool deletion contract", () => {
  it("accepts a valid confirmed pool_delete command", () => {
    const parsed = changeMappoolWrite.request.safeParse({
      action: "pool_delete",
      poolId,
      expectedVersion: 0,
      confirmed: true,
    });
    expect(parsed.success).toBe(true);
  });

  it("rejects unconfirmed, invalid, or extra-field pool_delete commands", () => {
    expect(
      changeMappoolWrite.request.safeParse({
        action: "pool_delete",
        poolId,
        expectedVersion: 0,
      }).success,
    ).toBe(false);

    expect(
      changeMappoolWrite.request.safeParse({
        action: "pool_delete",
        poolId: "not-a-uuid",
        expectedVersion: 0,
        confirmed: true,
      }).success,
    ).toBe(false);

    expect(
      changeMappoolWrite.request.safeParse({
        action: "pool_delete",
        poolId,
        expectedVersion: -1,
        confirmed: true,
      }).success,
    ).toBe(false);

    expect(
      changeMappoolWrite.request.safeParse({
        action: "pool_delete",
        poolId,
        expectedVersion: 1,
        confirmed: true,
        force: true,
      }).success,
    ).toBe(false);
  });

  it("assigns danger audit tone to pool_delete", () => {
    expect(auditActionTone("pool_delete")).toBe("danger");
  });
});
