import { z } from "zod";
import {
  localPairingResponse,
  localIrcViewSchema,
} from "./referee-irc-browser-contract";

export type LocalIrcView = z.output<typeof localIrcViewSchema>;
export type IrcMode = "local" | "https";
const hex = (bytes: ArrayBuffer | Uint8Array) =>
  Array.from(new Uint8Array(bytes), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
/** One authenticated connection. A reconnect never submits the last command again. */
export class LocalIrcClient {
  private worker: Worker;
  private closed = false;
  private disconnect: () => void;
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
    const worker = new Worker("/irc/local-socket.js");
    this.worker = worker;
    const timeout = setTimeout(() => this.close(), 15000);
    const nonce = hex(crypto.getRandomValues(new Uint8Array(24)));
    let expected: string | undefined;
    let incoming = Promise.resolve();
    worker.onmessage = (event) => {
      if (this.closed) return;
      if (event.data?.type === "open") {
        worker.postMessage(
          JSON.stringify({ type: "hello", fixtureId, subject, nonce }),
        );
        return;
      }
      if (event.data?.type === "close") {
        this.close();
        return;
      }
      incoming = incoming
        .then(async () => {
          if (this.closed) return;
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
              worker.postMessage(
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
            else
              pending.reject(
                new Error(
                  typeof m.reason === "string" &&
                    /^make_[a-z_]+$/.test(m.reason)
                    ? "relay:" + m.reason
                    : "Command rejected",
                ),
              );
          } else throw Error();
        })
        .catch(() => this.close());
    };
    this.disconnect = () => {
      if (this.closed) return;
      this.closed = true;
      worker.terminate();
      controller.abort();
      clearTimeout(timeout);
      if (this.pending) {
        clearTimeout(this.pending.timeout);
        this.pending.reject(new Error("Disconnected"));
        this.pending = undefined;
      }
      onClose();
    };
    worker.onerror = worker.onmessageerror = () => this.close();
  }
  request(body: object): Promise<LocalIrcView> {
    const next = this.serial.then(
      () =>
        new Promise<LocalIrcView>((resolve, reject) => {
          if (!this.authenticated || this.closed) {
            reject(new Error("Disconnected"));
            return;
          }
          const id = crypto.randomUUID();
          this.pending = {
            id,
            resolve,
            reject,
            timeout: setTimeout(() => this.close(), 20000),
          };
          this.worker.postMessage(
            JSON.stringify({ type: "request", id, body }),
          );
        }),
    );
    this.serial = next.then(
      () => {},
      () => {},
    );
    return next;
  }
  close() {
    this.disconnect();
  }
}
