import { expect, it } from "vitest";
import { discordDeliveryUpdate } from "../../src/lib/discord-webhook-delivery";

const now = new Date("2026-12-12T10:00:00Z");

it("keeps the retry delay and escalates the eighth failed delivery", () => {
  const retry = {
    status: "retry",
    failure: "rate_limited",
    delay: 2500,
  } as const;
  const pending = discordDeliveryUpdate(retry, 7, now);
  expect(pending).toEqual({
    status: "pending",
    failure: "rate_limited",
    updatedAt: now,
    nextAttemptAt: new Date("2026-12-12T10:00:02.500Z"),
  });
  expect(discordDeliveryUpdate(retry, 8, now)).toEqual({
    ...pending,
    status: "attention",
  });
});

it("clears stale failures on success and preserves the reason for cancellation or review", () => {
  const dates = { updatedAt: now, nextAttemptAt: now };
  expect(discordDeliveryUpdate({ status: "sent" }, 8, now)).toEqual({
    ...dates,
    status: "sent",
    failure: null,
  });
  const cancelled = {
    status: "cancelled",
    failure: "destination_changed",
  } as const;
  const attention = { status: "attention", failure: "uncertain" } as const;
  for (const outcome of [cancelled, attention]) {
    expect(discordDeliveryUpdate(outcome, 1, now)).toEqual({
      ...dates,
      ...outcome,
    });
  }
});
