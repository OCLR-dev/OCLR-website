import { z } from "zod";
import { httpsLinkUrl } from "./https-link";

export const streamerRoomsSchema = z
  .array(
    z.strictObject({ osuId: z.number().int().positive(), url: httpsLinkUrl }),
  )
  .max(128)
  .refine(
    (rooms) => new Set(rooms.map(({ osuId }) => osuId)).size === rooms.length,
  );

export type StreamerRooms = z.infer<typeof streamerRoomsSchema>;
