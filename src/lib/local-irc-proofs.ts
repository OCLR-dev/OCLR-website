import { createHmac } from "node:crypto";

/** Both peers and the website bind each proof to the same socket handshake. */
export function localIrcProofs(
  accessDigest: string,
  sessionId: string,
  fixtureId: string,
  subject: number,
  desktopNonce: string,
  clientNonce: string,
) {
  const key = Buffer.from(accessDigest, "hex");
  const sign = (role: string) =>
    createHmac("sha256", key)
      .update(
        [
          "oclr-local-irc-v2",
          role,
          sessionId,
          fixtureId,
          subject,
          desktopNonce,
          clientNonce,
        ].join("|"),
      )
      .digest("hex");
  return {
    sessionId,
    desktopProof: sign("desktop"),
    browserProof: sign("browser"),
    finishProof: sign("finish"),
  };
}
