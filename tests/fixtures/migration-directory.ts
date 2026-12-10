import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

type MigrationJournalEntry = { idx: number; tag: string; when: number };
type MigrationJournal = { entries: MigrationJournalEntry[] };

export function createTemporaryMigrationDirectory(prefix: string) {
  const folder = mkdtempSync(join(tmpdir(), prefix));
  return {
    folder,
    cleanup: () => rmSync(folder, { recursive: true, force: true }),
  };
}

export function readMigrationJournal(folder = "drizzle"): MigrationJournal {
  return JSON.parse(readFileSync(join(folder, "meta/_journal.json"), "utf8"));
}

export function writeMigrationJournal(
  folder: string,
  journal: MigrationJournal,
) {
  writeFileSync(join(folder, "meta/_journal.json"), JSON.stringify(journal));
}

export function copyMigrationDirectory(
  folder: string,
  keepEntry: (entry: MigrationJournalEntry) => boolean,
) {
  const journal = readMigrationJournal();
  journal.entries = journal.entries.filter(keepEntry);
  mkdirSync(join(folder, "meta"), { recursive: true });
  copyMigrationSql(folder, journal.entries);
  writeMigrationJournal(folder, journal);
}

export function copyMigrationSql(
  folder: string,
  entries: readonly { tag: string }[],
) {
  for (const { tag } of entries) {
    const file = `${tag}.sql`;
    copyFileSync(join("drizzle", file), join(folder, file));
  }
}
