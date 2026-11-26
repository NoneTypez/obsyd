// Byte reading for the proxy handshakes (P05, ADR 0072): a reader that waits for an exact count of bytes or for a
// marker, and the one failure type of a check, whose reason is all the core learns.
import type { Duplex } from "node:stream";

/** Why a check failed; the core writes it to the audit log, the screen shows one sentence for all of them. */
export type FailReason = "refused" | "auth" | "timeout" | "proxy" | "tls";

export class CheckFailed extends Error {
  readonly reason: FailReason;
  constructor(reason: FailReason) {
    super(reason);
    this.reason = reason;
  }
}

const MAX_HEAD = 16 * 1024;

/** Reads from a socket in steps; a closed or broken socket fails the waiting step as `proxy`. */
export class Reader {
  private buffer = Buffer.alloc(0);
  private failure: Error | null = null;
  private wake: (() => void) | null = null;
  private readonly onData = (chunk: Buffer) => {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    this.notify();
  };
  private readonly onEnd = () => this.fail(new CheckFailed("proxy"));
  private readonly onError = (error: Error) => this.fail(error);

  private readonly socket: Duplex;

  constructor(socket: Duplex) {
    this.socket = socket;
    socket.on("data", this.onData);
    socket.on("end", this.onEnd);
    socket.on("error", this.onError);
  }

  /** Exactly `count` bytes. */
  async take(count: number): Promise<Buffer> {
    while (this.buffer.length < count) await this.more();
    const out = this.buffer.subarray(0, count);
    this.buffer = this.buffer.subarray(count);
    return out;
  }

  /** Everything up to and with `marker` (at most 16 KiB), as Latin-1 text. */
  async until(marker: string): Promise<string> {
    for (;;) {
      const at = this.buffer.indexOf(marker, 0, "latin1");
      if (at >= 0) return this.take(at + marker.length).then((b) => b.toString("latin1"));
      if (this.buffer.length > MAX_HEAD) throw new CheckFailed("proxy");
      await this.more();
    }
  }

  /** Stops reading, so the socket can be handed to TLS; nothing may be left unread. */
  release(): Duplex {
    this.socket.off("data", this.onData);
    this.socket.off("end", this.onEnd);
    this.socket.off("error", this.onError);
    this.socket.pause();
    if (this.buffer.length > 0) throw new CheckFailed("proxy");
    return this.socket;
  }

  private more(): Promise<void> {
    if (this.failure) return Promise.reject(this.failure);
    return new Promise((resolve, reject) => {
      this.wake = () => (this.failure ? reject(this.failure) : resolve());
    });
  }

  private fail(error: Error) {
    this.failure ??= error;
    this.notify();
  }

  private notify() {
    const wake = this.wake;
    this.wake = null;
    wake?.();
  }
}
