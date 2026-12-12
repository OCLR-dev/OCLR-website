import type { discordDeliveryFailures } from "./discord-result-contract";
import { fetch as discordFetch } from "undici";
import { z } from "zod";

type Failure = (typeof discordDeliveryFailures)[number];
export type WebhookOutcome =
  | { status: "sent"; messageId: string }
  | { status: "attention"; failure: Failure }
  | { status: "retry"; failure: Failure; delay: number };

export type DiscordDeliveryOutcome =
  | Exclude<WebhookOutcome, { status: "sent" }>
  | { status: "sent" }
  | { status: "cancelled"; failure: Failure | null };

export function discordDeliveryUpdate(
  outcome: DiscordDeliveryOutcome,
  attempts: number,
  now: Date,
) {
  return {
    status:
      outcome.status === "retry"
        ? attempts < 8
          ? "pending"
          : "attention"
        : outcome.status,
    failure: outcome.status === "sent" ? null : outcome.failure,
    updatedAt: now,
    nextAttemptAt:
      outcome.status === "retry" ? new Date(now.getTime() + outcome.delay) : now,
  } as const;
}

type WebhookResponse = {
  ok: boolean;
  status: number;
  headers: Pick<Headers, "get">;
  body: { cancel(): Promise<void> } | null;
  json(): Promise<unknown>;
};
export type WebhookFetch = (
  url: string,
  init: {
    method: "PATCH" | "POST";
    headers: Record<string, string>;
    body: string | ArrayBuffer;
    signal: AbortSignal;
    redirect: "error";
  },
) => Promise<WebhookResponse>;

const messageReceipt = z.object({ id: z.string().regex(/^[1-9]\d{16,19}$/) });
const rateLimitReceipt = z.object({ retry_after: z.number().nonnegative() });
function retryMilliseconds(seconds: number) {
  const delay = Math.ceil(seconds * 1000);
  return Number.isSafeInteger(delay) && Date.now() + delay <= 8.64e15
    ? Math.max(1_000, delay)
    : 30_000;
}

async function retryDelay(response: WebhookResponse) {
  const header = response.headers.get("retry-after");
  const seconds = header === null ? NaN : Number(header);
  if (seconds >= 0 && Number.isFinite(seconds)) {
    await response.body?.cancel().catch(() => undefined);
    return retryMilliseconds(seconds);
  }
  const at = header ? Date.parse(header) : NaN;
  if (Number.isFinite(at)) {
    await response.body?.cancel().catch(() => undefined);
    return retryMilliseconds((at - Date.now()) / 1000);
  }
  const parsed = rateLimitReceipt.safeParse(
    await response.json().catch(() => null),
  );
  return parsed.success ? retryMilliseconds(parsed.data.retry_after) : 30_000;
}

// Direct Undici avoids Next's fetch tracing, which records complete URLs.
export async function deliverDiscordWebhook(
  url: string,
  payload: {
    content?: string;
    imageAttachment?: { name: string; png: Buffer };
    attachments?: { id: number; filename: string }[];
    textAttachment?: { name: string; text: string };
    allowed_mentions: { parse: string[]; users?: string[] };
    embeds: { title: string; url?: string; description?: string }[];
  },
  messageId: string | null,
  request: WebhookFetch = discordFetch,
): Promise<WebhookOutcome> {
  const { textAttachment, imageAttachment, ...message } = payload;
  const files = [];
  if (imageAttachment)
    files.push({
      name: imageAttachment.name,
      blob: new Blob([new Uint8Array(imageAttachment.png)], {
        type: "image/png",
      }),
    });
  if (textAttachment)
    files.push({
      name: textAttachment.name,
      blob: new Blob([textAttachment.text], {
        type: "text/plain;charset=utf-8",
      }),
    });
  const json = JSON.stringify(
    files.length
      ? {
          ...message,
          attachments: files.map((file, id) => ({ id, filename: file.name })),
        }
      : message,
  );
  let body: string | ArrayBuffer = json;
  const headers: Record<string, string> = {};
  if (files.length) {
    const form = new FormData();
    form.set("payload_json", json);
    files.forEach((file, i) => form.set(`files[${i}]`, file.blob, file.name));
    const encoded = await new Response(form).blob();
    headers["Content-Type"] = encoded.type;
    body = await encoded.arrayBuffer();
  } else {
    headers["Content-Type"] = "application/json";
  }
  let response: WebhookResponse;
  try {
    response = await request(
      messageId ? `${url}/messages/${messageId}` : `${url}?wait=true`,
      {
        method: messageId ? "PATCH" : "POST",
        headers,
        body,
        signal: AbortSignal.timeout(7_000),
        redirect: "error",
      },
    );
  } catch (error) {
    const code =
      error instanceof Error
        ? (error.cause as { code?: string } | undefined)?.code
        : null;
    // A connection that was never established cannot have created a message.
    return code &&
      [
        "ECONNREFUSED",
        "ENOTFOUND",
        "EAI_AGAIN",
        "UND_ERR_CONNECT_TIMEOUT",
      ].includes(code)
      ? { status: "retry", failure: "unavailable", delay: 30_000 }
      : { status: "attention", failure: "uncertain" };
  }
  if (response.ok) {
    const parsed = messageReceipt.safeParse(
      await response.json().catch(() => null),
    );
    return parsed.success && (!messageId || parsed.data.id === messageId)
      ? { status: "sent", messageId: parsed.data.id }
      : { status: "attention", failure: "uncertain" };
  }
  if (response.status === 429)
    return {
      status: "retry",
      failure: "rate_limited",
      delay: await retryDelay(response),
    };
  await response.body?.cancel().catch(() => undefined);
  if (response.status >= 500)
    return messageId
      ? { status: "retry", failure: "unavailable", delay: 30_000 }
      : { status: "attention", failure: "uncertain" };
  return {
    status: "attention",
    failure:
      response.status === 404 && messageId ? "missing_message" : "rejected",
  };
}
