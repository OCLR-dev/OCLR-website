import { afterEach, expect, it, vi } from "vitest";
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
