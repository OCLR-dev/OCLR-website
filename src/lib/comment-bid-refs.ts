export type CommentBidSegment =
  | { type: "text"; value: string }
  | { type: "bid"; raw: string; beatmapId: number };

const BID_REF_PATTERN =
  /(^|[\s([「『（【,，、.。/:：;；\-—])#([1-9]\d{0,9})(?=$|[\s)\]」』）】,.，。、!！?？;；:：/—\-])/g;

/**
 * Splits a comment string into plain text segments and clickable `#bid` tokens.
 * Only matches `#` followed by 1-10 positive digits on clean token boundaries,
 * avoiding URL fragments (e.g. `https://osu.ppy.sh/beatmapsets/1#osu/2`).
 */
export function parseCommentBidRefs(body: string): CommentBidSegment[] {
  if (!body || !body.includes("#")) {
    return body ? [{ type: "text", value: body }] : [];
  }
  const segments: CommentBidSegment[] = [];
  let lastIndex = 0;

  for (const match of body.matchAll(BID_REF_PATTERN)) {
    const fullIndex = match.index ?? 0;
    const prefix = match[1] ?? "";
    const digits = match[2];
    const tokenStart = fullIndex + prefix.length;
    const tokenRaw = `#${digits}`;
    const beatmapId = Number(digits);

    if (!Number.isSafeInteger(beatmapId) || beatmapId <= 0) continue;

    if (tokenStart > lastIndex) {
      segments.push({ type: "text", value: body.slice(lastIndex, tokenStart) });
    }
    segments.push({ type: "bid", raw: tokenRaw, beatmapId });
    lastIndex = tokenStart + tokenRaw.length;
  }

  if (lastIndex < body.length) {
    segments.push({ type: "text", value: body.slice(lastIndex) });
  }
  return segments;
}

export function hasCommentBidRef(body: string): boolean {
  return parseCommentBidRefs(body).some((segment) => segment.type === "bid");
}
