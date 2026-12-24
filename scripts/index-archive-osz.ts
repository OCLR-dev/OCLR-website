import { indexArchiveBeatmaps } from "../src/lib/archive-beatmap-cache";

const args = process.argv.slice(2);
if (args.some((arg) => arg !== "--dry-run"))
  throw new Error("Usage: npm run archive:osz:index -- [--dry-run]");
console.log(
  JSON.stringify(
    await indexArchiveBeatmaps(args.includes("--dry-run")),
    null,
    2,
  ),
);
