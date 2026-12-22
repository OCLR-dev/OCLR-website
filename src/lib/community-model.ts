import { z } from "zod";

// Missing inherits the existing site/edition link. Null deliberately hides it.
export const communitySchema = z.strictObject({
  qq: z
    .strictObject({
      id: z
        .string()
        .trim()
        .regex(/^[1-9]\d{4,11}$/),
      href: z
        .string()
        .trim()
        .max(512)
        .regex(/^https:\/\/qm\.qq\.com\/q\/[a-zA-Z0-9_-]+\/?$/),
    })
    .nullable()
    .optional(),
  discord: z
    .string()
    .trim()
    .max(512)
    .regex(/^https:\/\/(?:discord\.gg\/|discord\.com\/invite\/)[\w-]+\/?$/)
    .nullable()
    .optional(),
});
export type Community = z.infer<typeof communitySchema>;
