import { z } from "zod";
import type { WriteApiOperation } from "./write-api-contract";

export const qqNumber = z
  .string()
  .trim()
  .regex(/^(?:[1-9]\d{4,11})?$/);

export const playerContactWrite = {
  id: "updatePlayerContacts",
  path: "/api/me/player-contacts",
  method: "POST",
  access: "browser",
  maxBodyBytes: 1024,
  request: z.discriminatedUnion("action", [
    z.strictObject({ action: z.literal("qq"), qq: qqNumber }),
    z.strictObject({ action: z.literal("link") }),
    z.strictObject({ action: z.literal("unlink") }),
  ]),
  summary: "Manage the current player's public contact details",
  description:
    "Save or clear a QQ number, begin Discord identity verification, or unlink Discord for the signed-in browser account.",
  successStatus: 200,
  successDescription: "Discord authorization URL for this browser session.",
  response: z.object({ url: z.url() }),
  additionalSuccess: {
    204: { description: "Contact settings saved.", response: null },
  },
  errors: {
    400: "Invalid contact settings.",
    401: "Sign in required.",
    403: "Origin or authentication channel rejected.",
    413: "Request too large.",
    415: "JSON required.",
    500: "Unexpected failure.",
    503: "Site or Discord configuration unavailable.",
  },
  consumers: ["src/components/player-contact-settings.tsx"],
} as const satisfies WriteApiOperation;
