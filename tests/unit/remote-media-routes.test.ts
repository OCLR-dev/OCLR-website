import { afterEach, expect, it, vi } from "vitest";
import { GET as artwork } from "@/app/api/tournaments/[edition]/artwork/[file]/route";
import { GET as avatar } from "@/app/api/teams/[teamId]/avatar/route";
import { GET as replay } from "@/app/api/admin/tournaments/[edition]/mappools/entries/[entryId]/replays/[replayId]/route";
import { frontendMedia } from "@/lib/frontend-media";
import { RemoteDataError } from "@/lib/remote-errors";

vi.mock("@/lib/auth/user", () => ({
  requireUser: async () => ({ osuId: 1, username: "Synthetic" }),
}));
vi.mock("@/lib/next-frontend-request", () => ({
  withFrontendReadRequest: (read: () => Promise<Response>) => read(),
}));
vi.mock("@/lib/frontend-media", () => ({ frontendMedia: vi.fn() }));
afterEach(() => vi.unstubAllEnvs());

it("keeps the team avatar private if access expires during the media read", async () => {
  vi.stubEnv("OCLR_DATA_SOURCE", "remote");
  vi.mocked(frontendMedia).mockRejectedValueOnce(
    new RemoteDataError("REMOTE_EXPIRED", 401),
  );
  const teamId = crypto.randomUUID();
  const response = await avatar(new Request("http://localhost/"), {
    params: Promise.resolve({ teamId }),
  });
  expect(frontendMedia).toHaveBeenCalledWith(`/media/teams/${teamId}/avatar`);
  expect(response.status).toBe(404);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.text()).toBe("");
});

it("returns the upstream status when a remote replay download is denied", async () => {
  vi.stubEnv("OCLR_DATA_SOURCE", "remote");
  vi.mocked(frontendMedia).mockRejectedValueOnce(
    new RemoteDataError("REMOTE_FORBIDDEN", 403),
  );
  const response = await replay(new Request("http://localhost/"), {
    params: Promise.resolve({
      edition: "test-cup",
      entryId: crypto.randomUUID(),
      replayId: crypto.randomUUID(),
    }),
  });
  expect(response.status).toBe(403);
  expect(response.headers.get("cache-control")).toBe("no-store");
});

it("proxies only validated edition artwork and fails closed on expired access", async () => {
  vi.stubEnv("OCLR_DATA_SOURCE", "remote");
  const id = crypto.randomUUID();
  const get = (file: string) =>
    artwork(new Request("https://oclr.example.test/"), {
      params: Promise.resolve({ edition: "s12", file }),
    });
  vi.mocked(frontendMedia)
    .mockClear()
    .mockRejectedValueOnce(new RemoteDataError("REMOTE_EXPIRED", 401));
  expect((await get(id + ".png")).status).toBe(404);
  expect(frontendMedia).not.toHaveBeenCalled();
  const denied = await get(id + ".webp");
  expect(frontendMedia).toHaveBeenCalledWith(
    "/media/tournaments/s12/artwork/" + id,
  );
  expect(denied.status).toBe(404);
  expect(denied.headers.get("cache-control")).toContain("no-store");
});
