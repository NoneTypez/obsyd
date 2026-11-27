// Protocol v1 between the core and the sidecar (ADR 0028): JSON-RPC 2.0, one message per line. Both sides
// send requests; a message with `method` is a request, one without is a response. Error texts are fixed:
// they never carry a value of the request.

export const PROTOCOL_VERSION = 1;
export const MAX_FRAME_BYTES = 1 << 20;

export const ErrorCode = {
  ParseError: -32700,
  InvalidRequest: -32600,
  MethodNotFound: -32601,
  InvalidParams: -32602,
  Internal: -32603,
  Locked: -32010,
  UnknownAccount: -32011,
  ExchangeMismatch: -32012,
  MalformedRequest: -32013,
  UnsupportedExchange: -32014,
  SigningFailed: -32015,
  ExchangeRefused: -32016,
  Busy: -32017,
  NetworkUnavailable: -32018,
  RunNotAllowed: -32019,
  RunStopped: -32020,
  ClaimMismatch: -32021,
  NotAllowlisted: -32022,
  NoPrice: -32023,
  HostNotAllowed: -32024,
  StaleTimestamp: -32025,
  OperationNotAllowed: -32026,
  ExchangeAuth: -32027,
  ExchangePermission: -32028,
  RunPaused: -32029,
  RunLimit: -32030,
  NotFound: -32031,
} as const;
export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

// The same texts as `ErrorCode::message` in the core (a Rust test compares them).
const MESSAGES: Record<number, string> = {
  [ErrorCode.ParseError]: "the message is not JSON",
  [ErrorCode.InvalidRequest]: "the message is not a JSON-RPC 2.0 request",
  [ErrorCode.MethodNotFound]: "there is no such method",
  [ErrorCode.InvalidParams]: "the parameters do not fit the method",
  [ErrorCode.Internal]: "the call failed",
  [ErrorCode.Locked]: "the vault is locked",
  [ErrorCode.UnknownAccount]: "there is no such exchange account",
  [ErrorCode.ExchangeMismatch]: "the account belongs to another exchange",
  [ErrorCode.MalformedRequest]: "the request does not follow the signing scheme",
  [ErrorCode.UnsupportedExchange]: "the exchange is not supported",
  [ErrorCode.SigningFailed]: "the request could not be signed",
  [ErrorCode.ExchangeRefused]: "the exchange refused the request",
  [ErrorCode.Busy]: "the core is busy, try again",
  [ErrorCode.NetworkUnavailable]: "the network request failed",
  [ErrorCode.RunNotAllowed]: "no running run allows this request",
  [ErrorCode.RunStopped]: "the run has stopped",
  [ErrorCode.ClaimMismatch]: "the transaction does not match its claim",
  [ErrorCode.NotAllowlisted]: "the address is not allowed in this run",
  [ErrorCode.NoPrice]: "the fee has no USD price",
  [ErrorCode.HostNotAllowed]: "the request does not go to a host of the exchange",
  [ErrorCode.StaleTimestamp]: "the time of the request is outside the signing window",
  [ErrorCode.OperationNotAllowed]: "the operation is not allowed outside a run",
  [ErrorCode.ExchangeAuth]: "the exchange refused the API key",
  [ErrorCode.ExchangePermission]: "the API key lacks a permission",
  [ErrorCode.RunPaused]: "the run is paused",
  [ErrorCode.RunLimit]: "the run reached a limit",
  [ErrorCode.NotFound]: "nothing of the kind is stored",
};

/** A failure with a protocol code. Thrown by handlers, and by `request` when the core answers with an error. */
export class RpcFailure extends Error {
  readonly code: number;
  constructor(code: number, message = MESSAGES[code] ?? "the call failed") {
    super(message);
    this.code = code;
  }
}

/** Splits the incoming text into lines and refuses a line longer than the limit. */
export class LineSplitter {
  #rest = "";
  readonly #max: number;
  constructor(max = MAX_FRAME_BYTES) {
    this.#max = max;
  }

  push(chunk: string): string[] {
    const parts = (this.#rest + chunk).split("\n");
    this.#rest = parts.pop() ?? "";
    if (
      Buffer.byteLength(this.#rest) > this.#max ||
      parts.some((line) => Buffer.byteLength(line) > this.#max)
    ) {
      throw new Error("a line is longer than the limit");
    }
    return parts;
  }
}

export type Handler = (params: unknown) => Promise<unknown>;

interface Pending {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

interface Incoming {
  jsonrpc?: unknown;
  id?: unknown;
  method?: unknown;
  params?: unknown;
  result?: unknown;
  error?: { code?: unknown; message?: unknown };
}

/** One side of the protocol: answers requests with its handlers and sends its own. */
export class Peer {
  readonly #write: (line: string) => void;
  readonly #handlers: Record<string, Handler>;
  readonly #pending = new Map<number, Pending>();
  #nextId = 1;

  constructor(write: (line: string) => void, handlers: Record<string, Handler>) {
    this.#write = write;
    this.#handlers = handlers;
  }

  request(method: string, params: unknown, timeoutMs: number): Promise<unknown> {
    const id = this.#nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#pending.delete(id);
        reject(new Error(`${method} timed out`));
      }, timeoutMs);
      this.#pending.set(id, { resolve, reject, timer });
      this.#send({ jsonrpc: "2.0", id, method, params });
    });
  }

  /** A message to the core that expects no answer (for example `log`). */
  notify(method: string, params: unknown): void {
    this.#send({ jsonrpc: "2.0", method, params });
  }

  async receive(line: string): Promise<void> {
    let message: Incoming;
    try {
      message = JSON.parse(line) as Incoming;
    } catch {
      this.#fail(null, ErrorCode.ParseError);
      return;
    }
    // A notification (no id) is never answered; the core sends none in protocol v1 (ADR 0029).
    if (
      message.jsonrpc === "2.0" &&
      message.id === undefined &&
      typeof message.method === "string"
    ) {
      return;
    }
    if (message.jsonrpc !== "2.0" || typeof message.id !== "number") {
      this.#fail(null, ErrorCode.InvalidRequest);
      return;
    }
    if (typeof message.method === "string")
      await this.#answer(message.id, message.method, message.params);
    else this.#settle(message.id, message);
  }

  async #answer(id: number, method: string, params: unknown): Promise<void> {
    const handler = Object.hasOwn(this.#handlers, method) ? this.#handlers[method] : undefined;
    if (handler === undefined) {
      this.#fail(id, ErrorCode.MethodNotFound);
      return;
    }
    try {
      this.#send({ jsonrpc: "2.0", id, result: (await handler(params)) ?? null });
    } catch (error) {
      this.#fail(id, error instanceof RpcFailure ? error.code : ErrorCode.Internal);
    }
  }

  #settle(id: number, message: Incoming): void {
    const pending = this.#pending.get(id);
    if (pending === undefined) return;
    this.#pending.delete(id);
    clearTimeout(pending.timer);
    if (message.error === undefined) pending.resolve(message.result);
    else
      pending.reject(
        new RpcFailure(Number(message.error.code), String(message.error.message ?? "")),
      );
  }

  #fail(id: number | null, code: number): void {
    this.#send({
      jsonrpc: "2.0",
      id,
      error: { code, message: MESSAGES[code] ?? "the call failed" },
    });
  }

  #send(message: object): void {
    this.#write(`${JSON.stringify(message)}\n`);
  }
}
