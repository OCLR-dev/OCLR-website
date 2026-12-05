import { localIrcProofs } from "../../src/lib/local-irc-proofs";
import { expect, test } from "@playwright/test";
import { id, workspace } from "./referee-panel-data";

test("defaults to local WebSocket, sends the timer directly and preserves explicit HTTPS selection", async ({
  page,
}) => {
  const w = workspace(),
    key = "b".repeat(64),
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
  let attempts = 0;
  const sessionId = id(402);
  await page.route(endpoint + "/irc/pair", async (r) => {
    const data = r.request().postDataJSON();
    const { desktopProof, browserProof, finishProof } = localIrcProofs(
      key,
      sessionId,
      w.fixture.id,
      1,
      nonce,
      data.clientNonce,
    );
    expect(data).toEqual({
      sessionId,
      desktopNonce: nonce,
      clientNonce: data.clientNonce,
      desktopProof,
    });
    await r.fulfill({ json: { browserProof, finishProof } });
  });
  await page.routeWebSocket("ws://127.0.0.1:24819/oclr-irc/v1", (socket) => {
    if (++attempts === 1) {
      socket.close();
      return;
    }
    let clientNonce = "";
    socket.onMessage((raw) => {
      const input = JSON.parse(String(raw));
      if (input.type === "hello") {
        clientNonce = input.nonce;
        expect(input.fixtureId).toBe(w.fixture.id);
        const proofs = localIrcProofs(
          key,
          sessionId,
          w.fixture.id,
          input.subject,
          nonce,
          clientNonce,
        );
        socket.send(
          JSON.stringify({
            type: "authorize",
            sessionId,
            nonce,
            proof: proofs.desktopProof,
          }),
        );
      } else if (input.type === "pair") {
        const proofs = localIrcProofs(
          key,
          sessionId,
          w.fixture.id,
          1,
          nonce,
          clientNonce,
        );
        expect(input.proof).toBe(proofs.browserProof);
        socket.send(
          JSON.stringify({ type: "paired", proof: proofs.finishProof }),
        );
        socket.send(JSON.stringify({ type: "state", view }));
      } else {
        writes.push(input.body.text);
        socket.send(
          JSON.stringify({ type: "reply", id: input.id, ok: true, view }),
        );
      }
    });
  });
  await page.goto("/referee-panel?theme=light");
  const method = page.getByLabel("IRC connection method");
  await expect(method).toHaveValue("local");
  await expect(page.getByLabel("Pairing key from OCLR IRC")).toHaveCount(0);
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
