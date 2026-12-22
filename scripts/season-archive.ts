import { closeDb } from "../src/db";
import { ArchiveStop, seasonArchivePreview } from "../src/lib/season-archive";
import { assertArchiveOperatorEnvironment } from "./archive-operator-diagnostics";

try {
  assertArchiveOperatorEnvironment();
  const [action, slug, version, ...rest] = process.argv.slice(2);
  if (
    action !== "preview" ||
    !slug ||
    !/^[a-z0-9][a-z0-9-]{0,79}$/.test(slug) ||
    !/^\d+$/.test(version ?? "") ||
    rest.length
  )
    throw new ArchiveStop("Use preview SLUG CONFIGURATION_VERSION.");
  const report = await seasonArchivePreview(slug, Number(version));
  console.log(JSON.stringify(report, null, 2));
  if (!report.ready) process.exitCode = 2;
} catch (error) {
  console.error(
    error instanceof ArchiveStop
      ? error.message
      : "Archive check failed. Check the database, permissions and saved data privately.",
  );
  process.exitCode = 1;
} finally {
  await closeDb();
}
