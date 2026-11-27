// The plugin's side of its channel to the host (PL02, ADR 0082): JSON-RPC 2.0, one message per line, on stdin and
// stdout of the plugin process. The plugin asks (`ctx.*`), the host answers; the host's notifications are `start`
// and `abort`, the plugin's own is `end`. A refusal carries its `RefusalCode` in `error.data.refusal`.
// Only built-in modules here: the sandbox lets the process read the loader's folder and the plugin's, nothing else.

export type Refusal =
  | "notRequested"
  | "hostNotAllowed"
  | "notAllowed"
  | "limit"
  | "stopped"
  | "missing"
  | "proxy"
  | "network"
  | "invalid";

const REFUSALS: readonly string[] = [
  "notRequested",
  "hostNotAllowed",
  "notAllowed",
  "limit",
  "stopped",
  "missing",
  "proxy",
  "network",
  "invalid",
];

/** The error a refused call rejects with: `PluginCallError` of the SDK. */
export function refusal(code: Refusal): Error & { code: Refusal } {
  return Object.assign(new Error(`the host refused the call: ${code}`), { code });
}

/** The code of a refusal a plugin threw on, or null for any other error. */
export function codeOf(error: unknown): Refusal | null {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === "string" && REFUSALS.includes(code) ? (code as Refusal) : null;
}

interface Waiting {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
}

interface Incoming {
  id?: unknown;
  method?: unknown;
  params?: unknown;
  result?: unknown;
  error?: { data?: { refusal?: unknown } };
}

export class Channel {
  readonly #write: (line: string, done?: () => void) => void;
  readonly #waiting = new Map<number, Waiting>();
  readonly #notices: (method: string, params: unknown) => void;
  #next = 1;
  #closed = false;

  constructor(
    write: (line: string, done?: () => void) => void,
    notices: (method: string, params: unknown) => void,
  ) {
    this.#write = write;
    this.#notices = notices;
  }

  /** Asks the host; after `close` (the run stopped) every call is refused at once. */
  request(method: string, params: unknown): Promise<unknown> {
    if (this.#closed) return Promise.reject(refusal("stopped"));
    const id = this.#next++;
    return new Promise((resolve, reject) => {
      this.#waiting.set(id, { resolve, reject });
      this.#send({ jsonrpc: "2.0", id, method, params });
    });
  }

  /** A message that expects no answer; `then` runs once it is written out. */
  notify(method: string, params: unknown, then?: () => void): void {
    this.#write(`${JSON.stringify({ jsonrpc: "2.0", method, params })}\n`, then);
  }

  /** Refuses every call still waiting and every later one with `stopped`. */
  close(): void {
    this.#closed = true;
    for (const waiting of this.#waiting.values()) waiting.reject(refusal("stopped"));
    this.#waiting.clear();
  }

  receive(line: string): void {
    let message: Incoming;
    try {
      message = JSON.parse(line) as Incoming;
    } catch {
      return;
    }
    if (typeof message.method === "string") {
      this.#notices(message.method, message.params);
      return;
    }
    const waiting = typeof message.id === "number" ? this.#waiting.get(message.id) : undefined;
    if (waiting === undefined || typeof message.id !== "number") return;
    this.#waiting.delete(message.id);
    if (message.error === undefined) waiting.resolve(message.result);
    else waiting.reject(refusal(codeOf({ code: message.error.data?.refusal }) ?? "invalid"));
  }

  #send(message: object): void {
    this.#write(`${JSON.stringify(message)}\n`);
  }
}
