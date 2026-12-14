export const defaultJsonBodyLimit = 32 * 1024;

// Keep these budgets local to the affected routes; readJson's default stays 32 KiB.
// 16 answers × (2,000 UTF-16 code units + 40-character question ID) × 6 bytes
// for JSON \uXXXX escaping, plus acknowledgments, versions and the JSON envelope.
export const registrationBodyLimit = 256 * 1024;

// 100 entries with 500 description and 80 name code units, including JSON escapes.
export const contributorBodyLimit = 384 * 1024;

// 4,096 UUIDs × (36 characters × 6 escaped bytes + quotes/comma) is 897,024
// bytes. Leave room for command/version fields, including escaped property names.
export const draftCommandBodyLimit = 1024 * 1024;

export const MANUAL_BATCH_LIMIT = 20;
export const MANUAL_BATCH_TEXT_LIMIT = 8192;

export const TEAM_IMAGE_MAX_BYTES = 5 * 1024 * 1024;

// Keep the selected UUIDs and both revisions within the 32 KiB fixture command budget.
export const knockoutDeletionLimit = 200;
export const fixtureBulkPublishLimit = 200;

export const reconciliationBatchLimit = 100;

// Season transfers can contain many MP rooms and both draft and release evidence.
export const historicalSeasonJsonLimit = 64 * 1024 * 1024;
export const historicalSeasonGzipLimit = 8 * 1024 * 1024;
