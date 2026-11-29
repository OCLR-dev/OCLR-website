import { z } from "zod";
import { playerMessageSchema } from "./player-message-model";
import {
  deletePlayerMessageWrite,
  editPlayerMessageWrite,
  postPlayerMessageWrite,
} from "./player-message-write-contract";
import type { WriteApiOperation } from "./write-api-contract";

const path =
  "/api/tournaments/{edition}/mappools/entries/{entryId}/beatmaps/{beatmapId}/reviews";
const parameters = {
  entryId: z.uuid(),
  beatmapId: z.string().regex(/^[1-9]\d*$/),
};
const consumers = ["src/components/player-message-board.tsx"];
const rating = z.number().int().min(1).max(5);
export const mappoolReviewSchema = playerMessageSchema.extend({ rating });
const item = {
  path: `${path}/{messageId}`,
  parameters: { ...parameters, messageId: z.uuid() },
  consumers,
};
const errors = {
  400: "Invalid map, review or request fields.",
  404: "The published map or owned review was not found.",
  409: "The review or request ID conflicts with an existing write.",
};

export const postMappoolReviewWrite = {
  ...postPlayerMessageWrite,
  id: "postMappoolReview",
  path,
  parameters,
  consumers,
  request: postPlayerMessageWrite.request.extend({ rating }),
  response: mappoolReviewSchema,
  summary: "Post a signed review of a published mappool entry",
  description:
    "One review per author and beatmap in the pool entry. Requests require a browser session and are rate limited. Identical retries return the saved review.",
  successDescription: "The saved review and its current version.",
  errors: { ...postPlayerMessageWrite.errors, ...errors },
} as const satisfies WriteApiOperation;

export const editMappoolReviewWrite = {
  ...editPlayerMessageWrite,
  ...item,
  id: "editMappoolReview",
  request: editPlayerMessageWrite.request.extend({ rating }),
  response: mappoolReviewSchema,
  summary: "Edit the author's mappool review",
  description:
    "Requires ownership, the current version and a published pool with the same beatmap.",
  successDescription: "The edited review and its current version.",
  errors: { ...editPlayerMessageWrite.errors, ...errors },
} as const satisfies WriteApiOperation;

export const deleteMappoolReviewWrite = {
  ...deletePlayerMessageWrite,
  ...item,
  id: "deleteMappoolReview",
  summary: "Delete the author's mappool review",
  description:
    "Requires ownership, the current version and a published pool with the same beatmap.",
  successDescription: "The review was deleted. The JSON response is null.",
  errors: { ...deletePlayerMessageWrite.errors, ...errors },
} as const satisfies WriteApiOperation;
