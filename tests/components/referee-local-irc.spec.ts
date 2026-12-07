import type { RefereeMpView } from "../../src/lib/referee-mp";
import { localIrcProofs } from "../../src/lib/local-irc-proofs";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { WebSocketServer } from "ws";
import { expect, test as base } from "@playwright/test";
import { id, workspace } from "./referee-panel-data";

// A dedicated worker creates its own socket outside Playwright's page routing.
const test = base.extend<{ desktop: WebSocketServer }>({
  desktop: async ({ context, baseURL }, provide) => {
    const server = new WebSocketServer({
      host: "127.0.0.1",
      port: 0,
      path: "/oclr-irc/v1",
    });
    try {
      await once(server, "listening");
      const { port } = server.address() as AddressInfo;
      await context.addCookies([
        { name: "synthetic-irc-port", value: String(port), url: baseURL! },
      ]);
      await provide(server);
    } finally {
      for (const client of server.clients) client.terminate();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  },
});

test("retries local WebSocket every three seconds, sends the timer and preserves explicit HTTPS selection", async ({
  page,
  desktop,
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
  const timerKeys: string[] = [];
  const forcedFrom: string[] = [];
  let cloud = 0;
  await page.route(endpoint, (r) => r.fulfill({ json: w }));
  let binding: RefereeMpView["binding"] = null;
  await page.route(endpoint + "/mp", (r) => {
    const command = r.request().postDataJSON();
    if (command.action === "bind") {
      expect(command.match).toBe(String(connection.roomId));
      expect(command.expectedRevision).toBe(0);
      binding = {
        matchId: connection.roomId,
        revision: 1,
        enabled: true,
        nextPollAt: new Date(Date.now() + 60000).toISOString(),
        lastCheckedAt: null,
        error: null,
        issues: [],
        issueCount: 0,
        syncing: false,
      };
    }
    return r.fulfill({ json: { binding, workspace: w } });
  });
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
  desktop.on("connection", (socket) => {
    if (++attempts <= 2) {
      socket.close();
      return;
    }
    let clientNonce = "";
    socket.on("message", (raw) => {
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
        if (input.body.text === "!mp timer 90") {
          timerKeys.push(input.body.requestKey);
          if (timerKeys.length === 1) {
            socket.terminate();
            return;
          }
          if (timerKeys.length <= 3) {
            socket.send(
              JSON.stringify({
                type: "reply",
                id: input.id,
                ok: false,
                retryable: true,
              }),
            );
            return;
          }
        }
        writes.push(input.body.text);
        if (input.body.forceFromCommandId)
          forcedFrom.push(input.body.forceFromCommandId);
        socket.send(
          JSON.stringify({ type: "reply", id: input.id, ok: true, view }),
        );
      }
    });
  });
  await page.addInitScript(() => {
    const SocketWorker = Worker;
    const count = (name: string) => {
      const state = document.documentElement.dataset;
      state[name] = String(Number(state[name] ?? 0) + 1);
    };
    window.Worker = class extends SocketWorker {
      constructor(script: string | URL, options?: WorkerOptions) {
        super(script, options);
        if (script !== "/irc/local-socket.js") return;
        count("ircPairingAttempts");
        this.addEventListener("message", ({ data }) => {
          if (data?.type === "close") count("ircPairingFailures");
        });
      }
    };
  });
  const count = (name: string) =>
    page.evaluate(
      (key) => Number(document.documentElement.dataset[key] ?? 0),
      name,
    );
  const now = Date.now();
  await page.clock.install({ time: now });
  await page.clock.pauseAt(now + 10000);
  await page.goto("/referee-panel?theme=light");
  for (const failed of [1, 2]) {
    await expect.poll(() => count("ircPairingFailures")).toBe(failed);
    await page.clock.runFor(2999);
    expect(await count("ircPairingAttempts")).toBe(failed);
    await page.clock.runFor(1);
    expect(await count("ircPairingAttempts")).toBe(failed + 1);
  }
  await page.clock.resume();
  const method = page.getByLabel("IRC connection method");
  await expect(method).toHaveValue("local");
  await expect(page.getByLabel("Pairing key from OCLR IRC")).toHaveCount(0);
  await expect(page.getByText("IRC connected", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Automatic sync", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByLabel("IRC command", { exact: true }).fill("!mp timer 90");
  await page.getByRole("button", { name: "Send to local IRC" }).click();
  await expect.poll(() => writes, { timeout: 15000 }).toEqual(["!mp timer 90"]);
  expect(timerKeys).toHaveLength(4);
  expect(new Set(timerKeys).size).toBe(1);
  const make = "!mp make OCLR S11: (紅隊) vs (藍隊)";
  for (const socket of desktop.clients) {
    socket.send(
      JSON.stringify({
        type: "state",
        view: {
          ...view,
          connection: { ...connection, roomId: 0 },
          commands: [
            {
              id: id(403),
              requestKey: id(404),
              text: make,
              target: "BanchoBot",
              createdAt: new Date().toISOString(),
              status: "failed",
              recordError: "relay:make_previous_open",
              automation: null,
            },
          ],
        },
      }),
    );
  }
  await expect(
    page.getByText(
      "The previous MP room is still open. Close it before creating another room.",
    ),
  ).toBeVisible();
  await expect(page.getByText("Force create a new room")).toHaveCount(0);
  for (const socket of desktop.clients) {
    socket.send(
      JSON.stringify({
        type: "state",
        view: {
          ...view,
          connection: { ...connection, roomId: 0 },
          commands: [
            {
              id: id(405),
              requestKey: id(406),
              text: make,
              target: "BanchoBot",
              createdAt: new Date().toISOString(),
              status: "failed",
              recordError: "relay:make_mp_unavailable",
              forceMakeAvailable: true,
              automation: null,
            },
          ],
        },
      }),
    );
  }
  await page.getByText("Force create a new room", { exact: true }).click();
  await expect(
    page.getByText("The previous room may still exist.", { exact: false }),
  ).toBeVisible();
  expect(writes).toEqual(["!mp timer 90"]);
  await page.getByRole("button", { name: "Confirm new room" }).click();
  await expect.poll(() => writes).toEqual(["!mp timer 90", make]);
  expect(forcedFrom).toEqual([id(405)]);
  expect(cloud).toBe(0);
  await page.getByRole("button", { name: "Disconnect relay" }).click();
  await method.selectOption("https");
  await expect.poll(() => cloud).toBeGreaterThan(0);
  await page.reload();
  await expect(method).toHaveValue("https");
});
