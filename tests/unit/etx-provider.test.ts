import { once } from "node:events";
import { createServer } from "node:http";
import { type AddressInfo } from "node:net";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { fetchEtxRating } from "../../src/lib/etx-provider";

beforeEach(() => {
  vi.stubEnv("OCLR_ETX_PROXY_URL", "");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function reply(payload: unknown) {
  const request = vi.fn().mockResolvedValue(Response.json(payload));
  vi.stubGlobal("fetch", request);
  return request;
}

it("requests one osu! UID and projects the total and five observed mod ratings", async () => {
  vi.stubEnv("OCLR_CHAT_PROXY_URL", "http://chat-proxy.example");
  const request = reply({
    osuUserId: "42",
    duelRating: {
      osuDuelStarRating: "5.12345",
      osuNoModDuelStarRating: "0.00",
      osuHiddenDuelStarRating: 5.1,
      osuHardRockDuelStarRating: "4.25",
      osuDoubleTimeDuelStarRating: 6,
      osuFreeModDuelStarRating: "2.75",
      osuDuelProvisional: false,
      osuDuelOutdated: true,
      osuHiddenDuelStarRatingLimited: true,
    },
  });
  await expect(fetchEtxRating(42)).resolves.toEqual({
    value: 5.12345,
    provisional: false,
    outdated: true,
    mods: { NM: 0, HD: 5.1, HR: 4.25, DT: 6, FM: 2.75 },
  });
  const [url, options] = request.mock.calls[0];
  expect(options).not.toHaveProperty("dispatcher");
  expect(String(url)).toBe(
    "https://www.eliteronix.de/elitebotix/api/player-duelrating?u=42",
  );
  expect(options).toMatchObject({
    redirect: "error",
    cache: "no-store",
    signal: expect.any(AbortSignal),
  });
});

it("uses the ETX proxy for CONNECT and never retries a rejected tunnel directly", async () => {
  const tunnel = vi.fn();
  const proxy = createServer();
  proxy.on("connect", (request, socket) => {
    tunnel(request.url, request.headers["proxy-authorization"]);
    socket.end(
      "HTTP/1.1 407 Proxy Authentication Required\r\nContent-Length: 0\r\n\r\n",
    );
  });
  proxy.listen(0, "127.0.0.1");
  await once(proxy, "listening");
  const { port } = proxy.address() as AddressInfo;
  vi.stubEnv("OCLR_ETX_PROXY_URL", `http://user:p%40ss@127.0.0.1:${port}`);
  const nativeFetch = globalThis.fetch;
  const request = vi.fn<typeof fetch>((input, init) => {
    // A regression must never send this test's UID to the public API.
    if (!init || !("dispatcher" in init)) throw new Error("Direct request");
    return nativeFetch(input, init);
  });
  vi.stubGlobal("fetch", request);
  try {
    await expect(fetchEtxRating(42)).rejects.toThrow();
    expect(tunnel).toHaveBeenCalledWith(
      "www.eliteronix.de:443",
      "Basic " + Buffer.from("user:p@ss").toString("base64"),
    );
    expect(request).toHaveBeenCalledTimes(1);
  } finally {
    proxy.close();
  }
});

it.each([{ osuUserId: 42 }, {}])(
  "uses the requested UID when an optional echoed UID is absent or matching",
  async (identity) => {
    reply({
      ...identity,
      duelRating: {
        osuDuelStarRating: 0,
        osuNoModDuelStarRating: null,
        osuHiddenDuelStarRating: 0,
        osuDuelProvisional: null,
      },
    });
    await expect(fetchEtxRating(42)).resolves.toEqual({
      value: 0,
      mods: { HD: 0 },
      provisional: null,
      outdated: null,
    });
  },
);

it.each([
  { osuUserId: "43", duelRating: { osuDuelStarRating: "5" } },
  { osuUserId: null, duelRating: { osuDuelStarRating: "5" } },
  { duelRating: { osuDuelStarRating: null } },
  { duelRating: { osuDuelStarRating: "", osuHiddenDuelStarRating: "3" } },
  { duelRating: { osuDuelStarRating: -1 } },
  { duelRating: { osuDuelStarRating: "5", osuHardRockDuelStarRating: "NaN" } },
  { duelRating: { osuDuelStarRating: "5", osuDuelOutdated: "false" } },
])(
  "rejects a mismatched identity or malformed observation",
  async (payload) => {
    reply(payload);
    await expect(fetchEtxRating(42)).rejects.toThrow();
  },
);

it("distinguishes the documented missing rating and rate limit from transient failures", async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce(
      new Response("No duel rating found for the specified osu! user id", {
        status: 404,
      }),
    )
    .mockResolvedValueOnce(
      new Response(null, { status: 429, headers: { "Retry-After": "1200" } }),
    )
    .mockResolvedValueOnce(new Response("Unknown route", { status: 404 }))
    .mockResolvedValueOnce(new Response(null, { status: 500 }))
    .mockResolvedValueOnce(new Response("malformed JSON"))
    .mockRejectedValueOnce(new DOMException("Timed out", "TimeoutError"));
  vi.stubGlobal("fetch", request);
  await expect(fetchEtxRating(42)).resolves.toBeNull();
  await expect(fetchEtxRating(42)).resolves.toEqual({
    kind: "throttled",
    retryAfter: "1200",
  });
  for (let failure = 0; failure < 4; failure++)
    await expect(fetchEtxRating(42)).rejects.toThrow();
  await expect(fetchEtxRating(0)).rejects.toThrow();
  expect(request).toHaveBeenCalledTimes(6);
});

it("rejects an oversized provider body before storing any fields", async () => {
  reply({ duelRating: { osuDuelStarRating: 5 }, padding: "x".repeat(65536) });
  await expect(fetchEtxRating(42)).rejects.toThrow(
    "Invalid rating response body",
  );
});
