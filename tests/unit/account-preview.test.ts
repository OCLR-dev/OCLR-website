import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/auth/account-preview/route";
import {
  accountPreviewAction,
  accountPreviewCookie,
  requestMethodHeader,
} from "@/lib/account-preview-model";
import { canPreviewAccounts } from "@/lib/auth/account-preview";
import { requireBrowserSession } from "@/lib/auth/user";
import { proxy } from "@/proxy";

vi.mock("next/headers.js", () => ({
  cookies: async () => ({ has: () => true }),
}));

const origin = "https://oclr.example.test";
const host = new URL(origin).host;

beforeEach(() => {
  vi.stubEnv("APP_URL", origin);
  vi.stubEnv("ADMIN_OSU_IDS", "60,61");
  vi.stubEnv("OCLR_ACCOUNT_PREVIEW_ADMIN_OSU_IDS", "60,62");
  vi.stubEnv("OCLR_DATA_SOURCE", "database");
});
afterEach(() => vi.unstubAllEnvs());

it("requires explicit preview opt-in from HTTPS bootstrap Admins", () => {
  expect(canPreviewAccounts(60)).toBe(true);
  expect(canPreviewAccounts(61)).toBe(false);
  expect(canPreviewAccounts(62)).toBe(false);
  vi.stubEnv("OCLR_DATA_SOURCE", "remote");
  expect(canPreviewAccounts(60)).toBe(false);
  vi.stubEnv("OCLR_DATA_SOURCE", "database");
  vi.stubEnv("APP_URL", "http://127.0.0.1:3000");
  expect(canPreviewAccounts(60)).toBe(false);
});

it("rejects cross-origin, bearer and malformed start requests before reading sessions", async () => {
  function request(form: URLSearchParams, headers?: HeadersInit) {
    return new NextRequest(`${origin}${accountPreviewAction}`, {
      method: "POST",
      headers: { host, origin, ...headers },
      body: form,
    });
  }
  const start = new URLSearchParams({ action: "start", osuId: "61" });
  expect(
    (await POST(request(start, { origin: "https://other.example.test" })))
      .status,
  ).toBe(403);
  expect(
    (await POST(request(start, { authorization: "Bearer synthetic" }))).status,
  ).toBe(403);
  expect((await POST(request(start))).status).toBe(401);
  start.append("osuId", "62");
  expect((await POST(request(start))).status).toBe(400);
});

it("blocks writes and authentication transitions, preserves reads and lets the operator exit", () => {
  const request = (path: string, method: string) =>
    new NextRequest(`${origin}${path}`, {
      method,
      headers: {
        host,
        cookie: `${accountPreviewCookie}=preview`,
        [requestMethodHeader]: "GET",
      },
    });
  expect(
    proxy(request("/api/tournaments/s11/registration", "POST")).status,
  ).toBe(403);
  expect(proxy(request("/dashboard", "POST")).status).toBe(403);
  expect(proxy(request("/auth/osu/callback", "GET")).status).toBe(403);
  expect(proxy(request(accountPreviewAction, "POST")).status).toBe(200);
  const read = proxy(request("/dashboard", "GET"));
  expect(read.headers.get("cache-control")).toBe("no-store");
  expect(read.headers.get(`x-middleware-request-${requestMethodHeader}`)).toBe(
    "GET",
  );
});

it("keeps session-only operations closed even outside Proxy", async () => {
  await expect(requireBrowserSession()).rejects.toMatchObject({ status: 403 });
});
