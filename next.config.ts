import { remoteConfiguration } from "./src/lib/data-source";
import { isPrivateNetworkHostname } from "./src/lib/site-origin";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { publicAssetCacheHeaders } from "./src/lib/static-asset-cache";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { REPLAY_BEATMAP_MAX_BYTES } from "./src/lib/replay-model";
if (
  process.env.OCLR_DATA_SOURCE &&
  process.env.OCLR_DATA_SOURCE !== "database" &&
  (process.env.OCLR_DATA_SOURCE !== "remote" ||
    process.env.NODE_ENV !== "development")
)
  throw new Error(
    "Remote data is available only with next dev; production requires database mode.",
  );
if (process.env.OCLR_DATA_SOURCE === "remote") remoteConfiguration();
// A private IPv4 APP_URL is accepted only by next dev, so this allowlist never
// reaches a production server. It lets a phone on the same network load the
// dev assets that Next otherwise answers only for the startup hostname.
const developmentOrigins = (() => {
  if (process.env.NODE_ENV !== "development" || !process.env.APP_URL) return [];
  try {
    const { hostname } = new URL(process.env.APP_URL);
    return isPrivateNetworkHostname(hostname) ? [hostname] : [];
  } catch {
    return [];
  }
})();
const deploymentMarker = join(process.cwd(), ".oclr-deployment-id");
const deploymentId =
  process.env.NODE_ENV === "production"
    ? existsSync(deploymentMarker)
      ? readFileSync(deploymentMarker, "utf8").trim()
      : process.env.NEXT_DEPLOYMENT_ID
    : undefined;
const config: NextConfig = {
  poweredByHeader: false,
  ...(deploymentId
    ? {
        deploymentId,
        // Scope the build manifest paths as well as the client navigation.
        generateBuildId: async () => deploymentId,
      }
    : {}),
  images: {
    remotePatterns: [
      new URL("https://assets.ppy.sh/beatmaps/*/covers/fullsize.jpg"),
    ],
    maximumRedirects: 0,
    maximumResponseBody: 8 * 1024 * 1024,
    maximumDiskCacheSize: 128 * 1024 * 1024,
  },
  ...(developmentOrigins.length
    ? { allowedDevOrigins: developmentOrigins }
    : {}),
  distDir: process.env.OCLR_DATA_SOURCE === "remote" ? ".next-remote" : ".next",
  experimental: {
    // Keep workspace styles out of the public homepage's critical CSS.
    cssChunking: { type: "graph", requestCost: 4096 },
    // Remove unreachable compiler artifacts from the persistent Turbopack cache.
    turbopackGc: true,
    // Each release builds in a fresh directory alongside the running server.
    ...(process.env.OCLR_RELEASE_BUILD === "1"
      ? { cpus: 1, turbopackFileSystemCacheForBuild: false }
      : {}),
    // Backup imports skip Proxy's body clone. OSZ uploads still use it.
    proxyClientMaxBodySize: REPLAY_BEATMAP_MAX_BYTES + 16384,
    ...(process.env.OCLR_DATA_SOURCE === "remote"
      ? { serverComponentsHmrCache: false }
      : {}),
  },
  ...(process.env.OCLR_DATA_SOURCE === "remote"
    ? {
        logging: { fetches: { fullUrl: false, hmrRefreshes: false } },
      }
    : {}),
  async redirects() {
    return [
      {
        source: "/wiki/liru-gallery",
        destination: "/amusement/gallery",
        permanent: true,
      },
      { source: "/wiki/liru", destination: "/amusement/liru", permanent: true },
      {
        source: "/docs/wiki",
        destination: "/docs/article",
        permanent: true,
      },
      {
        source: "/docs/wiki/:article",
        destination: "/docs/article/:article",
        permanent: true,
      },
      { source: "/news", destination: "/docs/news", permanent: true },
      {
        source: "/news/:slug",
        destination: "/docs/news/:slug",
        permanent: true,
      },
      { source: "/wiki", destination: "/docs/article", permanent: true },
      {
        source: "/wiki/:article",
        destination: "/docs/article/:article",
        permanent: true,
      },
      { source: "/about", destination: "/docs/about", permanent: true },
      {
        source: "/gallery",
        destination: "/amusement/gallery",
        permanent: true,
      },
      {
        source: "/games/ocl-chess",
        destination: "/amusement/chess",
        permanent: true,
      },
      {
        source: "/dominance",
        destination: "/ranking/dominance",
        permanent: true,
      },
      {
        source: "/tournaments/:edition/participants",
        destination: "/tournaments/:edition/players",
        permanent: true,
      },
      {
        source: "/tournaments/:edition/results/awards",
        destination: "/tournaments/:edition/awards",
        permanent: true,
      },
    ];
  },
  async rewrites() {
    const replayPath =
      "/tournaments/:edition/showcase/pools/:poolId/replays/:replayId";
    return {
      beforeFiles: [
        // Use the native Node API before the App Router's /api/v1 catch-all.
        {
          source: `/api/v1/streaming${replayPath}`,
          destination: `/api/internal/streaming${replayPath}`,
        },
      ],
    };
  },
  async headers() {
    return [
      {
        source: "/api/admin/backups",
        headers: [
          {
            key: "Content-Security-Policy",
            value: "default-src 'none'; frame-ancestors 'none'",
          },
          { key: "Cache-Control", value: "no-store" },
          ...(process.env.APP_URL?.startsWith("https://")
            ? [{ key: "Strict-Transport-Security", value: "max-age=31536000" }]
            : []),
        ],
      },
      ...publicAssetCacheHeaders(
        join(process.cwd(), "public"),
        process.env.NODE_ENV === "production",
      ),
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
};
// Review the watcher audit exception in docs/ci.md before enabling extraction.
export default createNextIntlPlugin()(config);
