/**
 * Single-fixture v4 compatibility entry point. The shared snapshot builder now
 * lives in rating-snapshot.ts so every scope uses the same v4 aggregation.
 */
export { matchRatingSnapshotV4 } from "./rating-snapshot";
export type { MatchRatingSnapshot } from "./rating-snapshot";
