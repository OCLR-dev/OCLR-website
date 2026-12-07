import { describe, expect, it } from "vitest";
import {
  classifyIrcText,
  commandCategoryFromKind,
  deriveWebsiteIrcFlowStatus,
  REFEREE_COMMAND_LEGEND,
} from "../../src/lib/referee-command-highlight";

describe("referee command highlighting and workflow status", () => {
  it("maps every referee command kind to the same category palette as OCLR IRC", () => {
    expect(commandCategoryFromKind("make")).toBe("room");
    expect(commandCategoryFromKind("set")).toBe("room");
    expect(commandCategoryFromKind("addref")).toBe("room");
    expect(commandCategoryFromKind("invite")).toBe("player");
    expect(commandCategoryFromKind("map")).toBe("map");
    expect(commandCategoryFromKind("mods")).toBe("mods");
    expect(commandCategoryFromKind("timer")).toBe("timer");
    expect(commandCategoryFromKind("start")).toBe("match");
    expect(commandCategoryFromKind("abort")).toBe("alert");
    expect(REFEREE_COMMAND_LEGEND).toHaveLength(10);
  });

  it("classifies IRC commands, OCLR notices, BanchoBot receipts, and errors", () => {
    expect(
      classifyIrcText(
        "[OCLR BP #1] PICK FM1 | Red Team | https://osu.ppy.sh/b/2442178",
      )?.category,
    ).toBe("bp-notice");
    expect(
      classifyIrcText(
        "[OCLR BP #2] WITHDRAW PICK FM1 | Red Team | https://osu.ppy.sh/b/2442178",
      ),
    ).toMatchObject({
      category: "alert",
      attention: "required",
    });
    expect(
      classifyIrcText(
        "[OCLR SCORE #3] BP2 | RED 1 - 0 BLUE | Next: PICK BLUE Blue Team",
      )?.category,
    ).toBe("score-notice");
    expect(classifyIrcText("!mp mods NF Freemod")).toMatchObject({
      category: "mods",
      attention: "check",
    });
    expect(
      classifyIrcText("Disabled all mods, enabled FreeMod", { isBot: true }),
    ).toMatchObject({
      category: "mods",
      isBotReply: true,
      attention: "check",
    });
    expect(classifyIrcText("Beatmap not found", { isBot: true })).toMatchObject(
      {
        category: "alert",
        isBotReply: true,
        attention: "required",
      },
    );
    expect(classifyIrcText("glhf everyone")).toBeNull();
  });

  it("derives intervention status for auto queue, FreeMod check, and command failures", () => {
    const running = deriveWebsiteIrcFlowStatus({
      commands: [
        {
          id: "1",
          requestKey: "1",
          text: "!mp map 2442178 0",
          target: "#mp_1001",
          status: "sent",
          recordError: null,
          automation: {
            eventId: "e1",
            selectionId: "s1",
            step: "map",
            predecessorId: null,
            withdrawn: false,
          },
          createdAt: "2026-12-07T00:00:00.000Z",
        },
      ],
    });
    expect(running.intervention).toBe("none");
    expect(running.interventionLabel).toBe("Auto running");
    expect(running.currentCategory).toBe("map");

    const failed = deriveWebsiteIrcFlowStatus({
      commands: [
        {
          id: "2",
          requestKey: "2",
          text: "!mp map 9999999 0",
          target: "#mp_1001",
          status: "failed",
          recordError: "relay:bancho_rejected",
          automation: null,
          createdAt: "2026-12-07T00:00:01.000Z",
        },
      ],
    });
    expect(failed.intervention).toBe("required");
    expect(failed.interventionLabel).toBe("Manual intervention");

    const freemod = deriveWebsiteIrcFlowStatus({
      messages: [
        { sender: "BanchoBot", text: "Disabled all mods, enabled FreeMod" },
      ],
    });
    expect(freemod.intervention).toBe("check");
    expect(freemod.interventionLabel).toBe("Check player Mods");
  });
});
