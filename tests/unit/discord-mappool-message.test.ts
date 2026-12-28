import { describe, expect, it } from "vitest";
import { deliverDiscordWebhook } from "../../src/lib/discord-webhook-delivery";
import { discordMappoolMessage } from "../../src/lib/discord-result-message";

const pool = {
  locale: "en" as const,
  origin: "https://oclr.example.test",
  slug: "test-cup",
  poolId: "synthetic-pool",
  poolName: "Synthetic pool",
  roundName: "Synthetic round",
  mappackUrl: null,
  recipientUids: [],
};

describe("Discord mappool cards", () => {
  it("keeps parentheses inside the mappack link destination", () => {
    const url = "https://files.example.test/Round_(A)/pool).zip?rev=(B)";
    const card = discordMappoolMessage({
      ...pool,
      kind: "published",
      changes: [],
      mappackUrl: url,
    });
    expect(card.embeds[0].description).toContain(
      `[Download Mappack](<${url}>)`,
    );
  });

  it("keeps both long release links within the embed limit without truncation", () => {
    const mappackUrl = "https://example.test/" + "a".repeat(2020);
    const showcaseVodUrl = "https://example.test/" + "b".repeat(2020);
    const card = discordMappoolMessage({
      ...pool,
      kind: "published",
      changes: [],
      mappackUrl,
      showcaseVodUrl,
    });
    expect(card.embeds[0].description.length).toBeLessThanOrEqual(4096);
    expect(card.embeds[0].description).toContain(mappackUrl);
    expect(card.textAttachment?.text).toContain(showcaseVodUrl);
  });

  it("includes every changed slot in a large discontinuous reorder within Discord's description limit", () => {
    // Swap the first two slots in every group of three in a full 999-slot category.
    const positions = Array.from({ length: 999 }, (_, i) => i + 1).filter(
      (i) => i % 3 !== 0,
    );
    const card = discordMappoolMessage({
      ...pool,
      kind: "changed",
      poolName: "*".repeat(80),
      roundName: "🎵".repeat(80),
      changes: positions.map((position) => ({
        slot: `NM${position}`,
        before: position,
        after: position % 3 === 1 ? position + 1 : position - 1,
      })),
    });
    const text = card.embeds[0].description;
    expect(text.length).toBeLessThanOrEqual(4096);
    const listed = [...text.matchAll(/NM(\d+)(?:–(?:NM)?(\d+))?/g)].flatMap(
      ([, first, last]) => {
        const start = Number(first);
        return Array.from(
          { length: Number(last ?? first) - start + 1 },
          (_, i) => start + i,
        );
      },
    );
    expect(listed).toEqual(positions);
  });

  it("delivers a complete attachment when combined draft edits exceed one embed", async () => {
    const changes = ["NM", "HD", "HR"].flatMap((category) =>
      Array.from({ length: 500 }, (_, i) => ({
        slot: `${category}${i * 2 + 1}`,
        before: i + 1,
        after: i + 2,
      })),
    );
    const message = discordMappoolMessage({
      ...pool,
      kind: "changed",
      changes,
    });
    expect(message.embeds[0].description.length).toBeLessThanOrEqual(4096);
    const outcome = await deliverDiscordWebhook(
      "https://discord.example.test/test",
      message,
      null,
      async (_url, init) => {
        const data = await new Response(init.body, {
          headers: init.headers,
        }).formData();
        const payload = JSON.parse(String(data.get("payload_json")));
        expect(payload).not.toHaveProperty("textAttachment");
        expect(payload.embeds).toEqual(message.embeds);
        const file = data.get("files[0]") as File;
        expect(file.name).toBe("changed-slots.txt");
        expect(
          (await file.text()).split("\n").map((line) => line.split(" ")[0]),
        ).toEqual(changes.map((change) => change.slot));
        return Response.json({ id: "123456789012345678" });
      },
    );
    expect(outcome.status).toBe("sent");
  });
});
