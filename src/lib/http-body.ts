import { HttpError } from "./http-error";
import { defaultJsonBodyLimit } from "./request-body-limits";

export async function readBoundedBody(
  request: Pick<Request, "body">,
  limit: number,
) {
  // Bound the actual stream as well as Content-Length; do not trust the header.
  const reader = request.body?.getReader();
  if (!reader) throw new HttpError(400, "A request body is required.");
  let size = 0;
  const chunks: Uint8Array[] = [];
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return Buffer.concat(chunks);
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel();
        throw new HttpError(413, "The request is too large.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
}

export async function readJson(
  request: Pick<Request, "headers" | "body">,
  limit = defaultJsonBodyLimit,
): Promise<unknown> {
  if (!request.headers.get("content-type")?.startsWith("application/json"))
    throw new HttpError(415, "Send JSON data.");
  try {
    return JSON.parse((await readBoundedBody(request, limit)).toString("utf8"));
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(400, "The request contains invalid JSON.");
  }
}
