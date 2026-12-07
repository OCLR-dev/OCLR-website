import { afterEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "../../src/proxy";
afterEach(() => vi.unstubAllEnvs());
it("redirects untrusted hosts only to the configured canonical origin", () => {
  vi.stubEnv("APP_URL", "https://oclr.example.test");
  const response = proxy(
    new NextRequest("https://attacker.test/tournaments?x=1", {
      headers: { host: "attacker.test" },
    }),
  );
  expect(response.status).toBe(308);
  expect(response.headers.get("location")).toBe(
    "https://oclr.example.test/tournaments?x=1",
  );
});
it("serves a private development origin instead of redirecting to a loop", () => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("APP_URL", "http://192.168.100.31:3000");
  const response = proxy(
    new NextRequest("http://192.168.100.31:3000/tournaments", {
      headers: { host: "192.168.100.31:3000" },
    }),
  );
  expect(response.status).toBe(200);
  expect(response.headers.get("location")).toBeNull();
});
it("lets a private development host reach pages when APP_URL stays loopback", () => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("APP_URL", "http://localhost:3000");
  const response = proxy(
    new NextRequest("http://192.168.100.31:3000/tournaments", {
      headers: { host: "192.168.100.31:3000" },
    }),
  );
  expect(response.status).toBe(200);
  expect(response.headers.get("location")).toBeNull();
});
it("keeps a temporary, uncached canonical redirect for non-private hosts in development", () => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("APP_URL", "http://localhost:3000");
  const response = proxy(
    new NextRequest("http://attacker.test/tournaments", {
      headers: { host: "attacker.test" },
    }),
  );
  // A 308 would stay in the browser after the developer changes APP_URL or
  // returns to localhost, so development redirects must not be permanent.
  expect(response.status).toBe(307);
  expect(response.headers.get("location")).toBe(
    "http://localhost:3000/tournaments",
  );
  expect(response.headers.get("cache-control")).toBe("no-store");
});
it("does not exempt private hosts from production canonical redirects", () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("APP_URL", "https://oclr.example.test");
  const response = proxy(
    new NextRequest("http://192.168.1.2:3000/tournaments?x=1", {
      headers: { host: "192.168.1.2:3000" },
    }),
  );
  expect(response.status).toBe(308);
  expect(response.headers.get("location")).toBe(
    "https://oclr.example.test/tournaments?x=1",
  );
});
it("generates fresh strict script nonces, HSTS and no-store API responses", () => {
  vi.stubEnv("APP_URL", "https://oclr.example.test");
  const request = () =>
    new NextRequest("https://oclr.example.test/api/me", {
      headers: { host: "oclr.example.test", "x-nonce": "attacker-input" },
    });
  const a = proxy(request());
  const b = proxy(request());
  expect(a.headers.get("content-security-policy")).not.toBe(
    b.headers.get("content-security-policy"),
  );
  expect(a.headers.get("content-security-policy")).not.toContain(
    "attacker-input",
  );
  expect(a.headers.get("content-security-policy")).toContain(
    "'strict-dynamic'",
  );
  expect(a.headers.get("strict-transport-security")).toContain("31536000");
  expect(a.headers.get("cache-control")).toBe("no-store");
});

it("delegates cache policy for public osu! image reads", () => {
  const origin = "https://oclr.example.test";
  vi.stubEnv("APP_URL", origin);
  const options = { headers: { host: "oclr.example.test" } };
  for (const method of ["GET", "HEAD"]) {
    const response = proxy(
      new NextRequest(`${origin}/api/osu-images/avatar/42`, {
        ...options,
        method,
      }),
    );
    expect(response.headers.get("cache-control")).toBeNull();
    expect(response.headers.get("content-security-policy")).toContain(
      "frame-ancestors 'none'",
    );
  }
  for (const path of [
    "/api/osu-images/bogus/42",
    "/api/teams/42/avatar",
    "/api/tournaments",
    "/api/admin/osu-images",
  ]) {
    const response = proxy(new NextRequest(origin + path, options));
    expect(response.headers.get("cache-control"), path).toBe("no-store");
  }
  const uncachedRequests: RequestInit[] = [
    { method: "POST" },
    { headers: { cookie: "__Host-oclr_account_preview=synthetic" } },
    { headers: { authorization: "Bearer synthetic" } },
  ];
  for (const extra of uncachedRequests) {
    const headers = new Headers(extra.headers);
    headers.set("host", "oclr.example.test");
    const response = proxy(
      new NextRequest(`${origin}/api/osu-images/avatar/42`, {
        headers,
        method: extra.method,
      }),
    );
    expect(response.headers.get("cache-control")).toBe("no-store");
  }
});
it("keeps no-store outside the canonical anonymous OpenAPI request", () => {
  const origin = "https://oclr.example.test";
  const path = "/api/v1/openapi.json";
  vi.stubEnv("APP_URL", origin);
  const headers = { host: "oclr.example.test" };
  for (const method of ["GET", "HEAD"]) {
    const response = proxy(new NextRequest(origin + path, { method, headers }));
    expect(response.headers.get("cache-control")).toBeNull();
  }
  for (const init of [
    { method: "OPTIONS", headers },
    { headers: { ...headers, authorization: "Bearer synthetic" } },
    { headers: { ...headers, cookie: "oclr_session=synthetic" } },
    { headers: { ...headers, origin: "http://127.0.0.1:3000" } },
    { headers: { ...headers, range: "bytes=0-20" } },
  ]) {
    const response = proxy(new NextRequest(origin + path, init));
    expect(response.headers.get("cache-control")).toBe("no-store");
  }
  for (const pathname of [
    path + "?x=1",
    "/api/v1/public/tournaments",
    "/api/players",
    "/api/players/42",
    "/api/tournaments/example/awards",
    "/api/tournaments/example/bracket",
    "/api/tournaments/example/mappools",
    "/api/tournaments/example/matches",
  ]) {
    const response = proxy(new NextRequest(origin + pathname, { headers }));
    expect(response.headers.get("cache-control"), pathname).toBe("no-store");
  }
});
it("rejects invalid canonical URLs without exposing userinfo or issuing a redirect", () => {
  vi.stubEnv(
    "APP_URL",
    "https://username:synthetic-private-value@oclr.example.test",
  );
  const response = proxy(
    new NextRequest("https://oclr.example.test/", {
      headers: { host: "oclr.example.test" },
    }),
  );
  expect(response.status).toBe(503);
  expect(response.headers.get("location")).toBeNull();
});

it("allows object URLs only as images, retaining script/connect/object restrictions (#440)", () => {
  const response = proxy(
    new NextRequest("http://localhost:3000/", {
      headers: { host: "localhost:3000" },
    }),
  );
  const directives = response.headers
    .get("content-security-policy")!
    .split("; ");
  expect(directives.find((d) => d.startsWith("img-src "))).toContain("blob:");
  expect(
    directives.filter((d) => !d.startsWith("img-src ")).join("; "),
  ).not.toContain("blob:");
  expect(directives).toContain("object-src 'none'");
  expect(directives).toContain("connect-src 'self'");
});

it("allows token transport only to owned versioned API namespaces", () => {
  vi.stubEnv("APP_URL", "https://oclr.example.test");
  for (const [path, status] of [
    ["/api/v1/me", 200],
    ["/api/desktop/v1/me", 200],
    ["/api/referee/v1/me/fixtures", 200],
    ["/api/referee/v1/fixtures/example/relay", 200],
    ["/api/me", 403],
    ["/api/admin/tournaments/example", 403],
    ["/api/desktop/v10/me", 403],
    ["/api/referee/v1-untrusted/me", 403],
    ["/desktop/authorize", 403],
  ] as const) {
    const response = proxy(
      new NextRequest(`https://oclr.example.test${path}`, {
        headers: {
          host: "oclr.example.test",
          authorization: "Bearer synthetic-token",
        },
      }),
    );
    expect(response.status, path).toBe(status);
  }
});

it("permits the validated native loopback callback only on the consent document", () => {
  vi.stubEnv("APP_URL", "https://oclr.example.test");
  for (const path of [
    "/desktop/authorize",
    "/desktop/authorize/untrusted",
    "/desktop/sessions",
    "/api/desktop/v1/auth/decision",
    "/admin",
  ]) {
    const response = proxy(
      new NextRequest(`https://oclr.example.test${path}`, {
        headers: { host: "oclr.example.test" },
      }),
    );
    const directives = response.headers
      .get("content-security-policy")!
      .split("; ");
    expect(directives.find((item) => item.startsWith("form-action "))).toBe(
      path === "/desktop/authorize"
        ? "form-action 'self' http://127.0.0.1:*/oclr/callback"
        : "form-action 'self'",
    );
    expect(directives).toContain("connect-src 'self'");
    expect(directives).toContain("object-src 'none'");
    expect(directives).toContain("upgrade-insecure-requests");
  }
});

it("gives the IRC socket worker its own loopback-only policy while the HTTPS document keeps automatic upgrades", () => {
  const origin = "https://oclr.example.test";
  vi.stubEnv("APP_URL", origin);
  const headersFor = (path: string) =>
    proxy(
      new NextRequest(origin + path, {
        headers: { host: "oclr.example.test" },
      }),
    ).headers;
  const worker = headersFor("/irc/local-socket.js");
  expect(worker.get("content-security-policy")?.split("; ")).toEqual([
    "default-src 'none'",
    "connect-src wss://127.0.0.1:24820/oclr-irc/v1 ws://127.0.0.1:24819/oclr-irc/v1",
    "frame-ancestors 'none'",
  ]);
  expect(worker.get("strict-transport-security")).toContain("31536000");
  for (const path of [
    "/admin",
    "/admin/tournaments/s11/matches/fixture/referee",
    "/irc/other.js",
  ]) {
    const directives = headersFor(path)
      .get("content-security-policy")!
      .split("; ");
    expect(directives).toContain("worker-src 'self'");
    expect(directives).toContain("connect-src 'self'");
    expect(directives).toContain("upgrade-insecure-requests");
  }
});
