import { z } from "zod";

export const accountPreviewPath = "/account-preview";
export const accountPreviewAction = "/auth/account-preview";
export const accountPreviewCookie = "__Host-oclr_account_preview";
export const accountPreviewLifetimeMinutes = 15;
export const requestMethodHeader = "x-oclr-request-method";
export const accountPreviewReadOnlyMessage = "Account preview is read-only.";

export function accountPreviewReadMethod(method: string | null) {
  return method === "GET" || method === "HEAD";
}

export const accountPreviewCommand = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("start"),
    osuId: z
      .string()
      .trim()
      .regex(/^[1-9]\d{0,15}$/)
      .transform(Number)
      .pipe(z.number().int().positive().max(Number.MAX_SAFE_INTEGER)),
  }),
  z.strictObject({ action: z.literal("stop") }),
]);
