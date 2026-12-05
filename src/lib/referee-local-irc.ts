import { z } from "zod";
import {
  localPairingResponse,
  localIrcViewSchema,
} from "./referee-irc-browser-contract";

export const localIrcUrl = "ws://127.0.0.1:24819/oclr-irc/v1";
export type LocalIrcView = z.output<typeof localIrcViewSchema>;
export type IrcMode = "local" | "https";
const hex = (bytes: ArrayBuffer | Uint8Array) =>
  Array.from(new Uint8Array(bytes), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
/** One authenticated connection. A reconnect never submits the last command again. */
export class LocalIrcClient {
  private socket: WebSocket;
  private pending?: {
    id: string;
    resolve: (view: LocalIrcView) => void;
    reject: (err: Error) => void;
    timeout: ReturnType<typeof setTimeout>;
  };
  private serial = Promise.resolve();
  private authenticated = false;
  constructor(
    endpoint: string,
    fixtureId: string,
    subject: number,
    onState: (view: LocalIrcView) => void,
    onClose: () => void,
  ) {
    const controller = new AbortController();
    const socket = new WebSocket(localIrcUrl);
    this.socket = socket;
    const timeout = setTimeout(() => socket.close(), 15000);
    const nonce = hex(crypto.getRandomValues(new Uint8Array(24)));
    let expected: string | undefined;
    socket.onopen = () =>
      socket.send(JSON.stringify({ type: "hello", fixtureId, subject, nonce }));
    let incoming = Promise.resolve();
    socket.onmessage = (event) => {
      incoming = incoming
        .then(async () => {
          if (socket.readyState !== WebSocket.OPEN) return;
          if (typeof event.data !== "string" || event.data.length > 512000)
            throw Error();
          const m = JSON.parse(event.data);
          if (!this.authenticated) {
            if (
              m.type === "authorize" &&
              !expected &&
              z.uuid().safeParse(m.sessionId).success &&
              typeof m.nonce === "string" &&
              /^[a-f0-9]{48}$/.test(m.nonce) &&
              typeof m.proof === "string" &&
              /^[a-f0-9]{64}$/.test(m.proof)
            ) {
              const response = await fetch(endpoint, {
                method: "POST",
                credentials: "same-origin",
                mode: "same-origin",
                cache: "no-store",
                redirect: "error",
                signal: controller.signal,
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  sessionId: m.sessionId,
                  desktopNonce: m.nonce,
                  clientNonce: nonce,
                  desktopProof: m.proof,
                }),
              });
              if (!response.ok) throw Error();
              const { browserProof, finishProof } = localPairingResponse.parse(
                await response.json(),
              );
              expected = finishProof;
              socket.send(
                JSON.stringify({ type: "pair", proof: browserProof }),
              );
            } else if (
              m.type === "paired" &&
              expected &&
              m.proof === expected
            ) {
              this.authenticated = true;
              clearTimeout(timeout);
            } else throw Error();
            return;
          }
          if (m.type === "state") onState(localIrcViewSchema.parse(m.view));
          else if (
            m.type === "reply" &&
            m.id === this.pending?.id &&
            this.pending
          ) {
            const pending = this.pending;
            const view =
              m.ok === true ? localIrcViewSchema.parse(m.view) : null;
            this.pending = undefined;
            clearTimeout(pending.timeout);
            if (view) pending.resolve(view);
            else pending.reject(new Error("Command rejected"));
          } else throw Error();
        })
        .catch(() => socket.close());
    };
    socket.onclose = () => {
      controller.abort();
      clearTimeout(timeout);
      if (this.pending) {
        clearTimeout(this.pending.timeout);
        this.pending.reject(new Error("Disconnected"));
        this.pending = undefined;
      }
      onClose();
    };
  }
  request(body: object): Promise<LocalIrcView> {
    const next = this.serial.then(
      () =>
        new Promise<LocalIrcView>((resolve, reject) => {
          if (
            !this.authenticated ||
            this.socket.readyState !== WebSocket.OPEN
          ) {
            reject(new Error("Disconnected"));
            return;
          }
          const id = crypto.randomUUID();
          this.pending = {
            id,
            resolve,
            reject,
            timeout: setTimeout(() => this.socket.close(), 20000),
          };
          this.socket.send(JSON.stringify({ type: "request", id, body }));
        }),
    );
    this.serial = next.then(
      () => {},
      () => {},
    );
    return next;
  }
  close() {
    this.socket.close();
  }
}
