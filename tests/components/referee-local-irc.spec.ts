import { createHmac } from "node:crypto";
import { expect, test } from "@playwright/test";
import { id, workspace } from "./referee-panel-data";

test("defaults to local WebSocket, sends the timer directly and preserves explicit HTTPS selection", async ({
  page,
}) => {
  const w = workspace(),
    key = "b".repeat(48),
    nonce = "a".repeat(48);
  const endpoint = "**/api/admin/tournaments/synthetic/matches/*/referee";
  const connection = {
    id: id(401),
    roomId: 123,
    ircUsername: "SyntheticRef",
    status: "connected",
    connected: true,
    bpSync: true,
    lastSeenAt: new Date().toISOString(),
  };
  const view = { connection, messages: [], commands: [] };
  const writes: string[] = [];
  let cloud = 0;
  await page.route(endpoint, (r) => r.fulfill({ json: w }));
  await page.route(endpoint + "/mp", (r) =>
    r.fulfill({ json: { binding: null, workspace: w } }),
  );
  await page.route(endpoint + "/irc", (r) => {
    cloud++;
    return r.fulfill({
      json: { connection: null, messages: [], commands: [], workspace: w },
    });
  });
  await page.routeWebSocket("ws://127.0.0.1:24819/oclr-irc/v1", (socket) => {
    socket.onMessage((raw) => {
      const input = JSON.parse(String(raw));
      if (input.type === "pair") {
        const proof = (role: string) =>
          createHmac("sha256", Buffer.from(key, "hex"))
            .update([role, w.fixture.id, 1, nonce, input.nonce].join("|"))
            .digest("hex");
        expect(input.proof).toBe(proof("browser"));
        socket.send(
          JSON.stringify({ type: "paired", proof: proof("desktop") }),
        );
        socket.send(JSON.stringify({ type: "state", view }));
      } else {
        writes.push(input.body.text);
        socket.send(
          JSON.stringify({ type: "reply", id: input.id, ok: true, view }),
        );
      }
    });
    socket.send(JSON.stringify({ type: "challenge", nonce }));
  });
  await page.goto("/referee-panel?theme=light");
  const method = page.getByLabel("IRC connection method");
  await expect(method).toHaveValue("local");
  await page.getByLabel("Pairing key from OCLR IRC").fill(key);
  await page.getByRole("button", { name: "Connect locally" }).click();
  await expect(page.getByText("IRC connected", { exact: true })).toBeVisible();
  await page.getByLabel("IRC command", { exact: true }).fill("!mp timer 90");
  await page.getByRole("button", { name: "Send to local IRC" }).click();
  await expect.poll(() => writes).toEqual(["!mp timer 90"]);
  expect(cloud).toBe(0);
  await page.getByRole("button", { name: "Disconnect relay" }).click();
  await method.selectOption("https");
  await expect.poll(() => cloud).toBeGreaterThan(0);
  await page.reload();
  await expect(method).toHaveValue("https");
});
