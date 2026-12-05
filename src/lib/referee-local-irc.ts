import { z } from "zod";
import { localIrcViewSchema } from "./referee-irc-browser-contract";

export const localIrcUrl = "ws://127.0.0.1:24819/oclr-irc/v1";
export type LocalIrcView = z.output<typeof localIrcViewSchema>;
export type IrcMode = "local" | "https";
const hex = (bytes: ArrayBuffer | Uint8Array) =>
  Array.from(new Uint8Array(bytes), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
const bytes = (text: string) =>
  Uint8Array.from(text.match(/../g) ?? [], (s) => parseInt(s, 16));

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
    key: string,
    fixtureId: string,
    subject: number,
    onState: (view: LocalIrcView) => void,
    onClose: (paired: boolean) => void,
  ) {
    if (!/^[a-f0-9]{48}$/.test(key)) throw Error("Invalid pairing key");
    const socket = new WebSocket(localIrcUrl);
    this.socket = socket;
    const timeout = setTimeout(() => socket.close(), 8000);
    const nonce = hex(crypto.getRandomValues(new Uint8Array(24)));
    let expected: string | undefined;
    let incoming = Promise.resolve();
    socket.onmessage = (event) => {
      incoming = incoming
        .then(async () => {
          if (typeof event.data !== "string" || event.data.length > 512000)
            throw Error();
          const m = JSON.parse(event.data);
          if (!this.authenticated) {
            if (
              m.type === "challenge" &&
              !expected &&
              /^[a-f0-9]{48}$/.test(m.nonce)
            ) {
              const hmac = await crypto.subtle.importKey(
                "raw",
                bytes(key),
                { name: "HMAC", hash: "SHA-256" },
                false,
                ["sign"],
              );
              const proof = async (role: string) =>
                hex(
                  await crypto.subtle.sign(
                    "HMAC",
                    hmac,
                    new TextEncoder().encode(
                      [role, fixtureId, subject, m.nonce, nonce].join("|"),
                    ),
                  ),
                );
              expected = await proof("desktop");
              socket.send(
                JSON.stringify({
                  type: "pair",
                  fixtureId,
                  subject,
                  nonce,
                  proof: await proof("browser"),
                }),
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
      clearTimeout(timeout);
      if (this.pending) {
        clearTimeout(this.pending.timeout);
        this.pending.reject(new Error("Disconnected"));
        this.pending = undefined;
      }
      onClose(this.authenticated);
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
