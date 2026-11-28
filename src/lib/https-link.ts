import { z } from "zod";

export const httpsLinkUrl = z
  .string()
  .trim()
  .max(2048)
  .url()
  .regex(/^https:\/\/[^/?#@\\]+(?:[/?#]|$)/i);
