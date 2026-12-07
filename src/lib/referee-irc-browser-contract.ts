import { bpSyncSteps } from "./referee-sync";
import { z } from "zod";
import type { ExplicitReadData } from "./explicit-read-contracts";
import { ircMessageSchema, ircQueueSchema } from "./referee-irc-model";
import { defaultJsonBodyLimit } from "./request-body-limits";
import type { WriteApiOperation } from "./write-api-contract";

const connection = z
  .object({
    id: z.uuid(),
    roomId: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    ircUsername: z.string(),
    status: z.enum(["connected", "disconnected", "revoked"]),
    lastSeenAt: z.iso.datetime().nullable(),
    connected: z.boolean(),
    bpSync: z.boolean(),
  })
  .nullable();

const commands = z
  .array(
    z.object({
      id: z.uuid(),
      requestKey: z.uuid(),
      text: z.string(),
      target: z.string(),
      status: z.enum([
        "queued",
        "sending",
        "sent",
        "notified",
        "confirmed",
        "failed",
        "unknown",
        "record_failed",
      ]),
      recordError: z.string().nullable(),
      awaitingMpClosure: z.literal(true).optional(),
      forceMakeAvailable: z.literal(true).optional(),
      automation: z
        .object({
          eventId: z.uuid(),
          selectionId: z.uuid(),
          step: z.enum(bpSyncSteps),
          predecessorId: z.uuid().nullable(),
          withdrawn: z.boolean(),
        })
        .nullable(),
      createdAt: z.iso.datetime(),
    }),
  )
  .max(50);
const messages = z.array(ircMessageSchema);

export const localIrcViewSchema = z.object({
  connection,
  messages: messages.max(100),
  commands: z
    .array(
      commands.element.extend({
        start: z
          .object({
            pickId: z.uuid(),
            attemptId: z.uuid(),
            beatmapId: z.number().int().positive(),
            expectedRevision: z.number().int().nonnegative(),
            dependencyFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
          })
          .optional(),
      }),
    )
    .max(50),
});

export type RefereeIrcBrowserView = {
  connection: z.output<typeof connection>;
  messages: z.output<typeof messages>;
  commands: z.output<typeof commands>;
  workspace: ExplicitReadData<"refereeWorkspace">;
};

export const changeRefereeIrcBrowserWrite = {
  id: "changeRefereeIrcBrowser",
  path: "/api/admin/tournaments/{edition}/matches/{fixtureId}/referee/irc",
  method: "POST",
  access: "browser",
  parameters: { fixtureId: z.uuid() },
  maxBodyBytes: defaultJsonBodyLimit,
  request: ircQueueSchema,
  summary:
    "Queue or synchronize a referee IRC command, or disconnect the relay",
  description:
    "Requires a browser session, record_results and current fixture access. Queue accepts one allowed command for the current relay and deduplicates matching request keys. Queue and sync_selection accept an expected connection ID so a retry cannot target a replacement relay. ForceFromCommandId retries the same room creation after the desktop reports an inconclusive check of the previous room, using that failed command's ID. Sync_selection queues a plan for an eligible saved BP event owned by the caller and requires a connected relay with bpSync. Check_close checks the saved target of a dispatched close against official osu! match history, including after IRC disconnects. Disconnect revokes the current connection. The response reports queue state and confirmation, including cases where a command was sent but could not be recorded in the referee workspace.",
  successStatus: 200,
  successDescription:
    "Current relay connection, IRC messages, command receipts and referee workspace.",
  response: {
    properties: {
      connection,
      messages,
      commands,
      workspace: { readResource: "refereeWorkspace" },
    },
  },
  errors: {
    400: "Invalid request, unsupported IRC command, or command text that does not match the selected map.",
    401: "An active browser session is required.",
    403: "Origin, authentication channel, fixture assignment, or edition capability rejected.",
    404: "The fixture or related operational record was not found.",
    409: "The connection, pending command, BP event, workspace revision, or request key conflicts with current state.",
    500: "Unexpected failure.",
    503: "Site origin configuration is unavailable or invalid.",
  },
  consumers: [
    "src/components/referee-irc.tsx",
    "src/components/referee-panel.tsx",
  ],
} as const satisfies WriteApiOperation;

const pairingProof = z.string().regex(/^[a-f0-9]{64}$/);
const pairingNonce = z.string().regex(/^[a-f0-9]{48}$/);
export const localPairingResponse = z
  .object({ browserProof: pairingProof, finishProof: pairingProof })
  .strict();
export const authorizeLocalIrcWrite = {
  id: "authorizeLocalIrc",
  path: "/api/admin/tournaments/{edition}/matches/{fixtureId}/referee/irc/pair",
  method: "POST",
  access: "browser",
  parameters: { fixtureId: z.uuid() },
  maxBodyBytes: 1024,
  request: z
    .object({
      sessionId: z.uuid(),
      desktopNonce: pairingNonce,
      clientNonce: pairingNonce,
      desktopProof: pairingProof,
    })
    .strict(),
  summary: "Authorize one local referee WebSocket handshake",
  description:
    "Checks the browser referee assignment, desktop session and nonce-bound desktop proof for the same account and fixture.",
  successStatus: 200,
  successDescription:
    "Browser and desktop completion proofs for this handshake.",
  response: { properties: localPairingResponse.shape },
  errors: {
    400: "Invalid handshake.",
    401: "Browser login required.",
    403: "Pairing authorization denied.",
    404: "Fixture unavailable.",
    413: "Request too large.",
    415: "JSON required.",
    500: "Unexpected failure.",
    503: "Site origin unavailable.",
  },
  consumers: ["src/lib/referee-local-irc.ts"],
} as const satisfies WriteApiOperation;
