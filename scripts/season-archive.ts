import { readFile } from "node:fs/promises";
import { closeDb } from "../src/db";
import {
  ArchiveStop,
  seasonArchiveDifferences,
  seasonArchivePreview,
} from "../src/lib/season-archive";
import { switchSeasonArchive } from "../src/lib/season-archive-switch";
import { assertArchiveOperatorEnvironment } from "./archive-operator-diagnostics";
try {
  assertArchiveOperatorEnvironment();
  const [action, slug, version, ...rest] = process.argv.slice(2);
  if (
    !slug ||
    !/^[a-z0-9][a-z0-9-]{0,79}$/.test(slug) ||
    !/^\d+$/.test(version ?? "")
  )
    throw new ArchiveStop(
      "An edition slug and configuration version are required.",
    );
  if (
    action === "preview" &&
    (!rest.length || (rest.length === 2 && rest[0] === "--compare"))
  ) {
    const report = await seasonArchivePreview(slug, Number(version));
    const differences = rest.length
      ? seasonArchiveDifferences(
          report,
          JSON.parse(await readFile(rest[1], "utf8")),
        )
      : undefined;
    const ready = report.ready && !differences?.length;
    console.log(JSON.stringify({ ...report, differences, ready }, null, 2));
    if (!ready) process.exitCode = 2;
  } else if (
    (action === "seal" || action === "restore") &&
    rest.length === 3 &&
    rest[1] === "--approved" &&
    rest[2] === "--backup-verified"
  ) {
    const report = await switchSeasonArchive(
      action,
      slug,
      Number(version),
      rest[0],
    );
    console.log(JSON.stringify({ slug, action, ...report }));
  } else {
    throw new ArchiveStop(
      "Use preview SLUG VERSION [--compare FILE] or seal|restore SLUG VERSION DIGEST --approved --backup-verified.",
    );
  }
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
