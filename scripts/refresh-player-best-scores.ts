import env from "@next/env";
import { closeDb } from "../src/db";
import { refreshPlayerBestScores } from "../src/lib/player-best-scores-worker";
import {
  archiveOperatorDiagnostic,
  assertArchiveOperatorEnvironment,
} from "./archive-operator-diagnostics";

env.loadEnvConfig(process.cwd());
let phase: "arguments" | "environment" | "preview" | "apply" = "arguments";
try {
  const args = process.argv.slice(2);
  if (
    args.some((arg) => !["--dry-run", "--apply"].includes(arg)) ||
    (args.includes("--dry-run") && args.includes("--apply")) ||
    new Set(args).size !== args.length
  )
    throw new Error("ARGUMENTS");
  phase = "environment";
  assertArchiveOperatorEnvironment();
  const apply = args.includes("--apply");
  phase = apply ? "apply" : "preview";
  const result = await refreshPlayerBestScores(apply);
  console.log(JSON.stringify(result));
  if (
    result.failed > 0 ||
    result.state === "rate-limited" ||
    result.state === "unauthorized"
  )
    process.exitCode = 1;
} catch (error) {
  if (phase === "arguments") {
    console.error("Use --dry-run or --apply.");
  } else {
    const diagnostic = archiveOperatorDiagnostic(error, { phase });
    console.error(
      `Best-score refresh failed [${diagnostic.code}] during ${phase}: ${diagnostic.message}`,
    );
  }
  process.exitCode = 1;
} finally {
  await closeDb();
}
